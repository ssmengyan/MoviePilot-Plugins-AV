"""JavDB 官网登录与数据读取，也用于 App 接口要求升级期间的公开页面。

请求只发往固定的 HTTPS 站点。网页会话和 CLI 的 App 凭据分开存放。
验证码由用户填写，浏览器只收到图片和一次性引用，Cookie 与 CSRF 均留在服务端。
"""

from __future__ import annotations

import base64
import contextlib
import json
import os
import re
import secrets
import tempfile
import threading
import time
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import requests
from lxml import etree, html

from . import paths

ORIGIN = "https://javdb.com"
TTL = 300
KEY_PREFIX = "web:"
_PERIODS = {"day": "daily", "week": "weekly", "month": "monthly"}
_KINDS = {"censored", "uncensored", "fc2"}
_LOCK = threading.Lock()
_PENDING: dict[str, tuple[float, str, str, dict]] = {}
_CAPTCHA_LOCK = threading.Lock()
_LOGIN_LOCK = threading.Lock()


class WebError(Exception):
    """仅包含可直接展示的文案，不传递请求体、Cookie 或上游响应原文。"""

    def __init__(self, message: str, reason: str = "protocol"):
        super().__init__(message)
        self.reason = reason

    def result(self) -> dict:
        return {"ok": False, "reason": self.reason, "detail": str(self), "message": str(self)}


def _path() -> Path:
    return paths.data_root() / "sessions" / "javdb-web.json"


