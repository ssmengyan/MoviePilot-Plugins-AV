"""App 拒绝升级、官网降级、登录隔离与缓存恢复。所有网络与子进程均由测试替换。"""

import json
import subprocess
import tomllib
from pathlib import Path

import pytest

from conftest import _load

FIXTURES = Path(__file__).resolve().parents[4] / "fixtures" / "avhelper" / "javdb-web"
UPGRADE = b"route selection failed: EOF; UpgradeRequired: Please update the app; run javdb auth login"


@pytest.fixture
def web(sandbox_paths, monkeypatch, client_mod):
    module = _load("javdbweb")
    monkeypatch.setattr(module, "_PENDING", {})
    client_mod.reset()

    def no_network(*args, **kwargs):
        pytest.fail("测试发出了未模拟的网络请求")

    monkeypatch.setattr(module.requests.Session, "request", no_network)
    yield module
    client_mod.reset()


def _html(name):
    if not FIXTURES.is_dir():
        pytest.skip("工作区站点夹具未随公开子树分发")
    return (FIXTURES / name).read_bytes()


@pytest.mark.parametrize("index", [0, 1])
def test_web_categories(web, monkeypatch, index):
    page = web.html.document_fromstring(_html(f"categories-{index}.html").decode())
    monkeypatch.setattr(web, "_doc", lambda *args: page)
    data = web._detail(None, "", f"Test0{index + 1}", True)
    assert data["tags"] == [f"示例{i}" for i in range(1, 6)]
    assert data["number"] == f"TEST-00{index + 1}" and data["source"] == "web"
    assert "preview_video_url" not in data and "pt=" not in str(data)
    page.xpath('//strong[text()="類別:"]')[0].text = "系列:"
    assert web._detail(None, "", "ABC", True)["tags"] == []
    monkeypatch.setattr(web, "_doc", lambda *args: web.html.document_fromstring("<div>broken"))
    with pytest.raises(web.WebError):
        web._detail(None, "", "ABC", True)


class Reply:
    def __init__(self, content=b"", status=200):
        self.content = content
        self.status_code = status
        self.headers = {}

    def json(self):
        return json.loads(self.content)


def test_website_parsers_use_live_fragments(web, monkeypatch):
    cases = tomllib.loads(_html("cases.toml").decode("utf8"))["case"]
    for case in cases:
        assert case["captured"] and case["url"].startswith("https://javdb.com/")
        body = _html(case["capture"])
        monkeypatch.setattr(web, "_request", lambda *args, body=body, **kwargs: Reply(body))
        if case["capture"] == "rank.html":
            result = web.read("", ["rankings", "movies", "--period", "week", "--type", "censored"])
            record = result["movies"][0]
            assert record["cover_url"].startswith("https://c0.jdbstatic.com/covers/")
            with pytest.raises(web.WebError, match="所选榜单"):
                web.read("", ["rankings", "movies", "--period", "month", "--type", "censored"])
        elif case["capture"] == "detail.html":
            record = web.read("", ["detail", "--id", "ZY5eq", "--magnets"])
            assert record["actors"][0]["id"] == "A5yq"
            assert record["preview_images"][0]["large_url"].endswith("ZY5eq_l_0.jpg")
        elif case["capture"] == "actor.html":
            record = web._actors(web._doc(None, "/"))[0]
        else:
            page = web._doc(None, "/login")
            record = {"csrf": web._first(page, '//meta[@name="csrf-token"]/@content')}
            with pytest.raises(web.WebError) as exc:
                web._verify(None)
            assert exc.value.reason == "auth_expired"
        assert case["expect"].items() <= record.items()


