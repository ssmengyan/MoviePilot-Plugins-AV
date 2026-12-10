"""设置台内嵌账号登录：`JavdbClient.auth_login()` 与 `POST /javdb/login`。

三条红线在这份用例里逐一钉死：
1. 命令参数必须是 `[--proxy …] auth login -u … -p … --use`，且 `stdin=DEVNULL`（容器 uvicorn
   继承到打开的管道会阻塞到超时）；
2. 密码原文**绝不**出现在返回字典、日志或异常文本里（失败/异常/超时都验一遍）；
3. 登录失败**不写 1 小时冷却**（`_COOLDOWN_UNTIL`），失败后用户改完代理能立刻重试。
"""

import asyncio
import subprocess

import pytest

PASSWORD = "s3cr3t-Passw0rd"
USERNAME = "viewer@example.com"


class _Proc:
    """`subprocess.run` 的返回替身（`text=True` → stdout/stderr 是字符串）。"""

    def __init__(self, returncode=0, stdout="", stderr=""):
        self.returncode = returncode
        self.stdout = stdout
        self.stderr = stderr


class _RecordingLogger:
    """收集日志文本，供「密码不落日志」的断言。"""

    def __init__(self):
        self.lines = []

    def _record(self, level):
        def sink(*args, **kwargs):
            self.lines.append(f"{level} " + " ".join(str(a) for a in args))
        return sink

    def __getattr__(self, name):
        return self._record(name)

    def text(self):
        return "\n".join(self.lines)


@pytest.fixture
def logs(client_mod, monkeypatch):
    """把 client 模块的 logger 换成记录器（每个用例一份）。"""
    sink = _RecordingLogger()
    monkeypatch.setattr(client_mod, "logger", sink)
    return sink


@pytest.fixture(autouse=True)
def clean_state(client_mod):
    """每个用例前后清空模块级失败计数 / 冷却 / 登录失效标记。"""
    client_mod.reset()
    yield
    client_mod.reset()


# --------------------------------------------------------------- 参数组装

class TestAuthLoginArgs:
    def test_command_shape_with_proxy(self, client_mod, logs, monkeypatch):
        seen = {}

        def fake_run(cmd, **kwargs):
            seen["cmd"] = cmd
            seen["kwargs"] = kwargs
            return _Proc(0, stdout="login ok")

        monkeypatch.setattr(client_mod.subprocess, "run", fake_run)
        client = client_mod.JavdbClient(bin_path="/opt/javdb", proxy="http://127.0.0.1:7890")
        result = client.auth_login(USERNAME, PASSWORD)

        assert seen["cmd"] == [
            "/opt/javdb", "--proxy", "http://127.0.0.1:7890",
            "auth", "login", "-u", USERNAME, "-p", PASSWORD, "--use",
        ]
        assert seen["kwargs"]["stdin"] is subprocess.DEVNULL
        assert seen["kwargs"]["capture_output"] is True
        assert seen["kwargs"]["text"] is True
        assert result == {"ok": True, "logged_in": True, "reason": "ok", "detail": "login ok"}

    def test_command_shape_without_proxy(self, client_mod, logs, monkeypatch):
        seen = {}

        def fake_run(cmd, **kwargs):
            seen["cmd"] = cmd
            return _Proc(0, stdout="ok")

        monkeypatch.setattr(client_mod.subprocess, "run", fake_run)
        client = client_mod.JavdbClient(bin_path="/opt/javdb", proxy="")
        client.auth_login(USERNAME, PASSWORD)
        # 代理留空时不能传 `--proxy ""`：显式空串会把 javdb-cli 自己的配置压掉
        assert seen["cmd"][:2] == ["/opt/javdb", "auth"]

    def test_empty_input_rejected_without_spawning(self, client_mod, logs, monkeypatch):
        called = []
        monkeypatch.setattr(client_mod.subprocess, "run", lambda *a, **k: called.append(a))
        client = client_mod.JavdbClient(bin_path="/opt/javdb", proxy="")

        for user, pwd in (("", PASSWORD), (USERNAME, ""), ("  ", "  ")):
            result = client.auth_login(user, pwd)
            assert result["ok"] is False and result["logged_in"] is False
            assert result["reason"] == "invalid_input"
            assert result["detail"] == "请填写账号和密码"
        assert called == []

    def test_username_is_stripped(self, client_mod, logs, monkeypatch):
        seen = {}

        def fake_run(cmd, **kwargs):
            seen["cmd"] = cmd
            return _Proc(0, stdout="ok")

        monkeypatch.setattr(client_mod.subprocess, "run", fake_run)
        client_mod.JavdbClient(bin_path="/opt/javdb", proxy="").auth_login(f"  {USERNAME}  ", PASSWORD)
        assert seen["cmd"][seen["cmd"].index("-u") + 1] == USERNAME


