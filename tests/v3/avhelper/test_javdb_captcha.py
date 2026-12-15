"""JavDB 图形验证码登录（`javdbauth.py`）与两条新端点。

App 取图、选线和登录都可能返回 UpgradeRequired。登录失败与版本不兼容分开处理。

1. 签名与 App API 参数口径（golden，对齐 javdb-cli 的 `sign_test.go`）；
2. 验证码只认 `captcha_type == image` + 合法 GIF，不做 OCR、不缓存；
3. `data.token` / `data.access_token` 两种 token 字段都认；
4. 写盘按 `user_id` upsert，其它账号（含密码）原样保留，目录 0700 / 文件 0600（POSIX）；
5. 错误分档：`UpgradeRequired` 必须是 `upgrade_required`（不是账号密码错），`InvalidCaptcha`
   必须是 `invalid_captcha`；密码与 token 绝不出现在返回体/日志里；
6. 端点：不带验证码字段时仍走旧的 `javdb auth login`（旧前端与旧单测不受影响）；
7. 复核不过时把 `auth.json` 还原成写之前的样子（不能因为一次失败把原本能用的登录态换掉）。
"""

import asyncio
import base64
import json
import os
import stat
import threading

import pytest

PASSWORD = "s3cr3t-Passw0rd"
TOKEN = "eyJhbGciOiJIUzI1NiJ9.eyJpZCI6MzQ5MTUzMSwidXNlcm5hbWUiOiJzc21lbmd5YW4ifQ.sig"


def _gif_b64(payload: bytes = b"GIF89a\x01\x00\x01\x00\x00\x00\x00;") -> str:
    return base64.b64encode(payload).decode("ascii")


def _jwt(claims) -> str:
    head = base64.urlsafe_b64encode(b'{"alg":"HS256"}').rstrip(b"=").decode()
    body = base64.urlsafe_b64encode(json.dumps(claims).encode()).rstrip(b"=").decode()
    return f"{head}.{body}.sig"


def _captcha_payload(**overrides):
    payload = {
        "captcha_type": "image",
        "captcha_key": "k-123",
        "image": _gif_b64(),
        "expires_in": 300,
    }
    payload.update(overrides)
    return {"success": 1, "data": payload}


@pytest.fixture
def home(tmp_path):
    """假的 `$HOME`：`~/.javdb-cli/` 就在这个临时目录下。"""
    return tmp_path


# ---------------------------------------------------------------- 签名与 host


class TestSignature:
    def test_golden(self, javdbauth_mod):
        # 固定 ts → 固定签名（常量与 javdb-cli `internal/javdb/protocol/signature/sign.go` 一致）
        assert javdbauth_mod.signature(1767225600) == (
            "1767225600.lpw6vgqzsp.392016c3063520dd87350451bde609c6"
        )

    def test_shape(self, javdbauth_mod):
        ts, suffix, digest = javdbauth_mod.signature(1700000000).split(".")
        assert (ts, suffix) == ("1700000000", "lpw6vgqzsp")
        assert len(digest) == 32 and int(digest, 16) >= 0


class TestHosts:
    def test_route_host_first(self, javdbauth_mod, home):
        folder = home / ".javdb-cli"
        folder.mkdir()
        (folder / "route.json").write_text('{"host": "https://apidd.spthgb.com/"}', encoding="utf-8")
        assert javdbauth_mod.route_host(str(home)) == "https://apidd.spthgb.com"
        assert javdbauth_mod.hosts(str(home))[0] == "https://apidd.spthgb.com"
        # 去重：route 里就是 HOSTS 的第一个时不会出现两遍
        assert javdbauth_mod.hosts(str(home)).count("https://apidd.spthgb.com") == 1

    def test_bad_route_ignored(self, javdbauth_mod, home):
        folder = home / ".javdb-cli"
        folder.mkdir()
        (folder / "route.json").write_text('{"host": "file:///etc/passwd"}', encoding="utf-8")
        assert javdbauth_mod.route_host(str(home)) == ""
        assert javdbauth_mod.hosts(str(home)) == list(javdbauth_mod.HOSTS)

    def test_explicit_host_only(self, javdbauth_mod, home):
        assert javdbauth_mod.hosts(str(home), "https://example.org/") == ["https://example.org"]
        # 带凭据/非 http(s) 的地址一律不认（route.json 可能是被人改过的文件）
        assert javdbauth_mod.hosts(str(home), "https://user:pw@example.org") == []  # sensitive-ok 反例夹具：要测的就是「带口令的 URL 必须被拒」
        assert javdbauth_mod.hosts(str(home), "gopher://example.org") == []

    def test_device_uuid_from_cli(self, javdbauth_mod, home):
        folder = home / ".javdb-cli"
        folder.mkdir()
        (folder / "device_uuid").write_text("device-abc\n", encoding="utf-8")
        assert javdbauth_mod.device_uuid(str(home)) == "device-abc"

    def test_device_uuid_fallback_is_stable(self, javdbauth_mod, home):
        first = javdbauth_mod.device_uuid(str(home))
        assert first and javdbauth_mod.device_uuid(str(home)) == first


