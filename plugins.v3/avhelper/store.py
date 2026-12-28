"""插件自管 SQLite 存储：收藏演员 / 订阅 / 已知番号 / 搜索任务 / 通知 / 缓存索引 / 下载台账 / 影片记忆，
以及 v4 刮削层的五张表（作品元数据 · 媒体实例 · 三语映射 · 翻译缓存 · 数据源自检日志），
以及 0.9.0 演员线的两张表（`actor` 演员主体 · `actor_queue` 待刮队列）。

数据库落在数据根的 `meta/avhelper.db`（数据根由 `paths` 解析：老部署仍是 `/avhelper/cache`，
新部署落到 MoviePilot 的插件数据目录）。全部方法同步实现，由 FastAPI 的线程池或插件定时任务调用。

**连接模型（v4 刮削线升级，v4.1 §4.1）**：每线程一条**长连接**（`threading.local()`），连接只被
创建它的线程使用（`sqlite3` 的 `check_same_thread` 保持默认 True）；库开 WAL，读直接并发走本线程
连接、**不再排在写锁后面**（`film_view()` 那种高频读是升级动机），写仍统一持 `self._lock` 互斥，
与升级前的并发语义一致。库文件被删/被换掉（`docker cp` 部署会换 db 文件）后由 `_connect()`
按**文件身份**（`st_dev, st_ino`）发现并重开，绝不留下写进已删除 inode 的僵尸连接。
"""

import json
import os
import re
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple


from . import paths, recipevault

try:                                        # store.py 必须能被**独立加载**（单测就是这么用的）：
    from app.sdk.logging import logger      # 拿不到宿主 logger 就退回标准库，绝不因此 ImportError
except Exception:                           # pragma: no cover - 独立加载分支
    import logging

    logger = logging.getLogger("AVHelper")


#: 写锁等待上限（0.8.1，照 amane v0.22 的 NAS 实测）：10 秒在慢盘 + Emby 扫描时不够，
#: 一次 `database is locked` 会让整条刮削结果丢掉；30 秒仍失败才算真失败。
BUSY_TIMEOUT_MS = 30000
#: `database is locked` 的一次退避重试（秒）：先让出时间片，别把瞬时争用当失败。
LOCK_RETRY_SLEEP = 0.2
#: 慢 SQL 阈值与日志节流（同一进程内最多 60 秒一条，避免刷屏）。
SLOW_SQL_MS = 300
_SLOW_LOG_GAP = 60.0
_slow_lock = threading.Lock()
_slow_last = 0.0


def _log_slow(sql: Any, cost_ms: float) -> None:
    """记一条慢 SQL（阈值 300ms，60 秒节流）；只记语句首 160 字，不记参数（可能带密钥）。"""
    global _slow_last
    if cost_ms < SLOW_SQL_MS:
        return
    now = time.monotonic()
    with _slow_lock:
        if now - _slow_last < _SLOW_LOG_GAP:
            return
        _slow_last = now
    text = " ".join(str(sql or "").split())[:160]
    logger.warning(f"AVHelper SQL 慢查询 {cost_ms:.0f}ms：{text}")


def _run(conn: sqlite3.Connection, sql: str, args: tuple, fetch: bool) -> Any:
    """执行一条语句；`database is locked` 退避重试一次（0.8.1）。

    只对**锁冲突**重试：语句根本没开始执行，重试是安全的；语法/约束错误照旧立刻抛。
    """
    try:
        cur = conn.execute(sql, args)
    except sqlite3.OperationalError as error:
        if "locked" not in str(error).lower():
            raise
        time.sleep(LOCK_RETRY_SLEEP)
        cur = conn.execute(sql, args)
    return cur.fetchall() if fetch else None


def _run_count(conn: sqlite3.Connection, sql: str, args: tuple) -> int:
    """同 `_run` 的锁重试口径，但回受影响行数（`_exec_count` 的条件写要用）。"""
    try:
        cur = conn.execute(sql, args)
    except sqlite3.OperationalError as error:
        if "locked" not in str(error).lower():
            raise
        time.sleep(LOCK_RETRY_SLEEP)
        cur = conn.execute(sql, args)
    return int(cur.rowcount or 0)


def _norm_key(text: Any) -> str:
    """番号归一化：借用 `emby.norm_key()`，延迟导入以便本模块在无宿主环境下被单测直接加载。

    台账的 key 与番号归一化必须共用同一份规则（`emby.norm_key`）：同一个番号在 javdb 番号、
    Emby 文件名、历史刮削 id 里写法不同，两边各写一份迟早会漂。`emby.py` 依赖 `app.sdk`，
    模块级导入会让 `store` 无法脱离宿主被单测加载，所以放到调用点再导。
    """
    from . import emby

    return emby.norm_key(text)


def _memory_key(text: Any) -> str:
    """影片记忆的主键：`emby.canon_key()` 优先（版本后缀归一），解析不出退回 `norm_key()`。

    与 `_norm_key()` 同样延迟导入；`canon_key()` 自己保证非空（解析不出时退回 `norm_key`），
    这里再兜一层是为了「空串输入」也能得到空键，调用方据此拒绝登记。
    """
    from . import emby

    fn = getattr(emby, "canon_key", None)
    if callable(fn):
        key = str(fn(text) or "")
        if key:
            return key
    return emby.norm_key(text)


def _memory_number(new: str, old: Any) -> str:
    """展示番号的合并：空串不覆盖；带后缀的写法（`IPZZ-912-C`）**不顶掉**干净号（`IPZZ-912`）。

    同一条记忆会被三种写法登记（插件下载给干净号、Emby 索引可能给带后缀的文件名写法），
    列表上永远该显示最干净的那一个 —— 与 `emby.key_rank()` 「短而规范的优先」同一思路。
    """
    text = str(new or "").strip()
    previous = str(old or "").strip()
    if not text:
        return previous
    if not previous:
        return text
    return text if len(_plain_number(text)) < len(_plain_number(previous)) else previous


def _plain_number(text: str) -> str:
    """番号去掉版本后缀后的长度尺子：`norm_key` 与 `canon_key` 相等即无后缀（干净），否则按 canon 长度 + 1 计。"""
    from . import emby

    norm, canon = emby.norm_key(text), emby.canon_key(text)
    return canon if norm == canon else canon + "?"


# 台账里「**本插件下载的**」那几种来源：`plugin` = 插件提交下载 / 磁力下载，
# `queue` = 0.3.4 之前老下载队列里已完成、迁移进来的条目（同样是插件推给下载器的）。
# 反过来 `library` = 番号本来就在 Emby 库里、由补种登记的行 —— 用户 2026-10-12 明确
# 「下载历史只保留在当前插件上下载过的视频记录」，所以界面侧（列表/徽标/重复提示）
# 一律只看这几种来源，见 `AVHelper._downloads_payload()` 与 `_downloaded_keys()`。
PLUGIN_SOURCES: List[str] = ["plugin", "queue"]

# 建表语句：与执行方案 §6.3 的表结构一致，另加 notice/kv 两张辅助表。
# `downloads` 里 v4 新增的三列（version_tags/emby_id/failed_reason）同时写在这里与
# `_DL_ADD_COLUMNS`：新库一次建全，老库走 ALTER 补列，两条路径的列定义必须逐字相同。
_SCHEMA = """
CREATE TABLE IF NOT EXISTS actor_fav(
  name TEXT PRIMARY KEY, zh TEXT, avatar TEXT, added_at TEXT);
CREATE TABLE IF NOT EXISTS actor_alias(
  name TEXT PRIMARY KEY, alias TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS sub(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL, name TEXT NOT NULL, rule TEXT NOT NULL,
  hits INTEGER DEFAULT 0, last_check TEXT, created_at TEXT,
  UNIQUE(type, name));
CREATE TABLE IF NOT EXISTS known(
  number TEXT PRIMARY KEY, actor TEXT, added_at TEXT);
CREATE TABLE IF NOT EXISTS task(
  id TEXT PRIMARY KEY, number TEXT, actor TEXT,
  cands TEXT, reason TEXT, state TEXT,
  thumb TEXT, auto INTEGER DEFAULT 0, created_at TEXT, rule TEXT,
  source TEXT DEFAULT 'manual',
  pending TEXT DEFAULT '',
  updated_at TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS notice(
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, title TEXT, type TEXT,
  body TEXT, meta TEXT, image TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS cache_idx(
  key TEXT PRIMARY KEY, path TEXT, expires_at TEXT);
CREATE TABLE IF NOT EXISTS kv(
  key TEXT PRIMARY KEY, val TEXT, expires_at TEXT);
CREATE TABLE IF NOT EXISTS task_secret(
  task_id TEXT PRIMARY KEY, data TEXT, updated_at TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS schema_meta(
  key TEXT PRIMARY KEY, val TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS downloads(
  key          TEXT PRIMARY KEY,   -- emby.norm_key(番号)：IPZZ-961 / ipzz00961 / IPZZ961 归一到同一个
  number       TEXT DEFAULT '',    -- 展示用番号（javdb 口径 IPZZ-961）
  title        TEXT DEFAULT '',
  actor        TEXT DEFAULT '',
  thumb        TEXT DEFAULT '',    -- 图床**原地址**（读的时候再转 /img 代理，避免代理套代理）
  size         INTEGER DEFAULT 0,  -- 字节，未知 0
  hash         TEXT DEFAULT '',
  path         TEXT DEFAULT '',    -- 库里/整理后的路径（Emby 有就优先 Emby 的 Path）
  downloader   TEXT DEFAULT '',
  state        TEXT DEFAULT 'downloading',  -- downloading | downloaded
  source       TEXT DEFAULT 'plugin',       -- plugin=插件提交 | library=在 Emby 库里发现 | queue=老队列迁移
  created_at   TEXT DEFAULT '',    -- 首次登记（本地时间 'YYYY-MM-DD HH:MM:SS'）
  completed_at TEXT DEFAULT '',    -- 完成/确认已下载
  updated_at   TEXT DEFAULT '',
  hidden       INTEGER DEFAULT 0,  -- 1=用户点过「移除记录」的墓碑：列表不回它，补种也种不回来
  version_tags TEXT DEFAULT '{}',  -- v4：版本标签 JSON（中字/流出/分辨率…），'{}' = 未知
  emby_id      TEXT DEFAULT '',    -- v4：入库后的 Emby ItemId（跨「已下载 ↔ 已入库」对号）
  failed_reason TEXT DEFAULT ''    -- v4：下载失败原因（v4.1 §9.2-1，state='failed' 时才有值）
);
-- 索引见 `_ensure_indexes()`（与补列分开：老库可能缺索引用到的列，见那里的说明）
"""

# `schema_meta`（P1-8）：**这个库走在哪一版**的唯一真值。
# 与业务表分开一段、且在 `_bootstrap()` 里单独先跑一次 —— 老库连这张表都没有，
# 而"读版本 → 决定要不要备份"这一步必须发生在任何结构改动之前。
# 与 `_SCHEMA` 里那份是同一张表（都带 `IF NOT EXISTS`，重复执行无害）。
_SCHEMA_SCHEMA_META = """
CREATE TABLE IF NOT EXISTS schema_meta(
  key TEXT PRIMARY KEY, val TEXT DEFAULT '');
"""