# --------------------------------------------------------------- 成功路径

class TestAuthLoginSuccess:
    def test_clears_auth_expired_and_returns_logged_in(self, client_mod, logs, monkeypatch):
        monkeypatch.setattr(client_mod.subprocess, "run", lambda *a, **k: _Proc(0, stdout="已登录"))
        client = client_mod.JavdbClient(bin_path="/opt/javdb", proxy="")
        client._auth_fail("rank:week:censored", "JWTVerificationError")
        assert client.auth_expired() is True

        result = client.auth_login(USERNAME, PASSWORD)
        assert result["ok"] is True and result["logged_in"] is True
        assert result["reason"] == "ok"
        # 登录成功即抹掉进程内「登录已失效」标记，后续调用不再被当成鉴权失败
        assert client.auth_expired() is False

    def test_auto_relogin_true_sets_config(self, client_mod, logs, monkeypatch):
        calls = []

        def fake_run(cmd, **kwargs):
            calls.append((cmd, kwargs))
            return _Proc(0, stdout="ok")

        monkeypatch.setattr(client_mod.subprocess, "run", fake_run)
        client_mod.JavdbClient(bin_path="/opt/javdb", proxy="").auth_login(
            USERNAME, PASSWORD, auto_relogin=True,
        )
        assert len(calls) == 2
        cmd, kwargs = calls[1]
        assert cmd == ["/opt/javdb", "config", "set", "auto_relogin", "true"]
        assert kwargs["stdin"] is subprocess.DEVNULL

    def test_auto_relogin_false_sets_config(self, client_mod, logs, monkeypatch):
        calls = []

        def fake_run(cmd, **kwargs):
            calls.append(cmd)
            return _Proc(0, stdout="ok")

        monkeypatch.setattr(client_mod.subprocess, "run", fake_run)
        client_mod.JavdbClient(bin_path="/opt/javdb", proxy="").auth_login(
            USERNAME, PASSWORD, auto_relogin=False,
        )
        assert calls[1] == ["/opt/javdb", "config", "set", "auto_relogin", "false"]

    def test_auto_relogin_omitted_runs_only_login(self, client_mod, logs, monkeypatch):
        calls = []
        monkeypatch.setattr(
            client_mod.subprocess, "run",
            lambda cmd, **kwargs: calls.append(cmd) or _Proc(0, stdout="ok"),
        )
        client_mod.JavdbClient(bin_path="/opt/javdb", proxy="").auth_login(USERNAME, PASSWORD)
        assert len(calls) == 1

    def test_auto_relogin_failure_keeps_login_success(self, client_mod, logs, monkeypatch):
        calls = []

        def fake_run(cmd, **kwargs):
            calls.append(cmd)
            if cmd[1:3] == ["config", "set"]:
                raise RuntimeError("config 写不进去")
            return _Proc(0, stdout="ok")

        monkeypatch.setattr(client_mod.subprocess, "run", fake_run)
        result = client_mod.JavdbClient(bin_path="/opt/javdb", proxy="").auth_login(
            USERNAME, PASSWORD, auto_relogin=True,
        )
        # 配置命令失败只打 warning，登录结果仍然是成功的
        assert result["ok"] is True and result["logged_in"] is True
        assert "auto_relogin" in logs.text()


