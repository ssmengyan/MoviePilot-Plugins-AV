"""Read SubtitleCat's public search and existing .srt links."""

import re
from concurrent.futures import ThreadPoolExecutor
from secrets import token_urlsafe
from urllib.parse import quote, unquote, urljoin, urlsplit

import requests
from lxml import etree, html

from .projection import BoundedTTLCache
from .subtitlecommon import SubtitleError, browser_file
from .subtitlequery import parse_query

NAME = "SubtitleCat"
ORIGIN = "https://www.subtitlecat.com"
LANGUAGES = ("zh-CN", "zh-TW")
BATCH_SIZE = 8
MAX_AUTO_CHECKS = 24
SCAN_CURSORS = BoundedTTLCache(maxsize=32, ttl=600)
MAX_PAGE = 2 * 1024 * 1024
MAX_SRT = 2 * 1024 * 1024
TIMEOUT = (4, 8)
SIZE_TIMEOUT = (2, 2)
HEADERS = {"User-Agent": "Mozilla/5.0", "Referer": f"{ORIGIN}/"}
SRT_TIMING = re.compile(
    rb"(?m)^[ \t]*\d{2,}:\d{2}:\d{2}[,.]\d{3}[ \t]+-->[ \t]+\d{2,}:\d{2}:\d{2}[,.]\d{3}"
)


class SubtitleCatError(SubtitleError):
    """A validation or upstream error that can be shown in the subtitle view."""


class _Blocked(SubtitleCatError):
    """Stop the scan instead of treating a block as an unavailable language list."""


def _check_cooldown(limiter):
    if limiter.cooling(ORIGIN) > 0:
        reason = limiter.blocked_reason(ORIGIN)
        raise _Blocked(f"SubtitleCat 处于冷却中（{reason or '访问受限'}），请稍后重试。")


def _check_response(limiter, status):
    if status in (403, 429):
        limiter.note_blocked(ORIGIN, reason=f"HTTP {status}")
        raise _Blocked(f"SubtitleCat 返回 HTTP {status}，已暂停请求并进入冷却。")


def _file_path(value: str, suffix: str, *, base: str = f"{ORIGIN}/") -> str:
    """Accept only a single .html or .srt filename under SubtitleCat's numeric folders."""
    if not value or len(value) > 1024 or any(ord(char) < 32 for char in value):
        return ""
    try:
        url = urlsplit(urljoin(base, value))
        path = unquote(url.path, errors="strict")
    except (ValueError, UnicodeError):
        return ""
    if (url.scheme != "https" or url.netloc not in ("www.subtitlecat.com", "subtitlecat.com")
            or url.query or url.fragment):
        return ""
    if not re.fullmatch(rf"/subs/[0-9]+/[^/\\%?#\x00-\x1f\x7f]+\.{suffix}", path, re.I):
        return ""
    return quote(path, safe="/")


def _fetch(path: str, *, limiter, proxy: str, max_size: int, params: dict | None = None) -> bytes:
    _check_cooldown(limiter)
    proxies = {"http": proxy, "https": proxy} if proxy else None
    try:
        with requests.get(f"{ORIGIN}{path}", params=params, headers=HEADERS,
                          proxies=proxies, timeout=TIMEOUT, stream=True,
                          allow_redirects=False) as response:
            _check_response(limiter, response.status_code)
            if response.status_code != 200:
                raise SubtitleCatError(f"SubtitleCat 返回 HTTP {response.status_code}，请稍后重试。")
            data = bytearray()
            for chunk in response.iter_content(65536):
                data.extend(chunk)
                if len(data) > max_size:
                    raise SubtitleCatError("SubtitleCat 返回的文件超出大小限制。")
            return bytes(data)
    except requests.RequestException as exc:
        raise SubtitleCatError("无法连接 SubtitleCat，请检查网络或 AV Helper 的代理设置。") from exc


def _document(path: str, *, limiter, proxy: str, params: dict | None = None) -> html.HtmlElement:
    content = _fetch(path, proxy=proxy, max_size=MAX_PAGE, params=params, limiter=limiter)
    try:
        return html.fromstring(content, parser=html.HTMLParser(encoding="utf-8"))
    except (etree.ParserError, ValueError) as exc:
        raise SubtitleCatError("无法读取 SubtitleCat 页面。") from exc


def _candidate(entry: tuple[str, str, str], *, limiter, proxy: str, languages) -> dict:
    title, path, size = entry
    result = {"title": title, "url": f"{ORIGIN}{path}", "sourceSize": size, "languages": []}
    try:
        document = _document(path, proxy=proxy, limiter=limiter)
        rows = document.find_class("sub-single")
        if not rows:
            raise SubtitleCatError("无法读取 SubtitleCat 的语言列表。")
    except _Blocked:
        raise
    except SubtitleCatError:
        return {**result, "unavailable": True}
    for language in languages:
        for row in rows:
            anchors = row.xpath(".//a[@id=$id and @href]", id=f"download_{language}")
            download = next(
                (file for anchor in anchors
                 if (file := _file_path(anchor.get("href"), "srt", base=result["url"]))),
                "",
            )
            if download:
                result["languages"].append({"code": language, "path": download})
                break
            if row.xpath(".//button[@id=$id and not(@disabled)]", id=language):
                result["languages"].append({"code": language, "path": ""})
                break
    return result


