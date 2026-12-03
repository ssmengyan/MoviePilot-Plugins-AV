"""外部 BT / 资源库标准接口（v1.1.0 阶段三，Issue #5）。

两条**通用标准协议**，不写任何易失效的站点爬虫：

1. `protocol == "json"`：极简 HTTP JSON API —— 站点/自建网关返回一个列表或 `items` /
   `results` / `data` / `torrents` / `magnets` 里的列表；字段名宽容映射（见 `map_json_item()`）。
2. `protocol == "torznab"`：标准 Torznab（Jackett / Prowlarr / Bitmagnet 等都实现），
   解析 RSS `<channel>/<item>` 与 `<torznab:attr>`。

安全与运行约束（每条都对应一个单测）：

* 只允许 `http(s)://` 且带合法主机名的地址（`file://` / `ftp://` / 裸路径一律拒绝）；
* 响应正文限读 `MAX_RESPONSE_BYTES`（2 MB），超限直接放弃；
* XML **显式拒绝**含 `<!DOCTYPE` / `<!ENTITY` 的正文（防 XXE），再用标准库解析；
* 密钥只走请求头（JSON 协议）或标准查询参数（Torznab 要求 `apikey=`），
  **任何日志 / 返回消息都不含密钥原文**（见 `_scrub_text()` / `_scrub_url()`）；
* 每个源的检索都经传入的 `ratelimit.RateLimiter` 按目标域名节流与冷却检查，
  本模块不写裸 `time.sleep`。

模块顶只用标准库 + 宿主日志；HTTP 工具在使用处延迟导入，纯函数可在无宿主环境单测。
"""

import json
import re
import time
import urllib.parse
import xml.etree.ElementTree as ET
from typing import Any, Dict, List, Tuple

from app.sdk.logging import logger

from .projection import pick_bool

#: 外部 BT 源在插件 `Store` 的 `kv` 表里的键
BT_SOURCES_KEY = "bt_sources"

PROTOCOL_JSON = "json"
PROTOCOL_TORZNAB = "torznab"
PROTOCOLS = (PROTOCOL_JSON, PROTOCOL_TORZNAB)
PROTOCOL_LABELS = {PROTOCOL_JSON: "JSON API", PROTOCOL_TORZNAB: "Torznab"}

#: 单次请求超时（秒）
TIMEOUT = 10
#: 响应正文上限（2 MB）：外部源不受我们控制，必须限读
MAX_RESPONSE_BYTES = 2 * 1024 * 1024
#: 连通性测试用的默认关键词（任意合法番号即可，只要源能返回结果）
DEFAULT_TEST_KEYWORD = "SSIS-001"

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")

#: JSON 响应里可能装列表的键（顺序即尝试顺序）
_LIST_KEYS = ("items", "results", "data", "torrents", "magnets")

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


# ---------------------------------------------------------------- 脱敏


def _scrub_text(value: Any) -> str:
    """把要进日志/返回消息的文本里的 `apikey=…` 抹成 `apikey=***`。"""
    return _SECRET_QUERY.sub(r"\1***", str(value or ""))


def _scrub_url(url: Any) -> str:
    """URL 进日志前先抹掉查询串里的密钥。"""
    return _scrub_text(url)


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


