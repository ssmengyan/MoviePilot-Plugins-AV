"""文件缓存、负缓存、容量治理、启动预热与本地索引辅助。"""

from __future__ import annotations

import hashlib
import json
import threading
import time
from pathlib import Path
from typing import Any, Dict, Iterable, List, Set, Tuple
from urllib.parse import unquote

from app.sdk.logging import logger
from app.sdk.network import RequestUtils

from . import imgproxy, paths
from .client import is_auth_error, is_upgrade_required

THUMB_KEY = "num2thumb"      # 番号 → 封面原图的本地索引（任务/下载队列补图用）

# 缓存 TTL（执行方案 §8.1，不得放宽）
TTL_RANK = 6 * 3600        # 榜单 6 小时
TTL_DETAIL = 7 * 86400     # 番号详情 7 天
TTL_ACTOR = 24 * 3600      # 演员作品史 24 小时
TTL_LONG = 7 * 86400       # 长图 URL 7 天
FAIL_TTL = 30              # 普通抓取失败的短暂退避
CACHE_SIZE_TTL = 60        # 缓存体积的内存缓存时长（秒）

# 启动预热（§8.2）
WARM_RANK_PERIODS = ("week", "day", "month")
WARM_KIND = "censored"
WARM_IMAGE_LIMIT = 60
WARM_IMAGE_GAP = 0.05
WARM_MIN_INTERVAL = 900
WARM_KV_KEY = "warmup_at"


def size_text(size: Any) -> str:
    """字节数 → 人类可读文本（B 取整，KB/MB/GB 保留 1 位小数，「4.2 GB」这种）。"""
    try:
        value = max(float(size or 0), 0.0)
    except (TypeError, ValueError):
        value = 0.0
    if value < 1024:
        return f"{value:.0f} B"
    for unit in ("KB", "MB"):
        value /= 1024
        if value < 1024:
            return f"{value:.1f} {unit}"
    return f"{value / 1024:.1f} GB"


#: 容量淘汰的**白名单目录**：`data_root` 下只承认这三个 ——
#: `images/` 图片缓存、`meta/` JSON 缓存与 SQLite、`cache/` 早期版本留下的分类缓存。
#: `bin/`（javdb 二进制）、`resources/`（用户覆盖的资源）及其它任何东西一件都不碰：
#: 旧实现 `rglob(data_root)` 除了 `avhelper.db*` 什么都不保，`data_root` 配错（如 `/config`）
#: 就会连同宿主库与其它插件的数据一起删（安全审查 M-7）。
CACHE_SUBDIRS = ("images", "meta", "cache")


def cache_roots() -> List[Path]:
    """容量淘汰的白名单目录（`data_root/{images,meta,cache}`，只回真实存在的）。"""
    root = paths.data_root()
    return [root / name for name in CACHE_SUBDIRS if (root / name).is_dir()]


def files_outside_cache() -> List[Path]:
    """`data_root` 下**不在白名单目录里**的文件（只用来记日志，绝不删）。"""
    root = paths.data_root()
    allowed = cache_roots()
    out: List[Path] = []
    try:
        candidates = list(root.rglob("*"))
    except OSError:
        return out
    for path in candidates:
        if not path.is_file():
            continue
        if any(path == folder or folder in path.parents for folder in allowed):
            continue
        out.append(path)
    return out


def is_keep_file(path: Path) -> bool:
    """缓存清理必须保留的文件：SQLite 库、事务副产物与迁移前备份。"""
    if path.name.startswith("avhelper.db"):
        return True
    return ".pre-migrate-" in path.name and path.name.endswith(".bak")


def unique_size(files: Iterable[Path]) -> int:
    """按 `(st_dev, st_ino)` 去重的总占用（硬链接只算一次）。"""
    seen: Set[Tuple[int, int]] = set()
    total = 0
    for path in files:
        try:
            info = path.stat()
        except OSError:
            continue
        key = (int(getattr(info, "st_dev", 0)), int(getattr(info, "st_ino", 0)))
        if key != (0, 0) and key in seen:
            continue
        seen.add(key)
        total += int(info.st_size)
    return total