# ---------------------------------------------------------------- 取验证码


class TestCaptcha:
    def test_success(self, javdbauth_mod, home, monkeypatch):
        seen = {}

        def fake_post(host, path, fields, proxy="", timeout=0, *secrets):
            seen.update({"host": host, "path": path, "fields": fields, "proxy": proxy})
            return _captcha_payload()

        monkeypatch.setattr(javdbauth_mod, "_post", fake_post)
        result = javdbauth_mod.captcha(proxy="http://proxy.local:7890", home=str(home))

        assert result["ok"] is True
        assert result["captchaKey"] == "k-123"
        assert result["image"].startswith("data:image/gif;base64,")
        assert result["expiresIn"] == 300
        assert result["host"] == "https://apidd.spthgb.com"
        assert seen["path"] == "/api/v1/auth/captcha"
        assert seen["proxy"] == "http://proxy.local:7890"
        assert seen["fields"]["platform"] == "android"
        assert seen["fields"]["app_version"] == javdbauth_mod.APP_VERSION

    def test_rejects_non_image_type(self, javdbauth_mod, home, monkeypatch):
        monkeypatch.setattr(javdbauth_mod, "_post", lambda *a, **k: _captcha_payload(captcha_type="click"))
        result = javdbauth_mod.captcha(home=str(home))
        assert result["ok"] is False and result["reason"] == "protocol"
        assert "验证码类型" in result["detail"]

    def test_rejects_bad_base64(self, javdbauth_mod, home, monkeypatch):
        monkeypatch.setattr(javdbauth_mod, "_post", lambda *a, **k: _captcha_payload(image="!!!not-base64!!!"))
        result = javdbauth_mod.captcha(home=str(home))
        assert result["ok"] is False and result["reason"] == "protocol"

    def test_rejects_non_gif(self, javdbauth_mod, home, monkeypatch):
        png = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"\x00" * 8).decode()
        monkeypatch.setattr(javdbauth_mod, "_post", lambda *a, **k: _captcha_payload(image=png))
        result = javdbauth_mod.captcha(home=str(home))
        assert result["ok"] is False and result["reason"] == "protocol"

    def test_missing_key_rejected(self, javdbauth_mod, home, monkeypatch):
        monkeypatch.setattr(javdbauth_mod, "_post", lambda *a, **k: _captcha_payload(captcha_key=""))
        result = javdbauth_mod.captcha(home=str(home))
        assert result["ok"] is False and result["reason"] == "protocol"

    def test_upgrade_action_does_not_try_more_hosts(self, javdbauth_mod, home, monkeypatch):
        calls = []

        def fake_post(host, *args, **kwargs):
            calls.append(host)
            return {"success": 0, "action": "UpgradeRequired", "message": "Please update the app"}

        monkeypatch.setattr(javdbauth_mod, "_post", fake_post)
        result = javdbauth_mod.captcha(home=str(home))
        assert result["reason"] == "upgrade_required"
        # 四个 host 行为一致：命中升级档就收手，别白跑三趟
        assert len(calls) == 1

    def test_falls_through_network_error(self, javdbauth_mod, home, monkeypatch):
        calls = []

        def fake_post(host, *args, **kwargs):
            calls.append(host)
            if len(calls) == 1:
                raise javdbauth_mod._HttpError("network", "timed out")
            return _captcha_payload()

        monkeypatch.setattr(javdbauth_mod, "_post", fake_post)
        result = javdbauth_mod.captcha(home=str(home))
        assert result["ok"] is True
        assert result["host"] == javdbauth_mod.HOSTS[1]
        assert len(calls) == 2

    def test_busy_lock(self, javdbauth_mod, home):
        assert javdbauth_mod._CAPTCHA_LOCK.acquire(blocking=False)
        try:
            result = javdbauth_mod.captcha(home=str(home))
        finally:
            javdbauth_mod._CAPTCHA_LOCK.release()
        assert result["reason"] == "busy"


# ---------------------------------------------------------------- 提交登录


