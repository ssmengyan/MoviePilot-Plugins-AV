"""0.10.0 新增能力单测：有界投影缓存、Emby 重刷、JavDB 登录态检测与防冷却、/bootstrap 指纹。"""

import subprocess
import threading

import pytest
from test_api_scrape import FakeEmbyLib, FakeRequest, _load_entry, call, use_emby


@pytest.fixture(scope="module")
def _api_mod():
    return _load_entry()


@pytest.fixture
def _store(store_mod, tmp_path):
    instance = store_mod.Store(db_path=tmp_path / "avhelper_v010.db")
    instance.init()
    return instance


class FakeAuthEngine:
    """订阅检查用最小引擎替身。"""

    def site_options(self):
        return []

    def downloader_options(self):
        return []

    def task_list(self):
        return []

    def queue(self, fresh=False):
        return []


def test_bounded_ttl_cache_lru_and_ttl(monkeypatch):
    from conftest import _load

    proj = _load("projection")
    now = [1000.0]
    monkeypatch.setattr(proj.time, "time", lambda: now[0])

    cache = proj.BoundedTTLCache(maxsize=2, ttl=30)
    cache.set("a", {"v": 1})
    cache.set("b", {"v": 2})
    # 访问 a 使 b 成为最旧项
    assert cache.get("a") == {"v": 1}
    cache.set("c", {"v": 3})
    assert cache.get("b") is None
    assert cache.get("a") == {"v": 1}
    assert cache.get("c") == {"v": 3}

    # TTL 到期淘汰
    now[0] = 1030.0
    assert cache.get("a") is None
    assert cache.get("c") is None
    assert len(cache) == 0