# v4 刮削层五张表：**DDL 照 v4.1 §4.2 原样**（字段名与默认值一个都不许改）。
# 都是 `IF NOT EXISTS`，所以重复 init() 幂等。
_SCHEMA_SCRAPE_V4 = """
CREATE TABLE IF NOT EXISTS meta(
    key TEXT PRIMARY KEY,
    display_number TEXT NOT NULL,
    javdb_id TEXT DEFAULT '',
    title_jp TEXT DEFAULT '',
    title_zh TEXT DEFAULT '',
    plot_jp TEXT DEFAULT '',
    plot_zh TEXT DEFAULT '',
    translation_status TEXT DEFAULT 'untranslated',
    actors_json TEXT DEFAULT '[]',
    tags_json TEXT DEFAULT '[]',
    studio TEXT DEFAULT '',
    series TEXT DEFAULT '',
    director TEXT DEFAULT '',
    release_date TEXT DEFAULT '',
    runtime_min INTEGER DEFAULT 0,
    rating REAL DEFAULT 0,
    cover_raw_url TEXT DEFAULT '',
    samples_json TEXT DEFAULT '[]',
    trailer_url TEXT DEFAULT '',
    raw_json TEXT DEFAULT '{}',
    completeness TEXT DEFAULT 'missing_core',
    retry_count INTEGER DEFAULT 0,
    next_retry_at TEXT DEFAULT '',
    last_scraped_at TEXT DEFAULT '',
    updated_at TEXT DEFAULT '',
    field_sources_json TEXT DEFAULT '{}'
);
-- P1-9：重刮两档队列的索引在 `_ensure_indexes()` 里建（**必须在补列之后** ——
-- 老库的 `meta` 可能还没有 `next_retry_at` 列，索引写在这里会直接让 init() 报错）。
-- 索引列与 `meta_due()` 的 ORDER BY 逐字对齐。

CREATE TABLE IF NOT EXISTS media_item(
    item_key TEXT PRIMARY KEY,
    key TEXT NOT NULL,
    display_number TEXT NOT NULL,
    emby_id TEXT DEFAULT '',
    file_path TEXT DEFAULT '',
    version_tags_json TEXT DEFAULT '{}',
    crop_anchor TEXT DEFAULT 'auto',
    download_state TEXT DEFAULT 'none',
    library_state TEXT DEFAULT 'not_in_library',
    scrape_state TEXT DEFAULT 'unscraped',
    emby_backup_json TEXT DEFAULT '',
    last_synced_at TEXT DEFAULT ''
);
-- 索引见 `_ensure_indexes()`（必须在补列之后建）

CREATE TABLE IF NOT EXISTS name_map(
    canonical_id TEXT PRIMARY KEY,
    entity_type TEXT NOT NULL,
    zh_cn TEXT DEFAULT '',
    zh_tw TEXT DEFAULT '',
    jp TEXT DEFAULT '',
    keywords_norm TEXT DEFAULT ',',
    javdb_actor_id TEXT DEFAULT '',
    emby_person_id TEXT DEFAULT '',
    avatar_url TEXT DEFAULT '',
    is_delete_rule INTEGER DEFAULT 0,
    source TEXT DEFAULT 'builtin_xml',
    updated_at TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS translate(
    cache_key TEXT PRIMARY KEY,
    source_text TEXT NOT NULL,
    translated_text TEXT NOT NULL,
    model_name TEXT DEFAULT '',
    quality_tier TEXT DEFAULT 'llm',
    created_at TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS scrape_log(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_name TEXT NOT NULL,
    key TEXT DEFAULT '',
    status TEXT NOT NULL,
    latency_ms INTEGER DEFAULT 0,
    error_summary TEXT DEFAULT '',
    created_at TEXT DEFAULT '',
    reason TEXT DEFAULT '',
    http_status INTEGER DEFAULT 0,
    run_id TEXT DEFAULT ''
);
-- 索引见 `_ensure_indexes()`（**必须在补列之后**：老库的 scrape_log 没有 run_id，
-- 索引写在这里会 `no such column: run_id` 直接把插件启动打挂 —— 2026-10-15 部署实测）

-- 0.8.0 / P0-3：**逐站快照**（"只重算不重抓"的凭据）。
-- 与 `meta.raw_json` 的分工：那边是给人看的**摘要**（URL/vid/长度，且受 5KB 上限），
-- 这里是给机器**复用**的完整结果（`javtxt_lookup()` 的返回形状），
-- 于是"换字段聚合策略时只重算不重抓"才能在**单个源**的粒度上成立。
CREATE TABLE IF NOT EXISTS site_snapshot(
    key TEXT NOT NULL,
    site TEXT NOT NULL,
    fetched_at TEXT DEFAULT '',
    status TEXT DEFAULT '',
    run_id TEXT DEFAULT '',
    payload_json TEXT DEFAULT '{}',
    PRIMARY KEY(key, site)
);
-- 索引见 `_ensure_indexes()`
"""

# 0.9.0 演员线两张表：**DDL 按 `docs/AVHelper-演员刮削子系统方案.md` §2 原样**（列名一个都不许改）。
# 一条演员一行，业务唯一键 `person` 是 Emby `People[].Name` 的 D13 规范名（全链路唯一的精确键）；
# 头像本体在 imgproxy 的 URL 缓存里（磁盘），所以这里只存 URL 与尺寸，**不建 actor_image 表**
# —— 删表不删图，缓存淘汰仍归现有清理逻辑。
_SCHEMA_ACTOR = """
CREATE TABLE IF NOT EXISTS actor(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person TEXT UNIQUE NOT NULL,
  name TEXT DEFAULT '', zh TEXT DEFAULT '', jp TEXT DEFAULT '',
  gender INTEGER,
  aliases_json TEXT DEFAULT '[]',
  javdb_actor_id TEXT DEFAULT '',
  images_json TEXT DEFAULT '[]',
  field_sources_json TEXT DEFAULT '{}',
  locked_fields_json TEXT DEFAULT '[]',
  last_scraped_at TEXT DEFAULT '',
  retry_count INTEGER DEFAULT 0,
  next_retry TEXT DEFAULT '',
  updated_at TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS actor_queue(
  actor_id INTEGER PRIMARY KEY,
  person TEXT DEFAULT '',
  state TEXT DEFAULT 'wait',
  created_at TEXT DEFAULT '',
  taken_at TEXT DEFAULT ''
);
-- 索引见 `_ensure_indexes()`：建表脚本里不建索引（老库半截迁移时缺列，建索引会打挂启动）
"""

# 影片记忆（`docs/AVHelper-影片记忆与防重下设计.md` §2）：「看过 / 曾拥有 / 不收藏」的**永久**记忆。
# 与 `downloads` 分表：台账只记本插件下过的，这里还要装「不是插件下的、但曾在 Emby 出现过」
# 以及用户手动标的「不收藏」。主键是 `emby.canon_key()`（同番号不同版本后缀归一成同一条）。
# 老库升级靠 `IF NOT EXISTS`（在 `_bootstrap()` 里无条件执行一遍，幂等），不动旧表与迁移链。
_SCHEMA_FILM_MEMORY = """
CREATE TABLE IF NOT EXISTS film_memory(
  key           TEXT PRIMARY KEY,   -- emby.canon_key(number)：IPZZ-912 / IPZZ-912-C / IPZZ-912-LTX 同一条
  number        TEXT DEFAULT '',   -- 展示用番号（如 IPZZ-961）
  title         TEXT DEFAULT '',
  actor         TEXT DEFAULT '',
  thumb         TEXT DEFAULT '',   -- 图床原地址（读侧再经 plugin.image_url 代理）
  status        TEXT DEFAULT 'seen', -- seen=曾下过/曾入库 | discarded=用户明确标记不收藏/跳过
  sources_json  TEXT DEFAULT '[]', -- 来源集合 JSON：["plugin", "emby", "manual"]，并集去重
  last_version  TEXT DEFAULT '',   -- 上次版本画像摘要（如 "1080P · 中字"）
  note          TEXT DEFAULT '',   -- 用户可选简短备注
  first_seen_at TEXT DEFAULT '',   -- 首次记录时间（本地 'YYYY-MM-DD HH:MM:SS'）
  last_seen_at  TEXT DEFAULT '',   -- 最近一次在库/下载/标记时间
  deleted_at    TEXT DEFAULT '',   -- Emby 中消失后首次检测时间（此刻在库时清空）
  hidden        INTEGER DEFAULT 0, -- 1 = 用户主动「忘掉记录」墓碑，防 Emby 快照写回
  updated_at    TEXT DEFAULT ''
);
-- 索引见 `_ensure_indexes()`（`idx_film_memory_updated`）
"""

# 老库动态补列（SQLite 的 ALTER TABLE ADD COLUMN 没有 IF NOT EXISTS，先看 PRAGMA table_info 再补）。
# `hidden` 是 0.3.4 加的墓碑列，后三条是 v4 刮削线加的，声明与 `_SCHEMA` 里的逐字一致。
_DL_ADD_COLUMNS = (
    ("hidden", "INTEGER DEFAULT 0"),
    ("version_tags", "TEXT DEFAULT '{}'"),
    ("emby_id", "TEXT DEFAULT ''"),
    ("failed_reason", "TEXT DEFAULT ''"),
)

# 0.8.0 的 P0-2：scrape_log 补三列（**追加在末尾**，保证「新库建全」与「老库 ALTER」两条路径的
# 列顺序逐字相同 —— 0.6.3 定的口径）。`reason` 是机器可读的失败原因（`scraper.REASONS`），
# `http_status` 是 HTTP 状态码（0 = 没拿到响应），`run_id` 把同一次刮削的各源记录串成一组。
_SL_ADD_COLUMNS = (
    ("reason", "TEXT DEFAULT ''"),
    ("http_status", "INTEGER DEFAULT 0"),
    ("run_id", "TEXT DEFAULT ''"),
)

# 台账行固定的列顺序：`download_list` 的 SELECT 与 `_download_row` 的下标都按它来，
# 加列只能往后追加（老调用方拿到的是 dict，不受影响）。
_DL_COLUMNS = (
    "key", "number", "title", "actor", "thumb", "size", "hash", "path", "downloader",
    "state", "source", "created_at", "completed_at", "updated_at", "hidden",
    "version_tags", "emby_id", "failed_reason",
)
_DL_SELECT = ", ".join(_DL_COLUMNS)

# 两套合并规则共用同一段 INSERT，只有 DO UPDATE 那一段不同（并排放着好对照）：
#   _DL_UPSERT —— 提交下载 / 队列完成登记：**非空就覆盖**（谁最后登记听谁的）
#   _DL_SEED   —— Emby 库里补种 / 老队列迁移：**只补空，绝不覆盖已有非空值**
# seed 为什么要更保守：它的来源是 Emby 库，name/path 是从文件名派生的弱信息，而插件提交下载
# 写进来的 title/number/path 是权威口径（javdb 标题、真实的下载保存路径）；seed 每次打开历史页
# 都会跑一遍，允许覆盖就等于让库里的写法反复把权威值顶掉。
# 为什么「不覆盖」落到 SQL 里，而不是先读出来在 Python 里挑字段：同一番号会被多条路径反复登记
# （提交下载只有番号+hash+路径，队列完成才有状态），而补种与迁移可能同时在跑；先读后写中间有
# 窗口，晚写的会拿空值盖掉刚攒下的信息。
_DL_INSERT = """
INSERT INTO downloads(key, number, title, actor, thumb, size, hash, path, downloader,
                      state, source, created_at, completed_at, updated_at, hidden,
                      version_tags, emby_id, failed_reason)
VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?,?)
ON CONFLICT(key) DO UPDATE SET
"""

# size 的「空」是 0（台账里 0 表示未知），文本列的「空」是空串；IFNULL 顺手兜住 NULL。
# `version_tags` 的「空」是 `'{}'`（与列默认值同口径：没拿到版本信息 ≠ 没有版本信息）——
# 不这么写的话，任何一次不带版本标签的普通登记（如队列完成）都会把已记下的标签抹成 `{}`。
_DL_UPSERT = _DL_INSERT + """
  number       = CASE WHEN excluded.number <> '' THEN excluded.number ELSE downloads.number END,
  title        = CASE WHEN excluded.title <> '' THEN excluded.title ELSE downloads.title END,
  actor        = CASE WHEN excluded.actor <> '' THEN excluded.actor ELSE downloads.actor END,
  thumb        = CASE WHEN excluded.thumb <> '' THEN excluded.thumb ELSE downloads.thumb END,
  size         = CASE WHEN excluded.size > 0 THEN excluded.size ELSE downloads.size END,
  hash         = CASE WHEN excluded.hash <> '' THEN excluded.hash ELSE downloads.hash END,
  path         = CASE WHEN excluded.path <> '' THEN excluded.path ELSE downloads.path END,
  downloader   = CASE WHEN excluded.downloader <> '' THEN excluded.downloader ELSE downloads.downloader END,
  state        = CASE WHEN excluded.state <> '' THEN excluded.state ELSE downloads.state END,
  source       = CASE WHEN excluded.source <> '' THEN excluded.source ELSE downloads.source END,
  created_at   = downloads.created_at,
  completed_at = CASE WHEN downloads.completed_at <> '' THEN downloads.completed_at
                      ELSE excluded.completed_at END,
  updated_at   = excluded.updated_at,
  hidden       = 0,                -- 用户又下了一遍：之前「移除记录」的墓碑就此解除
  version_tags = CASE WHEN excluded.version_tags NOT IN ('', '{}') THEN excluded.version_tags
                      ELSE downloads.version_tags END,
  emby_id      = CASE WHEN excluded.emby_id <> '' THEN excluded.emby_id ELSE downloads.emby_id END,
  failed_reason = CASE WHEN excluded.failed_reason <> '' THEN excluded.failed_reason
                       ELSE downloads.failed_reason END
"""

