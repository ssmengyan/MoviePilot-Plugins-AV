"""外部 BT / 资源库标准接口（v1.1.0 阶段三，Issue #5；v1.1.8 加自定义 REST）。

三条**通用标准协议**，不写任何易失效的站点爬虫：

1. `protocol == "json"`：极简 HTTP JSON API —— 站点/自建网关返回一个列表或 `items` /
   `results` / `data` / `torrents` / `magnets` / `list` / `rows` / `records` / `articles`
   里的列表；字段名宽容映射（见 `map_json_item()`）。URL 支持 `{code}` / `{keyword}` / `{q}`
   三种等价占位符，不写占位符就默认追加 `?q=<keyword>`（v1.1.8 起的口径，旧配置行为不变）。
2. `protocol == "torznab"`：标准 Torznab（Jackett / Prowlarr / Bitmagnet 等都实现），
   解析 RSS `<channel>/<item>` 与 `<torznab:attr>`。
3. `protocol == "custom"`（v1.1.8）：**自定义 REST** —— URL 模板 + 任意请求头 + 额外查询参数
   + 轻量字段映射（`mapping`）。这是「自建 JSON API」的通用解法：不认的字段名、深层嵌套
   （`data.items` / `result.0.file`）都能靠配置取到，不为任何单一服务硬编码协议。

安全与运行约束（每条都对应一个单测）：

* 只允许 `http(s)://` 且带合法主机名的地址（`file://` / `ftp://` / 裸路径一律拒绝）；
* **占位符绝不许进 scheme / host / userinfo**：模板校验时 `urlsplit()` 的 `netloc` 含
  `{`/`}` 直接拒；渲染后再解析一次，`scheme` 与 `netloc` 必须与模板**逐字相同**，
  否则拒绝请求（防 `keyword` 改写目标主机、绕过按 host 限流）；
* 占位替换一律 `quote(keyword, safe="")`；额外查询参数一律 `urlencode`；
* 自定义请求头名称仅 `^[A-Za-z0-9-]+$`、值禁止 `\\r` / `\\n` / `\\x00`，并禁止覆盖
  `Host` / `Content-Length` / `Transfer-Encoding` / `Connection` / `Proxy-Authorization`；
* `apikey` 只写**一个**目标头（`authHeader`，默认 `X-API-Key`；`Authorization` 时默认前缀
  `Bearer `）。唯一例外是**老的 `json` 源没写 `authHeader`**：沿用 1.1.7 的「双头」行为，
  保证旧配置零变化；
* 响应正文限读 `MAX_RESPONSE_BYTES`（2 MB），超限直接放弃；
* XML **显式拒绝**含 `<!DOCTYPE` / `<!ENTITY` 的正文（防 XXE），再用标准库解析；
* 日志与错误消息里把 `apikey` 与所有长度 ≥ 6 的自定义请求头值抹成 `***`
  （见 `_scrub_text()` / `_scrub_url()` / `scrub_for_source()`）；`public_sources()` 不吐任何
  请求头明文，只给 `hasApikey` / `headerCount`；
* 每个源的检索都经传入的 `ratelimit.RateLimiter` 按目标域名节流与冷却检查，
  本模块不写裸 `time.sleep`。

模块顶只用标准库 + 宿主日志；HTTP 工具在使用处延迟导入，纯函数可在无宿主环境单测。
"""

import json
import re
import time
import urllib.parse
import xml.etree.ElementTree as ET
from typing import Any, Dict, List, Optional, Tuple

from app.sdk.logging import logger

from .projection import pick_bool

#: 外部 BT 源在插件 `Store` 的 `kv` 表里的键
BT_SOURCES_KEY = "bt_sources"

PROTOCOL_JSON = "json"
PROTOCOL_TORZNAB = "torznab"
PROTOCOL_CUSTOM = "custom"
PROTOCOLS = (PROTOCOL_JSON, PROTOCOL_TORZNAB, PROTOCOL_CUSTOM)
PROTOCOL_LABELS = {
    PROTOCOL_JSON: "JSON API",
    PROTOCOL_TORZNAB: "Torznab",
    PROTOCOL_CUSTOM: "自定义 REST",
}

#: 单次请求超时（秒）
TIMEOUT = 10
#: 响应正文上限（2 MB）：外部源不受我们控制，必须限读
MAX_RESPONSE_BYTES = 2 * 1024 * 1024
#: 连通性测试用的默认关键词（任意合法番号即可，只要源能返回结果）
DEFAULT_TEST_KEYWORD = "SSIS-001"

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")

#: URL 模板占位符（三种写法等价，`{code}` 是用户最直觉的那一个）
PLACEHOLDERS = ("{code}", "{keyword}", "{q}")
#: 没写 `authHeader` 时的鉴权目标头
DEFAULT_AUTH_HEADER = "X-API-Key"
#: `Authorization` 目标头的默认前缀（用户填了 `authPrefix` 就以用户为准）
DEFAULT_AUTH_PREFIX = "Bearer "
#: 禁止被自定义请求头覆盖的危险头（大小写不敏感）
FORBIDDEN_HEADERS = (
    "host",
    "content-length",
    "transfer-encoding",
    "connection",
    "proxy-authorization",
)
#: 自定义请求头名称的合法形状（RFC 7230 token 的子集；够用且好校验）
HEADER_NAME_RE = re.compile(r"^[A-Za-z0-9-]+$")
#: 请求头 / 查询参数的长度上限（防配置里塞进一整份正文）
HEADER_VALUE_MAX = 1024
PARAM_KEY_MAX = 64
PARAM_VALUE_MAX = 512
#: 字段映射 `listPath` 的最大深度（纯键名 / 数组下标，零代码执行风险）
LIST_PATH_MAX_DEPTH = 6
#: 字段映射里可配置的键（其余一律忽略）
MAPPING_FIELDS = ("listPath", "title", "magnet", "downloadUrl", "hash", "size",
                  "seeders", "pubdate", "pageUrl")
#: 种子文件最小字节数（再小基本是错误页而不是 bencode）
MIN_TORRENT_BYTES = 100
#: 受保护 `.torrent` 直链的失败提示关键词（`sitesearch` 据此给「需要鉴权」文案）
AUTH_HINT = "种子地址需要鉴权"

#: JSON 响应里可能装列表的键（顺序即尝试顺序）
_LIST_KEYS = ("items", "results", "data", "torrents", "magnets",
              "list", "rows", "records", "articles")

#: 出现这两种声明一律拒绝解析（XXE / 实体扩展攻击的入口）
_XML_FORBIDDEN = re.compile(r"<!\s*(doctype|entity)", re.I)

_SIZE_UNITS = {
    "b": 1,
    "kb": 1024,
    "kib": 1024,
    "mb": 1024 ** 2,
    "mib": 1024 ** 2,
    "gb": 1024 ** 3,
    "gib": 1024 ** 3,
    "tb": 1024 ** 4,
    "tib": 1024 ** 4,
}
_SIZE_TEXT = re.compile(r"([\d.]+)\s*([a-zA-Z]{1,3})")
_HASH40 = re.compile(r"^[0-9a-fA-F]{40}$")
_BTIH = re.compile(r"urn:btih:([0-9a-fA-F]{40})", re.I)
_SECRET_QUERY = re.compile(r"((?:api_?key|apikey|passkey|token)=)[^&\s'\"<>]+", re.I)
_SECRET_HEADER = re.compile(r"(authorization\s*:\s*(?:bearer\s+)?)[^\s'\"<>]+", re.I)
_WHITESPACE = re.compile(r"\s+")