class TestLogin:
    def test_token_field(self, javdbauth_mod, home, monkeypatch):
        seen = {}

        def fake_post(host, path, fields, proxy="", timeout=0, *secrets):
            seen.update({"path": path, "fields": fields})
            return {"success": 1, "data": {"token": "jwt-token"}}

        monkeypatch.setattr(javdbauth_mod, "_post", fake_post)
        result = javdbauth_mod.login(" ss@example.com ", PASSWORD, "k-1", "abcd", home=str(home))

        assert result == {"ok": True, "token": "jwt-token"}
        assert seen["path"] == "/api/v1/sessions"
        assert seen["fields"]["captcha_key"] == "k-1"
        assert seen["fields"]["captcha"] == "abcd"
        assert seen["fields"]["username"] == "ss@example.com"

    def test_access_token_field(self, javdbauth_mod, home, monkeypatch):
        monkeypatch.setattr(
            javdbauth_mod, "_post",
            lambda *a, **k: {"success": 1, "data": {"access_token": "jwt-2"}},
        )
        result = javdbauth_mod.login("u", PASSWORD, "k", "code", home=str(home))
        assert result == {"ok": True, "token": "jwt-2"}

    def test_missing_token_is_protocol(self, javdbauth_mod, home, monkeypatch):
        monkeypatch.setattr(javdbauth_mod, "_post", lambda *a, **k: {"success": 1, "data": {}})
        result = javdbauth_mod.login("u", PASSWORD, "k", "code", home=str(home))
        assert result["ok"] is False and result["reason"] == "protocol"

    @pytest.mark.parametrize("action,reason", [
        ("InvalidCaptcha", "invalid_captcha"),
        ("InvalidCaptcha: 验证码错误，请重新输入", "invalid_captcha"),
        ("UpgradeRequired", "upgrade_required"),
        ("InvalidCredentials", "bad_credentials"),
        ("账号或密码错误", "bad_credentials"),
    ])
    def test_action_classification(self, javdbauth_mod, home, monkeypatch, action, reason):
        monkeypatch.setattr(javdbauth_mod, "_post", lambda *a, **k: {"success": 0, "action": action})
        result = javdbauth_mod.login("u", PASSWORD, "k", "code", home=str(home))
        assert result["ok"] is False and result["reason"] == reason

    def test_password_never_in_result(self, javdbauth_mod, home, monkeypatch):
        monkeypatch.setattr(
            javdbauth_mod, "_post",
            lambda *a, **k: {"success": 0, "error": f"rejected password {PASSWORD}"},
        )
        result = javdbauth_mod.login("u", PASSWORD, "k", "code", home=str(home))
        assert PASSWORD not in json.dumps(result, ensure_ascii=False)
        assert "***" in result["detail"]

    def test_network_error(self, javdbauth_mod, home, monkeypatch):
        def boom(*args, **kwargs):
            raise javdbauth_mod._HttpError("network", "URLError: timed out")

        monkeypatch.setattr(javdbauth_mod, "_post", boom)
        result = javdbauth_mod.login("u", PASSWORD, "k", "code", home=str(home))
        assert result["reason"] == "network"

    def test_explicit_host_is_the_only_candidate(self, javdbauth_mod, home, monkeypatch):
        calls = []

        def fake_post(host, *args, **kwargs):
            calls.append(host)
            return {"success": 1, "data": {"token": "t"}}

        monkeypatch.setattr(javdbauth_mod, "_post", fake_post)
        javdbauth_mod.login("u", PASSWORD, "k", "code", host="https://apidd.czssdgz.com",
                            home=str(home))
        assert calls == ["https://apidd.czssdgz.com"]

    def test_missing_captcha_fields(self, javdbauth_mod, home):
        result = javdbauth_mod.login("u", PASSWORD, "", "", home=str(home))
        assert result["reason"] == "invalid_captcha"

    def test_empty_credentials(self, javdbauth_mod, home):
        assert javdbauth_mod.login("", "", "k", "code", home=str(home))["reason"] == "invalid_input"

    def test_busy_lock(self, javdbauth_mod, home):
        assert javdbauth_mod._LOGIN_LOCK.acquire(blocking=False)
        try:
            result = javdbauth_mod.login("u", PASSWORD, "k", "code", home=str(home))
        finally:
            javdbauth_mod._LOGIN_LOCK.release()
        assert result["reason"] == "busy"


class TestUserFromToken:
    def test_numeric_id(self, javdbauth_mod):
        assert javdbauth_mod.user_from_token(_jwt({"id": 3491531, "username": "ssmengyan"})) == (
            3491531, "ssmengyan",
        )

    def test_string_sub(self, javdbauth_mod):
        assert javdbauth_mod.user_from_token(_jwt({"sub": "12345"}))[0] == 12345

    def test_nested_user(self, javdbauth_mod):
        assert javdbauth_mod.user_from_token(_jwt({"user": {"id": 7, "name": "neo"}})) == (7, "neo")

    def test_username_fallback(self, javdbauth_mod):
        assert javdbauth_mod.user_from_token(_jwt({"id": 1, "email": "a@b.c"}))[1] == "a@b.c"

    @pytest.mark.parametrize("token", ["", "not-a-jwt", "a.b", _jwt({})])
    def test_missing_claims(self, javdbauth_mod, token):
        assert javdbauth_mod.user_from_token(token) == (0, "")

    def test_is_jwt(self, javdbauth_mod):
        assert javdbauth_mod.is_jwt(TOKEN) is True
        assert javdbauth_mod.is_jwt("plain-token") is False


# ---------------------------------------------------------------- 写盘