# 与 _DL_UPSERT 逐行对照：前八列（外加 source）都换成「只补空」，state / completed_at /
# updated_at 三条规则保持不变 —— 补种要能把记录标成已下载并补上完成时间，那是它的本职。
_DL_SEED = _DL_INSERT + """
  number       = CASE WHEN IFNULL(downloads.number, '') = '' THEN excluded.number ELSE downloads.number END,
  title        = CASE WHEN IFNULL(downloads.title, '') = '' THEN excluded.title ELSE downloads.title END,
  actor        = CASE WHEN IFNULL(downloads.actor, '') = '' THEN excluded.actor ELSE downloads.actor END,
  thumb        = CASE WHEN IFNULL(downloads.thumb, '') = '' THEN excluded.thumb ELSE downloads.thumb END,
  size         = CASE WHEN IFNULL(downloads.size, 0) = 0 THEN excluded.size ELSE downloads.size END,
  hash         = CASE WHEN IFNULL(downloads.hash, '') = '' THEN excluded.hash ELSE downloads.hash END,
  path         = CASE WHEN IFNULL(downloads.path, '') = '' THEN excluded.path ELSE downloads.path END,
  downloader   = CASE WHEN IFNULL(downloads.downloader, '') = '' THEN excluded.downloader
                      ELSE downloads.downloader END,
  state        = CASE WHEN excluded.state <> '' THEN excluded.state ELSE downloads.state END,
  source       = CASE WHEN IFNULL(downloads.source, '') = '' THEN excluded.source ELSE downloads.source END,
  created_at   = downloads.created_at,
  completed_at = CASE WHEN downloads.completed_at <> '' THEN downloads.completed_at
                      ELSE excluded.completed_at END,
  updated_at   = excluded.updated_at,
  hidden       = downloads.hidden,  -- 补种绝不解除墓碑：用户删过的记录不能被库里种回来
  version_tags = CASE WHEN IFNULL(downloads.version_tags, '') IN ('', '{}') THEN excluded.version_tags
                      ELSE downloads.version_tags END,
  emby_id      = CASE WHEN IFNULL(downloads.emby_id, '') = '' THEN excluded.emby_id
                      ELSE downloads.emby_id END,
  failed_reason = CASE WHEN IFNULL(downloads.failed_reason, '') = '' THEN excluded.failed_reason
                       ELSE downloads.failed_reason END
"""

#: `meta` 的后加列（老库走 ALTER 补，保留给 `_repair_columns` 结构自愈用）。
_META_ADD_COLUMNS = (
    ("field_sources_json", "TEXT DEFAULT '{}'"),
)

# 判定「这条 SQL 是读」的首关键字：`_exec` 据此决定要不要持锁（写一律持锁）。
# 只认死这几种，其余（含 `WITH …`，它可能是 CTE 包着的写）统统按写处理 —— 判断错的方向
# 必须是「多持一把锁」，绝不能是「写了却没持锁」。
_READ_VERBS = frozenset({"SELECT", "PRAGMA", "EXPLAIN", "VALUES"})


def _is_read_sql(sql: Any) -> bool:
    """这条 SQL 是不是只读的（`_exec` 的持锁判据）。"""
    text = str(sql or "").lstrip()
    if not text:
        return False
    return text.split(None, 1)[0].upper() in _READ_VERBS


def _now() -> str:
    """当前时间字符串，统一写库格式。"""
    return time.strftime("%Y-%m-%d %H:%M:%S")


def _repair_columns(conn: sqlite3.Connection) -> None:
    """补列（v1 基线 + **结构自愈**）：`task` / `downloads` / `scrape_log` / `meta`。

    全部"先看列在不在再 ALTER"，幂等；**绝不 DROP 重建** —— 用户的台账、日志、任务不能丢。
    单独抽成一个函数是为了两处都用它：版本门控里的 v1 迁移，以及"版本表说已迁过、但列真的缺了"
    （人工 DROP / 半截迁移）时的自愈 —— 后者**只补列、不改版本**。
    """
    # 兼容旧库：rule/source 是后加的列，缺失时补上（SQLite 无 IF NOT EXISTS 语法）
    for name, decl in (("rule", "TEXT"), ("source", "TEXT DEFAULT 'manual'")):
        try:
            conn.execute(f"ALTER TABLE task ADD COLUMN {name} {decl}")
        except sqlite3.OperationalError:
            pass
    # pending 是 0.6.0 后加的列（任务卡上的「PT/BT 待确认」/「所有源均未找到」标记）。
    # updated_at 是 0.8.0（P1-7）加的列 —— 条件写要能看出"这条什么时候动过"。
    # 两列在老行上读出来都是空串（不是 NULL）：界面按空串显示"—"。
    task_cols = {r[1] for r in conn.execute("PRAGMA table_info(task)").fetchall()}
    for name, decl in (("pending", "TEXT DEFAULT ''"), ("updated_at", "TEXT DEFAULT ''")):
        if name in task_cols:
            continue
        try:
            conn.execute(f"ALTER TABLE task ADD COLUMN {name} {decl}")
        except sqlite3.OperationalError:
            pass
    # downloads：hidden 是 0.3.4 的墓碑列，v4 又加三条（见 `_DL_ADD_COLUMNS`）
    cols = {r[1] for r in conn.execute("PRAGMA table_info(downloads)").fetchall()}
    for name, decl in _DL_ADD_COLUMNS:
        if name in cols:
            continue
        try:
            conn.execute(f"ALTER TABLE downloads ADD COLUMN {name} {decl}")
        except sqlite3.OperationalError:
            pass
    # scrape_log：0.8.0 的 reason / http_status / run_id（日志是排障凭据）
    log_cols = {r[1] for r in conn.execute("PRAGMA table_info(scrape_log)").fetchall()}
    for name, decl in _SL_ADD_COLUMNS:
        if name in log_cols:
            continue
        try:
            conn.execute(f"ALTER TABLE scrape_log ADD COLUMN {name} {decl}")
        except sqlite3.OperationalError:
            pass
    # meta：0.8.0 的 field_sources_json
    meta_cols = {r[1] for r in conn.execute("PRAGMA table_info(meta)").fetchall()}
    for name, decl in _META_ADD_COLUMNS:
        if name in meta_cols:
            continue
        try:
            conn.execute(f"ALTER TABLE meta ADD COLUMN {name} {decl}")
        except sqlite3.OperationalError:
            pass


#: 全部索引（**统一在这里、且只在补列之后建**）。列与 `meta_due()` 的 ORDER BY 逐字对齐。
_INDEXES: "Tuple[Tuple[str, str], ...]" = (
    ("idx_downloads_completed", "downloads(completed_at DESC, created_at DESC)"),
    ("idx_meta_next_retry", "meta(next_retry_at, updated_at)"),
    ("idx_meta_last_scraped", "meta(last_scraped_at, updated_at)"),
    ("idx_media_item_key", "media_item(key)"),
    ("idx_media_item_emby", "media_item(emby_id)"),
    ("idx_scrape_log_source", "scrape_log(source_name, id DESC)"),
    ("idx_scrape_log_run", "scrape_log(run_id)"),
    ("idx_site_snapshot_fetched", "site_snapshot(fetched_at)"),
    # 0.9.0 演员线：`actor_due()` 的 WHERE + ORDER BY（next_retry / last_scraped_at）与队列领取
    # 各一条。列序与 SQL 逐字对齐，且**只在这里建**（补齐列之后，单条失败只 warning）。
    ("idx_actor_next_retry", "actor(next_retry, last_scraped_at)"),
    ("idx_actor_last_scraped", "actor(last_scraped_at)"),
    ("idx_actor_queue_state", "actor_queue(state, created_at)"),
    # 影片记忆：`memory_list()` 的 ORDER BY（last_seen_at DESC, updated_at DESC）逐字对齐。
    ("idx_film_memory_updated", "film_memory(updated_at DESC, last_seen_at DESC)"),
)


def _ensure_indexes(conn: sqlite3.Connection) -> None:
    """建全部索引。**必须在补列之后调用**（列还不存在时 `CREATE INDEX` 会直接报错）。

    单条失败只记日志、继续建下一条：索引是**性能**优化，不是数据完整性的一部分 ——
    某个老库的列真出问题时，宁可少一条索引也不该让插件起不来（2026-10-15 的教训）。
    """
    for name, target in _INDEXES:
        try:
            conn.execute(f"CREATE INDEX IF NOT EXISTS {name} ON {target}")
        except sqlite3.OperationalError as error:
            logger.warning(f"AVHelper 建索引 {name} 失败（跳过，不影响功能）：{error}")


def _migrate_v2(conn: sqlite3.Connection) -> None:
    """迁移 v2（0.9.0 演员线）：建 `actor` / `actor_queue` 两张表。

    建表落在**迁移函数**里（而不是散落的 try/except ALTER）：`_MIGRATIONS` 是"这个库走在
    哪一版"的唯一执行序列，`schema_meta.schema_version` 与它一一对应 —— 表结构一次性建全，
    之后要改就再追加一条 v3，绝不回头改这一条。
    `IF NOT EXISTS` 让它天然幂等：老库上反复 init()、以及"版本已是 2 但表被手工 DROP"都收敛。
    **索引不在这里建**：老库的 actor 表可能来自半截迁移（缺列），建索引失败会打挂插件启动
    —— 统一放到 `_ensure_indexes()`（2026-10-15 的真机教训）。
    """
    conn.executescript(_SCHEMA_ACTOR)


#: schema 版本 + **有序**迁移表（P1-8）。加迁移 = 往后面追加一条，**不改已有条目**。
#: 版本号只增不减；`schema_meta.schema_version` 是"这个库走在哪一版"的唯一真值。
def _migrate_v3(conn: sqlite3.Connection) -> None:
    """迁移 v3（0.9.0 修复）：把 `meta` 里 `T` 分隔的时间戳统一改写成空格分隔。

    病根：`scraper.apply_backoff()` 过去写 `2026-10-21T03:00:00`，而 `meta_due()` 拿它跟
    `time.strftime("%Y-%m-%d %H:%M:%S")` 做**字典序比较** —— `'T'(0x54) > ' '(0x20)`，
    于是同一天到点的行被判成「还没到」，Tier1 退避要等**日期翻页**才被领走（6h 退化成「明天再说」）。
    写入侧已同步改成空格分隔，这里把存量行就地改写，两边收敛到同一口径。

    幂等：`WHERE ... LIKE '%T%'` 跑第二遍就是 0 行；列缺失（更老的老库）只 warning、不抛。
    """
    for column in ("next_retry_at", "last_scraped_at"):
        try:
            conn.execute(f"UPDATE meta SET {column}=REPLACE({column},'T',' ') "
                         f"WHERE {column} LIKE '%T%'")
        except sqlite3.OperationalError as error:                # 老库可能还没有这一列
            logger.warning(f"AVHelper 迁移 v3：改写 meta.{column} 失败（跳过）：{error}")


_SCHEMA_VERSION = 3
_MIGRATIONS: "List[Tuple[int, str, Callable[[sqlite3.Connection], None]]]" = [
    (1, "task/downloads/scrape_log/meta 补列", _repair_columns),
    (2, "actor", _migrate_v2),
    (3, "meta 时间戳统一成空格分隔", _migrate_v3),
]