# ---------------------------------------------------------------- 脱敏


def _scrub_text(value: Any) -> str:
    """把要进日志/返回消息的文本里的密钥形态抹成 `***`。

    认两种：查询串里的 `apikey=…`（`_SECRET_QUERY`）与 `Authorization: Bearer …`。
    单个源的 `apikey` / 自定义头值另有 `scrub_for_source()` 兜底（值可能是任意形状）。
    """
    text = _SECRET_QUERY.sub(r"\1***", str(value or ""))
    return _SECRET_HEADER.sub(r"\1***", text)


def _scrub_url(url: Any) -> str:
    """URL 进日志前先抹掉查询串里的密钥。"""
    return _scrub_text(url)


def source_secrets(source: Any) -> List[str]:
    """一个源里**必须脱敏**的字面量：`apikey` 与所有长度 ≥ 6 的自定义头值。"""
    if not isinstance(source, dict):
        return []
    out: List[str] = []
    apikey = str(source.get("apikey") or "").strip()
    if apikey:
        out.append(apikey)
    for row in _rows(source, "headers"):
        value = str(row.get("value") or "")
        if len(value) >= 6 and value not in out:
            out.append(value)
    return out


def scrub_for_source(value: Any, source: Any) -> str:
    """在 `_scrub_text()` 之上，再把当前源的具体密钥字面量换成 `***`。

    日志与错误消息里凡是可能回显请求头 / 查询串的地方都要过它：`apikey` 被网关以
    非标准位置回显（例如 `{"detail": "bad key 1234abcd"}`）时，正则匹配不到，只能靠字面量。
    """
    text = _scrub_text(value)
    for secret in source_secrets(source):
        text = text.replace(secret, "***")
    return text


# ---------------------------------------------------------------- 归一化


def valid_url(url: Any) -> bool:
    """地址是否可用：仅 `http(s)://`，且必须有主机名。

    `file:///etc/passwd`、`ftp://x`、裸路径、只有 scheme 的空地址一律不合法 ——
    外部源地址是用户可填的自由文本，不能让它变成读本地文件或任意协议调用的入口。
    """
    text = str(url or "").strip()
    if not text:
        return False
    try:
        parts = urllib.parse.urlsplit(text)
    except ValueError:
        return False
    if parts.scheme.lower() not in ("http", "https"):
        return False
    return bool(parts.hostname)


def host_of(url: Any) -> str:
    """取裸主机名（限流按它记账）；取不到回空串。"""
    try:
        return str(urllib.parse.urlsplit(str(url or "")).hostname or "").lower()
    except ValueError:
        return ""


def _slug(text: str) -> str:
    """把名称压成一个可用作 id 的短串（中文等非 ASCII 直接用摘要）。"""
    cleaned = re.sub(r"[^a-z0-9]+", "-", str(text or "").strip().lower()).strip("-")
    if cleaned:
        return cleaned[:24]
    return ""


def _source_id(entry: Dict[str, Any], index: int, used: set) -> str:
    """生成稳定短 id：先用手填 id，其次名称/地址 slug，最后按下标；重名自动加后缀。"""
    raw = str(entry.get("id") or "").strip()
    base = _slug(raw) or _slug(str(entry.get("name") or "")) or _slug(host_of(entry.get("url")))
    if not base:
        base = f"src{index + 1}"
    candidate = base
    suffix = 2
    while candidate in used:
        candidate = f"{base}-{suffix}"
        suffix += 1
    used.add(candidate)
    return candidate


def _as_int(value: Any, default: int) -> int:
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return default


def _text(value: Any) -> str:
    return str(value if value is not None else "").strip()


def _rows(source: Any, key: str) -> List[Dict[str, str]]:
    """取配置里的键值表（`headers` / `params`）：只认 `[{key, value}]`，其余形状忽略。"""
    raw = source.get(key) if isinstance(source, dict) else None
    if isinstance(raw, dict):                      # 宽容：也认 `{"X-A": "v"}` 这种写法
        raw = [{"key": name, "value": value} for name, value in raw.items()]
    if not isinstance(raw, (list, tuple)):
        return []
    out: List[Dict[str, str]] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        name = _text(item.get("key") or item.get("name"))
        if not name:
            continue
        out.append({"key": name, "value": str(item.get("value") if item.get("value") is not None else "")})
    return out


def header_problem(name: Any, value: Any) -> str:
    """自定义请求头的问题（空串 = 没问题）。名称与值分别对应一条安全口径。"""
    text = _text(name)
    if not text:
        return "请求头名称不能为空"
    if not HEADER_NAME_RE.match(text):
        return f"请求头名称「{text[:32]}」含非法字符（只允许字母、数字、连字符）"
    if text.lower() in FORBIDDEN_HEADERS:
        return f"请求头 {text} 不允许覆盖（危险头）"
    body = str(value if value is not None else "")
    if any(ch in body for ch in ("\r", "\n", "\x00")):
        return f"请求头 {text} 的值含非法字符（CR / LF / NUL）"
    if len(body) > HEADER_VALUE_MAX:
        return f"请求头 {text} 的值超过 {HEADER_VALUE_MAX} 字符"
    return ""


def normalize_headers(raw: Any) -> List[Dict[str, str]]:
    """归一自定义请求头：丢掉名称非法 / 危险头 / 值含 CRLF 的行，重名只留第一条。

    这里是**保存前的最后一道**（界面上还有字段级红字）：坏行不落库，不给自己留一个
    可以往请求里塞 `Host` 或换行的配置。
    """
    out: List[Dict[str, str]] = []
    seen: set = set()
    for row in _rows({"headers": raw}, "headers"):
        if header_problem(row["key"], row["value"]):
            logger.info(f"AVHelper 外部 BT 源：已丢弃非法请求头 {_text(row['key'])[:32]!r}")
            continue
        lowered = row["key"].lower()
        if lowered in seen:
            continue
        seen.add(lowered)
        out.append(row)
    return out


def param_problem(name: Any, value: Any) -> str:
    """额外查询参数的问题（空串 = 没问题）。值里的占位符由 `urlencode` 统一编码。"""
    text = _text(name)
    if not text:
        return "查询参数名不能为空"
    if any(ch in text for ch in ("\r", "\n", "\x00", "&", "=", "?", "#")):
        return f"查询参数名「{text[:32]}」含非法字符"
    if len(text) > PARAM_KEY_MAX:
        return f"查询参数名超过 {PARAM_KEY_MAX} 字符"
    body = str(value if value is not None else "")
    if any(ch in body for ch in ("\r", "\n", "\x00")):
        return f"查询参数 {text} 的值含非法字符（CR / LF / NUL）"
    if len(body) > PARAM_VALUE_MAX:
        return f"查询参数 {text} 的值超过 {PARAM_VALUE_MAX} 字符"
    return ""


def normalize_params(raw: Any) -> List[Dict[str, str]]:
    """归一额外查询参数：坏行丢弃，重名只留第一条（保持用户填的顺序）。"""
    out: List[Dict[str, str]] = []
    seen: set = set()
    for row in _rows({"params": raw}, "params"):
        if param_problem(row["key"], row["value"]):
            logger.info(f"AVHelper 外部 BT 源：已丢弃非法查询参数 {_text(row['key'])[:32]!r}")
            continue
        if row["key"] in seen:
            continue
        seen.add(row["key"])
        out.append(row)
    return out