# --------------------------------------------------------------- 失败路径

class TestAuthLoginFailure:
    def test_nonzero_exit_is_login_failed_and_redacted(self, client_mod, logs, monkeypatch):
        monkeypatch.setattr(
            client_mod.subprocess, "run",
            lambda *a, **k: _Proc(1, stdout="", stderr=f"auth failed for {USERNAME} / {PASSWORD}"),
        )
        client = client_mod.JavdbClient(bin_path="/opt/javdb", proxy="")
        result = client.auth_login(USERNAME, PASSWORD)

        assert result["ok"] is False and result["logged_in"] is False
        assert result["reason"] == "login_failed"
        assert PASSWORD not in str(result)
        assert "***" in result["detail"]
        assert PASSWORD not in logs.text()
        # 失败不写冷却：用户改完代理能立刻重试
        assert client.cooldown_left("auth:login") == 0
        assert client_mod._COOLDOWN_UNTIL == {}

    def test_empty_output_gets_default_hint(self, client_mod, logs, monkeypatch):
        monkeypatch.setattr(client_mod.subprocess, "run", lambda *a, **k: _Proc(2, stdout="", stderr=""))
        result = client_mod.JavdbClient(bin_path="/opt/javdb", proxy="").auth_login(USERNAME, PASSWORD)
        assert result["ok"] is False
        assert result["detail"] == "账号或密码错误，或代理不可达"

    def test_auth_error_marker_on_zero_exit_is_failure(self, client_mod, logs, monkeypatch):
        """退出码 0 但输出里带登录失败标记时不能当成功（否则界面会假装已登录）。"""
        monkeypatch.setattr(
            client_mod.subprocess, "run",
            lambda *a, **k: _Proc(0, stdout="JWTVerificationError: Invalid Signature"),
        )
        result = client_mod.JavdbClient(bin_path="/opt/javdb", proxy="").auth_login(USERNAME, PASSWORD)
        assert result["ok"] is False and result["logged_in"] is False

    def test_bin_missing_is_redacted(self, client_mod, logs, monkeypatch):
        def boom(*args, **kwargs):
            raise FileNotFoundError(f"no such file: {PASSWORD}")

        monkeypatch.setattr(client_mod.subprocess, "run", boom)
        result = client_mod.JavdbClient(bin_path="/opt/javdb", proxy="").auth_login(USERNAME, PASSWORD)
        assert result["reason"] == "bin_missing"
        assert result["ok"] is False
        assert PASSWORD not in str(result) and PASSWORD not in logs.text()

    def test_permission_denied_is_redacted(self, client_mod, logs, monkeypatch):
        def boom(*args, **kwargs):
            raise PermissionError(f"denied: {PASSWORD}")

        monkeypatch.setattr(client_mod.subprocess, "run", boom)
        result = client_mod.JavdbClient(bin_path="/opt/javdb", proxy="").auth_login(USERNAME, PASSWORD)
        assert result["reason"] == "permission_denied"
        assert PASSWORD not in str(result) and PASSWORD not in logs.text()

    def test_timeout_is_redacted_and_cooled_down_free(self, client_mod, logs, monkeypatch):
        def boom(*args, **kwargs):
            raise subprocess.TimeoutExpired(cmd=f"javdb auth login -p {PASSWORD}", timeout=30)

        monkeypatch.setattr(client_mod.subprocess, "run", boom)
        client = client_mod.JavdbClient(bin_path="/opt/javdb", proxy="")
        result = client.auth_login(USERNAME, PASSWORD, timeout=30)

        assert result["reason"] == "timeout"
        assert result["ok"] is False and result["logged_in"] is False
        assert PASSWORD not in str(result) and PASSWORD not in logs.text()
        assert client_mod._COOLDOWN_UNTIL == {}

    def test_unexpected_error_is_redacted(self, client_mod, logs, monkeypatch):
        def boom(*args, **kwargs):
            raise RuntimeError(f"炸了：{PASSWORD}")

        monkeypatch.setattr(client_mod.subprocess, "run", boom)
        result = client_mod.JavdbClient(bin_path="/opt/javdb", proxy="").auth_login(USERNAME, PASSWORD)
        assert result["reason"] == "error"
        assert PASSWORD not in str(result) and PASSWORD not in logs.text()

    def test_redact_secret_also_masks_proxy_credentials(self, client_mod):
        # 反例夹具：这一行必须写出「URL 里带口令」的形状，否则测不到 mask() 的脱敏分支。
        text = "cmd http://user:pw@proxy.local --password hunter2"  # sensitive-ok
        out = client_mod._redact_secret(text, "hunter2")
        assert "hunter2" not in out
        assert "pw@" not in out
        assert "***" in out

    def test_redact_secret_keeps_text_when_secret_empty(self, client_mod):
        assert client_mod._redact_secret("plain text", "") == "plain text"