def normalize_sources(raw: Any) -> List[Dict[str, Any]]:
    """把任意形状的外部源配置归一成标准列表（保存前与读取后都过它）。

    规则：

    * 名称必填（空名的条目直接丢弃 —— 界面上没法区分，也用不上）；
    * `protocol` 只认 `json` / `torznab`，其余回落 `json`；
    * `url` 必须是 `http(s)://` 且带主机名，**非法地址的条目丢弃**（记 info 日志）；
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
        protocol = str(item.get("protocol") or PROTOCOL_JSON).strip().lower()
        if protocol not in PROTOCOLS:
            protocol = PROTOCOL_JSON
        out.append({
            "id": _source_id(item, index, used),
            "name": name,
            "protocol": protocol,
            "url": url,
            "apikey": str(item.get("apikey") or "").strip(),
            "enabled": pick_bool(item.get("enabled"), True),
            "priority": _as_int(item.get("priority"), index + 1),
            "verifySsl": pick_bool(item.get("verifySsl"), True),
        })
    return out


def enabled_sources(sources: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """只留启用的源，按 `priority` 升序（同优先级保持配置顺序）。"""
    rows = [item for item in (sources or []) if isinstance(item, dict) and item.get("enabled", True)]
    return sorted(rows, key=lambda item: _as_int(item.get("priority"), 999))


def public_sources(sources: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """给 `/bootstrap` 的摘要：**不含 `apikey`**，只给「有没有配密钥」。"""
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
    """从记录里取 40 位 info hash（`hash` / `info_hash` / `infoHash` / 磁力里的 `btih:`）。"""
    if not isinstance(item, dict):
        return ""
    for key in ("hash", "info_hash", "infoHash", "infohash"):
        value = str(item.get(key) or "").strip()
        if _HASH40.match(value):
            return value.lower()
    for key in ("magnet", "enclosure", "download_url", "url", "link", "magneturl"):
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


# ---------------------------------------------------------------- 协议一：JSON

_JSON_PLACEHOLDERS = ("{keyword}", "{q}")


def build_json_url(source: Dict[str, Any], keyword: str) -> str:
    """JSON 协议的请求地址。

    * URL 里有 `{keyword}` / `{q}` 占位符 → 直接替换（模板形态）；
    * 否则把 `q=<keyword>` 追加进查询参数（保留原 URL 已有的参数）。
    """
    url = str(source.get("url") or "").strip()
    token = urllib.parse.quote(str(keyword or ""), safe="")
    if any(mark in url for mark in _JSON_PLACEHOLDERS):
        for mark in _JSON_PLACEHOLDERS:
            url = url.replace(mark, token)
        return url
    parts = urllib.parse.urlsplit(url)
    query = urllib.parse.parse_qsl(parts.query, keep_blank_values=True)
    if not any(name == "q" for name, _ in query):
        query.append(("q", str(keyword or "")))
    return urllib.parse.urlunsplit((
        parts.scheme, parts.netloc, parts.path,
        urllib.parse.urlencode(query), parts.fragment,
    ))


def json_headers(source: Dict[str, Any]) -> Dict[str, str]:
    """JSON 协议的请求头：密钥只走请求头，绝不拼进 URL（避免进日志）。"""
    headers = {"User-Agent": UA, "Accept": "application/json"}
    apikey = str(source.get("apikey") or "").strip()
    if apikey:
        headers["X-API-Key"] = apikey
        headers["Authorization"] = f"Bearer {apikey}"
    return headers


def _records_of(payload: Any) -> List[Dict[str, Any]]:
    """从响应里挖出记录列表：顶层数组，或几个常见键下的数组（`data` 里还能再套一层）。"""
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
    """把 JSON 协议的一条记录映射成统一中间结构（`scoring` 再转成候选）。"""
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


def parse_json_payload(payload: Any) -> List[Dict[str, Any]]:
    """JSON 响应 → 中间结构列表（空记录丢弃）。"""
    out: List[Dict[str, Any]] = []
    for item in _records_of(payload):
        mapped = map_json_item(item)
        if mapped:
            out.append(mapped)
    return out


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


def _fetch_text(url: str, *, headers: Dict[str, str], verify: bool,
                proxy: str = "") -> Tuple[str, str]:
    """发一次 GET 并返回 `(正文, 失败原因)`；绝不抛异常、绝不打日志泄露密钥。"""
    safe_url = _scrub_url(url)
    try:
        from app.sdk.network import RequestUtils

        client = RequestUtils(headers=headers, proxies=_proxy_kwargs(proxy),
                              timeout=TIMEOUT, verify=bool(verify))
        response = client.get_res(url=url, raise_exception=True)
    except Exception as error:
        return "", f"{type(error).__name__}: {_scrub_text(error)[:160]}"
    status = _as_int(getattr(response, "status_code", 0), 0)
    if status != 200:
        return "", f"HTTP {status}（{safe_url}）"
    text = str(getattr(response, "text", "") or "")
    if len(text.encode("utf-8", errors="ignore")) > MAX_RESPONSE_BYTES:
        return "", f"响应超过 {MAX_RESPONSE_BYTES // (1024 * 1024)} MB 上限（{safe_url}）"
    return text, ""


def _decode_json(text: str) -> Any:
    try:
        return json.loads(text)
    except Exception:
        return None


# ---------------------------------------------------------------- 检索


def search_source(source: Dict[str, Any], keyword: str, *, limiter: Any = None,
                  proxy: str = "", fetcher: Any = None) -> Dict[str, Any]:
    """检索一个外部源，返回 `{"ok": bool, "items": [...], "message": str}`。

    `items` 已经是 `map_json_item()` 的中间结构（`tasks` 再交给
    `scoring.candidate_from_external_bt()`）。

    限流：传了 `limiter`（`ratelimit.RateLimiter`）就按目标域名做**冷却检查 + 节流**，
    被冷却的源直接跳过（不请求、不报错）。
    """
    name = str(source.get("name") or "")
    if source.get("enabled") is False:
        # 兜底：调用方应先用 `enabled_sources()` 过滤；这里再挡一次，停用的源绝不发请求
        return {"ok": False, "items": [], "message": "该源已停用"}
    if not valid_url(source.get("url")):
        return {"ok": False, "items": [], "message": "接口地址不合法（只支持 http/https）"}
    url = str(source.get("url") or "")
    host = host_of(url)
    if limiter is not None and host:
        try:
            cooling = float(limiter.cooling(host) or 0)
        except Exception:
            cooling = 0.0
        if cooling > 0:
            return {"ok": False, "items": [],
                    "message": f"该源冷却中（约 {int(cooling // 60) + 1} 分钟后重试）"}
        try:
            limiter.wait_host(host)
        except Exception as error:
            logger.error(f"AVHelper 外部 BT 源节流失败（{name}）：{_scrub_text(error)}")

    fetch = fetcher or _fetch_text
    protocol = str(source.get("protocol") or PROTOCOL_JSON).lower()
    if protocol == PROTOCOL_TORZNAB:
        request_url = build_torznab_url(source, keyword)
        text, why = fetch(request_url, headers={"User-Agent": UA}, verify=pick_bool(
            source.get("verifySsl"), True), proxy=proxy)
        if not text:
            logger.info(f"AVHelper 外部 BT 源 {name} 请求失败：{_scrub_text(why)}")
            return {"ok": False, "items": [], "message": _scrub_text(why) or "请求失败"}
        try:
            items = parse_torznab(text)
        except ValueError as error:
            logger.info(f"AVHelper 外部 BT 源 {name} 解析失败：{_scrub_text(error)}")
            return {"ok": False, "items": [], "message": _scrub_text(error)}
        return {"ok": True, "items": items, "message": f"命中 {len(items)} 条"}

    request_url = build_json_url(source, keyword)
    text, why = fetch(request_url, headers=json_headers(source), verify=pick_bool(
        source.get("verifySsl"), True), proxy=proxy)
    if not text:
        logger.info(f"AVHelper 外部 BT 源 {name} 请求失败：{_scrub_text(why)}")
        return {"ok": False, "items": [], "message": _scrub_text(why) or "请求失败"}
    payload = _decode_json(text)
    if payload is None:
        return {"ok": False, "items": [], "message": "响应不是 JSON"}
    items = parse_json_payload(payload)
    return {"ok": True, "items": items, "message": f"命中 {len(items)} 条"}


def test_source(source: Dict[str, Any], keyword: str = DEFAULT_TEST_KEYWORD,
                proxy: str = "", fetcher: Any = None) -> Dict[str, Any]:
    """对单个源做一次连通性测试，返回 `{"ok", "count", "elapsedMs", "message"}`。

    Torznab 先试 `?t=caps`（标准能力查询，几乎不耗索引配额），不被接受再退回一次搜索；
    JSON 直接发一次查询。错误消息一律脱敏（不含 `apikey` 原文）。
    """
    started = time.time()
    rows = normalize_sources([source if isinstance(source, dict) else {}])
    if not rows:
        return {"ok": False, "count": 0, "elapsedMs": 0,
                "message": "配置不完整：名称必填，接口地址必须是 http/https"}
    target = rows[0]
    # 「测试连通」与启停无关：用户在设置台关掉某源后仍应能先测一下再决定是否启用
    target["enabled"] = True
    fetch = fetcher or _fetch_text
    verify = pick_bool(target.get("verifySsl"), True)
    if str(target.get("protocol")) == PROTOCOL_TORZNAB:
        caps_url = build_torznab_url(target, keyword, caps=True)
        text, why = fetch(caps_url, headers={"User-Agent": UA}, verify=verify, proxy=proxy)
        if text and not _XML_FORBIDDEN.search(text):
            elapsed = int((time.time() - started) * 1000)
            return {"ok": True, "count": 0, "elapsedMs": elapsed,
                    "message": "Torznab 能力查询通过（连通正常）"}
        if why:
            logger.info(f"AVHelper 外部 BT 源测试 caps 失败：{_scrub_text(why)}")
    result = search_source(target, keyword, proxy=proxy, fetcher=fetcher)
    elapsed = int((time.time() - started) * 1000)
    message = _scrub_text(result.get("message") or "")
    return {
        "ok": bool(result.get("ok")),
        "count": len(result.get("items") or []),
        "elapsedMs": max(0, elapsed),
        "message": message,
    }
