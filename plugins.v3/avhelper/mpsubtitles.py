"""MoviePilot's standalone subtitle search and browser downloads."""

import asyncio
import re
from contextlib import nullcontext
from datetime import datetime, timezone
from secrets import token_urlsafe
from threading import Lock
from types import SimpleNamespace
from urllib.parse import parse_qs, parse_qsl, unquote, urlencode, urljoin, urlsplit, urlunsplit
from weakref import WeakValueDictionary

import requests
from app.sdk.config import settings as host_settings
from app.sdk.logging import logger
from app.sdk.network import SitesHelper
from lxml import etree, html
from urllib3.exceptions import HTTPError

from .projection import BoundedTTLCache
from .ptsquare import is_blocked_note
from .sitesearch import ADAPTER_MTEAM, UA, detect_adapter, int_of, mteam_api_host
from .subtitlecommon import (MAX_DOWNLOAD, SubtitleError, browser_file, language_allowed,
                             language_code, subtitle_filename, upload_time)
from .subtitlequery import parse_query
from .subtitlehttp import public_get

TICKETS = BoundedTTLCache(maxsize=1024, ttl=600)
MAX_RESULTS_PER_SITE = 30
MTEAM_PAGE_SIZE = 20
# M-Team's /api/subtitle/langs returns these IDs instead of language codes.
MTEAM_LANGUAGE_CODES = {"6": "en", "15": "ja", "16": "ko", "18": "und", "25": "zh-CN", "28": "zh-TW"}

_site_locks = WeakValueDictionary()
_site_locks_guard = Lock()


class _SiteBlocked(SubtitleError):
    """A site refused a search and must enter cooldown."""


def _native_method(chain):
    method = getattr(chain, "search_subtitles", None)
    return method if callable(method) else None


def _generic_page(site):
    return bool(site.get("cookie") and _site_url(site))


def source_description(site, chain):
    if detect_adapter(site) == ADAPTER_MTEAM:
        return "馒头字幕接口" if site.get("apikey") else ""
    if site.get("subtitles") and _native_method(chain):
        return "MoviePilot 原生字幕搜索"
    return "通用 PT 字幕页（未验证）" if _generic_page(site) else ""


def sources(chain=None) -> dict:
    try:
        indexers = SitesHelper().get_indexers() or []
    except Exception as exc:
        logger.warning(f"AVHelper 无法读取 MoviePilot 字幕站点（{type(exc).__name__}）")
        return {}
    return {
        f"mp:{site['id']}": site for site in indexers
        if site.get("name") and type(site.get("id")) is int and site["id"] > 0
        and source_description(site, chain)
    }


def _origin(url):
    try:
        parts = urlsplit(str(url or ""))
        if parts.scheme in ("https", "http") and parts.hostname and not parts.username and not parts.password:
            return parts.scheme, parts.hostname, parts.port or (443 if parts.scheme == "https" else 80)
    except ValueError:
        pass
    return None


def _public_page(url, site_url) -> str:
    if not _origin(url) or _origin(url) != _origin(site_url):
        return ""
    parts = urlsplit(url)
    # A tracker permalink may need its resource id, but never its auth parameters.
    if any(key.lower() not in {"id", "tid", "torrentid", "search"} for key, _ in parse_qsl(parts.query)):
        return ""
    return urlunsplit(parts._replace(fragment=""))


def _language(value, site: dict) -> str:
    text = str(value or "").strip().lower().replace("_", "-")
    if text in MTEAM_LANGUAGE_CODES and detect_adapter(site) == ADAPTER_MTEAM:
        return MTEAM_LANGUAGE_CODES[text]
    return language_code(value)


def _site_url(site: dict) -> str:
    return next((str(site[k]) for k in ("url", "domain") if _origin(site.get(k))), "")