# --------------------------------------------------------------- HTTP 端点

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
    instance = store_mod.Store(db_path=tmp_path / "login.db")
    instance.init()
    return instance


@pytest.fixture
def plugin(api_mod, fake_store):
    instance = api_mod.AVHelper()
    instance._enabled = True
    instance._proxy = ""
    instance._store = fake_store
    instance._javdb_auth_cache = (0.0, {})
    return instance


class _StubClient:
    """`JavdbClient` 替身：只记参数、按预设回执。"""

    def __init__(self, bin_path="/opt/javdb", proxy="", result=None):
        self.bin_path = bin_path
        self.proxy = proxy
        self.result = result or {"ok": True, "logged_in": True, "reason": "ok", "detail": "登录成功"}
        self.calls = []

    def auth_login(self, username, password, *, auto_relogin=None, timeout=30):
        self.calls.append({
            "username": username, "password": password,
            "auto_relogin": auto_relogin, "timeout": timeout,
        })
        return dict(self.result)


class TestLoginRoute:
    def test_route_registered_as_bear_with_summary(self, plugin):
        routes = {route["path"]: route for route in plugin.get_api()}
        route = routes.get("/javdb/login")
        assert route is not None
        assert route["methods"] == ["POST"]
        assert route.get("auth") == "bear"
        assert str(route.get("summary") or "").strip()
        assert callable(route.get("endpoint"))
        # 全插件只有 /img 匿名
        assert sorted(p for p, r in routes.items() if r.get("allow_anonymous")) == ["/img"]

    def test_success_clears_fail_cache_and_updates_auth_snapshot(self, plugin):
        plugin._cache_write("fail:rank:week:censored", {"reason": "old"}, 120)
        assert [r for r in plugin._store.cache_all() if r["key"].startswith("fail:")] != []
        stub = _StubClient()
        plugin._client = stub

        payload = _call(plugin.api_javdb_login(_FakeRequest({
            "username": USERNAME, "password": PASSWORD, "autoRelogin": True,
        })))

        assert payload["success"] is True and payload["ok"] is True
        assert payload["logged_in"] is True and payload["javdb_ready"] is True
        assert payload["checked_at"] > 0
        assert payload["message"] == "JavDB 登录成功"
        assert stub.calls == [{
            "username": USERNAME, "password": PASSWORD, "auto_relogin": True, "timeout": 30,
        }]
        # 成功后清掉 fail: 负缓存，并写入最新登录态快照
        assert [r for r in plugin._store.cache_all() if r["key"].startswith("fail:")] == []
        stamp, cached = plugin._javdb_auth_cache
        assert stamp > 0 and cached["logged_in"] is True

    def test_failure_response_never_echoes_password(self, plugin):
        stub = _StubClient(result={"ok": False, "logged_in": False,
                                   "reason": "login_failed", "detail": "账号或密码错误"})
        plugin._client = stub
        payload = _call(plugin.api_javdb_login(_FakeRequest({
            "username": USERNAME, "password": PASSWORD,
        })))
        assert payload["success"] is False and payload["ok"] is False
        assert payload["logged_in"] is False
        assert "账号或密码错误" in payload["message"]
        assert PASSWORD not in str(payload)
        assert "password" not in payload

    def test_empty_credentials_rejected(self, plugin):
        stub = _StubClient()
        plugin._client = stub
        for body in ({"username": "", "password": PASSWORD},
                     {"username": USERNAME, "password": ""},
                     {}):
            payload = _call(plugin.api_javdb_login(_FakeRequest(body)))
            assert payload["success"] is False and payload["ok"] is False
            assert "请填写账号和密码" in payload["message"]
        # 空入参在客户端里就被拦下，不会有任何子进程
        assert stub.calls == []

    def test_missing_body_is_rejected_not_crashed(self, plugin):
        plugin._client = _StubClient()
        payload = _call(plugin.api_javdb_login(_FakeRequest(None)))
        assert payload["success"] is False
        assert "请填写账号和密码" in payload["message"]

    def test_proxy_draft_is_passed_to_client(self, plugin, api_mod, monkeypatch):
        """用户在设置台填了代理还没保存时，也能用这份草稿代理登录。"""
        built = {}

        class _Spy(_StubClient):
            def __init__(self, bin_path=None, proxy=""):
                super().__init__(bin_path=bin_path, proxy=proxy)
                built["proxy"] = proxy

        monkeypatch.setattr(api_mod, "JavdbClient", _Spy)
        plugin._client = _StubClient(bin_path="/opt/javdb", proxy="")

        payload = _call(plugin.api_javdb_login(_FakeRequest({
            "username": USERNAME, "password": PASSWORD, "proxy": "http://127.0.0.1:7890",
        })))
        assert payload["success"] is True
        assert built["proxy"] == "http://127.0.0.1:7890"

    def test_auto_relogin_accepts_string_truthy(self, plugin):
        stub = _StubClient()
        plugin._client = stub
        _call(plugin.api_javdb_login(_FakeRequest({
            "username": USERNAME, "password": PASSWORD, "autoRelogin": "false",
        })))
        assert stub.calls[0]["auto_relogin"] is False