def _download_size(path: str, *, limiter, proxy: str) -> int | None:
    """Read the size of an individual SRT without fetching its body."""
    _check_cooldown(limiter)
    proxies = {"http": proxy, "https": proxy} if proxy else None
    try:
        with requests.head(
            f"{ORIGIN}{path}", headers={**HEADERS, "Accept-Encoding": "identity"},
            proxies=proxies, timeout=SIZE_TIMEOUT, allow_redirects=False,
        ) as response:
            _check_response(limiter, response.status_code)
            if response.status_code != 200 or response.headers.get("Content-Encoding", "identity") != "identity":
                return None
            length = int(response.headers.get("Content-Length", "0"))
            return length if 0 < length <= MAX_SRT else None
    except _Blocked:
        raise
    except (requests.RequestException, ValueError):
        return None


def _add_download_sizes(candidates: list[dict], *, limiter, proxy: str) -> None:
    downloads = [
        language for candidate in candidates for language in candidate["languages"]
        if language["path"]
    ]
    if not downloads:
        return
    paths = list(dict.fromkeys(language["path"] for language in downloads))
    with ThreadPoolExecutor(max_workers=min(6, len(paths))) as executor:
        results = executor.map(lambda path: _download_size(path, proxy=proxy, limiter=limiter), paths)
        sizes = dict(zip(paths, results, strict=True))
    for language in downloads:
        size = sizes[language["path"]]
        if size is not None:
            language["sizeBytes"] = size


def search(value: str, *, limiter, proxy: str = "", languages=LANGUAGES) -> dict:
    try:
        number, match = parse_query(value)
    except ValueError as exc:
        raise SubtitleCatError(str(exc)) from exc
    document = _document("/index.php", proxy=proxy, params={"search": number}, limiter=limiter)
    tables = document.find_class("sub-table")
    if not tables:
        raise SubtitleCatError("无法读取 SubtitleCat 的搜索结果。")
    entries = {}
    for table in tables:
        for anchor in table.xpath(".//td/a[@href]"):
            path = _file_path(anchor.get("href"), "html")
            title = " ".join(anchor.text_content().split())
            if title and path and (match is None or match.search(title) or match.search(unquote(path).rsplit("/", 1)[-1])):
                row = anchor.xpath("ancestor::tr[1]")
                metrics = row[0].find_class("sub-table__metric-value") if row else []
                size = next((text for metric in metrics
                             if re.fullmatch(r"[0-9]+(?:[.,][0-9]+)?\s*(?:B|KB|MB|GB)", text := " ".join(metric.text_content().split()), re.I)), "")
                entries.setdefault(path, (title, path, size))

    if not entries:
        return {"number": number, "candidates": [], "truncated": False}
    return _scan(number, tuple(entries.values()), 0, languages=tuple(languages),
                 proxy=proxy, limit=MAX_AUTO_CHECKS, limiter=limiter)


def _scan(number, entries, checked, *, languages, proxy, limit, limiter):
    candidates = []
    end = min(checked + limit, len(entries))
    with ThreadPoolExecutor(max_workers=2) as executor:
        while checked < end:
            next_index = min(checked + BATCH_SIZE, end)
            batch = list(executor.map(
                lambda entry: _candidate(entry, proxy=proxy, languages=languages, limiter=limiter),
                entries[checked:next_index],
            ))
            checked = next_index
            candidates.extend(batch)
            if any(language["path"] for item in batch for language in item["languages"]):
                break

    _add_download_sizes(candidates, proxy=proxy, limiter=limiter)
    scan = {"checked": checked, "total": len(entries)}
    if checked < len(entries):
        cursor = token_urlsafe(24)
        SCAN_CURSORS.set(cursor, (number, entries, checked, languages, proxy))
        scan["cursor"] = cursor
    return {"number": number, "candidates": candidates, "truncated": False, "scan": scan}


def continue_search(cursor: str, *, limiter, proxy: str, languages) -> dict:
    scan = SCAN_CURSORS.get(cursor)
    if not scan or scan[3:] != (tuple(languages), proxy):
        raise SubtitleCatError("继续检查已失效，请重新搜索。")
    number, entries, checked, _, _ = scan
    return _scan(number, entries, checked, languages=tuple(languages), proxy=proxy, limit=BATCH_SIZE, limiter=limiter)


def download(path: str, *, limiter, proxy: str = "") -> dict:
    # Require the canonical form returned by search before making any request.
    if not path.startswith("/subs/") or _file_path(path, "srt") != path:
        raise SubtitleCatError("无效的 SubtitleCat 字幕链接。")
    content = _fetch(path, proxy=proxy, max_size=MAX_SRT, limiter=limiter)
    timing_sample = content
    if content.startswith((b"\xff\xfe", b"\xfe\xff")):
        try:
            timing_sample = content.decode("utf-16").encode("utf-8")
        except UnicodeError as exc:
            raise SubtitleCatError("SubtitleCat 返回的字幕编码无效。") from exc
    if timing_sample.lstrip(b"\xef\xbb\xbf \t\r\n").startswith(b"<") or not SRT_TIMING.search(timing_sample):
        raise SubtitleCatError("SubtitleCat 没有返回有效的 .srt 字幕。")
    filename = unquote(path.rsplit("/", 1)[-1])
    filename = re.sub(r'[<>:"|*]', "_", filename)
    return browser_file(filename, content)
