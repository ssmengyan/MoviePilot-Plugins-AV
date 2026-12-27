"""图片代理：图床白名单直出（浏览器 `<img src="/img?url=…">`）+ Emby 原图直取。

**本模块的两条职责**

1. `fetch()` —— 浏览器直出的图床原图。带 host 白名单（防 SSRF）与按 host 的 Referer 策略。
   JavDB 图床 `tp.mllsh.com` / `tp.spfcas.com` 返回 `application/octet-stream` 且字节为 XOR 包装：
   首字节为 key，其余逐字节异或后才是 JPEG（`unwrap()` 解包，解包后校验魔数再缓存）。
2. `emby_image()` —— 局域网 Emby 原图直取（`?emby=<item_id>` / `?emby_person=<person_id>`）。
   封面写进 Emby 之后前端一律走这条，host/apikey 由调用方（`__init__.py`）传，本模块不读配置。
   这条分支的 URL 带短期签名（`imgsign.py`，M-4 方案 c），本模块只管拿字节。
3. `ImageGate` / `cache_write_ok()` —— 端点准入闸门（M-4 方案 c）：每 IP 令牌桶、全局回源
   并发上限与磁盘写入预算。注：`?url=` 仍是匿名的，闸门就是它的全部节流手段。

**白名单是按实测定的（2026-10-14，见 `_tmp/s5/REPORT-S5.md`）**，不是猜的：
精确域 8 个 + 后缀域 2 个；每个 host 的 Referer 取值也都有实测依据（见 `REFERERS` 注释）。
`is_allowed()` 的 SSRF 约束：只认 `https`、host 必须等于白名单域或以 `.`+后缀域结尾
（`evil-jdbstatic.com` 不通过）、`netloc` 不许带 userinfo（`@` 混淆）与端口、IP 字面量一律拒绝。

⚠️ 前端 `<img>` 直连图床时必须带 `referrerpolicy="no-referrer"`（AGENTS.md §5 的坑：
站点的 Referer 会被 projectjav 图床 403；直连失败才回落本模块的 `/img`）。
"""

import contextlib
import hashlib
import http.client
import os
import random
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable, Dict, Iterator, Optional, Tuple

from . import paths

# ---------------------------------------------------------------------------
# 白名单（2026-10-14 实测出现域；见 _tmp/s5/hosts.json 与 REPORT-S5.md；
# 2026-12-05 补 tp.mllsh.com —— JavDB 图床换域，见 ALLOWED_HOSTS 内注释）
# ---------------------------------------------------------------------------

#: 精确匹配的图床域。
ALLOWED_HOSTS = {
    # JavDB App API 图床（封面/小图/演员头像/剧照）——线上库实测出现 6866 次，绝对主力
    "tp.spfcas.com",
    # JavDB App API 图床的**现役域名**（2026-12-05 实测 javdb-cli 0.8.2~0.8.5 全部只给这个域）：
    # 与 tp.spfcas.com 是同一条 CDN（同一路径字节完全相同，sha1 一致），同样 octet-stream + XOR 包装。
    # 旧域仍留着 —— 7 天详情缓存与 kv:num2thumb 里的老地址还要取，别让它们一夜之间全 404。
    "tp.mllsh.com",
    # 长缩略图主源（projectjav 的剧照长图，WebP，校验 Referer）
    "images.projectjav.com",
    # 长缩略图备源（javfree 的剧照长图，WebP，不校验 Referer）
    "cf.javfree.me",
    # Javtxt 的演员头像（v4.1 §5.2 简介源；契约 §3.6.1 注明）。**严格校验 Referer**
    "img.j-cdn.com",
    # Gfriends 演员头像（raw.githubusercontent.com 直出）
    "raw.githubusercontent.com",
    # Gfriends 索引镜像（jsdelivr 代理 GitHub 仓库）
    "cdn.jsdelivr.net",
    # 馒头成人区种子封面（`imageList` 首图）。空 Referer 实测 403，
    # 带 `Referer: https://kp.m-team.cc/` 返回 200 image/jpeg（见 REFERERS）。
    "img.m-team.cc",
}

#: 后缀匹配的图床域（**必须以 `.` 开头**，只匹配子域，不匹配域本身）。
#: 用后缀是因为这些 CDN 会在 `c0/c1/c2`、`pics/awsimgsrc` 之间轮换子域，
#: 精确匹配正是这次要修的病（新增子域 → 全线 403）；带点的后缀挡住了 `evil-jdbstatic.com`。
ALLOWED_SUFFIXES = (
    # JavDB 网页版静态图床：实测 javdb.com 的影片页/演员页引用 c0.jdbstatic.com
    # 54/43 次（封面/头像/剧照），真实 JPEG、任意 Referer 放行；c1/c2 本机 TLS 不通（未启用）
    ".jdbstatic.com",
    # DMM 图片 CDN：MetaTube 的 JAV321 provider 实测直接返回
    # `http://pics.dmm.co.jp/digital/video/ssis00001/ssis00001ps.jpg`；javtxt 详情页也引用
    # `http://pics.dmm.co.jp/mono/actjpgs/…`。pics/awsimgsrc 均实测 200（见 _REFERER 说明）
    ".dmm.co.jp",
)

#: 各图床要带的 Referer（实测矩阵见 REPORT-S5.md「Referer 策略」）。
#: 空串 = 不带 Referer 头。
REFERERS: Dict[str, str] = {
    # 实测 4 种 Referer（空/自身/javdb/MP 页面）全 200；沿用 javdb 域名（保守、与 0.6.x 行为一致）
    "tp.spfcas.com": "https://javdb.com/",
    # 2026-12-05 实测空 / javdb / mllsh 三种 Referer 全 200（同一条 CDN，口径与旧域保持一致）
    "tp.mllsh.com": "https://javdb.com/",
    # 实测：空 Referer 200、`https://projectjav.com/` 200；`https://javdb.com/` 与 MP 页面一律 403。
    # 注意空 Referer 只是"这次放行"，站方随时可能收紧 → 固定发自己域名最稳。
    "images.projectjav.com": "https://projectjav.com/",
    # 实测 5 种 Referer 全 200（不校验），索性不发
    "cf.javfree.me": "",
    # **严格**：只有 `https://javtxt.net/` 放行（200 image/jpeg），空 Referer / javdb / MP 一律 403
    "img.j-cdn.com": "https://javtxt.net/",
    # 实测空 Referer 200（GitHub raw 是公共 CDN，不校验）
    "raw.githubusercontent.com": "",
    # **严格**：空 Referer 实测 403，带 `https://kp.m-team.cc/` 返回 200 image/jpeg
    "img.m-team.cc": "https://kp.m-team.cc/",
    "pics.dmm.co.jp": "",
    "awsimgsrc.dmm.co.jp": "",
}