def _search_nexus(number: str, site: dict, languages: list[str]) -> list:
    number, match = parse_query(number)
    origin = _site_url(site)
    if not origin or not site.get("cookie"):
        return []
    page = urljoin(origin.rstrip("/") + "/", "subtitles.php") + "?" + urlencode({"search": number})
    try:
        with requests.get(page, headers={"Cookie": site["cookie"], "User-Agent": site.get("ua") or UA},
                          proxies=getattr(host_settings, "PROXY", None) if site.get("proxy") else None,
                          allow_redirects=False, timeout=(5, 12), stream=True) as response:
            status = response.status_code
            if 300 <= status < 400:
                raise SubtitleError(f"字幕页返回跳转（HTTP {status}），请检查 MoviePilot 中的站点地址和登录状态。")
            if status == 429:
                raise _SiteBlocked("字幕页请求失败（HTTP 429）。")
            if status == 403:
                raise _SiteBlocked("字幕页拒绝访问（HTTP 403），请检查 MoviePilot 中的站点登录状态。")
            if status == 401:
                raise SubtitleError(f"字幕页拒绝访问（HTTP {status}），请检查 MoviePilot 中的站点登录状态。")
            if status != 200:
                raise SubtitleError(f"字幕页请求失败（HTTP {status}）。")
            body = bytearray()
            for chunk in response.iter_content(64 * 1024):
                body.extend(chunk)
                if len(body) > 2 * 1024 * 1024:
                    raise SubtitleError("字幕页超出大小限制。")
    except requests.RequestException as exc:
        raise SubtitleError(f"{site['name']}字幕页请求失败。") from exc
    if not body:
        raise SubtitleError("站点返回了空的字幕页。")
    try:
        tree = html.fromstring(bytes(body), parser=html.HTMLParser(encoding="utf-8"))
    except etree.ParserError as exc:
        raise SubtitleError("无法读取站点字幕页。") from exc
    if tree.xpath('//form[.//input[@type="password"] or contains(@action,"takelogin.php")]'):
        raise SubtitleError("站点返回登录页，请更新 MoviePilot 中的站点登录信息。")
    links = tree.xpath('//tr//a[contains(@href,"downloadsubs.php")]')
    empty = re.search(
        r"(?:没有(?:找到)?|找不到|暂无|暫無|尚無|沒有(?:找到)?)\s*字幕"
        r"|no\s+(?:matching\s+)?subtitles?(?:\s+found)?\b|nothing here pal",
        " ".join(tree.text_content().split()), re.IGNORECASE,
    )
    # NexusPHP uses the current page via action="?" and supplies lang_id.
    search_form = tree.xpath(
        '//form[.//input[@name="search"] and (contains(@action,"subtitles.php") or .//select[@name="lang_id"])]'
    )
    if not links and not (search_form and empty):
        raise SubtitleError("站点返回的页面无法识别为通用 PT 字幕页。")
    rows = []
    seen = set()
    for link in links:
        try:
            url = urljoin(page, link.get("href"))
            parts = urlsplit(url)
        except ValueError:
            continue
        if _origin(url) != _origin(origin) or parts.path.rsplit("/", 1)[-1] != "downloadsubs.php":
            continue
        title = " ".join(link.text_content().split())
        if not title or (match is not None and not match.search(title)):
            continue
        parent = link.xpath("ancestor::tr[1]")
        if not parent:
            continue
        row = parent[0]
        cells = row.xpath("./td")
        images = cells[0].xpath(".//img") if cells else []
        language = (images[0].get("alt") or images[0].get("title")) if images else ""
        if _language(language, site) == "und" and images:
            language = images[0].get("title") or language
        if not language and cells:
            language = cells[0].text_content().strip()
        if not language_allowed(_language(language, site), languages):
            continue
        subtitle_id = (parse_qs(parts.query).get("subid") or [None])[0]
        identity = subtitle_id or url
        if identity in seen:
            continue
        seen.add(identity)
        times = [upload_time(label) for label in row.xpath(".//@title | .//time/@datetime")]
        size = 0
        for cell in cells:
            measure = re.fullmatch(r"([0-9]+(?:[.,][0-9]+)?)\s*([KMG]I?B|B)", cell.text_content().strip(), re.I)
            if measure:
                power = {"B": 0, "K": 1, "M": 2, "G": 3}[measure[2][0].upper()]
                size = round(float(measure[1].replace(",", ".")) * 1024 ** power)
                break
        rows.append(SimpleNamespace(
            site=site["id"], title=title, file_name="", language=language,
            subtitle_id=subtitle_id,
            size=size, page_url=page, enclosure=url, site_ua=site.get("ua"),
            group_by_page=match is not None,
            uploaded_at=next((value for value in times if value), ""),
        ))
        if len(rows) > MAX_RESULTS_PER_SITE:
            break
    return rows


