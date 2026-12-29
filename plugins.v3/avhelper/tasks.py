"""订阅检查与“搜种 → 打分 → 下载”编排（执行方案 §6.4/§6.5/§6.6/§6.7）。

订阅检查：
  演员订阅检查新片，限定版本时轮流重查未命中的影片。番号订阅按番号搜索。
  存在合格候选时，依据订阅规则提交下载或发送待确认提醒。

搜种（§6.7）：交给 `sitesearch.SiteSearcher` 按站点分派适配器——
馒头走成人区 API（`mode=adult`），肉丝不带分类过滤，其余站点走 MP 原生索引器但不带媒体类型；
顺序仍是“优先站点 → 其余站点”，命中即停，站点之间串行并随机间隔（§8.2）。

下载（§6.6）：候选的 enclosure 若为 `[base64]{url}` 两段式，先由 `SiteSearcher.resolve`
换票取回种子字节，再交给下载链；保存路径与下载器默认留空（用 MoviePilot 的下载器默认值），
分类默认 `avi` —— 配合 qBittorrent 的 auto_tmm（分类即目录）就不必手工维护目录。
"""

import hashlib
import os
import re
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

from app.sdk.config import settings
from app.sdk.logging import logger
from app.sdk.network import SitesHelper

from . import btsources
from . import emby
from . import scoring, versioning
from .client import is_auth_error
from .projection import pick_bool
from .ratelimit import (POLICY_MAX_PER_DAY, POLICY_MIN_INTERVAL_MIN, is_antibot_error)
from .sitesearch import ADAPTER_MTEAM, SiteSearcher
from .store import Store

# 默认规则（与前端契约 defaultRule 一致；站点名对不上时自动忽略）
DEFAULT_RULE: Dict[str, Any] = {
    "res": "1080p",
    # 中字默认只加分不淘汰：AV 站上中字是少数（实测馒头成人区 240 条里仅 39 条带中字标记），
    # 默认「必须中字」会让绝大多数番号直接变成「没有合格候选」。想要硬门槛可在订阅规则里打开。
    "mustCnsub": False,
    # 破解 / 无码版优先默认关（2026-12-07）：开了它是版本档里的硬优先层，会压过分更高
    # 的中字种；只影响缺键的规则（新装），已保存的显式值不迁移。
    "preferUncensored": False,
    "versionFilter": "any",
    # AI 破解（`-LTX` / `-LXT` 模型破解）优先：默认开 —— 同番号的 AI 破解版通常画质与观感都更好，
    # 且与「破解 / 无码版优先」互斥计分（见 `scoring.score_candidate`）。
    "preferAiUncensored": True,
    "allow4k": True,
    "minSeeders": 3,
    "sites": [],
    "prefSites": ["馒头", "Rousi"],
    "btFallback": True,
    # 外部 BT / 资源库源的检索时机（v1.1.0 阶段三）：`fallback` = 仅 PT 无合格候选时兜底，
    # `always` = 与 PT 同搜合并展示（PT 未出种 / 无中字时用户可自行决定要不要下 BT）。
    "btMode": "fallback",
    # 排序时同为合格候选：PT 先于 BT（关掉则纯按分数与源优先级混排）。
    "preferPtOverBt": True,
    "trigger": "notify",
    "maxPerDay": 6,
    "minIntervalMin": 240,
    "savePath": "",
    "category": "avi",
    "downloader": "",
}

QUEUE_KEY = "queue"
# 洗版删旧的允许根目录（容器内路径）。Emby 侧路径前缀 `/Media/` 会先映射到 `/media/`；
# 只有落在这些根目录**严格子路径**上的文件才允许删除，根目录本身与越界路径一律拒绝。
DEFAULT_MEDIA_ROOTS = ("/media/9kg/avi",)
# Emby 容器挂载点 `/Media/` 与本容器的 `/media/` 是同一个目录（大小写不敏感）
_EMBY_MEDIA_RE = re.compile(r"^/media/", re.I)
# 保存路径与下载器留空 = 交给 MoviePilot 用「设置 → 下载器」里的默认值；
# 分类 `avi` 是给 qB 的一个标签，配合 qB 的 auto_tmm 就能自己落到分类目录。
DEFAULT_SAVE_PATH = ""
DEFAULT_CATEGORY = "avi"
# 进度快照的年龄上限（秒）。为什么分两档（2026-10-11 实测）：
# 队列里只要还有**带 hash 的历史条目**，原实现每次 `/bootstrap` 都要问一遍下载器
# （实测 17 条已完成的种子 → 每次 0.6 秒，而 `/bootstrap` 是 15 秒一轮，首屏也被它拖慢）。
# 已完成的种子进度不会再变，没必要按秒核对；真正在下载的才需要勤刷。
QUEUE_REFRESH_ACTIVE = 12      # 有未完成条目时：进度快照最多这么旧
QUEUE_REFRESH_DONE = 300       # 只有已完成条目时：多久回下载器核对一次（防被删/重新校验）
# 「这个 hash 在下载器里查不到了」要连续这么多轮才认账（2026-10-12 加，见 `_flush_gone`）。
# 为什么要容忍：查询偶尔会抽风（下载器重启、模块把错误吞成空列表），凭一次失败就删掉一条
# 正在下载的记录，比多留十几秒的假记录更糟。中途又查到就立刻清零，所以只有真没了才会累计。
QUEUE_MISS_LIMIT = 2
# 「下完了」的判据用宿主归一后的状态（`DownloadTaskState`：downloading / paused / completed），
# **不是**进度数字 —— 同一个字段各家下载器给的口径不一样，见 `_percent()` 的说明。
# ⚠️ 但宿主这一步归一**是有损的**（2026-10-14 在容器里逐行核对 MP v3.1.5 的源码）：
# `app/modules/qbittorrent/__init__.py:370-379` 的 `__normalize_torrent_state()` 只认
# 「下载中」与「暂停」两组原始状态，其余**一律 `return DownloadTaskState.COMPLETED`** ——
# qB 的 `error` / `missingFiles` / `unknown` 三个失败态到插件这里已经变成 `'completed'`，
# 而 `DownloaderTorrent`（`app/schemas/transfer.py:14-43`）上**没有原始状态的透传字段**。
# 所以 `state == 'completed'` 只有在进度同时到 100% 时才算「真下完」，见 `_failure_reason()`。
QUEUE_DONE_STATE = "completed"
# 进度数字只作兜底：原生读数就是百分比口径时 ≥ 99.5 也算下完（状态万一没归一到 completed）。
QUEUE_DONE_RAW = 99.5
# 「宿主归一成 completed 但进度没到 100」这条判据要**连着看两轮**才下结论（2026-11-26 加）。
# 起因：宿主那份「下载中」名单只有 7 个 qB 状态（allocating / checkingDL / downloading /
# forcedDL / metaDL / queuedDL / stalledDL），其余一律归一成 completed —— 而 qB 5.x 里刚加进
# 下载器的种子会有一小段过渡态（`checkingResumeData` / `queuedForChecking` / `forcedMetaDL` /
# `unknown` 都不在名单里），此时进度还是 0。旧写法一眼就判失败：2026-11-26 那四部片子加进 qB
# 才 3 秒就被记成「下载失败」并推了通知，实际全在下；而且判过之后只认「进度到 100」，
# 于是界面上「失败」与一路上涨的进度条并存。真失败（error / missingFiles）会一直停在那儿，
# 晚 25 秒认账没有任何损失。
QUEUE_FAIL_STRIKES = 2          # 连续几轮读到「completed 且没到 100」才认账
QUEUE_FAIL_CONFIRM = 25.0       # 且首轮怀疑到认账至少隔这么多秒（挡住连点刷新凑出来的两轮）
# 进度还是 0 的怀疑要看得更久（60 秒）：qB 对**刚加进去的大种子**会做一次「校验恢复数据」，
# 那段时间状态不在名单里、进度就是 0 —— 一颗 8 GB 的种子校验十几秒是常事。真失败（磁盘满、
# 权限、tracker 全挂）在 0% 也会一直停着，晚 35 秒认账远比再冤枉一次划算。
QUEUE_FAIL_CONFIRM_ZERO = 60.0

# 「种子没了但多半是下完了」（影片记忆 §3.2）：`_flush_gone()` 对连续消失的条目，除「Emby 库里
# 已有」之外，最后一次读到的进度 ≥ 这个百分比同样按已完成补记 —— 用户下完立刻删种删文件，
# 十分钟一轮的 `queue_sync` 赶不上 `_flush_done`，没有这条就会彻底失忆。
GONE_DONE_PROGRESS = 95.0

# 「用户主动取消，条目留在原位」的队列状态（2026-10-15 加的取消三出口，用户明确要求
# 「取消后条目不要立即消失，应保留在原位置，再让用户选『换资源』还是『不要了』」）。
#
# 三条与它配套的硬口径（少一条这条状态就会自己变回去）：
#   ① `_merge_queue()` **整条跳过** canceled 条目 —— 否则下载器里还查得到那个 hash 时，
#      它会被翻回 `down`/`done`（取消白点了）；
#   ② `queue()` 的 active/done 分桶**不含** canceled —— 否则每 5 秒都去问一个已经删掉的 hash，
#      而且 `_flush_gone()` 会把它当「查不到 → 没了」处理；
#   ③ `_flush_done()` / `_flush_failed()` / `_flush_gone()` / `migrate_queue_to_ledger()`
#      一律不碰 canceled —— 尤其是 `_flush_gone()` 那条「Emby 库里已有 → 补记成已下载」的路径，
#      它会把一条刚被取消的记录改写成「已下载」。
#
# ⚠️ 拼写：队列行与任务 (`task.state`) 用 `canceled`（单 l），而**读侧投影 `states.download`
# 的取值集是 `cancelled`（双 l）**（`__init__.py` 的 `DOWNLOAD_STATES` / `_DOWNLOAD_STATE_MAP`）。
# 两边各按自己的口径写，映射在 `__init__.py` 的 `_download_state_name()` 附近做 —— 别在这里改成双 l。
QUEUE_CANCELED_STATE = "canceled"
# 队列状态里「不需要再问下载器」的那几种（`_merge_queue` 与 `queue()` 都用它）。
QUEUE_FROZEN_STATES = frozenset({QUEUE_CANCELED_STATE})

# 「这颗种子是失败的」（v4.1 §9.2 第 1 条）。qBittorrent 的原始状态里这三类是明确的失败态：
#   error        —— 种子出错（tracker / 磁盘 / 权限）
#   missingFiles —— 文件已经不在磁盘上了
#   unknown      —— qB 自己也认不出的状态
# 别名一并收着：qB 各版本与别的下载器写法不完全一样；判据只比字符串，多收几个不会误伤。
QUEUE_FAIL_STATES = frozenset({
    "error", "errored", "missingfiles", "missing_files", "unknown",
})
# 台账里「这个番号已经被占住」的两种状态（订阅查重用，见 `duplicate_reason()`）：
# `failed` **不算**占住 —— 失败了本来就该允许重下。
DOWNLOAD_TAKEN_STATES = ("downloading", "downloaded")
# 种子对象上可能挂着状态串的地方：`state` 是宿主归一后的那一份，其余是给别的宿主版本、
# 直接透传原始状态的下载器模块、以及单测替身留的口子（见 `_torrent_states()`）。
_TORRENT_STATE_ATTRS = ("state", "raw_state", "rawState", "torrent_state", "qbit_state", "qb_state")
_TORRENT_STATE_CONTAINERS = ("raw", "data", "info", "torrent_data", "source_data")

# 下载队列只留这么多行（0.9.2 A2）。超限时**只裁灰行**（`canceled` / `failed`），
# 活动项一条不动 —— 旧写法是三处 `[:50]` 硬截断，第 51 条进来就切掉最旧的活动项，
# 之后「完成入账」「下载完成即刮」都接不上（那条记录再也不会被收尾）。
QUEUE_MAX = 50

# 允许「认领下载」的源状态（0.9.2 A1）：只有还没提交过的待确认任务能认领到 `submitting`。
# `pushed`（已下过）、`canceled`（冻结）、`submitting`（别人正在提交）一律拒绝。
DOWNLOAD_CLAIM_STATES: Tuple[str, ...] = ("await",)
#: 认领后的占位态（与 `store.TASK_SUBMITTING` 同一个值，这里再导出一次给 tasks 内部用）。
DOWNLOAD_CLAIMING = "submitting"
# 问下载器超过这么多秒就按「这一轮没问成」处理（A3 的明确超时）：宁可这轮不判，
# 也不能让一个卡住的下载器把 `/tasks` 的整个请求拖到天荒地老。
QUEUE_QUERY_TIMEOUT = 8.0


def _torrent_states(torrent: Any) -> Set[str]:
    """把种子对象上**所有**可能的状态串收齐（小写、去空白）。

    为什么要收一网：宿主的 `DownloaderTorrent.state` 是归一后的值（见 `QUEUE_DONE_STATE`
    上面那段），qB 的失败态在那一步就被吞掉了；但只要对象上还留着原始状态（别的宿主版本、
    直接透传的下载器模块、单测里的替身），这里就能认出来。判据是字符串，收多了不会误伤。
    """
    found: Set[str] = set()
    for name in _TORRENT_STATE_ATTRS:
        value = getattr(torrent, name, None)
        if isinstance(value, str) and value.strip():
            found.add(value.strip().lower())
    for name in _TORRENT_STATE_CONTAINERS:
        nested = getattr(torrent, name, None)
        if isinstance(nested, dict):
            value = nested.get("state")
            if isinstance(value, str) and value.strip():
                found.add(value.strip().lower())
    return found


def _hard_fail_state(torrent: Any) -> str:
    """种子**自己报的**失败态（`QUEUE_FAIL_STATES` 里的那个串），没有就空串。

    这是硬证据：不依赖进度、不需要观察窗口，读到就该判失败。与 `_failure_reason()` 的
    第二条判据（「宿主报 completed 但进度没到 100」）区分开，是因为后者只是**怀疑** ——
    宿主把 qB 的过渡态也归一到 completed，见 `QUEUE_FAIL_STRIKES`。
    """
    for state in sorted(_torrent_states(torrent)):
        if state in QUEUE_FAIL_STATES:
            return state
    return ""


def _failure_reason(torrent: Any, progress: float) -> str:
    """种子是不是失败态：失败给一句原因，不失败给空串。

    两条判据**都只看种子状态**，绝不看「队列里还在不在」或「完成时间有没有值」：

    1. 状态串本身落在 `QUEUE_FAIL_STATES`（宿主把 qB 原始状态透传过来时走这条）；
    2. 宿主归一成了 `completed` **而进度不到 100%** —— 真做完的种子（qB 的 uploading /
       stalledUP / queuedUP / checkingUP / moving）进度必然是 100，反过来说「说完成了却
       没到 100」只可能是被吞掉的 `error` / `missingFiles` / `unknown`，或者**过渡态**。

    ⚠️ 第 2 条只是**怀疑**，不是结论：过渡态（刚加进下载器的 `checkingResumeData` 之类）
    同样长这样。落 `failed` 之前还要过 `_merge_queue()` 的确认窗口（`QUEUE_FAIL_STRIKES`）。

    ⚠️ 已知的边界：`missingFiles` 且进度正好 100%（下完了才把文件挪走/删掉）在本判据下
    **仍算完成** —— 那一颗种子的事实是"文件不在了"，但这次下载确实下完过。这条边界在
    本机无从观测（没有处于该状态的种子），见交付报告的未验证项。
    """
    state = _hard_fail_state(torrent)
    if state:
        return f"下载器报种子状态 {state}"
    if (str(getattr(torrent, "state", "") or "").strip().lower() == QUEUE_DONE_STATE
            and progress < QUEUE_DONE_RAW):
        return (f"下载器报已完成但进度只有 {progress:.0f}%"
                f"（宿主把 error/missingFiles/unknown 归一成了 completed）")
    return ""


def _canon(text: Any) -> str:
    """跨层匹配用的**规范号**（契约 D1：`emby.canon_key()` —— parse 优先，认不出退回旧口径）。

    S2 的 `canon_key()` 已落地（2026-10-14，`emby.py:358`），本层仍包着是为了两个兜底：

    ① 并行施工期 `emby.py` 还在被改（万一又没了这个函数）：`getattr` 探一下，退回
       `parse_av_number().norm_key`，再退旧口径 `norm_key()` —— 本文件的去重判定不能
       因为别的模块没就位就整条挂掉；
    ② `canon_key()` 内部抛异常时也不能把订阅检查带崩。
    """
    fn = getattr(emby, "canon_key", None)
    if callable(fn):
        try:
            key = str(fn(text) or "")
            if key:
                return key
        except Exception as error:      # 归一失败绝不能把调用方带崩
            logger.error(f"AVHelper canon_key({text!r}) 失败：{error}")
    parser = getattr(emby, "parse_av_number", None)
    if callable(parser):
        try:
            key = str(getattr(parser(text), "norm_key", "") or "")
            if key:
                return key
        except Exception as error:
            logger.error(f"AVHelper parse_av_number({text!r}) 失败：{error}")
    return emby.norm_key(text)


def _same_number(candidate: Any, keys: List[str], canon: str) -> bool:
    """候选番号是不是目标那一个：先按归一化键直查，再把候选过一遍 `canon_key()` 比一次。

    为什么要第二步（2026-10-14 实测）：台账与 Emby 索引里存的可能是**旧口径**键
    （保留后缀：`IPZZ912UC` / `CAWD9894K` / `IPZZ58624K`），而订阅拿到的是干净番号
    （`IPZZ-912`）—— 两边各过一遍 `canon_key()` 才能对上（`IPZZ912UC` → `IPZZ912` ✓）。
    也不能用「前缀匹配」凑：`IPZZ912` 是 `IPZZ912UC` 的前缀没错，但 `ABP123` 同样是
    `ABP1234` 的前缀 —— 那是两部不同的片，按前缀比会互相误判。
    """
    text = str(candidate or "").strip()
    if not text:
        return False
    if text in keys:
        return True
    return bool(canon) and _canon(text) == canon


