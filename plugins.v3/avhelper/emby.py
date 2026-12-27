"""Emby 媒体库查询：判断番号是否已在库，供界面打「已入库」标记。

连接信息优先取插件配置；没配就复用 MoviePilot「设置 → 媒体服务器」里已启用的 Emby
（官方 SDK `app.sdk.services.MediaServerHelper`），不额外维护一份密钥。

实现要点：
- 一次 HTTP 取回整个 JAV 库的条目（本环境 93 条），按归一化番号建索引，之后是字典命中；
- 索引在内存里缓存 5 分钟，失败负缓存 2 分钟；媒体库不通只是没有标记，不影响插件其它功能；
- 番号来源按可靠性排序：`ProviderIds.MetaTube`（MetaTube 刮削写入，最准）→ 文件名开头 → 标题开头；
- 任何异常都静默降级成空索引（界面就当没有这个功能，用户要求「没有就什么都不显示」）。
"""

from __future__ import annotations

import re
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Callable, Dict, List, Optional, Tuple
from urllib.parse import urlsplit

from app.sdk.logging import logger
from app.sdk.network import RequestUtils

from . import versioning

TTL_OK = 300          # 索引缓存 5 分钟
TTL_FAIL = 120        # 失败负缓存 2 分钟（媒体库重启期间不反复打）
TIMEOUT = 6           # 单次请求超时，媒体库不通时不能拖住界面
PAGE = 500            # 分页大小
MAX_ITEMS = 20000     # 单库索引上限，防异常大库吃内存

#: 异常文本里的密钥痕迹（B2，0.9.4）：`requests` 的连接异常常把**完整 URL** 带进消息里，
#: 而老实现把 `error` 原文写了日志。查询串这一路已经改走请求头，这里的脱敏是给
#: 「401 回退」、历史日志与例外情况留的安全网。
#: 安全批次一 M-2：`apikey` / `token` 这两个写法也要抹（旧 `/media-libraries` 就是
#: `GET ?apikey=…`），大小写不敏感；`X-Emby-Token: …` 这种头文本一起盖。
_SECRET_QUERY_RE = re.compile(
    r"(?i)\b(api_key|apikey|access_token|token|passkey|x-emby-token)(\"?\s*[=:]\s*\"?)([^&\s'\"<>]+)")


def _scrub(error: Any) -> str:
    """把要进日志的异常文本里的密钥抹成 `***`（`api_key=` / `apikey=` / `X-Emby-Token:` …）。"""
    return _SECRET_QUERY_RE.sub(lambda m: f"{m.group(1)}{m.group(2)}***", str(error))


# ---------- 媒体服务器协议适配（Emby / Jellyfin）----------
#
# 两家的 API 形状几乎一致，区别只有三处：
#   1. Emby 的接口都挂在 `/emby` 前缀下（`/emby/Library/VirtualFolders`），Jellyfin 在根路径
#      （`/Library/VirtualFolders`）；
#   2. Jellyfin 额外接受 `Authorization: MediaBrowser Token="<key>"` 请求头（10.8~10.10+ 都能用），
#      `X-Emby-Token` 两家都认，所以两个都发；
#   3. 网页详情地址的 hash 路由不同（`#!/item?id=` 与 `#!/details?id=`）。
# 密钥一律不拼查询串（延续 `_scrub()` 的日志脱敏口径）。
SERVER_TYPES = ("auto", "emby", "jellyfin")
#: 两家都认的请求头（Jellyfin 10.8 起新老写法并存，发两个最稳）
SERVER_TOKEN_HEADER = "X-Emby-Token"


def normalize_server_type(value: Any, default: str = "auto") -> str:
    """把任意输入归一成 `SERVER_TYPES` 里的一个（认不出回 `default`，`default` 也不合法则 `auto`）。"""
    fallback = str(default or "").strip().lower()
    if fallback not in SERVER_TYPES:
        fallback = "auto"
    text = str(value or "").strip().lower()
    if text in SERVER_TYPES:
        return text
    return fallback


def resolve_server_type(value: Any = "auto") -> str:
    """问「这次按哪家的协议说话」：`auto` 按 `emby` 处理（存量手填配置零感知）。"""
    return "jellyfin" if normalize_server_type(value) == "jellyfin" else "emby"


def api_prefix(server_type: Any = "emby") -> str:
    """协议前缀：Emby 是 `/emby`，Jellyfin 是空串（根路径）。"""
    return "" if resolve_server_type(server_type) == "jellyfin" else "/emby"


def normalize_host(host: Any, server_type: Any = "emby") -> str:
    """把用户填的地址归一成根地址（补 scheme、去尾斜杠）。

    * Emby：额外剥掉末尾的 `/emby`，否则会拼成 `/emby/emby/...`；
    * Jellyfin：**保留**用户填的基础路径（反代子路径如 `http://host/jellyfin` 合法），
      只去尾斜杠。
    """
    text = str(host or "").strip().rstrip("/")
    if text and "://" not in text:
        text = "http://" + text
    if resolve_server_type(server_type) == "emby" and text.lower().endswith("/emby"):
        text = text[: -len("/emby")].rstrip("/")
    return text


def auth_headers(apikey: Any, server_type: Any = "emby") -> Dict[str, str]:
    """鉴权请求头：`X-Emby-Token` 始终带；Jellyfin 额外带 `Authorization: MediaBrowser ...`。"""
    token = str(apikey or "").strip()
    headers = {SERVER_TOKEN_HEADER: token}
    if resolve_server_type(server_type) == "jellyfin":
        headers["Authorization"] = f'MediaBrowser Token="{token}"'
    return headers


#: 媒体服务器地址允许的 scheme（`file:` / `ftp:` / `gopher:` 这类一律拒绝）
HOST_SCHEMES = ("http", "https")
#: 地址里不允许出现的字符（空白与控制字符会被 `requests` 当成别的语义）
_HOST_BAD_CHARS = re.compile(r"[\s\x00-\x1f\x7f]")


def host_issue(value: Any) -> str:
    """媒体服务器地址的**形状**检查：空串 = 可以拿去发请求，否则返回中文原因。

    安全批次一 H-2：`/media-libraries` 以前原样接受请求里的 `host`，`http://169.254.169.254/`、
    `host@attacker/`、`http://127.0.0.1:3001/api/v1/x?` 都能让插件带着**已保存的** Emby 密钥
    发出去（内网 SSRF + 密钥外泄）。这里只认「一台主机 + 可选的 Jellyfin 反代子路径」：
    scheme 只许 http/https，不许 userinfo / 查询串 / 锚点 / 空白与控制字符。
    「是不是已保存的那台」由调用方用 `same_host()` 比对 —— 形状合规不等于可信目标。
    """
    text = str(value or "").strip()
    if not text:
        return ""
    if _HOST_BAD_CHARS.search(text):
        return "地址里不能有空白或控制字符"
    if "?" in text or "#" in text:
        return "地址里不能带查询串或锚点"
    candidate = text if "://" in text else "http://" + text
    try:
        parts = urlsplit(candidate)
    except ValueError:
        return "地址解析失败"
    scheme = parts.scheme.lower()
    if scheme not in HOST_SCHEMES:
        return f"只支持 http / https（收到 {scheme or '空'}）"
    if "@" in parts.netloc or parts.username or parts.password:
        return "地址里不能带账号信息"
    if not parts.hostname:
        return "地址缺少主机名"
    try:
        port = parts.port
    except ValueError:
        return "端口不是数字或超出范围"
    if port is not None and not 0 < port < 65536:
        return "端口超出范围"
    if ".." in parts.path.split("/"):
        return "路径里不能有 .."
    return ""


def same_host(left: Any, right: Any, server_type: Any = "emby") -> bool:
    """两个地址是不是同一台服务器（归一后逐字比对 scheme + host + port + 子路径）。

    归一走 `normalize_host()`（补 scheme、去尾斜杠、Emby 额外剥 `/emby`），不解析 DNS、
    不比对 IP：已保存的地址写的是域名还是内网 IP，请求就用那个原文。
    """
    a = normalize_host(left, server_type).lower()
    b = normalize_host(right, server_type).lower()
    return bool(a) and a == b


# 认库依据：库名或库路径里出现 jav / 9kg / avi（常见命名习惯）。
# 一个都命中不了时 `pick_libraries()` 会退回全部「电影」类型库，所以自定义库名也能用。
_JAV_HINT = re.compile(r"(?:^|[^a-z0-9])(?:jav|9kg|avi)(?:[^a-z0-9]|$)", re.I)
_FC2 = re.compile(r"FC2[-_ ]*PPV[-_ ]*(\d{3,8})", re.I)
_LEAD = re.compile(r"^([A-Za-z]{2,6}\d?[-_ ]?\d{2,7})")


# ---------- v4 番号解析（契约 §3.1 / D1 / D12）----------
#
# 与上面那套旧口径的关系：`norm_key()` **一个字节都不改**（D1）——它是 `downloads`/`known`
# 台账主键与前端 `downloadHistory.normKey()` 的对齐口径，「保留后缀」（`IPZZ-912-UC` →
# `IPZZ912UC`）是它的既定语义。新层要的是**干净号**（`IPZZ912`），那由下面的
# `parse_av_number().norm_key` 给，跨层匹配统一走 `canon_key()`。

# 版本后缀里出现的画质词（`D18` 之外的第一版口径，来自真实文件名：`CAWD-989_4K`、`MIDV-946 中字`）。
_VERSION_RES = {"4k": "4K", "8k": "8K", "fhd": "FHD", "hd": "HD", "sd": "SD"}
# ⚠️ `mp4` 这类**媒体扩展名**也必须在表里：老台账键（如 `IPZZ58624K` 旁边的 `xxx.mp4`）
# 会把扩展名当「分隔符 + 两字母版本号」再剥一层，剥不掉就会掉进 `_BODY_LOOSE`，
# 而那个形态只留给「前缀以数字开头」的写法。剥掉之后主体形态才认得出来。
_VERSION_MEDIA = {
    "mp4": "mp4", "mkv": "mkv", "avi": "avi", "wmv": "wmv", "mov": "mov",
    "m4v": "m4v", "rmvb": "rmvb", "rm": "rm", "flv": "flv", "mpg": "mpg",
    "mpeg": "mpeg", "ts": "ts", "iso": "iso", "strm": "strm",
}
# 后缀关键词 → `version_tags` 里的布尔位。顺序即匹配优先级。
_VERSION_WORDS = {
    "uc": "is_zh_sub",          # 无码流出（uncensored leak）同时也是中字来源
    "leak": "is_uncensored_leak",
    "无码": "is_uncensored_leak",
    "流出": "is_uncensored_leak",
    "中字": "is_zh_sub",
    "中文字幕": "is_zh_sub",
    "字幕": "is_zh_sub",
    "vr": "is_vr",
    # AI 破解（`-LTX` / `-LXT` 模型破解）：独立布尔位，与「流出」分开记账 ——
    # 前者是算法去码后的新片源，后者是原盘泄露，打分与升级提示要能分辨。
    "ltx": "is_ai_uncensored",
    "lxt": "is_ai_uncensored",
    "aicrack": "is_ai_uncensored",
    "ai破解": "is_ai_uncensored",
    "无码破解": "is_uncensored_leak",
    **_VERSION_MEDIA,
}
# ★ 这些词**同时**点亮两个位（实测样本 `IPZZ-912-UC`：既有中字又是流出，契约 §3.1 的
#   `is_zh_sub` 与 `is_uncensored_leak` 都断言 True）。
_VERSION_WORD_BOTH = {"uc": ("is_zh_sub", "is_uncensored_leak")}