#: 任务状态清单（0.8.0 / P1-7 / 0.9.2 A1）：**只加不改**，改一个旧值就等于让历史行"状态未知"。
#:
#: - `await`      待确认（搜到候选、等用户点下载）—— **唯一**允许认领下载的状态
#: - `submitting` 已认领、正在提交下载器（0.9.2 A1 加的原子占位态；同一任务只有一次提交能赢）。
#:                它是一瞬间的中间态：成功 → `pushed`、其余出口 → 放回 `await`。
#:                进程死在中间时会卡住，`init_plugin` 里 `task_recover_submitting()` 把它们放回去。
#: - `pushed`     已提交下载器（种子在里面跑）
#: - `canceled`   用户取消（只在 `await` 时允许 → `task_set_state(only_from=("await",))`）
#: - `failed`     下载失败 / 所有源都没找到（`pending` 里带标记）
TASK_STATES: Tuple[str, ...] = ("await", "submitting", "pushed", "canceled", "failed")

#: 「正在提交下载」的中间态（A1 的认领值）。见 `TASK_STATES`。
TASK_SUBMITTING = "submitting"


# 通知元信息里「发布源」永远是最后一段：「发布源：<站点> / <发布组> 发布」
_PUBLISHER_TAIL_RE = re.compile(r"发布源：\s*(?P<site>[^/·]+?)\s*/\s*(?P<group>[^·]+?)\s*$")


def _fix_publisher_meta(meta: str) -> str:
    """读通知时顺手纠正「发布源」的重复文案（旧版把站点兜底成了发布组）。

    「… ·  发布源：馒头 / 馒头 发布 发布」→「… ·  发布源：馒头」；其余元信息原样保留，
    认不出来就原样返回（幂等，所以不必改库）。
    """
    text = str(meta or "")
    hit = _PUBLISHER_TAIL_RE.search(text)
    if not hit:
        return text
    site = hit.group("site").strip()
    group = re.sub(r"(\s*发布)+$", "", hit.group("group").strip()).strip()
    if not site or group.replace(" ", "") in ("", site):
        label = site or group
    elif group.endswith("发布"):
        label = f"{site} / {group}"
    else:
        label = f"{site} / {group} 发布"
    return text[:hit.start()] + "发布源：" + label


def _to_int(value: Any) -> int:
    """字节数收敛成非负整数：台账的 size 列是字节（INTEGER），0 表示未知。

    调用方给的东西不保证是这个形状（老队列里存的是「1.2 GB」这种展示文本，由 tasks.py
    换成字节再进来；外部补种可能给字符串数字）。这里只保证落库类型干净——认不出来一律 0，
    绝不让 SQLite 把文本塞进整数列：列里出现文本，界面的「大小」就会算出乱数。
    """
    if isinstance(value, bool):
        return int(value)
    if isinstance(value, (int, float)):
        return max(int(value), 0)
    text = str(value or "").strip()
    try:
        return max(int(float(text)), 0)
    except (TypeError, ValueError, OverflowError):
        return 0


def _json_text(value: Any, default: str = "{}") -> str:
    """写 JSON 列：dict/list 直接序列化，字符串原样（调用方可能已经序列化过），空值给默认。"""
    if value is None:
        return default
    if isinstance(value, str):
        text = value.strip()
        return text or default
    try:
        return json.dumps(value, ensure_ascii=False)
    except (TypeError, ValueError):
        return default


def _json_list(value: Any) -> List[str]:
    """读 JSON 列里的**字符串数组**：认不出来 / 非数组 / 非字符串项一律丢掉，只回干净的列表。"""
    if isinstance(value, (list, tuple)):
        items: Any = value
    else:
        text = str(value or "").strip()
        if not text:
            return []
        try:
            items = json.loads(text)
        except ValueError:
            return []
    if not isinstance(items, (list, tuple)):
        return []
    return [str(item) for item in items if isinstance(item, str) and item]