class TestWriteAuth:
    def test_creates_new_file(self, javdbauth_mod, home):
        path = javdbauth_mod.auth_path(str(home))
        count = javdbauth_mod.write_auth(path, 3491531, "ssmengyan", TOKEN, password=PASSWORD)

        assert count == 1
        data = json.loads(path.read_text(encoding="utf-8"))
        assert data["default_user_id"] == 3491531
        assert data["accounts"] == [{
            "user_id": 3491531, "username": "ssmengyan", "token": TOKEN, "password": PASSWORD,
        }]
        assert path.read_text(encoding="utf-8").endswith("\n")
        # 原子写：临时文件不留残渣
        assert [p.name for p in path.parent.iterdir()] == ["auth.json"]

    def test_keeps_other_accounts(self, javdbauth_mod, home):
        path = javdbauth_mod.auth_path(str(home))
        path.parent.mkdir(parents=True)
        original = {
            "default_user_id": 2,
            "accounts": [
                {"user_id": 1, "username": "other", "password": "other-pw", "token": "old-1"},
                {"user_id": 2, "username": "me", "password": "old-pw", "token": "old-2"},
            ],
        }
        path.write_text(json.dumps(original), encoding="utf-8")

        javdbauth_mod.write_auth(path, 2, "me", "new-token", password="new-pw")
        data = json.loads(path.read_text(encoding="utf-8"))

        assert data["default_user_id"] == 2
        assert data["accounts"][0] == {
            "user_id": 1, "username": "other", "password": "other-pw", "token": "old-1",
        }
        assert data["accounts"][1] == {
            "user_id": 2, "username": "me", "password": "new-pw", "token": "new-token",
        }

    def test_new_account_keeps_existing_defaults(self, javdbauth_mod, home):
        path = javdbauth_mod.auth_path(str(home))
        path.parent.mkdir(parents=True)
        path.write_text(json.dumps({
            "default_user_id": 1,
            "accounts": [{"user_id": 1, "username": "other", "password": "pw", "token": "t"}],
        }), encoding="utf-8")

        count = javdbauth_mod.write_auth(path, 3, "new", "t-3")
        data = json.loads(path.read_text(encoding="utf-8"))
        assert count == 2
        assert data["default_user_id"] == 3
        assert data["accounts"][0]["password"] == "pw"
        assert data["accounts"][1]["password"] == ""

    def test_missing_user_id_single_account(self, javdbauth_mod, home):
        path = javdbauth_mod.auth_path(str(home))
        path.parent.mkdir(parents=True)
        path.write_text(json.dumps({
            "default_user_id": 0,
            "accounts": [{"user_id": 0, "username": "only", "password": "pw", "token": "old"}],
        }), encoding="utf-8")

        count = javdbauth_mod.write_auth(path, 0, "only", "new-token")
        data = json.loads(path.read_text(encoding="utf-8"))
        assert count == 1
        assert data["accounts"] == [
            {"user_id": 0, "username": "only", "password": "pw", "token": "new-token"},
        ]

    def test_corrupt_file_is_replaced(self, javdbauth_mod, home):
        path = javdbauth_mod.auth_path(str(home))
        path.parent.mkdir(parents=True)
        path.write_text("{不是 JSON", encoding="utf-8")
        javdbauth_mod.write_auth(path, 9, "x", "t")
        assert json.loads(path.read_text(encoding="utf-8"))["accounts"][0]["user_id"] == 9

    def test_keeps_unknown_top_level_keys(self, javdbauth_mod, home):
        path = javdbauth_mod.auth_path(str(home))
        path.parent.mkdir(parents=True)
        path.write_text(json.dumps({"default_user_id": 1, "accounts": [], "future": {"a": 1}}),
                        encoding="utf-8")
        javdbauth_mod.write_auth(path, 1, "u", "t")
        assert json.loads(path.read_text(encoding="utf-8"))["future"] == {"a": 1}

    @pytest.mark.skipif(os.name == "nt", reason="Windows 只有只读位，没有 0600 / 0700")
    def test_permissions(self, javdbauth_mod, home):
        path = javdbauth_mod.auth_path(str(home))
        javdbauth_mod.write_auth(path, 1, "u", "t")
        assert stat.S_IMODE(path.stat().st_mode) == 0o600
        assert stat.S_IMODE(path.parent.stat().st_mode) == 0o700

    def test_snapshot_and_restore(self, javdbauth_mod, home):
        path = javdbauth_mod.auth_path(str(home))
        assert javdbauth_mod.snapshot(path) is None
        path.parent.mkdir(parents=True)
        path.write_text("original", encoding="utf-8")
        blob = javdbauth_mod.snapshot(path)

        javdbauth_mod.write_auth(path, 1, "u", "t")
        assert "original" not in path.read_text(encoding="utf-8")
        assert javdbauth_mod.restore(path, blob) is True
        assert path.read_text(encoding="utf-8") == "original"

        assert javdbauth_mod.restore(path, None) is True
        assert path.exists() is False


# ---------------------------------------------------------------- 文案与并发


class TestMessages:
    def test_upgrade_message_does_not_diagnose_missing_captcha(self, javdbauth_mod):
        text = javdbauth_mod.message_for("upgrade_required")
        assert "UpgradeRequired" in text
        assert "图形验证码" not in text and "已失效" not in text
        assert "检查账号密码" not in text

    def test_invalid_captcha_asks_for_new_image(self, javdbauth_mod):
        assert "换一张" in javdbauth_mod.message_for("invalid_captcha")

    def test_unknown_reason_falls_back(self, javdbauth_mod):
        assert javdbauth_mod.message_for("who-knows") == javdbauth_mod.MESSAGES["login_failed"]

    def test_write_failed_keeps_detail(self, javdbauth_mod):
        text = javdbauth_mod.message_for("write_failed", "Permission denied")
        assert "Permission denied" in text