# 版本后缀形态（**按顺序循环剥，直到剥不动为止** —— 真实文件名会叠加 `-UC_4K` 这种）：
#   1. 分隔符 + 纯数字     → `part_no`（`-CD2` / `_4K` 里的 `4` 也是这个形态，由第 3 条抢先生效）
#   2. 纯字母关键词        → 画质 / 中字 / 流出 / VR
#   3. `CD`/`Part`/`Disc` + 数字 → `part_no`
#   4. 分隔符 + 1–2 个字母 → `edition`（`IPOK-025L` 的 `L`、`MIRD-277-C` 的 `C`）
#      ⚠️ 第 4 条的字母必须先试关键词（第 2 条），否则 `-UC` 会被当成「版本号 U + C」。
_VERSION_SUFFIX = re.compile(
    r"(?:"
    r"(?:[-_\s]+\d(?![0-9A-Za-z]))"
    r"|(?:(?<![A-Za-z])(?:4K|8K|FHD|HD|SD|VR|UC|LEAK|LTX|LXT|AICRACK|AI破解|无码破解|中字|中文字幕|字幕|无码|流出)(?![A-Za-z0-9]))"
    r"|(?:[-_\s]*(?:CD|PART|DISC)\d{1,2}(?![0-9]))"
    # 版本字母：1 个字母可以紧跟数字（`IPOK-025L` 的 L），2 个字母必须落在分隔符之后
    # ——否则 `IPOK-025L` 会被切成 `5L`、`FC2-PPV-…` 会被切成 `-PPV`。
    # 单字母只要求前面不是字母（数字可以紧跟）：`-UC` 仍由上面的关键词分支先吃掉。
    r"|(?:[-_\s]+[A-Za-z]{1,2}(?![A-Za-z0-9])|(?<![A-Za-z])[A-Za-z](?![A-Za-z0-9]))"
    r")\s*$",
    re.I,
)
# 中文关键词必须排在前面（`无码破解` 是 `无码` 的扩展写法，先到先得），
# 英文的 `LTX` / `LXT` / `AICRACK` 靠 `(?<![A-Za-z])` 与词尾断言避免误伤普通单词。
_VERSION_KEYWORD = re.compile(
    r"(?:^|[-_\s])(4K|8K|FHD|HD|SD|VR|UC|LEAK|LTX|LXT|AICRACK|AI破解|无码破解|中字|中文字幕|字幕|无码|流出)\s*$",
    re.I)
_VERSION_PART = re.compile(r"(?:^|[-_\s])(?:CD|PART|DISC)(\d{1,2})\s*$", re.I)

# 后缀关键词的**兜底**扫描：后缀循环只吃紧邻结尾的那一个，`MIDV-946-UC_4KD` 这种怪写法会漏；
# 这里按整个字符串再扫一遍（同样要求前后不是字母数字，避免误伤 `HDD` / `4Koma` 这类词）。
_VERSION_WORD_SCAN = re.compile(
    r"(?<![A-Za-z0-9])(4K|8K|FHD|HD|SD|VR|UC|LEAK|LTX|LXT|AICRACK|AI破解|无码破解|中字|中文字幕|字幕|无码|流出)(?![A-Za-z0-9])",
    re.I)
_ZH_SUB_ONLY = re.compile(
    r"(?<![A-Za-z0-9])(?:中字|中文字幕|-C(?![A-Za-z0-9]))", re.I)

# 扩展名（只认媒体扩展名；**不能**用 `splitext` 无脑切 —— `MIDV-946.jp` 的 `.jp` 会
# 把 `P` 这个版本字母一起吃掉，而 `.4K` 这种「点分后缀」本来就要留给后缀循环去剥）。
_MEDIA_EXT = re.compile(r"\.(iso|mp4|mkv|avi|wmv|mov|m4v|ts|rmvb|rm|flv|mpg|mpeg|strm)$", re.I)

# 站点前缀 / 域名水印：`[Thz.la]SSIS-001-C.mp4`、`hhd800.com@MIDV-946.mp4`。
_SITE_PREFIX = re.compile(r"^\s*(?:\[[^\]]{1,40}\]|\([^)]{1,40}\)|【[^】]{1,40}】)\s*")
_DOMAIN_PREFIX = re.compile(r"^[A-Za-z0-9][A-Za-z0-9.\-]{2,40}\.[A-Za-z]{2,6}[@_\-]+")

# FC2 单列一条解析路径（D12）：`PPV` 是规范键的一部分，**不能**走通用后缀循环
# ——`FC2-PPV-1234567` 的 `-PPV` 形态上就是个「分隔符 + 两字母版本号」，会被误剥。
_FC2_BODY = re.compile(r"^FC2[-_\s]*PPV?[-_\s]*(\d{3,8})$", re.I)

# 结尾的「连字符/空格 + 版本字母」由 `_VERSION_SUFFIX` 的第 4 条分支负责匹配，
# 语义（`L`=版本 / `-C`=中字 / 裸字母=略过）由 `_single_letter_tag()` 按**有没有分隔符**判定。

# 主体形态（兜底）：**数字打头**的写法（`1PONDO-123` / `1PONDO123`）。那三段 `[A-Za-z]`
# 是**硬性要求** —— 它保证这条只吃「字母数字混合」的前缀，把**纯数字串**挡在门外：
# `12598`（SNOS-380 的 Emby 实例 id）、`11311`（JAV 库 id）、`007`、`2026` 一律
# `matched=False`。认成番号就会被拿去查站点、或写进 `ProviderIds.AVHelper`（S11/S7 实测）。
_BODY_LEAD_DIGIT = re.compile(r"^(\d[A-Za-z0-9]{0,4}[A-Za-z])[-_ ]?(\d{2,7})$")
# 主体形态（首选）：**字母打头的前缀** + 数字段。前缀里那个 `\d?` 必须**懒匹配**，否则
# 「前缀吃掉一位数字」会把数字段截短：`SSIS001` 变成 `SSIS0`+`01` → 键 `SSIS01`（错），
# 正确是 `SSIS`+`001` → `SSIS1`。`DAS-123` 完全没有数字前缀，`\d?` 为空，不受影响。
_BODY_NUM = re.compile(r"^([A-Za-z]{2,8}\d??)[-_ ]?(\d{2,7})$")


def _prefix_ok(prefix: str) -> bool:
    """前缀必须是「≥2 个字母、≤1 位数字」的形态。

    真实番号前缀从不写成纯数字（那是 Emby 实例 id / 库 id），带数字的都是
    `1PONDO`（6 字母 + 1 位数字）这类形态。
    """
    text = str(prefix or "")
    letters = sum(1 for ch in text if ch.isalpha())
    digits = sum(1 for ch in text if ch.isdigit())
    return letters >= 2 and digits <= 1


def _body_ok(body: str, prefix: str, digits: str) -> bool:
    """主体形态的**有歧义时从严**判定。

    只有一种写法有歧义：**前缀与数字段之间没有分隔符，且前缀里没有数字**（`hhd800`）。
    这种「字母直接接数字」的写法里切分点完全靠猜，所以要求**前缀至少 4 个字母**
    —— `hhd800` 是域名 `hhd800.com` 剥掉 `.com@` 后的残段（3 字母，被挡），
    而真番号写成一整串时前缀都够长（`SSIS001`、`MIDV946`、`ABCDEF123`）。

    有分隔符（`IPZZ-912`）或前缀本就带数字（`1PONDO123`）时切分点是明确的，不适用这条。
    """
    prefix = str(prefix or "")
    if re.match(r"^[A-Za-z]{2,8}[-_ ]", body) or re.search(r"\d", prefix):
        return True
    return len(re.findall(r"[A-Za-z]", prefix)) >= 4


@dataclass
class ParsedNumber:
    """`parse_av_number()` 的返回：干净展示番号 + 规范键 + 版本角标。

    `display_number` 是**用户看得见的写法**（`IPZZ-912`，数字段不足 3 位补零、超过保持原样）；
    `norm_key` 是跨层匹配键（前缀 + 去前导零的整数，`IPZZ912`）；
    `version_tags` 只放「确实出现过」的键（没有版本后缀时是空字典，不是一堆 False）；
    `matched=False` 表示压根儿没解析出番号形态（调用方必须按「认不出」处理，别拿空串当键）。
    """

    raw: str = ""
    display_number: str = ""
    norm_key: str = ""
    version_tags: Dict[str, Any] = field(default_factory=dict)
    matched: bool = False


def _single_letter_tag(letter: str, sep: bool) -> str:
    """结尾的单个版本字母归哪个位：`L`→版本；分隔符后的 `C`→中字、`U`→流出、`D`→4K；裸字母→略过。

    取值依据（实测样本）：`IPOK-025L.iso` 是「L 版」（契约硬用例要 `edition="L"`）；
    `[Thz.la]SSIS-001-C.mp4` 与 `MIRD-277-C.mp4` 都是中字版（硬用例要 `is_zh_sub=True`）。
    不认识、也判不出来的裸字母（`SSIS-001X` 这种）**不猜** —— 返回空串，只把它从番号上剥掉。
    """
    text = str(letter or "").upper()
    if text == "L":
        return "edition"                        # `IPOK-025L`：L 版（契约硬用例）
    if not sep:
        return ""
    if text == "C":
        return "is_zh_sub"
    if text == "U":
        return "is_uncensored_leak"
    if text == "D":
        return "resolution"
    return ""


def _set_tag(tags: Dict[str, Any], name: str, value: Any) -> None:
    """写一个角标位（后写的不覆盖已有的非空值，同一位被两个后缀命中时以先到的为准）。"""
    if not name:
        return
    if name == "part_no":
        try:
            tags[name] = int(value)
        except (TypeError, ValueError):
            return
        return
    if tags.get(name):
        return
    tags[name] = value


def _apply_word(tags: Dict[str, Any], word: str) -> None:
    """把后缀关键词落到角标位上（媒体扩展名只用于「剥掉」，本身不是角标，所以落位时跳过）。"""
    text = str(word or "").strip().lower()
    for name in _VERSION_WORD_BOTH.get(text, ()):
        tags[name] = True
    if text in _VERSION_RES:
        _set_tag(tags, "resolution", _VERSION_RES[text])
    flag = _VERSION_WORDS.get(text)
    if flag and text not in _VERSION_MEDIA:
        _set_tag(tags, flag, True)