def cache_file(key: str) -> Path:
    """缓存文件路径（按 key 哈希命名）。"""
    return paths.meta_dir() / (hashlib.sha1(key.encode("utf-8")).hexdigest() + ".json")


def cache_read(key: str, ttl: int) -> Any:
    """读 JSON 缓存；不存在或超过 TTL 返回 None。"""
    path = cache_file(key)
    try:
        if not path.exists() or time.time() - path.stat().st_mtime > ttl:
            return None
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None


def cache_write(plugin: Any, key: str, data: Any, ttl: int) -> None:
    """写 JSON 缓存并登记到清理索引。"""
    path = cache_file(key)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        plugin.store.cache_put(key, str(path), ttl)
        if key.startswith("detail:"):
            inv = getattr(plugin, "invalidate_detail", None)
            if callable(inv):
                inv(key[7:])
    except Exception as error:
        logger.error(f"AVHelper 写缓存失败 {key}：{error}")


def cache_forget(plugin: Any, key: str) -> None:
    """删掉某个 key 的缓存文件与索引行（用于清失败标记）。"""
    try:
        cache_file(key).unlink(missing_ok=True)
    except Exception:
        pass
    plugin.store.cache_drop([key])


def _client_key(key: str) -> str:
    if key == "actors":
        return "actors_rank"
    if key.startswith("magnets:"):
        return key + ":False"
    return key


def cached(plugin: Any, key: str, ttl: int, loader: Any, *, fresh: bool = False) -> Any:
    """主动刷新跳过文件缓存，仍遵守客户端限流。抓取成功才替换旧数据。"""
    fail_key = f"fail:{key}"
    if not fresh:
        hit = cache_read(key, ttl)
        if hit is not None:
            return hit
        failure = cache_read(fail_key, FAIL_TTL)
        if failure is not None and not is_upgrade_required(failure) and not is_auth_error(failure):
            return None
    data = loader()
    if data is not None:
        cache_write(plugin, key, data, ttl)
        cache_forget(plugin, fail_key)
    else:
        reason = plugin.cli().last_error(_client_key(key))
        if is_upgrade_required(reason) or is_auth_error(reason):
            return None
        cache_write(
            plugin,
            fail_key,
            {
                "at": time.strftime("%Y-%m-%d %H:%M:%S"),
                "reason": reason,
            },
            FAIL_TTL,
        )
    return data


def drop_fail_cache(plugin: Any) -> int:
    """删掉所有 `fail:` 负缓存（启动/reload/存配置/登录恢复时调用），返回清掉的条数。"""
    try:
        stale = [
            str(row.get("key") or "")
            for row in plugin.store.cache_all()
            if str(row.get("key") or "").startswith("fail:")
        ]
        for key in stale:
            cache_forget(plugin, key)
        if stale:
            logger.info(f"AVHelper 清掉 {len(stale)} 条上次的抓取失败负缓存，本次重抓")
        return len(stale)
    except Exception as error:
        logger.warning(f"AVHelper 清理失败负缓存出错：{error}")
        return 0


def fetch_error(plugin: Any, key: str, default: str) -> str:
    """把发现层的失败原因翻成一句能贴到界面上的话（含冷却剩余时间）。"""
    client_key = _client_key(key)
    reason = plugin.cli().last_error(client_key)
    if not reason:
        marker = cache_read(f"fail:{key}", FAIL_TTL)
        if isinstance(marker, dict):
            reason = str(marker.get("reason") or "")
    reason = reason or default
    left = plugin.cli().cooldown_left(client_key)
    if left <= 0:
        return reason
    return f"{reason}（约 {left} 秒后可重试）"


#: 后台扫描线程的并发闸门：同一个插件实例同一时刻只允许一个扫描在飞
#: （`/bootstrap` 每拍都可能发现缓存过期，没有这道闸就会拍出一堆重复扫描线程）。
_CACHE_SIZE_LOCK = threading.Lock()
_CACHE_SIZE_SCANNING: Set[int] = set()