def test_redact_hides_password_and_proxy_credentials(javdbauth_mod):
    text = javdbauth_mod.redact(
        "POST http://user:pw@proxy.local failed for s3cr3t", "s3cr3t",  # sensitive-ok 反例夹具：要测的正是代理口令脱敏
    )
    assert "s3cr3t" not in text
    assert "pw@" not in text


def test_concurrent_captcha_only_one_wins(javdbauth_mod, home, monkeypatch):
    """同一实例并发取图：第二个必须直接回 busy，不能两张图互相作废。"""
    started = threading.Event()
    release = threading.Event()
    results = []

    def fake_post(*args, **kwargs):
        started.set()
        release.wait(5)
        return _captcha_payload()

    monkeypatch.setattr(javdbauth_mod, "_post", fake_post)

    def worker():
        results.append(javdbauth_mod.captcha(home=str(home)))

    thread = threading.Thread(target=worker)
    thread.start()
    assert started.wait(5)
    second = javdbauth_mod.captcha(home=str(home))
    release.set()
    thread.join(5)

    assert second["reason"] == "busy"
    assert len(results) == 1 and results[0]["ok"] is True


# ---------------------------------------------------------------- HTTP 端点


def _load_entry():
    """复用 `test_api_scrape` 的加载器（含宿主 `app.sdk` 空壳）。"""
    from test_api_scrape import _load_entry as loader

    return loader()


class _FakeRequest:
    def __init__(self, body=None, method="POST"):
        self.method = method
        self._body = body
        self.query_params = {}

    async def json(self):
        if self._body is None:
            raise ValueError("没有请求体")
        return self._body


def _call(coro):
    return asyncio.run(coro)


@pytest.fixture
def api_mod():
    return _load_entry()


@pytest.fixture
def fake_store(tmp_path, store_mod):
    instance = store_mod.Store(db_path=tmp_path / "captcha.db")
    instance.init()
    return instance


class _StubClient:
    """`JavdbClient` 替身：登录回执可配，`auth_check` / `set_auto_relogin` 都记账。"""

    def __init__(self, check=None):
        self.bin_path = "/opt/javdb"
        self.proxy = ""
        self.calls = []
        self.relogin = []
        self.check = check or {"ok": True, "logged_in": True, "reason": "", "detail": "已登录"}

    def auth_login(self, username, password, *, auto_relogin=None, timeout=30):
        self.calls.append({"username": username, "password": password,
                           "auto_relogin": auto_relogin})
        return {"ok": True, "logged_in": True, "reason": "ok", "detail": "login ok"}

    def auth_check(self, timeout=20):
        return dict(self.check)

    def set_auto_relogin(self, enabled):
        self.relogin.append(bool(enabled))
        return True

    def state(self):
        return {"authExpired": False}


@pytest.fixture
def plugin(api_mod, fake_store, tmp_path, monkeypatch):
    instance = api_mod.AVHelper()
    instance._enabled = True
    instance._proxy = ""
    instance._store = fake_store
    instance._javdb_auth_cache = (0.0, {})
    instance._javdb_captcha_host = ""
    monkeypatch.setattr(instance, "_javdb_probe_client", lambda proxy="": instance._client)
    monkeypatch.setattr(api_mod.javdbauth, "auth_path", lambda home=None: tmp_path / "auth.json")
    return instance


class TestRoutes:
    def test_new_routes_are_bear_post(self, plugin):
        routes = {route["path"]: route for route in plugin.get_api()}
        for path in ("/javdb/captcha", "/javdb/token", "/javdb/login"):
            route = routes.get(path)
            assert route is not None, path
            assert route["methods"] == ["POST"]
            assert route.get("auth") == "bear"
            assert str(route.get("summary") or "").strip()
        # 全插件只有 /img 匿名（新端点没有破例）
        assert sorted(p for p, r in routes.items() if r.get("allow_anonymous")) == ["/img"]