def _display_digits(digits: str) -> str:
    """数字段 → 展示用写法：**先转 int 再补零到 3 位**（`f"{int(digits):03d}"`）。

    ⚠️ 这是**丢数据**级别的口径，别改成「保留原始串、不足 3 位才补零」：
    真实文件名里有多余前导零（`ipzz00586_1_4K.mp4`、`MIDV-0946.mp4`），保留就会产出
    `IPZZ-00586` / `MIDV-0946` —— 拿它去 javdb 查**直接「找不到番号」**（S11 全库实测），
    而 `IPZZ-586` / `MIDV-946` 立刻命中。所以：多余的前导零一律去掉，不足 3 位才补
    （`CAWB-040`→`040`、`SSIS-001`→`001`，`IPZZ-912`→`912`，`MIDV-0946`→`946`）。
    """
    try:
        value = int(str(digits or "0"))
    except (TypeError, ValueError):
        return str(digits or "")
    return f"{value:03d}"


def _read_suffix(tail: str, tags: Dict[str, Any]) -> bool:
    """识别并记下一个被匹配到的版本后缀；返回「认得出」= 可以放心从番号上剥掉。

    **认不出就不许剥**：`136.1280x720` 里的 `.1280` 也符合「分隔符 + 数字」的形态，
    但它是分辨率的一部分，剥掉会把番号截成 `136`（认不出 → 整个解析失败）。
    所以「裸数字段」只在两种情况下算碟号：前面有分隔符（`IPZZ-912-2`），
    或者写明了 `CD`/`Part`/`Disc` 前缀（`MIDV-946-CD2`）。
    """
    text = str(tail or "").strip()
    lowered = text.lower()

    keyword = _VERSION_KEYWORD.search(text)
    if keyword:
        _apply_word(tags, keyword.group(1))
        return True

    part = _VERSION_PART.search(text)
    if part:
        _set_tag(tags, "part_no", part.group(1))
        if lowered.endswith("k"):                       # `_4K` / `_8K`：数字是画质不是碟号
            _set_tag(tags, "resolution", text.upper())
        return True

    if lowered.endswith(("4k", "8k")) and re.search(r"[-_\s]\d+[kK]$", lowered):
        _set_tag(tags, "resolution", text.upper())
        return True

    # 版本字母：`-C`（分隔符 + 单字母，中字）或 `025L` 这种**紧贴数字的裸版本号**。
    # 两种写法语义不同，所以要分别把「裸字母」与「分隔符版」各匹配一次（紧跟数字的 `5L`
    # 不算分隔符版，它由下面那条裸字母规则接住）。
    bare = re.search(r"(?<![A-Za-z0-9])([A-Za-z]{1,2})$", text)
    spaced = re.search(r"[-_\s]([A-Za-z]{1,2})$", text)
    if bare or spaced:
        if spaced:
            letter, sep = spaced.group(1), True
        else:
            letter, sep = bare.group(1), False
        name = _single_letter_tag(letter, sep)
        if name == "is_zh_sub":                         # `-C`：中字的常见简写
            tags["is_zh_sub"] = True
        elif name == "is_uncensored_leak":              # `-U`：流出（顺带中字）
            tags["is_uncensored_leak"] = True
            tags["is_zh_sub"] = True
        elif name:
            _set_tag(tags, name, letter.upper())
        return True

    digit = re.match(r"^[-_\s]+(\d)$", text)
    if digit:
        # 裸数字段**只收 1 位**：
        #   * `IPZZ-912-2` 的 `-2` 是碟号，要收；
        #   * `IPZZ-912` 的 `-912` 是番号自己，**不能**收（否则剥出个光秃秃的 `IPZZ`）；
        #   * `hhd800` 的 `-800` 是站点域名残段（`hhd800.com` 剥掉 `.com@` 之后剩的），
        #     收了就会把尾巴当碟号、把前缀剥成 `HHD` → 产出假番号。
        # 三者的区别只在位数，所以这条卡在 1 位最安全（2 位以上的碟号写 `CD2`/`Part2`）。
        _set_tag(tags, "part_no", digit.group(1))
        return True

    if re.match(r"^(?:CD|PART|DISC)\d{1,2}$", text, re.I):
        _set_tag(tags, "part_no", re.sub(r"\D", "", text))
        return True
    return False


def _strip_suffixes(text: str) -> Tuple[str, Dict[str, Any]]:
    """循环剥版本后缀，返回 `(主体, 角标)`（顺序与理由见 `_VERSION_SUFFIX` 的注释）。

    两道刹车，都是为了「宁可解析得保守，也不要截出一个错的番号」：

    - 只剥 `_read_suffix()` 认得出的那一层；认不出就停手，整串留给主体形态去匹配；
    - 剥完必须还**剩得下主体**（≥3 字符）：`SNOS-380` 的 `-380` 形态上完全符合「分隔符+数字」，
      没有这道闸就会把番号自己当后缀剥掉，出来一个光秃秃的 `SNOS`。
    """
    tags: Dict[str, Any] = {}
    body = text
    for _ in range(12):                     # 上限防病态输入打转；正常至多叠两三层
        stripped = body.rstrip("-_ .·")
        suffix = _VERSION_SUFFIX.search(stripped)
        if not suffix:
            if stripped == body:
                break
            body = stripped
            continue
        head = stripped[:suffix.start()].rstrip("-_ .·")
        # 剩下的必须是**还带数字的番号主体**：`SNOS-380` 的 `-380` 形态上完全符合
        # 「分隔符+数字」，没有这道闸就会把番号自己当后缀剥掉，出来一个光秃秃的 `SNOS`。
        if len(head) < 3 or not re.search(r"\d", head):
            body = stripped
            break
        if not _read_suffix(suffix.group(0), tags):
            body = stripped                 # 认不出 → 不再往下剥，交给主体形态
            break
        body = head
    return body, tags


def _normalize_tags(tags: Dict[str, Any]) -> Dict[str, Any]:
    """补全角标（`UC` 必然是中字+流出；单/双字母后缀也判一次），键值按契约 §3.1 固定形状。"""
    out: Dict[str, Any] = {}
    out["is_zh_sub"] = bool(tags.get("is_zh_sub"))
    out["is_uncensored_leak"] = bool(tags.get("is_uncensored_leak"))
    out["is_ai_uncensored"] = bool(tags.get("is_ai_uncensored"))
    out["resolution"] = str(tags.get("resolution") or "")
    part = tags.get("part_no")
    out["part_no"] = int(part) if str(part or "").strip().isdigit() else 0
    out["edition"] = str(tags.get("edition") or "")
    out["is_iso"] = bool(tags.get("is_iso"))
    out["is_vr"] = bool(tags.get("is_vr"))
    return out


def _has_tags(tags: Dict[str, Any]) -> bool:
    """角标里有没有「实测出现过」的东西（空字典 = 干净裸番号，用例 `test_plain` 这么断言）。"""
    return any(bool(value) for value in (tags or {}).values())


def _part_from_parent(parent: Any) -> str:
    """父目录里的分集号：整段必须是 `CDn` / `PARTn` / `DISCn`（去括号后）才算，回字符串。

    整段相等是硬要求：`CD备份`、`CD2 合集` 这类目录名不许被当成"第 2 碟"。
    """
    segment = str(parent or "").strip().strip("[]【】()（）").strip()
    if not segment:
        return ""
    whole = re.fullmatch(r"(?:CD|PART|DISC)\s*(\d{1,2})", segment, re.I)
    if not whole:
        return ""
    value = int(whole.group(1))
    return str(value) if value >= 1 else ""


def parse_av_number(raw_text: Any, *, parent: Any = "") -> ParsedNumber:
    """从文件名 / 路径 / 标题 / 台账番号里解析出规范番号与版本角标（契约 §3.1 + v4.1 §5.1）。

    三步走（每一步都为了消化真实世界里的一种写法）：

    1. **预处理**：统一分隔符 → 去掉路径、站点前缀（`[Thz.la]`）、域名水印（`hhd800.com@`）
       → 切掉媒体扩展名（`.iso` 记为 `is_iso`）；
    2. **循环剥版本后缀**：`-UC_4K`、` 中字`、`-CD2`、`.iso` 的 `L` 版……一个循环剥一层，
       直到剥不动为止（**不是**只剥一个后缀 —— 真实样本 `SONE-561-UC_4K.mp4` 要同时得到
       中字/流出/4K 三个角标）；
    3. **生成两个键**：`display_number`（前缀 + `-` + 数字段，不足 3 位补零、超过保持原样）与
       `norm_key`（前缀 + 去前导零的整数）。

    `parent`（0.8.0 / P1-6）是**直接父目录名**：文件名里没有分集标记时看它（`.../CD2/MIDV-946.mkv`
    → `part_no=2`）。下载工具常把多碟归进 `CD1/`、`CD2/`，文件本身不带标记 —— 不认这一步，
    同一部片的两个碟会被当成同一集（`part_no` 恒 0）。**文件名里的标记优先**。

    FC2 按其规范形态单独处理（D12）：`FC2-PPV-1234567` / `FC2PPV1234567` 两种写法都归到
    **`FC2PPV{int}`**（保留 `PPV` 段 —— 线上台账与 MetaTube 的 ProviderIds 都是这个口径）。

    认不出番号形态时返回 `matched=False` 的空结果：**绝不**把「翻译说明」这类文本的
    字符残渣当番号（宁可什么都不显示，也不要猜成另一部片）。
    """
    raw = "" if raw_text is None else str(raw_text)
    parsed = ParsedNumber(raw=raw)
    parent_part = _part_from_parent(parent)
    text = raw.strip().replace("\\", "/")
    if not text:
        return parsed

    tags: Dict[str, Any] = {}
    text = text.rsplit("/", 1)[-1]              # 去掉路径，只留文件名
    while True:                                 # 循环剥前缀/水印（可能叠着写）
        before = text
        text = _SITE_PREFIX.sub("", text)
        text = _DOMAIN_PREFIX.sub("", text)
        text = text.strip()
        if text == before:
            break
    ext = _MEDIA_EXT.search(text)
    if ext:
        text = text[:ext.start()]
        if ext.group(1).lower() == "iso":
            tags["is_iso"] = True
    text = text.strip()
    if not text:
        return parsed

    # FC2 先行（D12）：`FC2-PPV-1234567` / `FC2PPV1234567` / `FC2PPV 1234567` 三种写法
    # 都归到 `FC2PPV{int}`（**保留 PPV 段** —— 线上台账与 MetaTube ProviderIds 都是它）。
    # 必须在通用后缀循环**之前**判定，否则 `-PPV` 会被当成版本号剥掉。
    fc2 = _FC2_BODY.match(text)
    if fc2:
        digits = fc2.group(1)
        parsed.display_number = f"FC2-PPV-{int(digits)}"
        parsed.norm_key = f"FC2PPV{int(digits)}"
        parsed.matched = True
        for word in _VERSION_WORD_SCAN.findall(text):
            _apply_word(tags, word)
        if parent_part and not tags.get("part_no"):
            _set_tag(tags, "part_no", parent_part)      # 文件名没写分集 → 看直接父目录
        parsed.version_tags = _normalize_tags(tags) if _has_tags(tags) else {}
        return parsed

    body, suffix_tags = _strip_suffixes(text)
    for name, value in suffix_tags.items():
        _set_tag(tags, name, value)
    body = body.strip(" -_.")
    if not body:
        return parsed

    # 四种主体形态，按可信度依次试；**四种都要求前缀里有 ≥2 个字母**。
    # 最后一条是硬约束：纯数字串（`12598` = Emby 实例 id、`11311` = 库 id）**绝不许**被当番号
    # —— 认成番号就会被拿去查站点、或写进 `ProviderIds.AVHelper`（S11/S7 实测的真实后果）。
    prefix, digits = "", ""
    mixed = re.match(r"^([A-Za-z]{2,8}\d?)(\d{1,6})(\d)(4K|8K)$", body, re.I)
    if mixed:
        # 老台账键把「分辨率」直接贴在数字段上（旧口径剥剩的 `IPZZ58624K`）：末尾那个 `4`
        # 到底属于番号还是属于 `4K`，字面上**判不出来**，所以两个都留着 ——
        # `norm_key` 用全部数字（`IPZZ5862`），`display_number` 少一位（`IPZZ-586`）。
        # 宁可显示得怪一点，也不要悄悄抹掉一位数字（那等于换了一部片）。
        prefix = mixed.group(1).upper()
        _set_tag(tags, "resolution", mixed.group(4).upper())
        parsed.display_number = f"{prefix}-{_display_digits(mixed.group(2))}"
        parsed.norm_key = f"{prefix}{int(mixed.group(2) + mixed.group(3))}"
    else:
        hit = _BODY_NUM.match(body) or _BODY_LEAD_DIGIT.match(body)
        if (not hit or not _prefix_ok(hit.group(1))
                or not _body_ok(body, hit.group(1), hit.group(2))):
            return parsed
        prefix, digits = hit.group(1).upper(), hit.group(2)
        parsed.display_number = f"{prefix}-{_display_digits(digits)}"
        parsed.norm_key = f"{prefix}{int(digits)}"

    # 角标兜底扫描：只认「前后不是字母数字」的词，避免把 `HDD`、`4Koma` 这种词误判成角标。
    for word in _VERSION_WORD_SCAN.findall(text):
        _apply_word(tags, word)
    if "中字" in text or _ZH_SUB_ONLY.search(text):
        tags["is_zh_sub"] = True
    if parent_part and not tags.get("part_no"):
        _set_tag(tags, "part_no", parent_part)          # 文件名没写分集 → 看直接父目录
    parsed.matched = True
    parsed.version_tags = _normalize_tags(tags) if _has_tags(tags) else {}
    return parsed