def path_problem(path: Any) -> str:
    """字段映射路径的问题（空串 = 没问题）：纯键名 / 数字下标，最多 `LIST_PATH_MAX_DEPTH` 层。"""
    text = _text(path)
    if not text:
        return ""
    parts = text.split(".")
    if len(parts) > LIST_PATH_MAX_DEPTH:
        return f"字段路径 {text[:48]} 超过 {LIST_PATH_MAX_DEPTH} 层"
    for part in parts:
        if not part.strip():
            return f"字段路径 {text[:48]} 含空段"
        if "{" in part or "}" in part or part.strip() != part:
            return f"字段路径 {text[:48]} 含非法字符"
        if not (part.isdigit() or re.match(r"^[A-Za-z0-9_\-]+$", part)):
            return f"字段路径 {text[:48]} 只认纯键名与数组下标"
    return ""


def normalize_mapping(raw: Any) -> Dict[str, str]:
    """归一字段映射：只留 `MAPPING_FIELDS`，非字符串值忽略，非法路径丢弃。"""
    if not isinstance(raw, dict):
        return {}
    out: Dict[str, str] = {}
    for key in MAPPING_FIELDS:
        value = _text(raw.get(key))
        if not value:
            continue
        if path_problem(value):
            logger.info(f"AVHelper 外部 BT 源：已丢弃非法字段路径 {key}={value[:48]!r}")
            continue
        out[key] = value
    return out


def normalize_sources(raw: Any) -> List[Dict[str, Any]]:
    """把任意形状的外部源配置归一成标准列表（保存前与读取后都过它）。

    规则：

    * 名称必填（空名的条目直接丢弃 —— 界面上没法区分，也用不上）；
    * `protocol` 只认 `json` / `torznab` / `custom`，其余回落 `json`；
    * `url` 必须是 `http(s)://` 且带主机名，**非法地址的条目丢弃**（记 info 日志）；
    * 模板里的占位符不得出现在 host / 端口 / userinfo（`template_problem()`），违者丢弃；
    * 自定义请求头 / 查询参数 / 字段映射逐项归一，坏行丢弃（不落库）；
    * `priority` 缺省按列表顺序 `1, 2, …`；
    * `id` 稳定生成并去重（同一个名称/地址多次保存得到同一个 id）。
    """
    if isinstance(raw, dict):
        rows = list(raw.values())
    elif isinstance(raw, (list, tuple)):
        rows = list(raw)
    else:
        return []
    out: List[Dict[str, Any]] = []
    used: set = set()
    for index, item in enumerate(rows):
        if not isinstance(item, dict):
            continue
        name = str(item.get("name") or "").strip()
        if not name:
            continue
        url = str(item.get("url") or "").strip()
        if not valid_url(url):
            logger.info(f"AVHelper 外部 BT 源「{name}」地址不合法（只支持 http/https），已跳过")
            continue
        problem = template_problem(url)
        if problem:
            logger.info(f"AVHelper 外部 BT 源「{name}」URL 模板被拒：{problem}")
            continue
        protocol = str(item.get("protocol") or PROTOCOL_JSON).strip().lower()
        if protocol not in PROTOCOLS:
            protocol = PROTOCOL_JSON
        auth_header = _text(item.get("authHeader"))
        if auth_header and (not HEADER_NAME_RE.match(auth_header)
                            or auth_header.lower() in FORBIDDEN_HEADERS):
            logger.info(f"AVHelper 外部 BT 源「{name}」鉴权头名非法，已回落默认")
            auth_header = ""
        out.append({
            "id": _source_id(item, index, used),
            "name": name,
            "protocol": protocol,
            "url": url,
            "apikey": str(item.get("apikey") or "").strip(),
            "authHeader": auth_header,
            "authPrefix": _text(item.get("authPrefix")),
            "headers": normalize_headers(item.get("headers")),
            "params": normalize_params(item.get("params")),
            "mapping": normalize_mapping(item.get("mapping")),
            "enabled": pick_bool(item.get("enabled"), True),
            "priority": _as_int(item.get("priority"), index + 1),
            "verifySsl": pick_bool(item.get("verifySsl"), True),
        })
    return out


def template_problem(url: Any) -> str:
    """URL 模板的问题（空串 = 没问题）：占位符**只许出现在路径与查询参数**里。

    这是占位符进 host 的第一道闸（第二道在 `build_source_url()`：渲染后 `scheme` 与
    `netloc` 必须与模板逐字相同）。`netloc` 覆盖主机名、端口与 userinfo 三段。
    """
    text = str(url or "").strip()
    if not text:
        return "接口地址不能为空"
    try:
        parts = urllib.parse.urlsplit(text)
    except ValueError:
        return "接口地址无法解析"
    netloc = parts.netloc
    if "{" in netloc or "}" in netloc:
        return "模板占位符不能出现在主机名 / 端口 / 用户信息里（只允许放在路径与查询参数中）"
    if "{" in parts.scheme or "}" in parts.scheme:
        return "模板占位符不能出现在协议头里"
    return ""


def source_issues(raw: Any) -> List[str]:
    """保存前 / 探活前的**字段级**校验（返回可读的问题清单，空表 = 通过）。

    与前端 `btSourcesDraft.btSourceIssues()` 同口径：模板与请求头的问题在这里说清楚，
    用户不必等到「测试连通」撞出一个 `InvalidURL` 才知道哪写错了。
    """
    if not isinstance(raw, dict):
        return ["配置不是对象"]
    issues: List[str] = []
    name = _text(raw.get("name"))
    if not name:
        issues.append("名称不能为空")
    url = _text(raw.get("url"))
    if not url:
        issues.append("接口地址不能为空")
    elif not valid_url(url):
        issues.append("接口地址必须是 http:// 或 https:// 且有主机名")
    else:
        problem = template_problem(url)
        if problem:
            issues.append(problem)
    auth_header = _text(raw.get("authHeader"))
    if auth_header and (not HEADER_NAME_RE.match(auth_header)
                        or auth_header.lower() in FORBIDDEN_HEADERS):
        issues.append(f"鉴权头名「{auth_header[:32]}」不合法（只允许字母、数字、连字符，且不能用危险头）")
    auth_prefix = str(raw.get("authPrefix") or "")
    if any(ch in auth_prefix for ch in ("\r", "\n", "\x00")):
        issues.append("鉴权头前缀含非法字符（CR / LF / NUL）")
    for row in _raw_rows(raw.get("headers")):
        problem = header_problem(row.get("key"), row.get("value"))
        if problem:
            issues.append(problem)
    for row in _raw_rows(raw.get("params")):
        problem = param_problem(row.get("key"), row.get("value"))
        if problem:
            issues.append(problem)
    mapping = raw.get("mapping")
    if isinstance(mapping, dict):
        for key in MAPPING_FIELDS:
            problem = path_problem(mapping.get(key))
            if problem:
                issues.append(problem)
    return issues


def _raw_rows(raw: Any) -> List[Dict[str, Any]]:
    """原样取出键值表（校验用：归一化会丢掉坏行，这里要看得到坏行）。"""
    if isinstance(raw, dict):
        raw = [{"key": k, "value": v} for k, v in raw.items()]
    if not isinstance(raw, (list, tuple)):
        return []
    return [item for item in raw if isinstance(item, dict)]