class TestCaptchaRoute:
    def test_explicit_web_skips_app_even_with_no_cli(self, plugin, api_mod, monkeypatch):
        monkeypatch.setattr(api_mod.javdbauth, "captcha", lambda **kw: pytest.fail("不应请求 App"))
        seen = []
        def website(proxy):
            seen.append(proxy)
            return {"ok": True, "source": "web", "host": "https://javdb.com",
                    "captchaKey": "web:once", "image": "data:image/gif;base64,R0lGOD", "expiresIn": 300}
        monkeypatch.setattr(api_mod.javdbweb, "captcha", website)
        result = _call(plugin.api_javdb_captcha(_FakeRequest({"source": "web", "proxy": "http://draft"})))
        assert result["success"] and result["captchaKey"] == "web:once" and result["source"] == "web"
        assert _call(plugin.api_javdb_captcha(_FakeRequest({"source": "other"})))["reason"] == "invalid_input"
        assert seen == ["http://draft"]

    def test_success_shape(self, plugin, api_mod, monkeypatch):
        monkeypatch.setattr(api_mod.javdbauth, "captcha", lambda proxy="": {
            "ok": True, "captchaKey": "k-9", "image": "data:image/gif;base64,R0lGOD",
            "expiresIn": 300, "host": "https://apidd.spthgb.com",
        })
        payload = _call(plugin.api_javdb_captcha(_FakeRequest({})))
        assert payload == {
            "success": True,
            "captchaKey": "k-9",
            "image": "data:image/gif;base64,R0lGOD",
            "expiresIn": 300,
            "host": "https://apidd.spthgb.com",
        }
        # 记住发图的 host：登录必须回到同一个 host（验证码 key 是那边发的）
        assert plugin._javdb_captcha_host == "https://apidd.spthgb.com"

    def test_failure_is_actionable(self, plugin, api_mod, monkeypatch):
        monkeypatch.setattr(api_mod.javdbauth, "captcha", lambda proxy="": {
            "ok": False, "reason": "network", "detail": "URLError: timed out",
        })
        payload = _call(plugin.api_javdb_captcha(_FakeRequest(None)))
        assert payload["success"] is False
        assert payload["reason"] == "network"
        assert "代理" in payload["message"]
        assert payload["detail"] == "URLError: timed out"

    def test_proxy_draft_passed(self, plugin, api_mod, monkeypatch):
        seen = {}
        monkeypatch.setattr(api_mod.javdbauth, "captcha", lambda proxy="": seen.update({"proxy": proxy}) or {
            "ok": True, "captchaKey": "k", "image": "data:image/gif;base64,R0lGOD",
            "expiresIn": 300, "host": "h",
        })
        _call(plugin.api_javdb_captcha(_FakeRequest({"proxy": " http://proxy.local:7890 "})))
        assert seen["proxy"] == "http://proxy.local:7890"


class TestCaptchaLoginRoute:
    def test_success_writes_verifies_and_snapshots(self, plugin, api_mod, tmp_path, monkeypatch):
        token = _jwt({"id": 3491531, "username": "ssmengyan"})
        monkeypatch.setattr(api_mod.javdbauth, "login", lambda *a, **k: {"ok": True, "token": token})
        stub = _StubClient()
        plugin._client = stub
        plugin._javdb_captcha_host = "https://apidd.spthgb.com"
        plugin._cache_write("fail:rank:week:censored", {"reason": "old"}, 120)

        payload = _call(plugin.api_javdb_login(_FakeRequest({
            "username": "ssmengyan", "password": PASSWORD,
            "captchaKey": "k-1", "captcha": "abcd", "autoRelogin": False,
        })))

        assert payload["success"] is True and payload["ok"] is True
        assert payload["logged_in"] is True
        assert payload["username"] == "ssmengyan"
        assert payload["user_id"] == 3491531
        assert payload["checked_at"] > 0
        assert PASSWORD not in json.dumps(payload, ensure_ascii=False)
        # auth.json 确实写进去了（按 user_id upsert，带 token）
        data = json.loads((tmp_path / "auth.json").read_text(encoding="utf-8"))
        assert data["default_user_id"] == 3491531
        assert data["accounts"][0]["token"] == token
        # 复核真的跑了，auto_relogin 也被写关
        assert stub.calls == []
        assert stub.relogin == [False]
        # 成功后清负缓存 + 写登录态快照
        assert [r for r in plugin._store.cache_all() if r["key"].startswith("fail:")] == []
        stamp, cached = plugin._javdb_auth_cache
        assert stamp > 0 and cached["logged_in"] is True

    def test_invalid_captcha_does_not_write(self, plugin, api_mod, tmp_path, monkeypatch):
        monkeypatch.setattr(api_mod.javdbauth, "login", lambda *a, **k: {
            "ok": False, "reason": "invalid_captcha", "detail": "InvalidCaptcha: 验证码错误",
        })
        plugin._client = _StubClient()
        payload = _call(plugin.api_javdb_login(_FakeRequest({
            "username": "u", "password": PASSWORD, "captchaKey": "k", "captcha": "zzzz",
        })))
        assert payload["success"] is False and payload["reason"] == "invalid_captcha"
        assert "换一张" in payload["message"]
        assert (tmp_path / "auth.json").exists() is False
        assert PASSWORD not in json.dumps(payload, ensure_ascii=False)

    def test_verification_failure_restores_auth_file(self, plugin, api_mod, tmp_path, monkeypatch):
        path = tmp_path / "auth.json"
        path.write_text('{"default_user_id": 1, "accounts": [{"user_id": 1, "token": "old"}]}',
                        encoding="utf-8")
        before = path.read_bytes()
        monkeypatch.setattr(api_mod.javdbauth, "login",
                            lambda *a, **k: {"ok": True, "token": _jwt({"id": 1, "username": "u"})})
        plugin._client = _StubClient(check={"ok": True, "logged_in": False,
                                            "reason": "auth_expired", "detail": "JWT 过期"})

        payload = _call(plugin.api_javdb_login(_FakeRequest({
            "username": "u", "password": PASSWORD, "captchaKey": "k", "captcha": "abcd",
        })))
        assert payload["success"] is False and payload["reason"] == "write_failed"
        assert path.read_bytes() == before

    def test_write_failure_is_reported(self, plugin, api_mod, monkeypatch):
        monkeypatch.setattr(api_mod.javdbauth, "login",
                            lambda *a, **k: {"ok": True, "token": _jwt({"id": 1})})
        monkeypatch.setattr(api_mod.javdbauth, "snapshot", lambda path: None)

        def boom(*args, **kwargs):
            raise OSError(13, "Permission denied")

        monkeypatch.setattr(api_mod.javdbauth, "write_auth", boom)
        plugin._client = _StubClient()
        payload = _call(plugin.api_javdb_login(_FakeRequest({
            "username": "u", "password": PASSWORD, "captchaKey": "k", "captcha": "abcd",
        })))
        assert payload["success"] is False and payload["reason"] == "write_failed"
        assert "Permission denied" in payload["detail"]

    @pytest.mark.parametrize("fields", [{"captchaKey": "k"}, {"captcha": "abcd"}, {"captchaKey": "", "captcha": ""}])
    def test_half_captcha_never_falls_back_to_cli(self, plugin, api_mod, fields):
        stub = _StubClient()
        plugin._client = stub
        payload = _call(plugin.api_javdb_login(_FakeRequest({
            "username": "u", "password": PASSWORD, **fields,
        })))
        assert payload["success"] is False and payload["reason"] == "invalid_captcha"
        assert "不完整" in payload["message"]
        assert stub.calls == []