def canon_key(text: Any) -> str:
    """跨层匹配用的**规范键**（契约 D1）：能解析出番号就用 `parse_av_number().norm_key`，
    解析不出退回旧口径 `norm_key()`，**绝不返回空串**（调用方拿它当查询键）。

    新层（元数据 / 库索引 / 台账对账）一律用它；`downloads`/`known` 的历史键仍是 `norm_key()`，
    两层靠 `EmbyLibrary._item_keys()` 的「两套键都留」搭桥。
    """
    parsed = parse_av_number(text)
    if parsed.matched and parsed.norm_key:
        return parsed.norm_key
    return norm_key(text)


# 种名里番号只出现在**开头那一段**：`SNIS-896-LTX 国民的アイドル…`。
# 用「字母数字 + 连字符/下划线」拼出的首个词做候选，空格与日文/中文一律截断 ——
# 放开空格会让 `Ocean Taylor OnlyFans Pack` 整句进解析器，普通英文词就有机会被拼成伪番号。
_TITLE_TOKEN = re.compile(r"^[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*")
# FC2 在种名里可能不排在最前（`[无码]FC2-PPV-1234567 …`），先全文找一遍。
_TITLE_FC2 = re.compile(r"FC2[-_ ]*PPV?[-_ ]*(\d{3,8})", re.I)
# 标题分辨率用于台账展示，AI 与字幕证据和 PT 广场共用。
_TITLE_4K = re.compile(r"(?<![A-Za-z0-9])(?:2160P|4K|UHD)(?![A-Za-z0-9])", re.I)
_TITLE_1080 = re.compile(r"(?<![A-Za-z0-9])(?:1080P|FHD)(?![A-Za-z0-9])", re.I)


def extract_av_from_title(title: Any, subtitle: Any = "") -> ParsedNumber:
    """从 PT 种名（标题 + 副标题）解析番号与版本角标。

    与 `parse_av_number()` 的分工：那个吃**文件名**（整串都是番号），这个吃**种名**——
    番号只占开头一段，后面跟着日文片名、演员表、水印与标签。做法是剥掉站点前缀与域名水印后
    取首个「字母数字 + 连字符」词送进 `parse_av_number()` 校验，认不出就回 `matched=False`。

    `subtitle` 只参与角标扫描（站点发布者常把 `LTX模型破解`、`无水印`、`中字` 写在副标题里），
    **不参与番号定位**：副标题里出现的另一部片的番号会把卡片挂到错的片子上。
    """
    raw_title = str(title or "").strip()
    parsed = ParsedNumber(raw=raw_title)
    if not raw_title:
        return parsed

    text = raw_title
    while True:                             # 循环剥站点前缀 / 域名水印（可能叠着写）
        before = text
        text = _SITE_PREFIX.sub("", text).strip()
        text = _DOMAIN_PREFIX.sub("", text).strip()
        if text == before:
            break

    fc2 = _TITLE_FC2.search(text)
    if fc2:
        parsed = parse_av_number(fc2.group(0))
    else:
        token = _TITLE_TOKEN.match(text)
        if token:
            parsed = parse_av_number(token.group(0))
    if not (parsed.matched and parsed.norm_key):
        # 合集包（`Ocean Taylor OnlyFans Pack`、`JAV Stocking Collection`）走到这里：
        # 宁可整条跳过，也不截普通英文单词拼一个不存在的番号。
        return ParsedNumber(raw=raw_title)

    tags = dict(parsed.version_tags or {})
    tags.update(title_version_tags(raw_title, subtitle))
    parsed.version_tags = _normalize_tags(tags) if _has_tags(tags) else {}
    return parsed


def title_version_tags(title: Any, subtitle: Any = "") -> Dict[str, Any]:
    """种名（标题 + 副标题）里的版本特征 → `{resolution, is_ai_uncensored, is_zh_sub}`，与番号是否解析成功无关。

    `extract_av_from_title()` 只在番号认出来时才把角标挂上去；而下载队列 / 台账那边要在
    **没有番号对象**的种名上单独读版本（`tasks.version_summary_of()`），所以把扫描本身抽成
    这一个公开函数，两处共用同一套正则，别各写一份。
    """
    scan = f"{str(title or '').strip()} {str(subtitle or '').strip()}"
    tags: Dict[str, Any] = {}
    evidence = versioning.identify(scan)
    if evidence["crackType"] == "ai":
        tags["is_ai_uncensored"] = True
    if evidence["subtitle"] == "yes":
        tags["is_zh_sub"] = True
    if _TITLE_4K.search(scan):
        tags["resolution"] = "4K"
    elif _TITLE_1080.search(scan):
        tags["resolution"] = "1080P"
    return tags


def norm_key(text: Any) -> str:
    """番号归一化：去掉非字母数字、统一大写，并抹掉数字段的前导零。

    `MIDV-946` / `midv00946` / `MIDV-946-UC` → `MIDV946UC`；`FC2-PPV-1234567` → `FC2PPV1234567`。
    javdb 的番号与 Emby 里的文件名、MetaTube 刮削 id 写法各不相同，必须先归一化再比。

    ⚠️ 后**缀**（`-UC` 这种）不会被丢掉 —— 只抹数字段的前导零（原 docstring 写成 `MIDV946` 是错的，
    2026-10-11 由前端那条线实测指出；台账主键、`_download_keys()` 与前端 `downloadHistory.normKey()`
    都按这个"保留后缀"的口径对齐）。
    """
    raw = re.sub(r"[^0-9A-Za-z]", "", str(text or "")).upper()
    if not raw:
        return ""
    return re.sub(r"0*(\d+)", lambda m: str(int(m.group(1))), raw)


# 归一化番号键 → 展示番号（`IPZZ961` → `IPZZ-961`、`FC2PPV1234567` → `FC2-PPV-1234567`）。
# 设计稿给的是 `^([A-Z]{2,6}\d?)(\d{2,7})$`，但那个 `\d?` 贪婪，会把数字段的第一位抢进前缀：
# `IPZZ961` 切成 `IPZZ9` + `61`（`MIDV946` → `MIDV9-46`）——只有数字段正好 2 位时才靠回溯碰对。
# 去掉 `\d?` 后**能匹配的键集合完全不变**，只是切分点回到设计文档 §2 自己举的例子（`IPZZ-961`）。
_DISPLAY_NUM = re.compile(r"^([A-Z]{2,6})(\d{2,7})$")
_DISPLAY_FC2 = re.compile(r"^FC2PPV(\d+)$")


def display_number(key: Any) -> str:
    """归一化番号键 → 展示用番号（`IPZZ961` → `IPZZ-961`、`FC2PPV1234567` → `FC2-PPV-1234567`）。

    只用于「Emby 索引里只有文件名与 MetaTube 刮削 id（归一化后是 `IPZZ961` 这种无连字符写法）」
    的场合。拼不出来（`SSIS1` 数字段只有一位、`1PONDO123` 前置数字）就**原样返回键** ——
    宁可显示得怪一点，也不要猜成另一个番号（猜错会让人以为这是另一部片）。

    2026-10-12 从 `__init__.py` 搬到这里：与 `norm_key()` 是同一套番号口径的两半，
    放一处才不会漂；顺带让「Emby 库 → 界面行」（`library_rows()`）能脱离宿主单测。
    """
    text = str(key or "").strip().upper()
    fc2 = _DISPLAY_FC2.match(text)
    if fc2:
        return f"FC2-PPV-{fc2.group(1)}"
    plain = _DISPLAY_NUM.match(text)
    if plain:
        return f"{plain.group(1)}-{plain.group(2)}"
    return str(key or "")


def shown_number(key: Any, name: Any = "") -> str:
    """展示番号：**优先用库条目 Name 开头那一段原始写法**，退回 `display_number(key)`。

    为什么需要它：`norm_key()` 会抹掉数字段的前导零（`CAWB-040` → `CAWB40`），从键反推展示番号
    就成了 `CAWB-40` —— 与用户在 Emby / javdb 上看到的写法对不上（真机 109 条里 31 条如此）。
    Emby 条目的 `Name` 是 MetaTube 刮削写进去的原始番号写法，最权威。

    但只用它与键**归一化后相等**的那一种（`norm_key(lead) == key`）：对不上宁可按老规则显示，
    也不猜 —— 猜错会让人以为这是另一部片（`display_number()` 的注释里说过同一条纪律）。
    """
    lead = _LEAD.match(str(name or ""))
    if lead:
        candidate = lead.group(1).strip()
        if candidate and norm_key(candidate) == str(key or ""):
            return candidate
    return display_number(key)