class Store:
    """插件自有数据的唯一入口（线程安全；每线程一条长连接 + 写锁）。"""

    def __init__(self, db_path: Optional[Path] = None):
        # 默认路径在调用时向 `paths` 取：`paths.configure()` 之后数据根才定型，
        # 写成默认参数会在模块导入那一刻被固化成老路径。
        self.db_path = Path(db_path) if db_path else paths.db_path()
        # RLock 而不是 Lock：读改写型方法（kv_update / _download_merge / meta_upsert…）自己持锁，
        # 而它们调用的 `_connect()` 在「库文件刚被建成空库」时还要再进一次锁建表（同一线程重入）。
        # 跨线程的互斥语义与 Lock 完全一致，写操作仍旧串行。
        self._lock = threading.RLock()
        # 线程本地连接：`sqlite3` 连接不能跨线程用（check_same_thread 保持默认 True），
        # 所以「复用连接」只能是**每线程一条**。
        self._local = threading.local()

    # ---------- 基础：连接 / 建表 / 迁移 ----------

    def _db_ident(self) -> Any:
        """库文件的身份 `(st_dev, st_ino)`；文件不在时 None。"""
        try:
            stat = os.stat(self.db_path)
        except OSError:
            return None
        return (stat.st_dev, stat.st_ino)

    def _close_local(self) -> None:
        """关掉本线程这条连接（幂等）。"""
        conn = getattr(self._local, "conn", None)
        self._local.conn = None
        self._local.ident = None
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass

    def close(self) -> None:
        """关掉**本线程**的连接（测试与优雅收尾用；不影响别的线程）。"""
        self._close_local()

    def _connect(self) -> sqlite3.Connection:
        """取本线程的长连接；文件被换掉/连接坏掉时**按需重开**，不做僵尸。

        为什么要认文件身份：`docker cp` 部署会把 db 文件整个换掉（新 inode），而旧连接
        仍然指着已被删除的那个 inode —— 继续用它就是「写进空气里」：接口全 200、数据全丢。
        所以复用前先比 `(st_dev, st_ino)`，对不上就关掉重开；再叠一次 `SELECT 1` 健康检查兜底
        （文件大小/内容被原地改写这类识别不出的情况，SQLite 自己还有文件变更计数校验）。
        新建的库文件（或 0 字节文件）顺手建表：否则「换了库文件」之后每个调用都撞 no such table。
        """
        db_text = str(self.db_path)
        try:
            stat = os.stat(db_text)
            ident: Any = (stat.st_dev, stat.st_ino)
            fresh = stat.st_size == 0
        except OSError:
            ident = None        # 文件还不存在：马上会新建，算「新库」
            fresh = True

        conn = getattr(self._local, "conn", None)
        if conn is not None:
            if ident is not None and ident == getattr(self._local, "ident", None):
                try:
                    conn.execute("SELECT 1")
                    return conn
                except sqlite3.Error:
                    pass        # 连接坏了（磁盘/文件被换）：下面重开
            self._close_local()

        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(db_text)
        # PRAGMA 是 per-connection 的：只在建库时设一次不够，每条新连接都要重设。
        # `journal_mode` 是**库级且持久化**的（写进库头），所以只在 init() 里设一次。
        conn.execute(f"PRAGMA busy_timeout={BUSY_TIMEOUT_MS}")
        conn.execute("PRAGMA synchronous=NORMAL")
        conn.execute("PRAGMA foreign_keys=ON")
        self._local.conn = conn
        self._local.ident = self._db_ident()
        if fresh:
            with self._lock:
                self._bootstrap(conn)
                conn.commit()
        return conn

    def init(self) -> None:
        """建库建表 + WAL 配置 + 老库迁移；**幂等**，可以反复跑（每次插件加载都会跑）。

        WAL 与 `busy_timeout` 是这一版的重点：MP 的接口走线程池、定时任务各占线程，
        没有 WAL 时「读」会把「写」顶成 database is locked。
        """
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with self._lock:
            conn = self._connect()
            # journal_mode 持久化在库头：这里设一次，之后每条新连接读到的都还是 wal。
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA synchronous=NORMAL")
            conn.execute(f"PRAGMA busy_timeout={BUSY_TIMEOUT_MS}")
            conn.execute("PRAGMA foreign_keys=ON")
            self._bootstrap(conn)
            conn.commit()

    def _bootstrap(self, conn: sqlite3.Connection) -> None:
        """建表 + 按 `_MIGRATIONS` 顺序补迁移（幂等）。`init()` 与「库文件被换成空库」两条路都走这里。

        0.8.0 / P1-8 的三条纪律（照 amane `sqlite_migrate.py`，不引入 Alembic）：
        ① **迁移前在线备份**（`conn.backup()`，直接 `cp` 会丢 WAL 里没 checkpoint 的数据）；
        ② `schema_meta` 记版本 + **有序** `_MIGRATIONS` 列表（不是散落的 try/except ALTER）；
        ③ 迁移失败不吞：备份失败只记日志（保险不是前置条件），迁移本身失败照旧抛出。
        """
        current = self._schema_version(conn)
        backup = ""
        if not self._is_fresh_db(conn) and current < _SCHEMA_VERSION:
            backup = self._backup_before_migrate(conn, current)
        conn.executescript(_SCHEMA)
        conn.executescript(_SCHEMA_SCHEMA_META)
        conn.executescript(_SCHEMA_SCRAPE_V4)
        # 演员表在迁移 v2 里也建一次（幂等，且版本账本靠它推进）；这里先建是为了让
        # "版本已是 2、表却被手工 DROP" 的老库自愈 —— 与 `_repair_columns` 的两处调用同一思路。
        conn.executescript(_SCHEMA_ACTOR)
        # 影片记忆：`IF NOT EXISTS` 幂等建表，老库升级与「表被手工 DROP」的自愈都收敛到这一句。
        conn.executescript(_SCHEMA_FILM_MEMORY)
        for version, name, apply in _MIGRATIONS:
            if version <= current:
                continue
            apply(conn)
            self._schema_record(conn, version, name, backup=backup)
        # 结构自愈（P1-8）：版本表说"已迁过"，但某个列真的缺了（人工 DROP / 半截迁移）时只补列、
        # **不改版本**。补列是幂等的（4 次 PRAGMA + 命中即跳过），代价可以忽略；
        # 不这么做的话，一次中断的 init() 之后就得手工修库。
        _repair_columns(conn)
        if "target" not in {r[1] for r in conn.execute("PRAGMA table_info(notice)")}:
            conn.execute("ALTER TABLE notice ADD COLUMN target TEXT DEFAULT ''")
        # ★ 索引**必须**在补列之后建（2026-10-15 部署实测的真缺陷）：
        #   建表脚本里写着 `CREATE INDEX ... ON scrape_log(run_id)`，而老库的 scrape_log
        #   是**已存在的表**（`IF NOT EXISTS` 不会重建它），补列又排在后面 →
        #   索引引用一个还不存在的列，init() 直接 `no such column: run_id`、插件起不来。
        #   本机测试没抓到是因为造老库时只造了"缺列的 downloads"，没造"缺列的 scrape_log"。
        _ensure_indexes(conn)
        # 数据面（安全批次一 H-1）：老库的 `task.cands` 里还躺着**明文**换票配方 ——
        # 挪进 `task_secret` 再重写那一行。幂等：第二遍已经没东西可挪了。
        self._seal_legacy_task_recipes(conn)
        conn.commit()

    def _seal_legacy_task_recipes(self, conn: sqlite3.Connection) -> int:
        """把老库里 `task.cands[*]._enclosure` 挪进 `task_secret`，返回处理的任务数。

        升级前存下的任务体带着明文配方（base64 只是编码）；不迁移的话，这些行会一直
        在库与库备份里裸着。迁移后 `cands` 里没有配方、`task_secret` 里是密文，
        下载路径不受影响（`TaskEngine._with_enclosure()` 会读回来）。
        """
        try:
            rows = conn.execute("SELECT id, cands FROM task").fetchall()
        except sqlite3.OperationalError:            # pragma: no cover - 极端老库
            return 0
        moved = 0
        for tid, raw in rows:
            try:
                cands = json.loads(raw or "[]")
            except ValueError:
                continue
            if not isinstance(cands, list):
                continue
            secrets: Dict[str, str] = {}
            clean: List[Any] = []
            for index, cand in enumerate(cands):
                if isinstance(cand, dict) and str(cand.get("_enclosure") or ""):
                    secrets[f"i{index}"] = str(cand["_enclosure"])
                    cand = {k: v for k, v in cand.items() if k != "_enclosure"}
                clean.append(cand)
            if not secrets:
                continue
            conn.execute(
                "INSERT OR REPLACE INTO task_secret(task_id, data, updated_at) VALUES(?,?,?)",
                (str(tid), recipevault.seal(json.dumps(secrets, ensure_ascii=False)), _now()),
            )
            conn.execute("UPDATE task SET cands=? WHERE id=?",
                         (json.dumps(clean, ensure_ascii=False), str(tid)))
            moved += 1
        if moved:
            logger.info(f"AVHelper 已把 {moved} 条老任务的换票配方移进 task_secret（密文）")
        return moved

    def schema_info(self) -> Dict[str, Any]:
        """schema 版本与最近一次迁移记录（排障用）。

        `version` 是 `schema_meta.schema_version`；老库（没有这张表）读出来是 0。
        `backup` 是迁移前那份 `.bak` 的路径（没迁过 / 备份失败则为空串）。
        """
        conn = self._connect()
        try:
            rows = dict(conn.execute("SELECT key, val FROM schema_meta").fetchall())
        except sqlite3.OperationalError:
            rows = {}
        return {
            "version": _to_int(rows.get("schema_version")),
            "target": _SCHEMA_VERSION,
            "migrated_at": str(rows.get("schema_migrated_at") or ""),
            "note": str(rows.get("schema_note") or ""),
            "backup": str(rows.get("schema_backup") or ""),
        }

    def schema_version(self) -> int:
        """当前库的 schema 版本（0 = 0.7.x 及更早的老库）。"""
        return _to_int(self.schema_info().get("version"))

    # ---------- schema 版本与迁移备份（P1-8） ----------

    def _schema_version(self, conn: sqlite3.Connection) -> int:
        """这个库走在哪一版：没有 `schema_meta` 表（≤0.7.x）就是 0。"""
        try:
            rows = conn.execute(
                "SELECT val FROM schema_meta WHERE key='schema_version'").fetchall()
        except sqlite3.OperationalError:
            return 0
        return _to_int(rows[0][0]) if rows else 0

    @staticmethod
    def _is_fresh_db(conn: sqlite3.Connection) -> bool:
        """全新空库（一个业务表都没有）→ 没什么可备份的，别为它写一个 .bak 出来。"""
        rows = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name IN "
            "('meta','media_item','task','downloads','actor_alias','kv')").fetchall()
        return not rows

    def _schema_record(self, conn: sqlite3.Connection, version: int, name: str = "",
                       backup: str = "") -> None:
        """把版本与说明写进 `schema_meta`（`schema_version` 一行就是唯一真值）。"""
        conn.execute("INSERT OR REPLACE INTO schema_meta(key, val) VALUES('schema_version', ?)",
                     (str(int(version)),))
        conn.execute("INSERT OR REPLACE INTO schema_meta(key, val) VALUES('schema_migrated_at', ?)",
                     (_now(),))
        if name:
            conn.execute("INSERT OR REPLACE INTO schema_meta(key, val) VALUES('schema_note', ?)",
                         (str(name),))
        if backup:
            conn.execute("INSERT OR REPLACE INTO schema_meta(key, val) VALUES('schema_backup', ?)",
                         (str(backup),))
        conn.commit()

    def _prune_backups(self, keep: int = 3) -> int:
        """只留最近 `keep` 份迁移备份，返回删掉的份数。

        备份被 `__init__.is_keep_file()` 保护（缓存清理不许碰它），所以数量得自己管 ——
        否则每升一版都多留一个**完整库**大小的文件，永远不回收。
        """
        try:
            files = sorted(self.db_path.parent.glob(f"{self.db_path.name}.pre-migrate-*.bak"),
                           key=lambda p: p.stat().st_mtime, reverse=True)
        except OSError:                                          # pragma: no cover - 防御
            return 0
        dropped = 0
        for stale in files[max(1, int(keep)):]:
            try:
                stale.unlink()
                dropped += 1
            except OSError:
                continue
        return dropped

    def _backup_before_migrate(self, conn: sqlite3.Connection, version: int) -> str:
        """迁移前用 SQLite **online backup API** 备份到 `<库名>.pre-migrate-v<旧版本>-<时间>.bak`。

        - 直接 `cp` 会丢掉 WAL 里还没 checkpoint 的数据（amane 同一条教训），所以用 `backup()`；
        - 备份失败**不阻断**迁移（它是保险不是前置条件），但要如实记 error 日志；
        - 备份文件名会被写进 `schema_meta.schema_backup`，且 `__init__.is_keep_file()` 认这个
          后缀 —— **否则每晚 4 点 `job_cacheclean` 的孤儿扫描会把它当缓存删掉**（P1-8 必改两处）。
        """
        try:
            stamp = time.strftime("%Y%m%d-%H%M%S")
            target = Path(f"{self.db_path}.pre-migrate-v{int(version)}-{stamp}.bak")
            dest = sqlite3.connect(str(target))
            try:
                conn.backup(dest)
            finally:
                dest.close()
            logger.info(f"AVHelper 迁移前已备份数据库：{target.name}")
            self._prune_backups()
            return str(target)
        except Exception as error:                              # noqa: BLE001 - 备份失败不阻断
            logger.error(f"AVHelper 迁移前备份失败（继续迁移）：{error}")
            return ""

    # ---------- 基础：内部读写原语 ----------

    def _exec(self, sql: str, args: tuple = (), fetch: bool = False) -> Any:
        """执行一条语句；`fetch=True` 时返回全部行。

        读（SELECT/PRAGMA/EXPLAIN/VALUES）直接走**本线程的长连接、不持锁**：WAL 下读与写互不
        阻塞，`film_view()` 那种高频读不再排在写锁后面（升级前每次调用都要开一次文件 + 抢锁）。
        写统一 `with self._lock:`，与升级前同样的互斥语义；出错回滚，绝不把半截事务留给下一条语句。
        """
        conn = self._connect()
        started = time.perf_counter()
        if _is_read_sql(sql):
            rows = _run(conn, sql, args, fetch)
            _log_slow(sql, (time.perf_counter() - started) * 1000)
            return rows
        with self._lock:
            try:
                rows = _run(conn, sql, args, fetch)
                conn.commit()
                _log_slow(sql, (time.perf_counter() - started) * 1000)
                return rows
            except Exception:
                try:
                    conn.rollback()
                except sqlite3.Error:
                    pass
                raise

    def _exec_count(self, sql: str, args: tuple = ()) -> int:
        """执行一条**写**语句并返回受影响行数（条件写要靠它判断"赢没赢"）。

        与 `_exec` 的写路径同一把锁、同一套回滚语义；只是把 `rowcount` 带出来 ——
        `_exec` 对所有写都返回 `None`（那是个被几十处调用的原语，不为一处需求改它的返回值）。
        """
        conn = self._connect()
        started = time.perf_counter()
        with self._lock:
            try:
                count = _run_count(conn, sql, args)
                conn.commit()
                _log_slow(sql, (time.perf_counter() - started) * 1000)
                return count
            except Exception:
                try:
                    conn.rollback()
                except sqlite3.Error:
                    pass
                raise

    # ---------- 收藏演员 ----------

    def fav_list(self) -> List[Dict[str, Any]]:
        """返回全部收藏演员。"""
        rows = self._exec(
            "SELECT name, zh, avatar FROM actor_fav ORDER BY added_at", fetch=True
        ) or []
        return [{"name": r[0], "zh": r[1] or "", "avatar": r[2] or ""} for r in rows]

    def fav_add(self, name: str, zh: str = "", avatar: str = "") -> None:
        """新增或更新一位收藏演员。"""
        self._exec(
            "INSERT INTO actor_fav(name, zh, avatar, added_at) VALUES(?,?,?,?) "
            "ON CONFLICT(name) DO UPDATE SET zh=excluded.zh, avatar=excluded.avatar",
            (name, zh, avatar, _now()),
        )

    def fav_del(self, name: str) -> None:
        """取消收藏。"""
        self._exec("DELETE FROM actor_fav WHERE name=?", (name,))

    # ---------- 演员备注 ----------
    # 与 `actor_fav` **刻意分成两张表**（不 JOIN、不设外键）：备注是"我给这个演员起的称呼"，
    # 与"有没有收藏"是两件事 —— 没收藏的演员（详情页/搜索里点进来的）也必须能写备注；
    # 取消收藏不该顺手把备注删掉，反过来也一样。

    def alias_map(self) -> Dict[str, str]:
        """返回全部非空备注：`{演员原名: 备注}`，前端拿它直接查表。

        空的（清除备注留下的行）**不返回**：调用方一律按"查不到就是没备注"处理，
        省得每个显示点都得再判一次空串。
        """
        rows = self._exec(
            "SELECT name, alias FROM actor_alias WHERE IFNULL(alias, '') <> ''", fetch=True
        ) or []
        return {str(r[0]): str(r[1]) for r in rows if str(r[0])}

    def alias_set(self, name: str, alias: str) -> None:
        """写入或更新一位演员的备注；`alias` 为空串 = 清除（删行）。"""
        key = str(name or "").strip()
        if not key:
            return
        text = str(alias or "").strip()
        if not text:
            self._exec("DELETE FROM actor_alias WHERE name=?", (key,))
            return
        self._exec(
            "INSERT INTO actor_alias(name, alias, updated_at) VALUES(?,?,?) "
            "ON CONFLICT(name) DO UPDATE SET alias=excluded.alias, "
            "updated_at=excluded.updated_at",
            (key, text, _now()),
        )

    # ---------- 订阅 ----------

    def sub_list(self) -> List[Dict[str, Any]]:
        """返回全部订阅（含规则）。"""
        rows = self._exec(
            "SELECT id, type, name, rule, hits, last_check, created_at FROM sub ORDER BY id",
            fetch=True,
        ) or []
        stats = self.kv_get("sub_results_v2", {}) or {}
        out = []
        for r in rows:
            try:
                rule = json.loads(r[3] or "{}")
            except ValueError:
                rule = {}
            out.append({
                "id": r[0], "type": r[1], "name": r[2], "rule": rule,
                "hits": int(r[4] or 0), "last": r[5] or "", "created": r[6] or "",
                "result": stats.get(str(r[0]), {}),
            })
        return out

    def sub_add(self, sub_type: str, name: str, rule: Dict[str, Any]) -> int:
        """新增订阅（同类型同名视为同一订阅，更新规则）。"""
        self._exec(
            "INSERT INTO sub(type, name, rule, hits, last_check, created_at) VALUES(?,?,?,0,?,?) "
            "ON CONFLICT(type, name) DO UPDATE SET rule=excluded.rule",
            (sub_type, name, json.dumps(rule, ensure_ascii=False), "", _now()),
        )
        rows = self._exec("SELECT id FROM sub WHERE type=? AND name=?", (sub_type, name), fetch=True)
        return int(rows[0][0]) if rows else 0

    def sub_update_rule(self, sid: int, rule: Dict[str, Any]) -> bool:
        return bool(self._exec_count("UPDATE sub SET rule=? WHERE id=?",
                                     (json.dumps(rule, ensure_ascii=False), sid)))

    def sub_samples(self, kind: str, name: str) -> list:
        """每个番号取最近一次订阅搜索的样本，避免重复计算。"""
        field = "actor" if kind == "actor" else "number"
        rows = self._exec(f"SELECT number,cands FROM task WHERE source='sub' AND {field}=? "
                          "ORDER BY rowid DESC LIMIT 50", (name,), fetch=True)
        samples = {}
        for number, raw in rows or []:
            if number in samples:
                continue
            try:
                data = json.loads(raw or "[]")
            except ValueError:
                continue
            if isinstance(data, list) and data:
                samples[number] = [x for x in data if isinstance(x, dict)]
        return list(samples.values())

    def actor_waiting(self, sub: Dict[str, Any], limit: int) -> list:
        """只轮询当前演员订阅未命中的活动任务，游标随插件重载保留。"""
        key = f"actor_retry:{sub['id']}"
        cursor = self.kv_get(key, 0)
        rows = self._exec(
            "SELECT rowid,number FROM task WHERE actor=? AND source='sub' AND state='await' "
            "AND pending IN ('none','pt-only') AND created_at>=? "
            "ORDER BY (rowid<=?),rowid LIMIT ?",
            (sub["name"], sub.get("created") or "", cursor, limit), fetch=True) or []
        if rows:
            self.kv_set(key, rows[-1][0])
        return [{"number": number} for _, number in rows]

    def sub_del(self, sid: int) -> None:
        """删除订阅。"""
        self._exec("DELETE FROM sub WHERE id=?", (sid,))
        self.kv_del(f"actor_retry:{sid}")

    def sub_touch(self, sid: int, hits: int) -> None:
        """记录一次检查：更新时间与累计命中数。"""
        self._exec("UPDATE sub SET hits=?, last_check=? WHERE id=?", (hits, _now(), sid))

    # ---------- 已知番号 ----------

    def known_all(self) -> List[str]:
        """返回全部已知番号。"""
        return [r[0] for r in (self._exec("SELECT number FROM known", fetch=True) or [])]

    def known_add(self, number: str, actor: str = "") -> None:
        """记录一个已知番号（订阅快照或已下载）。"""
        self._exec(
            "INSERT INTO known(number, actor, added_at) VALUES(?,?,?) "
            "ON CONFLICT(number) DO NOTHING",
            (number, actor, _now()),
        )

    # ---------- 搜索任务 ----------

    def task_list(self, limit: int = 50) -> List[Dict[str, Any]]:
        """返回最近的任务（含候选与打分）。"""
        rows = self._exec(
            "SELECT id, number, actor, cands, reason, state, thumb, auto, created_at, rule, source, pending "
            "FROM task ORDER BY (state='await') DESC, COALESCE(NULLIF(updated_at, ''), created_at) DESC, rowid DESC LIMIT ?",
            (limit,), fetch=True,
        ) or []
        return self._decode_tasks(rows)

    @staticmethod
    def _decode_tasks(rows):
        out = []
        for r in rows:
            try:
                cands = json.loads(r[3] or "[]")
            except ValueError:
                cands = []
            try:
                rule = json.loads(r[9] or "{}")
            except ValueError:
                rule = {}
            out.append({
                "id": r[0], "number": r[1], "actor": r[2] or "", "cands": cands,
                "reason": r[4] or "", "state": r[5] or "await", "thumb": r[6] or "",
                "auto": bool(r[7]), "created": r[8] or "", "rule": rule,
                "source": r[10] or "manual", "pending": r[11] or "",
            })
        return out

    def open_tasks(self) -> List[Dict[str, Any]]:
        """订阅查重只读活动任务标识，不受任务页 50 行上限影响。"""
        rows = self._exec("SELECT id,number,source,state FROM task WHERE state IN ('await','submitting')",
                          fetch=True) or []
        return [{"id": tid, "number": number, "source": source, "state": state}
                for tid, number, source, state in rows]

    def task_get(self, tid: str) -> Optional[Dict[str, Any]]:
        """按 id 取单个任务。"""
        rows = self._exec(
            "SELECT id, number, actor, cands, reason, state, thumb, auto, created_at, rule, source, pending "
            "FROM task WHERE id=?", (tid,), fetch=True,
        )
        return self._decode_tasks(rows)[0] if rows else None

    def task_add(self, task: Dict[str, Any]) -> None:
        """写入一条搜索任务（含生成它的订阅规则与任务来源，供后续下载沿用）。

        **换票配方不随任务体落库**（安全批次一 H-1）：`cands[*]._enclosure` 里是站点 API
        Key / Passkey，落进 `task.cands` 后任何一个把任务序列化的地方（接口响应、日志、库
        备份）都会带出去。这里先把它摘出来交给 `_task_secret_write()` 单独加密存放，
        `TaskEngine.download()` 提交前再经 `task_secrets()` 取回 —— 全仓只有这两处碰得到配方。
        """
        clean: List[Any] = []
        secrets: Dict[str, str] = {}
        for index, cand in enumerate(task.get("cands") or []):
            if isinstance(cand, dict):
                enclosure = str(cand.get("_enclosure") or "")
                if enclosure:
                    secrets[f"i{index}"] = enclosure
                    cand = {k: v for k, v in cand.items() if k != "_enclosure"}
            clean.append(cand)
        self._exec(
            "INSERT OR REPLACE INTO task(id, number, actor, cands, reason, state, thumb, auto, created_at, rule, source, pending) "
            "VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
            (task["id"], task["number"], task.get("actor", ""),
             json.dumps(clean, ensure_ascii=False),
             task.get("reason", ""), task.get("state", "await"),
             task.get("thumb", ""), 1 if task.get("auto") else 0, _now(),
             json.dumps(task.get("rule") or {}, ensure_ascii=False),
             str(task.get("source") or "manual"),
             str(task.get("pending") or "")),
        )
        self._task_secret_write(str(task["id"]), secrets)

    def _task_secret_write(self, tid: str, secrets: Dict[str, str]) -> None:
        """把一条任务的换票配方写进 `task_secret`（按候选下标索引）；空表就删行。"""
        if not secrets:
            self.task_secret_clear(tid)
            return
        self._exec(
            "INSERT OR REPLACE INTO task_secret(task_id, data, updated_at) VALUES(?,?,?)",
            (str(tid or ""),
             recipevault.seal(json.dumps(secrets, ensure_ascii=False)),
             _now()),
        )

    def task_secrets(self, tid: str) -> Dict[str, str]:
        """取回一条任务的换票配方（`{"i<下标>": enclosure}`）；没有 / 解不开回空字典。

        只给 `TaskEngine.download()` 用：配方**绝不进**任务体、也绝不进任何接口响应。
        """
        rows = self._exec(
            "SELECT data FROM task_secret WHERE task_id=?", (str(tid or ""),), fetch=True,
        ) or []
        if not rows:
            return {}
        raw = recipevault.unseal(str(rows[0][0] or ""))
        if not raw:
            return {}
        try:
            data = json.loads(raw)
        except ValueError:
            return {}
        if not isinstance(data, dict):
            return {}
        return {str(k): str(v) for k, v in data.items() if str(v or "")}

    def task_secret_clear(self, tid: str) -> None:
        """删掉一条任务的换票配方（任务被删、或新任务体没有配方时清掉旧行）。"""
        self._exec("DELETE FROM task_secret WHERE task_id=?", (str(tid or ""),))

    def task_set_state(self, tid: str, state: str, *, only_from: Any = None) -> bool:
        """更新任务状态；`only_from` 给了就**条件写**（P1-7 / 0.8.0），返回是否真的改到了。

        - 无条件（`only_from=None`）：记录"已经发生的事"（例：种子推进下载器 → `pushed`）。
        - 条件（`only_from=("await",)`）：**做判断**（例：取消待确认任务）。
          老写法是"读 state → 比对 → 写"，两次操作之间别人把任务推成 `pushed` 时，
          `canceled` 会把事实盖掉（用户看到"已取消"，下载器里却在跑）。
          条件写把判断交给一条 SQL：`UPDATE … WHERE state IN (…)`，靠受影响行数判断赢没赢。

        `TASK_STATES` 是这套取值的清单（**只加不改**）。
        """
        allowed = [str(item) for item in only_from] if only_from else []
        if allowed:
            marks = ",".join("?" * len(allowed))
            count = self._exec_count(
                f"UPDATE task SET state=?, updated_at=? WHERE id=? AND state IN ({marks})",
                (str(state or ""), _now(), str(tid or ""), *allowed))
        else:
            count = self._exec_count("UPDATE task SET state=?, updated_at=? WHERE id=?",
                                     (str(state or ""), _now(), str(tid or "")))
        return bool(count)

    def task_recover_submitting(self, before: str) -> List[Dict[str, Any]]:
        """把卡在 `submitting` 且 `updated_at` 早于 `before` 的任务放回 `await`，返回恢复的行。

        用途（0.9.2 A1 的收尾）：进程可能死在「认领成功、还没写终态」之间 —— 种子可能已经推进
        下载器了，也可能没有。这类任务既不显示在待确认里，也永远不会再被认领，只能靠启动时
        兜一把。`before` 传时间戳串（与库里同一个 `%Y-%m-%d %H:%M:%S` 口径），调用方负责留出
        「正常提交肯定做完」的余量。

        返回 `[{id, number}]`，调用方据此发通知（让用户去下载器核对到底有没有下单）。
        """
        stamp = str(before or "").strip()
        if not stamp:
            return []
        rows = self._exec(
            "SELECT id, number FROM task WHERE state=? AND updated_at < ?",
            (TASK_SUBMITTING, stamp), fetch=True,
        ) or []
        recovered: List[Dict[str, Any]] = []
        for row in rows:
            tid = str(row[0] or "")
            if tid and self.task_set_state(tid, "await", only_from=(TASK_SUBMITTING,)):
                recovered.append({"id": tid, "number": str(row[1] or "")})
        return recovered

    # ---------- 通知 ----------

    def notice_add(self, notice: Dict[str, Any]) -> None:
        """写入一条通知记录并只保留最近 200 条。"""
        self._exec(
            "INSERT INTO notice(kind, title, type, body, meta, image, created_at, target) VALUES(?,?,?,?,?,?,?,?)",
            (notice.get("kind", ""), notice.get("title", ""), notice.get("type", ""),
             notice.get("body", ""), notice.get("meta", ""), notice.get("image", ""), _now(),
             str(notice.get("target") or "")[:160]),
        )
        self._exec(
            "DELETE FROM notice WHERE id NOT IN (SELECT id FROM notice ORDER BY id DESC LIMIT 200)"
        )

    def notice_list(self) -> List[Dict[str, Any]]:
        """返回通知（新到旧）；老记录的「发布源」重复文案在这里顺手纠正。"""
        rows = self._exec(
            "SELECT kind, title, type, body, meta, image, created_at, target FROM notice ORDER BY id DESC",
            fetch=True,
        ) or []
        return [{"kind": r[0], "title": r[1], "type": r[2], "body": r[3],
                 "meta": _fix_publisher_meta(r[4]), "image": r[5], "time": r[6], **({"target": r[7]} if r[7] else {})} for r in rows]

    def notice_clear(self) -> None:
        """清空通知。"""
        self._exec("DELETE FROM notice")

    # ---------- 通用键值（限流计数） ----------

    def kv_set(self, key: str, val: Any, ttl: int = 0) -> None:
        """写键值，ttl 秒后过期（0 表示不过期）。"""
        exp = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(time.time() + ttl)) if ttl else ""
        self._exec(
            "INSERT INTO kv(key, val, expires_at) VALUES(?,?,?) "
            "ON CONFLICT(key) DO UPDATE SET val=excluded.val, expires_at=excluded.expires_at",
            (key, json.dumps(val, ensure_ascii=False), exp),
        )

    def kv_update(self, key: str, fn: Callable[[Any], Any]) -> Any:
        """原子读改写：`fn(旧值) -> 新值`，读与写在同一次持锁里完成。

        下载队列这种「多处都在改的同一份数据」必须走这里：先 `kv_get` 拿快照、算完再 `kv_set`
        整份写回，并发时后写的会把别人刚插入的条目冲掉（实测丢过一条已成功下载的记录）。
        只给无 TTL 的键用，过期时间一律写空。
        """
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute("SELECT val, expires_at FROM kv WHERE key=?", (key,)).fetchone()
                current = None
                if row:
                    raw, exp = row
                    if exp and exp < _now():
                        conn.execute("DELETE FROM kv WHERE key=?", (key,))
                    else:
                        try:
                            current = json.loads(raw)
                        except ValueError:
                            current = None
                new = fn(current)
                conn.execute(
                    "INSERT INTO kv(key, val, expires_at) VALUES(?,?,?) "
                    "ON CONFLICT(key) DO UPDATE SET val=excluded.val, expires_at=excluded.expires_at",
                    (key, json.dumps(new, ensure_ascii=False), ""),
                )
                conn.commit()
                return new
            except Exception:
                try:
                    conn.rollback()
                except sqlite3.Error:
                    pass
                raise

    def kv_get(self, key: str, default: Any = None) -> Any:
        """读键值，过期即删并返回默认值。"""
        rows = self._exec("SELECT val, expires_at FROM kv WHERE key=?", (key,), fetch=True)
        if not rows:
            return default
        val, exp = rows[0]
        if exp and exp < _now():
            self._exec("DELETE FROM kv WHERE key=?", (key,))
            return default
        try:
            return json.loads(val)
        except ValueError:
            return default

    def kv_del(self, key: str) -> None:
        """删除键值。"""
        self._exec("DELETE FROM kv WHERE key=?", (key,))

    # ---------- 文件缓存索引 ----------

    def cache_put(self, key: str, path: str, ttl: int) -> None:
        """登记一个缓存文件（用于 TTL 清理）。"""
        exp = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(time.time() + ttl))
        self._exec(
            "INSERT INTO cache_idx(key, path, expires_at) VALUES(?,?,?) "
            "ON CONFLICT(key) DO UPDATE SET path=excluded.path, expires_at=excluded.expires_at",
            (key, path, exp),
        )

    def cache_expired(self) -> List[Dict[str, str]]:
        """返回已过期的缓存文件记录。"""
        rows = self._exec(
            "SELECT key, path FROM cache_idx WHERE expires_at < ?", (_now(),), fetch=True
        ) or []
        return [{"key": r[0], "path": r[1]} for r in rows]

    def cache_all(self) -> List[Dict[str, str]]:
        """返回全部缓存文件记录（用于孤儿与容量治理）。"""
        rows = self._exec("SELECT key, path FROM cache_idx", fetch=True) or []
        return [{"key": r[0], "path": r[1]} for r in rows]

    def cache_drop(self, keys: List[str]) -> None:
        """从索引里移除若干 key。"""
        for k in keys:
            self._exec("DELETE FROM cache_idx WHERE key=?", (k,))

    # ---------- 下载台账 ----------
    #
    # 「下载过什么」在这里留下永久记录：文件被删、种子被清理都不影响它，界面据此打
    # 「已下载」徽标、避免重复下载。能传的字段就是建表列去掉 key / updated_at / hidden，全部下划线
    # 写法：number / title / actor / thumb / size / hash / path / downloader / state / source /
    # created_at / completed_at（接口层要前端的驼峰形状，由接口层自己转），v4 又加了
    # version_tags / emby_id / failed_reason。
    # `hidden` 只能通过 `download_delete` 置位（墓碑），不开放给写入方传。

    def download_upsert(self, number: str, **fields: Any) -> None:
        """登记一条下载（插入或就地合并）。番号归一化后做 key。

        合并规则：`number` 非空才覆盖展示番号；空字符串不覆盖已有值；`created_at` 只在首次
        写入时落；每次都写 `updated_at`；`state='downloaded'` 时补 `completed_at`（已有则不动）。
        v4 三个新字段同口径：`version_tags` 非空且非 `'{}'` 才覆盖、`emby_id` / `failed_reason`
        非空才覆盖（想显式清空请直接 `download_seed` 之外的老办法做不到 —— 台账不做"清空"语义，
        这是刻意的：空值一律当"这次没拿到"，不是"要抹掉"）。
        `version_tags` 可以直接给 dict/list（内部序列化），给串则原样存。
        """
        self._download_merge(number, number, fields)

    def download_seed(self, rows: List[Dict[str, Any]]) -> int:
        """批量登记（Emby 库里补种 / 老队列迁移用），返回**新插入**条数。

        合并规则比 `download_upsert` 保守一档：**只补空，绝不覆盖已有非空值**（`source` 也在内），
        只有 `state`（可升级成 downloaded）与空的 `completed_at` 照旧. 理由见 `_DL_SEED` 上面那段：
        seed 的来源是 Emby 库那种派生信息，而这里已有的值多半来自插件提交下载的权威口径。
        行里给 `number` 或 `key` 都行（Emby 索引本身就是按归一化 key 组织的）：只给 `key` 时
        展示番号留空，等后续带番号的登记来补——别把归一化结果当展示番号写进历史页。
        """
        inserted = 0
        for row in rows or []:
            if not isinstance(row, dict):
                continue
            number = str(row.get("number") or "")
            if self._download_merge(number or str(row.get("key") or ""), number, row,
                                    only_fill_empty=True):
                inserted += 1
        return inserted

    def download_list(self, sources: Optional[List[str]] = None) -> List[Dict[str, Any]]:
        """全量台账（不含被移除的墓碑行），完成时间新→旧；未完成的 `completed_at` 是空串，
        排序上自然落在最后。

        `sources` 给一组来源就只回那几种行（2026-10-12 加）：界面侧一律传
        `PLUGIN_SOURCES`，见 `__init__.py` 里 `_downloads_payload()` 的说明 ——
        `source='library'` 那批是「番号本来就在 Emby 库里」的补种行，不是这个插件下载的，
        对用户来说它们属于「已入库的番号」那一栏，不属于「下载历史」。
        `None`（默认）= 不过滤，给需要"全量台账"的调用方（诊断、导出）留着。
        """
        sql = f"SELECT {_DL_SELECT} FROM downloads WHERE hidden = 0"
        args: List[Any] = []
        picked = [str(s) for s in (sources or []) if str(s)]
        if picked:
            sql += f" AND source IN ({','.join('?' * len(picked))})"
            args.extend(picked)
        sql += " ORDER BY completed_at DESC, created_at DESC"
        rows = self._exec(sql, tuple(args), fetch=True) or []
        return [self._download_row(r) for r in rows]

    def download_map(self, sources: Optional[List[str]] = None) -> Dict[str, Dict[str, Any]]:
        """`归一化番号 → 行`（插件侧打「已下载」徽标用）；同样不回墓碑行。

        每个电影查一次库会把列表页拖慢（Emby 那套索引就是因此才做内存缓存的），
        调用方自己带 TTL 缓存，别每个番号调一次。`sources` 语义同 `download_list()`。
        """
        return {row["key"]: row for row in self.download_list(sources)}

    def download_delete(self, key_or_number: str) -> bool:
        """「移除记录」：打墓碑（`hidden=1`），**不是**物理删除。

        为什么必须留墓碑：`/downloads` 每次打开都从 Emby 库全量补种，真删的行下一轮就被库里的
        记录顶回来（用户点完「移除记录」几秒后又冒出来，比不给删更糟）。读法只回 `hidden=0`
        的行，所以对用户来说这条就此消失；行本身留着，用户重新下载时由 `download_upsert` 解除。
        台账里没有这个键时也占一行墓碑：否则下次补种照样会把它建出来。
        返回 True 表示「这条现在不会再出现在列表里」（幂等，重复移除同一个键仍返回 True）。
        """
        key = _norm_key(key_or_number)
        if not key:
            return False        # 归一不出 key 就无从打墓碑
        now = _now()
        self._exec(
            "INSERT INTO downloads(key, hidden, created_at, updated_at) VALUES(?,1,?,?) "
            "ON CONFLICT(key) DO UPDATE SET hidden=1, updated_at=excluded.updated_at",
            (key, now, now),
        )
        return True

    def download_clear_failure(self, key_or_number: str) -> bool:
        """撤掉一条「下载失败」：`state` 回到 `downloading`、清空 `failed_reason`，返回是否真撤掉一行。

        为什么要一个专门的写口（2026-11-26）：`download_upsert` 的合并规则是「非空才覆盖」，
        空串一律当「这次没拿到」，所以它**清不掉** `failed_reason`；而误判（宿主把 qB 的过渡态
        归一成 completed，见 `tasks.QUEUE_FAIL_STRIKES`）必须能整笔撤销，否则历史页会一直挂着
        一条假的「下载失败」，哪怕片子后来下完了（`_flush_done` 只改 state，原因列按口径留着）。

        只动 `state='failed'` 的行：一条已经 `downloaded` 的记录不该被这条路径降级回下载中。
        """
        key = _norm_key(key_or_number)
        if not key:
            return False
        return bool(self._exec_count(
            "UPDATE downloads SET state='downloading', failed_reason='', updated_at=? "
            "WHERE key=? AND state='failed'", (_now(), key)))

    def _download_merge(self, key_from: str, number: str, fields: Dict[str, Any],
                        only_fill_empty: bool = False) -> bool:
        """插入或就地合并一条台账，返回是否**新插入**。

        `key_from` 只用来归一化成主键，`number` 才是写进展示列的值——两者分开是因为 Emby
        索引只给得出归一化 key：补种时展示番号必须留空（等后续带番号的登记来补），
        不能把 `IPZZ961` 这种归一化结果当展示番号写进历史页。

        `only_fill_empty` 选合并规则：False=非空覆盖（`download_upsert`）、True=只补空
        （`download_seed`）。两条规则都落在 SQL 里，理由见 `_DL_UPSERT` / `_DL_SEED` 上面。

        读与写放在同一次持锁里（照 `kv_update` 的写法）：Emby 补种、老队列迁移、提交下载
        三个写入方可能同时在跑，「是不是新插入」要数得准，否则 `download_seed` 的条数会飘。
        """
        key = _norm_key(key_from)
        if not key:
            return False        # 归一不出 key 就登记不了，也不能拿空 key 占掉主键那一行
        now = _now()
        state = str(fields.get("state") or "")
        completed = str(fields.get("completed_at") or "")
        if not completed and state == "downloaded":
            completed = now     # 变成已下载时补完成时间；已有值由 SQL 保持不动
        created = str(fields.get("created_at") or "") or now
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with self._lock:
            conn = self._connect()
            try:
                exists = conn.execute(
                    "SELECT 1 FROM downloads WHERE key=?", (key,)
                ).fetchone() is not None
                source = str(fields.get("source") or "")
                if not exists:
                    # 建表默认值只在「这一列没出现在 INSERT 里」时生效，而这几列每次都要绑值
                    source = source or "plugin"
                    state = state or "downloading"
                conn.execute(_DL_SEED if only_fill_empty else _DL_UPSERT, (
                    key, str(number or ""), str(fields.get("title") or ""),
                    str(fields.get("actor") or ""), str(fields.get("thumb") or ""),
                    _to_int(fields.get("size")), str(fields.get("hash") or ""),
                    str(fields.get("path") or ""), str(fields.get("downloader") or ""),
                    state, source, created, completed, now,
                    _json_text(fields.get("version_tags"), "{}"),
                    str(fields.get("emby_id") or ""),
                    str(fields.get("failed_reason") or ""),
                ))
                conn.commit()
            except Exception:
                try:
                    conn.rollback()
                except sqlite3.Error:
                    pass
                raise
        return not exists

    @staticmethod
    def _download_row(row: Any) -> Dict[str, Any]:
        """一行 → dict（键名就是表列名：这是「台账行」本身，接口层再转前端形状）。

        `hidden` 也照原样给出去：读法已经滤掉墓碑行，这个字段留在行里是给调用方
        （以及测试）确认「墓碑确实解除了」用的，接口层不往外发。

        v4 三列**原样**给：`version_tags` 是 JSON **串**（列默认 `'{}'`），要对象请
        `json.loads`（`__init__.py` 的 `/downloads` 就是在这上面转出 `version_tags[]` 列表）；
        `emby_id` / `failed_reason` 是普通文本列。
        """
        return {
            "key": row[0], "number": row[1] or "", "title": row[2] or "",
            "actor": row[3] or "", "thumb": row[4] or "", "size": _to_int(row[5]),
            "hash": row[6] or "", "path": row[7] or "", "downloader": row[8] or "",
            "state": row[9] or "downloading", "source": row[10] or "plugin",
            "created_at": row[11] or "", "completed_at": row[12] or "",
            "updated_at": row[13] or "", "hidden": _to_int(row[14]),
            "version_tags": row[15] or "{}",
            "emby_id": row[16] or "",
            "failed_reason": row[17] or "",
        }

    # ---------- 影片记忆（看过 / 曾拥有 / 不收藏） ----------
    #
    # 设计见 `docs/AVHelper-影片记忆与防重下设计.md` §2。与台账的分工：台账只回答「本插件下过
    # 没有」，这里回答「这部片我有没有经历过」—— 不管是插件下的、在 Emby 里出现过的、还是
    # 用户手动标的。四条纪律：
    # ① 空串不覆盖已有非空展示字段（与 `_DL_SEED` 同一思路：后到的弱信息不许顶掉权威值）；
    # ② `sources_json` 只做并集；
    # ③ `status` 只许 `seen → discarded` 升级，降级必须显式 `unhide=True`（手动标记 / 重新下载）；
    # ④ `hidden=1` 是「忘掉记录」墓碑：被动写入（`unhide=False`）一律跳过，绝不种回来。

    #: `film_memory` 的列顺序（`memory_list` 的 SELECT 与 `_memory_row` 的下标按它来）。
    _FM_COLUMNS = (
        "key", "number", "title", "actor", "thumb", "status", "sources_json", "last_version",
        "note", "first_seen_at", "last_seen_at", "deleted_at", "hidden", "updated_at",
    )

    def memory_upsert(self, number: str, *, status: str = "", source: str = "", title: str = "",
                      actor: str = "", thumb: str = "", last_version: str = "", note: Any = None,
                      seen_at: str = "", unhide: bool = False, in_library: bool = False) -> bool:
        """写入或合并一条影片记忆，返回是否真的写了（墓碑行被被动写入跳过时返回 False）。

        - 主键 `emby.canon_key(number)`（解析不出回退 `norm_key`）；归一不出键返回 False；
        - `status`：`seen` / `discarded`；空串 = 不改。已有 `discarded` 只在 `unhide=True` 时才允许改回；
        - `source` 并进 `sources_json`；`note=None` 保留原值、传串（含空串）即显式更新；
        - `first_seen_at` 只在首次写入时落；`seen_at` 更新 `last_seen_at`（空则用当前时间）；
        - `in_library=True` 表示「此刻在 Emby 库里」→ 清空 `deleted_at`（Emby 被动快照用）；
        - `unhide=True` 才解除 `hidden=1`；被动写入遇到墓碑行直接跳过。
        """
        key = _memory_key(number)
        if not key:
            return False
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with self._lock:
            conn = self._connect()
            try:
                written = self._memory_upsert_conn(
                    conn, key, number, status=status, source=source, title=title, actor=actor,
                    thumb=thumb, last_version=last_version, note=note, seen_at=seen_at,
                    unhide=unhide, in_library=in_library,
                )
                conn.commit()
            except Exception:
                try:
                    conn.rollback()
                except sqlite3.Error:
                    pass
                raise
        return written

    def _memory_upsert_conn(self, conn: sqlite3.Connection, key: str, number: Any, *, status: str = "",
                            source: str = "", title: str = "", actor: str = "", thumb: str = "",
                            last_version: str = "", note: Any = None, seen_at: str = "",
                            unhide: bool = False, in_library: bool = False,
                            only_insert: bool = False) -> bool:
        """`memory_upsert` 的无锁内核：在**调用方给的连接**上合并一行，不 commit、不持锁。

        拆出来是为了批量路径（`memory_sync_emby` / `memory_seed_downloads`）能把几十条合入放进
        **一次** `with self._lock:` + **一次** `conn.commit()` —— NAS 慢盘上逐条加锁提交会卡顿、
        也更容易与 Emby 扫描撞锁。合并口径与 `memory_upsert` 的 docstring 一字不差，另加一条：
        `only_insert=True` 时**已有行一律跳过**（老台账回填用：不覆盖既有状态 / 备注 / 来源）。
        """
        now = _now()
        number_text = str(number or "").strip()
        note_text = None if note is None else str(note or "").strip()
        row = conn.execute(
            "SELECT number, title, actor, thumb, status, sources_json, last_version, note, "
            "first_seen_at, hidden, deleted_at FROM film_memory WHERE key=?", (key,)
        ).fetchone()
        exists = row is not None
        if exists and (only_insert or (_to_int(row[9]) and not unhide)):
            return False        # 只要新插入 / 墓碑：被动写入不碰（Emby 快照种不回来）
        if exists:
            old_sources = _json_list(row[5])
            new_status = str(row[4] or "seen")
            if status:
                # 升级随时允许；降级（discarded → seen）只在 unhide=True 时放行
                if not (new_status == "discarded" and status != "discarded" and not unhide):
                    new_status = str(status)
            fields = [
                _memory_number(number_text, row[0]), str(title or "") or row[1],
                str(actor or "") or row[2], str(thumb or "") or row[3],
            ]
            last_version_text = str(last_version or "") or row[6]
            note_final = row[7] if note_text is None else note_text
            first_seen = row[8] or now
            hidden = 0 if unhide else _to_int(row[9])
            deleted_at = "" if in_library else str(row[10] or "")
            sources = list(old_sources)
        else:
            new_status = str(status or "seen")
            fields = [number_text, str(title or ""), str(actor or ""), str(thumb or "")]
            last_version_text = str(last_version or "")
            note_final = "" if note_text is None else note_text
            first_seen = now
            hidden = 0
            deleted_at = ""
            sources = []
        src = str(source or "").strip()
        if src and src not in sources:
            sources.append(src)
        conn.execute(
            "INSERT OR REPLACE INTO film_memory(key, number, title, actor, thumb, status, "
            "sources_json, last_version, note, first_seen_at, last_seen_at, deleted_at, "
            "hidden, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (key, *fields, new_status, json.dumps(sources, ensure_ascii=False),
             last_version_text, note_final or "", first_seen, str(seen_at or "") or now,
             deleted_at or "", 1 if hidden else 0, now),
        )
        return True

    def memory_sync_emby(self, rows: List[dict]) -> Dict[str, int]:
        """Emby 曾入库被动快照：合入本次索引里出现过的番号，并给「消失的」补 `deleted_at`。

        **安全护栏**：`rows` 为空直接返回 —— Emby 断连 / 空索引时不得把全库误标成「已删除」。
        对每条非空番号以 `source='emby'` 合入（更新 `last_seen_at` / `last_version`、清
        `deleted_at`，**不解除 `hidden=1`**）；再对库里 `hidden=0`、含 `emby` 来源、尚未标记
        且不在本次集合里的记录补写 `deleted_at=now`。返回 `{"synced": n, "deleted": m}`。

        **单事务**：整批合入与消失标记放在同一次持锁、同一次 `commit()` 里（任一步抛异常整批
        回滚，不会出现"合入了一半、消失没标"的中间态），也不在循环里逐条加锁提交。
        """
        items = [row for row in (rows or []) if isinstance(row, dict)]
        if not items:
            return {"synced": 0, "deleted": 0}
        now = _now()
        synced = 0
        deleted = 0
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with self._lock:
            conn = self._connect()
            try:
                present: set = set()
                for row in items:
                    number = str(row.get("number") or "").strip()
                    if not number:
                        continue
                    key = _memory_key(number)
                    if not key:
                        continue
                    if self._memory_upsert_conn(
                        conn, key, number, source="emby", title=str(row.get("title") or ""),
                        last_version=str(row.get("versionSummary") or ""), seen_at=now,
                        in_library=True,
                    ):
                        synced += 1
                    present.add(key)
                stale = conn.execute(
                    "SELECT key FROM film_memory WHERE hidden=0 AND deleted_at='' "
                    "AND sources_json LIKE '%\"emby\"%'").fetchall()
                for (key,) in stale:
                    if str(key) in present:
                        continue
                    conn.execute("UPDATE film_memory SET deleted_at=?, updated_at=? WHERE key=?",
                                 (now, now, key))
                    deleted += 1
                conn.commit()
            except Exception:
                try:
                    conn.rollback()
                except sqlite3.Error:
                    pass
                raise
        return {"synced": synced, "deleted": deleted}

    def memory_seed_downloads(self, sources: Optional[List[str]] = None) -> int:
        """把升级前就在台账里的「已完成下载」幂等回填进影片记忆，返回**新插入**条数。

        影片记忆是 2026-11 加的表，在这之前用插件下过、后来把文件删掉的老片在 `film_memory`
        里没有行 —— 不回填的话它们永远进不了「全部记忆足迹」。只认 `hidden=0 AND
        state='downloaded' AND source IN (sources)`（默认 `PLUGIN_SOURCES`），以 `source='plugin'`、
        `status='seen'` 写入，带 `title/actor/thumb`、`last_version`（台账 `version_tags` 转摘要）、
        `seen_at=completed_at`（空则 `created_at`）。**只插不覆盖**（`only_insert`）：已有行
        的 `discarded` / 备注 / 来源一字不动，`hidden=1` 墓碑也不解除；反复调用幂等。
        """
        from .projection import version_labels       # 延迟导入：projection 反过来 import 本模块

        picked = [str(s) for s in (sources if sources is not None else PLUGIN_SOURCES) if str(s)]
        if not picked:
            return 0
        rows = self._exec(
            "SELECT key, number, title, actor, thumb, created_at, completed_at, version_tags "
            f"FROM downloads WHERE hidden=0 AND state='downloaded' AND source IN "
            f"({','.join('?' * len(picked))})", tuple(picked), fetch=True,
        ) or []
        inserted = 0
        with self._lock:
            conn = self._connect()
            try:
                for row in rows:
                    number = str(row[1] or "").strip() or str(row[0] or "").strip()
                    key = _memory_key(number)
                    if not key:
                        continue
                    try:
                        tags: Any = json.loads(row[7] or "{}")
                    except ValueError:
                        tags = {}
                    version = " · ".join(label for label in version_labels(tags) if label)
                    if self._memory_upsert_conn(
                        conn, key, number, source="plugin", status="seen",
                        title=str(row[2] or ""), actor=str(row[3] or ""), thumb=str(row[4] or ""),
                        last_version=version, seen_at=str(row[6] or row[5] or ""), only_insert=True,
                    ):
                        inserted += 1
                conn.commit()
            except Exception:
                try:
                    conn.rollback()
                except sqlite3.Error:
                    pass
                raise
        return inserted

    def memory_list(self, include_hidden: bool = False) -> List[Dict[str, Any]]:
        """全部记忆（默认不含墓碑行），`last_seen_at DESC, updated_at DESC`；`sources` 已反序列化。"""
        sql = f"SELECT {', '.join(self._FM_COLUMNS)} FROM film_memory"
        if not include_hidden:
            sql += " WHERE hidden = 0"
        sql += " ORDER BY last_seen_at DESC, updated_at DESC"
        rows = self._exec(sql, (), fetch=True) or []
        return [self._memory_row(row) for row in rows]

    def memory_map(self) -> Dict[str, Dict[str, Any]]:
        """`key → row`（仅 `hidden=0`），供读侧 30 秒缓存一次读齐；**禁止**逐番号查 SQL。"""
        return {str(row["key"]): row for row in self.memory_list()}

    def memory_hide(self, key_or_number: str) -> bool:
        """「忘掉记录」：置 `hidden=1` 墓碑；主键不存在时插占位墓碑行（幂等），防后续快照种回。

        返回 True 表示「这条现在不会再出现在列表里」。
        """
        key = _memory_key(key_or_number)
        if not key:
            return False
        now = _now()
        self._exec(
            "INSERT INTO film_memory(key, number, hidden, first_seen_at, last_seen_at, updated_at) "
            "VALUES(?,?,1,?,?,?) "
            "ON CONFLICT(key) DO UPDATE SET hidden=1, updated_at=excluded.updated_at",
            (key, str(key_or_number or "").strip(), now, now, now),
        )
        return True

    @staticmethod
    def _memory_row(row: Any) -> Dict[str, Any]:
        """一行 → dict（键名就是表列名，`sources` 反序列化成列表）。"""
        return {
            "key": str(row[0] or ""), "number": row[1] or "", "title": row[2] or "",
            "actor": row[3] or "", "thumb": row[4] or "", "status": row[5] or "seen",
            "sources": _json_list(row[6]), "sources_json": row[6] or "[]",
            "last_version": row[7] or "", "note": row[8] or "",
            "first_seen_at": row[9] or "", "last_seen_at": row[10] or "",
            "deleted_at": row[11] or "", "hidden": _to_int(row[12]), "updated_at": row[13] or "",
        }