def test_upgrade_precedes_cli_login_hint_and_recovers(web, client_mod, monkeypatch):
    cli = client_mod.JavdbClient()
    clock = [10.0]
    monkeypatch.setattr(client_mod.time, "monotonic", lambda: clock[0])
    replies = iter([(1, b"", UPGRADE), (0, b'{"movies":[{"number":"APP"}]}', b"")])
    monkeypatch.setattr(client_mod.subprocess, "run", lambda cmd, **kw: subprocess.CompletedProcess(cmd, *next(replies)))
    seen = []

    def fallback(proxy, args):
        seen.append(args)
        return {"movies": [{"number": "WEB"}]}

    monkeypatch.setattr(web, "read", fallback)
    assert cli.rankings()["movies"][0]["number"] == "WEB"
    assert cli.rankings("day", "fc2")["movies"][0]["number"] == "WEB"
    assert seen[1] == ["rankings", "movies", "--period", "day", "--type", "fc2"]
    assert not cli.auth_expired() and not cli.state()["cooldownLeft"]
    clock[0] += 301
    assert cli.rankings()["movies"][0]["number"] == "APP"


def test_active_website_does_not_require_cli_after_reload(web, client_mod, monkeypatch):
    web._save("viewer", {"_jdb_session": "signed-private"})
    monkeypatch.setattr(client_mod.subprocess, "run", lambda *a, **kw: pytest.fail("调用了旧账号"))
    monkeypatch.setattr(web.requests.Session, "request", lambda *a, **kw: Reply(_html("rank.html")))
    cli = client_mod.JavdbClient(bin_path="/missing")
    assert not cli.prefer_web()
    assert cli.rankings()["source"] == "web"


def test_web_error_not_cached_as_empty_ranking(web, client_mod, cache_mod, monkeypatch):
    cli = client_mod.JavdbClient()
    key = "rank:week:censored"
    monkeypatch.setattr(client_mod.subprocess, "run", lambda cmd, **kw: subprocess.CompletedProcess(
        cmd, 0, b'{"success":0,"action":"UpgradeRequired"}', b""))
    calls = []

    def denied(*args):
        calls.append(1)
        raise web.WebError("官网拒绝访问", "web_denied")

    monkeypatch.setattr(web, "read", denied)
    plugin = type("Plugin", (), {"cli": lambda self: cli})()
    for _ in range(3):
        assert cache_mod.cached(plugin, key, 60, cli.rankings) is None
    assert "官网拒绝访问" in cli.last_error(key)
    assert len(calls) == 3 and cli.cooldown_left(key) == 0 and not cli.auth_expired()
    assert not cache_mod.cache_file("fail:" + key).exists()


def test_normal_fault_cooldown_short_and_cleared_on_success(web, client_mod, monkeypatch):
    cli = client_mod.JavdbClient()
    clock = [100.0]
    monkeypatch.setattr(client_mod.time, "time", lambda: clock[0])
    replies = iter([(1, b"", b"timeout"), (1, b"", b"timeout"), (0, b'{"movies":[]}', b"")])
    monkeypatch.setattr(client_mod.subprocess, "run", lambda cmd, **kw: subprocess.CompletedProcess(cmd, *next(replies)))
    assert cli.rankings() is None and cli.rankings() is None
    assert cli.cooldown_left("rank:week:censored") == 30
    assert cli.rankings() is None
    clock[0] += 31
    assert cli.rankings() == {"movies": []}
    assert not cli.state()["cooldownLeft"] and not cli.state()["lastError"]


def test_check_upgrade_never_sets_expired(web, client_mod, monkeypatch):
    cli = client_mod.JavdbClient()
    monkeypatch.setattr(client_mod, "_AUTH_EXPIRED", True)
    monkeypatch.setattr(client_mod.subprocess, "run", lambda cmd, **kw: subprocess.CompletedProcess(cmd, 1, b"", UPGRADE))
    result = cli.auth_check()
    assert result["ok"] is False and result["reason"] == "upgrade_required"
    assert not cli.auth_expired()
    assert "route selection" not in result["detail"]


def test_captcha_busy_and_truncated_image(web, monkeypatch):
    with web._CAPTCHA_LOCK:
        assert web.captcha("")["reason"] == "busy"
    replies = iter([Reply(_html("login.html")), Reply(b"GIF89a")])
    monkeypatch.setattr(web, "_request", lambda *a, **kw: next(replies))
    assert web.captcha("")["reason"] == "protocol"
    assert not web._PENDING