def key_rank(key: str) -> Tuple[int, int, str]:
    """归一化番号键的「干净程度」排序键（小者优先），用于给一部片挑主键。

    同一部片在 Emby 里会有多个键：`SNOS192`（文件名/刮削 id 的基础号）与 `SNOS192C`（中字版）、
    `IPZZ8224K`（4K 版）。一部片只能显示一个番号，挑哪个？规则：

    1. **能拼出规范番号**的优先（`IPZZ961` 能拼成 `IPZZ-961`，`SNOS192C` 拼不出）；
    2. 其次**短**的优先（基础号比带后缀的短）；
    3. 最后按字典序，保证同一份索引每次挑出同一个键（列表与台账才不会今天一个明天一个）。
    """
    text = str(key or "")
    canonical = 0 if (_DISPLAY_NUM.match(text.upper()) or _DISPLAY_FC2.match(text.upper())) else 1
    return (canonical, len(text), text)


def best_keys(index: Dict[str, Dict[str, Any]]) -> Dict[str, str]:
    """库索引 → `条目 id → 主键`（同一部片的多个键在这里收敛成一个）。

    键的顺序就是**索引的顺序**（`_build()` 按 Emby 的 `DateCreated` 倒序抓，所以是入库时间新→旧），
    调用方据此得到"最近入库的排在前面"，不必自己排序。
    """
    best: Dict[str, str] = {}
    for key, entry in (index or {}).items():
        if not isinstance(entry, dict):
            continue
        item_id = str(entry.get("id") or "") or key
        current = best.get(item_id)
        if current is None or key_rank(key) < key_rank(current):
            best[item_id] = key
    return best


def _label_lookup(table: Dict[str, str], candidates: Tuple[str, str, str]) -> str:
    """三种写法依次试：Name 原始番号 → 从键反推的展示番号 → 归一化键。

    做成模块函数而不是 `library_rows()` 里的闭包：闭包对循环变量是**晚绑定**的（B023），
    哪天有人把调用挪到循环外，就会静默拿到最后一条的番号。
    """
    for candidate in candidates:
        hit = str(table.get(candidate) or "")
        if hit:
            return hit
    return ""


# 视频流宽高阈值（Emby `MediaStreams` 里 Type == "Video" 的那一条）：
# 3600×2000 以上按 4K 认（3840×2160 与 4096×2160 都在内），1800×1000 以上按 1080P。
_RES_4K_W, _RES_4K_H = 3600, 2000
_RES_1080_W, _RES_1080_H = 1800, 1000
_RES_720_W = 1200
# 文件名里解析出的 resolution 写法（`parse_av_number().version_tags`）→ 统一档位
_RES_ALIAS = {"4k": "4K", "8k": "4K", "fhd": "1080P", "hd": "720P", "sd": ""}


def _res_label(text: Any) -> str:
    """档位写法归一（`4K` / `2160p` / `FHD` 都收），认不出返回空串。"""
    return _RES_ALIAS.get(str(text or "").strip().lower(), "")


def _stream_resolution(source: Dict[str, Any]) -> str:
    """从一条 `MediaSources` 的视频流读真实分辨率档位；读不出返回空串。"""
    streams = source.get("MediaStreams") if isinstance(source.get("MediaStreams"), list) else []
    for stream in streams:
        if not isinstance(stream, dict) or str(stream.get("Type") or "") != "Video":
            continue
        try:
            width = int(stream.get("Width") or 0)
        except (TypeError, ValueError):
            width = 0
        try:
            height = int(stream.get("Height") or 0)
        except (TypeError, ValueError):
            height = 0
        if width >= _RES_4K_W or height >= _RES_4K_H:
            return "4K"
        if width >= _RES_1080_W or height >= _RES_1080_H:
            return "1080P"
        if width >= _RES_720_W:
            return "720P"
        # 流里写了分辨率但没到 720P 的阈值（如 640×480）：仍按「已知但不是高清」处理，
        # 直接返回空串，交给文件名兜底，别凭 DisplayTitle 猜。
        break
    return ""


def extract_item_versions(item: Dict[str, Any]) -> List[Dict[str, Any]]:
    """一条 Emby 条目 → 库内版本画像数组（`MediaSources` 每条一个版本）。

    多版本合并过的条目在 Emby 里是一个 `ItemId` 带多条 `MediaSources`，每条各有自己的
    `Path` 与视频流；`MediaSources` 缺失时用顶层 `Path` 构造单元素列表，保证老条目也有画像。
    """
    if not isinstance(item, dict):
        return []
    name_top = str(item.get("Name") or "")
    sources = item.get("MediaSources") if isinstance(item.get("MediaSources"), list) else []
    if not sources:
        sources = [{"Path": item.get("Path") or "", "Name": name_top}]
    out: List[Dict[str, Any]] = []
    for index, source in enumerate(sources):
        if not isinstance(source, dict):
            continue
        single = len(sources) == 1
        path = str(source.get("Path") or (item.get("Path") if single else "") or "")
        name = str(source.get("Name") or (name_top if single else ""))
        streams = source.get("MediaStreams") or (item.get("MediaStreams") if single else []) or []
        tracks = [s for s in streams if isinstance(s, dict)]
        res = _stream_resolution(source)
        if not res:
            parsed = parse_av_number(path or name)
            res = _res_label((parsed.version_tags or {}).get("resolution"))
        # 同一条目可能包含多个版本，共用标题或路径不能证明每个源的版本。
        filename = path.replace("\\", "/").rsplit("/", 1)[-1]
        text = " ".join(dict.fromkeys([filename, name, name_top if single else ""]))
        evidence = versioning.identify(text, local=True)
        out.append({
            "itemId": str(item.get("Id") or ""),
            "sourceId": str(source.get("Id") or index),
            "name": name,
            "path": path,
            "res": res,
            "version": evidence,
            "streamsKnown": any(s.get("Type") == "Video" for s in tracks),
            "subtitleTracks": sorted({"external" if s.get("IsExternal") else "embedded"
                                      for s in tracks if s.get("Type") == "Subtitle"}),
            "cnsub": evidence["subtitle"] == "yes",
            "aiUncensored": evidence["crackType"] == "ai",
            "uncensored": evidence["uncensored"],
        })
    return out


def version_summary(versions: List[Dict[str, Any]]) -> str:
    return versioning.summary([row for row in (versions or []) if isinstance(row, dict)])


def compare_upgrade(lib_entry: Optional[Dict[str, Any]], cand: Dict[str, Any]) -> str:
    """兼容只读取升级提示的调用方。"""
    return versioning.compare(lib_entry, cand or {})["label"]


def confirmed_number(entry: Dict[str, Any]) -> str:
    file_number = parse_av_number(_file_stem(entry.get("path") or ""))
    if file_number.matched:
        title = extract_av_from_title(entry.get("name"))
        if title.matched and title.norm_key == file_number.norm_key:
            return title.display_number
    return ""


def library_rows(index: Dict[str, Dict[str, Any]],
                 thumbs: Optional[Dict[str, str]] = None,
                 actors: Optional[Dict[str, str]] = None) -> List[Dict[str, Any]]:
    """Emby 库索引 → 界面卡片行（`/library` 的 `items[]`，契约 §4）。

    纯函数（不发请求、不碰库），输入是 `EmbyLibrary.index()` 那份「归一化番号 → 条目」：

    - 一部片一行：先按条目 id 归并（`best_keys()`），否则同一部片会按刮削 id / 文件名 / 标题
      列成好几行（本机实测按键展开 148 个 vs 库里 109 条）；
    - `number` 是 `shown_number(主键, Name)`（优先用 Name 里的原始番号写法，见它的说明）；
      `title` / `path` / `url` 取 Emby 条目的 Name/Path/URL；
    - `thumb` / `actor` 由调用方从**本地索引**查好传进来（`thumbs` / `actors` 的键允许同时给
      「展示番号」「Name 里的原始番号」「归一化键」几种写法，几个都试）—— 这里不发网络请求，也不读缓存文件；
    - `id` 故意留空：契约里 `movie.id` 是 **javdb 内部 id**（详情抽屉回传给 `/detail` 省一次解析），
      这里手上只有 Emby 的条目 id，塞进去会让 `/detail` 去 javdb 找一个不存在的 id；
    - `addedAt` 是入库时间（Emby 的 `DateCreated` → 本地时间写法），解析不出来是空串，
      界面自己决定要不要画那一行。
    """
    thumbs = thumbs or {}
    actors = actors or {}
    rows: List[Dict[str, Any]] = []
    for item_id, key in best_keys(index).items():
        entry = index.get(key) or {}
        shown = shown_number(key, entry.get("name"))
        # 短的刮削站点 ID 也可能长得像番号。只有标题与文件名相互印证时才纠正它。
        confirmed = confirmed_number(entry)
        if confirmed and canon_key(shown) != canon_key(confirmed):
            shown = confirmed
        fallback = display_number(key)

        rows.append({
            "number": shown,
            "title": str(entry.get("name") or ""),
            # 库列表里没有 javdb 的发行日 / 时长 / 磁力（那要先抓一遍详情），一律留空，
            # 由卡片按"库卡片"的样子渲染（`NumCard` 的 `mode="library"`）。
            "cover": "",
            "thumb": _label_lookup(thumbs, (shown, fallback, key)),
            "date": "",
            "duration": 0,
            "cnsub": False,
            "uncensored": False,
            "magnets": 0,
            "maker": "",
            "score": "",
            "actor": _label_lookup(actors, (shown, fallback, key)),
            "actor_avatar": "",
            "id": "",
            "lib": {
                "id": item_id,
                "name": str(entry.get("name") or ""),
                "path": str(entry.get("path") or ""),
                "url": str(entry.get("url") or ""),
                # 库内版本画像（`4K · AI破解 · 中字`）：库页与详情抽屉直接显示，
                # 不必跳去 Emby 就能判断现有文件是不是 LTX / 4K / 中字。
                "versionSummary": str(entry.get("versionSummary") or ""),
                "versions": list(entry.get("versions") or []),
                "itemIds": list(entry.get("item_ids") or []),
            },
            "addedAt": emby_time_text(entry.get("created")),
        })
    # 同一媒体源可能同时出现在合并后的主番号和独立的刮削 ID 下。
    # 让版本最全的卡片先认领，最终仍按原来的入库时间排列。没有媒体源的老记录原样保留。
    claimed = set()
    for row in sorted(rows, key=lambda r: len(r["lib"]["versions"]), reverse=True):
        lib = row["lib"]
        if not lib["versions"]:
            continue
        keep = []
        for source in lib["versions"]:
            identity = (source.get("itemId") or lib["id"], source.get("sourceId") or source.get("path"))
            if identity[1] and identity in claimed:
                continue
            claimed.add(identity)
            keep.append(source)
        if len(keep) != len(lib["versions"]):
            lib["versions"] = keep
            lib["versionSummary"] = version_summary(keep)
            lib["itemIds"] = list(dict.fromkeys(v.get("itemId") or lib["id"] for v in keep))
            if not keep:
                row["lib"] = None
    return [row for row in rows if row["lib"]]