def scan_cache_size() -> int:
    """真的扫一遍数据根（阻塞、只读、按 `(st_dev, st_ino)` 去重）。

    这是 `cache_size()` 里唯一会碰磁盘的那一段，被拆出来是为了让调用方能把它放到
    后台线程（`/bootstrap` 那条热路径绝不在这里同步等）。
    """
    try:
        return unique_size([p for p in paths.data_root().rglob("*") if p.is_file()])
    except OSError as error:
        logger.error(f"AVHelper 统计缓存体积失败：{error}")
        return 0


def _cache_size_worker(plugin: Any, key: int) -> None:
    """后台重算一次体积并写回内存缓存（守护线程里跑，绝不向外抛）。"""
    try:
        total = scan_cache_size()
        plugin._cache_size_cache = (time.time(), int(total))
    except Exception as error:                    # pragma: no cover - 兜底，别让线程炸掉进程日志
        logger.error(f"AVHelper 后台统计缓存体积失败：{error}")
    finally:
        with _CACHE_SIZE_LOCK:
            _CACHE_SIZE_SCANNING.discard(key)


def start_cache_size_refresh(plugin: Any) -> bool:
    """启动一次后台单飞（single-flight）重算；已有扫描在飞时直接返回 False。

    单飞按**插件实例**记账（`id(plugin)`）：多实例（分身）各自扫各自的目录，
    而同一实例上连拍十次 `/bootstrap` 也只会起一个线程。
    """
    key = id(plugin)
    with _CACHE_SIZE_LOCK:
        if key in _CACHE_SIZE_SCANNING:
            return False
        _CACHE_SIZE_SCANNING.add(key)
    try:
        thread = threading.Thread(
            target=_cache_size_worker,
            args=(plugin, key),
            name="avhelper-cache-size",
            daemon=True,
        )
        thread.start()
    except RuntimeError as error:                 # pragma: no cover - 线程起不来就退回旧值
        logger.warning(f"AVHelper 缓存体积后台统计未启动：{error}")
        with _CACHE_SIZE_LOCK:
            _CACHE_SIZE_SCANNING.discard(key)
        return False
    return True


def cache_size(plugin: Any, force: bool = False) -> int:
    """缓存目录当前占用（字节）：Stale-While-Revalidate，**热路径不阻塞**。

    三档语义（`/bootstrap` 每 15~60 秒问一次，这里一秒都不许等磁盘）：

    1. 内存值未过期（`now - stamp < CACHE_SIZE_TTL`）→ 直接返回，不碰磁盘；
    2. 已过期且 `force=False` → **立刻返回上次的值**（冷启动时是 0），同时起一个
       后台单飞线程重算，下一拍轮询就能拿到精确体积；
    3. `force=True`（手动清缓存后 / 预热 / 单测显式要求）→ 当场同步重算，
       保证「清理缓存」回执里的体积一定是清理之后的数。
    """
    now = time.time()
    stamp, cached_val = plugin._cache_size_cache
    if not force:
        if stamp and now - stamp < CACHE_SIZE_TTL:
            return int(cached_val)
        start_cache_size_refresh(plugin)
        return int(cached_val)
    total = scan_cache_size()
    plugin._cache_size_cache = (time.time(), int(total))
    return int(total)


def cache_size_forget(plugin: Any) -> None:
    """让缓存体积的内存缓存失效（下一拍 `/bootstrap` 先回旧值、后台再重算）。"""
    plugin._cache_size_cache = (0.0, 0)


