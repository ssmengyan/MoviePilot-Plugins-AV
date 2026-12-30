"""`__init__.py` 的 REST 端点与读侧投影单测。

覆盖：
1. 路由表（含新增 `/library/refresh`、`/javdb/auth`，无已删 `/scrape/*`、`/actor/*`、`/namemap/*`，无重复，`/img` 匿名）；
2. `/img`：`?emby=` / `?emby_person=` 服务端回源、ETag + 304、`_enclosure` 剥离；
3. 缓存备份留存与去重体积统计；
4. 轻量读侧投影（`/library`、`/downloads`、`/tasks`、`/detail`、`/bootstrap` 不含 `downloader_offline`）；
5. 取消三出口联动（`/tasks/cancel` 与 `DELETE /downloads`）。
"""

import asyncio
import importlib.util
import inspect
import json
import sys
import types
from pathlib import Path
from urllib.parse import unquote

import pytest

PLUGIN_DIR = Path(__file__).resolve().parents[3] / "plugins.v3" / "avhelper"
PKG_NAME = "avhelper_under_test"


def _install_host_stubs() -> None:
    """补齐 `__init__.py` 需要的宿主符号。"""
    for name in ("app", "app.sdk", "app.schemas"):
        sys.modules.setdefault(name, types.ModuleType(name))
    if "app.sdk.logging" not in sys.modules:
        log = types.ModuleType("app.sdk.logging")

        class _Logger:
            def info(self, *args, **kwargs):
                pass

            error = warning = debug = info

        log.logger = _Logger()
        sys.modules["app.sdk.logging"] = log
    if "app.sdk.network" not in sys.modules:
        net = types.ModuleType("app.sdk.network")

        class _RequestUtils:
            def __init__(self, *args, **kwargs):
                pass

            @staticmethod
            def get(*args, **kwargs):
                return None

        net.RequestUtils = _RequestUtils
        net.SitesHelper = _RequestUtils
        sys.modules["app.sdk.network"] = net
    if "app.sdk.config" not in sys.modules:
        cfg = types.ModuleType("app.sdk.config")
        cfg.settings = types.SimpleNamespace(MP_DOMAIN=lambda url="": "")
        sys.modules["app.sdk.config"] = cfg
    plugin = types.ModuleType("app.sdk.plugin")

    class _PluginBase:
        @staticmethod
        def get_data_path():
            return Path(".")

    plugin._PluginBase = _PluginBase
    sys.modules["app.sdk.plugin"] = plugin
    sched = types.ModuleType("app.sdk.scheduler")
    sched.add_plugin_once_job = lambda *a, **k: None
    sched.remove_plugin_once_job = lambda *a, **k: None
    sys.modules["app.sdk.scheduler"] = sched
    types_mod = types.ModuleType("app.schemas.types")

    class _MessageType:
        pass

    types_mod.MessageType = _MessageType
    sys.modules["app.schemas.types"] = types_mod