def memory_rows(index: Dict[str, Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Emby 库索引 → 影片记忆快照行（`store.memory_sync_emby()` 的入参）。

    纯函数。一部片一行（按条目 id 归并，`best_keys()`），每行给 `number`（展示番号）、`title`
    （Emby 条目名）、`versionSummary`（库内版本画像）。索引里没有演员 / 封面，这两项由记忆表
    自己已有的值或后续插件下载来补 —— 空串不覆盖，所以不会把权威值顶掉。
    """
    rows: List[Dict[str, Any]] = []
    for _item_id, key in best_keys(index or {}).items():
        entry = index.get(key) or {}
        rows.append({
            "number": shown_number(key, entry.get("name")),
            "title": str(entry.get("name") or ""),
            "versionSummary": str(entry.get("versionSummary") or ""),
            "created": str(entry.get("created") or ""),
        })
    return rows


def emby_time_text(value: Any) -> str:
    """Emby 的 `DateCreated`（UTC ISO，如 `2026-10-05T04:34:56.0000000Z`）→ 本地 `YYYY-MM-DD HH:MM:SS`。

    解析不出来返回空串：界面上空值显示「—」，总好过拿"列表生成当天"冒充入库时间。
    Emby 的小数位是 7 位（Python 3.11 的 `fromisoformat` 只吃 1–6 位），先截到 6 位；
    `Z` 结尾按 UTC 处理再转本地时区（插件与 Emby 同机，两个时区通常一致，但不假设）。
    """
    text = str(value or "").strip()
    if not text:
        return ""
    text = re.sub(r"(\.\d{6})\d+", r"\1", text)
    try:
        stamp = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return ""
    if stamp.tzinfo is not None:
        stamp = stamp.astimezone()
    return stamp.strftime("%Y-%m-%d %H:%M:%S")


def mp_media_server_conf(preferred_type: str = "auto") -> Tuple[str, str, str]:
    """从 MoviePilot 媒体服务器配置里取一台可用的服务器，返回 `(类型, host, apikey)`。

    :param preferred_type: `emby` / `jellyfin` 只匹配对应类型；`auto`（或空）按配置顺序
        取第一个有 host 与 apikey 的 Emby / Jellyfin，并返回它**实际的**类型。

    显式 `enabled == False` 的项跳过（字段缺失当启用：老版本宿主没这个字段）；
    取不到返回三个空串，调用方按「没有媒体库」处理。
    """
    want = normalize_server_type(preferred_type)
    try:
        from app.sdk.services import MediaServerHelper

        configs = MediaServerHelper().get_configs() or {}
    except Exception as error:
        logger.error(f"AVHelper 读取 MoviePilot 媒体服务器配置失败：{error}")
        return "", "", ""
    rows = list(configs.values()) if isinstance(configs, dict) else list(configs or [])
    for conf in rows:
        if getattr(conf, "enabled", None) is False:
            continue
        kind = str(getattr(conf, "type", "") or "").strip().lower()
        if kind not in ("emby", "jellyfin"):
            continue
        if want in ("emby", "jellyfin") and kind != want:
            continue
        cfg = getattr(conf, "config", None) or {}
        if not isinstance(cfg, dict):
            cfg = {}
        host = str(cfg.get("host") or "").strip()
        apikey = str(cfg.get("apikey") or "").strip()
        if host and apikey:
            return kind, host, apikey
    return "", "", ""


def mp_emby_conf() -> Tuple[str, str]:
    """从 MoviePilot 媒体服务器配置里取第一个已启用的 Emby（host, apikey）。

    保留两元组签名是为了兼容既有调用方与存量单测；新代码请用 `mp_media_server_conf()`
    （它还能认 Jellyfin，并多给一个实际类型）。
    """
    _kind, host, apikey = mp_media_server_conf("emby")
    return host, apikey


#: `library_filter` 的分隔符：半角/全角逗号、顿号、分号、换行
_FILTER_SPLIT = re.compile(r"[,，、;；\n\r]+")


def library_filter_terms(library_filter: Any) -> List[str]:
    """把用户填的库筛选串拆成词条清单（去空白、去空项、保序）。"""
    text = str(library_filter or "")
    return [item.strip() for item in _FILTER_SPLIT.split(text) if item.strip()]


def _norm_path(text: Any) -> str:
    """路径比较用的归一：统一 `/`、去尾 `/`、小写（Windows 风格反斜杠也认）。"""
    value = str(text or "").strip().replace("\\", "/")
    while len(value) > 1 and value.endswith("/"):
        value = value[:-1]
    return value.lower()


def _folder_locations(folder: Dict[str, Any]) -> List[str]:
    """一个媒体库的目录路径清单（去重保序）。

    Emby 放在 `Locations`；Jellyfin 有些版本只填 `LibraryOptions.PathInfos`（每个元素是
    `{"Path": …}` 或 `{"NetworkPath": …}`）。两边都收，取不到就是空表。
    """
    out: List[str] = []
    for value in (folder.get("Locations") or []):
        text = str(value or "").strip()
        if text and text not in out:
            out.append(text)
    options = folder.get("LibraryOptions") or {}
    for info in (options.get("PathInfos") or []) if isinstance(options, dict) else []:
        if not isinstance(info, dict):
            continue
        text = str(info.get("NetworkPath") or info.get("Path") or "").strip()
        if text and text not in out:
            out.append(text)
    return out


def _folder_id(folder: Dict[str, Any]) -> str:
    """媒体库标识：Emby 叫 `ItemId`，Jellyfin 叫 `Id`（有些版本两个都不给）。"""
    return str(folder.get("ItemId") or folder.get("Id") or "").strip()


def _folder_matches(folder: Dict[str, Any], terms: List[str]) -> bool:
    """媒体库是否命中任一筛选词条（库标识 / 库名精确相等，或目录路径相等 / 是目录前缀）。"""
    ident = _folder_id(folder).lower()
    name = str(folder.get("Name") or "").strip().lower()
    locations = [_norm_path(item) for item in _folder_locations(folder)]
    for term in terms:
        needle = str(term or "").strip().lower()
        if not needle:
            continue
        if ident and needle == ident:
            return True
        if name and needle == name:
            return True
        path_like = ("/" in needle) or ("\\" in needle)
        norm_needle = _norm_path(needle)
        for location in locations:
            if not location or not norm_needle:
                continue
            if norm_needle == location:
                return True
            if path_like and location.startswith(norm_needle + "/"):
                return True
    return False


def pick_libraries(folders: List[Dict[str, Any]],
                   library_filter: Any = "") -> List[Dict[str, Any]]:
    """挑要索引的媒体库。

    **没有筛选词条**时完全沿用旧口径：优先 JAV 类库（名字或路径命中），没有才退回全部
    「电影」库。

    **填了筛选词条**时只保留命中的库（库标识 / 库名精确相等，或目录路径相等 / 前缀，
    见 `_folder_matches()`）；一个都没命中就返回空表并记日志 —— **绝不**退回全部电影库，
    否则用户的筛选就等于没生效。
    """
    rows = [item for item in (folders or []) if isinstance(item, dict)]
    terms = library_filter_terms(library_filter)
    if not terms:
        jav = [item for item in rows if _looks_jav(item)]
        if jav:
            return jav
        return [item for item in rows if str(item.get("CollectionType") or "") == "movies"]
    picked = [item for item in rows if _folder_matches(item, terms)]
    if not picked:
        logger.info("AVHelper 媒体库筛选没命中任何库（不退回全部电影库）："
                    f"{library_filter_terms(library_filter)}")
    return picked


def _looks_jav(folder: Dict[str, Any]) -> bool:
    """库名或库路径是否像 JAV 库。"""
    text = " ".join([str(folder.get("Name") or "")]
                    + [str(x) for x in _folder_locations(folder)])
    return bool(_JAV_HINT.search(text))


def _file_stem(path: str) -> str:
    """取文件名的去扩展名部分（路径可能是 Windows 反斜杠写法）。"""
    stem = str(path or "").replace("\\", "/").rsplit("/", 1)[-1]
    dot = stem.rfind(".")
    return stem[:dot] if dot > 0 else stem


def _text_keys(text: str) -> List[str]:
    """从一段文本（文件名 / 标题）里抽出可能的番号键。"""
    if not text:
        return []
    keys: List[str] = []
    fc2 = _FC2.search(text)
    if fc2:
        keys.append(norm_key("FC2PPV" + fc2.group(1)))
    lead = _LEAD.match(text)
    if lead:
        keys.append(norm_key(lead.group(1)))
    if len(text) <= 16:            # 短名整体也当候选（如「SSIS001」「ipx-001」）
        keys.append(norm_key(text))
    return keys


def _item_keys(item: Dict[str, Any]) -> List[str]:
    """一条 Emby 条目的全部候选番号键（去重保序，**两套口径都留**）。

    `IPZZ-912-UC.mp4` 这条路径会同时产出两个键，它们是同一部片的两种写法：

    - 旧口径 `norm_key()` → `IPZZ912UC`（保留后缀；`downloads`/`known` 台账与前端
      `downloadHistory.normKey()` 都按它对齐，**不能**丢）；
    - 新口径 `canon_key()` → `IPZZ912`（干净号；v4 刮削层的 `media_item.key` 用它）。

    两个都留在同一个索引里，`lookup()` 就能任一种写法命中同一部片；`best_keys()` 仍按
    `key_rank()` 挑主键，所以「一部片一行」与「键挑选顺序」的对外行为不变。

    `ProviderIds` 的键按**小写**取（`metatube`/`javdb`）：S11 全库实测 112 条里 50 条的键
    写作小写 `metatube`，写死 `MetaTube` 会漏掉近一半 —— 现在靠文件名兜底不致命，
    但文件名形态一变就会丢片。
    """
    keys: List[str] = []
    # `ProviderIds` 的键**大小写不敏感**（S11 全库实测：112 条里 50 条的键是小写 `metatube`，
    # 只有写死的 `MetaTube` 会漏掉那 50 条）。`JavDB` 一并兼容 —— 它是我们自己写进去的键。
    providers = {str(k).lower(): v for k, v in (item.get("ProviderIds") or {}).items()
                 if isinstance(k, str)}
    for name in ("metatube", "javdb"):
        provider = str(providers.get(name) or "")
        if provider:               # "JavBus:IPZZ-802" / "JAV321:midv00946"
            keys.append(norm_key(provider.split(":")[-1]))
    for text in (_file_stem(str(item.get("Path") or "")), str(item.get("Name") or "")):
        keys.extend(_text_keys(text))
        # 新口径：整段文本过一次解析（`_text_keys()` 只认"开头那一段"，这里补上
        # 「番号前面还挂着别的东西」的写法，例如 `hhd800.com@MIDV-946.mp4`）。
        parsed = parse_av_number(text)
        if parsed.matched and parsed.norm_key:
            keys.append(parsed.norm_key)
        for candidate in _text_keys(text):
            canon = canon_key(candidate)
            if canon:
                keys.append(canon)
    return [k for k in dict.fromkeys(keys) if k]


class EmbyLibrary:
    """按番号查 Emby 媒体库；索引按需构建并缓存，线程安全。

    `on_index_built`（影片记忆 §3.1）：索引**成功重建且非空**时同步回调一次，入参是整份索引。
    插件用它把「此刻在库的番号」被动写进 `film_memory`，于是非插件下载 / 早期入库的片子
    被删掉后仍留有记忆。回调里任何异常都在本模块捕获记日志，**绝不阻塞或破坏索引主流程**。
    """

    def __init__(self, host: str = "", apikey: str = "",
                 on_index_built: Optional[Callable[[Dict[str, Dict[str, Any]]], None]] = None,
                 server_type: str = "emby", library_filter: str = "") -> None:
        #: 问「按哪家协议说话」（`auto` 按 `emby` 处理，索引失败时再探测一次 Jellyfin）
        self._type_hint = normalize_server_type(server_type)
        self._server_type = resolve_server_type(self._type_hint)
        self._host = normalize_host(host, self._server_type)
        self._apikey = str(apikey or "").strip()
        #: 自定义媒体库筛选（空串 = 按库名/路径自动认库，见 `pick_libraries()`）
        self._library_filter = str(library_filter or "").strip()
        self._lock = threading.Lock()
        self._index: Optional[Dict[str, Dict[str, Any]]] = None
        self._built_at = 0.0
        self._failed_at = 0.0
        self._server_id = ""
        self._items_base = ""
        self._user_id = ""
        self._on_index_built = on_index_built if callable(on_index_built) else None

    # ---------- 连接信息 ----------

    @property
    def server_type(self) -> str:
        """当前实际在用的协议类型（`emby` / `jellyfin`；探测后会变）。"""
        return self._server_type

    def _prefix(self) -> str:
        """接口前缀（Emby 为 `/emby`，Jellyfin 为空串）。"""
        return api_prefix(self._server_type)

    def _headers(self) -> Dict[str, str]:
        """鉴权请求头（Jellyfin 额外带 `Authorization: MediaBrowser ...`）。"""
        return auth_headers(self._apikey, self._server_type)

    def ready(self) -> bool:
        """连接信息是否齐备。"""
        return bool(self._host and self._apikey)

    def lookup(self, number: str) -> Optional[Dict[str, Any]]:
        """番号 → {id, name, path, url}；不在库、未配置或查询失败一律返回 None。

        两种写法依次试（索引里两套键都有，见 `_item_keys()`）：

        1. `canon_key()` —— 干净号（`IPZZ-912-UC` 与 `IPZZ-912` 都→ `IPZZ912`），新层用这个；
        2. `norm_key()` —— 旧口径（保留后缀，`IPZZ912UC`），老台账/前端传来的历史键用这个。

        先试哪个不影响命中集合（两种键都在索引里），但先试 `canon_key()` 能让「同一部片的
        多个写法」收敛到同一个条目上，正是 v4 要的口径。
        """
        if not self.ready():
            return None
        index = self._ensure_index() or {}
        for key in dict.fromkeys([canon_key(number), norm_key(number)]):
            if key:
                hit = index.get(key)
                if hit:
                    return hit
        return None

    def index(self) -> Dict[str, Dict[str, Any]]:
        """整个库的 `归一化番号 → {id, name, path, url}`；未配置或查询失败返回空字典。

        与 `lookup()` 是同一份内存索引（同样的 5 分钟缓存与失败负缓存），只是不做单点查询：
        「从库里补种台账」「历史页显示在库状态」要的是一次拿到全部命中，一次 HTTP 抓完就够
        （本环境 93 条），逐个番号调 `lookup()` 会把已经建好的索引白白查一遍。
        """
        return self._ensure_index() or {}

    @property
    def index_stale(self) -> bool:
        """最近一次刷新失败时，保留旧索引供展示，暂停肯定的升级提示。"""
        return bool(self._failed_at)

    @property
    def index_updated_at(self) -> str:
        return time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(self._built_at)) if self._built_at else ""

    def retry_index(self) -> None:
        """手动核对只重试失败的读取，保留上次完整快照。"""
        with self._lock:
            self._failed_at = 0.0

    def invalidate(self) -> None:
        """丢掉索引缓存，下一次 `index()` / `lookup()` 重新抓一遍（界面上的「↻ 刷新」用）。

        失败负缓存也一起清：用户点刷新正是"我刚在 Emby 里改过东西"的场景，
        这时候还拿上一次失败的结论挡着他没有任何意义。
        """
        with self._lock:
            self._index = None
            self._built_at = 0.0
            self._failed_at = 0.0

    def list_libraries(self) -> List[Dict[str, Any]]:
        """当前服务器上的全部媒体库清单（设置台「读取媒体库」用）。

        返回 `[{"id", "name", "collectionType", "locations", "selected"}]`；`selected`
        表示在当前 `library_filter` 规则下**是否会被选中索引**（即入库标记只看这几库）。
        拿不到库列表时返回空表，不抛异常。
        """
        folders = self._folders() or []
        if not folders:
            return []
        selected = {id(item) for item in pick_libraries(folders, self._library_filter)}
        out: List[Dict[str, Any]] = []
        for folder in folders:
            out.append({
                "id": _folder_id(folder),
                "name": str(folder.get("Name") or ""),
                "collectionType": str(folder.get("CollectionType") or ""),
                "locations": _folder_locations(folder),
                "selected": id(folder) in selected,
            })
        return out

    # ---------- 内部 ----------

    def _folders(self) -> Optional[List[Dict[str, Any]]]:
        """取媒体库清单（已补齐库标识）。请求失败返回 `None`（与「一台库都没有的空表」区分）。

        `auto` 模式的自动探测：先按 Emby 前缀试一次，不是列表再试无前缀的根路径；
        后者成功就锁定为 Jellyfin —— 存量手填地址的用户不用改配置。
        """
        raw = self._api(f"{self._prefix()}/Library/VirtualFolders")
        if not isinstance(raw, list) and self._type_hint == "auto":
            alt = "" if self._prefix() else "/emby"
            probe = self._api(f"{alt}/Library/VirtualFolders")
            if isinstance(probe, list):
                self._server_type = "jellyfin" if alt == "" else "emby"
                raw = probe
                logger.info(f"AVHelper 媒体服务器自动探测为 {self._server_type}")
        if not isinstance(raw, list):
            return None
        folders = [item for item in raw if isinstance(item, dict)]
        if self._server_type == "jellyfin":
            self._fill_folder_ids(folders)
        return folders

    def _fill_folder_ids(self, folders: List[Dict[str, Any]]) -> None:
        """Jellyfin 某些版本的 `VirtualFolders` 不带 `ItemId`/`Id`：用用户视图列表补齐。"""
        if not folders or all(_folder_id(item) for item in folders):
            return
        by_name: Dict[str, str] = {}
        for view in self._user_views():
            name = str(view.get("Name") or "").strip().lower()
            ident = str(view.get("Id") or "").strip()
            if name and ident and name not in by_name:
                by_name[name] = ident
        for folder in folders:
            if _folder_id(folder):
                continue
            name = str(folder.get("Name") or "").strip().lower()
            ident = by_name.get(name) or ""
            if ident:
                folder["Id"] = ident

    def _user_views(self) -> List[Dict[str, Any]]:
        """`/Users/{userId}/Views` 的条目（Jellyfin 补库标识用）。"""
        user_id = self._admin_user_id()
        if not user_id:
            return []
        data = self._api(f"{self._prefix()}/Users/{user_id}/Views")
        if not isinstance(data, dict):
            return []
        return [item for item in (data.get("Items") or []) if isinstance(item, dict)]

    def _admin_user_id(self) -> str:
        """管理员用户 id（优先 `IsAdministrator`，没有就用第一个用户）。"""
        if self._user_id:
            return self._user_id
        users = self._api(f"{self._prefix()}/Users")
        if not isinstance(users, list):
            return ""
        rows = [item for item in users if isinstance(item, dict)]
        admin = [item for item in rows if (item.get("Policy") or {}).get("IsAdministrator")]
        pick_user = (admin or rows or [{}])[0]
        self._user_id = str(pick_user.get("Id") or "")
        return self._user_id

    def _ensure_index(self) -> Dict[str, Dict[str, Any]]:
        """取索引：命中缓存直接返回，失败走负缓存，绝不抛异常。"""
        now = time.time()
        if self._index is not None and now - self._built_at <= TTL_OK:
            return self._index
        if now - self._failed_at <= TTL_FAIL:
            return self._index or {}
        with self._lock:
            now = time.time()
            if self._index is not None and now - self._built_at <= TTL_OK:
                return self._index
            if now - self._failed_at <= TTL_FAIL:
                return self._index or {}
            try:
                index = self._build()
            except Exception as error:
                logger.error(f"AVHelper 读取 Emby 媒体库失败：{error}")
                index = None
            if index is None:
                self._failed_at = time.time()
                return self._index or {}
            self._index = index
            self._built_at = time.time()
            self._failed_at = 0.0
            self._notify_index_built(index)
            return index

    def _notify_index_built(self, index: Dict[str, Dict[str, Any]]) -> None:
        """索引重建成功后通知插件（影片记忆被动快照）；异常只记日志，索引照常可用。"""
        callback = self._on_index_built
        if callback is None or not index:
            return
        try:
            callback(index)
        except Exception as error:                         # noqa: BLE001 - 旁路，不许拖垮索引
            logger.error(f"AVHelper Emby 索引回调失败（影片记忆快照跳过本轮）：{error}")

    def _build(self) -> Optional[Dict[str, Dict[str, Any]]]:
        """抓媒体库列表 → 索引目标库的全部条目。失败返回 None（记负缓存）。"""
        folders = self._folders()
        if folders is None:
            return None
        targets = pick_libraries(folders, self._library_filter)
        if not targets:
            logger.info("AVHelper 未在媒体服务器找到要索引的媒体库，「已入库」标记跳过")
            return {}
        info = self._api(f"{self._prefix()}/System/Info")
        if isinstance(info, dict):
            self._server_id = str(info.get("Id") or "")
        index: Dict[str, Dict[str, Any]] = {}
        total = 0
        for folder in targets:
            items = self._items(_folder_id(folder))
            if items is None:
                return None
            total += len(items)
            for item in items:
                item_id = str(item.get("Id") or "")
                versions = extract_item_versions(item)
                entry = {
                    "id": item_id,
                    "name": str(item.get("Name") or ""),
                    "path": str(item.get("Path") or ""),
                    "url": self._web_url(item_id),
                    # 入库时间（Emby 的 UTC ISO）：下载台账拿它当「完成时间」——
                    # 片子是被整理入库那一刻进的库，比「插件第一次看到它」真实得多。
                    "created": str(item.get("DateCreated") or ""),
                    # 库内版本画像：同一部片在 Emby 里可能有多条独立条目（未合并的多版本），
                    # 也可能是一条带多条 `MediaSources` 的合并条目，两种都要能读出「有没有 4K/LTX/中字」。
                    "item_ids": [item_id] if item_id else [],
                    "versions": versions,
                    "versionSummary": version_summary(versions),
                }
                for key in _item_keys(item):
                    existing = index.get(key)
                    if not isinstance(existing, dict):
                        index[key] = entry
                        continue
                    # 同一番号的第二条独立条目：**只归并版本信息，不覆盖先扫到的条目字段**
                    # （`best_keys()` 与库页一行一片靠先到的那份 `id`/`path`/`url`）。
                    ids = existing.setdefault("item_ids", [existing.get("id")] if existing.get("id") else [])
                    if item_id and item_id not in ids:
                        ids.append(item_id)
                    merged = existing.setdefault("versions", [])
                    # 身份是「条目 id + 源 id」：不同条目的 `MediaSources[].Id` 会重号（都是 "1"），
                    # 只按 sourceId 去重会把第二条条目的版本整个丢掉。
                    known = {(str(row.get("itemId") or ""), str(row.get("sourceId") or ""))
                             for row in merged if isinstance(row, dict)}
                    for row in versions:
                        identity = (str(row.get("itemId") or ""), str(row.get("sourceId") or ""))
                        if identity not in known:
                            merged.append(row)
                            known.add(identity)
                    existing["versionSummary"] = version_summary(merged)
        logger.info(f"AVHelper Emby 索引就绪：{len(index)} 个番号键 / {total} 条条目"
                    f"（库 {[f.get('Name') for f in targets]}）")
        return index

    def _items(self, parent: str) -> Optional[List[Dict[str, Any]]]:
        """只有全部分页成功才能发布索引，避免用部分结果判断版本缺失。"""
        if not parent:
            return None
        out: List[Dict[str, Any]] = []
        seen_ids: set[str] = set()
        expected = None
        start = 0
        while len(out) < MAX_ITEMS:
            data = self._api(self._items_base or f"{self._prefix()}/Items", ParentId=parent,
                             Recursive="true",
                             IncludeItemTypes="Movie", Fields="Path,MediaSources,MediaStreams,ProviderIds,Name,DateCreated",
                             StartIndex=start, Limit=PAGE, EnableTotalRecordCount="true",
                             SortBy="DateCreated", SortOrder="Descending")
            if not isinstance(data, dict) and not start and not self._items_base:
                # 管理员直查不被接受时退回用户维度（两家各版本行为不一）
                self._items_base = self._user_items_base()
                data = self._api(self._items_base, ParentId=parent, Recursive="true",
                                 IncludeItemTypes="Movie", Fields="Path,MediaSources,MediaStreams,ProviderIds,Name,DateCreated",
                                 StartIndex=start, Limit=PAGE, EnableTotalRecordCount="true",
                                 SortBy="DateCreated", SortOrder="Descending")
            if not isinstance(data, dict) or not isinstance(data.get("Items"), list):
                return None
            items = data["Items"]
            if len(items) > PAGE or any(not isinstance(x, dict) or not x.get("Id") for x in items):
                return None
            total = data.get("TotalRecordCount")
            if total is not None:
                if type(total) is not int or not 0 <= total <= MAX_ITEMS:
                    return None
                if expected is not None and expected != total:
                    return None
                expected = total
            seen_ids.update(str(x["Id"]) for x in items)
            out.extend(items)
            if len(seen_ids) != len(out) or len(out) > MAX_ITEMS:
                return None
            if expected is not None and len(out) == expected:
                return out
            if len(items) < PAGE:
                return out if expected is None else None
            start += PAGE
        return None

    def _user_items_base(self) -> str:
        """退回用某个用户维度查条目（两家部分版本要求带 userId）。"""
        prefix = self._prefix()
        user_id = self._admin_user_id()
        if user_id:
            return f"{prefix}/Users/{user_id}/Items"
        return f"{prefix}/Items"

    def _web_url(self, item_id: str) -> str:
        """网页里该条目的地址（新标签页打开用）。

        Emby 用 `#!/item?id=`，Jellyfin 用 `#!/details?id=`；`serverId` 有就带上。
        """
        if not item_id:
            return ""
        route = "details" if self._server_type == "jellyfin" else "item"
        return (f"{self._host}/web/index.html#!/{route}?id={item_id}"
                + (f"&serverId={self._server_id}" if self._server_id else ""))

    def _api(self, path: str, **params: Any) -> Any:
        """带鉴权的 GET，返回 JSON（失败返回 None）。

        B2（0.9.4）：密钥走请求头（`X-Emby-Token`；Jellyfin 额外带 `Authorization`），
        不再拼进查询串 —— 查询串会跟着 requests 的连接异常原文进日志。
        """
        if not self.ready():
            return None
        # 安全批次一 M-3：**显式 `verify=True`**。宿主 `RequestUtils` 的默认值是 `verify=False`，
        # 不写就是关着 TLS 校验 —— HTTPS 反代下的 `X-Emby-Token` 可被中间人直接取走。
        # 自签证书的部署请在反代换成受信任证书（或直接走内网 http），**不要**把这里改回 False。
        res = RequestUtils(timeout=TIMEOUT, verify=True).get_res(
            f"{self._host}{path}", params=params, headers=self._headers())
        if not res or res.status_code != 200:
            return None
        try:
            return res.json()
        except Exception:
            return None


# ---------- Emby 控制客户端（重刷条目元数据等轻写操作）----------

CLIENT_TIMEOUT = 30


class EmbyClient:
    """媒体服务器轻量写侧客户端（只读索引仍由 `EmbyLibrary` 负责）。

    同一份实现同时服务 Emby 与 Jellyfin：两者的写接口形状一致，只差 `/emby` 前缀与
    多一个 `Authorization` 请求头（见 `api_prefix()` / `auth_headers()`）。
    """

    def __init__(self, host: str, apikey: str, timeout: int = CLIENT_TIMEOUT,
                 library: Any = None, server_type: str = "emby") -> None:
        self._server_type = resolve_server_type(server_type)
        self._host = normalize_host(host, self._server_type)
        self._apikey = str(apikey or "").strip()
        self._timeout = int(timeout or CLIENT_TIMEOUT)
        # 写操作成功后要失效只读索引的缓存，否则界面继续显示合并前的旧画像
        self._library = library

    @property
    def server_type(self) -> str:
        """当前在用的协议类型（`emby` / `jellyfin`）。"""
        return self._server_type

    def _prefix(self) -> str:
        """接口前缀（Emby 为 `/emby`，Jellyfin 为空串）。"""
        return api_prefix(self._server_type)

    def ready(self) -> bool:
        """连接信息是否齐备（不齐时所有方法返回失败而不抛异常）。"""
        return bool(self._host and self._apikey)

    def refresh_item(self, item_id: str, replace: bool = False) -> Tuple[bool, str]:
        """通知媒体服务器对指定条目执行全量元数据与图片重刷。"""
        item = str(item_id or "").strip()
        if not item:
            return False, "item_id 无效"
        if not self.ready():
            return False, "媒体服务器未配置 host/apikey"
        flag = "true" if replace else "false"
        params = {
            "Recursive": "true",
            "MetadataRefreshMode": "FullRefresh",
            "ImageRefreshMode": "FullRefresh",
            "ReplaceAllMetadata": flag,
            "ReplaceAllImages": flag,
        }
        res = self._request("post", f"{self._prefix()}/Items/{item}/Refresh", params=params)
        if res is None:
            return False, "请求未发出或超时"
        if res.status_code in (200, 204):
            return True, ""
        return False, f"HTTP {res.status_code}: {self._snippet(res)}"

    # ---------- 内部 ----------

    def merge_versions(self, item_ids: List[str]) -> bool:
        """把多条独立影片条目合并为一个多版本条目（洗版的「合并保留多版本」出口）。

        调用 Emby 的 `POST /emby/Videos/MergeVersions?Ids=a,b`；**绝不**走
        `DELETE /emby/Items/{Id}` —— 删条目会连带把已入库的文件从库里摘掉。
        每个 id 先过 `imgproxy.image_id_ok()`：这是拼进查询串的原始参数，只收字母数字与 `_-`。
        """
        ids = [str(item or "").strip() for item in (item_ids or [])]
        ids = [item for item in dict.fromkeys(ids) if item]
        if len(ids) < 2:
            return False
        try:
            from . import imgproxy
        except Exception:                   # 图片代理不可用时不能借道放行未校验的 id
            return False
        for item in ids:
            if not imgproxy.image_id_ok(item):
                return False
        res = self._request("post", f"{self._prefix()}/Videos/MergeVersions",
                            params={"Ids": ",".join(ids)})
        if res is None:
            return False
        if res.status_code not in (200, 204):
            logger.warning(f"AVHelper 合并多版本失败：HTTP {res.status_code} "
                           f"{self._snippet(res)}")
            return False
        self._invalidate_library()
        return True

    def refresh_library(self) -> bool:
        """触发一次库扫描（新片落盘后让它立刻入库），并失效本地索引缓存。"""
        res = self._request("post", f"{self._prefix()}/Library/Refresh")
        if res is None:
            return False
        if res.status_code not in (200, 204):
            logger.warning(f"AVHelper 通知媒体服务器扫描库失败：HTTP {res.status_code}")
            return False
        self._invalidate_library()
        return True

    def _invalidate_library(self) -> None:
        """失效只读索引缓存（合并/扫描之后，下一次查询要拿到新画像）。"""
        library = self._library
        if library is None or not callable(getattr(library, "invalidate", None)):
            return
        try:
            library.invalidate()
        except Exception as error:
            logger.error(f"AVHelper 丢弃 Emby 索引缓存失败：{error}")

    def _request(self, method: str, path: str, **kwargs: Any) -> Any:
        """发一个带鉴权头的请求；异常吞掉并返回 `None`。"""
        if not self.ready():
            logger.warning("AVHelper 媒体服务器写操作跳过：未配置 host/apikey")
            return None
        params = dict(kwargs.pop("params", {}) or {})
        url = f"{self._host}{path}"
        headers = dict(self._auth_headers())
        headers.update(dict(kwargs.pop("headers", {}) or {}))
        try:
            # 同 `EmbyLibrary._api()`：显式 verify=True（宿主默认关 TLS 校验，M-3）
            util = RequestUtils(timeout=self._timeout, verify=True)
            fn = getattr(util, f"{method}_res")
            return fn(url, params=params, headers=headers, **kwargs)
        except Exception as error:
            logger.error(f"AVHelper {method.upper()} {path} 请求异常：{_scrub(error)}")
            return None

    def _auth_headers(self) -> Dict[str, str]:
        """鉴权请求头（Jellyfin 额外带 `Authorization: MediaBrowser ...`）。"""
        return auth_headers(self._apikey, self._server_type)

    @staticmethod
    def _snippet(res: Any, limit: int = 200) -> str:
        """响应正文的短摘要（写进失败原因与日志）。"""
        try:
            text = str(res.text or "")
        except Exception:
            return ""
        return text[:limit].replace("\n", " ").strip()