def purge_cache(plugin: Any) -> int:
    """手动清空缓存：删除图片缓存与 JSON 缓存，严格保留 SQLite 库、事务文件与迁移备份。

    与每晚定时的 `job_cacheclean()`（只清过期 + 超上限淘汰）语义区分：
    设置台「清理缓存」按钮的确认文案明确告知用户会删除缓存目录里的图片与 JSON 缓存，
    因此这里直接清掉 `images/` 与 `meta/` 下全部非保留文件（绝不触碰 `bin/` 或 `avhelper.db*`）。
    """
    removed_bytes = 0
    counted: Set[Tuple[int, int]] = set()
    for folder in (paths.images_dir(), paths.meta_dir()):
        if not folder.exists():
            continue
        for path in list(folder.rglob("*")):
            if not path.is_file() or is_keep_file(path):
                continue
            try:
                info = path.stat()
                inode = (int(getattr(info, "st_dev", 0)), int(getattr(info, "st_ino", 0)))
                size = 0 if (inode in counted and inode != (0, 0)) else int(info.st_size)
                counted.add(inode)
                path.unlink()
                removed_bytes += size
            except Exception as error:
                logger.error(f"AVHelper 删除缓存文件失败 {path}：{error}")

    try:
        all_keys = [item["key"] for item in plugin.store.cache_all() if item.get("key")]
        if all_keys:
            plugin.store.cache_drop(all_keys)
    except Exception as error:
        logger.error(f"AVHelper 清空缓存索引失败：{error}")

    summary_cache = getattr(plugin, "_detail_summary_cache", None)
    if summary_cache is not None and hasattr(summary_cache, "clear"):
        try:
            summary_cache.clear()
        except Exception:
            pass

    cache_size_forget(plugin)
    logger.info(f"AVHelper 手动清空缓存完成，释放 {removed_bytes / 1024 ** 2:.1f} MB")
    return int(removed_bytes)


def job_cacheclean(plugin: Any) -> int:
    """缓存清理：过期文件 → 元数据孤儿文件 → 容量上限淘汰。"""
    removed_bytes = 0
    expired = plugin.store.cache_expired()
    keys: List[str] = []
    freed = 0
    for item in expired:
        path = Path(item["path"])
        try:
            if path.exists():
                freed += path.stat().st_size
                path.unlink()
            keys.append(item["key"])
        except Exception as error:
            logger.error(f"AVHelper 删除过期缓存失败 {path}：{error}")
    plugin.store.cache_drop(keys)
    removed_bytes += freed

    indexed = {item["path"] for item in plugin.store.cache_all()}
    for folder in (paths.meta_dir(),):
        if not folder.exists():
            continue
        for path in folder.glob("*"):
            if path.is_file() and not is_keep_file(path) and str(path) not in indexed:
                try:
                    removed_bytes += path.stat().st_size
                    path.unlink()
                except Exception:
                    pass

    limit = int(plugin._cache_max_gb * 1024 ** 3)
    # 只统计白名单目录：`bin/javdb` 这类不能因为超配额就被当缓存删掉（M-7）
    files = [p for folder in cache_roots() for p in folder.rglob("*")
             if p.is_file() and not is_keep_file(p)]
    outside = files_outside_cache()
    if outside:
        logger.info(f"AVHelper 缓存清理：数据根下有 {len(outside)} 个文件不在白名单"
                    f"（{'/'.join(CACHE_SUBDIRS)}），按口径不删")
    total = unique_size(files)
    if total > limit:
        counted: Set[Tuple[int, int]] = set()
        for path in sorted(files, key=lambda p: p.stat().st_mtime):
            if total <= limit:
                break
            try:
                info = path.stat()
                inode = (int(getattr(info, "st_dev", 0)), int(getattr(info, "st_ino", 0)))
                size = 0 if (inode in counted and inode != (0, 0)) else int(info.st_size)
                counted.add(inode)
                path.unlink()
                total -= size
                removed_bytes += size
            except Exception:
                pass

    cache_size_forget(plugin)
    if removed_bytes > 5 * 1024 ** 3:
        plugin.notifier.info("缓存清理", f"本次清理释放 {removed_bytes / 1024 ** 3:.1f} GB")
    logger.info(f"AVHelper 缓存清理完成，释放 {removed_bytes / 1024 ** 2:.1f} MB")
    return int(removed_bytes)


def start_javdb_bootstrap(plugin: Any) -> bool:
    """后台确保 javdb 二进制就位。"""
    if paths.javdb_ready():
        logger.info(f"AVHelper javdb 就绪：{paths.javdb_bin()}")
        return False
    thread = threading.Thread(
        target=lambda: javdb_bootstrap(plugin),
        name="avhelper-javdb",
        daemon=True,
    )
    thread.start()
    return True