def _load_entry():
    """按文件路径加载插件入口 `__init__.py`。"""
    _install_host_stubs()
    if PKG_NAME not in sys.modules:
        pkg = types.ModuleType(PKG_NAME)
        pkg.__path__ = [str(PLUGIN_DIR)]
        sys.modules[PKG_NAME] = pkg
    key = f"{PKG_NAME}.__init__"
    if key in sys.modules:
        return sys.modules[key]
    spec = importlib.util.spec_from_file_location(key, PLUGIN_DIR / "__init__.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[key] = module
    spec.loader.exec_module(module)
    return module


class FakeRequest:
    """FastAPI `Request` 的最小替身。"""

    def __init__(self, body=None, method="POST", query=None, headers=None,
                 base_url="http://127.0.0.1:3001/"):
        self.method = method
        self._body = body
        self.query_params = dict(query or {})
        self.base_url = base_url
        self.headers: dict = dict(headers or {})

    async def json(self):
        if self._body is None:
            raise ValueError("没有请求体")
        return self._body


class FakeEngine:
    """`TaskEngine` 替身。"""

    def __init__(self, online=True, error="", boom=False, tasks=None, queue=None,
                 cancel_ok=True, cancel_boom=False):
        self.online = online
        self.error = error
        self.boom = boom
        self.tasks = list(tasks or [])
        self.queue_rows = list(queue or [])
        self.probed = 0
        self.cancel_ok = cancel_ok
        self.cancel_boom = cancel_boom
        self.cancel_calls = []
        self.task_cancel_calls = []

    def downloader_state(self):
        self.probed += 1
        if self.boom:
            raise RuntimeError("下载器探测炸了")
        return {
            "online": self.online,
            "error": "" if self.online else self.error,
            "checked_at": "2026-10-14 06:00:00",
        }

    def migrate_queue_to_ledger(self):
        return 0

    def site_options(self):
        return []

    def downloader_options(self):
        # `/bootstrap.downloaders`：宿主已启用的下载器清单（替身里给两条，够测键名与指纹）
        return [
            {"name": "qb-main", "type": "qbittorrent", "default": True},
            {"name": "tr-backup", "type": "transmission", "default": False},
        ]

    def task_list(self, limit=50):
        return list(self.tasks)

    def queue(self, fresh=False):
        return list(self.queue_rows)

    def cancel_all(self, number_or_key, cancel_sub=True):
        if self.cancel_boom:
            raise RuntimeError("取消炸了")
        self.cancel_calls.append((number_or_key, cancel_sub))
        return {
            "ok": self.cancel_ok,
            "steps": {
                "torrent": {"ok": True, "detail": "已删种子"},
                "ledger": {"ok": self.cancel_ok, "detail": "已从下载历史移除（hidden=1）"},
                "sub": {"ok": True, "detail": "已删订阅" if cancel_sub else "按参数跳过"},
                "known": {"ok": True, "detail": "已写入忽略表"},
            },
            "error": "" if self.cancel_ok else "ledger：没找到记录",
        }

    def cancel_task(self, tid):
        self.task_cancel_calls.append(tid)
        return {"ok": True, "message": f"已取消待确认任务 {tid}"}


class FakeEmbyLib:
    """`EmbyLibrary` 替身。"""

    def __init__(self, index=None):
        self._index = dict(index or {})

    def ready(self):
        return bool(self._index)

    def index(self):
        return dict(self._index)

    def lookup(self, number):
        for key in (number, str(number or "").upper()):
            if key in self._index:
                return self._index[key]
        return None

    def invalidate(self):
        return None


class FakeClient:
    """javdb 客户端替身。"""

    def __init__(self):
        self._auth_expired = False

    def last_error(self, key=""):
        return ""

    def cooldown_left(self, key=""):
        return 0

    def auth_expired(self):
        return self._auth_expired

    def clear_auth_expired(self):
        self._auth_expired = False

    def auth_check(self, timeout=20):
        return {"ok": True, "logged_in": True, "reason": "", "detail": "logged in"}


@pytest.fixture(scope="session")
def api_mod():
    """插件入口模块（`__init__.py`）。"""
    return _load_entry()


@pytest.fixture
def store(store_mod, tmp_path):
    """真 Store（临时库）。"""
    instance = store_mod.Store(db_path=tmp_path / "avhelper.db")
    instance.init()
    return instance


@pytest.fixture
def plugin(api_mod, store):
    """不跑 `init_plugin()` 的插件实例。"""
    instance = api_mod.AVHelper()
    instance._enabled = True
    instance._proxy = ""
    instance._store = store
    instance._engine = FakeEngine()
    instance._emby_host = ""
    instance._emby_apikey = ""
    instance._emby_lib = FakeEmbyLib()
    # 未配置状态下的缓存签名（与 `_media_sig()` 同形，避免每次重建只读实例）
    instance._emby_sig = ("emby", "", "", "")
    instance._client = FakeClient()
    instance._batch_index_cache = (0.0, {})
    instance._detail_summary_cache = None
    instance._javdb_auth_cache = (0.0, {})
    return instance


def call(coro):
    """跑一个 async 处理器。"""
    return asyncio.run(coro)


def no_emby(api_mod, monkeypatch, plugin):
    plugin._emby_host = ""
    plugin._emby_apikey = ""
    monkeypatch.setattr(api_mod.emby, "mp_emby_conf", lambda: ("", ""))
    return plugin


def use_emby(plugin, host="http://emby.invalid:8096", apikey="fake-apikey"):
    plugin._emby_host = host
    plugin._emby_apikey = apikey
    plugin._emby_client = None
    plugin._emby_client_sig = None
    return plugin


# ---------------------------------------------------------------------------
# A. 路由表
# ---------------------------------------------------------------------------


class TestRouteTable:
    def test_new_routes_registered_and_authed(self, plugin):
        routes = {route["path"]: route for route in plugin.get_api()}
        for path in ("/library/refresh", "/javdb/auth"):
            assert path in routes, path
            assert routes[path].get("auth") == "bear", path
            assert str(routes[path].get("summary") or "").strip(), path
        assert routes["/library/refresh"]["methods"] == ["POST"]
        assert routes["/javdb/auth"]["methods"] == ["GET", "POST"]

    def test_obsolete_scrape_actor_namemap_routes_removed(self, plugin):
        paths = {route["path"] for route in plugin.get_api()}
        for prefix in ("/scrape/", "/namemap/"):
            assert [p for p in paths if p.startswith(prefix)] == []
        for removed in ("/actor/list", "/actor/detail", "/actor/sources", "/actor/scrape",
                        "/actor/crop-avatar", "/actor/lock", "/actor/gfriends/refresh"):
            assert removed not in paths
        assert "/actor" in paths and "/actors" in paths

    def test_no_duplicate_path_and_method(self, plugin):
        seen = set()
        for route in plugin.get_api():
            for method in route.get("methods") or []:
                pair = (str(route.get("path")), str(method).upper())
                assert pair not in seen, pair
                seen.add(pair)

    def test_pt_square_routes_registered_and_authed(self, plugin):
        """PT 广场两条端点都必须是 bear：票据能直接下单，绝不能匿名。"""
        routes = {route["path"]: route for route in plugin.get_api()}
        for path in ("/pt-square", "/pt-square/download"):
            assert path in routes, path
            assert routes[path].get("auth") == "bear", path
            assert str(routes[path].get("summary") or "").strip(), path
        assert routes["/pt-square"]["methods"] == ["GET"]
        assert routes["/pt-square/download"]["methods"] == ["POST"]

    def test_endpoints_are_callable(self, plugin):
        for route in plugin.get_api():
            assert callable(route.get("endpoint")), route.get("path")

    def test_media_libraries_route_is_bear(self, plugin):
        """媒体库探测要拿密钥去连服务器：一律 bear，不许匿名。

        安全批次一 M-2：只注册 POST —— 旧前端用 `GET ?apikey=…` 会被宿主回 405，
        那条把密钥写进访问日志的链路就此断掉（不再是「静默兼容」）。
        """
        routes = {route["path"]: route for route in plugin.get_api()}
        route = routes.get("/media-libraries")
        assert route is not None
        assert route.get("auth") == "bear"
        assert route.get("methods") == ["POST"]
        assert str(route.get("summary") or "").strip()
        assert callable(route.get("endpoint"))

    def test_img_stays_anonymous(self, plugin):
        routes = {route["path"]: route for route in plugin.get_api()}
        assert routes["/img"].get("allow_anonymous") is True
        assert routes["/img"].get("auth") in (None, "")

    def test_legacy_ui_routes_are_gone(self, plugin):
        routes = {route["path"]: route for route in plugin.get_api()}
        assert [p for p in routes if p.startswith("/ui")] == []
        assert sorted(p for p, r in routes.items() if r.get("allow_anonymous")) == ["/img"]

    def test_existing_read_paths_still_registered(self, plugin):
        routes = {route["path"] for route in plugin.get_api()}
        for path in ("/bootstrap", "/library", "/downloads", "/tasks", "/detail", "/img"):
            assert path in routes, path


class TestPtSquareApi:
    """PT 广场两条端点的回执形状与票据过期口径。"""

    def test_square_without_adult_site(self, plugin, api_mod):
        api_mod.ptsquare.forget()
        payload = plugin.api_pt_square()
        assert payload["success"] is False
        assert payload["items"] == []
        for key in ("sites", "site", "page", "hasMore", "cachedAt", "message"):
            assert key in payload, key
        assert "成人区站点" in payload["message"]

    def test_download_requires_token(self, plugin, api_mod):
        api_mod.ptsquare.forget()
        request = FakeRequest(method="POST", body={"washMode": "merge"})
        payload = call(plugin.api_pt_square_download(request))
        assert payload["success"] is False and payload["ok"] is False
        assert "缺少下载票据" in payload["message"]

    def test_download_rejects_expired_ticket(self, plugin, api_mod):
        api_mod.ptsquare.forget()
        request = FakeRequest(method="POST", body={"token": "pt_deadbeef00000000"})
        payload = call(plugin.api_pt_square_download(request))
        assert payload["success"] is False and payload["ok"] is False
        assert "过期" in payload["message"]


# ---------------------------------------------------------------------------
# B. `/img` 与 `/tasks` 安全边界
# ---------------------------------------------------------------------------


def img_req(if_none_match: str = "") -> FakeRequest:
    request = FakeRequest(method="GET")
    request.headers = {"if-none-match": if_none_match} if if_none_match else {}
    return request


def signed(api_mod, item_id, img_type: str = "Primary") -> dict:
    """`?emby=` 端点的短期签名参数（M-4 方案 c）。

    走生产代码的 `imgsign.params()`，测试不自己算 HMAC —— 这样“签名算法改了吗”和
    “端点校验了吗”才是两件事，而不是同一条公式抄两遍的同义反复。
    """
    exp, sig = api_mod.imgsign.params(str(item_id), img_type)
    return {"e": exp, "s": sig}


class TestRankSnapshots:
    def test_refill_rotation_and_shared_files(self, plugin, api_mod, monkeypatch, sandbox_paths):
        rank = api_mod.ranking
        proxy = api_mod.imgproxy
        worker = plugin._ranks = rank.RankWarmer(plugin)
        monkeypatch.setattr(worker.stop, "wait", lambda *args: False)
        a, b = {"number": "X-001", "id": "AA"}, {"number": "X-002", "id": "BB"}
        shot = "https://tp.mllsh.com/rhe951l4q/samples/aa/aa.jpg"
        calls = []
        results = iter([[a], [a], [], [b], [b]])
        plugin._client.rankings = lambda **kw: {"movies": next(results)}

        def detail(number, mid, with_magnets):
            calls.append((number, mid, with_magnets))
            return {"number": number, "actors": [{"name": "演员甲"}], "duration": 99,
                    "magnets": [], "preview_images": [{"large_url": shot}] if number == "X-001" else []}

        plugin._client.detail = detail
        monkeypatch.setattr(proxy, "_download", lambda *a, **kw: b"demo")
        assert not plugin.api_rankings()["movies"][0]["actor"]
        plugin.api_rankings("day")
        worker.wake.clear()
        worker.fill()
        movie = plugin.api_rankings()["movies"][0]
        assert movie["actor"] == "演员甲" and movie["duration"] == 99
        assert calls == [("X-001", "AA", True)]
        assert proxy.cached_etag(shot)
        assert Path(proxy.rank_path(shot)).exists()
        assert not Path(proxy._cache_path(shot)).exists()
        assert not plugin.api_rankings(fresh=1)["success"]
        assert plugin.api_rankings()["movies"][0]["number"] == "X-001"
        assert rank.RankWarmer(plugin).get(("week", "censored"))["movies"] == [a]
        plugin.api_rankings(fresh=1)
        worker.wake.clear()
        worker.fill()
        assert rank._detail_path("X-001").exists()  # 日榜仍在引用
        assert plugin._detail_pair("X-001", "AA")[1]["magnets"] == []
        assert proxy.fetch(shot) == b"demo"
        plugin.api_rankings("day", fresh=1)
        worker.wake.clear()
        worker.fill()
        assert not rank._detail_path("X-001").exists()
        assert not Path(proxy.rank_path(shot)).exists()
        assert Path(proxy._cache_path(shot)).read_bytes() == b"demo"
        assert plugin._cache_read("detail:X-001", 3600)["duration"] == 99
        assert calls == [("X-001", "AA", True), ("X-002", "BB", True)]

    def test_cached_cast_and_bad_detail(self, plugin, api_mod, monkeypatch, sandbox_paths):
        rank = api_mod.ranking
        worker = plugin._ranks = rank.RankWarmer(plugin)
        monkeypatch.setattr(worker.stop, "wait", lambda *args: False)
        plugin._client.rankings = lambda **kw: {"movies": [{"number": "A"}, {"number": "B"}]}
        plugin._client.detail = lambda *a, **kw: {"number": "C", "actors": [{"name": "错误"}]}
        plugin._cache_write("detail:A", {"number": "A", "actors": [{"name": "甲"}],
                                         "magnets": [{"hash": "one"}]}, 60)
        plugin.api_rankings()
        worker.wake.clear()
        worker.fill()
        a, b = plugin.api_rankings()["movies"]
        assert a["actor"] == "甲" and a["magnets"] == 1
        assert not b["actor"] and not rank._detail_path("B").exists()


class TestImageProxy:
    def test_web_cover_uses_app_image_even_for_cached_rank(self, plugin, api_mod, monkeypatch):
        url = "https://c0.jdbstatic.com/covers/eb/EbQm8A.jpg"
        raw = {"number": "SNOS-535", "cover_url": url}
        monkeypatch.setattr(api_mod.cache, "cached", lambda *a, **kw: {"movies": [raw]})
        movie = plugin.api_rankings()["movies"][0]
        expected = "/api/v1/plugin/AVHelper/img?url=https://tp.mllsh.com/rhe951l4q/covers/eb/EbQm8A.jpg"
        assert unquote(movie["cover"]) == unquote(movie["thumb"]) == expected
        assert raw["cover_url"] == url

    def test_missing_cover_falls_back_without_pinning_thumbnail(
        self, plugin, api_mod, monkeypatch, sandbox_paths,
    ):
        proxy = api_mod.imgproxy
        url = "https://tp.mllsh.com/rhe951l4q/covers/eb/EbQm8A.jpg"
        urls = []
        thumb, full = b"\xff\xd8\xffthumb", b"\xff\xd8\xfffull"
        replies = iter([None, thumb, full])

        def download(url, **kwargs):
            urls.append(url)
            return next(replies)

        monkeypatch.setattr(proxy, "_download", download)
        first = plugin.api_img(img_req(), url=url)
        assert first.status_code == 200 and first.body == thumb
        assert first.headers["Cache-Control"] == "no-store"
        assert not proxy.cached(url)
        second = plugin.api_img(img_req(), url=url)
        assert second.body == full
        assert plugin.api_img(img_req(second.headers["ETag"]), url=url).status_code == 304
        assert urls == [url, "https://c0.jdbstatic.com/thumbs/eb/EbQm8A.jpg", url]

    @pytest.mark.parametrize("primary, fallback, status", [
        ("upstream_error", "not_found", 502),
        ("not_found", "upstream_error", 502),
        ("not_found", "not_found", 404),
    ])
    def test_both_cover_sources_fail(self, plugin, api_mod, monkeypatch, sandbox_paths,
                                     primary, fallback, status):
        proxy = api_mod.imgproxy
        errors = iter([primary, fallback])

        def fail(url, **kwargs):
            proxy._set_fetch_error(next(errors))

        monkeypatch.setattr(proxy, "_download", fail)
        response = plugin.api_img(img_req(), url="https://c0.jdbstatic.com/covers/eb/EbQm8A.jpg")
        assert response.status_code == status
        assert response.headers["Cache-Control"] == "no-store"

    def test_url_branch_unchanged(self, plugin, api_mod, monkeypatch):
        seen = {}

        def fake_fetch(url, proxy=""):
            seen["url"] = url
            seen["proxy"] = proxy
            return b"\xff\xd8\xff\xe0jpeg"

        monkeypatch.setattr(api_mod.imgproxy, "fetch", fake_fetch)
        response = plugin.api_img(img_req(), url="https://tp.spfcas.com/x.jpg")
        assert response.status_code == 200
        assert response.body == b"\xff\xd8\xff\xe0jpeg"
        assert seen["url"] == "https://tp.spfcas.com/x.jpg"

    def test_emby_branch_uses_server_side_image(self, plugin, api_mod, monkeypatch):
        use_emby(plugin)
        seen = {}

        def fake_emby_image(host, apikey, item_id, img_type="Primary", server_type="emby"):
            seen.update(host=host, apikey=apikey, item_id=item_id, img_type=img_type,
                        server_type=server_type)
            return b"\xff\xd8\xff\xe0emby"

        monkeypatch.setattr(api_mod.imgproxy, "emby_image", fake_emby_image)
        response = plugin.api_img(img_req(), emby="12598", type="Primary",
                                  **signed(api_mod, "12598"))
        assert response.status_code == 200
        assert response.body == b"\xff\xd8\xff\xe0emby"
        assert seen["item_id"] == "12598" and seen["img_type"] == "Primary"
        assert seen["host"] == "http://emby.invalid:8096" and seen["apikey"] == "fake-apikey"
        # 默认（auto / emby）按 Emby 协议取图
        assert seen["server_type"] == "emby"

    def test_emby_person_branch(self, plugin, api_mod, monkeypatch):
        use_emby(plugin)
        seen = {}
        monkeypatch.setattr(
            api_mod.imgproxy,
            "emby_image",
            lambda host, apikey, item_id, img_type="Primary", server_type="emby":
            seen.update(item_id=item_id, img_type=img_type, server_type=server_type)
            or b"\xff\xd8\xff\xe0p",
        )
        response = plugin.api_img(img_req(), emby_person="10775", **signed(api_mod, "10775"))
        assert response.status_code == 200
        assert seen == {"item_id": "10775", "img_type": "Primary", "server_type": "emby"}

    def test_emby_key_never_leaks_into_response(self, plugin, api_mod, monkeypatch):
        secret = "super-secret-apikey"
        use_emby(plugin, apikey=secret)
        monkeypatch.setattr(
            api_mod.imgproxy,
            "emby_image",
            lambda host, apikey, item_id, img_type="Primary", server_type="emby":
            b"\xff\xd8\xff\xe0x",
        )
        response = plugin.api_img(img_req(), emby="12598", **signed(api_mod, "12598"))
        assert secret not in str(dict(response.headers))
        assert secret.encode() not in response.body

    def test_emby_branch_without_config_is_404(self, plugin, api_mod, monkeypatch):
        no_emby(api_mod, monkeypatch, plugin)
        called = []
        monkeypatch.setattr(
            api_mod.imgproxy,
            "emby_image",
            lambda *a, **k: called.append(a) or b"\xff\xd8\xff\xe0x",
        )
        response = plugin.api_img(img_req(), emby="12598", **signed(api_mod, "12598"))
        assert response.status_code == 404
        assert called == []

    def test_bad_emby_id_is_404_without_network(self, plugin, api_mod, monkeypatch):
        use_emby(plugin)
        called = []
        monkeypatch.setattr(
            api_mod.imgproxy,
            "emby_image",
            lambda *a, **k: called.append(a) or b"\xff\xd8\xff\xe0x",
        )
        for bad in ("../../etc/passwd", "12/34", "1 2", "x" * 65, "id;drop"):
            response = plugin.api_img(img_req(), emby=bad)
            assert response.status_code == 404, bad
            assert plugin.api_img(img_req(), emby_person=bad).status_code == 404, bad
        assert called == []

    def test_bad_image_type_is_404_without_network(self, plugin, api_mod, monkeypatch):
        use_emby(plugin)
        called = []
        monkeypatch.setattr(
            api_mod.imgproxy,
            "emby_image",
            lambda *a, **k: called.append(a) or b"\xff\xd8\xff\xe0x",
        )
        for bad in ("../../x", "Primary/../../x", "Whatever", "Backdrop/x"):
            response = plugin.api_img(img_req(), emby="12598", type=bad)
            assert response.status_code == 404, bad
        assert called == []
        assert plugin.api_img(img_req(), emby="12598", type="Backdrop/0",
                              **signed(api_mod, "12598", "Backdrop/0")).status_code == 200

    def test_tasks_response_has_no_enclosure(self, plugin):
        task = {
            "id": "t1",
            "number": "IPZZ-961",
            "cands": [
                {
                    "site": "馒头",
                    "spec": "1080p",
                    "pass": True,
                    "picked": True,
                    "_enclosure": "https://tracker.example/download?passkey=SECRET",
                    "_page_url": "https://x/1",
                }
            ],
        }
        plugin._engine.tasks = [task]
        for payload in (plugin.api_tasks(), plugin.api_bootstrap()):
            rows = payload.get("tasks") or []
            assert rows and "_enclosure" not in rows[0]["cands"][0]
            assert "SECRET" not in str(payload)
            assert rows[0]["cands"][0]["_page_url"] == "https://x/1"
            assert rows[0]["cands"][0]["picked"] is True

    def test_acquire_response_has_no_enclosure(self, plugin):
        task = {
            "id": "t2",
            "number": "CAWB-040",
            "cands": [{"site": "肉丝", "_enclosure": "magnet:?xt=urn:btih:abc&passkey=SECRET"}],
        }

        def fake_acquire(*args, **kwargs):
            return {"task": task, "outcome": "pending", "message": "待确认"}

        plugin._engine.acquire = fake_acquire
        result = call(plugin.api_task_acquire(FakeRequest({"number": "CAWB-040"})))
        assert "_enclosure" in task["cands"][0]
        assert "_enclosure" not in result["task"]["cands"][0]
        assert "SECRET" not in str(result)

    def test_task_search_response_has_no_enclosure(self, plugin):
        """H-1：`/tasks/search` 曾直接 `return {"task": task}`，把换票配方发给浏览器。

        用真形状的 M-Team 配方（base64 里的 `x-api-key`）做回归：响应的**任何位置**
        都不许出现配方原文、密钥原文或 `_enclosure` 这个键。
        """
        recipe = (
            "[eyJtZXRob2QiOiJwb3N0IiwiaGVhZGVyIjp7IngtYXBpLWtleSI6XCJNRVRFQU1fU0VDUkVUX0tFWVwifX1d"
            "https://api.m-team.cc/api/torrent/genDlToken"
        )
        task = {
            "id": "t3",
            "number": "SONE-565",
            "cands": [
                {"site": "馒头", "spec": "1080p", "pass": True, "picked": True,
                 "_enclosure": recipe, "_page_url": "https://kp.m-team.cc/detail/1"},
                {"site": "BT 公网", "spec": "1080p", "pass": False,
                 "_enclosure": "magnet:?xt=urn:btih:abc&passkey=MAGNET_SECRET", "hash": "abc"},
            ],
        }
        calls = []

        def fake_build_task(*args, **kwargs):
            calls.append((args, kwargs))
            return task

        plugin._engine.build_task = fake_build_task
        result = call(plugin.api_task_search(FakeRequest({"keyword": "SONE-565"})))
        text = json.dumps(result, ensure_ascii=False)
        assert calls, "没有真的走到 engine.build_task，用例本身失效"
        assert result["success"] is True and result["task"]["id"] == "t3"
        assert "_enclosure" not in text
        assert "METEAM_SECRET_KEY" not in text and recipe not in text
        assert "MAGNET_SECRET" not in text
        # 展示字段仍要给：发布页链接要能画在候选行上（只该剥密钥那一个键）
        assert result["task"]["cands"][0]["_page_url"] == "https://kp.m-team.cc/detail/1"
        # 服务端自己留着配方（下载还要用），剥的是返回体那一份
        assert task["cands"][0]["_enclosure"] == recipe

    def test_every_endpoint_goes_through_public_response(self, plugin):
        """H-1 的统一出口：所有端点都在 `get_api()` 里被包了一层剥离，新增端点自动覆盖。"""
        routes = plugin.get_api()
        assert routes
        for route in routes:
            endpoint = route["endpoint"]
            assert getattr(endpoint, "__avh_public__", False) is True, route["path"]
            # 包一层不能改签名：FastAPI 靠 `inspect.signature()` 决定要不要注 `Request`
            original = getattr(endpoint, "__wrapped__", None)
            assert callable(original), route["path"]
            assert inspect.signature(endpoint) == inspect.signature(original), route["path"]

    def test_public_response_wrapper_strips_nested_tasks(self, plugin):
        secret = "[c2VjcmV0]https://api.example/genDlToken"

        def handler(_request=None):
            nested = {"task": {"id": "t1", "cands": [{"_enclosure": secret}]},
                      "tasks": [{"id": "t2", "cands": [{"_enclosure": secret}]}],
                      "queue": [{"id": "q1"}]}
            return {"success": True, "result": nested}

        wrapped = plugin._public_response(handler)
        payload = wrapped(FakeRequest())
        assert secret not in json.dumps(payload)
        assert payload["result"]["task"]["cands"] == [{}]
        assert payload["result"]["tasks"][0]["cands"] == [{}]
        assert payload["result"]["queue"] == [{"id": "q1"}]
        # 幂等：重复装饰不会多包一层（否则每重载一次就多剥一遍、还多一层调用开销）
        assert plugin._public_response(wrapped) is wrapped

    def test_img_sets_etag_and_revalidates(self, plugin, api_mod, monkeypatch):
        monkeypatch.setattr(api_mod.imgproxy, "fetch", lambda url, proxy="": b"\xff\xd8\xff\xe0jpeg")
        first = plugin.api_img(img_req(), url="https://tp.spfcas.com/x.jpg")
        assert first.status_code == 200
        etag = str(first.headers.get("etag") or "")
        # 图床 URL 图内容不可变 → 24 小时浏览器本地直取（切栏 0 请求）；媒体库原图仍走 no-cache
        assert etag and first.headers.get("cache-control") == "public, max-age=86400"
        again = plugin.api_img(img_req(if_none_match=etag), url="https://tp.spfcas.com/x.jpg")
        assert again.status_code == 304 and again.body in (b"", None)
        monkeypatch.setattr(api_mod.imgproxy, "fetch", lambda url, proxy="": b"\xff\xd8\xff\xe0other")
        other = plugin.api_img(img_req(), url="https://tp.spfcas.com/x.jpg")
        assert other.headers.get("etag") != etag

    def test_emby_image_url_helper_shape(self, plugin):
        # M-4 方案 c：地址尾上带短期签名（`e`=过期秒、`s`=签名），其余形状不变
        assert plugin.emby_image_url("12598").startswith(
            "/api/v1/plugin/AVHelper/img?emby=12598&type=Primary&e=")
        assert "&s=" in plugin.emby_image_url("12598")
        assert plugin.emby_image_url("") == ""


# ---------------------------------------------------------------------------
# C. 缓存备份留存与体积统计
# ---------------------------------------------------------------------------


class TestCacheCleanSurvivesBackup:
    def test_migration_backup_survives_the_orphan_sweep(self, plugin, sandbox_paths):
        backup = sandbox_paths / "meta" / "avhelper.db.pre-migrate-v0-20261015-0400.bak"
        backup.write_bytes(b"SQLite format 3\x00 fake backup")
        junk = sandbox_paths / "meta" / "old-cache.json"
        junk.write_text("{}", encoding="utf-8")
        plugin.job_cacheclean()
        assert backup.exists()
        assert not junk.exists()

    def test_capacity_sweep_only_touches_whitelisted_subdirs(self, plugin, sandbox_paths):
        """M-7：容量淘汰只在 `images/` / `meta/` / `cache/` 里删，`bin/javdb` 一律不碰。

        旧实现是 `paths.data_root().rglob("*")`（除 `avhelper.db*` 全删）：`data_root` 一旦
        配成 `/config` 或媒体库父目录，宿主库与媒体文件就会当成缓存被淘汰，连自动下载的
        `bin/javdb` 也不例外。
        """
        for name in ("images", "meta", "bin", "cache"):
            (sandbox_paths / name).mkdir(parents=True, exist_ok=True)
        image = sandbox_paths / "images" / "cover.jpg"
        image.write_bytes(b"i" * 4096)
        meta_json = sandbox_paths / "meta" / "rank-week.json"
        meta_json.write_bytes(b"m" * 4096)
        binary = sandbox_paths / "bin" / "javdb"
        binary.write_bytes(b"b" * 4096)
        loose = sandbox_paths / "notes.txt"
        loose.write_bytes(b"n" * 4096)
        plugin._cache_max_gb = 0.000001          # 上限极小：任何文件都超配额
        plugin.job_cacheclean()
        assert not image.exists() and not meta_json.exists()
        assert binary.exists() and loose.exists()
        assert (sandbox_paths / "bin").is_dir()


class TestCacheSizeAccounting:
    def test_hardlinks_counted_once(self, api_mod, tmp_path):
        import os

        payload = tmp_path / "cover.jpg"
        payload.write_bytes(b"x" * 1000)
        link = tmp_path / "cover-link.jpg"
        try:
            os.link(payload, link)
        except (OSError, NotImplementedError, AttributeError):
            pytest.skip("这个文件系统不支持硬链接")
        files = [payload, link]
        assert sum(p.stat().st_size for p in files) == 2000
        assert api_mod._unique_size(files) == 1000

    def test_distinct_files_still_add_up(self, api_mod, tmp_path):
        first = tmp_path / "a.bin"
        second = tmp_path / "b.bin"
        first.write_bytes(b"a" * 300)
        second.write_bytes(b"b" * 700)
        assert api_mod._unique_size([first, second]) == 1000

    def test_missing_file_is_skipped(self, api_mod, tmp_path):
        ghost = tmp_path / "gone.bin"
        assert api_mod._unique_size([ghost]) == 0

    def test_migration_backup_is_kept(self, api_mod, tmp_path):
        assert api_mod.is_keep_file(tmp_path / "avhelper.db") is True
        assert api_mod.is_keep_file(tmp_path / "avhelper.db.pre-migrate-v0-20261015-0400.bak") is True
        assert api_mod.is_keep_file(tmp_path / "old-cache.json") is False


# ---------------------------------------------------------------------------
# D. 读侧轻量投影
# ---------------------------------------------------------------------------


def _lib_index():
    entry = {
        "id": "12598",
        "name": "SNOS-380 タイトル",
        "path": "/media/9kg/avi/SNOS-380.mp4",
        "url": "",
        "created": "2026-10-05T04:34:56.0000000Z",
    }
    return {"SNOS380": entry, "SNOS-380": entry}


class TestLibraryReadSide:
    def test_rows_gain_film_fields_and_keep_old_ones(self, plugin, sandbox_paths):
        plugin._emby_lib = FakeEmbyLib(_lib_index())
        result = plugin.api_library()
        row = result["items"][0]
        for key in ("number", "title", "thumb", "lib", "actor", "addedAt"):
            assert key in row, key
        for key in ("key", "original_title", "actors", "cover", "version_tags", "states"):
            assert key in row, key
        assert row["cover"].startswith("/api/v1/plugin/AVHelper/img?emby=12598&type=Primary")
        assert row["states"]["library"] == "in_library"
        assert "scrape" not in row["states"]
        assert row["lib"]["id"] == "12598"

    def test_projection_uses_detail_cache_and_namemap(self, plugin, api_mod, sandbox_paths):
        plugin._emby_lib = FakeEmbyLib(_lib_index())
        plugin._cache_write(
            "detail:SNOS-380",
            {
                "number": "SNOS-380",
                "title": "中文标题",
                "origin_title": "日本語タイトル",
                "cover_url": "https://tp.spfcas.com/c.jpg",
                "actors": [{"name": "三上悠亜", "avatar_url": "https://a/x.jpg"}],
            },
            api_mod.TTL_DETAIL,
        )
        row = plugin.api_library()["items"][0]
        assert row["key"] == "SNOS380"
        assert row["title"] == "中文标题"
        assert row["original_title"] == "日本語タイトル"
        assert row["actors"][0]["name"] == "三上悠亚"
        assert row["actors"][0]["jp"] == "三上悠亜"
        assert row["states"] == {"download": "none", "library": "in_library"}

    def test_film_views_uses_bounded_ttl_cache(self, plugin, api_mod, sandbox_paths):
        plugin._cache_write(
            "detail:SNOS-380",
            {"number": "SNOS-380", "title": "旧标题", "origin_title": "JP"},
            api_mod.TTL_DETAIL,
        )
        first = plugin.film_views(["SNOS-380", "SNOS-380"])
        assert first["SNOS-380"]["title"] == "旧标题"
        # 手动删盘上 JSON，TTL 内仍命中 BoundedTTLCache
        plugin._cache_file("detail:SNOS-380").unlink(missing_ok=True)
        second = plugin.film_views(["SNOS-380"])
        assert second["SNOS-380"]["title"] == "旧标题"
        # 失效后重读盘上新内容
        plugin._cache_write(
            "detail:SNOS-380",
            {"number": "SNOS-380", "title": "新标题", "origin_title": "JP"},
            api_mod.TTL_DETAIL,
        )
        third = plugin.film_views(["SNOS-380"])
        assert third["SNOS-380"]["title"] == "新标题"


class TestTaskRowsCarryFilmFields:
    def test_film_fields_are_attached(self, plugin, api_mod, sandbox_paths):
        plugin._emby_lib = FakeEmbyLib(
            {
                "SNOS380": {
                    "id": "12598",
                    "name": "SNOS-380-UC",
                    "path": "/media/9kg/avi/SNOS-380-UC.mp4",
                }
            }
        )
        plugin._cache_write(
            "detail:SNOS-380",
            {
                "number": "SNOS-380",
                "title": "中文标题",
                "actors": [{"name": "三上悠亜", "avatar_url": ""}],
            },
            api_mod.TTL_DETAIL,
        )
        rows = [{"id": "q1", "number": "SNOS-380", "thumb": "/old.jpg", "state": "down"}]
        plugin.fill_posters(rows)
        row = rows[0]
        assert row["title"] == "中文标题"
        assert row["actors"][0]["name"] == "三上悠亚"
        assert row["version_tags"] == ["中字", "流出"]
        assert row["badge"] == "中字/流出"
        assert row["states"]["library"] == "in_library"
        assert row["poster"].startswith("/api/v1/plugin/AVHelper/img?emby=12598&type=Primary")
        assert row["thumb"] == "/old.jpg"
        assert row["state"] == "down"

    def test_existing_values_are_not_overwritten(self, plugin, api_mod, sandbox_paths):
        plugin._cache_write(
            "detail:SNOS-380",
            {"number": "SNOS-380", "title": "投影标题", "actors": [{"name": "三上悠亜"}]},
            api_mod.TTL_DETAIL,
        )
        rows = [
            {"id": "q1", "number": "SNOS-380", "title": "行里自己的标题", "actors": [{"name": "B"}]},
            {"id": "q2", "number": "SNOS-380"},
        ]
        plugin.fill_posters(rows)
        assert rows[0]["title"] == "行里自己的标题"
        assert rows[0]["actors"][0]["name"] == "B"
        assert rows[1]["title"] == "投影标题"

    def test_missing_view_leaves_row_untouched(self, plugin, sandbox_paths):
        rows = [{"id": "q1", "number": "NOPE-999", "thumb": "/old.jpg"}]
        plugin.fill_posters(rows)
        assert "title" not in rows[0]
        assert rows[0]["poster"] == "/old.jpg"


class TestDownloadingBadgeKeys:
    def test_only_active_entries_count(self, plugin, store):
        store.kv_set(
            "queue",
            [
                {"id": "q1", "number": "IPZZ-961", "state": "down"},
                {"id": "q2", "number": "SNOS-380", "state": "done"},
                {"id": "q3", "number": "MIDA-762", "state": "failed"},
                {"id": "q4", "number": "CAWB-040", "state": "canceled"},
            ],
        )
        plugin._downloading_keys_cache = (0.0, set())
        keys = plugin._downloading_keys()
        assert "IPZZ961" in keys
        assert "SNOS380" not in keys
        assert "MIDA762" not in keys
        assert "CAWB40" not in keys

    def test_movie_exposes_downloading_flag(self, plugin, store):
        store.kv_set("queue", [{"id": "q1", "number": "SNOS-380", "state": "down"}])
        plugin._downloading_keys_cache = (0.0, set())
        plugin._download_keys = (0.0, set())
        movie = plugin._movie({"number": "SNOS-380", "title": "片名"})
        assert movie.get("downloading") is True
        assert "downloaded" not in movie

    def test_cache_holds_for_the_short_window(self, plugin, store):
        store.kv_set("queue", [{"id": "q1", "number": "SNOS-380", "state": "down"}])
        plugin._downloading_keys_cache = (0.0, set())
        assert "SNOS380" in plugin._downloading_keys()
        store.kv_set("queue", [])
        assert "SNOS380" in plugin._downloading_keys()


class TestBigCoverUpgrade:
    SMALL = "https://tp.spfcas.com/rhe951l4q/small_covers/yw/YwG14b.jpg"
    BIG = "https://tp.spfcas.com/rhe951l4q/covers/yw/YwG14b.jpg"

    def test_small_covers_upgraded(self, plugin):
        movie = plugin._movie({"number": "SNOS-186", "title": "x", "thumb_url": self.SMALL})
        cover = unquote(movie["cover"])
        assert self.BIG in cover
        assert "small_covers" not in cover
        assert "small_covers" in unquote(movie["thumb"])

    def test_legacy_thumbs_dir_upgraded(self, plugin):
        legacy = "https://c0.jdbstatic.com/thumbs/96/96GB0p.jpg"
        assert plugin._big_cover(legacy) == "https://c0.jdbstatic.com/covers/96/96GB0p.jpg"

    def test_cover_url_wins(self, plugin):
        movie = plugin._movie(
            {
                "number": "SNOS-186",
                "thumb_url": self.SMALL,
                "cover_url": "https://tp.spfcas.com/other/big.jpg",
            }
        )
        cover = unquote(movie["cover"])
        assert "other/big.jpg" in cover
        assert "covers/yw" not in cover

    def test_unknown_host_keeps_old_behaviour(self, plugin):
        assert plugin._big_cover("https://example.com/a.jpg") == ""
        assert plugin._big_cover("") == ""

    def test_already_big_not_downgraded(self, plugin):
        assert plugin._big_cover(self.BIG) == self.BIG

    def test_vr_keeps_small_cover(self, plugin):
        movie = plugin._movie(
            {"number": "KAVR-527", "title": "【VR】KAVR-527 何度も…", "thumb_url": self.SMALL}
        )
        assert movie["cover"] == ""
        assert "small_covers" in unquote(movie["thumb"])


class TestDownloadsReadSide:
    def _seed(self, store):
        store.download_upsert(
            "SNOS-380",
            state="downloaded",
            title="标题",
            actor="上原",
            size=1024,
            source="plugin",
            thumb="https://tp.spfcas.com/a.jpg",
            version_tags={"is_zh_sub": True},
        )

    def test_rows_and_top_level_fields(self, plugin, store, sandbox_paths):
        self._seed(store)
        plugin._engine = FakeEngine(online=False, error="下载器连接失败")
        plugin._emby_lib = FakeEmbyLib(_lib_index())
        result = plugin.api_downloads(FakeRequest(method="GET"))
        row = result["items"][0]
        for key in ("display_number", "version_tags", "states", "key", "original_title",
                    "actors", "cover"):
            assert key in row, key
        assert row["display_number"] == "SNOS-380"
        assert row["version_tags"] == ["中字"]
        assert row["states"]["download"] == "completed"
        assert "scrape" not in row["states"]
        assert result["downloader_offline"] is True
        assert result["downloader_error"] == "下载器连接失败"

    def test_downloader_probe_failure_does_not_break_page(self, plugin, store, sandbox_paths):
        self._seed(store)
        plugin._engine = FakeEngine(boom=True)
        result = plugin.api_downloads(FakeRequest(method="GET"))
        assert result["success"] is True and result["items"]
        assert result["downloader_offline"] is False

    def test_bootstrap_has_no_downloader_field(self, plugin):
        payload = plugin.api_bootstrap()
        assert "downloader_offline" not in payload
        assert "downloader_error" not in payload

    def test_projection_title_wins_over_legacy_title(self, plugin, api_mod, store, sandbox_paths):
        self._seed(store)
        plugin._emby_lib = FakeEmbyLib(_lib_index())
        plugin._cache_write("detail:SNOS-380", {"number": "SNOS-380", "title": "投影中文标题"}, api_mod.TTL_DETAIL)
        row = plugin.api_downloads(FakeRequest(method="GET"))["items"][0]
        assert row["title"] == "投影中文标题"

    def test_projection_without_title_keeps_legacy_value(self, plugin, store, sandbox_paths):
        self._seed(store)
        plugin._emby_lib = FakeEmbyLib(_lib_index())
        row = plugin.api_downloads(FakeRequest(method="GET"))["items"][0]
        assert row["title"] == "标题"


class TestCancelLinkage:
    def test_tasks_cancel_default_does_not_call_cancel_all(self, plugin):
        plugin._engine = FakeEngine()
        result = call(plugin.api_task_cancel(FakeRequest({"number": "SNOS-380"})))
        assert plugin._engine.cancel_calls == []
        assert plugin._engine.task_cancel_calls == []
        assert result["success"] is False and "cancel_sub=true" in result["message"]

    def test_tasks_cancel_by_number_with_cancel_sub_true(self, plugin):
        plugin._engine = FakeEngine()
        result = call(plugin.api_task_cancel(FakeRequest({"number": "SNOS-380", "cancel_sub": True})))
        assert plugin._engine.cancel_calls == [("SNOS-380", True)]
        assert plugin._engine.task_cancel_calls == []
        assert result["success"] is True
        assert result["steps"]["ledger"]["detail"].startswith("已从下载历史移除")

    def test_tasks_cancel_accepts_key_alias(self, plugin):
        plugin._engine = FakeEngine()
        call(plugin.api_task_cancel(FakeRequest({"key": "SNOS380", "cancel_sub": True})))
        assert plugin._engine.cancel_calls == [("SNOS380", True)]

    def test_tasks_cancel_number_plus_id_keeps_old_path_by_default(self, plugin):
        plugin._engine = FakeEngine()
        result = call(plugin.api_task_cancel(FakeRequest({"id": "t1", "number": "SNOS-380"})))
        assert plugin._engine.cancel_calls == []
        assert plugin._engine.task_cancel_calls == ["t1"]
        assert set(result) == {"success", "message", "tasks", "queue"}

    def test_tasks_cancel_cancel_sub_false_from_body(self, plugin):
        plugin._engine = FakeEngine()
        call(plugin.api_task_cancel(FakeRequest({"number": "SNOS-380", "cancel_sub": False})))
        assert plugin._engine.cancel_calls == []

    def test_tasks_cancel_cancel_sub_true_from_query_string(self, plugin):
        plugin._engine = FakeEngine()
        call(plugin.api_task_cancel(FakeRequest({"number": "SNOS-380"}, query={"cancel_sub": "true"})))
        assert plugin._engine.cancel_calls == [("SNOS-380", True)]

    def test_tasks_cancel_body_beats_query_string(self, plugin):
        plugin._engine = FakeEngine()
        call(
            plugin.api_task_cancel(
                FakeRequest({"number": "SNOS-380", "cancel_sub": False}, query={"cancel_sub": "true"})
            )
        )
        assert plugin._engine.cancel_calls == []

    def test_tasks_cancel_by_id_keeps_old_behaviour(self, plugin):
        plugin._engine = FakeEngine()
        result = call(plugin.api_task_cancel(FakeRequest({"id": "t1"})))
        assert plugin._engine.task_cancel_calls == ["t1"]
        assert plugin._engine.cancel_calls == []
        assert result["success"] is True and "steps" not in result
        assert set(result) == {"success", "message", "tasks", "queue"}

    def test_tasks_cancel_without_target_is_refused(self, plugin):
        plugin._engine = FakeEngine()
        result = call(plugin.api_task_cancel(FakeRequest({})))
        assert result["success"] is False and "缺少" in result["message"]

    def test_tasks_cancel_failure_is_reported_per_step(self, plugin):
        plugin._engine = FakeEngine(cancel_ok=False)
        result = call(plugin.api_task_cancel(FakeRequest({"number": "SNOS-380", "cancel_sub": True})))
        assert result["success"] is False and "未完成" in result["message"]
        assert result["steps"]["ledger"]["ok"] is False

    def test_downloads_delete_default_only_tombstones(self, plugin, store):
        store.download_upsert("SNOS-380", state="downloaded", source="plugin")
        plugin._engine = FakeEngine()
        result = plugin.api_downloads(FakeRequest(method="DELETE", query={"key": "SNOS-380"}))
        assert plugin._engine.cancel_calls == []
        assert result["success"] is True and result["message"] == "已移除记录"
        assert result["steps"] == {}
        assert "SNOS380" not in (store.download_map() or {})

    def test_downloads_delete_with_cancel_sub_true_delegates(self, plugin, store):
        store.download_upsert("SNOS-380", state="downloaded", source="plugin")
        plugin._engine = FakeEngine()
        result = plugin.api_downloads(
            FakeRequest(method="DELETE", query={"key": "SNOS-380", "cancel_sub": "true"})
        )
        assert plugin._engine.cancel_calls == [("SNOS-380", True)]
        assert set(result["steps"]) == {"torrent", "ledger", "sub", "known"}
        assert {"success", "items", "counts", "message"} <= set(result)

    def test_downloads_delete_cancel_sub_false(self, plugin):
        plugin._engine = FakeEngine()
        plugin.api_downloads(
            FakeRequest(method="DELETE", query={"key": "SNOS-380", "cancel_sub": "false"})
        )
        assert plugin._engine.cancel_calls == []

    def test_downloads_delete_without_key_keeps_old_shape(self, plugin):
        plugin._engine = FakeEngine()
        result = plugin.api_downloads(FakeRequest(method="DELETE"))
        assert result["success"] is False and result["message"] == "缺少 key"

    def test_downloads_delete_falls_back_when_engine_is_broken(self, plugin, store):
        store.download_upsert("SNOS-380", state="downloaded", source="plugin")
        plugin._engine = FakeEngine(cancel_boom=True)
        assert "SNOS380" in (store.download_map() or {})
        result = plugin.api_downloads(
            FakeRequest(method="DELETE", query={"key": "SNOS-380", "cancel_sub": "true"})
        )
        assert result["success"] is True
        assert result["steps"] == {}
        assert result["message"] == "已移除记录（清种子/订阅失败）"
        assert "SNOS380" not in (store.download_map() or {})


PREVIEW = "https://jdforrepam.com/api/v1/movies/ttm3u8/preview/1/0/720p.m3u8"


class TestTrailer:
    @pytest.fixture(autouse=True)
    def isolate(self, plugin, monkeypatch):
        monkeypatch.setattr(plugin, "_preview_until", {})

    @pytest.mark.parametrize("flag", [False, 0, "0", "false", None, 1, "true", True])
    def test_explicit_success(self, plugin, monkeypatch, flag):
        data = {"number": "A", "success": flag, "preview_video_url": PREVIEW}
        monkeypatch.setattr(plugin._client, "fresh_preview", lambda *args: data, raising=False)
        result = json.loads(plugin.api_trailer("A").body)
        assert result["success"] is (flag is True)
        assert ("url" in result) is (flag is True)

    @pytest.mark.parametrize("fields", [{}, {"id": "other"}, {"id": None}])
    def test_required_id(self, plugin, monkeypatch, fields):
        data = {"number": "A", "preview_video_url": PREVIEW, **fields}
        monkeypatch.setattr(plugin._client, "fresh_preview", lambda *args: data, raising=False)
        result = json.loads(plugin.api_trailer("A", "Ab").body)
        assert not result["success"] and "不匹配" in result["message"] and "url" not in result

    @pytest.mark.parametrize("prefer_web", [False, True])
    def test_web_mode(self, plugin, api_mod, monkeypatch, prefer_web):
        plugin._client = api_mod.JavdbClient(bin_path="mock")
        monkeypatch.setattr(plugin._client, "prefer_web", lambda: prefer_web)
        monkeypatch.setattr(api_mod.javdbweb, "has_session", lambda: not prefer_web)
        monkeypatch.setattr(api_mod.subprocess, "run", lambda *a, **kw: pytest.fail("unexpected CLI"))
        assert json.loads(plugin.api_trailer("A").body) == {
            "success": False, "message": "当前为官网模式，暂不支持获取预告片"}

    def test_bearer_routes(self, plugin):
        """按插件注册表装配 FastAPI Bearer 依赖，不模拟 MP 的令牌签发与校验。"""
        from fastapi import Depends, FastAPI
        from fastapi.security import HTTPBearer
        from fastapi.testclient import TestClient

        app = FastAPI()
        paths = {"/detail", "/detail/trailer"}
        for route in plugin.get_api():
            if route["path"] in paths:
                deps = [Depends(HTTPBearer())] if route.get("auth") == "bear" else []
                app.add_api_route(route["path"], route["endpoint"], methods=route["methods"], dependencies=deps)
        with TestClient(app) as client:
            for path in paths:
                assert client.get(path, params={"number": ""}).status_code in (401, 403)
                reply = client.get(path, params={"number": ""}, headers={"Authorization": "Bearer test"})
                assert reply.status_code == 200 and reply.json()["success"] is False

    def test_live(self, plugin, api_mod, monkeypatch, sandbox_paths):
        from types import SimpleNamespace

        routes = {r["path"]: r for r in plugin.get_api()}
        assert routes["/detail/trailer"]["auth"] == routes["/detail"]["auth"] == "bear"
        assert routes["/detail/trailer"]["methods"] == ["GET"]
        old = {"number": "ABC-123", "id": "Ab", "preview_video_url": PREVIEW + "?sign=old"}
        monkeypatch.setattr(plugin, "_detail_pair", lambda *args: (old, None))
        result = plugin.api_detail("ABC-123")
        assert result["movie"]["has_trailer"] is True and "sign=" not in str(result)
        before = {x: x.read_bytes() for x in sandbox_paths.rglob("*") if x.is_file()}
        plugin._client = api_mod.JavdbClient(bin_path="mock")
        monkeypatch.setattr(api_mod.javdbweb, "has_session", lambda: False)
        calls = []

        def run(cmd, **kwargs):
            calls.append(cmd)
            assert "过频" in json.loads(plugin.api_trailer("abc-123").body)["message"]
            return SimpleNamespace(returncode=0, stdout=json.dumps(dict(old, preview_video_url=PREVIEW + "?sign=new")))

        monkeypatch.setattr(api_mod.subprocess, "run", run)
        reply = plugin.api_trailer("ABC-123", "Ab")
        assert "no-store" in reply.headers["cache-control"]
        assert json.loads(reply.body) == {"success": True, "url": PREVIEW + "?sign=new"}
        assert "过频" in json.loads(plugin.api_trailer("ABC-123").body)["message"]
        assert calls == [["mock", "detail", "--id", "Ab", "--json"]]
        assert before == {x: x.read_bytes() for x in sandbox_paths.rglob("*") if x.is_file()}

    @pytest.mark.parametrize("value", [None, "", 7, {}, [], "javascript:bad", PREVIEW.replace("https", "http"),
        PREVIEW.replace(".com", ".com.evil"), PREVIEW.replace("jdfor", "user@jdfor"),
        PREVIEW.replace(".com", ".com:443"), PREVIEW.replace("/1/", "/../"), PREVIEW + "?redirect=https://evil",
        PREVIEW + "?sign=test&next=x", PREVIEW + "#bad", PREVIEW + "?sign=%0a"])
    def test_reject(self, plugin, monkeypatch, value):
        data = {"number": "A", "preview_video_url": value}
        monkeypatch.setattr(plugin, "_detail_pair", lambda *args: (data, None))
        assert plugin.api_detail("A")["movie"]["has_trailer"] is False
        monkeypatch.setattr(plugin._client, "fresh_preview", lambda *args: data, raising=False)
        result = json.loads(plugin.api_trailer("A").body)
        assert result == {"success": False, "message": "预告片链接校验未通过" if value else "暂无预告片"}

    def test_errors(self, plugin, monkeypatch, caplog):
        def fetch(number, mid):
            if number == "A":
                raise TimeoutError("?sign=secret")
            if number == "B":
                raise ValueError("?sign=secret")
            return {"number": "X", "preview_video_url": PREVIEW} if number == "C" else []

        monkeypatch.setattr(plugin._client, "fresh_preview", fetch, raising=False)
        for number, reason in [("", "无效"), ("--id", "无效"), ("A", "超时"), ("B", "失败"),
                               ("C", "不匹配"), ("D", "失败")]:
            result = json.loads(plugin.api_trailer(number).body)
            assert reason in result["message"] and "sign=" not in str(result)
        assert "sign=" not in caplog.text


class TestTasksAndDetail:
    @pytest.mark.parametrize("ranked", [False, True])
    def test_web_schema_and_force(self, plugin, api_mod, ranked, sandbox_paths):
        cache, rank = api_mod.cache, api_mod.ranking
        key = "detail:ABC-123"
        path = cache.cache_file(key)
        special = rank._detail_path("ABC-123")
        old = {"number": "ABC-123", "source": "web", "id": "Ab", "magnets": []}
        cache.atomic_json(path, old)
        if ranked:
            plugin._ranks = rank.RankWarmer(plugin)
            cache.atomic_json(special, old)
        calls = []
        fresh = dict(old, tags=[" A ", "A", "B"])

        def fetch(number, mid, with_magnets):
            calls.append((number, mid, with_magnets))
            return fresh.copy()

        plugin._client.detail = fetch
        movie = plugin.api_detail("ABC-123", "Ab")["movie"]
        assert movie["web_detail"] and not movie["has_trailer"]
        assert movie["content_tags"] == ["A", "B"] and movie["javdb_url"] == "https://javdb.com/v/Ab"
        assert cache.TTL_DETAIL == 604800
        assert plugin.api_detail("ABC-123", "Ab")["movie"]["content_tags"] == ["A", "B"]
        assert calls == [("ABC-123", "Ab", True)]
        fresh["tags"] = []
        assert plugin.api_detail("ABC-123", "Ab", force=True)["movie"]["content_tags"] == []
        assert json.loads(path.read_bytes())["tags"] == []
        assert plugin.api_detail("ABC-123", "Ab")["movie"]["content_tags"] == []
        assert len(calls) == 2
        before = path.read_bytes()
        for bad in [dict(old, tags=[], number="BAD"), dict(old, tags=[], id="wrong"), {}, dict(old, tags=[], magnets=None)]:
            fresh.clear()
            fresh.update(bad)
            assert plugin._detail_pair("ABC-123", "Ab", force=True) == (None, None)
            assert path.read_bytes() == before
        fresh.update(number="ABC-123", id="Ab", tags=["App"], magnets=[], source="app",
                     preview_video_url=PREVIEW + "?sign=temporary")
        app = plugin.api_detail("ABC-123", "Ab", force=True)["movie"]
        assert app["content_tags"] == ["App"] and not app["web_detail"] and app["has_trailer"]
        assert "sign=" not in path.read_text() and "preview_video_url" not in path.read_text()
        assert plugin.api_detail("ABC-123", "Ab")["movie"]["has_trailer"] is True
        assert not plugin.api_detail("--help", force=True)["success"]

        # 两个副本都超过七天后，普通请求重新回源。
        import os
        for entry in (path, special, cache.cache_file("magnets:ABC-123")):
            if entry.exists():
                os.utime(entry, (1, 1))
        fresh.update(source="web", tags=["C" * 100, *map(str, range(90))])
        renewed = plugin.api_detail("ABC-123", "Ab")["movie"]
        assert renewed["content_tags"] == ["C" * 80, *map(str, range(63))]
        assert renewed["web_detail"] and not renewed["has_trailer"]
        assert "sign=" not in str(renewed)


    def test_detail_content_from_cache(self, plugin, monkeypatch):
        plugin._emby_lib = FakeEmbyLib()
        calls = []
        cached = {"number": "ABC-123", "title": "原题", "id": "aB12",
                  "actors": [{"name": "A"}], "preview_images": [{"large_url": "https://c/a.jpg"}],
                  "preview_video_url": "https://example.org/p?sign=expired"}
        magnets = {"magnets": [{"hash": "123", "name": "M"}]}

        def read(key, ttl):
            calls.append(key)
            return cached if key.startswith("detail:") else magnets

        monkeypatch.setattr(plugin, "_cache_read", read)
        monkeypatch.setattr(plugin, "cli", lambda: pytest.fail("cache miss"))
        old = plugin.api_detail("ABC-123")
        assert old["movie"]["content_tags"] == []
        assert old["movie"]["javdb_url"] == "https://javdb.com/v/aB12"
        assert "sign=" not in str(old)
        assert old["actors"][0]["name"] == "A" and old["previews"] and old["magnets"]
        cached["tags"] = [" A ", {"name": "A"}, {}, 3, None, " ", {"name": " B "},
                          {"name": 2}, "长" * 81, *map(str, range(80))]
        current = plugin.api_detail("ABC-123")
        old["movie"]["content_tags"] = ["A", "B", "长" * 80, *map(str, range(61))]
        assert current == old
        assert calls == ["detail:ABC-123", "magnets:ABC-123"] * 2

        cached.update(number="XYZ-456", tags="bad")
        for bad in [None, "", 123, "a/b", "a?next=x", "a#x", "中文", "https://javdb.com.evil/v/a",
                    "http://javdb.com/v/a", "https://u@javdb.com/v/a", "a?sign=expired"]:
            cached["id"] = bad
            movie = plugin.api_detail("XYZ-456", "aB12")["movie"]
            assert movie["content_tags"] == [] and "javdb_url" not in movie


    def test_tasks_rows_gain_poster(self, plugin, sandbox_paths):
        plugin._emby_lib = FakeEmbyLib(_lib_index())
        plugin._engine = FakeEngine(
            tasks=[{"id": "t1", "number": "SNOS-380", "thumb": "/old-thumb"}],
            queue=[{"number": "OTHER-1", "thumb": "/queue-thumb"}],
        )
        result = plugin.api_tasks()
        task = result["tasks"][0]
        assert task["poster"].startswith("/api/v1/plugin/AVHelper/img?emby=12598&type=Primary")
        assert task["thumb"] == "/old-thumb"
        assert result["queue"][0]["poster"] == "/queue-thumb"

    def test_detail_appends_emby_fields(self, plugin, api_mod, monkeypatch):
        plugin._emby_lib = FakeEmbyLib(_lib_index())
        monkeypatch.setattr(
            api_mod.AVHelper,
            "_detail_pair",
            lambda self, number, mid="": (
                {
                    "number": number,
                    "title": "日文",
                    "cover_url": "https://c/x.jpg",
                    "actors": [{"name": "上原亜衣"}],
                },
                None,
            ),
        )
        plugin.actor_zh = lambda name: "上原"
        result = plugin.api_detail("SNOS-380")
        assert result["success"] is True
        assert result["emby_id"] == "12598"
        assert result["cover"].startswith("/api/v1/plugin/AVHelper/img?emby=12598&type=Primary")
        assert result["actors"][0]["zh"] == "上原"
        assert result["movie"]["cover"].startswith("/api/v1/plugin/AVHelper/img?url=")
        assert result["movie"]["number"] == "SNOS-380"

    def test_detail_without_library_keeps_shape(self, plugin, api_mod, monkeypatch):
        plugin._emby_lib = FakeEmbyLib()
        monkeypatch.setattr(
            api_mod.AVHelper,
            "_detail_pair",
            lambda self, number, mid="": ({"number": number, "title": "日文"}, None),
        )
        result = plugin.api_detail("SNOS-380")
        assert result["success"] is True
        assert "emby_id" not in result and "cover" not in result