def _mteam_request(site: dict, endpoint: str, **body):
    try:
        response = requests.post(
            f"https://{mteam_api_host(site)}/api/subtitle/{endpoint}",
            headers={"x-api-key": site["apikey"], "User-Agent": site.get("ua") or UA,
                     "Accept": "application/json, text/plain, */*"},
            proxies=getattr(host_settings, "PROXY", None) if site.get("proxy") else None,
            timeout=(5, 15), allow_redirects=False, **body,
        )
        if response.status_code in (403, 429):
            raise _SiteBlocked(f"馒头字幕接口拒绝请求（HTTP {response.status_code}）。")
        if response.status_code == 200:
            payload = response.json()
            if isinstance(payload, dict) and str(payload.get("code")) == "0":
                return payload.get("data")
    except _SiteBlocked:
        raise
    except (requests.RequestException, ValueError):
        pass
    raise SubtitleError("馒头字幕接口请求失败。")


def _mteam_time(value) -> str:
    text = str(value or "").strip()
    if re.fullmatch(r"[0-9]{10}(?:[0-9]{3})?(?:\.[0-9]+)?", text):
        seconds = float(text)
        if seconds >= 10**12:
            seconds /= 1000
        return datetime.fromtimestamp(seconds, timezone.utc).isoformat(sep=" ")
    return upload_time(text)


def _search_mteam(number: str, site: dict) -> tuple[list, bool]:
    data = _mteam_request(site, "search", json={"keyword": number, "pageNumber": 1, "pageSize": MTEAM_PAGE_SIZE})
    pages = total = 0
    if isinstance(data, dict):
        pages = int_of(data.get("totalPages"))
        total = int_of(data.get("total")) or int_of(data.get("totalCount"))
        data = next((data[key] for key in ("data", "items", "records", "list")
                     if isinstance(data.get(key), list)), None)
    if not isinstance(data, list):
        raise SubtitleError("馒头返回的字幕列表格式有误。")
    # Use the raw first page, before invalid rows and non-preferred languages are removed.
    more = pages > 1 if pages else total > len(data) if total else len(data) >= MTEAM_PAGE_SIZE
    origin = _site_url(site)
    rows = []
    for row in data:
        if not isinstance(row, dict) or not str(row.get("id", "")).isdigit():
            continue
        torrent = row.get("torrent")
        torrent_id = torrent.get("id") if isinstance(torrent, dict) else torrent
        filename = row.get("filename") or row.get("fileName") or ""
        size = str(row.get("size") or "")
        rows.append(SimpleNamespace(
            site=site["id"], title=row.get("name") or filename, file_name=filename,
            language=row.get("lang") or row.get("language"), subtitle_id=str(row["id"]),
            size=int(size) if re.fullmatch(r"[0-9]{1,12}", size) else 0,
            page_url=urljoin(origin.rstrip("/") + "/", f"detail/{torrent_id}") if str(torrent_id).isdigit() else "",
            enclosure="", site_ua=site.get("ua"), mteam=True,
            uploaded_at=_mteam_time(row.get("createdDate")) or _mteam_time(row.get("lastModifiedDate")),
        ))
    return rows, more


def _observe_native_search():
    # Recent MoviePilot releases report the underlying HTTP failure separately
    # from the list returned by PluginChain.search_subtitles.
    try:
        from app.application.site.observation import capture_site_search_observation
    except ImportError:
        return nullcontext()
    return capture_site_search_observation()