#: 后缀域 → Referer（键同样以 `.` 开头）。
REFERER_SUFFIXES: Dict[str, str] = {
    ".jdbstatic.com": "",   # 实测 5 种 Referer 全 200
    ".dmm.co.jp": "",       # 实测 5 种 Referer 全 200
}

#: 白名单里没有的 host 的兜底 Referer（历史行为，保持向后兼容）。
DEFAULT_REFERER = "https://javdb.com/"

# 默认不内置代理：留空即直连（内地用户在插件设置里填自己的代理）
PROXY = ""
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")

#: 已经是完整图片的魔数：WebP(RIFF) / PNG / JPEG / GIF，命中就原样返回，不做 XOR。
#: **保持原值不动**（外部可能引用）；判定请用 `is_plain_image()`，它额外要求 RIFF 后面是 WEBP。
PLAIN_MAGIC = (b"\xff\xd8", b"RIFF", b"\x89PNG\r\n\x1a\n", b"GIF8")

#: Emby 原图直取的超时与文件名前缀（缓存键要能和 URL 图的 sha1 区分开）。
EMBY_TIMEOUT = 20
EMBY_CACHE_PREFIX = "emby-"

# ---------------------------------------------------------------------------
# 上游瞬断与错误分档（1.1.7）
#
# 实测（2026-12-10，SNOS-494 的 11 张预览图）：JavDB 图床 `tp.mllsh.com` 在 **TLS 握手阶段**
# 高比例瞬断 —— 走软路由代理 5 次里 4 次抛 `SSL: UNEXPECTED_EOF_WHILE_READING`，容器直连 5 次
# 里 3 次 `Connection reset by peer`，而**单次失败只耗 10~20ms**。老实现 0 重试且把所有异常一律
# 吞成 `None` → 端点回 `404` → 前端把「瞬断」当成「这张图不存在」永久锁死。
# 所以这一层分两件事：① 瞬断自己重试几次；② 耗尽后仍失败要能与「真没有」区分开。
# ---------------------------------------------------------------------------

#: 上游单次请求超时（秒）。长图 2~6MB 经软路由代理实测 2~6s，15s 富余；老值 45s 会让一条
#: 死连接把 `/img` 的并发槽钉死三刻钟。
UPSTREAM_TIMEOUT = 15

#: 内部重试次数（**不含**首次）：最多打 1 + 2 = 3 次上游。
UPSTREAM_RETRIES = 2

#: 每次重试前的基准等待（秒）；实际等待再叠 ±25% jitter，避免 11 张图同时回退成脉冲。
UPSTREAM_RETRY_DELAYS = (0.2, 0.5)

#: 上游这些状态码算「瞬态」（网关/限流），重试；404/410 才是真没有，4xx 其余不重试。
UPSTREAM_RETRY_STATUSES = frozenset({429, 500, 502, 503, 504})

#: `last_fetch_error()` 的三个取值：`""` 无错（含成功与缓存命中）、`"not_found"` 上游真没有、
#: `"upstream_error"` 重试耗尽仍失败（端点据此回 `502` 而不是 `404`）。
FETCH_OK = ""
FETCH_NOT_FOUND = "not_found"
FETCH_UPSTREAM_ERROR = "upstream_error"

#: 最近一次 `fetch()` 的结果（线程本地：`/img` 是同步端点，一个线程处理一个请求）。
#: `api_img()` 用它把 `None` 分成 `502` 与 `404` 两种响应。
_FETCH_STATE = threading.local()

#: host 允许的字符集（字母数字、点、连字符）——挡住 IPv6 字面量、空白、下划线等怪 host。
_HOSTNAME_RE = re.compile(r"^[a-z0-9]([a-z0-9.\-]*[a-z0-9])?$")
_IPV4_RE = re.compile(r"^\d{1,3}(\.\d{1,3}){3}$")

# ---------------------------------------------------------------------------
# `/img` 的入参边界（0.9.4 B1）
#
# 这条端点是**匿名**的（`<img>` 带不了 token），所以校验是唯一防线：
#   - `?emby=` / `?emby_person=` 的 URL 带短期签名（`imgsign.py`），校验在端点里做；
#   - `emby` / `emby_person` 只收合法 id 形状，非法直接 404（连请求都不发，先于签名）；
#   - `type` 只认 Emby 的四种图片写法 —— 它会拼进回源 URL **和缓存键**，
#     任意串既能拼路径，也能无限造缓存键把磁盘塞满；
#   - 单张图最多 `MAX_IMAGE_BYTES`，超出就放弃（别让一个超大文件打满内存）。
# ---------------------------------------------------------------------------

#: 单张图片最大字节数（20 MB）：大图（长图 WebP 实测 2~6 MB）够用，超出的按失败处理。
MAX_IMAGE_BYTES = 20 * 1024 * 1024

#: Emby ItemId / PersonId 的合法形状（32 位十六进制、纯数字、带 `-` 的 GUID 都在这套字符集里）。
IMAGE_ID_RE = re.compile(r"^[0-9A-Za-z_-]{1,64}$")

#: Emby 图片类型白名单：`Primary` / `Thumb` / `Backdrop` / `Backdrop/<1-3 位序号>`。
IMAGE_TYPE_RE = re.compile(r"^(Primary|Thumb|Backdrop(?:/\d{1,3})?)$")

#: gfriends 仓库的真实前缀。
#: **不放行整站**：raw.githubusercontent / jsdelivr 是全公共 CDN，全站放行等于谁都能借本插件代理
#: 和缓存任意 GitHub 文件（B1 最后一项）。只放行 `Content/` 下的头像。
GFRIENDS_RAW_PREFIX = "/gfriends/gfriends/master/Content/"
_GFRIENDS_CDN_RE = re.compile(r"^/gh/gfriends/gfriends@[^/]+/Content/")

