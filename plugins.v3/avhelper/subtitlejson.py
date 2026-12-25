"""Public HTTPS JSON subtitle sources configured by the administrator."""

import json
import re
import ssl
from secrets import token_urlsafe
from urllib.parse import quote, urljoin, urlsplit

import idna
from urllib3 import HTTPSConnectionPool
from urllib3.exceptions import HTTPError

from .projection import BoundedTTLCache
from .subtitlecommon import (MAX_DOWNLOAD, SubtitleError, browser_file, language_allowed,
                             language_code, subtitle_filename, upload_time)
from .subtitlehttp import public_addresses
from .subtitlequery import parse_query

TICKETS = BoundedTTLCache(maxsize=1024, ttl=600)
MAX_RESULTS = 30
FIELDS = {"results": "", "title": "title", "download": "downloadUrl", "language": "language",
          "size": "sizeBytes", "page": "url", "uploadedAt": "uploadedAt", "filename": "filename"}


def _https_url(url):
    try:
        parts = urlsplit(url)
        if (parts.scheme != "https" or not parts.hostname or parts.port not in (None, 443)
                or parts.username is not None or parts.password is not None or "#" in url
                or re.search(r"[\s\\\x00-\x1f\x7f]", url)):
            return None
        host = idna.encode(parts.hostname, uts46=True).decode("ascii")
        if "." in host:
            return parts._replace(netloc=host)
    except ValueError:
        pass
    return None


def normalize_search_url(value):
    url = value.strip() if isinstance(value, str) else ""
    if len(url) > 1500:
        raise SubtitleError("搜索接口地址不能超过 1500 个字符。")
    parts = _https_url(url)
    if not parts:
        raise SubtitleError("搜索接口地址无效，请检查 HTTPS 地址和域名。")
    if "{number}" not in parts.path + "?" + parts.query:
        raise SubtitleError("请在搜索接口的路径或查询参数中加入 {number}。")
    safe = "/?:@!$&'()*+,;=[]%{}"
    try:
        url = parts._replace(path=quote(parts.path or "/", safe=safe),
                             query=quote(parts.query, safe=safe)).geturl()
    except UnicodeError as exc:
        raise SubtitleError("搜索接口地址含有无效字符。") from exc
    if len(url) > 1500:
        raise SubtitleError("转换后的搜索接口地址不能超过 1500 个字符。")
    return url


def config(source):
    key, name, url, raw = (source.get(field) for field in ("type", "name", "searchUrl", "fields"))
    if not all(isinstance(value, str) for value in (key, name, url, raw)):
        return None
    name, raw = name.strip(), raw.strip()
    if not (re.fullmatch(r"json-[a-f0-9]{16}", key) and 0 < len(name) <= 80 and len(raw) <= 1000):
        return None
    try:
        url = normalize_search_url(url)
        fields = json.loads(raw) if raw else {}
    except ValueError:
        return None
    if not isinstance(fields, dict) or any(
        field not in FIELDS or not isinstance(path, str) or
        not re.fullmatch(r"(?:[\w-]+(?:\.[\w-]+)*)?", path)
        for field, path in fields.items()
    ) or any(field in fields and not fields[field] for field in ("title", "language", "download")):
        return None
    return {"type": key, "enabled": source.get("enabled") is not False,
            "name": name, "searchUrl": url, "fields": raw}


def origin(source):
    return f"https://{urlsplit(source['searchUrl']).hostname}"


def _read(url, ceiling, accept):
    parts = _https_url(url)
    if not parts:
        raise SubtitleError("自定义源仅支持公开 HTTPS 地址。")
    host = parts.hostname
    try:
        addresses = public_addresses(host, 443)
        if not addresses:
            raise SubtitleError("自定义源的地址不在公网。")
        request_target = parts.path or "/"
        if parts.query:
            request_target += "?" + parts.query
        # Connect to the checked IP while using the original hostname for TLS and HTTP.
        for address in addresses[:4]:
            with HTTPSConnectionPool(str(address), port=443, server_hostname=host, assert_hostname=host,
                                     ssl_context=ssl.create_default_context()) as pool:
                try:
                    response = pool.request("GET", request_target, headers={"Host": host, "Accept": accept},
                                            timeout=5, redirect=False, retries=False, preload_content=False)
                except (HTTPError, OSError):
                    continue
                try:
                    if response.status != 200:
                        raise SubtitleError(f"自定义源返回 HTTP {response.status}。")
                    content = response.read(ceiling + 1, decode_content=False)
                    if len(content) > ceiling:
                        raise SubtitleError("自定义源返回的数据超出大小限制。")
                    return content, response.headers.get("Content-Disposition", "")
                finally:
                    response.close()
    except SubtitleError:
        raise
    except (HTTPError, OSError, ValueError) as exc:
        raise SubtitleError("无法读取自定义字幕源。") from exc
    raise SubtitleError("无法连接自定义字幕源。")


def _get(data, path):
    if not path:
        return data
    for field in path.split("."):
        data = data.get(field) if isinstance(data, dict) else None
    return data


def _same_host_url(value, base, host):
    if not isinstance(value, str) or not value.strip():
        return ""
    try:
        parts = _https_url(urljoin(base, value))
    except ValueError:
        return ""
    return parts.geturl() if parts and parts.hostname == host else ""


def search(number, source, languages):
    number, match = parse_query(number)
    search_url = source["searchUrl"].replace("{number}", quote(number, safe=""))
    content, _ = _read(search_url, 2 * 1024 * 1024, "application/json")
    fields = {**FIELDS, **json.loads(source["fields"] or "{}")}
    try:
        rows = _get(json.loads(content), fields["results"])
    except ValueError as exc:
        raise SubtitleError("自定义源没有返回有效的 JSON。") from exc
    if not isinstance(rows, list):
        raise SubtitleError("自定义源的结果字段必须是数组。")
    host = urlsplit(search_url).hostname
    candidates = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        item = {key: _get(row, path) for key, path in fields.items() if path and key != "results"}
        title, filename = (str(item.get(key) or "")[:400] for key in ("title", "filename"))
        if not (title or filename) or (match is not None and not (match.search(title) or match.search(filename))):
            continue
        code = language_code(item.get("language"))
        if not language_allowed(code, languages):
            continue
        address = _same_host_url(item.get("download"), search_url, host)
        if not address:
            continue
        if len(candidates) == MAX_RESULTS:
            return {"number": number, "candidates": candidates, "truncated": True}

        token = token_urlsafe(24)
        title = title or filename
        TICKETS.set(token, (source["type"], source["searchUrl"], address, filename, title))
        language = {"code": code, "path": token, "title": title}
        size = str(item.get("size") or "")
        if re.fullmatch(r"[0-9]{1,12}", size) and 0 < int(size) <= MAX_DOWNLOAD:
            language["sizeBytes"] = int(size)
        candidates.append({
            "id": token, "title": title, "languages": [language],
            "url": _same_host_url(item.get("page"), search_url, host),
            "uploadedAt": upload_time(item.get("uploadedAt")),
        })
    return {"number": number, "candidates": candidates, "truncated": False}


def download(source, token):
    ticket = TICKETS.get(token)
    if not ticket or ticket[:2] != (source["type"], source["searchUrl"]):
        raise SubtitleError("字幕下载链接已失效，请重新搜索。")
    _, _, address, filename, title = ticket
    content, disposition = _read(address, MAX_DOWNLOAD, "*/*")
    if not content:
        raise SubtitleError("站点返回的字幕文件为空。")
    name = subtitle_filename(filename, disposition, address, title, content)
    return browser_file(name, content)