class TestLoginRunsOffEventLoop:
    def test_login_uses_to_thread(self, api_mod):
        """子进程调用必须落在工作线程，不能阻塞宿主事件循环。"""
        import ast
        from pathlib import Path

        source = Path(api_mod.__file__).read_text(encoding="utf-8")
        tree = ast.parse(source)
        node = next(
            n for n in ast.walk(tree)
            if isinstance(n, ast.AsyncFunctionDef) and n.name == "api_javdb_login"
        )
        calls = [
            n for n in ast.walk(node)
            if isinstance(n, ast.Call)
            and isinstance(n.func, ast.Attribute)
            and n.func.attr == "to_thread"
        ]
        assert calls, "api_javdb_login 没有把同步登录挪进 asyncio.to_thread"
        # 同步入口自己不能是协程（否则 to_thread 包了个协程，等于没挪）
        login = next(
            n for n in ast.walk(tree)
            if isinstance(n, ast.FunctionDef) and n.name == "_login_javdb"
        )
        assert login is not None


def test_stub_client_contract():
    """替身与真实现保持同形（免得替身漏字段把断言变假绿）。"""
    from conftest import _load

    client_mod = _load("client")
    real = client_mod.JavdbClient(bin_path="/opt/javdb", proxy="")
    assert callable(real.auth_login)
    params = real.auth_login.__code__.co_varnames[:real.auth_login.__code__.co_argcount]
    assert params[:3] == ("self", "username", "password")
    # 关键字参数 `auto_relogin` / `timeout` 必须存在（端点靠它们透传勾选项）
    kwonly = real.auth_login.__code__.co_varnames[
        real.auth_login.__code__.co_argcount:
    ]
    assert "auto_relogin" in kwonly and "timeout" in kwonly