# ---------------------------------------------------------------------------
# `/img` 的准入闸门（M-4 方案 c）：每 IP 令牌桶 + 全局回源并发上限 + 缓存写入预算
#
# 端点匿名、无速率上限，而 `api_img` 是**同步**函数：FastAPI 把它丢进线程池，与全站同步端点
# **共用同一个池**。所以两道闸缺一不可：
#   - 每 IP 令牌桶挡「一个人刷」；
#   - 全局并发上限挡「不管多少人来，同时在回源的只有 N 个」—— 恶意并发会把整个 MP 的同步接口
#     拖住，而不是只慢图片。
# 令牌桶只存在进程内存（重启即清）：这是防滥用闸门，不是计费台账，`/img` 是热路径（一次库页
# 就是几十个请求），不值得为它每次读一次 SQLite。
# ---------------------------------------------------------------------------

#: 每 IP 持续速率（次/秒）。默认 20：库页一次会同时点 60 张封面，太紧会把正常首屏掐死。
IMG_RATE_DEFAULT = 20.0
#: 突发额度 = 持续速率 × 这个秒数（默认 6 秒 → 20/s 时 120 张），够一口气铺满一屏大图。
IMG_RATE_BURST_SECONDS = 6.0
IMG_RATE_MIN = 1.0
IMG_RATE_MAX = 200.0

#: 全局**同时回源**上限：只罩缓存未命中的那一段（磁盘缓存命中不占），请求线程不阻塞等槽。
IMG_CONCURRENCY_DEFAULT = 8
IMG_CONCURRENCY_MIN = 1
IMG_CONCURRENCY_MAX = 32

#: 令牌桶最多记多少个 IP（超过就按最久未用淘汰）：防止伪造来源把内存刷成字典。
IMG_GATE_MAX_KEYS = 4096

#: 匿名 `?url=` 回源的磁盘写入预算（字节/小时）。限流压得住请求数，压不住「每张最大 20MB ×
#: 一小时」；用满后照常回图、只是不再落盘（当晚 04:00 的容量淘汰照旧）。
#: 256MB/小时 ≫ 正常用量（首屏 30 张 × 150KB ≈ 4.5MB），也把「一天就把卷写满」变成不可能。
IMG_CACHE_WRITE_BYTES_PER_HOUR = 256 * 1024 * 1024

_BUDGET_LOCK = threading.Lock()
#: `{"hour": 小时序号, "bytes": 本小时已写字节}`
_BUDGET: Dict[str, int] = {"hour": -1, "bytes": 0}


def _clamp(value: Any, low: float, high: float, default: float) -> float:
    """把配置值夹到区间内；认不出来（空串/乱码/0）就用默认值。"""
    try:
        number = float(value)
    except (TypeError, ValueError):
        return float(default)
    if not number or number != number:          # 0 / NaN
        return float(default)
    return float(min(max(number, low), high))


def rate_of(value: Any) -> float:
    """`img_rate_limit` 的归一（次/秒）：空/乱码/0 → 默认，越界夹到区间。"""
    return _clamp(value, IMG_RATE_MIN, IMG_RATE_MAX, IMG_RATE_DEFAULT)


def concurrency_of(value: Any) -> int:
    """`img_concurrency` 的归一（并发数）：空/乱码/0 → 默认，越界夹到区间。"""
    return int(_clamp(value, IMG_CONCURRENCY_MIN, IMG_CONCURRENCY_MAX, IMG_CONCURRENCY_DEFAULT))