def javdb_bootstrap(plugin: Any) -> None:
    """下载 javdb 二进制（守护线程里跑，失败只记日志）。"""
    ok, detail = paths.ensure_javdb(proxy=plugin._proxy)
    if ok:
        logger.info(f"AVHelper javdb 已就位：{detail}")
    else:
        logger.warning(f"AVHelper javdb 未就绪：{detail}")


def start_warm_up(plugin: Any) -> bool:
    """启动后台首屏预热；宿主启动不被拖住。"""
    if not plugin._enabled:
        return False
    thread = plugin._warm_thread
    if thread is not None and thread.is_alive():
        return False
    try:
        last = float(plugin.store.kv_get(WARM_KV_KEY) or 0)
    except (TypeError, ValueError):
        last = 0.0
    if last and time.time() - last < WARM_MIN_INTERVAL:
        return False
    stop = threading.Event()
    plugin._warm_stop = stop
    plugin._warm_thread = threading.Thread(
        target=plugin.warm_up,
        args=(stop,),
        name="avhelper-warmup",
        daemon=True,
    )
    plugin._warm_thread.start()
    return True


def warm_up(plugin: Any, stop: threading.Event) -> None:
    """预热首屏数据与封面（守护线程里跑，全程 best-effort，绝不向外抛）。"""
    try:
        cache_size(plugin, force=True)
        if stop.is_set():
            return
        plugin.seed_downloads()
        failed: List[str] = []
        for period in WARM_RANK_PERIODS:
            if stop.is_set():
                return
            if not plugin._warm_rank(period, stop):
                failed.append(period)
        if stop.is_set():
            return
        cached(plugin, "actors", TTL_RANK, lambda: plugin.cli().actors_rank())
        plugin.store.kv_set(WARM_KV_KEY, int(time.time()))
        if failed:
            logger.warning(
                f"AVHelper 首屏预热部分失败：{'/'.join(failed)}（{WARM_KIND}）；"
                f"原因：{fetch_error(plugin, f'rank:{failed[0]}:{WARM_KIND}', '未知')}"
            )
        else:
            logger.info(
                f"AVHelper 首屏预热完成：榜单 {'/'.join(WARM_RANK_PERIODS)}（{WARM_KIND}）与封面"
            )
    except Exception as error:
        logger.error(f"AVHelper 首屏预热失败：{error}")


def warm_rank(plugin: Any, period: str, stop: threading.Event) -> bool:
    """预热一档榜单：数据 + 番号封面索引 + 首屏封面图片 + Emby 索引；抓到数据返回 True。"""
    data = cached(
        plugin,
        f"rank:{period}:{WARM_KIND}",
        TTL_RANK,
        lambda: plugin.cli().rankings(period=period, kind=WARM_KIND),
    )
    if not isinstance(data, dict):
        return False
    movies = [m for m in (data.get("movies") or []) if isinstance(m, dict)]
    remember_thumbs(plugin, movies)
    if movies:
        plugin._movie(movies[0])
    for raw in movies[:WARM_IMAGE_LIMIT]:
        if stop.is_set():
            return True
        url = str(raw.get("cover_url") or raw.get("thumb_url") or "")
        if not url or imgproxy.cached(url):
            continue
        imgproxy.fetch(url, proxy=plugin._proxy)
        time.sleep(WARM_IMAGE_GAP)
    return True


def raw_image(plugin_id: str, url: Any) -> str:
    """把插件图片代理地址还原成图床原地址（本来就是原地址时原样返回）。"""
    text = str(url or "")
    marker = f"/api/v1/plugin/{plugin_id}/img?url="
    return unquote(text.split(marker, 1)[1]) if marker in text else text