# --------------------------------------------------- 1.1.6：错误分档与登录态观测

class TestUpgradeRequired:
    """`UpgradeRequired` 不是账号密码错误：它是「登录没带图形验证码字段」的兜底文案。"""

    def test_nonzero_exit_is_upgrade_required(self, client_mod, logs, monkeypatch):
        monkeypatch.setattr(
            client_mod.subprocess, "run",
            lambda *a, **k: _Proc(
                1, stdout="",
                stderr=(
                    "Sign-in failed. Check your username and password, then try "
                    "'javdb auth login' again. error=\"UpgradeRequired: Please update the app "
                    "to the latest version and try again\""
                ),
            ),
        )
        result = client_mod.JavdbClient(bin_path="/opt/javdb", proxy="").auth_login(USERNAME, PASSWORD)

        assert result["ok"] is False and result["logged_in"] is False
        assert result["reason"] == "upgrade_required"
        # 原始原因仍是脱敏后的原文（分档之外不改 detail 语义）
        assert "UpgradeRequired" in result["detail"]
        assert PASSWORD not in str(result) and PASSWORD not in logs.text()

    def test_zero_exit_with_upgrade_marker_is_still_failure(self, client_mod, logs, monkeypatch):
        monkeypatch.setattr(
            client_mod.subprocess, "run",
            lambda *a, **k: _Proc(0, stdout="error=UpgradeRequired: Please update the app"),
        )
        result = client_mod.JavdbClient(bin_path="/opt/javdb", proxy="").auth_login(USERNAME, PASSWORD)
        assert result["ok"] is False
        assert result["reason"] == "upgrade_required"

    def test_is_upgrade_required_helper(self, client_mod):
        assert client_mod.is_upgrade_required("x UpgradeRequired y") is True
        assert client_mod.is_upgrade_required("Please update the app to the latest version") is True
        assert client_mod.is_upgrade_required("JWTVerificationError") is False
        assert client_mod.is_upgrade_required("") is False


class TestAuthCheckParsing:
    def test_ok_line_carries_user(self, client_mod, monkeypatch):
        """`javdb auth check` 成功时是 `ok\t<user_id>\t<username>`：解析出来给设置台显示。"""
        monkeypatch.setattr(
            client_mod.subprocess, "run",
            lambda *a, **k: _Proc(0, stdout="ok\t3491531\tssmengyan\n"),
        )
        result = client_mod.JavdbClient(bin_path="/opt/javdb", proxy="").auth_check()
        assert result["logged_in"] is True
        assert result["user_id"] == 3491531
        assert result["username"] == "ssmengyan"

    def test_unparsable_ok_line_still_logged_in(self, client_mod, monkeypatch):
        monkeypatch.setattr(
            client_mod.subprocess, "run",
            lambda *a, **k: _Proc(0, stdout="ok\n"),
        )
        result = client_mod.JavdbClient(bin_path="/opt/javdb", proxy="").auth_check()
        assert result["logged_in"] is True
        assert "user_id" not in result


class TestStateSnapshot:
    def test_state_forwards_module_state(self, client_mod):
        client = client_mod.JavdbClient(bin_path="/opt/javdb", proxy="")
        client._auth_fail("rank:week:censored", "JWTVerificationError")
        snapshot = client.state()
        assert snapshot["authExpired"] is True
        assert "rank:week:censored" in snapshot["lastError"]

    def test_set_auto_relogin_swallows_errors(self, client_mod, logs, monkeypatch):
        def boom(*args, **kwargs):
            raise RuntimeError("config 写不进去")

        monkeypatch.setattr(client_mod.subprocess, "run", boom)
        assert client_mod.JavdbClient(bin_path="/opt/javdb", proxy="").set_auto_relogin(False) is False
        assert "auto_relogin" in logs.text()