def merge_rule(rule: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """把用户规则与默认值合并，缺字段回落默认，并把限流两项夹回政策值。

    `maxPerDay` / `minIntervalMin` 是规则里**用户可写**的字段，而政策要求每天 ≤6 次、
    间隔 ≥240 分钟：在合并这一处夹一次，这样「存进 kv 的规则」「界面读回来的规则」
    「限流判定用的规则」三处永远是同一个数（2026-10-13 修：早先界面能填 100）。
    间隔只抬不降，所以想调**紧**（比如改成 480 分钟）依然可以。
    """
    merged = dict(DEFAULT_RULE)
    if isinstance(rule, dict):
        merged.update({k: v for k, v in rule.items() if v is not None})
    # `category` 是**三态**字段，别写 `or DEFAULT_CATEGORY`：
    #   缺键 / `None`          → 默认 `avi`（下面 `DEFAULT_RULE` 已经填好，这里再兜一次）
    #   显式空串 `""`（用户清空分类）→ 原样保留，投递时翻译成 `category=None`
    #   其它值                → 去首尾空白后的字符串
    # 旧写法 `str(rule.get("category") or DEFAULT_CATEGORY)` 会把空串又顶回 `avi`，
    # 用户在设置台里「清空分类」等于没生效（Issue #4）。
    category = merged.get("category")
    merged["category"] = DEFAULT_CATEGORY if category is None else str(category).strip()
    # 外部 BT 源的两个开关（v1.1.0 阶段三）：`btMode` 只认 `always`，其余一律 `fallback`；
    # `preferPtOverBt` 缺省开（与 `DEFAULT_RULE` 同值），字符串布尔也要归一。
    merged["btMode"] = ("always" if str(merged.get("btMode") or "").strip().lower() == "always"
                        else "fallback")
    merged["preferPtOverBt"] = pick_bool(merged.get("preferPtOverBt"), True)
    # 布尔字段要归一化：前端与 kv 里存的可能是 `"false"` / `"0"` / `"off"`，
    # 直接 `bool()` 会把它们全判成真（`preferAiUncensored` 缺省为真，写错值就是白开关）。
    merged["preferAiUncensored"] = pick_bool(merged.get("preferAiUncensored"), True)
    merged["preferUncensored"] = pick_bool(merged.get("preferUncensored"), False)
    mode = str(merged.get("versionFilter") or "any")
    merged["versionFilter"] = mode if mode in scoring.VERSION_FILTERS else "any"
    if merged["versionFilter"] != "any":
        merged["preferUncensored"] = False
    merged["maxPerDay"] = min(max(_int_or(merged.get("maxPerDay"), POLICY_MAX_PER_DAY), 1),
                              POLICY_MAX_PER_DAY)
    merged["minIntervalMin"] = max(_int_or(merged.get("minIntervalMin"), POLICY_MIN_INTERVAL_MIN),
                                   POLICY_MIN_INTERVAL_MIN)
    return merged


def _conf_field(conf: Any, name: str) -> Any:
    """宿主配置项取字段：对象属性与 dict 两种形态都认（旧宿主给 dict，新宿主给模型）。"""
    value = getattr(conf, name, None)
    if value in (None, "") and isinstance(conf, dict):
        value = conf.get(name)
    return value


def _choice_text(value: Any) -> Optional[str]:
    """单次投递覆盖值归一：`None` = 不覆盖；其余转字符串并去首尾空白（空串是有效值）。"""
    if value is None:
        return None
    return str(value).strip()


def resolve_delivery(rule: Optional[Dict[str, Any]] = None,
                     override: Optional[Dict[str, Any]] = None
                     ) -> Tuple[Optional[Path], Optional[str], Optional[str], str, str]:
    """算出一次投递真正要交给 `chain.download` 的东西（四条下载链共用这一处）。

    返回 ``(download_dir, category_arg, downloader_arg, save_path_str, category_str)``：

    * `download_dir`：`savePath` 去首尾空白后非空才是 `Path(...)`；**为空串时必须是 `None`**
      —— 传 `Path("")` 到了宿主那边等于 `Path(".")`，种子会落到 MP 容器的当前工作目录，
      而不是下载器 / 分类的默认目录（Issue #4 报到的那条缺陷）。
    * `category_arg`：`category` 为空串时给 `None`（= 不设置分类），否则原样传。
      注意**不能**用 `category or DEFAULT_CATEGORY`：用户主动清空分类是合法诉求。
    * `downloader_arg`：空串给 `None`（= 跟随 MoviePilot 默认下载器）。
    * 后两项是要写进下载队列行与台账 `path` 的**原文**（空串就存空串），
      这样 `_media_roots(entry)` 的洗版删旧白名单才能自动覆盖用户自定义的保存目录。

    :param rule: 全局规则 / 订阅规则 / 任务里的规则快照（`None` = 全默认）
    :param override: 单次覆盖（按键 `downloader` / `savePath` / `category`；`None` = 不覆盖）
    """
    merged = merge_rule(rule)
    over = override if isinstance(override, dict) else {}

    downloader_str = _choice_text(over.get("downloader"))
    if downloader_str is None:
        downloader_str = str(merged.get("downloader") or "").strip()

    save_path_str = _choice_text(over.get("savePath"))
    if save_path_str is None:
        save_path_str = str(merged.get("savePath") or DEFAULT_SAVE_PATH).strip()

    category_str = _choice_text(over.get("category"))
    if category_str is None:
        category_str = str(merged.get("category") or "").strip()

    download_dir = Path(save_path_str) if save_path_str else None
    category_arg = category_str or None
    downloader_arg = downloader_str or None
    return download_dir, category_arg, downloader_arg, save_path_str, category_str


def _int_or(value: Any, default: int) -> int:
    """规则里的数字字段 → 整数；认不出来用默认值（合法 JSON 里也可能是字符串）。"""
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return default


# ---------- 搜种结论（手动「下载该影片」与订阅检查共用同一套判定） ----------

def split_segments(cands: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """按来源把候选切成（PT 段, BT 兜底段）；`src` 缺省当 PT。"""
    pt = [c for c in cands if str(c.get("src") or "") != "BT"]
    bt = [c for c in cands if str(c.get("src") or "") == "BT"]
    return pt, bt


def candidate_key(cand: Dict[str, Any], index: int) -> str:
    """候选的稳定唯一键：`c0` / `c1` / …（就是它在任务 `cands` 数组里的下标）。

    为什么需要它（FND-002）：同一个站点常有多条候选（同名不同版本 / 4K / 字幕 / 被淘汰的那几条），
    前端原来只把 `site` 发回来，`download()` 按 `site` 取第一条合格项 —— 点第 2 条永远下第 1 条。

    新任务在 `build_task()` 里显式打上 `cid`；这次改版之前落库的**老任务没有该字段**，
    按它在 `cands` 里的当前下标回落成同一个形状。这个回落是可靠的：任务落库后候选顺序不再重排
    —— `_with_enclosure()` 用同一个下标索引服务端私存的换票配方（`i0` / `i1`…）。

    :param cand: 候选字典（可以是 `None` / 缺键的老数据）
    :param index: 它在 `task['cands']` 里的下标
    """
    explicit = str((cand or {}).get("cid") or "").strip()
    return explicit or f"c{index}"


def stamp_candidate_keys(cands: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """给每条候选补上 `cid`（已有就保留），返回同一个列表（就地改）。

    只补缺失项：`/tasks/search` 重新搜一次会建**新**任务，但调用方（含单测）可能传进带 `cid`
    的候选，再按新下标重打会把键串位。
    """
    for index, cand in enumerate(cands or []):
        if isinstance(cand, dict) and not str(cand.get("cid") or "").strip():
            cand["cid"] = candidate_key(cand, index)
    return cands


def rule_verdict(cands: List[Dict[str, Any]], rule: Dict[str, Any]) -> Dict[str, Any]:
    """按候选与规则判定「PT 中没中、BT 兜底试没试/中没中」，并给出待确认标记。

    - `pt`：`hit` = PT 段至少一条合格候选；`miss` = 0 条，或结果全被规则淘汰；
    - `bt`：`skipped`（PT 已命中，不必兜底）/ `off`（兜底开关关着，根本没试）/
      `hit`（兜底段有合格候选）/ `miss`（试了但没有合格候选，含"javdb 上没有磁力"）；
    - `pending`：进「任务」页时卡片上的标记 —— `''` 普通待确认（有候选可挑）、
      `pt-only` = 「PT/BT 待确认」（PT 没中且没试 BT）、
      `none` = 「所有源均未找到」（PT 与 BT 都没有可用资源）。
    """
    pt, bt = split_segments(cands or [])
    pt_pass = any(c.get("pass") for c in pt)
    bt_pass = any(c.get("pass") for c in bt)
    if pt_pass:
        bt_state = "skipped"
    elif not rule.get("btFallback"):
        bt_state = "off"
    elif bt_pass:
        bt_state = "hit"
    else:
        bt_state = "miss"
    if pt_pass or bt_pass:
        pending = ""
    elif bt_state == "off":
        pending = "pt-only"
    else:
        pending = "none"
    return {
        "pt": "hit" if pt_pass else "miss",
        "bt": bt_state,
        "pending": pending,
        "pt_total": len(pt), "pt_pass": sum(1 for c in pt if c.get("pass")),
        "bt_total": len(bt), "bt_pass": sum(1 for c in bt if c.get("pass")),
    }


def acquire_feedback(task: Dict[str, Any], verdict: Dict[str, Any],
                     result: Optional[Dict[str, Any]] = None) -> List[Dict[str, str]]:
    """「下载该影片」按完要说的话（级别 + 文案），顺序就是界面弹出顺序。

    **文案由后端定**：前端只把 `toasts` 依次弹出来，不自己判断该说什么 ——
    这样"PT 没找到"「所有源都没找到」这两句只有一处实现，改文案不用两头找。
    """
    cands = [c for c in (task.get("cands") or []) if isinstance(c, dict)]
    pt, _bt = split_segments(cands)
    pt_hit = verdict.get("pt") == "hit"
    toasts: List[Dict[str, str]] = []

    if not pt_hit:
        toasts.append({"level": "warning", "text": "PT 站未找到资源"})
        rejected = [c for c in pt if not c.get("pass")]
        if rejected:
            # PT 其实搜到了，只是全被规则淘汰：主提示照旧，第二行把实情说清楚，
            # 否则用户会以为站点上一条都没有（那种情况可以点「仍要下载」硬下）。
            sites = "、".join(dict.fromkeys(str(c.get("site") or "") for c in rejected if c.get("site")))
            toasts.append({
                "level": "info",
                "text": f"{sites + ' ' if sites else ''}有 {len(rejected)} 条候选但不满足规则，"
                        f"可在「任务」页点「仍要下载」",
            })

    if result and result.get("ok"):
        if pt_hit:
            toasts.append({"level": "success", "text": "已提交下载"})
            detail = " · ".join(x for x in (str(result.get("site") or ""),
                                            str(result.get("spec") or "")) if x)
            toasts.append({"level": "info", "text": (detail + " · " if detail else "") + "进度见「下载」页"})
        else:
            toasts.append({"level": "success", "text": "已用 BT 磁力兜底提交下载"})
            toasts.append({"level": "info", "text": "进度见「下载」页"})
        return toasts

    if pt_hit:
        toasts.append({"level": "info",
                       "text": f"已找到 {int(verdict.get('pt_pass') or 0)} 个候选，去「任务」页挑一个"})
    elif verdict.get("bt") == "hit":
        toasts.append({"level": "info", "text": "已用 BT 磁力兜底找到候选，去「任务」页挑一个"})
    elif verdict.get("bt") == "off":
        toasts.append({"level": "info",
                       "text": "已放进「任务」页：可手动挑一条，或点「订阅该影片」等资源出现"})
    else:
        toasts.append({"level": "warning", "text": "该资源在所有源中均未找到"})
        toasts.append({"level": "info", "text": "已放进「任务」页：可点「订阅该影片」等资源出现"})
    return toasts


# 台账的 size 列是字节，而队列/候选里的 size 是 `scoring.human_size()` 的展示文本（"1.2 GB"）
_SIZE_RE = re.compile(r"([\d.]+)\s*(B|KB|MB|GB|TB)", re.I)


def _size_bytes(text: Any) -> int:
    """把「1.2 GB」这种展示文本还原成字节；认不出来返回 0（台账里 0 就是未知）。"""
    hit = _SIZE_RE.search(str(text or ""))
    if not hit:
        return 0
    try:
        value = float(hit.group(1))
    except ValueError:
        return 0
    scale = {"B": 1, "KB": 1024, "MB": 1024 ** 2, "GB": 1024 ** 3, "TB": 1024 ** 4}
    return int(value * scale[hit.group(2).upper()])


def version_summary_of(*texts: Any) -> Dict[str, Any]:
    """种名 / 队列 `spec` 里的版本特征 → `version_tags` 字典（`{resolution, is_ai_uncensored, is_zh_sub}`）。

    影片记忆 §3.2：队列完成入账时要把「上次下的是哪一版」同时补进 `downloads.version_tags`
    与 `film_memory.last_version`。扫描口径与 PT 广场同源（`emby.title_version_tags()`），
    多段文本（`spec` + 标题）依次扫、后者命中即覆盖；什么都认不出返回 `{}`。
    """
    tags: Dict[str, Any] = {}
    scanner = getattr(emby, "title_version_tags", None)
    if not callable(scanner):
        return tags
    for text in texts:
        if not str(text or "").strip():
            continue
        try:
            tags.update(scanner(text) or {})
        except Exception:                              # noqa: BLE001 - 版本画像是旁路，不许拖垮入账
            continue
    return tags


def completed_version_tags(entry: Dict[str, Any]) -> Dict[str, Any]:
    title = str(entry.get("title") or "")
    tags = version_summary_of(entry.get("spec"), title)
    # 馒头的中字筛选包含字幕区资源。旧队列没有适配器，只能参考站名和发布组。
    mteam = entry.get("adapter") == ADAPTER_MTEAM or (
        not entry.get("adapter") and re.search(r"馒头|饅頭|m-?team", f"{entry.get('site')} {title}", re.I))
    if versioning.subtitle_in_title(title or str(entry.get("spec") or "")):
        tags["is_zh_sub"] = True
    elif mteam:
        tags["is_zh_sub"] = False
    elif entry.get("cnsub"):
        tags["is_zh_sub"] = True
        tags["subtitle_source"] = "candidate"
    elif not tags:
        # 重新下载的版本无特征时也需覆盖旧版留下的中字标签。
        tags["is_zh_sub"] = False
    return tags


def version_text(tags: Any) -> str:
    """`version_tags` 字典 → 一句摘要（`4K · AI破解 · 中字`，与 `emby.version_summary()` 同一写法）；空字典给空串。"""
    from .projection import version_labels

    try:
        labels = version_labels(tags if isinstance(tags, dict) else {})
    except Exception:                                  # noqa: BLE001 - 同上
        return ""
    return " · ".join(label for label in labels if label)


def _queue_fingerprint(entry: Dict[str, Any]) -> Tuple[str, str, str, str]:
    """队列条目的身份指纹：登记进台账后，据此把它从队列里摘掉。

    不能按整条 dict 相等去比——取快照与摘除之间进度/封面会被别的线程改掉，比不出来。
    只取不会变的四个字段；四个都空是坏数据（指纹全空），依旧不会误摘别人（见 `_flush_done`）。
    """
    return (str(entry.get("id") or ""), str(entry.get("number") or ""),
            str(entry.get("hash") or "").lower(), str(entry.get("added") or ""))


def _queue_state(entry: Any) -> str:
    """队列条目的状态串（非 dict / 缺字段一律空串）。"""
    return str(entry.get("state") or "") if isinstance(entry, dict) else ""


def _is_frozen(entry: Any) -> bool:
    """这条队列条目是不是"冻结"状态（`canceled`）—— 冻结的条目不再被下载器读数改写。

    为什么要一个专门的判据而不是各处写 `!= "canceled"`：`state` 的等值比较在 `tasks.py` 里
    有十几处（分桶、摘除、迁移、判缺失），漏一处就会出现「取消之后条目自己变回下载中/已完成」
    这种最难查的 bug。凡是"按状态筛条目"的地方都要过它。
    """
    return _queue_state(entry) in QUEUE_FROZEN_STATES


def _is_gray(entry: Any) -> bool:
    """灰行：已取消 / 已判失败 —— 留着只为让用户看见结果，队列超限时可以让位。"""
    return _queue_state(entry) in ("canceled", "failed")


def _trim_queue(items: List[Dict[str, Any]], limit: int = QUEUE_MAX) -> List[Dict[str, Any]]:
    """把队列裁到 `limit` 条：**活动项全保留，只裁最旧的灰行**（0.9.2 A2）。

    完成项早被 `_flush_done()` 摘进台账，所以队列里剩下的基本都是活动项；旧写法三处 `[:50]`
    硬截断，第 51 条一进来就切掉最旧的活动项 —— 那条之后既不入账、也接不上「下载完成即刮」。
    灰行（`canceled` / `failed`）才是该让位的那批。

    活动项自己就超过 `limit` 时**一条也不裁**：宁可队列长一点，不能丢正在下的任务。
    """
    rows = list(items or [])
    excess = len(rows) - int(limit)
    if excess <= 0:
        return rows
    kept: List[Dict[str, Any]] = []
    dropped = 0
    for entry in reversed(rows):        # 从队尾（最旧）开始裁
        if dropped < excess and _is_gray(entry):
            dropped += 1
            continue
        kept.append(entry)
    kept.reverse()
    return kept


def wash_mode_of(value: Any) -> str:
    """洗版方式归一：只认 `merge` / `replace`，其余（含空串与缺键）一律回空串。"""
    text = str(value or "").strip().lower()
    return text if text in ("merge", "replace") else ""


def _claim_refused_message(state: str) -> str:
    """认领下载失败时给用户的话：按当前状态说清「为什么不能再下一次」（0.9.2 A1）。"""
    if state == "pushed":
        return "该任务已经提交过下载；要换版本请到「下载」页点「换资源」回到任务 page"
    if state == DOWNLOAD_CLAIMING:
        return "该任务正在提交下载，请稍候"
    if state == "canceled":
        return "该任务已取消；要重下请先点「换资源」把它放回任务页"
    return "该任务当前状态不能下载，请刷新任务列表后重试"


# ---------- 洗版：删旧媒体文件（四重校验）----------

def container_media_path(path: Any) -> str:
    """Emby 侧路径 → 本容器路径：`/Media/9kg/avi/x.mkv` → `/media/9kg/avi/x.mkv`。

    两个容器把同一个媒体目录挂在不同位置（Emby 是 `/Media`，MoviePilot 是 `/media`），
    大小写不同但指向同一份数据；其余路径原样返回（Windows 开发机上的临时路径也走这条）。
    """
    text = str(path or "").strip().replace("\\", "/")
    if not text:
        return ""
    if text.startswith("/") and _EMBY_MEDIA_RE.match(text) and not text.startswith("/media/"):
        return "/media/" + text[len("/media/"):]
    return text


def _path_under(real: Path, root: Path) -> bool:
    """`real` 是否是 `root` 的**严格子路径**（等于根目录本身不算）。"""
    if real == root:
        return False
    try:
        return root in real.parents
    except Exception:                       # 不同盘符 / 无法比较
        return False


def _video_identity(path: Path) -> List[int]:
    """只接受路径可直接定位、可读且非空的普通视频。身份随队列以 JSON 列表保存。"""
    try:
        if (not path.is_absolute() or path.resolve(strict=True) != path or not path.is_file()
                or not emby._MEDIA_EXT.search(path.name)):
            return []
        with path.open("rb") as video:
            info = os.fstat(video.fileno())
            if not info.st_ino or info.st_size <= 0 or not video.read(1):
                return []
            return [info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns]
    except (OSError, RuntimeError, ValueError):
        return []


def safe_delete_old_media(old_paths: Any, *, new_paths: Any = (),
                          allowed_roots: Any = (), expected: Optional[Dict[str, List[int]]] = None) -> Dict[str, Any]:
    """洗版完成后删除旧版媒体文件：四重校验，只删旧视频与同名 `.nfo`。

    四重校验（任何一重不过就跳过这一条，记进 `skipped`）：

    ① 根目录边界：`resolve()` 后必须落在 `allowed_roots` 的严格子路径上，等于根目录或跳出根目录一律拒绝；
    ② 扩展名：必须是**文件**且后缀在 `emby._MEDIA_EXT` 里（严禁删目录树或非媒体文件）；
    ③ 新旧互斥：与新种子在下载器上报的落盘路径相同 → 说明新片复用了同名路径，立即跳过；
    ④ 精准清理：只 `os.unlink()` 该视频与同主干名的 `.nfo`；父目录完全空了才 `rmdir()`，
       **绝不** `shutil.rmtree`。

    完全不触碰下载器里的旧种子：旧种子因文件缺失在下载器里自然停止，留给用户定期手动清理。
    返回 `{"deleted": [...], "skipped": [{"path", "reason"}], "message": str}`。
    """
    roots: List[Path] = []
    for root in (allowed_roots or DEFAULT_MEDIA_ROOTS):
        text = container_media_path(root)
        if not text:
            continue
        try:
            roots.append(Path(text).resolve())
        except Exception:
            continue
    roots = list(dict.fromkeys(roots))
    candidates = [Path(container_media_path(item)) for item in (new_paths or [])]
    new = candidates[0] if len(candidates) == 1 else None
    identity = _video_identity(new) if new and any(_path_under(new, r) for r in roots) else []
    result: Dict[str, Any] = {"deleted": [], "skipped": [], "message": ""}
    if not roots:
        result["message"] = "没有可用的媒体根目录，已跳过删除"
        return result
    for raw in (old_paths or []):
        text = container_media_path(raw)
        if not text:
            result["skipped"].append({"path": str(raw or ""), "reason": "路径为空"})
            continue
        try:
            real = Path(text).resolve()
        except Exception as error:
            result["skipped"].append({"path": text, "reason": f"路径无法解析：{error}"})
            continue
        root = next((item for item in roots if _path_under(real, item)), None)
        if root is None:
            result["skipped"].append({"path": text, "reason": "不在允许的媒体根目录内"})
            continue
        if not real.is_file():
            result["skipped"].append({"path": text, "reason": "不是文件（目录或已不存在）"})
            continue
        if not emby._MEDIA_EXT.search(real.name):
            result["skipped"].append({"path": text, "reason": "不是媒体文件"})
            continue
        if real == new:
            result["skipped"].append({"path": text, "reason": "与新下载文件同路径"})
            continue
        old = _video_identity(Path(text))
        if not identity or not old or old[:2] == identity[:2]:
            result["skipped"].append({"path": text, "reason": "无法确认新旧视频为不同的有效文件"})
            continue
        if expected is not None and (expected.get(text) != old or expected.get(str(new)) != identity):
            result["skipped"].append({"path": text, "reason": "旧文件已变更或缺少下单快照"})
            continue
        if _video_identity(new) != identity or _video_identity(real) != old:
            result["skipped"].append({"path": text, "reason": "核验期间文件发生变化"})
            continue
        try:
            os.unlink(real)
        except OSError as error:
            result["skipped"].append({"path": text, "reason": f"删除失败：{error}"})
            continue
        result["deleted"].append(str(real))
        nfo = real.with_suffix(".nfo")
        try:
            shared = any(p.stem == real.stem and emby._MEDIA_EXT.search(p.name) for p in real.parent.iterdir())
            if not shared and not nfo.is_symlink() and nfo.is_file() and nfo.stat().st_nlink == 1:
                os.unlink(nfo)
                result["deleted"].append(str(nfo))
        except OSError as error:
            logger.warning(f"AVHelper 清理旧版 NFO 失败：{nfo}（{error}）")
        if real.parent != root:
            try:
                if not any(real.parent.iterdir()):
                    real.parent.rmdir()
            except OSError:
                pass
    result["message"] = (f"已删除 {len(result['deleted'])} 个旧文件"
                         if result["deleted"] else "没有可删除的旧文件")
    return result


class TaskEngine:
    """把订阅、搜索、打分、下载四处逻辑收在一处，插件类只做薄壳调用。"""

    def __init__(self, plugin: Any, store: Store, limiter: Any, notifier: Any):
        self.plugin = plugin
        self.store = store
        self.limiter = limiter
        self.notifier = notifier
        self.searcher = SiteSearcher(chain=getattr(plugin, "chain", None),
                                     proxy=str(getattr(plugin, "_proxy", "") or ""))
        # 下载进度快照：两档时间戳（未完成 / 已完成）+ 单飞标记，见 `queue()`
        self._queue_at: Dict[str, float] = {"active": 0.0, "done": 0.0}
        # 「这台下载器给的进度已经是百分比了」：按下载器名记住，见 `_percent()`
        self._scales: Dict[str, bool] = {}
        self._queue_lock = threading.Lock()
        self._queue_busy = False
        self._submit_lock = threading.Lock()
        self._submitting: Set[str] = set()
        self._pending_entries: Dict[str, Dict[str, Any]] = {}
        # 最近一次「下载器失联」的原因（空串 = 上次是通的），见 `downloader_state()`
        self._downloader_error = ""

    # ---------- 站点 ----------

    def sites(self) -> List[Dict[str, Any]]:
        """返回全部可搜索站点配置（宿主 SitesHelper）。"""
        try:
            return SitesHelper().get_indexers() or []
        except Exception as error:  # 站点目录异常不应让整个页面崩掉
            logger.error(f"AVHelper 读取站点目录失败：{error}")
            return []

    def site_options(self) -> List[Dict[str, Any]]:
        """给界面用的站点清单（名称、id 与索引能力说明）。"""
        out = []
        for site in self.sites():
            if not site.get("name"):
                continue
            out.append(self.searcher.describe(site))
        return out

    def _site_by_name(self, name: str) -> Optional[Dict[str, Any]]:
        """按站点名取站点配置（搜索要用到 apikey/cookie，只在内存里流转）。"""
        for site in self.sites():
            if site.get("name") == name:
                return site
        return None

    def _site_cookie(self, site_name: str) -> str:
        """按站点名取 cookie（不落库，避免把密钥写进插件存储）。"""
        site = self._site_by_name(site_name)
        return str((site or {}).get("cookie") or "")

    # ---------- 搜索 ----------

    def _collect(self, cands: List[Dict[str, Any]], results: List[Any],
                 pref_sites: List[str], rule: Dict[str, Any]) -> None:
        """把站点搜索结果转成候选并即时打分。"""
        for torrent in results or []:
            cand = scoring.candidate_from_torrent(torrent, pref_sites)
            cand["_enclosure"] = str(scoring._get(torrent, "enclosure"))
            cand["_page_url"] = str(scoring._get(torrent, "page_url"))
            cand["_site_name"] = str(scoring._get(torrent, "site_name"))
            cand["_torrent_id"] = str(scoring._get(torrent, "torrent_id"))
            cand["adapter"] = str(scoring._get(torrent, "adapter"))
            scoring.score_candidate(cand, rule)
            cands.append(cand)

    def search_candidates(self, keyword: str, rule: Dict[str, Any],
                          only_sites: Optional[List[str]] = None
                          ) -> Tuple[List[Dict[str, Any]], List[str]]:
        """按“优先站点 → 其余站点”顺序搜种，返回（候选, 过程说明）。

        :param keyword: 搜索词（AV 场景通常是番号，也支持任意关键词做单独检索）
        :param only_sites: 只搜这些站点（界面里单独检索时用），None 表示按规则选站
        """
        rule = merge_rule(rule)
        pref_names = [str(x) for x in (rule.get("prefSites") or [])]
        allow_names = [str(x) for x in (only_sites or rule.get("sites") or [])]
        all_sites = self.sites()
        by_name = {s.get("name"): s for s in all_sites if s.get("name")}
        pref = [by_name[n] for n in pref_names if n in by_name and (not allow_names or n in allow_names)]
        others = [
            s for s in all_sites
            if s not in pref and (not allow_names or s.get("name") in allow_names)
        ]

        cands: List[Dict[str, Any]] = []
        notes: List[str] = []
        for group, label in ((pref, "优先站点"), (others, "其余站点")):
            if not group or any(c.get("pass") for c in cands):
                continue
            for site in group:
                name = str(site.get("name") or "")
                ok, why = self.limiter.site_available(name)
                if not ok:
                    notes.append(why)
                    continue
                self.limiter.throttle()
                try:
                    results, note = self.searcher.search(site, keyword)
                    if note:
                        notes.append(f"{label}/{note}")
                except Exception as error:  # 单站失败不影响其它站
                    if is_antibot_error(error):
                        self.limiter.site_cooldown(name)
                        notes.append(f"{name} 触发站点防爬，已冷却 24 小时")
                    else:
                        notes.append(f"{name} 搜索异常：{str(error)[:120]}")
                    continue
                finally:
                    self.limiter.note_site_search(name)
                before = len(cands)
                self._collect(cands, results, pref_names, rule)
                logger.info(f"AVHelper 在 {name}（{label}）搜到 {len(cands) - before} 个候选：{keyword}")
                if any(c.get("pass") for c in cands):
                    notes.append(f"{label} {name} 已命中合格候选，停止继续搜索")
                    break
                if group is others:
                    self.limiter.site_gap()

        if not cands and not pref and not others:
            notes.append("没有可搜索的站点：请先在 MoviePilot 里配置站点，或在订阅规则里勾选站点")

        # ---------- 外部 BT / 资源库源（v1.1.0 阶段三）----------
        # 两条门槛都写在前面：**没配任何启用的源就一次请求都不发**（与 v1.0.1 行为逐字一致）；
        # `always` 模式不管 PT 中没中都查，`fallback` 模式沿用旧的「PT 无合格候选才兜底」。
        bt_mode = str(rule.get("btMode") or "fallback").strip().lower()
        pt_hit = any(c.get("pass") for c in cands)
        want_always = bt_mode == "always"
        want_fallback = (not want_always) and bool(rule.get("btFallback")) and not pt_hit
        if want_always or want_fallback:
            notes.extend(self._collect_external_bt(cands, keyword, rule, pref_names))

        if want_fallback and rule.get("btFallback"):
            # 兜底磁力优先读详情页已写好的 7 天文件缓存（详情与兜底用同一个 key），
            # 未命中才起子进程；抓取失败/无磁力都要写明，不能静默吞掉。
            magnets = self.plugin.magnets_cached(number=keyword)
            if not magnets:
                if magnets is None and self.plugin.magnets_failed_recently(keyword):
                    notes.append("BT 兜底未启用：javdb 磁力抓取失败（短时内不再重试）")
                else:
                    notes.append("BT 兜底未启用：该片在 javdb 没有可用磁力")
            else:
                for item in magnets[:5]:
                    if isinstance(item, dict) and item.get("hash"):
                        cand = scoring.candidate_from_magnet(item, pref_names)
                        scoring.score_candidate(cand, rule)
                        cands.append(cand)
                notes.append(f"PT 段没有合格候选，BT 兜底注入 {len([c for c in cands if c.get('src') == 'BT'])} 条磁力")

        scoring.rank_candidates(cands, rule)
        return cands, notes

    def _collect_external_bt(self, cands: List[Dict[str, Any]], keyword: str,
                             rule: Dict[str, Any], pref_names: List[str]) -> List[str]:
        """把已启用的外部 BT / 资源库源的结果并进候选表，返回过程说明。

        设计要点：

        * **零开销**：`plugin.bt_sources()` 只是读一次 kv（没有源或全停用就返回空表），
          不发任何请求；
        * **只查启用的源**：`bt_sources()` 给的是全部配置（含用户在设置台关掉的那些），
          这里必须过 `btsources.enabled_sources()`（顺带按 `priority` 升序）；
        * **带上插件代理**：与 `/bt-sources/test` 同一条通路 —— 设置台测试能通、
          实际搜种却不走代理是典型的「测试通过、实际不可用」；
        * 每个源一次请求，经 `limiter` 按域名节流/冷却（`btsources.search_source()` 内部做）；
        * 单个源失败只写一条说明，不影响其余源与 PT 结果。
        """
        getter = getattr(self.plugin, "bt_sources", None)
        if not callable(getter):
            return []
        try:
            sources = btsources.enabled_sources(getter() or [])
        except Exception as error:
            logger.error(f"AVHelper 读取外部 BT 源失败：{error}")
            return []
        if not sources:
            return []
        proxy = str(getattr(self.plugin, "_proxy", "") or "")
        notes: List[str] = []
        for source in sources:
            name = str(source.get("name") or "外部源")
            try:
                result = btsources.search_source(source, keyword, limiter=self.limiter,
                                                 proxy=proxy)
            except Exception as error:      # 外部源出什么错都不该拖垮搜种
                # 异常文本也要按当前源的密钥字面量脱敏，再进日志与任务说明
                why = btsources.scrub_for_source(error, source)
                logger.error(f"AVHelper 外部 BT 源 {name} 检索异常：{why}")
                notes.append(f"外部源 {name} 异常：{why[:100]}")
                continue
            if not result.get("ok"):
                notes.append(f"外部源 {name} 未取到结果：{result.get('message') or '未知原因'}")
                continue
            items = result.get("items") or []
            added = 0
            try:
                priority = int(source.get("priority") or 0)
            except (TypeError, ValueError):
                priority = 0
            for item in items:
                cand = scoring.candidate_from_external_bt(item, name, priority,
                                                          source_id=str(source.get("id") or ""))
                if not str(cand.get("_enclosure") or cand.get("hash") or ""):
                    continue                # 没有下载地址的记录不可用
                scoring.score_candidate(cand, rule)
                cands.append(cand)
                added += 1
            logger.info(f"AVHelper 外部 BT 源 {name} 命中 {added} 条（{keyword}）")
            notes.append(f"外部源 {name} 命中 {added} 条")
        return notes

    def build_task(self, number: str, actor: str = "", rule: Optional[Dict[str, Any]] = None,
                   auto: Optional[bool] = None, thumb: str = "",
                   only_sites: Optional[List[str]] = None,
                   source: str = "manual") -> Dict[str, Any]:
        """搜种并落库一条任务（含打分明细），返回任务体。

        :param auto: 任务卡上的「按规则自动」标记（只有前端用它画那句话）。``None``（默认）
            = 按规则自己判（`trigger == 'auto'`）。**它与「建完要不要自动下单」无关** ——
            那个判断只在 `_after_task()` 一处（2026-10-27 查证：订阅两条路以前都把
            `bool(rule.get('trigger') == 'auto')` 传进来，而 `_after_task()` 又自己重算一遍，
            这个参数传不传都不影响是否自动下载；真正让自动下载落空的是 `_after_task()` 里
            "有 pass 候选"与 `download()` 里"picked 优先"两个判据不一致，已修）。
        :param source: 任务来源标记，manual=界面手动搜索 /「下载该影片」，sub=订阅检查产生。
            actor 只是元数据（番号对应的演员），不能拿它推断来源。
            **来源决定要不要查重**（v4.1 §9.2 第 2 条）：`sub` 先查三处（Emby 库 / 下载台账 /
            待确认任务），命中任一就**不建这条任务**（返回一条 `state='skipped'` 的空任务，
            并补写 known）；`manual` 是用户手动洗版的明确意图，一律放行 —— 详情抽屉
            「下载该影片」与站点搜索这两个入口落库写的就是 `manual`。
        """
        rule = merge_rule(rule)
        if auto is None:
            auto = str(rule.get("trigger") or "notify") == "auto"
        retry = []
        duplicate = self.duplicate_reason(number, source, retry=retry, rule=rule, actor=actor)
        if duplicate:
            # 只在订阅那条路上会走到（manual 恒放行）：补写 known 让下一轮作品史差集不再把它
            # 当新片，然后回一条空任务 —— 调用方按 `state == 'skipped'` 给提示（见 `_after_task`）。
            self.store.known_add(number, actor)
            logger.info(f"AVHelper 订阅下单跳过：{number} 已经存在（{duplicate}），只补写 known")
            return {"id": "", "number": number, "actor": actor or "", "cands": [],
                    "state": "skipped", "reason": duplicate, "thumb": "", "auto": False,
                    "rule": rule, "source": str(source or "manual"), "pending": "",
                    "duplicate": duplicate}
        # 封面：调用方没给（番号订阅、站点搜索）时用本地索引 / 详情缓存补，补不到就留空
        thumb = str(thumb or "") or self.plugin.thumbs_of([number]).get(number, "")
        if thumb:
            self.plugin.remember_thumbs({"number": number, "cover_url": thumb})
        cands, notes = self.search_candidates(number, rule, only_sites)
        # 每条候选一个稳定唯一键（FND-002）：前端按 `任务id|cid` 记行锁、把 `cid` 发回来，
        # `download()` 据此精准命中用户点的那一条（老前端只发 `site` 时仍走旧回退）。
        stamp_candidate_keys(cands)
        reason = scoring.explain(cands, rule)
        if notes:
            reason = reason + "｜" + "；".join(notes)
        task = {
            "id": "t" + uuid.uuid4().hex[:10],
            "number": number,
            "actor": actor or "",
            "cands": cands,
            "state": "await",
            "reason": reason,
            "thumb": thumb or "",
            "auto": bool(auto),
            "rule": rule,
            "source": str(source or "manual"),
            # 卡片上的标记：'' = 普通待确认、'pt-only' = PT/BT 待确认、'none' = 所有源均未找到
            # （口径见 `rule_verdict()`；老任务没有这个字段，前端按空处理）
            "pending": rule_verdict(cands, rule)["pending"],
        }
        if retry:
            # 上次没搜到可用资源，保留原任务供手动挑选。命中后才让新任务接替它。
            if not any(c.get("pass") for c in cands):
                return task
            for tid in retry:
                if (tid in (self.store.kv_get("unverified_tasks", {}) or {})
                        or not self.store.task_set_state(tid, "failed", only_from=("await",))):
                    return {**task, "id": "", "state": "skipped", "duplicate": "原任务状态已变化"}
        self.store.task_add(task)
        return task

    # ---------- 下载 ----------

    def download(self, tid: str, site_name: str = "", image_base: str = "",
                 force: bool = False, wash_mode: str = "",
                 delivery: Optional[Dict[str, Any]] = None,
                 cid: str = "") -> Dict[str, Any]:
        """按任务 id 提交下载（用户点“下载”或自动订阅命中后调用）。

        **一单只下一次**（0.9.2 A1）：进来先用 `task_set_state(only_from=…)` 做原子认领 ——
        并发点两次、或者对已经 `pushed` / `canceled` 的任务再发一次请求，都只有第一次能通过
        （换个站点就是另一个 hash，下载器自己没法去重）。

        认领之后从**任何**出口返回都要把状态落定：成功 `pushed`，其余（没有候选 / 解析失败 /
        下载器拒绝 / 异常）一律放回 `await` 让用户能重试 —— 这条由 `try/finally` 保证，
        不靠每个 return 自己记得写。

        :param image_base: 通知附图的绝对地址前缀（由调用方从请求里取），为空时退化为不带图
        :param force: 允许下载被规则淘汰的候选（界面上的「仍要下载」，手动挑选时用）
        :param wash_mode: 洗版方式 `merge`（合并保留多版本）/ `replace`（下完删旧文件）；
            空串 = 已入库时默认 `merge`、未入库不洗版（见 `_wash_snapshot()`）
        :param delivery: 单次投递覆盖（`downloader` / `savePath` / `category`），`None` = 按规则；
            只影响这一次投递，**不改写**任何已存的规则（见 `resolve_delivery()`）
        :param cid: 用户点的那一行候选的稳定唯一键（`candidate_key()`，如 `c2`）。
            传了就**只**下这一条（同站多候选不再错下第一条）；不传 = 老前端 / 老任务，按
            `site` 回退（`force` 语义不变）。传了但对不上（任务被重搜过）= 失败，绝不拿别的行顶替。
        """
        task = self.store.task_get(tid)
        if not task:
            return {"ok": False, "message": "任务不存在或已被清理", "notice": None}
        if (self.store.kv_get("unverified_tasks", {}) or {}).get(tid):
            return {"ok": False, "receipt": "unknown", "notice": None,
                    "message": "原请求尚未核实，请先核对下载器，勿重复提交"}
        # ★ 原子认领：判断落在同一条 SQL 里（`UPDATE … WHERE state IN (…)`），并发只有一次能赢。
        if not self.store.task_set_state(tid, DOWNLOAD_CLAIMING,
                                         only_from=DOWNLOAD_CLAIM_STATES):
            return {"ok": False, "notice": None, "number": str(task.get("number") or ""),
                    "message": _claim_refused_message(str(task.get("state") or ""))}
        settled = False
        try:
            try:
                result = self._submit_download(task, site_name, image_base, force, wash_mode,
                                               delivery=delivery, cid=cid)
            except Exception as error:      # 提交链上的意外也不能把任务永久卡在 submitting
                logger.error(f"AVHelper 提交下载异常：{error}")
                result = {"ok": False, "message": f"提交下载失败：{str(error)[:160]}",
                          "notice": None}
            settled = bool(result.get("ok"))
            return result
        finally:
            if not settled:
                # 失败出口恢复成待确认（`only_from` 再校验一次：期间被别人改过就别动它）
                self.store.task_set_state(tid, "await", only_from=(DOWNLOAD_CLAIMING,))

    def _submit_download(self, task: Dict[str, Any], site_name: str, image_base: str,
                         force: bool, wash_mode: str = "",
                         delivery: Optional[Dict[str, Any]] = None,
                         cid: str = "") -> Dict[str, Any]:
        """认领成功之后的真正提交（状态收口在 `download()`，这里只管把种子推进下载器）。

        挑种优先级（FND-002）：`cid`（用户点的那一行）→ `site`（老前端 / 老任务）→
        `picked` → 第一条合格项。`cid` 给了却对不上时直接失败，不再退回 `site`
        —— 那正是「点第 2 条下了第 1 条」这个 bug 的形态。
        """
        tid = str(task.get("id") or "")
        cands = task.get("cands") or []
        cand = None
        wanted = str(cid or "").strip()
        if wanted:
            cand = next((row for index, row in enumerate(cands)
                         if candidate_key(row, index) == wanted), None)
            if cand is None:
                return {"ok": False, "message": "候选已变化（任务可能被重新搜过），请刷新任务后重试",
                        "notice": None}
        if cand is None and site_name:
            cand = next((c for c in cands
                         if c.get("site") == site_name and (force or c.get("pass"))), None)
        if cand is not None and not force and not cand.get("pass"):
            return {"ok": False, "message": "该版本不符合规则，请确认是否仍要下载", "notice": None}
        if not cand:
            cand = next((c for c in cands if c.get("picked") and c.get("pass")), None) \
                or next((c for c in cands if c.get("pass")), None)
        if not cand:
            return {"ok": False, "message": "该任务没有可下载的候选", "notice": None}

        return self._send_candidate(
            self._with_enclosure(task, cand), task, merge_rule(task.get("rule")),
            tid=tid, wash_mode=wash_mode, image_base=image_base, delivery=delivery,
        )

    def _send_candidate(self, cand: Dict[str, Any], context: Dict[str, Any], rule: Dict[str, Any],
                        *, tid: str = "", wash_mode: str = "", image_base: str = "",
                        delivery: Optional[Dict[str, Any]] = None, magnet: bool = False
                        ) -> Dict[str, Any]:
        """按具体资源防连点。不同版本可并发，锁不跨站点换票和下载器调用。"""
        number = str(context.get("number") or "")
        digest = str(cand.get("hash") or "").lower()
        site = cand.get("_site_name") or cand.get("site") or ""
        ident = cand.get("_torrent_id") or f"{number}|{cand.get('_enclosure') or ''}"
        # 下载地址可能带授权信息，队列只保留摘要。
        key = hashlib.sha256((f"bt:{digest}" if digest else f"{site}|{ident}").encode()).hexdigest()
        with self._submit_lock:
            if key in self._submitting:
                return {"ok": False, "notice": None, "message": "该资源正在提交，请稍候"}
            if key in self._pending_entries:
                return {"ok": False, "notice": None, "message": "该资源已受理，等待写入队列"}
            self._submitting.add(key)
        try:
            if key in (self.store.kv_get("unverified_tasks", {}) or {}).values():
                return {"ok": False, "receipt": "unknown", "notice": None,
                        "message": "此资源上次提交结果未知，请先核对下载器及原任务"}
            for row in self.store.kv_get(QUEUE_KEY, []) or []:
                if not isinstance(row, dict) or _is_gray(row):
                    continue
                if row.get("resourceKey") == key or (digest and str(row.get("hash")).lower() == digest):
                    return {"ok": False, "notice": None, "message": "该资源已在下载队列中"}
            wash = {} if magnet else self._prepare_wash(number, wash_mode)
            pushed = self._resolve_and_download(cand, rule, delivery=delivery)
            if not pushed.get("ok"):
                if pushed.get("receipt") == "unknown" and tid:
                    self.store.kv_update("unverified_tasks", lambda prev: {**(prev or {}), tid: key})
                return pushed

            # 下载器已返回 Hash。后续故障只影响本地记录，不能恢复为待下单。
            if tid:
                try:
                    updated = self.store.task_set_state(tid, "pushed", only_from=(DOWNLOAD_CLAIMING,))
                except Exception as error:
                    logger.error(f"AVHelper 下载任务状态写入失败（{number}）：{error}")
                    updated = False
                if not updated:
                    pushed["message"] = "下载器已受理，任务状态未同步，请勿重复提交"
            try:
                return self._record_download(
                    {**cand, "_subscription": context.get("source") == "sub" and context.get("auto")},
                    number=number, actor=str(context.get("actor") or ""),
                    thumb=str(context.get("thumb") or ""), rule=rule,
                    torrent_hash=pushed["hash"], downloader_name=pushed["downloader"],
                    message=pushed["message"], wash=wash, image_base=image_base,
                    delivery=delivery, resource_key=key, notify=not magnet, task_id=tid,
                )
            except Exception as error:
                logger.error(f"AVHelper 下载已受理，记录异常（{number}）：{error}")
                return {**pushed, "number": number, "receipt": "syncing",
                        "message": "下载器已受理，记录异常，请核对下载器"}
        finally:
            with self._submit_lock:
                self._submitting.discard(key)

    def _with_enclosure(self, task: Dict[str, Any], cand: Dict[str, Any]) -> Dict[str, Any]:
        """把服务端私存的换票配方贴回选中的候选（落库时被摘掉了，见 `store.task_add()`）。

        配方在 `task_secret` 里按**候选下标**索引（`i0`、`i1`…）：`task.cands` 的顺序就是
        落库时的顺序，任务写入后不再重排，所以下标是稳定主键。取不到（宿主 SECRET_KEY 换过、
        或老库没有这一行）就按原样返回 —— BT 候选还能靠 `hash` 拼磁力，站点候选会得到
        「候选缺少下载地址」这条明确失败。
        """
        if str(cand.get("_enclosure") or ""):
            return cand
        secrets: Dict[str, str] = {}
        try:
            secrets = self.store.task_secrets(str(task.get("id") or ""))
        except Exception as error:
            logger.error(f"AVHelper 读取换票配方失败（按无配方继续）：{error}")
        for index, row in enumerate(task.get("cands") or []):
            if row is cand:
                enclosure = str(secrets.get(f"i{index}") or "")
                return {**cand, "_enclosure": enclosure} if enclosure else cand
        return cand

    def _external_source_of(self, cand: Dict[str, Any]) -> Dict[str, Any]:
        """外部 BT 候选对应的源配置（下载受保护 `.torrent` 直链时按它取请求头）。

        候选上只带 `_source_id`（由 `_collect_external_bt()` 写入），密钥仍只在服务端：
        这条函数把源配置从 kv 里读出来，附上插件代理，交给 `SiteSearcher.resolve()`。
        取不到（源被删了 / 老任务没有该字段）就回空字典，下载链按旧路径走。
        """
        if str(cand.get("sourceType") or "") != "external_bt":
            return {}
        ident = str(cand.get("_source_id") or "")
        if not ident:
            return {}
        getter = getattr(self.plugin, "bt_sources", None)
        if not callable(getter):
            return {}
        try:
            source = btsources.source_by_id(getter() or [], ident)
        except Exception as error:
            logger.error(f"AVHelper 读取外部 BT 源配置失败：{error}")
            return {}
        if not source:
            return {}
        return {**source, "_proxy": str(getattr(self.plugin, "_proxy", "") or "")}

    def _resolve_and_download(self, cand: Dict[str, Any], rule: Dict[str, Any],
                              delivery: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """换票 + 推给下载器。成功时返回 `{ok, hash, downloader, message}`。

        两段式 enclosure（馒头换票 / 肉丝详情）必须先在插件侧换成种子字节：
        下载链只认种子内容或磁力，宿主解析换票的 `download_torrent()` 不在插件的可用面上。

        `delivery` 是**这一次**的投递覆盖（下载器 / 保存目录 / 分类），优先级高于 `rule`；
        目录与分类的归一全在 `resolve_delivery()` 一处，四条下载链都走它。
        """
        download_dir, category_arg, downloader_arg, _save, _category = resolve_delivery(
            rule, delivery)
        content = str(cand.get("_enclosure") or "")
        if not content and cand.get("src") == "BT" and cand.get("hash"):
            content = f"magnet:?xt=urn:btih:{cand['hash']}"
        if not content:
            return {"ok": False, "message": "候选缺少下载地址（种子链接或磁力）", "notice": None}
        site = self._site_by_name(str(cand["_site_name"])) if cand.get("_site_name") else None
        site = site or {}
        cookie = str(site.get("cookie") or "")
        external = self._external_source_of(cand)
        # 外部源候选才传 `external`：别的 searcher 替身（与旧测试）只实现了两参数版本
        if external:
            resolved, why = self.searcher.resolve(content, site, external=external)
        else:
            resolved, why = self.searcher.resolve(content, site)
        if resolved is None:
            return {"ok": False, "message": why or "下载地址解析失败", "notice": None}
        try:
            result = self.plugin.chain.download(
                content=resolved,
                download_dir=download_dir,
                cookie=cookie,
                category=category_arg,
                downloader=downloader_arg,
            )
        except (TimeoutError, ConnectionError):
            return {"ok": False, "receipt": "unknown",
                    "message": "未收到下载器回执，请先核对下载器，避免重复提交",
                    "notice": None}
        except Exception as error:
            logger.error(f"AVHelper 提交下载失败：{error}")
            return {"ok": False, "receipt": "unknown", "message": "回执异常，请先核对下载器，避免重复提交",
                    "notice": None}
        if not result:
            return {"ok": False, "message": "下载器没有接受该任务，请检查下载器配置", "notice": None}

        # 宿主返回 (下载器名, 种子Hash, 布局, 消息)：第 4 位是提示文案（成功时是“添加下载成功”），
        # 因此成功与否只能看 hash 是否存在——按消息判失败会把成功误报成失败。
        logger.info(f"AVHelper 下载返回：{result!r}")
        parts = list(result) if isinstance(result, (list, tuple)) else [result]
        downloader_name = parts[0] if len(parts) > 0 else None
        torrent_hash = parts[1].strip() if len(parts) > 1 and isinstance(parts[1], str) else ""
        message = parts[3] if len(parts) > 3 else None
        if not torrent_hash:
            if message and any(word in str(message).lower() for word in ("拒绝", "没接", "未接受", "已存在", "rejected")):
                return {"ok": False, "receipt": "rejected", "message": str(message), "notice": None}
            return {"ok": False, "receipt": "unknown", "message": f"下载器未返回种子 Hash：{message or '请核对下载器'}",
                    "notice": None}
        return {"ok": True, "hash": str(torrent_hash or ""),
                "downloader": str(downloader_name or ""),
                "message": str(message or "已提交下载"), "notice": None}

    def _wash_snapshot(self, number: str, wash_mode: str) -> Tuple[str, List[str], List[str]]:
        """下单瞬间快照库内旧版本 → `(wash_mode, 旧物理路径, 旧条目 id)`。

        未入库的新片返回 `("", [], [])`；已入库而调用方没指定模式时默认 `merge`
        （多版本合并保留，不删任何文件）。
        """
        mode = wash_mode_of(wash_mode)
        try:
            entry = self.plugin.emby().lookup(number) or {}
        except Exception as error:
            logger.error(f"AVHelper 读取 Emby 库内版本失败（{number}）：{error}")
            entry = {}
        if not isinstance(entry, dict) or not entry:
            return "", [], []
        versions = [row for row in (entry.get("versions") or []) if isinstance(row, dict)]
        paths = [str(row.get("path") or "") for row in versions if str(row.get("path") or "")]
        ids = [str(item) for item in (entry.get("item_ids") or []) if str(item)]
        if not ids and entry.get("id"):
            ids = [str(entry.get("id"))]
        return (mode or "merge"), paths, ids

    def _prepare_wash(self, number: str, wash_mode: str) -> Dict[str, Any]:
        """在下载器受理前固定旧文件身份，无法证明归属时仅保留合并信息。"""
        mode, paths, ids = self._wash_snapshot(number, wash_mode)
        if not mode:
            return {}
        state = {"wash_mode": mode, "replace_old_paths": paths, "old_emby_ids": ids}
        if mode == "replace" and len(paths) == 1:
            path = container_media_path(paths[0])
            state["old_file_ids"] = {path: _video_identity(Path(path))}
        return state

    def _retry_entries(self) -> None:
        """只补写已受理的回执，绝不重新调用下载器。"""
        with self._submit_lock:
            if not self._pending_entries:
                return
            pending = list(self._pending_entries.values())

            def restore(cur: Any) -> List[Dict[str, Any]]:
                ids = {row.get("id") for row in (cur or []) if isinstance(row, dict)}
                return _trim_queue([row for row in pending if row["id"] not in ids] + (cur or []))

            self.store.kv_update(QUEUE_KEY, restore)
            self._pending_entries.clear()

    def _record_download(self, cand: Dict[str, Any], *, number: str, actor: str, thumb: str,
                         rule: Dict[str, Any], torrent_hash: str, downloader_name: str,
                         message: str, wash: Dict[str, Any],
                         resource_key: str, notify: bool, task_id: str = "",
                         image_base: str = "",
                         delivery: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """下载器已接受之后的收尾：写下载队列、写台账、发开始下载通知。

        队列行与台账 `path` 存的是**实际生效的**保存目录与分类（空串就存空串）——
        `_media_roots(entry)` 的洗版删旧白名单直接读 `entry["savePath"]`，存错了就会
        把用户自定义目录里的旧版本当成越界路径跳过。归一仍然只走 `resolve_delivery()`。
        """
        _dir, _arg, _downloader, save_path, category = resolve_delivery(rule, delivery)
        if number and not thumb:
            try:
                thumb = self.plugin.thumbs_of([number]).get(number, "")
            except Exception as error:
                logger.warning(f"AVHelper 读取下载封面失败（{number}）：{error}")
        entry = {
            "id": "q" + uuid.uuid4().hex[:8],
            "resourceKey": resource_key,
            "taskId": task_id,
            "cid": str(cand.get("cid") or ""),
            "title": str(cand.get("title") or ""),
            "number": number,
            "thumb": thumb,
            "site": cand.get("site") or "",
            "adapter": cand.get("adapter") or "",
            "spec": cand.get("spec") or "",
            "cnsub": bool(cand.get("cnsub")),
            "size": cand.get("size") or "",
            "hash": str(torrent_hash or ""),
            "downloader": str(downloader_name or ""),
            "category": category,
            "savePath": save_path,
            "state": "down",
            "progress": 0,
            "added": time.strftime("%Y-%m-%d %H:%M:%S"),
        }
        entry.update(wash)
        receipt = "queued"
        # 队列与「进度刷新」共写：插入必须走原子读改写，别拿旧快照整份覆盖；
        # 上限只裁灰行（`_trim_queue`），活动项一条都不丢（0.9.2 A2）。
        try:
            self.store.kv_update(QUEUE_KEY, lambda cur: _trim_queue([entry] + (cur or [])))
        except Exception as error:
            logger.error(f"AVHelper 暂存下载回执（{number}）：{error}")
            with self._submit_lock:
                self._pending_entries[resource_key] = entry
            receipt = "syncing"
            message = "下载器已受理，队列待同步，请勿重复提交"
        # 台账登记（设计文档 §3）：提交成功先记「下载中」，完成时间等队列那一路补。
        # 写台账只是旁路记录，失败绝不影响这次提交的结果（`_ledger_upsert` 自己兜异常）。
        self._ledger_upsert(
            number,
            title=str(cand.get("title") or ""),
            actor=actor,
            thumb=self._ledger_thumb(entry["thumb"]),
            size=_size_bytes(cand.get("size")),
            hash=str(torrent_hash or ""),
            path=save_path,
            downloader=str(downloader_name or ""),
            state="downloading",
            source="plugin",
        )

        if number:
            try:
                self.store.known_add(number, actor)
            except Exception as error:
                logger.warning(f"AVHelper 登记已知番号失败（{number}）：{error}")
        notice = None
        if notify:
            try:
                public = {k: v for k, v in cand.items() if not k.startswith("_")}
                public.update(queueId=entry["id"], subscription=bool(cand.get("_subscription")))
                notice = self.notifier.download_start(number, public, image=self._absolute(thumb, image_base))
            except Exception as error:
                logger.warning(f"AVHelper 发送下载通知失败（{number}）：{error}")
        # 带上 number：接口层要靠它给「该番号已下载过」的提示（任务页那条路以前拿不到番号）
        # 带上 site/spec/src：`acquire()` 的成功提示要写清"下的是哪一条"
        return {"ok": True, "message": str(message or "已提交下载"), "notice": notice,
                "receipt": receipt, "queueId": entry["id"],
                "hash": torrent_hash, "downloader": downloader_name, "number": number,
                "site": str(cand.get("site") or ""), "spec": str(cand.get("spec") or ""),
                "src": str(cand.get("src") or "")}

    def download_direct(self, ticket: Dict[str, Any], *, wash_mode: str = "",
                        image_base: str = "",
                        delivery: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """PT 广场直下：按服务端票据里缓存的候选一步推给下载器（不建任务）。

        票据由 `ptsquare` 生成并在服务端内存里保留 30 分钟；这里拿到的 `cand` 仍带
        `_enclosure`（换票配方含站点 API Key / Passkey），**只在这一层使用，绝不回给前端**。

        `delivery` 是前端「本次投递设置」透传过来的单次覆盖（下载器 / 目录 / 分类），
        `None` = 完全按全局规则。
        """
        if not isinstance(ticket, dict) or not ticket:
            return {"success": False, "ok": False, "message": "票据已过期，请刷新列表重试"}
        cand = ticket.get("cand")
        number = str(ticket.get("number") or "")
        if not isinstance(cand, dict) or not number:
            return {"success": False, "ok": False, "message": "票据已过期，请刷新列表重试"}
        result = self._send_candidate(
            cand, ticket, merge_rule(self.plugin.global_rule()), wash_mode=wash_mode,
            image_base=image_base, delivery=delivery,
        )
        result["success"] = bool(result.get("ok"))
        return result

    # ---------- 洗版收尾 ----------

    def _media_roots(self, entry: Dict[str, Any]) -> List[str]:
        """洗版删旧允许的根目录：默认媒体目录 + 该条目的 `savePath`（都在容器内）。"""
        roots = list(DEFAULT_MEDIA_ROOTS)
        save = str((entry or {}).get("savePath") or "").strip()
        if save and save not in roots:
            roots.append(save)
        return roots

    def _new_media_paths(self, entry: Dict[str, Any]) -> List[str]:
        """仅接受按本次哈希查到的已完成单文件，目录、标题与保存位置不能证明文件归属。"""
        digest = str(entry.get("hash") or "").strip().lower()
        if not digest:
            return []
        try:
            torrents, ok = self._query_torrents([digest])
            row = torrents.get(digest) if ok else None
            if not row:
                return []
            def field(key: str) -> Any:
                return row.get(key) if isinstance(row, dict) else getattr(row, key, None)

            path = Path(container_media_path(field("content_path")))
            identity = _video_identity(path)
            if not identity or emby.parse_av_number(path.name).norm_key != emby.canon_key(entry["number"]):
                return []
            if int(field("total_size") or field("size") or 0) != identity[2]:
                return []
            if field("amount_left") != 0:
                return []
            return [str(path)]
        except Exception as error:
            logger.warning(f"AVHelper 新文件核验失败，保留旧版（{error}）")
            return []

    def _schedule_merge(self, number: str, old_ids: Any = None) -> None:
        """把「合并多版本」排进后台延迟任务（插件侧实现，缺失时只记日志）。"""
        scheduler = getattr(self.plugin, "schedule_merge_versions", None)
        if not callable(scheduler):
            logger.info(f"AVHelper 洗版合并跳过：宿主未提供延迟任务入口（{number}）")
            return
        try:
            scheduler(number, [str(item) for item in (old_ids or []) if str(item)])
        except Exception as error:
            logger.error(f"AVHelper 排期合并多版本失败（{number}）：{error}")

    def _wash_after_done(self, entry: Dict[str, Any]) -> None:
        """洗版收尾（首次确认下载完成时跑一次）：`replace` 删旧文件、`merge` 延迟合并。"""
        mode = str((entry or {}).get("wash_mode") or "")
        number = str((entry or {}).get("number") or "")
        if mode not in ("merge", "replace") or not number:
            return
        client = None
        try:
            client = self.plugin.emby_client()
        except Exception as error:
            logger.error(f"AVHelper 取 Emby 客户端失败（{number}）：{error}")
        if mode == "replace":
            old_paths = [str(item) for item in (entry.get("replace_old_paths") or []) if str(item)]
            snapshot = entry.get("old_file_ids")
            new_paths = self._new_media_paths(entry) if snapshot else []
            if len(old_paths) != 1 or len(new_paths) != 1 or not isinstance(snapshot, dict):
                logger.warning(f"AVHelper 保留旧版（{number}）：缺少下单快照或新文件不能核实")
                return
            path = container_media_path(old_paths[0])
            old_id = _video_identity(Path(path))
            new_id = _video_identity(Path(new_paths[0]))
            if (not new_id or not old_id or snapshot.get(path) != old_id or old_id[:2] == new_id[:2]
                    or emby.parse_av_number(Path(path).name).norm_key != emby.canon_key(number)):
                logger.warning(f"AVHelper 保留旧版（{number}）：文件身份或番号校验失败")
                return
            result = safe_delete_old_media(old_paths, new_paths=new_paths,
                                           expected={path: old_id, new_paths[0]: new_id},
                                           allowed_roots=self._media_roots(entry))
            logger.info(f"AVHelper 洗版删旧 {number}：{result.get('message')}")
            for item in result.get("skipped") or []:
                logger.info(f"AVHelper 洗版跳过 {item.get('path')}：{item.get('reason')}")
            if client is not None:
                client.refresh_library()
            return
        # merge：先让 Emby 扫一遍，延迟任务再查条目并合并（等实时监控把新文件收进库）
        if client is not None:
            client.refresh_library()
        self._schedule_merge(number, entry.get("old_emby_ids") or [])


    def acquire(self, number: str, actor: str = "", rule: Optional[Dict[str, Any]] = None,
                thumb: str = "", image_base: str = "",
                only_sites: Optional[List[str]] = None) -> Dict[str, Any]:
        """「下载该影片」：搜种 → 按规则判定 → 当场下载，或落一条待确认任务。

        与 `build_task()` 的区别只有一个，但正是用户报的那个问题：**它按规则里的
        `trigger` 决定要不要当场下单**。手动这条路以前在接口层恒传 `auto=False`
        （`__init__.py` 的 `api_task_search`），规则写着「自动下载」也不会下。

        :param image_base: 通知附图的绝对地址前缀（同 `download()`）。
        """
        rule = merge_rule(rule)
        auto = str(rule.get("trigger") or "notify") == "auto"
        task = self.build_task(number, actor, rule, auto, thumb, only_sites, source="manual")
        verdict = rule_verdict(task.get("cands") or [], rule)

        result: Optional[Dict[str, Any]] = None
        if auto and (verdict["pt"] == "hit" or verdict["bt"] == "hit"):
            # `download()` 不传站点 = 取排序后 `picked` 的那条，也就是排序键下的第一条
            # 合格候选（分辨率档 → PT/BT 与源优先级 → 版本档 → 分数），不是单纯分数最高那条
            result = self.download(str(task.get("id") or ""), image_base=image_base)

        downloaded = bool(result and result.get("ok"))
        if downloaded:
            # 状态已变成 pushed，回给界面的应当是刷新过的那一份
            task = self.store.task_get(str(task.get("id") or "")) or task

        toasts = acquire_feedback(task, verdict, result if downloaded else None)
        receipt = (result or {}).get("receipt") or ("queued" if downloaded else "rejected" if result else "pending")
        if receipt in ("unknown", "syncing"):
            task["receipt"] = receipt
            toasts = [{"level": "warning", "text": result["message"]}]
        elif result is not None and not result.get("ok"):
            toasts.append({"level": "warning",
                           "text": f"自动下载失败：{result.get('message') or '请稍后重试'}"})
        logger.info(f"AVHelper 下载该影片 {number}：pt={verdict['pt']} bt={verdict['bt']} "
                    f"pending={verdict['pending']!r} 候选 {len(task.get('cands') or [])} 条 "
                    f"→ {'已提交下载' if downloaded else '待确认'}")
        return {
            "task": task,
            "outcome": "downloaded" if downloaded else "pending",
            "receipt": receipt,
            "queueId": (result or {}).get("queueId", ""),
            "pt": verdict["pt"],
            "bt": verdict["bt"],
            "pending": verdict["pending"],
            "candCount": len(task.get("cands") or []),
            "passCount": int(verdict["pt_pass"]) + int(verdict["bt_pass"]),
            "hash": str((result or {}).get("hash") or "") if downloaded else "",
            "downloader": str((result or {}).get("downloader") or "") if downloaded else "",
            "site": str((result or {}).get("site") or "") if downloaded else "",
            "spec": str((result or {}).get("spec") or "") if downloaded else "",
            "toasts": toasts,
            "message": "；".join(t["text"] for t in toasts),
        }

    def download_magnet(self, number: str, info_hash: str, name: str = "",
                        delivery: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """详情页磁力直接推给下载器（界面上的「下载」，省掉复制再粘贴）。

        与 download() 的区别：候选不是站点搜来的，而是 javdb 详情页里的磁力 Hash，
        没有打分与规则淘汰一说，直接用全局规则里的保存路径、分类与下载器；
        `delivery` 非空时用它的三个键覆盖这一次投递（不写回全局规则）。
        """
        digest = str(info_hash or "").strip().lower()
        if not re.fullmatch(r"[0-9a-f]{40}", digest):
            return {"ok": False, "message": "磁力 Hash 不是 40 位十六进制", "notice": None}
        cand = {"src": "BT", "site": "JavDB 磁力", "hash": digest,
                "title": str(name or ""), "spec": str(name or "")[:60]}
        return self._send_candidate(cand, {"number": number}, merge_rule(self.plugin.global_rule()),
                                    delivery=delivery, magnet=True)

    @staticmethod
    def _absolute(path: Any, base: str = "") -> str:
        """把插件内的相对图片地址转成绝对地址（通知渠道要能直接取到图）。

        取不到任何可用前缀时返回空串，宁可不带图，也不发一个渠道取不到的相对地址。
        """
        url = str(path or "")
        if not url:
            return ""
        if url.startswith("http://") or url.startswith("https://"):
            return url
        if base:
            return base.rstrip("/") + url
        try:
            domain = settings.MP_DOMAIN(url)
            if domain:
                return str(domain)
        except Exception:
            pass
        return ""

    def task_list(self) -> List[Dict[str, Any]]:
        """任务列表：缺封面的任务用本地索引 / 详情缓存补上（不发网络请求）。"""
        tasks = self.store.task_list()
        self.plugin.fill_thumbs(tasks)
        unverified = self.store.kv_get("unverified_tasks", {}) or {}
        for task in tasks:
            if task.get("state") == "await" and task["id"] in unverified:
                task["receipt"] = "unknown"
        return tasks

    def cancel_task(self, tid: str) -> Dict[str, Any]:
        """取消一条待确认任务：状态置 canceled，任务页与角标都不再算它。

        只允许取消还没提交下载的（state=await）：种子一旦推进下载器，
        插件这边说「已取消」就是假话，那种情况让用户去下载器里停。
        """
        task = self.store.task_get(tid)
        if not task:
            return {"ok": False, "message": "任务不存在或已被清理"}
        if str(task.get("state") or "") != "await":
            return {"ok": False, "message": "该任务已提交下载，取消请到下载器里操作"}
        # ★ P1-7：**条件写**而不是"读→比对→写"。上面那次 `task_get` 到下一条语句之间，
        #   另一条路径（用户点「下载该影片」/ 定时任务）可能刚把它推成 `pushed`；
        #   老写法会把 `canceled` 盖上去 —— 界面上说"已取消"，下载器里却在跑。
        #   `only_from=("await",)` 让判断落在同一条 SQL 里，返回 False 就说明有人抢先了。
        if not self.store.task_set_state(tid, "canceled", only_from=("await",)):
            return {"ok": False, "message": "该任务状态刚刚变了（可能已提交下载），请刷新后重试"}
        if tid in (self.store.kv_get("unverified_tasks", {}) or {}):
            self.store.kv_update("unverified_tasks", lambda rows: {k: v for k, v in (rows or {}).items() if k != tid})
        logger.info(f"AVHelper 取消待确认任务：{task.get('number')}（{tid}）")
        return {"ok": True, "message": f"已取消 {task.get('number') or ''} 的待确认任务"}

    def cancel_all(self, number_or_key: str, cancel_sub: bool = True) -> Dict[str, Any]:
        """「不要了」的三个出口一次做干净（v4.1 §9.2 第 4 条）。

        **返回形状定死了，S8 按这个接**::

            {
              'ok': bool,            # 四步全成功才 True
              'steps': {
                  'torrent': {'ok': bool, 'detail': str},   # 让下载器删种（不动磁盘文件）
                  'ledger':  {'ok': bool, 'detail': str},   # 台账打墓碑 hidden=1
                  'sub':     {'ok': bool, 'detail': str},   # 删对应的番号/演员订阅
                  'known':   {'ok': bool, 'detail': str},   # 写 known 忽略表
              },
              'error': str,          # 失败步骤的原因摘要（都成功时是空串）
            }

        每一步都**独立成败**：删种子失败不该拦住台账与订阅的清理（用户点了「不要了」，
        最要紧的是"它别再回来"）。`ok=False` 时 `error` 里会写清是哪一步没做成。

        :param cancel_sub: 默认 True = 连订阅一起删（界面上默认勾选）；False = 只清前三步。

        关于删文件：`remove_torrents(delete_file=False)` —— **只摘下载器里的任务，不删磁盘文件**。
        这条路径的语义是「我不要这个下载了」，而不是「删掉这个视频」；已经下好的正片在媒体库里，
        顺手删文件是破坏性动作，不该由一个取消按钮代劳（要清理由用户自己去下载器/文件管理里做）。
        """
        steps: Dict[str, Dict[str, Any]] = {
            "torrent": {"ok": True, "detail": ""},
            "ledger": {"ok": True, "detail": ""},
            "sub": {"ok": True, "detail": ""},
            "known": {"ok": True, "detail": ""},
        }
        raw = str(number_or_key or "").strip()
        if not raw:
            return {"ok": False, "steps": steps, "error": "缺少番号或归一化键"}
        keys = self._match_keys(raw)
        canon = _canon(raw)

        # 1) 下载器种子：队列里（正在下）与台账里（已完成/失败）两处的 hash 都要算上
        hashes: List[str] = []
        for entry in (self.store.kv_get(QUEUE_KEY, []) or []):
            if isinstance(entry, dict) and _same_number(entry.get("number"), keys, canon):
                digest = str(entry.get("hash") or "").strip()
                if digest:
                    hashes.append(digest)
        actor = ""
        try:
            for row in (self.store.download_list() or []):
                if not isinstance(row, dict) or not _same_number(row.get("key"), keys, canon):
                    continue
                actor = actor or str(row.get("actor") or "")
                digest = str(row.get("hash") or "").strip()
                if digest:
                    hashes.append(digest)
        except Exception as error:
            logger.error(f"AVHelper 取消时读台账失败（{raw}）：{error}")
        hashes = list(dict.fromkeys(h.lower() for h in hashes if h))
        if not hashes:
            steps["torrent"] = {"ok": True, "detail": "下载器里没有这个番号的种子（跳过）"}
        else:
            ok, detail = self._remove_torrents(hashes)
            steps["torrent"] = {"ok": ok, "detail": detail}

        # 2) 台账打墓碑（`download_delete` 是幂等的）
        try:
            done = bool(self.store.download_delete(raw))
            steps["ledger"] = {"ok": done,
                               "detail": "已从下载历史移除（hidden=1）" if done
                                         else "归一不出番号键，无法移除记录"}
        except Exception as error:
            logger.error(f"AVHelper 取消时写台账墓碑失败（{raw}）：{error}")
            steps["ledger"] = {"ok": False, "detail": f"移除下载记录失败：{str(error)[:120]}"}

        # 3) 订阅：番号订阅按番号对，演员订阅按台账里记的演员对
        if not cancel_sub:
            steps["sub"] = {"ok": True, "detail": "按参数跳过（cancel_sub=false）"}
        else:
            steps["sub"] = self._drop_subs(keys, canon, actor)

        # 4) known 忽略表：写进去，下次检查/下单就当它已经存在
        try:
            self.store.known_add(raw, actor)
            steps["known"] = {"ok": True, "detail": "已写入忽略表（known）"}
        except Exception as error:
            logger.error(f"AVHelper 取消时写 known 失败（{raw}）：{error}")
            steps["known"] = {"ok": False, "detail": f"写入忽略表失败：{str(error)[:120]}"}

        failed = [f"{name}：{step['detail']}" for name, step in steps.items() if not step["ok"]]
        logger.info(f"AVHelper「不要了」{raw}："
                    + "；".join(f"{name}={step['detail'] or 'ok'}" for name, step in steps.items()))
        return {"ok": not failed, "steps": steps, "error": "；".join(failed)}

    # ---------- 队列行的三个出口：取消 / 换资源 / 不要了（2026-10-15） ----------
    #
    # 与上面 `cancel_all()` 的分工（别混，两者是**粒度不同**的两件事）：
    # - `cancel_all(number_or_key)`：**按番号**把三处（种子/台账/订阅）一次清干净，界面入口是
    #   下载历史那行 / 详情页的「不要了」；
    # - 本节的四个方法：**按队列行 id**，服务下载页那一行上的三颗按钮 ——
    #   取消（删种子 + 行留在原位）、换资源（回任务页重挑）、不要了（清干净后把行摘掉）。

    def _find_queue_entry(self, tid: str) -> Optional[Dict[str, Any]]:
        """按队列行 id 取一条（找不到返回 None）。

        `_queue_fingerprint` 的第一个字段就是 `id`（提交下载时生成 `q` + 8 位十六进制），
        所以按 id 找天然唯一；老数据里 id 缺失的条目按 hash 兜一层。
        """
        target = str(tid or "").strip()
        if not target:
            return None
        for entry in (self.store.kv_get(QUEUE_KEY, []) or []):
            if not isinstance(entry, dict):
                continue
            if str(entry.get("id") or "") == target:
                return entry
            if target and str(entry.get("hash") or "").lower() == target.lower():
                return entry
        return None

    def _same_queue_row(self, entry: Any, tid: str) -> bool:
        """这条队列行是不是 `tid` 指的那一条（按 id 优先，老数据没有 id 时按 hash 兜底）。

        三个方法（取消/换资源/不要了）与摘行都用同一个判据，否则会出现"找到了但摘不掉"
        ——队列里 `id` 是提交下载时生成的，只有升级前的老快照可能缺它。
        """
        if not isinstance(entry, dict):
            return False
        target = str(tid or "").strip()
        if not target:
            return False
        if str(entry.get("id") or "") == target:
            return True
        digest = str(entry.get("hash") or "").lower()
        return bool(digest) and digest == target.lower()

    def _remove_queue_row(self, tid: str) -> bool:
        """按 id 把一条队列行摘掉（就地、按指纹；返回是否真的摘掉了）。

        为什么必须走 `kv_update` 的读改写：取快照与摘除之间「提交下载」还会插入新条目，
        整份写回会把那条冲掉（`_flush_done` 里同样的老毛病）。
        """
        target = str(tid or "").strip()
        if not target:
            return False
        removed = {"ok": False}

        def keep(cur: Any) -> List[Dict[str, Any]]:
            out: List[Dict[str, Any]] = []
            for item in (cur or []):
                if self._same_queue_row(item, target):
                    removed["ok"] = True
                    continue
                out.append(item)
            return out

        try:
            self.store.kv_update(QUEUE_KEY, keep)
        except Exception as error:
            logger.error(f"AVHelper 从队列摘除条目失败（{target}）：{error}")
            return False
        return bool(removed["ok"])

    def cancel_entry(self, tid: str, delete_file: bool = True) -> Dict[str, Any]:
        """「取消下载」：删下载器里的种子（默认连已下载的部分文件）→ 队列行改 `canceled` 留在原位。

        **行不摘**（用户 2026-10-15 明确要求"条目不要立即消失，应保留在原位置"）：留在原位
        用户才能接着点「换资源」或「不要了」；这两个出口见 `return_entry()` / `discard_entry()`。

        纪律三条：
        1. **先删种子、成功了才改状态**：删失败（下载器失联/拒绝）就什么都不改并返回失败 ——
           否则条目会一边写着"已取消"、一边还在下载，下一轮 `_merge_queue` 还会把它翻回 `down`；
        2. 种子本来就不在下载器里 → 算成功（目标状态已经达到，见 `_remove_torrents()`）；
        3. 台账那条「提交下载时写的 `downloading`」**打墓碑** —— 这次下载没发生，
           历史页不该多一行"不在库"。用户真要重下时 `download_upsert` 会自动解除墓碑。
        """
        entry = self._find_queue_entry(tid)
        if not entry:
            return {"ok": False, "message": "这条下载记录已经不在了"}
        state = _queue_state(entry)
        if state == QUEUE_CANCELED_STATE:
            return {"ok": True, "message": "这条已经在取消状态"}
        if state == "done":
            return {"ok": False,
                    "message": "这一条已经下载完成，不能在这里取消；要删请到下载器里操作"}

        number = str(entry.get("number") or "")
        digest = str(entry.get("hash") or "").strip()
        if digest:
            ok, detail = self._remove_torrents([digest], delete_file=delete_file)
            if not ok:
                return {"ok": False, "message": detail or "下载器没有接受删除请求"}
        else:
            detail = "这条记录没有种子 Hash，只改了界面状态"
            logger.info(f"AVHelper 取消下载（无 hash）：{number or tid}")
        if number:
            try:
                self.store.download_delete(number)
            except Exception as error:
                logger.error(f"AVHelper 取消下载时写台账墓碑失败（{number}）：{error}")

        def mark(cur: Any) -> List[Dict[str, Any]]:
            out: List[Dict[str, Any]] = []
            for item in (cur or []):
                if self._same_queue_row(item, tid):
                    row = dict(item)
                    row["state"] = QUEUE_CANCELED_STATE
                    row["canceled_at"] = time.strftime("%Y-%m-%d %H:%M:%S")
                    row["canceled_detail"] = str(detail)[:200]
                    row.pop("miss", None)          # 冻结条目不再累计"查不到"
                    out.append(row)
                else:
                    out.append(item)
            return out

        try:
            self.store.kv_update(QUEUE_KEY, mark)
        except Exception as error:
            logger.error(f"AVHelper 标记取消状态失败（{tid}）：{error}")
        logger.info(f"AVHelper 取消下载：{number or tid} —— {detail}")
        self.notifier.info("已取消下载", f"{number or tid} 的下载已取消，条目留在原位，"
                                          "可以『换资源』或『不要了』")
        return {"ok": True, "message": f"已取消 {number or tid} 的下载", "detail": detail}

    def return_entry(self, tid: str) -> Dict[str, Any]:
        """仅按队列记录的任务 ID 恢复候选。无法关联时保留原行，交给用户手动搜索。"""
        entry = self._find_queue_entry(tid)
        if not entry:
            return {"ok": False, "message": "这条下载记录已经不在了"}
        number = str(entry.get("number") or "")
        task_id = str(entry.get("taskId") or "")
        task = self.store.task_get(task_id) if task_id else None
        if (not task or not number or emby.norm_key(task.get("number")) != emby.norm_key(number)
                or not task.get("cands") or task.get("state") not in ("pushed", "await")):
            return {"ok": True, "searchNumber": number,
                    "message": "未找到原任务，保留下载记录。请在站点搜索中确认番号后重新搜索"}
        if task["state"] == "pushed" and not self.store.task_set_state(task_id, "await", only_from=("pushed",)):
            return {"ok": False, "message": "任务状态已变化，请刷新后核对"}
        self.notifier.info("已回到任务列表", f"{number} 可以重新选择资源")
        return {"ok": True, "taskId": task_id, "message": "已恢复原任务，下载记录保留在列表中"}

    def discard_entry(self, tid: str, unsubscribe: bool = True) -> Dict[str, Any]:
        """「不要了」：彻底取消 —— 摘行 + 台账墓碑 + 任务置 `canceled`（+ 可选删订阅 + 写 known）。

        与 `cancel_all()` 的关系：那一个**按番号**清三处（种子/台账/订阅），这一个**按队列行 id**，
        并且多做两件"这条下载不再回来"的事 —— 摘掉这一行、把它对应的任务标成已取消。

        **种子那一步不在这里做**：直接复用 `cancel_all()` 的（它会同时收队列行与台账里的 hash，
        比只删这一行的 hash 更彻底）。这里再删一次就是同一个请求发两遍 —— 实测过，
        `_remove_torrents` 每次都会真的打一次下载器。
        """
        entry = self._find_queue_entry(tid)
        number = str(entry.get("number") or "") if entry else ""
        if not number:
            if entry:
                return {"ok": False, "message": "这条记录没有番号，无法彻底取消"}
            return {"ok": False, "message": "这条下载记录已经不在了"}
        # 台账墓碑 / 删订阅 / 写 known 忽略表 —— 都由 `cancel_all()` 一次做完（种子也在它那一步）
        result = self.cancel_all(number, cancel_sub=bool(unsubscribe))
        self._remove_queue_row(str(tid))
        key = emby.norm_key(number)
        try:
            for task in (self.store.task_list(limit=200) or []):
                if not isinstance(task, dict) or str(task.get("state") or "") == "canceled":
                    continue
                if key and emby.norm_key(str(task.get("number") or "")) == key:
                    self.store.task_set_state(str(task.get("id") or ""), "canceled")
        except Exception as error:
            logger.error(f"AVHelper「不要了」置任务取消失败：{error}")
        logger.info(f"AVHelper「不要了」：{number}（unsubscribe={bool(unsubscribe)}）")
        self.notifier.info("已取消", f"{number} 已从下载列表移除"
                                    + ("，订阅也一并取消" if unsubscribe else ""))
        return {"ok": True, "message": f"已彻底取消 {number}", "steps": result.get("steps") or {},
                "error": str(result.get("error") or "")}

    def drop_entry(self, tid: str) -> Dict[str, Any]:
        """只把这一行从下载列表去掉（不动下载器、不动台账、不动订阅）。

        只允许移除已取消或失败的记录：`down` 的行要走 `cancel_entry`（先删种子），
        否则用户会以为"取消了"，而下载器里那颗种子还在跑。
        """
        entry = self._find_queue_entry(tid)
        if not entry:
            return {"ok": False, "message": "这条下载记录已经不在了"}
        if not _is_gray(entry):
            return {"ok": False, "message": "这条还在下载中，请先「取消下载」"}
        if not self._remove_queue_row(str(tid)):
            return {"ok": False, "message": "没能把这条从下载列表移除，请重试"}
        logger.info(f"AVHelper 移除已取消的下载行：{entry.get('number') or tid}")
        return {"ok": True, "message": "已从下载列表移除"}

    def _remove_torrents(self, hashes: List[str], delete_file: bool = False) -> Tuple[bool, str]:
        """让下载器删掉这些种子，返回 `(成功?, 说明)`。

        :param delete_file: `True` = 连磁盘上已下载的部分一起删；`False`（默认）= 只摘任务。
            **两个调用方的口径是不同的，别统一**：
            - 「不要了」(`cancel_all`) 走 `False`：那是"我不要这个下载了"，已经下好的正片可能
              就在媒体库里，顺手删文件是破坏性动作（见 `cancel_all` 的说明）；
            - 「取消下载」(队列行上那颗按钮) 走 `True`：取消的是**还没下完**的任务，
              留着的半截文件既占地方、又会让下一次下同一个种子时 qB 拿旧数据去校验。
        """
        chain = getattr(self.plugin, "chain", None)
        if chain is None:
            return False, "宿主没有可用的下载链，删不了种子"
        try:
            try:
                result = chain.remove_torrents(hashs=list(hashes), delete_file=bool(delete_file))
            except TypeError:               # 老宿主的形参表不同
                result = chain.remove_torrents(hashs=list(hashes))
        except Exception as error:
            logger.error(f"AVHelper 删除下载器种子失败：{error}")
            return False, f"删除下载器种子失败：{str(error)[:120]}"
        if result:
            tail = "（含已下载的部分文件）" if delete_file else "（不动磁盘文件）"
            return True, f"已从下载器删除 {len(hashes)} 个种子{tail}"
        # 删返回 False 也可能是「这些 hash 本来就不在下载器里」（qB 对不存在的 id 就回 False）：
        # 复查一遍再下结论 —— 目标状态是"下载器里没有它"，已经达到就算成功。
        try:
            left, reliable = self._query_torrents(list(hashes))
        except Exception as error:
            left, reliable = {}, False
            logger.error(f"AVHelper 删除种子后复查失败：{error}")
        if reliable and not left:
            return True, "下载器里已经没有这些种子（无需删除）"
        return False, "下载器没有接受删除请求"

    def _drop_subs(self, keys: List[str], canon: str, actor: str) -> Dict[str, Any]:
        """删掉与这个番号相关的订阅（番号订阅按番号，演员订阅按台账里的演员）。"""
        try:
            subs = self.store.sub_list() or []
        except Exception as error:
            logger.error(f"AVHelper 取消时读订阅失败：{error}")
            return {"ok": False, "detail": f"读订阅失败：{str(error)[:120]}"}
        removed: List[str] = []
        for sub in subs:
            kind = str(sub.get("type") or "")
            name = str(sub.get("name") or "")
            hit = (kind == "number" and _same_number(name, keys, canon)) \
                or (kind == "actor" and actor and name == actor)
            if not hit:
                continue
            try:
                self.store.sub_del(int(sub.get("id") or 0))
                removed.append(f"{'番号' if kind == 'number' else '演员'}{name}")
            except Exception as error:
                logger.error(f"AVHelper 删除订阅失败（{name}）：{error}")
                return {"ok": False, "detail": f"删订阅失败：{str(error)[:120]}"}
        if not removed:
            return {"ok": True, "detail": "没有对应的订阅（跳过）"}
        if not actor:
            # 演员那半没得对：台账里没有演员字段时只能按番号删，说清楚免得看着像漏了
            return {"ok": True, "detail": "已删除订阅：" + "、".join(removed) + "（无演员信息，演员订阅未动）"}
        return {"ok": True, "detail": "已删除订阅：" + "、".join(removed)}

    def _percent(self, raw: float, downloader: str) -> float:
        """把下载器给的 `progress` 换算成百分比（0-100）。

        **同一个字段，宿主各下载器模块给的口径不一样**（2026-10-12 读宿主源码核对）：

        - qbittorrent：`progress=(torrent_data.get('progress') or 0) * 100` —— 已经是百分比；
        - transmission：直接透传 `percent_done` —— 还是 0-1 的小数。

        判据只能用读数本身：`> 1` 必然已是百分比，顺便把「这台下载器是百分比口径」记进
        `self._scales`；`<= 1` 时按记下的口径走，没见过的下载器沿用旧行为（当小数 ×100）。
        不这么认的话，qB 上真实的 0.5% 会被画成 50%，进度条一开始就乱跳。
        插件重启后这份记忆会丢，但任何一条超过 1% 的读数都会立刻把它补回来。
        """
        name = str(downloader or "")
        if raw > 1:
            self._scales[name] = True
            return min(100.0, max(0.0, raw))
        if self._scales.get(name):
            return min(100.0, max(0.0, raw))
        return min(100.0, max(0.0, raw * 100))

    def _merge_queue(self, queue: List[Dict[str, Any]], by_hash: Dict[str, Any],
                     thumbs: Dict[str, str],
                     missing: Optional[Set[str]] = None) -> List[Dict[str, Any]]:
        """把补到的封面与下载器进度就地合并进队列。

        `queue` 传进来的是**当前**数据（由 `Store.kv_update` 持锁取出），只按 id/hash 改命中项，
        快照之外的条目一个都不动——被合并掉的那次丢记录就是这么来的。

        :param missing: 本轮**确认**下载器里已经没有的 hash 集合（小写）。`None` = 本轮没问、
            或者没问成，一个都不算缺失 —— 下载器连不上时绝不能把队列当成「全被删了」清空。
            命中缺失的条目累加 `miss` 轮数（查到就清零），够 `QUEUE_MISS_LIMIT` 由
            `_flush_gone` 收尾；用户手动在下载器里取消下载就是这么被发现的。
        """
        now = time.time()
        for entry in queue:
            # 冻结条目（`canceled`）**整条跳过**：下载器里可能还查得到那个 hash（删种子失败、
            # 或用户是在别处删的），照常合并就会把它翻回 `down`/`done` —— 用户刚点的取消白点了。
            if _is_frozen(entry):
                continue
            tid = str(entry.get("id") or "")
            if tid and tid in thumbs and thumbs[tid] != entry.get("thumb"):
                entry["thumb"] = thumbs[tid]
            digest = str(entry.get("hash") or "").lower()
            torrent = by_hash.get(digest) if digest else None
            if not torrent:
                # 已经 `done` 的条目不算缺失：下完的种子被清理掉是正常的，它们由 `_flush_done`
                # 登记进台账后摘走，别在这里再记一笔「不见了」。
                if (digest and missing and digest in missing
                        and str(entry.get("state") or "") != "done"):
                    entry["miss"] = int(entry.get("miss") or 0) + 1
                continue
            entry["miss"] = 0
            name = str(getattr(torrent, "downloader", "") or entry.get("downloader") or "")
            # 速度与剩余时间（2026-10-15 加）：宿主早就给了这两个字段
            # （`app/schemas/transfer.py` 的 `DownloaderTorrent.dlspeed` / `left_time`，
            # qB 模块已经排好成 "1.2 MB"/"8m" 这类可读串），插件以前白白丢掉，
            # 界面上只有一根进度条 —— 用户看不出"还在动没有"。
            # 拿不到就写空串（界面按"没有就不画"处理），**不编造**。
            for attr, key in (("dlspeed", "speed"), ("left_time", "eta")):
                try:
                    value = str(getattr(torrent, attr, "") or "").strip()
                except Exception:
                    value = ""
                if value:
                    entry[key] = value
                else:
                    entry.pop(key, None)
            entry["state_detail"] = str(getattr(torrent, "state", "") or "").strip().lower()
            try:
                raw = float(getattr(torrent, "progress", 0) or 0)
            except (TypeError, ValueError):
                raw = 0.0
            try:
                prev_percent = float(entry.get("progress") or 0)
            except (TypeError, ValueError):
                prev_percent = 0.0
            percent = self._percent(raw, name)
            entry["progress"] = int(round(percent))
            state = str(getattr(torrent, "state", "") or "").lower()
            hard = _hard_fail_state(torrent)
            # 「活着的证据」：宿主报 downloading（只可能是那七个下载态之一），或者进度往前走了。
            alive = state == "downloading" or percent > prev_percent + 0.01
            reason = _failure_reason(torrent, percent)
            was_failed = str(entry.get("state") or "") == "failed"
            if reason and not hard and alive:
                # 「completed 但没到 100」被活着的证据推翻：刚加进下载器的过渡态过去了
                reason = ""
            if reason:
                # 失败态优先：既不能算「下完了」，也不许被后面的轮次翻回来。台账那一笔交给
                # `_flush_failed()` 在本次 `kv_update` 之外写 —— 与 `_flush_done` / `_flush_gone`
                # 同一套分工：`_merge_queue` 只改快照（它跑在 `kv_update` 的锁里），
                # 「登记成功才打标记、失败留队列下轮重试」这条只能等锁放掉才做得了。
                #
                # 认账分两种证据强度（2026-11-26，见 `QUEUE_FAIL_STRIKES`）：
                # ① 种子自己报的失败态 = 硬证据，读到就落 failed；
                # ② 「completed 但没到 100」= 只是**怀疑** —— 宿主把过渡态也归一到 completed，
                #    刚加进下载器那几秒正好落在那里。要连着两轮、且跨过 `QUEUE_FAIL_CONFIRM`
                #    才落 failed；确认之前一律按「还在下」画，别冤枉一颗正在跑的种子。
                if hard or was_failed:
                    confirm = True
                else:
                    strikes = int(entry.get("suspect") or 0) + 1
                    since = float(entry.get("suspect_since") or 0.0) or now
                    entry["suspect"] = strikes
                    entry["suspect_since"] = since
                    window = (QUEUE_FAIL_CONFIRM_ZERO if percent < 0.5
                              else QUEUE_FAIL_CONFIRM)
                    confirm = strikes >= QUEUE_FAIL_STRIKES and now - since >= window
                if not confirm:
                    entry["state"] = "down"
                    continue
                entry.pop("suspect", None)
                entry.pop("suspect_since", None)
                if not was_failed:
                    entry["failed_ledger"] = False      # 这一轮才判失败 → 等 `_flush_failed` 登记
                entry["state"] = "failed"
                entry["failed_reason"] = reason
                continue
            # 走到这里 = 这一轮没有任何（站得住的）失败证据：怀疑计数清零
            # （真失败不会自己好，会一直读得到）
            entry.pop("suspect", None)
            entry.pop("suspect_since", None)
            if was_failed:
                # 判过失败的条目要能被**活着的证据**翻回来（2026-11-26）：宿主报 downloading
                # 或进度往前走了，都说明刚才那笔「失败」是过渡态误判。旧写法只认「进度到 100」，
                # 于是误判的条目会一直挂着「下载失败」、进度条却在涨 —— 2026-11-26 的现场
                # 就是这样（四部片子 28%~74% 还在下，界面上却写着「下载失败」）。
                if not alive and percent < QUEUE_DONE_RAW:
                    continue
                entry.pop("failed_reason", None)
                if entry.pop("failed_ledger", None):
                    # 台账里那一笔 failed 也要撤掉：`_flush_recovered()` 在锁外做
                    entry["recovered"] = True
                if percent < QUEUE_DONE_RAW:
                    entry["state"] = "down"
                    continue
            elif state == QUEUE_DONE_STATE and percent < QUEUE_DONE_RAW:
                # 宿主说完成、进度却没到 100，又不算失败（过渡态 / 刚掉回重新校验）：
                # **不许**落成 done —— 那会直接入账成「已下载」。按还在下画。
                entry["state"] = "down"
                continue
            # 状态是主判据；`upload`/`做种` 与进度数字都是给「宿主没把状态归一好」留的兜底。
            # 数字兜底仍然用**原始读数** `raw` 而不是换算后的 `percent`：`_percent()` 在
            # 「这台下载器还没有过 >1 的读数」时会按小数口径 ×100，于是 qB 上真实的 1%
            # （原生 1.0）会被算成 100% —— 拿它当完成判据就会把刚下 1% 的片子标成已下载。
            if (state == QUEUE_DONE_STATE or "upload" in state or "做种" in state
                    or raw >= QUEUE_DONE_RAW):
                entry["state"] = "done"
            elif state:
                entry["state"] = "down"
        # 上限只裁灰行：活动项一条都不许因为队列长度被丢掉（0.9.2 A2）
        return _trim_queue(queue)

    def queue(self, fresh: bool = False) -> List[Dict[str, Any]]:
        """返回下载队列（顺带补番号封面），并**按需**从下载器刷新真实进度。

        两条读法（2026-10-11 改，起因是 `/bootstrap` 每次 0.6 秒）：

        | 调用方 | `fresh` | 行为 |
        | --- | --- | --- |
        | `/bootstrap`（15 秒轮询、首屏） | `False` | **立刻**返回本地快照；该刷时丢一条守护线程去刷（单飞），下一轮就拿到新进度 |
        | `/tasks`、提交下载/磁力下载/检查之后 | `True` | **同步**问一次下载器：用户正盯着看，宁可等这 0.6 秒 |

        "该刷"分两档年龄（见 `QUEUE_REFRESH_ACTIVE` / `QUEUE_REFRESH_DONE`）：
        未完成的条目 12 秒一轮，已完成的 5 分钟才核对一次 —— 已完成的进度不会再变，
        按秒去问只是白等（本机队列里 17 条全是 done，改前每次请求都为此付 0.6 秒）。

        落库一律走 `Store.kv_update` 的就地合并：取快照之后还要等下载器回包（可能几秒），
        期间「提交下载」插入的新条目不能因为整份覆盖而丢（实测丢过一条已下载完成的记录）。

        返回前会把已完成的条目登记进台账并从队列里摘掉（见 `_flush_done`，设计文档 §3）：
        历史归台账、队列只留下载中，下载页不再为完成项画进度条，也免得每轮都拿一堆
        已完成的 hash 去问下载器。

        还有一类条目同样不该留在队列里：**下载器里已经没有它了**（用户手动取消了下载、
        或在下载器里删了任务）。合并只认「查到的 hash」，查不到就什么都不改，于是那条会
        永远停在最后一次读到的进度上，界面上挂着一条假的「下载中 0%」，刷新多少次都一样。
        `_merge_queue` 累计「连续查不到」的轮数，够 `QUEUE_MISS_LIMIT` 就交给 `_flush_gone`。
        """
        self._retry_entries()
        queue = self.store.kv_get(QUEUE_KEY, []) or []
        thumbs: Dict[str, str] = {}
        if self.plugin.fill_thumbs(queue):     # 旧队列项没封面：补到就落库，省得每次重算
            thumbs = {str(x.get("id")): str(x.get("thumb") or "") for x in queue if x.get("id")}

        # 分桶：冻结条目（`canceled`）两边都不进 —— 它们的种子已经被我们删掉了，再去问一次
        # 只会得到一个"查不到"，把 `missing` 撑大（虽然 `_flush_gone` 那边也拦了一道）。
        active = [str(q.get("hash")) for q in queue
                  if q.get("hash") and not _is_frozen(q)
                  and str(q.get("state") or "") != "done"]
        done = [str(q.get("hash")) for q in queue
                if q.get("hash") and not _is_frozen(q)
                and str(q.get("state") or "") == "done"]
        by_hash: Dict[str, Any] = {}
        missing: Optional[Set[str]] = None
        if fresh:
            by_hash, ok = self._query_torrents(active + done)
            if ok:
                # 问到的那些是「还在」，其余的才算「没了」——问失败时 `missing` 保持 None
                missing = {h.lower() for h in (active + done)} - set(by_hash)
            if active:
                self._queue_at["active"] = time.time()
            if done:
                self._queue_at["done"] = time.time()
        else:
            self._kick_refresh(active, done)

        if by_hash or thumbs or missing:
            queue = self.store.kv_update(
                QUEUE_KEY,
                lambda cur: self._merge_queue(cur or [], by_hash, thumbs, missing))
        # 收尾顺序：撤销误判 → 完成 → 失败 → 消失。撤销排最前，因为它处理的是「这一轮已经
        # 不算失败」的条目（翻回 down 或 done），后面三步都不该再看见它们。失败排在「消失」
        # 前面，是因为它的证据更硬（种子自己报的失败态），不能被「查不到它了 + Emby 库里恰好
        # 有这个番号」改写成已完成。
        return self._flush_gone(
            self._flush_failed(self._flush_done(self._flush_recovered(queue))))

    def _flush_recovered(self, queue: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """把「判过失败、这一轮又证明还活着」的条目从台账里撤掉，返回原队列（2026-11-26 加）。

        为什么需要这一步：判失败的第 2 条判据是「宿主报 completed 但进度没到 100」，而宿主
        把 qB 的**过渡态**也归一到 completed —— 刚加进下载器的种子有一小段 `checkingResumeData`
        之类，进度还是 0。这种误判现在会被后续轮次的「还在下」证据翻回来（见 `_merge_queue`），
        台账里那一笔 `failed` 必须跟着撤：否则历史页会永远挂着一条「下载失败」，而这部片子
        明明下完了（`_flush_done` 只改 state，`failed_reason` 按「非空不覆盖」永远留在那儿）。

        分工与 `_flush_failed` 完全对称：台账写在 `kv_update` 之外，「撤成功才清标记」，
        撤不掉就留着标记下轮重试。
        """
        rows = [e for e in (queue or []) if isinstance(e, dict) and e.get("recovered")]
        if not rows:
            return queue
        cleared = set()
        for entry in rows:
            number = str(entry.get("number") or "")
            if not number:
                continue
            try:
                reverted = self.store.download_clear_failure(number)
            except Exception as error:
                logger.error(f"AVHelper 撤销下载失败登记失败（{number}）：{error}")
                continue
            # 标记一律清掉：台账里没有那一行（比如已经被 `_flush_done` 改成 downloaded）
            # 也算处理完了，否则这个标记会跟着条目一直重试到它离开队列。
            cleared.add(_queue_fingerprint(entry))
            if not reverted:
                continue
            logger.info(f"AVHelper 撤销下载失败登记：{number}（下载器仍在下载，不是失败）")
            self.notifier.info(
                "下载恢复正常",
                f"{number} 其实还在下载（{int(entry.get('progress') or 0)}%），"
                "已撤销刚才那条失败记录")
        if not cleared:
            return queue

        def mark(cur: Any) -> List[Dict[str, Any]]:
            """就地摘掉 `recovered` 标记；其余条目与顺序原样保留（期间新插入的不能丢）。"""
            out = []
            for item in (cur or []):
                if isinstance(item, dict) and _queue_fingerprint(item) in cleared:
                    item = {k: v for k, v in item.items() if k != "recovered"}
                out.append(item)
            return out

        try:
            return self.store.kv_update(QUEUE_KEY, mark)
        except Exception as error:
            logger.error(f"AVHelper 清除「失败已撤销」标记失败：{error}")
            return queue

    def _flush_failed(self, queue: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """把这一轮新判为失败的条目登记进台账（`state='failed'` + `failed_reason`），返回原队列。

        **不摘队列**（与 `_flush_done` 的差别）：失败要留在「下载中」列表里让用户看见 ——
        一条挂着假进度的记录比一条写着"失败：种子状态 error"的记录糟得多。它也不会卡死：
        ① 下载器里真做完（进度到 100）时 `_merge_queue` 把它翻回 `done`，交给 `_flush_done`；
        ② 用户在下载器里把种子删了 → 连续 `QUEUE_MISS_LIMIT` 轮查不到 → `_flush_gone` 摘掉；
        ③ 用户点「不要了」→ `cancel_all()` 直接清三处。

        台账只在**首次判失败**那一轮写一次（标记 `failed_ledger`），不是每 12 秒重写一遍。
        写台账放在这里、不写在 `_merge_queue` 里：那个函数跑在 `Store.kv_update` 的锁与事务里
        （v4 的 `Store._lock` 是 `RLock`，嵌套写不会锁死 —— 这一点 2026-10-14 用探针实测过；
        但那样会把第二个事务塞进同一把锁、同一个线程连接里），而且「这一笔登记成功了没有」
        要写回队列快照才能只登记一次，那条写只能等 `kv_update` 放掉锁再做。
        """
        rows = [e for e in (queue or [])
                if isinstance(e, dict) and str(e.get("state") or "") == "failed"
                and not e.get("failed_ledger")]
        if not rows:
            return queue
        stamped = set()
        for entry in rows:
            number = str(entry.get("number") or "")
            if not number:              # 没番号归一不出 key：留队列里下轮重试，别悄悄丢掉
                continue
            reason = str(entry.get("failed_reason") or "下载器报种子失败")
            if self._ledger_upsert(
                number,
                title=str(entry.get("title") or ""),
                thumb=self._ledger_thumb(entry.get("thumb")),
                size=_size_bytes(entry.get("size")),
                hash=str(entry.get("hash") or ""),
                path=str(entry.get("savePath") or ""),
                downloader=str(entry.get("downloader") or ""),
                state="failed",
                failed_reason=reason,
            ):
                stamped.add(_queue_fingerprint(entry))
                logger.info(f"AVHelper 下载失败登记：{number} —— {reason}")
                self.notifier.info("下载失败", f"{number}：{reason}")
        if not stamped:
            return queue

        def mark(cur: Any) -> List[Dict[str, Any]]:
            """就地打上「已登记」标记；其余条目与顺序原样保留（期间新插入的不能丢）。"""
            return [dict(item, failed_ledger=True)
                    if isinstance(item, dict) and _queue_fingerprint(item) in stamped
                    else item
                    for item in (cur or [])]

        try:
            return self.store.kv_update(QUEUE_KEY, mark)
        except Exception as error:
            logger.error(f"AVHelper 标记失败条目已登记失败：{error}")
            return queue

    def _flush_done(self, queue: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """把已完成的条目登记进台账并从队列摘掉，返回摘完的队列（设计文档 §3）。

        `queue` 传进来的是刚合并完的快照，**摘除要在 `kv_update` 里按指纹就地做**：
        快照与摘除之间「提交下载」还会插入新条目，整份写回会把那条冲掉（老毛病）。
        只摘「登记成功」的那几条——台账写失败就留在队列里下轮重试，宁可在下载页多显示
        一行「已完成」，也不能让这条下载从两处记录里同时消失。
        """
        done = [e for e in (queue or [])
                if isinstance(e, dict) and str(e.get("state") or "") == "done"]
        if not done:
            return queue
        # 完成时刻**必须是「这一轮第一次读到它 done」的那一刻**，不能拿 `added`（提交下载的时间）。
        # 2026-11-03 实测：队列在 `/tasks` 没被打开时根本不被刷新，条目会一直停在 `down`；
        # 于是「提交 11-01 19:36、真下完 11-03 03:02」的片，入账时被写成 11-01 19:36 —— 下载
        # 历史的时间轴整片失真，而「下载完成即刮」也是照这个时刻排的。
        # 先持久化首次完成时间，入账失败时下轮仍用这个时间。
        stamp = time.strftime("%Y-%m-%d %H:%M:%S")
        fresh = {_queue_fingerprint(e) for e in done}

        def stamp_done(cur: Any) -> List[Dict[str, Any]]:
            """给本轮新判完成的条目补上 `finished_at`（已有则不动），其余条目原样保留。"""
            out = []
            for item in (cur or []):
                if not isinstance(item, dict):
                    out.append(item)
                    continue
                if (_queue_state(item) == "done" and _queue_fingerprint(item) in fresh
                        and not str(item.get("finished_at") or "").strip()):
                    item = dict(item, finished_at=stamp)
                out.append(item)
            return out

        try:
            stamped = self.store.kv_update(QUEUE_KEY, stamp_done) or []
        except Exception as error:
            logger.warning(f"AVHelper 标记完成时刻失败，等待下轮重试：{error}")
            return queue
        moved = set()
        for entry in stamped:
            if _queue_state(entry) != "done" or _queue_fingerprint(entry) not in fresh:
                continue
            number = str(entry.get("number") or "")
            if not number:
                continue            # 没番号归一不出 key：留在队列里当「已完成」显示，别悄悄丢掉
            finished = entry["finished_at"]
            # 版本画像（影片记忆 §3.2）：从种名解析 `4K / 1080P / AI破解 / 中字`，台账与记忆各记一份
            tags = completed_version_tags(entry)
            if self._ledger_upsert(
                number,
                title=str(entry.get("title") or ""),
                thumb=self._ledger_thumb(entry.get("thumb")),
                size=_size_bytes(entry.get("size")),
                hash=str(entry.get("hash") or ""),
                path=str(entry.get("savePath") or ""),
                downloader=str(entry.get("downloader") or ""),
                state="downloaded",
                created_at=str(entry.get("added") or ""),   # 只在首次写入时生效
                completed_at=finished,
                version_tags=tags,
            ):
                moved.add(_queue_fingerprint(entry))
                self._memory_mark(entry, number, seen_at=finished, tags=tags)
        if not moved:
            return stamped

        removed = {}

        def keep(cur: Any) -> List[Dict[str, Any]]:
            """就地摘掉已登记的条目；其余条目与顺序原样保留（期间新插入的不能丢）。"""
            remaining = []
            for item in cur or []:
                if _queue_state(item) == "done" and _queue_fingerprint(item) in moved:
                    removed[_queue_fingerprint(item)] = item
                else:
                    remaining.append(item)
            return remaining

        try:
            remaining = self.store.kv_update(QUEUE_KEY, keep)
        except Exception as error:
            logger.error(f"AVHelper 从队列移除已完成条目失败：{error}")
            return stamped
        # 只有实际摘除条目的线程执行合并。入账重试和并发刷新都不会重复执行。
        for entry in removed.values():
            try:
                self._wash_after_done(entry)
            except Exception as error:
                logger.error(f"AVHelper 洗版收尾失败（{entry.get('number')}）：{error}")
            self._schedule_subtitles(entry)
        return remaining

    def _schedule_subtitles(self, entry: Dict[str, Any]) -> None:
        try:
            schedule = getattr(self.plugin, "schedule_subtitles", None)
            if callable(schedule) and not completed_version_tags(entry).get("is_zh_sub"):
                schedule(entry)
        except Exception as error:
            logger.warning(f"AVHelper 自动补字幕排期失败（{entry.get('number')}）：{error}")

    def _flush_gone(self, queue: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """把「下载器里已经没有」的条目从队列摘掉，返回摘完的队列。

        谁会走到这里见 `_merge_queue`：连续 `QUEUE_MISS_LIMIT` 轮问下载器都查不到这个 hash
        （用户手动在下载器里取消下载、或在下载器里删了任务）。摘除沿用 `_flush_done` 那套
        指纹口径，期间新插入的条目不受影响。

        台账那一侧**只做加法，绝不抹记录**：

        - Emby 库里已经有这个番号 → 那是「下完了才把种子清理掉」，按已完成补记
          （`_flush_done` 的口径），「已下载」徽标与该有的提示照旧；
        - 不在库里，但消失前最后一次读到的进度 ≥ `GONE_DONE_PROGRESS` → 同样按已完成补记
          （影片记忆 §3.2：下完立刻删种删文件赶不上十分钟一轮的轮询，没有这条就漏记）；
        - 不在库里 → 这次没下成，台账里那条（提交下载时写的 `state='downloading'`）
          **原样留着**：它不算「已下载」、也不触发重复下载提示，只是历史页里多一行
          「不在库（可能已删除）」的记录。反过来把记录撤掉（墓碑）看着更干净，但 Emby
          索引在媒体库不通时只会回空字典 —— 那时「不在库」并不等于「没下成」，撤掉一条
          真下好的记录比留一行噪音糟得多。

        一句话：**队列按事实说话（没了就摘），台账只往上补、不往下删。**

        **冻结条目（`canceled`）不在此列**（2026-10-15）：它们是我们自己删掉种子的，当然查不到，
        但既不该被摘行（用户还要在原位点「换资源 / 不要了」），更不该走下面那条
        「Emby 库里已有 → 按已完成补记」——那会把一条刚被取消的记录改写成「已下载」。
        """
        gone = [e for e in (queue or []) if isinstance(e, dict)
                and not _is_frozen(e)
                and str(e.get("state") or "") != "done"
                and int(e.get("miss") or 0) >= QUEUE_MISS_LIMIT]
        if not gone:
            return queue

        try:
            library = self.plugin.emby().index() or {}
        except Exception as error:      # `index()` 自己不会抛，这里兜住配置异常之类
            logger.error(f"AVHelper 核对 Emby 索引失败（这次只摘队列）：{error}")
            library = {}

        completed = set()
        for entry in gone:
            number = str(entry.get("number") or "")
            digest = str(entry.get("hash") or "")
            key = emby.norm_key(number) if number else ""
            failed = str(entry.get("state") or "") == "failed"
            # 判过失败的条目**不许**走「Emby 库里已经有这个番号 → 按已完成补记」那条路：
            # 库里那个番号可能是上一次下的另一份，而失败是这一颗种子自己报出来的硬证据。
            # 证据强弱：种子状态 > 「下载器里查不到它了」+「库里有同号」。
            in_library = bool(key) and key in library and not failed
            # 影片记忆 §3.2 兜底：最后一次读到的进度已到 95% 以上（同样排除判过失败的）。
            try:
                nearly_done = (not failed) and float(entry.get("progress") or 0) >= GONE_DONE_PROGRESS
            except (TypeError, ValueError):
                nearly_done = False
            if not in_library and not nearly_done:
                logger.info(f"AVHelper 下载已不在下载器，从队列摘掉：{number or digest}"
                            f"{'（该条目判过下载失败）' if failed else ''}")
                self.notifier.info(
                    "下载已从下载器移除",
                    f"{number or digest} 在下载器里已经找不到了，已从「下载中」移除"
                    + ("（这一条判过下载失败，台账里那条保持失败，不会被记成已下载）" if failed else ""),
                )
                continue
            finished = time.strftime("%Y-%m-%d %H:%M:%S")
            tags = completed_version_tags(entry)
            if self._ledger_upsert(
                number,
                title=str(entry.get("title") or ""),
                thumb=self._ledger_thumb(entry.get("thumb")),
                size=_size_bytes(entry.get("size")),
                hash=digest,
                path=str(entry.get("savePath") or ""),
                downloader=str(entry.get("downloader") or ""),
                state="downloaded",
                created_at=str(entry.get("added") or ""),   # 只在首次写入时生效
                # 这条路径是「种子没了但库里已经有」：**入账的这一刻才是它的完成时刻**。
                # 拿 `added`（提交下载的时间）会让一部昨天提交、今天才下完的片，在下载历史里
                # 被记成昨天 —— 与 `_flush_done` 同一个口径（见那里的注释）。
                completed_at=finished,
                version_tags=tags,
            ):
                self._memory_mark(entry, number, seen_at=finished, tags=tags)
                if in_library:
                    completed.add(_queue_fingerprint(entry))
                    logger.info(f"AVHelper 种子已不在下载器但 Emby 已有：{number} 按已完成登记")
                    self.notifier.info("下载已完成",
                                       f"{number} 的种子已不在下载器里，Emby 库里已有，"
                                       "按已完成记入「下载历史」")
                else:
                    logger.info(f"AVHelper 种子已不在下载器但消失前进度已到 "
                                f"{float(entry.get('progress') or 0):.0f}%：{number} 按已完成登记")
                    self.notifier.info("下载已完成",
                                       f"{number} 的种子已不在下载器里，消失前进度已超过 "
                                       f"{GONE_DONE_PROGRESS:.0f}%，按已完成记入「下载历史」")

        removed = {_queue_fingerprint(entry) for entry in gone}
        confirmed = []

        def keep(cur: Any) -> List[Dict[str, Any]]:
            """就地摘掉这些条目；其余条目与顺序原样保留（期间新插入的不能丢）。"""
            confirmed.extend(item for item in (cur or []) if isinstance(item, dict)
                             and _queue_fingerprint(item) in completed and not _is_frozen(item))
            return [item for item in (cur or [])
                    if not (isinstance(item, dict) and _queue_fingerprint(item) in removed)]

        try:
            remaining = self.store.kv_update(QUEUE_KEY, keep)
        except Exception as error:
            logger.error(f"AVHelper 从队列移除已在下载器消失的条目失败：{error}")
            return queue
        for entry in confirmed:
            self._schedule_subtitles(entry)
        return remaining

    # ---------- 下载台账 ----------

    def migrate_queue_to_ledger(self) -> int:
        """把队列里还留着的、已完成的老条目补登记进台账（`source='queue'`），返回登记条数。

        给启动预热与打开历史页用：只登记、**不删队列条目**（摘除由 `queue()` 的常规路径做），
        所以反复调用是安全的——台账按归一化番号合并，重复登记只是刷新 `updated_at`。
        返回的是「这次交去登记的条数」（不是新增行数，新增多少看 `Store.download_seed`）；
        写库失败返回 0，调用方据此知道这一轮没补上。
        """
        rows: List[Dict[str, Any]] = []
        for entry in (self.store.kv_get(QUEUE_KEY, []) or []):
            if not isinstance(entry, dict) or str(entry.get("state") or "") != "done":
                continue
            number = str(entry.get("number") or "")
            if not number:          # 归一不出 key 的登记不了，跳过
                continue
            stamp = str(entry.get("added") or "")
            rows.append({
                "number": number,
                "title": str(entry.get("title") or ""),
                "thumb": self._ledger_thumb(entry.get("thumb")),
                "size": _size_bytes(entry.get("size")),
                "hash": str(entry.get("hash") or ""),
                "path": str(entry.get("savePath") or ""),
                "downloader": str(entry.get("downloader") or ""),
                "state": "downloaded",
                "source": "queue",
                # 首次入账失败时保留确认完成的时间，老条目才回退到提交时间。
                "created_at": stamp,
                "completed_at": str(entry.get("finished_at") or stamp),
            })
        if not rows:
            return 0
        try:
            self.store.download_seed(rows)
        except Exception as error:
            logger.error(f"AVHelper 迁移老队列到下载台账失败：{error}")
            return 0
        logger.info(f"AVHelper 老队列迁移：登记 {len(rows)} 条已完成下载")
        return len(rows)

    def _ledger_thumb(self, thumb: Any) -> str:
        """封面转台账口径：台账存图床**原地址**，读的时候才转 /img 代理。

        队列与任务里的 thumb 已经是插件代理地址（`thumbs_of`/`fill_thumbs` 的产物），
        原样写进台账会被读的那一侧再包一层代理——`__init__._raw_image()` 的注释里
        把「代理套代理」单独标出来过，所以这里先还原成原地址。
        """
        raw = str(thumb or "")
        unwrap = getattr(self.plugin, "_raw_image", None)
        if not raw or not callable(unwrap):
            return raw
        try:
            return str(unwrap(raw) or raw)
        except Exception:
            return raw

    def _ledger_upsert(self, number: str, **fields: Any) -> bool:
        """写一条台账，返回是否写入成功；失败只记日志。

        台账是「下载过什么」的旁路记录：写失败绝不能让提交下载或队列渲染跟着失败，
        但调用方要据此决定队列条目摘不摘——没登记成功的留在队列里下轮重试。
        番号为空同样返回 False（归一不出 key，登记不了），别让调用方以为记上了。
        """
        if not str(number or "").strip():
            return False
        try:
            self.store.download_upsert(number, **fields)
            return True
        except Exception as error:
            logger.error(f"AVHelper 写下载台账失败（{number}）：{error}")
            return False

    def _memory_mark(self, entry: Dict[str, Any], number: str, *, seen_at: str = "",
                     tags: Optional[Dict[str, Any]] = None) -> bool:
        """把一条队列条目标进影片记忆（`source='plugin'`，`status='seen'`，`unhide=True`）。

        影片记忆 §3.2：下载完成 = 「这部片我下过了」这件事的唯一写入点，与台账同一条路径、
        同一时刻；重新下载要能解除用户之前「忘掉记录」的墓碑，所以 `unhide=True`。
        与 `_ledger_upsert` 同一纪律：旁路记录，写失败只记日志，绝不影响入账与摘行。
        """
        if not str(number or "").strip():
            return False
        try:
            return bool(self.store.memory_upsert(
                number, source="plugin", status="seen",
                title=str(entry.get("title") or entry.get("spec") or ""),
                actor=str(entry.get("actor") or ""),
                thumb=self._ledger_thumb(entry.get("thumb")),
                last_version=version_text(tags or {}),
                seen_at=str(seen_at or ""), unhide=True,
            ))
        except Exception as error:
            logger.error(f"AVHelper 写影片记忆失败（{number}）：{error}")
            return False

    def sync_queue(self) -> bool:
        """`queue_sync` 定时服务的入口：**有活动条目才**去问下载器，返回是否刷新了。

        影片记忆 §3.2 的根因：`queue()` 以前只由界面触发，用户没开下载页时队列永不刷新，
        下完看完就删种删文件的条目会永远停在 `down`。空队列直接返回（零下载器开销），
        没有活动项时只补记已完成的条目，不再访问下载器。
        """
        try:
            self._retry_entries()
            rows = self.store.kv_get(QUEUE_KEY, []) or []
        except Exception as error:
            logger.error(f"AVHelper 读下载队列失败（queue_sync 跳过）：{error}")
            return False
        active = [row for row in rows if isinstance(row, dict)
                  and not _is_frozen(row)
                  and str(row.get("state") or "") not in ("done", "failed", "canceled")]
        if not active:
            if any(_queue_state(row) == "done" and row.get("number") for row in rows):
                self._flush_done(rows)
            return False
        self.queue(fresh=True)
        return True

    def _list_torrents(self, hashes: List[str]) -> List[Any]:
        """按 hash 点名问宿主下载器（`include_all_tags=True`，老宿主不认这个参数就退回）。

        为什么要那个参数：默认只查带宿主内置标签（`TORRENT_TAG`，默认 `MoviePilot`）的任务，
        种子一旦被别的工具摘掉标签，这里就「查不到」—— 而查不到会被当成「已从下载器移除」
        （见 `_merge_queue` / `_flush_gone`）。按 hash 点名本来就不需要标签过滤。
        """
        chain = self.plugin.chain
        try:
            return chain.list_torrents(hashs=hashes, include_all_tags=True)
        except TypeError:                   # 宿主版本没有这个形参
            return chain.list_torrents(hashs=hashes)

    def _query_torrents(self, hashes: List[str]) -> Tuple[Dict[str, Any], bool]:
        """问一次下载器，返回 `(hash → 种子对象, 这一轮问成了没有)`。

        第二个返回值就是「本轮结果可不可信」：只有可信时，调用方才会把「查不到的 hash」
        当成「下载器里真的没有」（`missing`）。异常、没有下载器可问、宿主不认参数等等一律
        按不可信处理 —— 宁可这一轮什么都不判，也不能凭一次失败把下载中的记录全摘掉。
        失败只记日志（不抛、不影响队列渲染）。
        """
        if not hashes:
            return {}, False
        torrents = self._list_torrents_bounded(list(hashes))
        if torrents is None:
            return {}, False
        by_hash: Dict[str, Any] = {}
        for item in torrents:
            h = str(getattr(item, "hash", "") or getattr(item, "hashString", "") or "").lower()
            if h:
                by_hash[h] = item
        return by_hash, True

    def _list_torrents_bounded(self, hashes: List[str]) -> Optional[List[Any]]:
        """在**独立线程**里问下载器，最多等 `QUEUE_QUERY_TIMEOUT` 秒（A3 的明确超时）。

        宿主的 `chain.list_torrents()` 没有超时参数，下载器一卡（qB 半死、主机网络打嗝）这个
        调用就会一直挂着；而它跑在 `/tasks` 的请求线程里，挂住就是用户整页转圈。
        超时按「这一轮没问成」返回 `None` —— 调用方据此保持 `missing` 不可信，一条记录都不会
        被误删（宁可这轮不判，也不能凭一次失败把下载中的记录全摘掉）。

        代价：真卡死的调用会留在守护线程里自己老死（宿主的 HTTP 客户端有自己的超时）。
        每轮最多漏一个这样的线程，而下载器卡死本来就是异常态，值得。
        """
        box: Dict[str, Any] = {}

        def work() -> None:
            try:
                box["rows"] = list(self._list_torrents(list(hashes)) or [])
            except Exception as error:      # noqa: BLE001 - 线程里的异常只能自己记下来
                box["error"] = error

        worker = threading.Thread(target=work, name="avhelper-queue-query", daemon=True)
        worker.start()
        worker.join(QUEUE_QUERY_TIMEOUT)
        if worker.is_alive():
            logger.error(f"AVHelper 刷新下载进度超时（>{QUEUE_QUERY_TIMEOUT:.0f}s，"
                         f"{len(hashes)} 个 hash）：本轮按「没问成」处理")
            return None
        if "error" in box:
            logger.error(f"AVHelper 刷新下载进度失败：{box['error']}")
            return None
        return box.get("rows") or []

    def downloader_state(self) -> Dict[str, Any]:
        """下载器是不是在线（给 `/downloads` 顶层的 `downloader_offline` 用）。

        **返回形状定死了，S8 按这个接**（v4.1 §9.2 第 3 条）::

            {'online': bool, 'error': str, 'checked_at': str}
            # online=True  → error 是空串
            # online=False → error 是给人看的一句原因（界面顶部告警条直接用）
            # checked_at   → 'YYYY-MM-DD HH:MM:SS'（本地时间，与库里其它时间戳同格式）
            #                = **这一次真的去问下载器**的时刻；不是快照时间

        每次调用都真问一次下载器（代价同 `queue(fresh=True)`），所以别挂到 `/bootstrap`
        那条 15 秒轮询上；`/downloads` 这种用户主动打开的读接口正合适。

        失联时把进度快照的两个时间戳清零（= **上一轮快照作废**）：下一轮 `queue()` 会重新问
        下载器，绝不沿用上一轮读到的进度 —— 下载器都连不上了，页面上还挂着「下载中 42%」
        是假话，而且真把种子删了也看不出来。
        """
        checked_at = time.strftime("%Y-%m-%d %H:%M:%S")
        online, why = self._probe_downloader()
        if online:
            self._downloader_error = ""
            return {"online": True, "error": "", "checked_at": checked_at}
        self._queue_at["active"] = 0.0
        self._queue_at["done"] = 0.0
        self._downloader_error = why or "下载器连接失败"
        logger.error(f"AVHelper 下载器失联：{self._downloader_error}")
        return {"online": False, "error": self._downloader_error, "checked_at": checked_at}

    def downloader_options(self) -> List[Dict[str, Any]]:
        """宿主「设置 → 下载器」里已配置的下载器清单（给 `/bootstrap.downloaders`）。

        返回形状固定（前端 `DownloaderOption` 同一套写）::

            [{'name': str, 'type': str, 'default': bool}, ...]

        三条口径：

        * **只收已启用的**：`enabled` 显式假值（`False` / `'false'` / `0`）一律跳过；
          字段缺失当启用（老宿主没有这个字段时不能把清单清空）。
        * **`default` 置顶**：`default=True` 的那台排最前，其余按名称稳定排序
          —— 设置台的下拉框第一项永远是「正真在用的那台」。
        * **一切异常降级成 `[]`**：无宿主单测环境里 `app.sdk.services` 可能导不进来，
          用户一台下载器都没配时 `get_configs()` 也会回空 —— 这两种情况都不该让
          `/bootstrap` 报错，下拉框只是少几项，跟随默认值那条照样能用。
        """
        try:
            from app.sdk.services import DownloaderHelper  # 延迟导入：单测环境没有宿主
            configs = DownloaderHelper().get_configs() or {}
        except Exception as error:
            logger.info(f"AVHelper 读取宿主下载器清单失败（按空清单处理）：{error}")
            return []

        if isinstance(configs, dict):
            rows = list(configs.items())
        elif isinstance(configs, (list, tuple)):
            rows = [(None, item) for item in configs]
        else:
            return []

        options: List[Dict[str, Any]] = []
        seen: Set[str] = set()
        for key, conf in rows:
            enabled = _conf_field(conf, "enabled")
            if not pick_bool(enabled, True):
                continue          # 未启用（或显式关闭）的不进下拉框
            name = str(_conf_field(conf, "name") or key or "").strip()
            if not name or name in seen:
                continue
            seen.add(name)
            options.append({
                "name": name,
                "type": str(_conf_field(conf, "type") or "").strip(),
                "default": pick_bool(_conf_field(conf, "default"), False),
            })
        # `default=True` 最前；其余按名称稳定排序（同一份配置每次排序结果一致）
        return sorted(options, key=lambda row: (0 if row.get("default") else 1, row.get("name") or ""))

    def _probe_downloader(self) -> Tuple[bool, str]:
        """真问一次下载器（空 hash 列表 = 「把种子列表给我看看」），返回 `(在线?, 原因)`。

        判据只看「宿主回没回一个列表」：

        - **抛异常**（超时、认证失败、下载器没起来）→ 离线；
        - **回 `None`** → 宿主没找到可用的下载器模块（或模块没处理这次调用）→ 同样算离线；
        - **回空列表** → 在线。「下载器活着但一个种子都没有」是正常状态，不能当离线。

        ⚠️ 这是**问全部下载器**：装了第二台但没配好时，它也会把整体判成离线。本机只有
        qBittorrent（`AGENTS.md` §3），暂不为此加按下载器探测的分支。
        """
        chain = getattr(self.plugin, "chain", None)
        if chain is None:
            return False, "宿主没有可用的下载链（下载器未配置）"
        try:
            torrents = self._list_torrents([])
        except Exception as error:
            return False, f"下载器连接失败：{str(error)[:160]}"
        if torrents is None:
            return False, "下载器没有返回种子列表（未配置下载器或下载器模块不可用）"
        return True, ""

    def _kick_refresh(self, active: List[str], done: List[str]) -> None:
        """到点了就在后台补一次进度（守护线程 + 单飞），请求本身不等它。"""
        now = time.time()
        need_active = bool(active) and now - self._queue_at["active"] >= QUEUE_REFRESH_ACTIVE
        need_done = bool(done) and now - self._queue_at["done"] >= QUEUE_REFRESH_DONE
        if not need_active and not need_done:
            return
        hashes = (active if need_active else []) + (done if need_done else [])
        with self._queue_lock:
            if self._queue_busy:
                return
            self._queue_busy = True

        def worker() -> None:
            try:
                by_hash, ok = self._query_torrents(hashes)
                if need_active:
                    self._queue_at["active"] = time.time()
                if need_done:
                    self._queue_at["done"] = time.time()
                # 同步那条路（`queue(fresh=True)`）也是同样的算法，两边不能各算一套
                missing = ({h.lower() for h in hashes} - set(by_hash)) if ok else None
                merged = None
                if by_hash or missing:
                    # 只并进度，不动封面：封面那条线上一次请求已经写过了
                    merged = self.store.kv_update(
                        QUEUE_KEY,
                        lambda cur: self._merge_queue(cur or [], by_hash, {}, missing))
                if merged:
                    # 失败态的台账登记这一路也要做（上面那次 kv_update 已经返回、锁已放掉）
                    self._flush_failed(merged)
            except Exception as error:         # 后台线程里的异常绝不能漏出去
                logger.error(f"AVHelper 后台刷新下载进度失败：{error}")
            finally:
                with self._queue_lock:
                    self._queue_busy = False

        threading.Thread(target=worker, name="avhelper-queue", daemon=True).start()

    # ---------- 订阅检查 ----------

    def _match_keys(self, number: Any) -> List[str]:
        """一个番号在「归一化键」上的**全部**写法（规范号在前，旧口径在后）。

        为什么要两种：Emby 索引与 `downloads` / `known` 的主键都是**旧口径**
        `emby.norm_key()`（保留后缀：`IPZZ-912-UC` → `IPZZ912UC`），而 v4.1 §9.2 要求用
        规范号（`IPZZ912`）去查三处。只查规范号会漏掉「库里存的是带后缀那条键」的情况
        （线上库快照里就有 `IPZZ58624K` / `MIRD277C` 这种残留，见契约 §0.2）。
        """
        keys: List[str] = []
        for key in (_canon(number), emby.norm_key(number)):
            if key and key not in keys:
                keys.append(key)
        return keys

    def duplicate_reason(self, number: str, source: str = "sub", *, retry=None, rule=None, actor="") -> str:
        """下单前查重：`''` = 放行；非空 = 拦下来的原因（中文，直接进日志/通知）。

        三处任一命中就不再下单（v4.1 §9.2 第 2 条），并把命中原因定位到具体那一处：

        1. **Emby 库**：已经入库的片子不必再下（`EmbyLibrary.index()`，内存索引，不发请求）；
        2. **下载台账**：`downloading`（正在下）或 `downloaded`（下过）都算占住 ——
           后者正是用户报的「订阅重复下单」；`failed` **不算**（失败了本来就该允许重下）；
        3. **待确认任务**：任务页还挂着 `state='await'` 的同号任务，再下一单就是两条一样的卡；
        4. **影片记忆**（影片记忆 §3.3）：`film_memory` 里有这个番号 —— 曾入库已删 / 曾下载 / 用户标了
           「不收藏」，都说明用户已经历过它（删掉多半是不想再看），订阅自动下单不再自作主张。

        `source` 是这台机器上**「用户手动洗版」的唯一标识**：任务的 `source` 列由调用方传入
        （`__init__.py` 的两条手动入口 —— `api_task_search` 与 `api_task_acquire`/`acquire()` ——
        落的都是 `'manual'`，订阅那条路落的都是 `'sub'`，见 `build_task()` 的 `:param source:`）。
        **非 `'sub'` 的来源一律放行**：手动点「下载该影片」洗版是用户的明确意图，不许拦。
        判据只认这一个字段，没有另外发明参数。
        """
        if str(source or "") != "sub":
            return ""
        keys = self._match_keys(number)
        canon = _canon(number)
        if not keys:
            return ""
        try:
            library = self.plugin.emby().index() or {}
        except Exception as error:      # 索引不通不能把下单也带崩，宁可漏判这一处
            logger.error(f"AVHelper 查重读 Emby 索引失败：{error}")
            library = {}
        for key in (library or {}):
            if _same_number(key, keys, canon):
                return f"番号已在 Emby 库中（{key}）"
        try:
            ledger = self.store.download_map() or {}
        except Exception as error:
            logger.error(f"AVHelper 查重读下载台账失败：{error}")
            ledger = {}
        for key, row in (ledger or {}).items():
            if not _same_number(key, keys, canon):
                continue
            if isinstance(row, dict) and str(row.get("state") or "") in DOWNLOAD_TAKEN_STATES:
                return f"下载台账里已有这个番号（{row.get('state')}）"
        try:
            tasks = self.store.open_tasks()
        except Exception as error:
            logger.error(f"AVHelper 查重读任务列表失败：{error}")
            tasks = []
        for task in tasks:
            if not isinstance(task, dict) or task.get("state") not in ("await", "submitting"):
                continue
            if _same_number(task.get("number"), keys, canon):
                if retry is not None and task["state"] == "await" and task.get("source") == "sub":
                    existing = self.store.task_get(task["id"])
                    # 收紧单条订阅后，已有普通版不能阻止同一订阅继续寻找指定版本。
                    if (existing and existing["state"] == "await"
                            and not any(c.get("pass") and (
                                (existing.get("actor") or "") != (actor or "")
                                or scoring.matches_version(c, rule or {}))
                                for c in existing.get("cands") or [])
                            and task["id"] not in (self.store.kv_get("unverified_tasks", {}) or {})):
                        retry.append(task["id"])
                        continue
                return "任务页已有这个番号的待确认任务"
        reason = self._memory_reason(keys, canon)
        if reason:
            return reason
        return ""

    def _memory_reason(self, keys: List[str], canon: str) -> str:
        """影片记忆查重：命中（`canon_key` 与 `norm_key` 双键）→ 中文原因；没有 / 读失败 → 空串放行。"""
        try:
            memory = self.store.memory_map() or {}
        except Exception as error:
            logger.error(f"AVHelper 查重读影片记忆失败：{error}")
            return ""
        for key, row in (memory or {}).items():
            if not isinstance(row, dict) or not _same_number(key, keys, canon):
                continue
            if str(row.get("status") or "") == "discarded":
                return "影片记忆中已有该番号（已标不收藏）"
            if str(row.get("deleted_at") or "").strip():
                return "影片记忆中已有该番号（曾入库已删）"
            return "影片记忆中已有该番号（曾下载）"

    def _cli_auth_expired(self, cli: Any, err_key: str = "") -> Tuple[bool, str]:
        """检查 javdb-cli 最近一次失败是否属于登录失效。"""
        expired_fn = getattr(cli, "auth_expired", None)
        last_fn = getattr(cli, "last_error", None)
        detail = str(last_fn(err_key) or "") if (err_key and callable(last_fn)) else ""
        if is_auth_error(detail):
            return True, detail
        if callable(expired_fn) and bool(expired_fn()):
            return True, detail
        return False, ""

    def _notify_auth_expired_once(self, detail: str = "") -> Optional[Dict[str, Any]]:
        """JavDB 登录失效时每天最多推一次通知。"""
        today = time.strftime("%Y-%m-%d")
        last_day = str(self.store.kv_get("javdb_auth_notified_day", "") or "").strip()
        if last_day == today:
            return None
        self.store.kv_set("javdb_auth_notified_day", today)
        fn = getattr(self.notifier, "auth_expired", None)
        if callable(fn):
            return fn(detail)
        return None

    def notify_auth_expired_once(self, detail: str = "") -> Optional[Dict[str, Any]]:
        """登录失效通知（每天最多一条）：无订阅时的定时探测也走这里。"""
        return self._notify_auth_expired_once(detail)

    def check(self, name: Optional[str] = None) -> Dict[str, Any]:
        """手动或有计划地检查订阅；受 §8.2 限流约束。"""
        subs = self.store.sub_list()
        if name:
            subs = [s for s in subs if s.get("name") == name]
        if not subs:
            return {"limited": False, "notices": [], "message": "没有可检查的订阅"}

        max_per_day = max(int(merge_rule(s.get("rule")).get("maxPerDay") or 6) for s in subs)
        min_interval = max(int(merge_rule(s.get("rule")).get("minIntervalMin") or 240) for s in subs)
        allowed, why = self.limiter.check_allowed(max_per_day, min_interval)
        if not allowed:
            notice = self.notifier.limited(why)
            return {"limited": True, "notices": [notice], "message": why}

        notices: List[Dict[str, Any]] = []
        auth_aborted = False
        counts = {"completed": 0, "failed": 0, "skipped": 0, "hits": 0, "total": len(subs)}
        outcomes = {}
        for sub in subs:
            rule = merge_rule(sub.get("rule"))
            sid = int(sub["id"])
            row = {"status": "completed", "detail": "没有新片", "hit": False}
            try:
                if sub.get("type") == "number":
                    task = self.build_task(sub["name"], "", rule, source="sub")
                    self._check_result(task, row)
                    notices.extend(self._after_task(task, sub, rule))
                elif auth_aborted:
                    row.update(status="skipped", detail="登录失效，已跳过")
                else:
                    notices.extend(self._check_actor(sub, rule, row))
                    auth_aborted = bool(row.pop("authExpired", False))
            except Exception:
                logger.exception(f"AVHelper 订阅检查异常（订阅 {sid}）")
                row.update(status="failed", detail="检查失败，请查看插件日志")
            counts[row["status"]] += 1
            counts["hits"] += int(row["hit"])
            if row["status"] != "skipped":
                self.store.sub_touch(sid, int(sub.get("hits") or 0) + int(row["hit"]))
            outcomes[str(sid)] = row
        self.limiter.note_check()
        message = (f"共 {len(subs)} 条 · 完成 {counts['completed']} · 失败 {counts['failed']} · "
                   f"跳过 {counts['skipped']} · 命中 {counts['hits']}")
        stamp = time.strftime("%Y-%m-%d %H:%M:%S")

        def record(previous):
            stats = dict(previous or {})
            for key, row in outcomes.items():
                before = stats.get(key, {})
                stats[key] = {**row, "at": stamp, "checks": before.get("checks", 0) + int(row["status"] != "skipped"),
                              "matches": before.get("matches", 0) + int(row["hit"])}
            stats["summary"] = {"at": stamp, "text": message, **counts}
            return stats

        self.store.kv_update("sub_results_v2", record)
        return {"limited": False, "notices": notices, "message": message, "summary": counts}

    @staticmethod
    def _check_result(task, row):
        if task.get("state") == "skipped":
            if not row["hit"]:
                row.update(status="skipped", detail=task.get("duplicate") or "重复资源，已跳过")
        elif any(c.get("pass") for c in task.get("cands") or []):
            row.update(status="completed", hit=True, detail="有符合规则的候选")
        elif not row["hit"]:
            row.update(status="completed", detail="没有合格候选")

    def _check_actor(self, sub: Dict[str, Any], rule: Dict[str, Any], row: Dict[str, Any]) -> List[Dict[str, Any]]:
        """演员订阅：作品史与 known 差集 → 新片搜种。

        作品史按发行时间倒序，新片一定在头部：只看最新的一页（50 部）就够，不再拉全量
        （`--all` 对上千部的演员要 35 秒）。整页都是已知的（久未检查）才往后多翻一页。
        """
        name = sub.get("name") or ""
        known = set(self.store.known_all())
        movies: List[Dict[str, Any]] = []
        cli = self.plugin.cli()
        for page in (1, 2):
            data = cli.actor(name, page=page, limit=50) or {}
            expired, detail = self._cli_auth_expired(cli, f"actor:{name}:p{page}:l50")
            if expired:
                row.update(status="failed", authExpired=True, detail="登录失效，请重新登录")
                notice = self._notify_auth_expired_once(detail)
                return [notice] if notice else []
            batch = [m for m in (data.get("movies") or []) if isinstance(m, dict)]
            movies.extend(batch)
            if any(m.get("number") and m.get("number") not in known for m in batch) or len(batch) < 50:
                break
        if not movies:
            row.update(status="failed", detail="未取得作品史")
            return [self.notifier.info("检查失败", f"{name}：没有取到作品史")]
        known = set(self.store.known_all())
        fresh = [m for m in movies if m.get("number") and m.get("number") not in known]
        # 每次最多搜索三部。为待匹配的作品保留一个名额，其他名额优先处理新片。
        waiting = []
        if rule.get("versionFilter") in scoring.VERSION_FILTERS:
            waiting = self.store.actor_waiting(sub, limit=max(1, 3 - len(fresh)))
        if not fresh and not waiting:
            return [self.notifier.info("检查完成", f"{name}：没有新片")]
        notices: List[Dict[str, Any]] = []
        for movie in fresh[:3 - len(waiting)] + waiting:
            number = str(movie.get("number"))
            thumb = self.plugin.image_url(movie.get("cover_url") or movie.get("thumb_url"))
            task = self.build_task(number, name, rule, thumb=thumb, source="sub")
            self.store.known_add(number, name)
            self._check_result(task, row)
            notices.extend(self._after_task(task, sub, rule))
        return notices

    def _after_task(self, task: Dict[str, Any], sub: Dict[str, Any],
                    rule: Dict[str, Any]) -> List[Dict[str, Any]]:
        """任务建好后：自动订阅命中即下载，否则发“等你确认”。

        「有没有得下」的判据是 **`download()` 真会用哪一条**（`picked` 优先、其次第一条
        `pass`），不是"有没有 `pass` 候选"（2026-10-27 修，见 `build_task()` 的 `:param auto:`）。
        旧写法 `best = 第一条 pass 的候选` 会把 BT 兜底行当成可下项，而 `download()` 不传站点时
        只挑 `picked` —— 两边判据不一致时自动下载落空：任务留在「待确认」，提示却是
        「自动下载失败 / 该任务没有可下载的候选」（用户报的就是这个）。
        """
        if str(task.get("state") or "") == "skipped":
            # 查重命中，这一单根本没建（见 `build_task()`）：说清为什么没下，别让用户以为
            # 订阅检查白跑了。`known` 已经补写，下一轮作品史差集不会再把它当新片。
            return [self.notifier.info(
                "订阅命中但已跳过",
                f"{task.get('number') or ''}：{task.get('duplicate') or '已存在'}，未重复下单")]
        cands = [c for c in (task.get("cands") or []) if isinstance(c, dict)]
        count = sum(bool(c.get("pass")) for c in cands)
        if not count or not task.get("id"):
            return []
        if str(rule.get("trigger") or "notify") == "auto":
            result = self.download(str(task["id"]))
            if result.get("ok"):
                return [result["notice"]] if result.get("notice") else []
            logger.warning(f"AVHelper 订阅自动下载失败：{task.get('number')} → "
                           f"{result.get('message') or '未知原因'}")
            return [self.notifier.info("自动下载失败", str(result.get("message") or ""))]
        return [self.notifier.candidate_ready(str(task.get("number") or ""),
                                              count, task_id=str(task["id"]))]