class TestLegacyCliLoginRoute:
    def test_without_captcha_still_uses_cli(self, plugin):
        stub = _StubClient()
        plugin._client = stub
        payload = _call(plugin.api_javdb_login(_FakeRequest({
            "username": "u", "password": PASSWORD, "autoRelogin": True,
        })))
        assert payload["success"] is True
        assert stub.calls == [{"username": "u", "password": PASSWORD, "auto_relogin": True}]
        assert PASSWORD not in json.dumps(payload, ensure_ascii=False)

    def test_upgrade_required_is_not_password_error(self, plugin):
        class _UpgradeClient(_StubClient):
            def auth_login(self, *args, **kwargs):
                return {"ok": False, "logged_in": False, "reason": "upgrade_required",
                        "detail": "UpgradeRequired: Please update the app"}

        plugin._client = _UpgradeClient()
        payload = _call(plugin.api_javdb_login(_FakeRequest({
            "username": "u", "password": PASSWORD,
        })))
        assert payload["reason"] == "upgrade_required"
        assert "接口要求升级" in payload["message"]
        assert "密码" not in payload["message"] and "验证码" not in payload["message"]
        assert PASSWORD not in json.dumps(payload, ensure_ascii=False)


class TestTokenRoute:
    def test_import_success(self, plugin, tmp_path):
        plugin._client = _StubClient()
        payload = _call(plugin.api_javdb_token(_FakeRequest({"token": TOKEN})))
        assert payload["success"] is True and payload["logged_in"] is True
        assert payload["username"] == "ssmengyan"
        data = json.loads((tmp_path / "auth.json").read_text(encoding="utf-8"))
        assert data["accounts"][0]["token"] == TOKEN
        # token 只进盘，不进响应
        assert TOKEN not in json.dumps(payload, ensure_ascii=False)

    def test_non_jwt_rejected_without_touching_disk(self, plugin, tmp_path):
        plugin._client = _StubClient()
        payload = _call(plugin.api_javdb_token(_FakeRequest({"token": "plain-token"})))
        assert payload["success"] is False and payload["reason"] == "invalid_token"
        assert (tmp_path / "auth.json").exists() is False

    def test_rejected_token_restores_previous(self, plugin, tmp_path):
        path = tmp_path / "auth.json"
        path.write_text('{"default_user_id": 1, "accounts": [{"user_id": 1, "token": "old"}]}',
                        encoding="utf-8")
        before = path.read_bytes()
        plugin._client = _StubClient(check={"ok": True, "logged_in": False,
                                            "reason": "auth_expired", "detail": "User does not exist"})
        payload = _call(plugin.api_javdb_token(_FakeRequest({"token": TOKEN})))
        assert payload["success"] is False and payload["reason"] == "invalid_token"
        assert "复核未通过" in payload["message"]
        assert path.read_bytes() == before
        assert TOKEN not in json.dumps(payload, ensure_ascii=False)