def cache_write_ok(size: int) -> bool:
    """本小时还能不能再往图片缓存里写 `size` 字节（进程内存计数，重启即清）。"""
    hour = int(time.time() // 3600)
    with _BUDGET_LOCK:
        if _BUDGET["hour"] != hour:
            _BUDGET["hour"] = hour
            _BUDGET["bytes"] = 0
        if _BUDGET["bytes"] + int(size) > IMG_CACHE_WRITE_BYTES_PER_HOUR:
            return False
        _BUDGET["bytes"] += int(size)
        return True


def budget_state() -> Dict[str, int]:
    """当前小时的写入预算状态（排障/单测用）：`hour` / `bytes` / `limit`。"""
    with _BUDGET_LOCK:
        return {"hour": int(_BUDGET["hour"]), "bytes": int(_BUDGET["bytes"]),
                "limit": int(IMG_CACHE_WRITE_BYTES_PER_HOUR)}


class ImageGate:
    """`/img` 的两道闸：每 IP 令牌桶 + 全局回源并发上限。

    两个参数都来自设置台（`img_rate_limit` / `img_concurrency`），由 `AVHelper.init_plugin()` 重建、
    `AVHelper.img_gate()` 懒建；本类只管计数，不读配置、不认 IP 归属（`request.client.host`
    由调用方决定 —— 见 README「部署前提」：只认直连对端地址，不信 `X-Forwarded-For`）。
    """

    def __init__(self, rate: Any = IMG_RATE_DEFAULT, concurrency: Any = IMG_CONCURRENCY_DEFAULT,
                 now: Optional[Any] = None) -> None:
        # `now` 可注入（单测用假钟把「多久后补满」测成确定值）
        self._now = now or time.monotonic
        self._lock = threading.Lock()
        #: `{ip: (tokens, stamp)}`
        self._buckets: Dict[str, Tuple[float, float]] = {}
        self._sem: Optional[threading.BoundedSemaphore] = None
        self.rate = 0.0
        self.concurrency = 0
        self.reconfigure(rate=rate, concurrency=concurrency)

    # ---------- 配置 ----------

    def reconfigure(self, rate: Any = None, concurrency: Any = None) -> None:
        """热更新两个参数（`None` = 不动这一项）；并发槽大小变了就换一个新的信号量。"""
        with self._lock:
            if rate is not None:
                self.rate = rate_of(rate)
                self._buckets.clear()          # 改了速率，旧令牌数不再有意义
            size = concurrency_of(self.concurrency if concurrency is None else concurrency)
            if self._sem is None or size != self.concurrency:
                self.concurrency = size
                self._sem = threading.BoundedSemaphore(size)

    @property
    def burst(self) -> float:
        """突发额度（= 持续速率 × `IMG_RATE_BURST_SECONDS`）。"""
        return self.rate * IMG_RATE_BURST_SECONDS

    # ---------- 每 IP 令牌桶 ----------

    def allow(self, ip: str = "") -> Tuple[bool, int]:
        """这个来源现在还能不能再取一张图：`(放行?, 建议的 Retry-After 秒)`。"""
        key = str(ip or "").strip() or "-"
        now = self._now()
        with self._lock:
            tokens, stamp = self._buckets.get(key, (self.burst, now))
            tokens = min(self.burst, tokens + max(0.0, now - stamp) * self.rate)
            if tokens < 1.0:
                self._buckets[key] = (tokens, now)
                wait = 1 if self.rate <= 0 else int((1.0 - tokens) / self.rate) + 1
                return False, max(1, min(wait, 60))
            self._buckets[key] = (tokens - 1.0, now)
            self._prune(now)
        return True, 0

    def _prune(self, now: float) -> None:
        """表满了就按最久未用丢一半（调用方已持锁）。"""
        if len(self._buckets) <= IMG_GATE_MAX_KEYS:
            return
        keep = sorted(self._buckets.items(), key=lambda item: item[1][1])[-IMG_GATE_MAX_KEYS // 2:]
        self._buckets = dict(keep)

    # ---------- 全局回源并发 ----------

    @contextlib.contextmanager
    def slot(self) -> Iterator[bool]:
        """占一个回源槽；**不阻塞**（等槽会占住同步线程池的线程，那正是要防的事）。

        拿不到就 `yield False`，由调用方回 429 —— 排队等只会把请求堆在 MP 的线程池里。
        """
        sem = self._sem
        if sem is None or not sem.acquire(blocking=False):
            yield False
            return
        try:
            yield True
        finally:
            try:
                sem.release()
            except ValueError:                 # pragma: no cover - 防御：多释放一次不该炸端点
                pass



def cache_dir() -> str:
    """图片缓存目录（与 SQLite/JSON 同根，由 `paths` 在初始化时锁定）。"""
    return str(paths.images_dir())


# ---------------------------------------------------------------------------
# SSRF 边界
# ---------------------------------------------------------------------------

def _split(url: str) -> Optional[Tuple[str, str, bool]]:
    """容错解析：返回 `(scheme, host, netloc_ok)`；解析不出来返回 None。

    `netloc_ok` 要求 netloc **就是** host（可带 `:443`）—— 这一条同时挡住三类混淆：
    `https://tp.spfcas.com@evil.com/`（userinfo）、`https://tp.spfcas.com\\@evil.com/`（反斜杠）、
    `https://[::1]/`（IPv6 字面量，hostname 与 netloc 不等）。
    """
    if not url or not isinstance(url, str):
        return None
    text = url.strip()
    if not text:
        return None
    try:
        u = urllib.parse.urlparse(text)
        host = (u.hostname or "").lower()
        _ = u.port                          # 端口非法（`https://h:abc/`）时这里抛 ValueError
    except ValueError:
        return None
    if not host:
        return None
    netloc = (u.netloc or "").lower()
    # netloc 必须就是 host（或显式 `:443`）：一行挡住 userinfo(`@` 混淆)、IPv6 方括号、
    # 反斜杠、以及指向白名单域非标端口的写法（`https://tp.spfcas.com:8080/`）。
    return (u.scheme or "").lower(), host, netloc in (host, host + ":443")


def host_allowed(host: str) -> bool:
    """host（不含 scheme）是否在白名单内：精确域相等，或后缀域（带点）匹配子域。"""
    name = (host or "").lower().rstrip(".")
    if not name or _IPV4_RE.match(name) or ":" in name:
        return False                      # IP 字面量一律不放行（防 SSRF）
    if not _HOSTNAME_RE.match(name):
        return False
    if name in ALLOWED_HOSTS:
        return True
    # `.jdbstatic.com` 只认子域：`c0.jdbstatic.com` ✔ / `evil-jdbstatic.com` ✘ / `jdbstatic.com` ✘
    # 后缀写法漏了点也自动补上（少了它 `evil-jdbstatic.com` 就会通过，不能指望配的人记得）
    for suffix in ALLOWED_SUFFIXES:
        tail = suffix if suffix.startswith(".") else "." + suffix
        if name.endswith(tail) and len(name) > len(tail):
            return True
    return False


def is_allowed(url: str) -> bool:
    """URL 能否经 `/img` 代理（仅 https + 白名单域 + 无 userinfo/端口/IP 混淆 + 路径前缀对）。"""
    info = _split(url)
    if info is None:
        return False
    scheme, host, netloc_ok = info
    if scheme != "https" or not netloc_ok:
        return False
    return host_allowed(host) and path_allowed(url)


def path_allowed(url: str) -> bool:
    """GitHub / jsdelivr 只放行 gfriends 仓库的路径（0.9.4 B1）。

    其余白名单域不限路径（图床本来就是整站图）。判据只看 path，不碰查询串 ——
    gfriends 的直链带 `?t=时间戳`，那是合法参数。
    """
    parsed = urllib.parse.urlparse(str(url or ""))
    host = (parsed.hostname or "").lower()
    path = parsed.path or ""
    if host == "raw.githubusercontent.com":
        return path.startswith(GFRIENDS_RAW_PREFIX)
    if host == "cdn.jsdelivr.net":
        return bool(_GFRIENDS_CDN_RE.match(path))
    return True


def image_id_ok(value: Any) -> bool:
    """`/img?emby=` / `?emby_person=` 的 id 是否合法（只收字母数字、`_`、`-`，≤64 位）。"""
    return bool(IMAGE_ID_RE.match(str(value or "").strip()))


def normalize_image_type(value: Any) -> str:
    """Emby 图片类型白名单；非法回空串（调用方据此 404，不拼 URL、不建缓存键）。"""
    text = str(value or "Primary").strip() or "Primary"
    return text if IMAGE_TYPE_RE.match(text) else ""


def _read_limited(resp: Any) -> Optional[bytes]:
    """读响应正文，超过 `MAX_IMAGE_BYTES` 就放弃（返回 None），异常也返回 None。"""
    try:
        blob = resp.read(MAX_IMAGE_BYTES + 1)
    except Exception:
        return None
    if not blob:
        return b""
    return None if len(blob) > MAX_IMAGE_BYTES else blob


def upgrade_scheme(url: str) -> str:
    """把白名单域的 `http://` 升级成 `https://`（其余原样返回）。

    依据：MetaTube 的 JAV321 provider 与 javtxt 详情页给的 DMM 图都是 `http://pics.dmm.co.jp/…`，
    而该域名实测 https 可用（同一张图 200/147237 字节）。`is_allowed()` 仍然**只认 https**，
    这里只是让 `fetch()` 不必让调用方自己拼 scheme。
    """
    info = _split(url)
    if info is None:
        return url
    scheme, host, netloc_ok = info
    if scheme != "http" or not netloc_ok or not host_allowed(host):
        return url
    parsed = urllib.parse.urlparse(url.strip())
    return urllib.parse.urlunparse(parsed._replace(scheme="https"))


_COVER_FILE = r"([a-zA-Z0-9]{2}/[a-zA-Z0-9]+\.jpg)"
_WEB_COVER = re.compile(r"https?://c[0-9]+\.jdbstatic\.com/covers/" + _COVER_FILE)
_APP_COVERS = "https://tp.mllsh.com/rhe951l4q/covers/"
_APP_COVER = re.compile(re.escape(_APP_COVERS) + _COVER_FILE)


def preferred_cover(url: str) -> str:
    """网页封套带居中水印，改取同一图片 ID 的 App 大图。保留剧照、头像和其他图源。"""
    match = _WEB_COVER.fullmatch(url)
    return _APP_COVERS + match[1] if match else url


def cover_thumbnail(url: str) -> str:
    """App 大图不可用时，网页竖图仍可按同一 ID 取到。"""
    match = _APP_COVER.fullmatch(_normalize(url))
    return "https://c0.jdbstatic.com/thumbs/" + match[1] if match else ""


def _normalize(url: str) -> str:
    """旧代理链接、榜单预热、ETag 和回源共用新图地址，避开已有的带水印缓存。"""
    return preferred_cover(upgrade_scheme(url)) if isinstance(url, str) else url


# ---------------------------------------------------------------------------
# 图片字节处理
# ---------------------------------------------------------------------------

def is_plain_image(data: bytes) -> bool:
    """是否已经是完整图片。

    `PLAIN_MAGIC` 里的裸 `RIFF` 会把 WAV/AVI 也当成"已是图片"放行，所以这里收紧：
    RIFF 之后必须是 `WEBP`。WebP/PNG/JPEG/GIF 之外的一律按"需要 XOR 解包"处理。
    """
    if not data:
        return False
    if data[:4] == b"RIFF":
        return data[8:12] == b"WEBP"
    return any(data.startswith(magic) for magic in PLAIN_MAGIC)


def unwrap(raw: bytes) -> bytes:
    """还原 JavDB 图床的 XOR 包装：首字节为 key，其余异或。已是完整图片则原样返回。"""
    if is_plain_image(raw):
        return raw
    if len(raw) < 3:
        return raw
    key = raw[0]
    return bytes(b ^ key for b in raw[1:])


def media_type(data: bytes) -> str:
    """按魔数给 Content-Type（长图是 WebP，不能一律报 image/jpeg）。"""
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"GIF8"):
        return "image/gif"
    if data.startswith(b"\xff\xd8"):
        return "image/jpeg"
    return "application/octet-stream"


# ---------------------------------------------------------------------------
# 磁盘缓存（TTL/淘汰由 __init__.py 的 cache_idx 与容量淘汰管，本模块只管读写）
# ---------------------------------------------------------------------------

def _cache_path(url: str) -> str:
    """按 URL 的 sha1 生成缓存文件路径。"""
    digest = hashlib.sha1(str(_normalize(url) or "").encode("utf-8")).hexdigest()
    # 扩展名只影响磁盘文件名（内容由魔数判定），沿用 .jpg 以免丢掉已有缓存
    return os.path.join(cache_dir(), digest + ".jpg")


def emby_cache_path(item_id: str, img_type: str = "Primary") -> str:
    """Emby 原图的缓存路径。

    **与 URL 图分开**：文件名带 `emby-` 前缀、摘要算的是 `emby:{id}:{type}` 而不是 URL，
    所以既不会与 `sha1(url)` 撞车，也能和主统筹的容量淘汰/排查肉眼对上号。
    `item_id` 在这里与拼 URL 时用同一套百分号编码，保证 `cached_emby()` 与 `emby_image()` 口径一致。
    """
    item = urllib.parse.quote(str(item_id or "").strip(), safe="")
    kind = str(img_type or "Primary").strip() or "Primary"
    key = "emby:%s:%s" % (item, kind)
    digest = hashlib.sha1(key.encode("utf-8")).hexdigest()
    return os.path.join(cache_dir(), EMBY_CACHE_PREFIX + digest + ".jpg")


def rank_path(url: str) -> str:
    return os.path.join(cache_dir(), "ranking-v1", os.path.basename(_cache_path(url)))


def cached(url: str) -> bool:
    """这张图是否已经在本地缓存里（预热时用来跳过已缓存的那部分，不读文件内容）。"""
    return bool(url) and (os.path.exists(_cache_path(url)) or os.path.exists(rank_path(url)))


def cached_emby(item_id: str, img_type: str = "Primary") -> bool:
    """这张 Emby 原图是否已在本地缓存里。"""
    return bool(item_id) and os.path.exists(emby_cache_path(item_id, img_type))


def _stat_etag(path: str) -> Optional[str]:
    """按磁盘文件的 `(st_size, st_mtime_ns)` 造一个稳定 ETag；文件不在返回 None。

    **一次 `os.stat()`、一个字节都不读** —— 这是 `/img` 能在缓存命中时直接回 304 的前提：
    以前每次切栏重挂视图都要把整张图（100KB~5MB）读进内存再算一遍 sha1 才敢比对，
    30~60 张图就是几十 MB 的无用读盘。

    `st_mtime_ns` 参与构成，所以「写图 → `forget_emby()` 删文件 → 重新抓」之后
    ETag 必然变（`_store()` 是原子替换，mtime 一定更新），不会把旧图当成新的。
    """
    try:
        info = os.stat(path)
    except OSError:
        return None
    return '"s%x-%x"' % (int(info.st_size), int(getattr(info, "st_mtime_ns", 0)))


def cached_etag(url: str = "", emby_id: str = "", img_type: str = "Primary") -> Optional[str]:
    """本地缓存文件的轻量 ETag（**不读图片字节**）；没有缓存文件时返回 None。

    :param url: 图床原地址（`/img?url=` 分支）；为空则不查
    :param emby_id: 媒体服务器条目 / Person id（`/img?emby=` 分支）；为空则不查
    :param img_type: 图片类型（与 `emby_cache_path()` 同一套白名单口径）
    """
    if str(emby_id or "").strip():
        kind = normalize_image_type(img_type)
        if not kind:
            return None
        return _stat_etag(emby_cache_path(str(emby_id), kind))
    text = str(url or "")
    if not text:
        return None
    return _stat_etag(_cache_path(text)) or _stat_etag(rank_path(text))


def forget_emby(item_id: str, img_type: str = "Primary") -> bool:
    """删掉一张 Emby 原图的磁盘缓存（0.9.5 C2）；幂等，删不到也算成功。

    Emby 原图的缓存**没有 TTL**，而 `/img?emby=` 命中就直接回旧字节 —— 换了封面 / 头像之后
    界面还显示旧图，直到每晚清缓存才变（0.9.5 之前就这样）。所以「写图成功」的地方必须同时
    调它一次。类型走同一套白名单：非法值直接不处理（也不会误删别的文件）。
    """
    kind = normalize_image_type(img_type)
    if not kind or not str(item_id or "").strip():
        return False
    try:
        os.remove(emby_cache_path(item_id, kind))
    except FileNotFoundError:
        return True
    except OSError:
        return False
    return True


def _store(path: str, data: bytes) -> None:
    """写缓存；失败不影响本次返回（缓存只是加速，不是正确性的一部分）。

    ★ 0.8.1：**先写同目录临时文件，再 `os.replace()` 原子替换**。旧写法直接写目标文件，
    两个线程同时抓同一张图时（预热 + 详情 / 批量刮削撞车）会互相截断；而 `cached()` 只判
    「文件存在」，半截图会被永久当成有效缓存，之后一直返回坏图，只能手工清 cache/images。
    `fsync` 是给慢盘（NAS 上的 HDD / SMB）留的：不 fsync 就 rename，断电后可能留下空文件。
    """
    tmp = "%s.%d.%d.tmp" % (path, os.getpid(), threading.get_ident())
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(tmp, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    except Exception:
        try:
            os.remove(tmp)
        except OSError:
            pass


# ---------------------------------------------------------------------------
# HTTP
# ---------------------------------------------------------------------------

class _SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    """跟跳转，但**每一跳都重新过白名单**（0.9.4 B1）。

    老实现只校验第一跳：`https://tp.spfcas.com/x` 302 到 `https://evil.example/y` 时会老老实实
    把 evil 的字节抓回来缓存 —— 白名单等于形同虚设。
    """

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        target = urllib.parse.urljoin(getattr(req, "full_url", "") or "", str(newurl))
        if not is_allowed(target):
            raise urllib.error.HTTPError(
                target, code, "redirect to a host outside the image allowlist", headers, fp)
        return super().redirect_request(req, fp, code, msg, headers, target)


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    """一律不跟跳转（Emby 局域网分支：跟到别的 host 就等于把 token 发出去）。"""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(str(newurl), code, "redirect not followed", headers, fp)


def _open(req: urllib.request.Request, proxy: str = "", timeout: int = 45,
          direct: bool = False, follow_redirects: bool = True):
    """统一的打开入口（单测 monkeypatch 这里，不真连网）。

    :param proxy: 代理地址，留空按历史行为走系统默认（可能没有代理）
    :param direct: 显式不走代理（Emby 在局域网，绝不能被 http_proxy 环境变量带到外网去）
    :param follow_redirects: `False` = 不跟跳转（Emby 分支）；`True` 时每跳重新校验白名单
    """
    handlers = []
    if direct:
        handlers.append(urllib.request.ProxyHandler({}))
    elif proxy:
        handlers.append(urllib.request.ProxyHandler({"https": proxy, "http": proxy}))
    handlers.append(_SafeRedirectHandler() if follow_redirects else _NoRedirectHandler())
    opener = urllib.request.build_opener(*handlers)
    return opener.open(req, timeout=timeout)


def referer_for(host: str) -> str:
    """按 host（含后缀域）取 Referer；白名单外的 host 走历史默认值。"""
    name = (host or "").lower().rstrip(".")
    if name in REFERERS:
        return REFERERS[name]
    for suffix, referer in REFERER_SUFFIXES.items():
        if name.endswith(suffix):
            return referer
    return DEFAULT_REFERER


def _headers(url: str) -> Dict[str, str]:
    """按 host 组装请求头（主要是 Referer：projectjav / javtxt 图床认这个）。"""
    host = urllib.parse.urlparse(url).hostname or ""
    headers = {"User-Agent": UA}
    referer = referer_for(host)
    if referer:
        headers["Referer"] = referer
    return headers


def _set_fetch_error(kind: str) -> None:
    """记下本次 `fetch()` 的结果（线程本地；成功与缓存命中记 `""`）。"""
    _FETCH_STATE.error = kind


def clear_fetch_error() -> None:
    """把本线程的结论清成「无错」。

    `api_img()` 在回源前先清一次：单测会 monkeypatch 掉 `fetch()`，那时线程本地里可能还留着
    上一次真实调用的旧结论，不清就会把一次真正的 404 误报成 502。
    """
    _set_fetch_error(FETCH_OK)


def last_fetch_error() -> str:
    """本线程最近一次 `fetch()` 的结果：`""` / `"not_found"` / `"upstream_error"`。

    没被真实 `fetch()` 写过时回 `"not_found"`：那是「取不到」的保守口径（端点回 404），
    也让被 monkeypatch 的既有单测保持原样。注意区分「没写过」（`None`）与「写过空串」——
    后者是成功，不能当成「没写过」再用保守值顶上去。
    """
    value = getattr(_FETCH_STATE, "error", None)
    return FETCH_NOT_FOUND if value is None else str(value)


def _is_retryable_exc(exc: BaseException) -> bool:
    """这个异常算不算「上游瞬断」（值得退避后重来一次）。

    `HTTPError` 是 `URLError` 的子类、`URLError` 又是 `OSError` 的子类，所以要先判状态码，
    否则「上游 404」会被当成瞬断白重试 3 次。`http.client.HTTPException`（`BadStatusLine` /
    `RemoteDisconnected` 的基类之一）不是 `OSError`，单独列。
    """
    if isinstance(exc, urllib.error.HTTPError):
        return int(getattr(exc, "code", 0) or 0) in UPSTREAM_RETRY_STATUSES
    return isinstance(exc, (OSError, http.client.HTTPException))


def _retry_delay(attempt: int, rand: Callable[[], float] = random.random) -> float:
    """第 `attempt` 次重试（从 0 起）前的等待秒数：基准 × (1 ± 25% jitter)。"""
    base = float(UPSTREAM_RETRY_DELAYS[min(attempt, len(UPSTREAM_RETRY_DELAYS) - 1)])
    return max(0.0, base + (rand() * 2.0 - 1.0) * 0.25 * base)


def _read_cache(path: str) -> Optional[bytes]:
    """读磁盘缓存；读失败就当没缓存（往下走网络），不把异常抛给端点。"""
    try:
        with open(path, "rb") as f:
            return f.read()
    except Exception:
        return None


class _Inflight:
    """同一 URL 的一次在途回源（`fetch()` 的单飞票）。

    抽屉里同一张图会被「网格缩略图」与「灯箱大图」同时请求；没有单飞时两路各占一个并发槽、
    各打一次上游，而图床本来就在瞬断。后来者在这里等第一位写完，直接复用同一份字节。
    """

    __slots__ = ("data", "done", "error")

    def __init__(self) -> None:
        self.done = threading.Event()
        self.data: Optional[bytes] = None
        self.error: str = FETCH_NOT_FOUND


_INFLIGHT_LOCK = threading.Lock()
#: `{缓存文件路径: 在途票}` —— 用缓存路径做键，`http://` 与升级后的 `https://` 合成同一张票。
_INFLIGHT: Dict[str, _Inflight] = {}
#: 后来者最多等这么久（首次 + 2 次重试 × 单次超时 + 退避余量），不会无限挂住。
_INFLIGHT_WAIT = UPSTREAM_TIMEOUT * (1 + UPSTREAM_RETRIES) + 5


def _inflight_join(path: str) -> Tuple[bool, _Inflight]:
    """登记一次回源；返回「我是不是第一位」与那张票。"""
    with _INFLIGHT_LOCK:
        ticket = _INFLIGHT.get(path)
        if ticket is not None:
            return False, ticket
        ticket = _Inflight()
        _INFLIGHT[path] = ticket
        return True, ticket


def _inflight_done(path: str, ticket: _Inflight, data: Optional[bytes], error: str) -> None:
    """第一位交付结果：**先摘票再唤醒**，后来者拿到的一定是完整结果而不是半截。"""
    ticket.data = data
    ticket.error = error
    with _INFLIGHT_LOCK:
        if _INFLIGHT.get(path) is ticket:
            _INFLIGHT.pop(path, None)
    ticket.done.set()


def _inflight_wait(ticket: _Inflight) -> Optional[bytes]:
    """后来者：等第一位的字节（不重复打上游、也不再申请并发槽）。"""
    ticket.done.wait(_INFLIGHT_WAIT)
    _set_fetch_error(ticket.error)
    return ticket.data


def _download(url: str, proxy: str, sleep: Callable[[float], Any]) -> Optional[bytes]:
    """回源（最多 `1 + UPSTREAM_RETRIES` 次）；失败原因写进线程本地后再返回 `None`。"""
    for attempt in range(1 + UPSTREAM_RETRIES):
        if attempt:
            sleep(_retry_delay(attempt - 1))
        try:
            req = urllib.request.Request(url, headers=_headers(url))
            with _open(req, proxy=proxy, timeout=UPSTREAM_TIMEOUT) as resp:
                raw = _read_limited(resp)
        except Exception as exc:                 # 网络层什么都可能抛，按可重试与否分档
            if _is_retryable_exc(exc):
                continue                         # 瞬断（TLS EOF / reset / 超时 / 网关 5xx）
            _set_fetch_error(FETCH_NOT_FOUND)    # 上游明确不给（404/410/403…）
            return None
        if raw is None:                          # 超过 MAX_IMAGE_BYTES：放弃，别缓存半截超大文件
            _set_fetch_error(FETCH_NOT_FOUND)
            return None
        data = unwrap(raw)
        if len(data) < 2 or not is_plain_image(data):
            _set_fetch_error(FETCH_NOT_FOUND)    # 拿回来的是 HTML 错误页之类，不是图
            return None
        _set_fetch_error(FETCH_OK)
        return data
    _set_fetch_error(FETCH_UPSTREAM_ERROR)       # 重试耗尽仍是瞬断
    return None


def fetch(url: str, proxy: str = PROXY, *, ranking: bool = False,
          sleep: Callable[[float], Any] = time.sleep) -> Optional[bytes]:
    """取图并返回解包后的图片字节；命中缓存直接读文件。失败返回 None。

    `proxy` 留空即直连（不再套一层空代理，否则 urllib 会拿空串当代理地址报错）。
    白名单域的 `http://` 会先升级成 `https://`（MetaTube/javtxt 给的 DMM 图是 http）。
    `sleep` 只给单测注入零等待用（关键字可选，调用方一律不传）。

    失败原因从这里查：`last_fetch_error()`（线程本地，见该函数）。
    """
    _set_fetch_error(FETCH_OK)
    url = _normalize(url)
    if not is_allowed(url):
        _set_fetch_error(FETCH_NOT_FOUND)
        return None
    path = _cache_path(url)
    data = _read_cache(path)
    if data is not None:
        return data
    special = rank_path(url)

    def reuse(blob):
        # 已被前台使用的图片转为共享缓存。硬链接不重复占空间，也不会覆盖已有文件。
        if blob is not None and not ranking:
            try:
                os.link(special, path)
            except OSError:
                if not os.path.exists(path) and os.path.isfile(special):
                    _store(path, blob)
        return blob

    data = _read_cache(special)
    if data is not None:
        return reuse(data)
    leader, ticket = _inflight_join(path)
    if not leader:
        return reuse(_inflight_wait(ticket))
    data = None
    try:
        data = _download(url, proxy=proxy, sleep=sleep)
        error = FETCH_OK if data is not None else last_fetch_error()
        if data is not None and cache_write_ok(len(data)):
            _store(special if ranking else path, data)
        # 预算用满时**照常回图、只是不落盘**：宁可多回一次源，也不让匿名刷图把卷写满
    except BaseException:                     # pragma: no cover - 防御：异常也要放走后来者
        _inflight_done(path, ticket, None, FETCH_UPSTREAM_ERROR)
        raise
    _inflight_done(path, ticket, data, error)
    return data


# ---------------------------------------------------------------------------
# Emby 局域网原图直取（契约 §3.5；v4.1 §3 imgproxy 行）
# ---------------------------------------------------------------------------

def emby_base(host: str, server_type: str = "emby") -> str:
    """把调用方给的媒体服务器地址归一成根地址：去尾斜杠、补 scheme。

    Emby：额外去掉多余的 `/emby` 后缀（否则拼成 `/emby/emby/...`）；
    Jellyfin：**保留**基础路径（反向代理子路径如 `http://host/jellyfin` 合法）。
    协议类型认不出时按 Emby 处理（与 `emby.resolve_server_type()` 同一口径）。
    """
    text = str(host or "").strip().rstrip("/")
    if str(server_type or "").strip().lower() != "jellyfin" and text.lower().endswith("/emby"):
        text = text[: -len("/emby")].rstrip("/")
    if text and "://" not in text:
        text = "http://" + text
    return text


def _emby_fetch(url: str, headers: Dict[str, str]) -> Tuple[Optional[bytes], int]:
    """发一次 Emby 图片请求，返回 `(字节|None, HTTP 状态码)`；不跟跳转、不抛异常。"""
    try:
        req = urllib.request.Request(url, headers=headers)
        with _open(req, timeout=EMBY_TIMEOUT, direct=True, follow_redirects=False) as resp:
            return _read_limited(resp), int(getattr(resp, "status", 200) or 200)
    except urllib.error.HTTPError as error:
        return None, int(getattr(error, "code", 0) or 0)
    except Exception:
        return None, 0


def emby_image(host: str, apikey: str, item_id: str, img_type: str = "Primary",
               server_type: str = "emby") -> Optional[bytes]:
    """取媒体服务器原图（局域网直连，不走代理）。

    * Emby：`GET {host}/emby/Items/{id}/Images/{type}`（默认行为一字未改）；
    * Jellyfin：`GET {base}/Items/{id}/Images/{type}`（根路径，无反代子路径丢失）。

    `?emby=<item_id>` 与 `?emby_person=<person_id>` 是同一个端点（Person 也是 Item），
    差别只在调用方传进来的 id；返回值落磁盘缓存（与 URL 图分开，见 `emby_cache_path`），
    缓存路径与 `forget_emby()` 两种协议完全共用。

    **密钥不进 URL**（0.9.4 B2）：改用请求头（`X-Emby-Token`；Jellyfin 额外带
    `Authorization: MediaBrowser Token="…"`）—— 查询串会跟着 requests 的连接异常原文进日志。
    只有 401（老版本 Emby 只认查询串）才回退一次，那时键出现在 URL 里是没办法，
    但异常日志已经过 `emby._scrub()` 脱敏。

    :param host: 服务器根地址（形如 `http://<媒体服务器>:8096`；Emby 带 `/emby` 也认）
    :param apikey: API Key（由 `__init__.py` 从配置里读，本模块不读配置）
    :param item_id: 影片 / Person 的条目 Id
    :param img_type: `Primary` / `Backdrop/0` / `Thumb`（白名单外的直接放弃）
    :param server_type: `emby`（默认）/ `jellyfin`
    :return: 图片字节；任何失败（含非图片响应）一律返回 None，不抛异常
    """
    is_jellyfin = str(server_type or "").strip().lower() == "jellyfin"
    base = emby_base(host, "jellyfin" if is_jellyfin else "emby")
    item = urllib.parse.quote(str(item_id or "").strip(), safe="")
    kind = normalize_image_type(img_type)
    if not base or not item or not str(apikey or "").strip() or not kind:
        return None
    path = emby_cache_path(item_id, kind)
    if os.path.exists(path):
        try:
            with open(path, "rb") as f:
                blob = f.read()
            if blob:
                return blob
        except Exception:
            pass
    token = str(apikey).strip()
    prefix = "" if is_jellyfin else "/emby"
    url = "%s%s/Items/%s/Images/%s" % (base, prefix, item, urllib.parse.quote(kind, safe="/"))
    headers = {"User-Agent": UA, "Accept": "image/*", "X-Emby-Token": token}
    if is_jellyfin:
        # Jellyfin 10.8~10.10+：新写法认 `Authorization: MediaBrowser Token="…"`，两个都发最稳
        headers["Authorization"] = 'MediaBrowser Token="%s"' % token
    data, code = _emby_fetch(url, headers)
    if not data and code == 401:
        # 兜底：只认查询串的老版本 Emby。键会进 URL，所以这条路径只在 401 时走。
        fallback = "%s?api_key=%s" % (url, urllib.parse.quote(token, safe=""))
        data, code = _emby_fetch(fallback, {"User-Agent": UA, "Accept": "image/*"})
    if not data:
        return None
    if not str(media_type(data)).startswith("image/"):
        return None                       # 404 页面 / 空响应 / HTML：别把非图片缓存下来
    _store(path, data)
    return data