def enabled_sources(sources: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """只留启用的源，按 `priority` 升序（同优先级保持配置顺序）。"""
    rows = [item for item in (sources or []) if isinstance(item, dict) and item.get("enabled", True)]
    return sorted(rows, key=lambda item: _as_int(item.get("priority"), 999))


def public_sources(sources: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """给 `/bootstrap` 的摘要：**不含 `apikey`，也不含任何请求头值**，只给计数。"""
    out: List[Dict[str, Any]] = []
    for item in sources or []:
        if not isinstance(item, dict):
            continue
        out.append({
            "id": str(item.get("id") or ""),
            "name": str(item.get("name") or ""),
            "protocol": str(item.get("protocol") or PROTOCOL_JSON),
            "url": str(item.get("url") or ""),
            "enabled": pick_bool(item.get("enabled"), True),
            "priority": _as_int(item.get("priority"), 0),
            "verifySsl": pick_bool(item.get("verifySsl"), True),
            "hasApikey": bool(str(item.get("apikey") or "").strip()),
            "headerCount": len(_rows(item, "headers")),
            "paramCount": len(_rows(item, "params")),
        })
    return out


def load_sources(store: Any) -> List[Dict[str, Any]]:
    """从插件 `Store` 的 kv 读出外部源（读取失败当没配置）。"""
    if store is None:
        return []
    try:
        raw = store.kv_get(BT_SOURCES_KEY, None)
    except Exception as error:                       # 旁路功能，绝不打断主流程
        logger.error(f"AVHelper 读取外部 BT 源配置失败：{_scrub_text(error)}")
        return []
    return normalize_sources(raw)


def save_sources(store: Any, raw: Any) -> List[Dict[str, Any]]:
    """归一后写入 kv 并回读（返回真正存下去的那一份）。"""
    rows = normalize_sources(raw)
    if store is not None:
        store.kv_set(BT_SOURCES_KEY, rows)
    return rows


def source_by_id(sources: Any, ident: Any) -> Dict[str, Any]:
    """按 `id` 取一条源配置（取不到回空字典）；下载 `.torrent` 直链时用它找请求头。"""
    key = _text(ident)
    if not key:
        return {}
    for item in sources or []:
        if isinstance(item, dict) and _text(item.get("id")) == key:
            return item
    return {}


# ---------------------------------------------------------------- 字段换算


def parse_size(value: Any) -> int:
    """大小归一成**字节整数**。

    兼容：字节整数 / 浮点、`"4.8 GB"` / `"850 MB"` 这类带单位字符串、纯数字字符串。
    认不出来（或负数）回 `0`（界面显示 `—`，不会编造体积）。
    """
    if isinstance(value, bool):
        return 0
    if isinstance(value, (int, float)):
        return max(0, int(value))
    text = str(value or "").strip()
    if not text:
        return 0
    bare = text.replace(",", "").replace(" ", "")
    if bare.isdigit():
        return int(bare)
    match = _SIZE_TEXT.search(text.replace(",", ""))
    if not match:
        return 0
    try:
        number = float(match.group(1))
    except ValueError:
        return 0
    unit = (match.group(2) or "b").lower()
    factor = _SIZE_UNITS.get(unit)
    if factor is None:
        # 单位认不出时按裸数字处理（很多接口直接给字节数但写成字符串）
        factor = 1
    return max(0, int(number * factor))


def size_bytes_of(item: Dict[str, Any]) -> int:
    """一条记录的体积：`size` 优先，其次 `size_mb`（单数 MB 写的接口）。"""
    if not isinstance(item, dict):
        return 0
    if item.get("size") not in (None, ""):
        return parse_size(item.get("size"))
    try:
        return max(0, int(float(item.get("size_mb") or 0) * 1024 * 1024))
    except (TypeError, ValueError):
        return 0


def extract_hash(item: Dict[str, Any]) -> str:
    """从记录里取 40 位 info hash（`hash` / `info_hash` / `infoHash` / 磁力里的 `btih:`）。

    v1.1.8 修：磁力 / 直链的扫描键漏了 `magnet_url` 与 `downloadUrl` 两种常见写法，
    字段名刚好是这两个的自建接口会「明明有链接却算不出 hash」。
    """
    if not isinstance(item, dict):
        return ""
    for key in ("hash", "info_hash", "infoHash", "infohash"):
        value = str(item.get(key) or "").strip()
        if _HASH40.match(value):
            return value.lower()
    for key in ("magnet", "magneturl", "magnet_url", "enclosure", "download_url",
                "downloadUrl", "url", "link"):
        found = _BTIH.search(str(item.get(key) or ""))
        if found:
            return found.group(1).lower()
    return ""


def first_text(item: Dict[str, Any], *keys: str) -> str:
    """按顺序取第一个非空文本字段。"""
    for key in keys:
        value = item.get(key)
        if value is None:
            continue
        text = str(value).strip()
        if text:
            return text
    return ""


# ---------------------------------------------------------------- 轻量点路径


def pick_path(obj: Any, path: Any) -> Any:
    """按 `a.b.3.c` 取值：只认**纯字典键**与**数组下标**，不引入 eval / JSONPath。

    取不到（键不存在、下标越界、路径过深、中间是标量）一律回 `None` ——
    配置来自用户输入，这里绝不执行任何表达式。
    """
    text = _text(path)
    if not text:
        return None
    parts = text.split(".")
    if len(parts) > LIST_PATH_MAX_DEPTH:
        return None
    current = obj
    for raw in parts:
        part = raw.strip()
        if not part:
            return None
        if isinstance(current, list):
            if not part.isdigit():
                return None
            index = int(part)
            if index >= len(current):
                return None
            current = current[index]
        elif isinstance(current, dict):
            if part not in current:
                return None
            current = current[part]
        else:
            return None
    return current


#: 兼容旧称（报告与文档里写的是 `_pick_path`）
_pick_path = pick_path


# ---------------------------------------------------------------- 模板渲染与请求头


def render_template(text: Any, keyword: Any) -> str:
    """把模板里的三种占位符替换成**已百分号编码**的关键词（`quote(safe="")`）。"""
    token = urllib.parse.quote(str(keyword or ""), safe="")
    out = str(text or "")
    for mark in PLACEHOLDERS:
        out = out.replace(mark, token)
    return out


def render_param_value(text: Any, keyword: Any) -> str:
    """查询参数值里的占位符：只做裸替换，编码交给 `urlencode`（避免双重编码）。"""
    value = str(keyword or "")
    out = str(text or "")
    for mark in PLACEHOLDERS:
        out = out.replace(mark, value)
    return out


def has_placeholder(text: Any) -> bool:
    """文本里有没有三种占位符之一。"""
    body = str(text or "")
    return any(mark in body for mark in PLACEHOLDERS)


def build_template_url(source: Dict[str, Any], keyword: str) -> str:
    """按 URL 模板拼请求地址（`json` 与 `custom` 共用）。

    * 模板里有占位符 → 替换后**原样返回**（不重新编码查询串，保住旧行为）；
    * 模板里没有占位符 → 追加 `q=<keyword>`（已有 `q` 就不重复加）；
    * `params` 里的键值一律 `urlencode`，值里的占位符先按裸文本替换。
    """
    template = str(source.get("url") or "").strip()
    rendered = render_template(template, keyword)
    extras = _rows(source, "params")
    templated = has_placeholder(template)
    append_q = not templated
    if not extras and not append_q:
        return rendered
    parts = urllib.parse.urlsplit(rendered)
    query = urllib.parse.parse_qsl(parts.query, keep_blank_values=True)
    if append_q and not any(name == "q" for name, _ in query):
        query.append(("q", str(keyword or "")))
    for row in extras:
        query.append((row["key"], render_param_value(row["value"], keyword)))
    return urllib.parse.urlunsplit((
        parts.scheme, parts.netloc, parts.path,
        urllib.parse.urlencode(query), parts.fragment,
    ))


def build_json_url(source: Dict[str, Any], keyword: str) -> str:
    """JSON 协议的请求地址（保留旧函数名：`{keyword}` / `{q}` 之外，v1.1.8 加 `{code}`）。"""
    return build_template_url(source, keyword)


def build_custom_url(source: Dict[str, Any], keyword: str) -> str:
    """自定义 REST 的请求地址（与 JSON 协议同一套模板语义）。"""
    return build_template_url(source, keyword)


def auth_header_name(source: Dict[str, Any]) -> str:
    """鉴权目标头：用户填的 `authHeader`，缺省 `X-API-Key`。"""
    name = _text((source or {}).get("authHeader"))
    if not name or not HEADER_NAME_RE.match(name) or name.lower() in FORBIDDEN_HEADERS:
        return DEFAULT_AUTH_HEADER
    return name


def auth_prefix(source: Dict[str, Any]) -> str:
    """鉴权头值的前缀：显式 `authPrefix` 优先；`Authorization` 缺省 `Bearer `。"""
    raw = str((source or {}).get("authPrefix") or "").strip()
    if raw:
        return raw if raw.endswith(" ") else f"{raw} "
    if auth_header_name(source or {}).lower() == "authorization":
        return DEFAULT_AUTH_PREFIX
    return ""


def request_headers(source: Dict[str, Any]) -> Dict[str, str]:
    """按源配置拼请求头（**密钥只写一个目标头**，绝不进 URL）。

    * 自定义 `headers` 键值表照原样带上（名称 / 值在归一化时已校验）；
    * `apikey` 按 `authHeader` + `authPrefix` 写进**一个**头；
    * 唯一例外：老的 `json` 源（没写 `authHeader`）沿用 1.1.7 的双头行为，
      否则升级后旧源可能因为多出来的 `Authorization: Bearer` 被网关拒掉 ——
      旧行为零变化是硬约束，想收成单头就在「高级设置」里选一个鉴权头。
    """
    if not isinstance(source, dict):
        return {"User-Agent": UA, "Accept": "application/json"}
    protocol = str(source.get("protocol") or PROTOCOL_JSON).lower()
    headers: Dict[str, str] = {"User-Agent": UA, "Accept": "application/json"}
    target = auth_header_name(source)
    for row in _rows(source, "headers"):
        name, value = row["key"], row["value"]
        if header_problem(name, value):          # 兜底：归一化之后的额外一道
            continue
        if name.lower() == target.lower():
            continue                              # 「只写一个目标头」：同名自定义头让位
        headers[name] = value
    apikey = _text(source.get("apikey"))
    if not apikey:
        return headers
    if protocol == PROTOCOL_JSON and not _text(source.get("authHeader")):
        headers.setdefault("X-API-Key", apikey)
        headers.setdefault("Authorization", f"Bearer {apikey}")
        return headers
    headers[target] = f"{auth_prefix(source)}{apikey}"
    return headers


def torznab_headers(source: Dict[str, Any]) -> Dict[str, str]:
    """Torznab 的请求头：`apikey` 走标准查询参数，头里只放 UA 与用户自定义头。"""
    headers: Dict[str, str] = {"User-Agent": UA}
    for row in _rows(source, "headers"):
        name, value = row["key"], row["value"]
        if header_problem(name, value) or name.lower() in FORBIDDEN_HEADERS:
            continue
        headers[name] = value
    return headers


def json_headers(source: Dict[str, Any]) -> Dict[str, str]:
    """JSON 协议的请求头（v1.1.8 起与 `custom` 共用 `request_headers()`）。

    旧函数名保留：单测与文档都引它，而且它默认按 `json` 协议处理 —— 老源的双头兼容
    行为就在 `request_headers()` 里（没写 `authHeader` 的 `json` 源照旧发两个头）。
    """
    return request_headers({**(source or {}), "protocol": str((source or {}).get("protocol")
                                                              or PROTOCOL_JSON)})


# ---------------------------------------------------------------- 响应解析


def _records_of(payload: Any, list_path: str = "") -> List[Dict[str, Any]]:
    """从响应里挖出记录列表。

    * 配了 `listPath` → 按点路径取（取的若是 `dict`，再按常见列表键找一层）；
    * 没配 → 顶层数组，或几个常见键下的数组（`data` 里还能再套一层）。
    """
    path = _text(list_path)
    if path:
        value = pick_path(payload, path)
        if isinstance(value, list):
            return [item for item in value if isinstance(item, dict)]
        if isinstance(value, dict):
            return _records_of(value)
        return []
    if isinstance(payload, list):
        return [item for item in payload if isinstance(item, dict)]
    if not isinstance(payload, dict):
        return []
    for key in _LIST_KEYS:
        value = payload.get(key)
        if isinstance(value, list):
            return [item for item in value if isinstance(item, dict)]
        if isinstance(value, dict):
            nested = _records_of(value)
            if nested:
                return nested
    return []


def map_json_item(item: Dict[str, Any]) -> Dict[str, Any]:
    """把一条记录映射成统一中间结构（`scoring` 再转成候选）。"""
    if not isinstance(item, dict):
        return {}
    title = first_text(item, "title", "name", "subject")
    magnet = first_text(item, "magnet", "magneturl", "magnet_url")
    enclosure = first_text(item, "enclosure", "download_url", "downloadUrl", "url", "link")
    digest = extract_hash(item)
    if not enclosure and not magnet and digest:
        enclosure = f"magnet:?xt=urn:btih:{digest}"
    return {
        "title": title,
        "_enclosure": enclosure or magnet,
        "hash": digest,
        "size": size_bytes_of(item),
        "seeders": _as_int(first_text(item, "seeders", "peers", "seeds", "seed"), 0),
        "pubdate": first_text(item, "pubdate", "date", "published_at", "publishedAt"),
        "page_url": first_text(item, "page_url", "pageUrl", "detail_url", "detailUrl", "link"),
        "cnsub": pick_bool(item.get("cnsub"), False),
        "uncensored": pick_bool(item.get("uncensored"), False),
    }


def _mapped_overrides(item: Dict[str, Any], mapping: Dict[str, str]) -> Dict[str, Any]:
    """按字段映射取出覆盖值（只认取到非空值的字段，取不到就不覆盖）。"""
    shaped: Dict[str, Any] = {}
    field_keys = {
        "title": ("title",),
        "magnet": ("magnet",),
        "downloadUrl": ("download_url", "downloadUrl"),
        "hash": ("hash",),
        "size": ("size",),
        "seeders": ("seeders",),
        "pubdate": ("pubdate",),
        "pageUrl": ("page_url", "pageUrl"),
    }
    for field, targets in field_keys.items():
        path = _text(mapping.get(field))
        if not path:
            continue
        value = pick_path(item, path)
        if value is None:
            continue
        if isinstance(value, str) and not value.strip():
            continue
        for target in targets:
            shaped[target] = value
    return shaped


def map_custom_item(item: Dict[str, Any], mapping: Dict[str, str]) -> Dict[str, Any]:
    """按字段映射把一条记录映射成中间结构；未映射的字段回落到宽容映射。"""
    if not isinstance(item, dict):
        return {}
    mapping = mapping if isinstance(mapping, dict) else {}
    overrides = _mapped_overrides(item, mapping)
    if not overrides:
        return map_json_item(item)
    return map_json_item({**item, **overrides})


def parse_source_payload(payload: Any, mapping: Any = None) -> List[Dict[str, Any]]:
    """JSON / 自定义 REST 响应 → 中间结构列表（空记录丢弃）。"""
    rules = mapping if isinstance(mapping, dict) else {}
    list_path = _text(rules.get("listPath"))
    out: List[Dict[str, Any]] = []
    for item in _records_of(payload, list_path):
        mapped = map_custom_item(item, rules)
        if mapped:
            out.append(mapped)
    return out


def parse_json_payload(payload: Any, mapping: Any = None) -> List[Dict[str, Any]]:
    """JSON 响应 → 中间结构列表（保留旧函数名，v1.1.8 起可带字段映射）。"""
    return parse_source_payload(payload, mapping)


def list_path_missed(payload: Any, mapping: Any = None) -> bool:
    """`listPath` 配了却一条记录都没取到（用于第三类错误提示）。"""
    rules = mapping if isinstance(mapping, dict) else {}
    return bool(_text(rules.get("listPath"))) and not _records_of(payload, rules.get("listPath"))


def shape_hint(payload: Any) -> str:
    """响应形状提示（排障用）：顶层键名或顶层类型，不含任何值。"""
    if isinstance(payload, dict):
        keys = [str(key) for key in list(payload.keys())[:10]]
        return f"响应顶层键为 [{', '.join(keys)}]" if keys else "响应是空对象"
    if isinstance(payload, list):
        return f"响应顶层是数组（{len(payload)} 项）"
    return f"响应顶层是 {type(payload).__name__}，不是对象或数组"


def sample_keys(payload: Any, mapping: Any = None, limit: int = 8) -> List[str]:
    """第一条记录的键名（第四类错误提示用：命中 N 条却取不到磁力时，让用户照着填映射）。"""
    rules = mapping if isinstance(mapping, dict) else {}
    rows = _records_of(payload, _text(rules.get("listPath")))
    if not rows:
        return []
    return [str(key) for key in list(rows[0].keys())[:limit]]


def usable_count(items: Any) -> int:
    """**有效可下载条数**：有 `_enclosure` 或 `hash` 的记录才算（`tasks` 只收这些）。"""
    total = 0
    for item in items or []:
        if not isinstance(item, dict):
            continue
        if _text(item.get("_enclosure")) or _text(item.get("hash")):
            total += 1
    return total


# ---------------------------------------------------------------- 协议二：Torznab

def build_torznab_url(source: Dict[str, Any], keyword: str, *, caps: bool = False) -> str:
    """Torznab 请求地址：合并 `t` / `q` / `apikey` 到原 URL 的查询参数上。"""
    url = str(source.get("url") or "").strip()
    parts = urllib.parse.urlsplit(url)
    query = urllib.parse.parse_qsl(parts.query, keep_blank_values=True)
    names = {name for name, _ in query}
    if caps:
        query = [(name, value) for name, value in query if name != "q"]
        if "t" not in names:
            query.append(("t", "caps"))
    else:
        if "t" not in names:
            query.append(("t", "search"))
        query = [(name, value) for name, value in query if name != "q"]
        query.append(("q", str(keyword or "")))
    apikey = str(source.get("apikey") or "").strip()
    if apikey and "apikey" not in names:
        query.append(("apikey", apikey))
    return urllib.parse.urlunsplit((
        parts.scheme, parts.netloc, parts.path,
        urllib.parse.urlencode(query), parts.fragment,
    ))


def _local_name(tag: Any) -> str:
    """去掉命名空间的标签名（`{ns}item` → `item`）。"""
    text = str(tag or "")
    return text.rsplit("}", 1)[-1].lower()


def _children(node: Any, name: str) -> List[Any]:
    """按本地名取子元素（兼容任意命名空间前缀）。"""
    return [child for child in list(node) if _local_name(child.tag) == name]


def _first_text(node: Any, name: str) -> str:
    for child in _children(node, name):
        text = str(child.text or "").strip()
        if text:
            return text
    return ""


def _attrs(node: Any) -> Dict[str, str]:
    """`<torznab:attr name="seeders" value="12"/>` → `{seeders: "12"}`（任意命名空间都认）。"""
    out: Dict[str, str] = {}
    for child in list(node):
        if _local_name(child.tag) != "attr":
            continue
        name = str(child.get("name") or "").strip().lower()
        value = str(child.get("value") or "").strip()
        if name and value and name not in out:
            out[name] = value
    return out


def parse_torznab(text: Any) -> List[Dict[str, Any]]:
    """解析 Torznab / RSS 正文，返回中间结构列表。

    **先做两道安全判定**：正文超限、含 `<!DOCTYPE` / `<!ENTITY` 一律拒绝（抛 `ValueError`）。
    解析用标准库 `xml.etree.ElementTree.fromstring`（不做外部实体解析，也不再放宽）。
    """
    raw = text if isinstance(text, (bytes, bytearray)) else str(text or "").encode("utf-8")
    if len(raw) > MAX_RESPONSE_BYTES:
        raise ValueError(f"响应超过 {MAX_RESPONSE_BYTES // (1024 * 1024)} MB 上限")
    body = raw.decode("utf-8", errors="replace")
    if _XML_FORBIDDEN.search(body):
        raise ValueError("XML 含 DOCTYPE/ENTITY 声明，已拒绝解析")
    try:
        root = ET.fromstring(raw)
    except ET.ParseError as error:
        raise ValueError(f"XML 解析失败：{error}") from error

    items = [node for node in root.iter() if _local_name(node.tag) == "item"]
    out: List[Dict[str, Any]] = []
    for node in items:
        attrs = _attrs(node)
        enclosure_url = ""
        enclosure_length = ""
        for holder in _children(node, "enclosure"):
            enclosure_url = str(holder.get("url") or "").strip()
            enclosure_length = str(holder.get("length") or "").strip()
            if enclosure_url:
                break
        magnet = str(attrs.get("magneturl") or "").strip()
        link = _first_text(node, "link")
        size = parse_size(attrs.get("size")) or parse_size(_first_text(node, "size")) \
            or parse_size(enclosure_length)
        digest = extract_hash({"hash": attrs.get("infohash"), "magnet": magnet,
                               "enclosure": enclosure_url, "link": link})
        if not enclosure_url and not magnet and digest:
            enclosure_url = f"magnet:?xt=urn:btih:{digest}"
        out.append({
            "title": _first_text(node, "title"),
            "_enclosure": enclosure_url or magnet,
            "hash": digest,
            "size": size,
            "seeders": _as_int(attrs.get("seeders"), 0),
            "pubdate": _first_text(node, "pubdate"),
            "page_url": link,
            "cnsub": pick_bool(attrs.get("cnsub"), False),
            "uncensored": False,
        })
    return out


# ---------------------------------------------------------------- HTTP


def _proxy_kwargs(proxy: str) -> Dict[str, str]:
    text = str(proxy or "").strip()
    if not text:
        return {}
    return {"http": text, "https": text}


def _body_digest(response: Any) -> str:
    """非 200 时的**脱敏响应摘要**（前 120 字符，压成一行）。

    上游的 `{"detail": "invalid api key"}` 往往就是唯一线索；不带摘要只能看到 `HTTP 401`,
    用户还得进容器翻日志。摘要先过 `_scrub_text()`（查询串里的密钥形态），调用方
    （`search_source()` / `test_source()`）再按当前源的字面量密钥过一道 `scrub_for_source()`。
    """
    try:
        text = str(getattr(response, "text", "") or "")
    except Exception:
        return ""
    collapsed = _WHITESPACE.sub(" ", text).strip()
    if not collapsed:
        return ""
    return _scrub_text(collapsed[:120])


def _fetch_text(url: str, *, headers: Dict[str, str], verify: bool,
                proxy: str = "") -> Tuple[str, str]:
    """发一次 GET 并返回 `(正文, 失败原因)`；绝不抛异常、绝不打日志泄露密钥。

    注意签名里**不带源配置**：本函数是单测的注入点（`fetcher`），调用方负责拿
    源里的字面量密钥再过一道 `scrub_for_source()`。
    """
    safe_url = _scrub_url(url)
    try:
        from app.sdk.network import RequestUtils

        client = RequestUtils(headers=headers, proxies=_proxy_kwargs(proxy),
                              timeout=TIMEOUT, verify=bool(verify))
        response = client.get_res(url=url, raise_exception=True)
    except Exception as error:
        return "", _scrub_text(f"{type(error).__name__}: {str(error)[:160]}")
    status = _as_int(getattr(response, "status_code", 0), 0)
    if status != 200:
        digest = _body_digest(response)
        reason = f"HTTP {status}（{safe_url}）"
        return "", f"{reason} · {digest}" if digest else reason
    text = str(getattr(response, "text", "") or "")
    if len(text.encode("utf-8", errors="ignore")) > MAX_RESPONSE_BYTES:
        return "", f"响应超过 {MAX_RESPONSE_BYTES // (1024 * 1024)} MB 上限（{safe_url}）"
    return text, ""


def _decode_json(text: str) -> Any:
    """解析 JSON 正文；不是合法 JSON 回 `None`（调用方据此给「响应不是 JSON」）。"""
    try:
        return json.loads(text)
    except Exception:
        return None


def _fetch_bytes_raw(url: str, *, headers: Dict[str, str], verify: bool,
                     proxy: str = "") -> Tuple[Optional[bytes], int, str]:
    """取回原始字节 `(bytes, status, 失败原因)`；不抛异常。"""
    try:
        from app.sdk.network import RequestUtils

        client = RequestUtils(headers=headers, proxies=_proxy_kwargs(proxy),
                              timeout=TIMEOUT, verify=bool(verify))
        response = client.get_res(url=url, raise_exception=True)
    except Exception as error:
        return None, 0, f"{type(error).__name__}: {str(error)[:160]}"
    status = _as_int(getattr(response, "status_code", 0), 0)
    if status != 200:
        return None, status, f"HTTP {status}"
    blob = getattr(response, "content", b"") or b""
    if len(blob) > MAX_RESPONSE_BYTES:
        return None, status, f"种子文件超过 {MAX_RESPONSE_BYTES // (1024 * 1024)} MB 上限"
    if len(blob) < MIN_TORRENT_BYTES:
        return None, status, "返回内容不是种子文件（过短）"
    return bytes(blob), status, ""


def torrent_headers(source: Dict[str, Any], url: str) -> Dict[str, str]:
    """下载 `.torrent` 直链时的请求头：**只有同源 host 才带该源的鉴权头 / 自定义头**。

    跨主机的下载地址（对象存储 / CDN）只带 UA 与 Accept —— 绝不把 API Key 交给第三方。
    """
    headers = {"User-Agent": UA,
               "Accept": "application/x-bittorrent, application/octet-stream, */*"}
    if not isinstance(source, dict):
        return headers
    if host_of(url) and host_of(url) == host_of(source.get("url")):
        for name, value in request_headers(source).items():
            if name.lower() in ("accept", "user-agent"):
                continue
            headers[name] = value
    return headers


def fetch_torrent_bytes(source: Dict[str, Any], url: str, *, proxy: str = "",
                        fetcher: Any = None) -> Tuple[Optional[bytes], str]:
    """下载外部源给的 `.torrent` 直链（**含鉴权头**），返回 `(字节, 失败原因)`。

    为什么不能把直链原样交给下载器：需要 `X-API-Key` / `Authorization` 的地址由 qB 去取
    只会得到 401，下载器不会知道这个源配了什么头。这里按 `source` 取服务端存的请求头，
    在插件侧取回字节再提交，密钥一步都不进前端可见字段。

    失败原因里 401/403 会带 `AUTH_HINT`，让界面能说「种子地址需要鉴权」而不是笼统的
    「下载失败」。
    """
    target = str(url or "").strip()
    if not valid_url(target):
        return None, "种子地址不合法（只支持 http/https）"
    headers = torrent_headers(source, target)
    verify = pick_bool(source.get("verifySsl"), True) if isinstance(source, dict) else True
    fetch = fetcher or _fetch_bytes_raw
    blob, status, why = fetch(target, headers=headers, verify=verify, proxy=proxy)
    if blob:
        if len(blob) > MAX_RESPONSE_BYTES:
            return None, f"种子文件超过 {MAX_RESPONSE_BYTES // (1024 * 1024)} MB 上限"
        if len(blob) < MIN_TORRENT_BYTES:
            return None, "返回内容不是种子文件（过短）"
        return bytes(blob), ""
    reason = scrub_for_source(why or "未知原因", source)
    if status in (401, 403):
        return None, f"{AUTH_HINT}（HTTP {status}），请检查该源的 API Key 与鉴权头设置"
    if status:
        return None, f"种子下载失败（HTTP {status}）：{reason}"
    return None, f"种子下载失败：{reason}"


# ---------------------------------------------------------------- 检索


def _empty(ok: bool = False, message: str = "", **extra: Any) -> Dict[str, Any]:
    """统一的结果形状（`items` 空表的快捷构造）。"""
    return {"ok": ok, "items": [], "message": message, **extra}


def build_source_url(source: Dict[str, Any], keyword: str) -> Tuple[str, str]:
    """按协议拼出真正的请求地址，并做**渲染后的主机 / 协议不变量**断言。

    返回 `(url, 问题)`；问题非空时调用方必须放弃请求。这一条是整个自定义模板的
    SSRF 底线：关键词再怎么能折腾，也只能出现在 path / query 里，改不了主机。
    """
    template = str(source.get("url") or "").strip()
    if not valid_url(template):
        return "", "接口地址不合法（只支持 http/https）"
    problem = template_problem(template)
    if problem:
        return "", problem
    protocol = str(source.get("protocol") or PROTOCOL_JSON).lower()
    if protocol == PROTOCOL_TORZNAB:
        rendered = build_torznab_url(source, keyword)
    else:
        rendered = build_template_url(source, keyword)
    try:
        before = urllib.parse.urlsplit(template)
        after = urllib.parse.urlsplit(rendered)
    except ValueError:
        return "", "接口地址无法解析"
    if (after.scheme, after.netloc) != (before.scheme, before.netloc):
        return "", "渲染后的协议或主机与模板不一致（占位符只能出现在路径与查询参数里）"
    return rendered, ""


def _search_json(source: Dict[str, Any], keyword: str, *, fetch: Any, proxy: str
                 ) -> Dict[str, Any]:
    """JSON / 自定义 REST 的检索（两协议共用一条路，差别只在有没有 `mapping`）。"""
    name = str(source.get("name") or "")
    request_url, problem = build_source_url(source, keyword)
    if not request_url:
        return _empty(message=problem)
    text, why = fetch(request_url, headers=request_headers(source),
                      verify=pick_bool(source.get("verifySsl"), True), proxy=proxy)
    if not text:
        reason = scrub_for_source(why, source) or "请求失败"
        logger.info(f"AVHelper 外部 BT 源 {name} 请求失败：{reason}")
        return _empty(message=reason)
    payload = _decode_json(text)
    if payload is None:
        return _empty(message="响应不是 JSON，请确认接口地址与鉴权头是否正确")
    mapping = source.get("mapping") if isinstance(source.get("mapping"), dict) else {}
    if list_path_missed(payload, mapping):
        hint = shape_hint(payload)
        return _empty(message=f"列表路径 {mapping.get('listPath')} 未命中数组：{hint}")
    items = parse_source_payload(payload, mapping)
    result: Dict[str, Any] = {"ok": True, "items": items, "message": f"命中 {len(items)} 条"}
    result["usableCount"] = usable_count(items)
    if not items:
        result["hint"] = shape_hint(payload)
    elif not result["usableCount"]:
        keys = sample_keys(payload, mapping)
        result["hint"] = f"首条样本键为 [{', '.join(keys)}]" if keys else ""
    return result


def search_source(source: Dict[str, Any], keyword: str, *, limiter: Any = None,
                  proxy: str = "", fetcher: Any = None) -> Dict[str, Any]:
    """检索一个外部源，返回 `{"ok": bool, "items": [...], "message": str}`。

    `items` 已经是 `map_json_item()` / `map_custom_item()` 的中间结构（`tasks` 再交给
    `scoring.candidate_from_external_bt()`）。结果里另带 `usableCount`（有效可下载条数）。

    限流：传了 `limiter`（`ratelimit.RateLimiter`）就按目标域名做**冷却检查 + 节流**，
    被冷却的源直接跳过（不请求、不报错）。
    """
    name = str(source.get("name") or "")
    if source.get("enabled") is False:
        # 兜底：调用方应先用 `enabled_sources()` 过滤；这里再挡一次，停用的源绝不发请求
        return _empty(message="该源已停用")
    issues = source_issues(source)
    if issues:
        return _empty(message="模板 / 请求头校验未通过：" + "；".join(issues))
    url, problem = build_source_url(source, keyword)
    if not url:
        return _empty(message=problem)
    host = host_of(str(source.get("url") or ""))
    if limiter is not None and host:
        try:
            cooling = float(limiter.cooling(host) or 0)
        except Exception:
            cooling = 0.0
        if cooling > 0:
            return _empty(message=f"该源冷却中（约 {int(cooling // 60) + 1} 分钟后重试）")
        try:
            limiter.wait_host(host)
        except Exception as error:
            logger.error(f"AVHelper 外部 BT 源节流失败（{name}）：{_scrub_text(error)}")

    fetch = fetcher or _fetch_text
    protocol = str(source.get("protocol") or PROTOCOL_JSON).lower()
    if protocol == PROTOCOL_TORZNAB:
        text, why = fetch(url, headers=torznab_headers(source), verify=pick_bool(
            source.get("verifySsl"), True), proxy=proxy)
        if not text:
            reason = scrub_for_source(why, source) or "请求失败"
            logger.info(f"AVHelper 外部 BT 源 {name} 请求失败：{reason}")
            return _empty(message=reason)
        try:
            items = parse_torznab(text)
        except ValueError as error:
            reason = scrub_for_source(error, source)
            logger.info(f"AVHelper 外部 BT 源 {name} 解析失败：{reason}")
            return _empty(message=reason)
        return {"ok": True, "items": items, "message": f"命中 {len(items)} 条",
                "usableCount": usable_count(items)}
    return _search_json(source, keyword, fetch=fetch, proxy=proxy)


def test_source(source: Dict[str, Any], keyword: str = DEFAULT_TEST_KEYWORD,
                proxy: str = "", fetcher: Any = None) -> Dict[str, Any]:
    """对单个源做一次连通性测试，返回 `{"ok", "count", "usableCount", "elapsedMs", "message"}`。

    Torznab 先试 `?t=caps`（标准能力查询，几乎不耗索引配额），不被接受再退回一次搜索；
    JSON / 自定义 REST 直接发一次真实查询。四类失败提示分开说：

    1. 模板 / 请求头校验失败（保存前就该拦住的东西）；
    2. HTTP 非 200（带状态码 + 脱敏 URL + 脱敏响应摘要）；
    3. 响应非 JSON / `listPath` 未命中（带顶层键名提示）；
    4. 命中 N 条但**没有一条**可下载（带首条样本键名，照着填字段映射）。

    `usableCount` 是有效可下载条数（有 `_enclosure` 或 `hash`）—— 「连通正常 · 5 条」
    但实际搜种全被丢掉，是 1.1.7 及以前最误导人的一种绿字。
    """
    started = time.time()
    raw = source if isinstance(source, dict) else {}
    issues = source_issues(raw)
    if issues:
        return {"ok": False, "warn": False, "count": 0, "usableCount": 0,
                "elapsedMs": int((time.time() - started) * 1000),
                "message": "模板 / 请求头校验未通过：" + "；".join(issues)}
    rows = normalize_sources([raw])
    if not rows:
        return {"ok": False, "warn": False, "count": 0, "usableCount": 0, "elapsedMs": 0,
                "message": "配置不完整：名称必填，接口地址必须是 http/https"}
    target = rows[0]
    # 「测试连通」与启停无关：用户在设置台关掉某源后仍应能先测一下再决定是否启用
    target["enabled"] = True
    fetch = fetcher or _fetch_text
    verify = pick_bool(target.get("verifySsl"), True)
    if str(target.get("protocol")) == PROTOCOL_TORZNAB:
        caps_url = build_torznab_url(target, keyword, caps=True)
        text, why = fetch(caps_url, headers=torznab_headers(target), verify=verify,
                          proxy=proxy)
        if text and not _XML_FORBIDDEN.search(text):
            elapsed = int((time.time() - started) * 1000)
            return {"ok": True, "warn": False, "count": 0, "usableCount": 0,
                    "elapsedMs": elapsed, "message": "Torznab 能力查询通过（连通正常）"}
        if why:
            logger.info(f"AVHelper 外部 BT 源测试 caps 失败：{scrub_for_source(why, target)}")
    result = search_source(target, keyword, proxy=proxy, fetcher=fetcher)
    elapsed = int((time.time() - started) * 1000)
    items = result.get("items") or []
    count = len(items)
    usable = _as_int(result.get("usableCount"), usable_count(items))
    message = scrub_for_source(result.get("message") or "", target)
    warn = False
    if result.get("ok"):
        if count and not usable:
            warn = True
            keys = str(result.get("hint") or "").strip()
            message = (f"命中 {count} 条但没有一条取到磁力 / 种子链接（有效可下载 0 条），"
                       f"请到「高级设置 · 字段映射」核对字段名"
                       + (f"；{keys}" if keys else ""))
        elif count:
            message = f"连通正常 · 命中 {count} 条（有效可下载 {usable} 条）"
        else:
            hint = str(result.get("hint") or "").strip()
            message = "连通正常 · 命中 0 条" + (f"（{hint}）" if hint else "")
    return {
        "ok": bool(result.get("ok")),
        "warn": warn,
        "count": count,
        "usableCount": usable,
        "elapsedMs": max(0, elapsed),
        "message": message,
    }