def _load() -> dict:
    try:
        data = json.loads(_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(data, dict) or data.get("active") is False or not isinstance(data.get("cookies"), dict):
        return {}
    cookies = data["cookies"]
    if not cookies or not all(isinstance(k, str) and isinstance(v, str) for k, v in cookies.items()):
        return {}
    return data


def has_session() -> bool:
    return bool(_load())


def _save(username: str, cookies: dict, *, active: bool = True) -> None:
    target = _path()
    target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    tmp = tempfile.NamedTemporaryFile(dir=target.parent, mode="w", encoding="utf-8", delete=False)
    try:
        with tmp:
            json.dump({"username": username, "cookies": cookies, "active": active}, tmp)
            os.chmod(tmp.name, 0o600)
            tmp.flush()
            os.fsync(tmp.fileno())
        os.replace(tmp.name, target)
    finally:
        with contextlib.suppress(OSError):
            os.unlink(tmp.name)


def deactivate() -> None:
    """用户成功切换到 App 账号后保留官网凭据，禁止再自动使用旧账号。"""
    with _LOGIN_LOCK:
        data = _load()
        if data:
            _save(data.get("username", ""), data["cookies"], active=False)


def _session(proxy: str, cookies: dict) -> requests.Session:
    session = requests.Session()
    session.headers["Accept-Language"] = "zh-TW"
    session.trust_env = False
    session.proxies = {"https": proxy} if proxy else requests.utils.get_environ_proxies(ORIGIN)
    for name, value in cookies.items():
        session.cookies.set(name, value, domain="javdb.com", path="/", secure=True)
    return session


def _request(session, path, *, params=None, form=None, csrf=""):
    # 不跟随重定向，避免跨域转发登录表单或会话。
    headers = {"Referer": ORIGIN + "/login"} if path in ("/auth/signin", "/rucaptcha/") else {}
    if form:
        headers.update({"X-CSRF-Token": csrf, "Origin": ORIGIN, "Accept": "application/json"})
    try:
        response = session.request(
            "POST" if form else "GET", ORIGIN + path, params=params,
            files={k: (None, v) for k, v in form.items()} if form else None,
            headers=headers, timeout=(5, 12), allow_redirects=False,
        )
    except (requests.RequestException, OSError, ValueError):
        raise WebError("无法连接 JavDB 官网，请检查代理和网络。", "network") from None
    status = response.status_code
    if status == 429:
        raise WebError("JavDB 官网请求过于频繁，请稍后再试。", "rate_limited")
    if form and status in (400, 401, 403, 422) and "json" in response.headers.get("Content-Type", ""):
        return response
    if status in (401, 403) or response.headers.get("Location", "").startswith("/login"):
        raise WebError("JavDB 官网限制访问此内容，请确认网页登录状态和账号权限。", "web_denied")
    if status != 200:
        raise WebError(f"JavDB 官网暂时无法响应（HTTP {status}）。", "network")
    return response


def _doc(session, path, **params):
    response = _request(session, path, params=params)
    try:
        return html.document_fromstring(response.content.decode("utf-8"))
    except (UnicodeError, ValueError, etree.ParserError):
        raise WebError("JavDB 官网返回了无法解析的页面。") from None


def _first(node, xpath: str) -> str:
    values = node.xpath(xpath)
    if not values:
        return ""
    value = values[0]
    return (value if isinstance(value, str) else value.text_content()).strip()


def _cookies(session) -> dict:
    return {c.name: c.value for c in session.cookies if not c.is_expired() and not c.name.startswith("_rucaptcha")}


def _verify(session) -> None:
    page = _doc(session, "/")
    if page.xpath('//a[@href="/logout" or @href="/signout"] | //form[@action="/logout"]'):
        return
    if page.xpath('//a[@href="/login" and contains(@class, "navbar-item")]'):
        raise WebError("JavDB 网页会话已失效，请重新登录。", "auth_expired")
    raise WebError("JavDB 官网未返回可识别的账号状态，请稍后重新检测。")


def check(proxy: str) -> dict:
    data = _load()
    if not data:
        return {"ok": False, "logged_in": False, "reason": "web_missing"}
    try:
        with _session(proxy, data["cookies"]) as session:
            _verify(session)
    except WebError as exc:
        return {**exc.result(), "ok": exc.reason == "auth_expired", "logged_in": False, "source": "web"}
    return {"ok": True, "logged_in": True, "username": data.get("username", ""),
            "detail": "JavDB 网页会话有效", "source": "web"}


def captcha(proxy: str) -> dict:
    if not _CAPTCHA_LOCK.acquire(blocking=False):
        return WebError("正在获取官网验证码，请稍候。", "busy").result()
    try:
        return _fetch_captcha(proxy)
    finally:
        _CAPTCHA_LOCK.release()


def _fetch_captcha(proxy: str) -> dict:
    try:
        with _session(proxy, {}) as session:
            page = _doc(session, "/login")
            csrf = _first(page, '//meta[@name="csrf-token"]/@content')
            if not csrf or not page.xpath('//form[@action="/auth/signin"]//input[@name="_rucaptcha"]'):
                raise WebError("JavDB 官网未返回图形验证码登录表单。")
            image = _request(session, "/rucaptcha/", params={"t": int(time.time() * 1000)}).content
            if not image.startswith((b"GIF87a", b"GIF89a")) or not 13 <= len(image) <= 512 * 1024:
                raise WebError("JavDB 官网未返回有效的验证码图片。")
            cookies = session.cookies.get_dict()
            if not cookies.get("_jdb_session") or not cookies.get("_rucaptcha_session_id"):
                raise WebError("JavDB 官网未建立验证码会话。")
    except WebError as exc:
        return exc.result()
    key = KEY_PREFIX + secrets.token_urlsafe(24)
    with _LOCK:
        now = time.monotonic()
        for old, (end, *_) in list(_PENDING.items()):
            if end <= now:
                _PENDING.pop(old)
        if len(_PENDING) >= 16:
            _PENDING.pop(next(iter(_PENDING)))
        _PENDING[key] = (now + TTL, proxy, csrf, cookies)
    return {"ok": True, "captchaKey": key, "expiresIn": TTL, "host": ORIGIN, "source": "web",
            "image": "data:image/gif;base64," + base64.b64encode(image).decode("ascii")}


def login(username: str, password: str, key: str, code: str, proxy: str) -> dict:
    if not _LOGIN_LOCK.acquire(blocking=False):
        return {"ok": False, "reason": "busy"}
    try:
        with _LOCK:
            item = _PENDING.pop(key, None)
        if not item or item[0] <= time.monotonic():
            raise WebError("验证码已使用或已过期，请重新取图。", "invalid_captcha")
        if item[1] != proxy:
            raise WebError("取图后代理已更改，请使用当前代理重新取图。", "invalid_captcha")
        _, _, csrf, cookies = item
        with _session(proxy, cookies) as session:
            response = _request(session, "/auth/signin", csrf=csrf, form={
                "page": "1", "email": username, "password": password,
                "_rucaptcha": code, "remember": "1",
            })
            try:
                result = response.json()
            except ValueError:
                raise WebError("JavDB 官网未返回有效登录结果，请重新取图后再试。") from None
            if not isinstance(result, dict) or not isinstance(result.get("ok"), bool):
                raise WebError("无法确认 JavDB 网页登录结果，原登录态未变更。")
            if not result["ok"]:
                errors = result.get("errors") if isinstance(result.get("errors"), dict) else {}
                if result.get("code") == "session_expired":
                    raise WebError("官网登录页面已过期，请使用新验证码重新登录。", "session_expired")
                if "captcha" in errors or "_rucaptcha" in errors:
                    raise WebError("官网未通过验证码校验，请填写新图中的字符。", "invalid_captcha")
                if "password" in errors or "email" in errors:
                    raise WebError("JavDB 官网未接受账号或密码，请核对后重试。", "bad_credentials")
                raise WebError("JavDB 官网未接受本次登录，请前往官网确认账号状态。", "login_failed")
            verified = _cookies(session)
            if not verified.get("_jdb_session"):
                raise WebError("JavDB 官网未返回可保存的登录会话，原登录态未变更。")
            # 用后续请求实际能读取的 Cookie 复核，避免依赖本次取图的临时会话。
            with _session(proxy, verified) as probe:
                _verify(probe)
                verified = _cookies(probe)
                if not verified.get("_jdb_session"):
                    raise WebError("官网复核后会话失效，原登录态未变更。")
            try:
                _save(username, verified)
            except OSError:
                raise WebError("无法保存网页登录态，请检查插件数据目录的写入权限。", "write_failed") from None
        return {"ok": True, "logged_in": True, "source": "web", "username": username}
    except WebError as exc:
        return exc.result()
    finally:
        _LOGIN_LOCK.release()


def _score(text: str) -> str:
    match = re.search(r"\b(\d+(?:\.\d+)?)\s*分", text)
    return match.group(1) if match else ""


def _movies(page) -> list[dict]:
    result = []
    for a in page.xpath('//div[contains(@class,"movie-list")]//a[starts-with(@href,"/v/")]'):
        number = _first(a, './/div[@class="video-title"]/strong')
        mid = a.get("href")[3:]
        if not number or not re.fullmatch(r"[A-Za-z0-9]+", mid):
            continue
        tags = _first(a, './/div[contains(@class,"tags")]')
        result.append({
            "number": number, "id": mid,
            "title": _first(a, './/div[@class="video-title"]/text()[normalize-space()]') or a.get("title", ""),
            "cover_url": _first(a, './/img/@src'),
            "release_date": _first(a, './/div[@class="meta"]'),
            "score": _score(_first(a, './/div[@class="score"]')),
            "has_cnsub": "中字" in tags or "字幕" in tags,
        })
    return result


def _rankings(session, period: str, kind: str) -> dict:
    if period not in _PERIODS or kind not in _KINDS:
        raise WebError("不支持的榜单周期或分类。", "invalid_input")
    page = _doc(session, "/rankings/movies", p=_PERIODS[period], t=kind)
    current = _first(page, '//a[contains(@class,"is-selected") and starts-with(@href,"/rankings/movies?")]/@href')
    query = parse_qs(urlsplit(current).query)
    movies = _movies(page)
    if query.get("p") != [_PERIODS[period]] or query.get("t") != [kind] or not movies:
        raise WebError("JavDB 官网未返回所选榜单，请稍后重试。")
    return {"movies": movies, "source": "web"}


def _actors(page) -> list[dict]:
    items = []
    for link in page.xpath('.//div[contains(@class,"actor-box")]/a[starts-with(@href,"/actors/")]'):
        name = _first(link, "./strong")
        if name:
            items.append({"id": link.get("href")[8:], "name": name, "avatar_url": _first(link, ".//img/@src"),
                          "aliases": [s.strip() for s in link.get("title", "").split(",")]})
    return items


def _search(session, keyword: str) -> dict:
    if "_jdb_session" not in session.cookies:
        _doc(session, "/")
    page = _doc(session, "/search", q=keyword, f="all")
    if not page.xpath('//div[contains(@class,"movie-list")] | //h2[contains(@class,"section-title")]'):
        raise WebError("JavDB 官网未返回搜索结果页。")
    actors = []
    if re.search(r"[\u3040-\u30ff\u3400-\u9fff]", keyword):
        with contextlib.suppress(WebError):
            actors = _actors(_doc(session, "/search", q=keyword, f="actor"))
    return {"movies": _movies(page), "actors": actors, "source": "web"}


def _actor(session, name: str, page: int, limit: int) -> dict:
    # 只取官网明确列出的同名演员，防止相似姓名引起订阅误命中。
    if "_jdb_session" not in session.cookies:
        _doc(session, "/actors")
    matches = [a for a in _actors(_doc(session, "/search", q=name, f="actor"))
               if name in [a["name"], *a["aliases"]]]
    if len(matches) != 1 or not re.fullmatch(r"[A-Za-z0-9]+", matches[0]["id"]):
        raise WebError("JavDB 官网未找到唯一匹配的演员。")
    entity = matches[0]
    start = (page - 1) * limit
    first, skip = divmod(start, 40)
    movies = []
    for index in range(first + 1, (start + limit - 1) // 40 + 2):
        doc = _doc(session, "/actors/" + entity["id"], page=index)
        if not doc.xpath('//span[@class="actor-section-name"]'):
            raise WebError("JavDB 官网未返回演员作品列表。")
        total = re.search(r"([\d,]+)\s*部影片", _first(doc, '//span[@class="section-meta"]'))
        if total:
            entity["videos_count"] = int(total.group(1).replace(",", ""))
        movies.extend(_movies(doc))
        if not doc.xpath('//a[@rel="next"]'):
            break
    return {"movies": movies[skip:skip + limit], "entity": entity, "source": "web"}


def _magnets(page) -> list[dict]:
    items = []
    for link in page.xpath('//div[contains(@class,"magnet-name")]/a[starts-with(@href,"magnet:")]'):
        match = re.search(r"btih:([a-fA-F0-9]{40})(?:&|$)", link.get("href"), re.I)
        if not match:
            continue
        size = re.search(r"(\d+(?:\.\d+)?)\s*([KMGTP])i?B", _first(link, './/span[@class="meta"]'), re.I)
        tags = _first(link, './/div[contains(@class,"tags")]')
        items.append({
            "hash": match.group(1), "name": _first(link, './/span[@class="name"]'),
            "size": float(size[1]) * 1024 ** ("KMGTP".index(size[2].upper()) - 1) if size else 0,
            "cnsub": "字幕" in tags or "中字" in tags, "hd": "高清" in tags,
        })
    return items


def _detail(session, number: str, mid: str, with_magnets: bool) -> dict:
    def norm(value):
        return re.sub(r"[^A-Z0-9]", "", value.upper())

    if not mid:
        matches = [m for m in _search(session, number)["movies"] if norm(m["number"]) == norm(number)]
        if not matches:
            raise WebError("JavDB 官网未找到完全匹配的番号。")
        mid = matches[0]["id"]
    if not re.fullmatch(r"[a-zA-Z0-9]+", mid):
        raise WebError("影片 ID 无效。", "invalid_input")
    page = _doc(session, "/v/" + mid)
    fields = {}
    tags = []
    for row in page.xpath('//nav[contains(@class,"movie-panel-info")]/div[contains(@class,"panel-block")]'):
        label = _first(row, "./strong").rstrip("：:")
        fields[label] = _first(row, './span[@class="value"]')
        if label == "類別":
            for link in row.xpath('./span[@class="value"]/a[starts-with(@href,"/tags?")]'):
                name = link.text_content().strip()
                if name:
                    tags.append(name)
    num = fields.get("番號") or fields.get("番号") or _first(page, '//h2/strong[1]')
    if not num:
        raise WebError("JavDB 官网未返回影片详情。")
    actors = [{"name": a.text_content().strip(), "id": a.get("href")[8:]} for a in
              page.xpath('//nav[contains(@class,"movie-panel-info")]//a[starts-with(@href,"/actors/")]')]
    previews = [{"large_url": a.get("href"), "thumb_url": _first(a, ".//img/@src")} for a in
                page.xpath('//div[contains(@class,"preview-images")]/a[contains(@class,"tile-item")]')]
    duration = re.search(r"\d+", fields.get("時長") or fields.get("时长", ""))
    result = {
        "number": num, "id": mid, "title": _first(page, '//*[@class="current-title"]'),
        "cover_url": _first(page, '//img[@class="video-cover"]/@src'), "release_date": fields.get("日期", ""),
        "duration": int(duration[0]) if duration else 0, "maker_name": fields.get("片商", ""),
        "score": _score(fields.get("評分") or fields.get("评分", "")), "actors": actors,
        "preview_images": previews, "source": "web", "tags": tags,
    }
    if with_magnets:
        rows = _magnets(page)
        result.update(magnets=rows, magnets_count=len(rows), has_cnsub=any(m["cnsub"] for m in rows))
    return result


def read(proxy: str, args: list[str]) -> dict:
    """按已有 CLI 子命令选择固定页面，参数只用于查询或经校验的影片 / 演员 ID。"""
    with _session(proxy, _load().get("cookies", {})) as session:
        if args[:2] == ["rankings", "movies"]:
            return _rankings(session, args[3], args[5])
        if args[:2] == ["rankings", "actors"]:
            page = _doc(session, "/actors")
            sections = page.xpath('//h3[normalize-space(.)="月榜"]/following-sibling::div[1]')
            actors = _actors(sections[0]) if sections else []
            if not actors:
                raise WebError("JavDB 官网未返回演员月榜。")
            return {"actors": actors, "source": "web"}
        if args[0] == "search":
            return _search(session, args[1])
        if args[0] == "actor":
            return _actor(session, args[1], int(args[3]), int(args[5]))
        if args[0] == "detail":
            mid = args[2] if args[1] == "--id" and len(args) >= 3 else ""
            return _detail(session, "" if mid else args[1], mid, "--magnets" in args)
        if args[0] == "magnets":
            result = _detail(session, args[1], "", True)
            rows = [row for row in result.get("magnets", []) if "--cnsub" not in args or row["cnsub"]]
            return {"number": result["number"], "magnets": rows, "source": "web"}
    raise WebError("JavDB 官网暂不支持此操作。")