def test_bounded_ttl_cache_thread_safety():
    from conftest import _load

    proj = _load("projection")
    cache = proj.BoundedTTLCache(maxsize=16, ttl=30)
    errors = []

    def worker(tid):
        try:
            for i in range(100):
                key = f"K-{(tid * 7 + i) % 30}"
                cache.set(key, {"tid": tid, "i": i})
                val = cache.get(key)
                if val is not None and "tid" not in val:
                    raise AssertionError(val)
        except Exception as exc:
            errors.append(exc)

    threads = [threading.Thread(target=worker, args=(n,)) for n in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(10)
    assert errors == []
    assert len(cache) <= 16


class TestZeroNPlusOneProjection:
    def test_project_films_zero_n_plus_one_and_cover_priority(self, _api_mod, _store, sandbox_paths):
        api_mod, store = _api_mod, _store
        plugin = api_mod.AVHelper()
        plugin._enabled = True
        plugin._store = store
        plugin._emby_host = ""
        plugin._emby_apikey = ""
        plugin._emby_sig = plugin._media_sig()
        plugin._emby_lib = FakeEmbyLib({
            "IPZZ101": {"id": "E101", "name": "IPZZ-101-UC", "path": "/media/IPZZ-101-UC.mp4"},
        })
        store.kv_set("num2thumb", {"IPZZ-101": "https://tp.spfcas.com/kv101.jpg",
                                   "IPZZ-102": "https://tp.spfcas.com/kv102.jpg",
                                   "IPZZ-103": "https://tp.spfcas.com/kv103.jpg"})
        store.download_upsert("IPZZ-102", state="downloaded", source="plugin")
        plugin._cache_write(
            "detail:IPZZ-101",
            {
                "number": "IPZZ-101",
                "title": "标题101",
                "cover_url": "https://tp.spfcas.com/det101.jpg",
                "actors": [{"name": "三上悠亜", "avatar_url": ""}],
            },
            api_mod.TTL_DETAIL,
        )
        plugin._cache_write(
            "detail:IPZZ-102",
            {
                "number": "IPZZ-102",
                "title": "标题102",
                "cover_url": "https://tp.spfcas.com/det102.jpg",
            },
            api_mod.TTL_DETAIL,
        )

        # 统计批量投影期间 SQL / 索引读取次数（20 个番号绝不放大成 20 次查询）
        kv_calls = []
        dl_calls = []
        orig_kv = store.kv_get
        orig_dl = store.download_map

        def spy_kv(k, default=None):
            kv_calls.append(k)
            return orig_kv(k, default)

        def spy_dl(*args, **kwargs):
            dl_calls.append(args)
            return orig_dl(*args, **kwargs)

        store.kv_get = spy_kv
        store.download_map = spy_dl

        numbers = ["IPZZ-101", "IPZZ-102", "IPZZ-103"] + [f"MISS-{i:03d}" for i in range(17)]
        views = plugin.film_views(numbers)
        assert len(dl_calls) == 1
        assert kv_calls.count("num2thumb") == 1
        assert kv_calls.count("num2actor") == 1
        assert kv_calls.count("queue") == 1

        # 封面优先级：Emby > detail cover > num2thumb
        assert views["IPZZ-101"]["cover"].startswith(
            "/api/v1/plugin/AVHelper/img?emby=E101&type=Primary")
        assert "det102.jpg" in views["IPZZ-102"]["cover"]
        assert "kv103.jpg" in views["IPZZ-103"]["cover"]
        # states 仅含 download + library
        assert views["IPZZ-101"]["states"] == {"download": "none", "library": "in_library"}
        assert views["IPZZ-102"]["states"] == {"download": "completed", "library": "not_in_library"}
        assert views["IPZZ-101"]["actors"][0]["name"] == "三上悠亚"

        # 二次调用走 30s 批量缓存，download_map 不再重查
        plugin.film_views(numbers)
        assert len(dl_calls) == 1


class TestLibraryRefreshApi:
    def test_library_refresh_calls_emby_and_invalidates_caches(self, _api_mod, _store, monkeypatch, sandbox_paths):
        api_mod, store = _api_mod, _store
        from conftest import _load

        emby_mod = _load("emby")
        imgproxy = _load("imgproxy")
        sent = []

        class FakeReply:
            status_code = 204
            text = ""

        class FakeReq:
            def __init__(self, *args, **kwargs):
                pass

            def post_res(self, url, params=None, headers=None, **kwargs):
                sent.append((url, dict(params or {}), dict(headers or {})))
                return FakeReply()

        monkeypatch.setattr(emby_mod, "RequestUtils", FakeReq)

        forgotten = []
        invalidated = []
        monkeypatch.setattr(imgproxy, "forget_emby", lambda eid: forgotten.append(eid))

        plugin = api_mod.AVHelper()
        plugin._enabled = True
        plugin._store = store
        use_emby(plugin)

        class SpyEmbyLib(FakeEmbyLib):
            def invalidate(self):
                invalidated.append(True)

        plugin._emby_sig = plugin._media_sig()
        plugin._emby_lib = SpyEmbyLib({"SNOS380": {"id": "12598", "name": "SNOS-380"}})

        res = call(plugin.api_library_refresh(FakeRequest({"id": "12598", "replace": True})))
        assert res == {"success": True, "id": "12598", "message": "已通知媒体服务器重刷元数据"}
        assert len(sent) == 1
        url, params, headers = sent[0]
        assert url == "http://emby.invalid:8096/emby/Items/12598/Refresh"
        assert headers["X-Emby-Token"] == "fake-apikey"
        assert params == {
            "Recursive": "true",
            "MetadataRefreshMode": "FullRefresh",
            "ImageRefreshMode": "FullRefresh",
            "ReplaceAllMetadata": "true",
            "ReplaceAllImages": "true",
        }
        assert forgotten == ["12598"]
        assert invalidated == [True]

    def test_library_refresh_validation_and_error_cases(self, _api_mod, _store, monkeypatch):
        api_mod, store = _api_mod, _store
        plugin = api_mod.AVHelper()
        plugin._enabled = True
        plugin._store = store

        bad = call(plugin.api_library_refresh(FakeRequest({"id": "../bad"})))
        assert bad["success"] is False and "无效" in bad["message"]

        monkeypatch.setattr(api_mod.emby, "mp_emby_conf", lambda: ("", ""))
        no_cfg = call(plugin.api_library_refresh(FakeRequest({"item_id": "12598"})))
        assert no_cfg == {"success": False, "id": "12598", "message": "媒体服务器未配置"}

        from conftest import _load

        emby_mod = _load("emby")

        class BadReply:
            status_code = 500
            text = "emby internal error"

        class FakeReq:
            def __init__(self, *args, **kwargs):
                pass

            def post_res(self, *args, **kwargs):
                return BadReply()

        monkeypatch.setattr(emby_mod, "RequestUtils", FakeReq)
        use_emby(plugin)
        fail = call(plugin.api_library_refresh(FakeRequest({"id": "12598"})))
        assert fail["success"] is False and "HTTP 500" in fail["message"]


class TestJavdbAuthDetection:
    def test_auth_error_never_enters_cooldown(self, client_mod, monkeypatch):
        client_mod.reset()
        cli = client_mod.JavdbClient(bin_path="javdb")

        def fake_run(cmd, **kwargs):
            return subprocess.CompletedProcess(
                cmd,
                returncode=1,
                stdout=b"",
                stderr="error: JWTVerificationError: Invalid Signature, 請登錄帳號".encode("utf-8"),
            )

        monkeypatch.setattr(client_mod.subprocess, "run", fake_run)
        for _ in range(5):
            assert cli.actor("三上悠亜") is None
            assert cli.cooldown_left("actor:三上悠亜:p1:l30") == 0
        assert cli.auth_expired() is True
        assert client_mod.state()["authExpired"] is True
        assert client_mod.state()["failCount"] == {}

        # 成功调用自动清除失效标记
        def ok_run(cmd, **kwargs):
            return subprocess.CompletedProcess(cmd, returncode=0, stdout=b'{"movies": []}', stderr=b"")

        monkeypatch.setattr(client_mod.subprocess, "run", ok_run)
        assert cli.actor("三上悠亜") == {"movies": []}
        assert cli.auth_expired() is False

    def test_normal_error_still_triggers_cooldown(self, client_mod, monkeypatch):
        client_mod.reset()
        cli = client_mod.JavdbClient(bin_path="javdb")

        def err_run(cmd, **kwargs):
            return subprocess.CompletedProcess(cmd, returncode=1, stdout=b"", stderr=b"network error")

        monkeypatch.setattr(client_mod.subprocess, "run", err_run)
        cli.rankings()
        assert cli.cooldown_left("rank:week:censored") == 0
        cli.rankings()
        assert cli.cooldown_left("rank:week:censored") > 0
        assert cli.auth_expired() is False

    def test_auth_check_outputs(self, client_mod, monkeypatch):
        client_mod.reset()
        cli = client_mod.JavdbClient(bin_path="javdb", proxy="http://proxy.test:7890")
        seen = []

        def ok_run(cmd, **kwargs):
            seen.append((cmd, kwargs.get("stdin")))
            return subprocess.CompletedProcess(
                cmd, returncode=0, stdout=b"Logged in as test-user\n", stderr=b""
            )

        monkeypatch.setattr(client_mod.subprocess, "run", ok_run)
        res = cli.auth_check()
        assert res["ok"] is True and res["logged_in"] is True
        assert seen[0][0] == ["javdb", "--proxy", "http://proxy.test:7890", "auth", "check"]
        assert "--json" not in seen[0][0]
        assert seen[0][1] is subprocess.DEVNULL

        def expired_run(cmd, **kwargs):
            return subprocess.CompletedProcess(
                cmd, returncode=1, stdout=b"", stderr=b"Invalid Signature: please run javdb auth login"
            )

        monkeypatch.setattr(client_mod.subprocess, "run", expired_run)
        res2 = cli.auth_check()
        assert res2["ok"] is True and res2["logged_in"] is False and res2["reason"] == "auth_expired"
        assert cli.auth_expired() is True

        def missing_run(cmd, **kwargs):
            raise FileNotFoundError("no bin")

        monkeypatch.setattr(client_mod.subprocess, "run", missing_run)
        res3 = cli.auth_check()
        assert res3["ok"] is False and res3["logged_in"] is False and res3["reason"] == "bin_missing"

    def test_api_javdb_auth_cache_fresh_and_drop_fail(self, _api_mod, _store, sandbox_paths, monkeypatch):
        api_mod, store = _api_mod, _store
        plugin = api_mod.AVHelper()
        plugin._enabled = True
        plugin._store = store
        plugin._javdb_auth_cache = (0.0, {})
        plugin._cache_write("fail:rank:week:censored", {"reason": "old"}, 120)
        assert [r for r in store.cache_all() if r["key"].startswith("fail:")] != []

        calls = []

        class SpyCli:
            def __init__(self):
                self.expired = False

            def auth_expired(self):
                return self.expired

            def last_error(self, key=""):
                return ""

            def cooldown_left(self, key=""):
                return 0

            def auth_check(self, timeout=20):
                calls.append(timeout)
                return {
                    "ok": True,
                    "logged_in": not self.expired,
                    "reason": "auth_expired" if self.expired else "",
                    "detail": "expired" if self.expired else "user@ok",
                }

        cli = SpyCli()
        plugin._client = cli

        # 第一次 GET 实测 + 清掉 fail: 负缓存
        first = call(plugin.api_javdb_auth(FakeRequest(method="GET")))
        assert first["success"] is True and first["logged_in"] is True
        assert first["javdb_ready"] is True and first["checked_at"] > 0
        assert len(calls) == 1
        assert [r for r in store.cache_all() if r["key"].startswith("fail:")] == []

        # 60 秒内普通 GET 命中缓存
        second = call(plugin.api_javdb_auth(FakeRequest(method="GET")))
        assert second["logged_in"] is True and len(calls) == 1

        # fresh=1 与 POST 强制实测
        call(plugin.api_javdb_auth(FakeRequest(method="GET", query={"fresh": "1"}), fresh=1))
        assert len(calls) == 2
        call(plugin.api_javdb_auth(FakeRequest(method="POST")))
        assert len(calls) == 3

        # 后台触发 auth_expired 时绕过“已登录”缓存
        cli.expired = True
        fourth = call(plugin.api_javdb_auth(FakeRequest(method="GET")))
        assert fourth["logged_in"] is False and len(calls) == 4


class TestSubcheckAuthAlertMaxOncePerDay:
    def test_auth_expired_aborts_actor_subs_and_notifies_once_per_day(
        self, tasks_mod, store_mod, client_mod, tmp_path, monkeypatch
    ):
        from conftest import _load

        notify_mod = _load("notify")
        store = store_mod.Store(db_path=tmp_path / "sub.db")
        store.init()
        store.kv_set("global_rule", {"notifyPush": True, "notifyKinds": [], "notifyChannels": ["Telegram"]})
        store.sub_add("actor", "三上悠亜", {})
        store.sub_add("actor", "桃乃木かな", {})
        store.sub_add("actor", "桥本有菜", {})

        pushed = []

        class FakePlugin:
            def __init__(self, cli):
                self._cli = cli
                self._emby = FakeEmbyLib()

            def cli(self):
                return self._cli

            def emby(self):
                return self._emby

            def image_url(self, u):
                return u or ""

            def post_message(self, **kwargs):
                pushed.append(kwargs)

        client_mod.reset()
        cli = client_mod.JavdbClient(bin_path="javdb")
        actor_calls = []

        def fail_first_actor(cmd, **kwargs):
            actor_calls.append(cmd)
            return subprocess.CompletedProcess(
                cmd, returncode=1, stdout=b"", stderr=b"JWTVerificationError: Invalid Signature"
            )

        monkeypatch.setattr(client_mod.subprocess, "run", fail_first_actor)

        plugin = FakePlugin(cli)
        notifier = notify_mod.Notifier(plugin, store)
        limiter = _load("ratelimit").RateLimiter(store, sleep=lambda _s: None)
        monkeypatch.setattr(limiter, "check_allowed", lambda *a, **k: (True, ""))
        engine = tasks_mod.TaskEngine(plugin, store, limiter, notifier)

        day = ["2026-11-29"]
        monkeypatch.setattr(tasks_mod.time, "strftime", lambda fmt, *a: day[0] if fmt == "%Y-%m-%d" else "12:00:00")

        res1 = engine.check()
        # 第一位演员触发登录失效后立即中止，第 2/3 位不再请求 javdb
        assert len(actor_calls) == 1
        assert len(pushed) == 1
        assert "登录已失效" in pushed[0]["title"]
        assert len(res1["notices"]) == 1
        assert res1["summary"] == {"total": 3, "failed": 1, "skipped": 2, "completed": 0, "hits": 0}
        # 当天第 2 次 check 仍中止剩余演员，但不再重复推送通知
        res2 = engine.check()
        assert len(actor_calls) == 2
        assert len(pushed) == 1
        assert res2["notices"] == []

        # 跨天后再触发一次通知
        day[0] = "2026-11-30"
        res3 = engine.check()
        assert len(actor_calls) == 3
        assert len(pushed) == 2
        assert len(res3["notices"]) == 1


class TestBootstrapRevFingerprint:
    def test_bootstrap_returns_rev_and_short_circuits_when_unchanged(self, _api_mod, _store, sandbox_paths):
        api_mod, store = _api_mod, _store
        plugin = api_mod.AVHelper()
        plugin._enabled = True
        plugin._store = store
        plugin._engine = FakeAuthEngine()

        full = plugin.api_bootstrap()
        rev = full["rev"]
        assert isinstance(rev, str) and len(rev) == 12
        assert "unchanged" not in full

        short = plugin.api_bootstrap(rev=rev)
        assert short == {"success": True, "unchanged": True, "rev": rev}

        forced = plugin.api_bootstrap(fresh=1, rev=rev)
        assert forced["rev"] == rev
        assert "tasks" in forced and "unchanged" not in forced

        # 数据变化后指纹变化，必须回到完整载荷
        store.fav_add("三上悠亜", "三上悠亚", "")
        changed = plugin.api_bootstrap(rev=rev)
        assert "unchanged" not in changed
        assert changed["rev"] != rev
        assert len(changed["favs"]) == 1