def _check_available(limiter, name):
    available, reason = limiter.site_available(name)
    if not available:
        raise SubtitleError(reason or f"{name}暂不可用")


def _start_search(limiter, name):
    _check_available(limiter, name)
    limiter.throttle()
    _check_available(limiter, name)


def _search_native(number, site, method, limiter):
    name = site["name"]
    _start_search(limiter, name)
    with _observe_native_search() as observation:
        try:
            rows = method(site=site, keyword=number, page=0) or []
        except Exception as exc:
            response = getattr(exc, "response", None)
            status = getattr(response, "status_code", None) or getattr(exc, "status_code", None)
            if status in (403, 429) or is_blocked_note(str(exc)):
                raise _SiteBlocked("MoviePilot 原生字幕搜索被站点限制。") from exc
            raise SubtitleError("MoviePilot 原生字幕搜索失败。") from exc
        finally:
            if observation is None or observation.attempted:
                limiter.note_site_search(name)
    if observation is None:
        # Older hosts can hide HTTP failures in an empty list. Avoid a second
        # request when the outcome of the first one is unknown.
        return rows, False
    if observation.outcome in {"rate_limited", "forbidden"} or is_blocked_note(observation.error):
        raise _SiteBlocked("MoviePilot 原生字幕搜索被站点限制。")
    if observation.outcome == "login_invalid":
        raise SubtitleError("站点登录失效，请更新 MoviePilot 中的站点登录信息。")
    if observation.outcome not in {"success", "skipped"}:
        raise SubtitleError("MoviePilot 原生字幕搜索未完成，请稍后重试。")
    return rows, observation.outcome == "success"


def _search_site(number, match, site, languages, chain, limiter):
    name = site["name"]
    # Serialize searches for the same site so an in-flight response can
    # update cooldown before a second subtitle search is admitted.
    with _site_locks_guard:
        lock = _site_locks.get(name)
        if lock is None:
            lock = _site_locks[name] = Lock()
    with lock:
        try:
            if detect_adapter(site) == ADAPTER_MTEAM:
                _start_search(limiter, name)
                limiter.note_site_search(name)
                return _search_mteam(number, site)
            method = _native_method(chain) if site.get("subtitles") else None
            rows, may_fallback = _search_native(number, site, method, limiter) if method else ([], True)
            if may_fallback and _generic_page(site) and not any(
                (row.title or row.file_name)
                and (match is None or match.search(row.title or "") or match.search(row.file_name or ""))
                and _origin(row.enclosure) and language_allowed(_language(row.language, site), languages)
                for row in rows
            ):
                _start_search(limiter, name)
                limiter.note_site_search(name)
                rows = _search_nexus(number, site, languages) or rows
            return rows, False
        except _SiteBlocked:
            limiter.site_cooldown(name)
            raise


def _search_sites(number, match, sites, languages, chain, limiter):
    errors = []
    rows = []
    truncated = False
    started = False
    for site_id, site in sites.items():
        try:
            # Skip unavailable sites before waiting. _start_search rechecks after the gap.
            _check_available(limiter, site["name"])
            if started:
                limiter.site_gap()
            started = True
            found, more = _search_site(number, match, site, languages, chain, limiter)
            rows.extend(found)
            truncated |= more
        except SubtitleError as exc:
            errors.append({"site": site_id, "name": site["name"], "error": str(exc)})
    if sites and len(errors) == len(sites):
        raise SubtitleError("；".join(error["error"] for error in errors))
    return rows, errors, truncated