def remember_thumbs(plugin: Any, movies: Any) -> None:
    """登记「番号 → 封面原图」，供任务与下载队列补图（一次调用只写一次库）。"""
    plugin_id = str(getattr(plugin, "PLUGIN_ID", "") or "AVHelper")
    rows = movies if isinstance(movies, list) else [movies]
    index = plugin.store.kv_get(THUMB_KEY, {}) or {}
    changed = False
    for row in rows:
        if not isinstance(row, dict):
            continue
        key = str(row.get("number") or "").strip().upper()
        raw = raw_image(plugin_id, row.get("thumb_url") or row.get("cover_url"))
        if key and raw and index.get(key) != raw:
            index[key] = raw
            changed = True
    if not changed:
        return
    if len(index) > 5000:
        index = dict(list(index.items())[-5000:])
    plugin.store.kv_set(THUMB_KEY, index)
    if hasattr(plugin, "_batch_index_cache"):
        plugin._batch_index_cache = (0.0, {})


def thumbs_of(plugin: Any, numbers: Iterable[str]) -> Dict[str, str]:
    """批量取番号封面（插件代理地址）；只读本地索引与 7 天详情缓存，不发网络请求。"""
    index = plugin.store.kv_get(THUMB_KEY, {}) or {}
    found: Dict[str, str] = {}
    fresh: List[Dict[str, str]] = []
    for number in (numbers or []):
        text = str(number or "")
        key = text.strip().upper()
        if not key or text in found:
            continue
        raw = str(index.get(key) or "")
        if not raw:
            detail = cache_read(f"detail:{text}", TTL_DETAIL)
            if isinstance(detail, dict):
                raw = str(detail.get("thumb_url") or detail.get("cover_url") or "")
                if raw:
                    fresh.append({"number": key, "cover_url": raw})
        if raw:
            found[text] = plugin.image_url(raw)
    if fresh:
        plugin.remember_thumbs(fresh)
    return found


def fill_thumbs(plugin: Any, *groups: Any) -> bool:
    """给任务 / 队列项就地补封面。"""
    items = [x for group in groups for x in (group or []) if isinstance(x, dict)]
    missing = [str(x.get("number") or "") for x in items if x.get("number")]
    if not missing:
        return False
    thumbs = plugin.thumbs_of(missing)
    changed = False
    for item in items:
        hit = thumbs.get(str(item.get("number") or ""))
        if hit and item.get("thumb") != hit:
            item["thumb"] = hit
            changed = True
    return changed


def remember_actor(plugin: Any, numbers: List[str], actor: str) -> None:
    """记录“番号 → 演员”映射，让榜单卡片能显示演员与收藏徽标。"""
    if not actor:
        return
    index = plugin.store.kv_get("num2actor", {}) or {}
    changed = False
    for number in numbers:
        if number and index.get(number) != actor:
            index[number] = actor
            changed = True
    if not changed:
        return
    if len(index) > 5000:
        index = dict(list(index.items())[-5000:])
    plugin.store.kv_set("num2actor", index)
    if hasattr(plugin, "_batch_index_cache"):
        plugin._batch_index_cache = (0.0, {})


def actor_of(plugin: Any, number: str) -> str:
    """按番号查已知演员（未知返回空串）。"""
    index = plugin.store.kv_get("num2actor", {}) or {}
    return str(index.get(number) or "")


def long_cached(plugin: Any, number: str) -> str:
    """只读长图 URL 缓存（不抓取）；未命中返回空串。"""
    return str(plugin.store.kv_get(f"long:{number}") or "")


def long_url(plugin: Any, number: str, force: bool = False) -> str:
    """解析并缓存长图 URL（只解析不下载，图片由前端直连）。"""
    from . import longshot

    cache_key = f"long:{number}"
    if not force:
        cached_val = plugin.store.kv_get(cache_key)
        if cached_val is not None:
            return str(cached_val or "")

    def fetcher(url: str, referer: str) -> Any:
        # 安全批次一 M-3：宿主 `RequestUtils` 默认 `verify=False`，出站 HTTP 必须显式 verify
        return RequestUtils(verify=True).get(
            url,
            headers={"User-Agent": longshot.UA, "Referer": referer},
            proxies=plugin.proxy_kwargs,
        )

    url = longshot.resolve_long(number, fetcher) or ""
    plugin.store.kv_set(cache_key, url, ttl=TTL_LONG if url else FAIL_TTL)
    return url