class TestAuthCheckObservation:
    def test_active_website_wins_until_verified_app_switch(self, plugin, api_mod, monkeypatch, sandbox_paths):
        web = api_mod.javdbweb
        web._save("current", {"_jdb_session": "current-session"})
        monkeypatch.setattr(web, "_verify", lambda s: None)
        plugin._client = _StubClient(check={"ok": True, "logged_in": True, "username": "app"})
        assert plugin._check_javdb_auth(fresh=True)["username"] == "current"
        plugin._client.check = {"ok": False, "logged_in": False, "reason": "upgrade_required"}
        assert not plugin._import_javdb_token(TOKEN)["success"]
        assert web.has_session()
        plugin._client.check = {"ok": True, "logged_in": True, "username": "app"}
        assert plugin._import_javdb_token(TOKEN)["success"]
        assert not web.has_session()
        assert plugin._check_javdb_auth(fresh=True)["username"] == "app"

    def test_refresh_rankings_bypasses_cache_and_keeps_last_success(self, plugin, api_mod, monkeypatch, sandbox_paths):
        responses = iter([{"movies": [{"number": "A"}]}, {"movies": [{"number": "B"}]}, None])
        client = api_mod.JavdbClient()
        plugin._client = client
        monkeypatch.setattr(client, "rankings", lambda **kw: next(responses))
        monkeypatch.setattr(plugin, "_movie", lambda movie, kind: movie)
        monkeypatch.setattr(plugin, "remember_thumbs", lambda movies: None)
        assert plugin.api_rankings()["movies"][0]["number"] == "A"
        assert plugin.api_rankings()["movies"][0]["number"] == "A"
        assert plugin.api_rankings(fresh=1)["movies"][0]["number"] == "B"
        assert not plugin.api_rankings(fresh=1)["success"]
        assert plugin.api_rankings()["movies"][0]["number"] == "B"

    def test_unknown_is_not_expired_or_cached(self, plugin, api_mod, monkeypatch):
        monkeypatch.setattr(api_mod.javdbweb, "has_session", lambda: False)
        stub = _StubClient(check={"logged_in": False, "ok": False, "reason": "upgrade_required"})
        plugin._client = stub
        result = plugin._check_javdb_auth()
        assert result["success"] is False
        assert result["javdb_ready"] and result["reason"] == "upgrade_required"
        assert "失效" not in result["message"] and "密码" not in result["message"]
        stub.check = {"ok": True, "logged_in": True, "username": "recovered"}
        assert plugin._check_javdb_auth()["username"] == "recovered"

    def test_web_captcha_never_submits_to_app(self, plugin, api_mod, monkeypatch, tmp_path):
        path = tmp_path / "auth.json"
        path.write_bytes(b"unchanged")
        plugin._client = _StubClient()
        monkeypatch.setattr(api_mod.javdbauth, "captcha", lambda **kw: {"ok": False, "reason": "upgrade_required"})
        monkeypatch.setattr(api_mod.javdbweb, "captcha", lambda proxy: {
            "ok": True, "source": "web", "host": "https://javdb.com", "captchaKey": "web:test",
            "image": "data:image/gif;base64,R0lGOD", "expiresIn": 300,
        })
        monkeypatch.setattr(api_mod.javdbauth, "login", lambda *args, **kw: pytest.fail("App 不可接收官网验证码"))
        seen = []
        def submit(user, password, key, code, proxy):
            seen.append((user, key, code, proxy))
            return {"ok": True, "logged_in": True}

        monkeypatch.setattr(api_mod.javdbweb, "login", submit)
        image = _call(plugin.api_javdb_captcha(_FakeRequest({})))
        assert image["source"] == "web" and image["success"]
        result = _call(plugin.api_javdb_login(_FakeRequest({
            "username": "viewer", "password": PASSWORD, "captchaKey": image["captchaKey"], "captcha": "abcde",
        })))
        assert seen == [("viewer", "web:test", "abcde", "")]
        assert result["logged_in"] and result["source"] == "web"
        assert PASSWORD not in str(result) and path.read_bytes() == b"unchanged"

    def test_web_cannot_verify_imported_app_token(self, plugin, api_mod, monkeypatch, tmp_path):
        plugin._client = _StubClient(check={"ok": False, "logged_in": False, "reason": "upgrade_required"})
        monkeypatch.setattr(api_mod.javdbweb, "has_session", lambda: True)
        monkeypatch.setattr(api_mod.javdbweb, "check", lambda proxy: {"ok": True, "logged_in": True, "source": "web"})
        assert plugin._check_javdb_auth()["source"] == "web"
        result = _call(plugin.api_javdb_token(_FakeRequest({"token": TOKEN})))
        assert result["success"] is False and result["reason"] == "upgrade_required"
        assert TOKEN not in str(result) and not (tmp_path / "auth.json").exists()

    def test_payload_carries_client_state_and_account(self, plugin):
        plugin._client = _StubClient(check={"ok": True, "logged_in": True, "reason": "",
                                            "detail": "ok\t3491531\tssmengyan",
                                            "user_id": 3491531, "username": "ssmengyan"})
        payload = _call(plugin.api_javdb_auth(_FakeRequest({}, method="GET"), fresh=1))
        assert payload["username"] == "ssmengyan"
        assert payload["user_id"] == 3491531
        assert payload["client"] == {"authExpired": False}