async def search(number: str, sites: dict, languages: list[str], *, limiter, chain=None) -> dict:
    number, match = parse_query(number)
    rows, errors, truncated = await asyncio.to_thread(_search_sites, number, match, sites, languages, chain, limiter)
    seen = set()
    counts = dict.fromkeys(sites, 0)
    candidates = {}
    for row in rows or []:
        site_id = f"mp:{row.site}"
        site = sites.get(site_id)
        mteam_id = row.subtitle_id if getattr(row, "mteam", False) else None
        if not site or not (mteam_id or _origin(row.enclosure)):
            continue
        title = row.title or row.file_name or ""
        if not title or (match is not None and not (match.search(title) or match.search(row.file_name or ""))):
            continue
        code = _language(row.language, site)
        if not language_allowed(code, languages):
            continue
        identity = (site_id, row.subtitle_id or row.enclosure)
        if identity in seen:
            continue
        seen.add(identity)
        if counts[site_id] >= MAX_RESULTS_PER_SITE:
            truncated = True
            continue
        counts[site_id] += 1
        token = token_urlsafe(24)
        TICKETS.set(token, (site_id, row.enclosure, row.file_name or "", title, row.site_ua, mteam_id))
        language = {"code": code, "path": token, "title": title}
        if code == "und" and row.language and not str(row.language).isdigit():
            language["label"] = str(row.language)
        if isinstance(row.size, (float, int)) and 0 < row.size <= MAX_DOWNLOAD:
            language["sizeBytes"] = int(row.size)
        page = _public_page(row.page_url, _site_url(site))
        group = page if getattr(row, "group_by_page", True) else ""
        candidate = candidates.setdefault((site_id, group or token), {
            "id": token, "site": site_id, "siteName": site["name"], "title": title,
            "url": page, "languages": [], "uploadedAt": "",
        })
        if not candidate["uploadedAt"]:
            candidate["uploadedAt"] = (
                upload_time(getattr(row, "uploaded_at", None))
                or upload_time(getattr(row, "pubdate", None))
            )
        candidate["languages"].append(language)
    return {"number": number, "candidates": list(candidates.values()), "truncated": truncated, "errors": errors}


def download(site_id: str, token: str, sites: dict) -> dict:
    site = sites.get(site_id)
    ticket = TICKETS.get(token)
    if not site or not ticket or ticket[0] != site_id:
        raise SubtitleError("字幕下载链接已失效，请重新搜索。")
    _, url, filename, title, ua, mteam_id = ticket
    if mteam_id:
        credential = _mteam_request(site, "genlink", data={"id": mteam_id})
        if not isinstance(credential, str) or not credential:
            raise SubtitleError("馒头没有返回有效的字幕下载链接。")
        # M-Team can return a credential that is already percent-encoded.
        query = urlencode({"credential": unquote(credential)})
        url = f"https://{mteam_api_host(site)}/api/subtitle/dlV2?{query}"
    proxy = getattr(host_settings, "PROXY", None) if site.get("proxy") else None
    site_origin = _origin(_site_url(site))
    send_cookie = bool(site.get("cookie"))
    try:
        for _ in range(4):
            origin = _origin(url)
            if not origin:
                break
            headers = {"User-Agent": ua or "Mozilla/5.0"}
            send_cookie = send_cookie and origin == site_origin
            if send_cookie:
                headers["Cookie"] = site["cookie"]
            with public_get(url, headers, proxy) as response:
                location = response.get_redirect_location()
                if location:
                    destination = urljoin(url, location)
                    if origin[0] == "https" and urlsplit(destination).scheme != "https":
                        break
                    url = destination
                    continue
                if response.status != 200:
                    raise SubtitleError(f"字幕下载失败（HTTP {response.status}），请重新搜索。")
                data = bytearray()
                for chunk in response.stream(64 * 1024, decode_content=True):
                    data.extend(chunk)
                    if len(data) > MAX_DOWNLOAD:
                        raise SubtitleError("字幕文件超过 16 MB，下载已停止。")
                if not data:
                    raise SubtitleError("站点返回的字幕文件为空。")
                content = bytes(data)
                name = subtitle_filename(filename, response.headers.get("Content-Disposition", ""), url, title, content)
                return browser_file(name, content)
    except SubtitleError:
        raise
    except (HTTPError, OSError, ImportError, ValueError) as exc:
        raise SubtitleError("无法下载 MoviePilot 站点字幕，请重新搜索。") from exc
    raise SubtitleError("字幕下载地址无效。")