def _serve(web, monkeypatch, accepted):
    calls = []

    def exchange(self, method, url, **kw):
        assert kw["allow_redirects"] is False
        calls.append((method, url))
        if url == "https://javdb.com/login":
            self.cookies.set("_jdb_session", "session-private", domain="javdb.com")
            return Reply(_html("login.html"))
        if url == "https://javdb.com/rucaptcha/":
            self.cookies.set("_rucaptcha_session_id", "one-use", domain="javdb.com")
            return Reply(b"GIF89a\x01\x00\x01\x00\x00\x00\x00;")
        assert url == "https://javdb.com/auth/signin" and method == "POST"
        assert self.cookies.get("_rucaptcha_session_id") == "one-use"
        assert kw["headers"]["X-CSRF-Token"] == "example-csrf"
        assert kw["files"]["_rucaptcha"] == (None, "abcde")
        assert kw["files"]["password"] == (None, "private-password")
        if accepted == "expired":
            return Reply(b'{"ok":false,"code":"session_expired","errors":{"captcha":"private"}}')
        if not accepted:
            return Reply(b'{"ok":false,"errors":{"captcha":"private-password"}}')
        self.cookies.set("_jdb_session", "signed-private", domain="javdb.com")
        return Reply(b'{"ok":true}')

    monkeypatch.setattr(web.requests.Session, "request", exchange)
    return calls


def test_one_use_login_verify_and_save_only_cookies(web, monkeypatch):
    calls = _serve(web, monkeypatch, True)
    challenge = web.captcha("")
    assert "session-private" not in str(challenge)
    assert challenge["image"].startswith("data:image/gif;base64,")
    verified = []
    def verify(session):
        assert "_rucaptcha_session_id" not in session.cookies
        verified.append(session.cookies.get("_jdb_session"))

    monkeypatch.setattr(web, "_verify", verify)
    args = ("viewer", "private-password", challenge["captchaKey"], "abcde", "")
    result = web.login(*args)
    assert verified == ["signed-private"]
    assert result["logged_in"] and result["source"] == "web"
    assert "private" not in str(result)
    saved = web._path().read_text(encoding="utf8")
    assert "signed-private" in saved and "private-password" not in saved and "one-use" not in saved
    assert web.check("")["username"] == "viewer"
    assert web.login(*args)["reason"] == "invalid_captcha"
    assert [method for method, _ in calls] == ["GET", "GET", "POST"]


def test_website_session_expired_is_not_a_wrong_code(web, monkeypatch):
    _serve(web, monkeypatch, "expired")
    key = web.captcha("")["captchaKey"]
    result = web.login("viewer", "private-password", key, "abcde", "")
    assert result["reason"] == "session_expired"
    assert "private" not in str(result) and not web.has_session()


@pytest.mark.parametrize("scenario", ["wrong", "expired", "proxy", "verify"])
def test_failed_web_login_never_replaces_session(web, monkeypatch, scenario):
    web._save("original", {"_jdb_session": "previous"})
    before = web._path().read_bytes()
    calls = _serve(web, monkeypatch, scenario != "wrong")
    key = web.captcha("")["captchaKey"]
    if scenario == "expired":
        monkeypatch.setattr(web.time, "monotonic", lambda: float("inf"))

    def unverifiable(session):
        raise web.WebError("无法确认登录状态")

    monkeypatch.setattr(web, "_verify", unverifiable)
    proxy = "http://proxy.local" if scenario == "proxy" else ""
    result = web.login("viewer", "private-password", key, "abcde", proxy)
    assert result["reason"] == ("protocol" if scenario == "verify" else "invalid_captcha")
    assert "private-password" not in str(result)
    assert web._path().read_bytes() == before
    assert len(calls) == (2 if scenario in ("expired", "proxy") else 3)
