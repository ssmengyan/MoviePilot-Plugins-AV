"""媒体服务器双协议适配（Emby / Jellyfin）与自定义媒体库筛选的单测（v1.1.0 阶段二）。

覆盖四块：

1. 协议归一：`normalize_server_type()` / `resolve_server_type()` / `api_prefix()` /
   `normalize_host()` / `auth_headers()`（Jellyfin 额外带 `Authorization: MediaBrowser …`）；
2. `EmbyLibrary` 在 Jellyfin 下走无 `/emby` 前缀的路径、解析 `LibraryOptions.PathInfos`、
   用用户维度回退、生成 `#!/details?id=` 跳转、以及多版本画像与索引回调；
3. `EmbyClient` 的三个写接口在 Jellyfin 下同样走无前缀路径；
4. `imgproxy.emby_image(..., server_type="jellyfin")` 的 URL 与请求头；
5. `pick_libraries(folders, library_filter)` 的库 ID / 库名 / 路径前缀筛选与「填了不命中就返回空」。

全部用假 HTTP 层，绝不连真服务器；地址统一用文档保留网段与 `.test` 域名。
"""

import json
import sys
import types

import pytest

from conftest import _load
from test_api_scrape import FakeRequest, _load_entry, call


@pytest.fixture(scope="module")
def api_mod():
    """插件入口模块（`__init__.py`）。"""
    return _load_entry()


@pytest.fixture(scope="module")
def imgproxy():
    """图片代理模块（`imgproxy.py`）。"""
    return _load("imgproxy")


@pytest.fixture
def store(store_mod, tmp_path):
    """真 Store（临时库）。"""
    instance = store_mod.Store(db_path=tmp_path / "jellyfin.db")
    instance.init()
    return instance

#: 文档保留网段（不是任何真实局域网地址）
HOST = "http://198.51.100.10:8096"
#: Jellyfin 反代子路径（验证「保留基础路径」）
HOST_SUB = "http://jellyfin.example.test:8096/jellyfin"
KEY = "test-api-key"


class FakeReply:
    """一次假响应：状态码 + JSON 正文。"""

    def __init__(self, status=200, payload=None, text=""):
        self.status_code = status
        self._payload = payload
        self.text = text if text else (json.dumps(payload) if payload is not None else "")

    def json(self):
        if self._payload is None:
            raise ValueError("no json")
        return self._payload


class FakeRequestUtils:
    """按 URL 子串路由的假 `RequestUtils`，记录每次调用的 URL / 参数 / 请求头。"""

    def __init__(self, *args, **kwargs):
        self.timeout = kwargs.get("timeout")
        self.calls = []

    def get_res(self, url, params=None, headers=None, **kwargs):
        self.calls.append({"method": "get", "url": url, "params": dict(params or {}),
                           "headers": dict(headers or {})})
        return ROUTES.get(_route_key(url), FakeReply(404, text="not routed"))

    def post_res(self, url, data=None, params=None, headers=None, **kwargs):
        self.calls.append({"method": "post", "url": url, "params": dict(params or {}),
                           "headers": dict(headers or {})})
        return REPLIES.get(_route_key(url), FakeReply(204))

    def urls(self):
        return [item["url"] for item in self.calls]


#: 每个用例自己改这两个字典（同一个假实例，避免依赖 fixture 顺序）
ROUTES: dict = {}
REPLIES: dict = {}


def _route_key(url: str) -> str:
    """把 URL 变成路由键：只留路径部分（不带 host 与查询串）。"""
    path = url.split("://", 1)[-1]
    path = path[path.find("/"):] if "/" in path else "/"
    return path


@pytest.fixture
def fake_http(emby_mod, monkeypatch):
    """装好假 HTTP 层：同一个假实例反复交回去，便于一次性看全部调用记录。"""
    ROUTES.clear()
    REPLIES.clear()
    inst = FakeRequestUtils()

    def factory(*args, **kwargs):
        return inst

    monkeypatch.setattr(emby_mod, "RequestUtils", factory)
    return types.SimpleNamespace(inst=lambda: inst, routes=ROUTES)


def folder(name, item_id="", locations=None, path_infos=None, collection="movies"):
    """造一个媒体库目录定义（Emby 用 Locations，Jellyfin 常只有 LibraryOptions.PathInfos）。"""
    row = {"Name": name, "CollectionType": collection}
    if item_id:
        row["ItemId"] = item_id
    if locations:
        row["Locations"] = list(locations)
    if path_infos:
        row["LibraryOptions"] = {"PathInfos": [{"Path": p} for p in path_infos]}
    return row


def movie(item_id, name, path, *, width=1920, height=1080, created="2026-11-20T10:00:00Z"):
    """造一条影片条目（形状与 `/Items` 返回一致）。"""
    return {
        "Id": str(item_id),
        "Name": name,
        "Path": path,
        "DateCreated": created,
        "ProviderIds": {},
        "MediaSources": [{
            "Id": "1",
            "Path": path,
            "MediaStreams": [{"Type": "Video", "Width": width, "Height": height}],
        }],
    }


# ---------------------------------------------------------------- 1. 协议归一


class TestServerTypeNormalize:
    def test_normalize_accepts_known_values(self, emby_mod):
        assert emby_mod.normalize_server_type("Emby") == "emby"
        assert emby_mod.normalize_server_type(" JELLYFIN ") == "jellyfin"
        assert emby_mod.normalize_server_type("auto") == "auto"

    def test_normalize_falls_back(self, emby_mod):
        assert emby_mod.normalize_server_type(None) == "auto"
        assert emby_mod.normalize_server_type("plex") == "auto"
        assert emby_mod.normalize_server_type("", default="emby") == "emby"
        assert emby_mod.normalize_server_type("plex", default="bogus") == "auto"

    def test_resolve_treats_auto_as_emby(self, emby_mod):
        assert emby_mod.resolve_server_type("auto") == "emby"
        assert emby_mod.resolve_server_type("") == "emby"
        assert emby_mod.resolve_server_type("jellyfin") == "jellyfin"

    def test_api_prefix(self, emby_mod):
        assert emby_mod.SERVER_TYPES == ("auto", "emby", "jellyfin")
        assert emby_mod.api_prefix("emby") == "/emby"
        assert emby_mod.api_prefix("auto") == "/emby"
        assert emby_mod.api_prefix("jellyfin") == ""

    def test_normalize_host(self, emby_mod):
        # Emby：末尾的 `/emby` 会剥掉，避免拼成 `/emby/emby/...`
        assert emby_mod.normalize_host("http://h:8096/emby/", "emby") == "http://h:8096"
        assert emby_mod.normalize_host("h:8096", "emby") == "http://h:8096"
        # Jellyfin：基础路径（反代子路径）必须保留，只去尾斜杠
        assert emby_mod.normalize_host("http://h/jellyfin/", "jellyfin") == "http://h/jellyfin"
        assert emby_mod.normalize_host("http://h/emby", "jellyfin") == "http://h/emby"

    def test_auth_headers(self, emby_mod):
        emby_headers = emby_mod.auth_headers(KEY, "emby")
        assert emby_headers == {"X-Emby-Token": KEY}
        jelly_headers = emby_mod.auth_headers(KEY, "jellyfin")
        assert jelly_headers["X-Emby-Token"] == KEY
        assert jelly_headers["Authorization"] == f'MediaBrowser Token="{KEY}"'


# ---------------------------------------------------------------- 2. 媒体库索引


class TestLibraryJellyfin:
    def test_requests_have_no_emby_prefix_and_carry_both_headers(self, emby_mod, fake_http):
        fake_http.routes["/Library/VirtualFolders"] = FakeReply(200, [
            folder("自建库", item_id="lib-1", path_infos=["/data/media/custom"]),
        ])
        fake_http.routes["/System/Info"] = FakeReply(200, {"Id": "srv-1"})
        fake_http.routes["/Items"] = FakeReply(200, {
            "Items": [movie("900", "TEST-101", "/data/media/custom/TEST-101.mkv")],
        })
        lib = emby_mod.EmbyLibrary(HOST, KEY, server_type="jellyfin")
        index = lib.index()

        assert "TEST101" in index
        urls = fake_http.inst().urls()
        assert any(url.endswith("/Library/VirtualFolders") for url in urls)
        assert any(url.endswith("/System/Info") for url in urls)
        assert any(url.endswith("/Items") for url in urls)
        assert not any("/emby/" in url for url in urls)
        for call_row in fake_http.inst().calls:
            assert call_row["headers"]["X-Emby-Token"] == KEY
            assert call_row["headers"]["Authorization"] == f'MediaBrowser Token="{KEY}"'

    def test_path_infos_locations_and_web_url(self, emby_mod, fake_http):
        fake_http.routes["/Library/VirtualFolders"] = FakeReply(200, [
            folder("自建库", item_id="lib-1", path_infos=["/data/media/custom"]),
        ])
        fake_http.routes["/System/Info"] = FakeReply(200, {"Id": "srv-1"})
        fake_http.routes["/Items"] = FakeReply(200, {
            "Items": [movie("900", "TEST-101", "/data/media/custom/TEST-101.mkv")],
        })
        lib = emby_mod.EmbyLibrary(HOST, KEY, server_type="jellyfin",
                                   library_filter="自建库")
        entry = lib.index()["TEST101"]
        assert entry["url"] == f"{HOST}/web/index.html#!/details?id=900&serverId=srv-1"

    def test_list_libraries_marks_selected(self, emby_mod, fake_http):
        fake_http.routes["/Library/VirtualFolders"] = FakeReply(200, [
            folder("自建库", item_id="lib-1", path_infos=["/data/media/custom"]),
            folder("普通电影", item_id="lib-2", locations=["/data/media/movies"]),
        ])
        lib = emby_mod.EmbyLibrary(HOST, KEY, server_type="jellyfin",
                                   library_filter="lib-2")
        rows = lib.list_libraries()
        assert [row["id"] for row in rows] == ["lib-1", "lib-2"]
        assert rows[0]["locations"] == ["/data/media/custom"]
        assert rows[0]["selected"] is False
        assert rows[1]["selected"] is True

    def test_items_fall_back_to_user_dimension(self, emby_mod, fake_http):
        """/Items 不被接受（400/404）时退回 /Users/{id}/Items，前缀同样无 `/emby`。"""
        fake_http.routes["/Library/VirtualFolders"] = FakeReply(200, [
            folder("自建库", item_id="lib-1", path_infos=["/data/media/custom"]),
        ])
        fake_http.routes["/System/Info"] = FakeReply(200, {"Id": "srv-1"})
        fake_http.routes["/Users"] = FakeReply(200, [
            {"Id": "u1", "Policy": {"IsAdministrator": True}},
        ])
        fake_http.routes["/Users/u1/Items"] = FakeReply(200, {
            "Items": [movie("900", "TEST-101", "/data/media/custom/TEST-101.mkv")],
        })
        lib = emby_mod.EmbyLibrary(HOST, KEY, server_type="jellyfin")
        assert "TEST101" in lib.index()
        urls = fake_http.inst().urls()
        assert any(url.endswith("/Users/u1/Items") for url in urls)
        assert not any("/emby/" in url for url in urls)

    def test_multi_version_merge_and_callback(self, emby_mod, fake_http):
        fake_http.routes["/Library/VirtualFolders"] = FakeReply(200, [
            folder("自建库", item_id="lib-1", path_infos=["/data/media/custom"]),
        ])
        fake_http.routes["/System/Info"] = FakeReply(200, {"Id": "srv-1"})
        fake_http.routes["/Items"] = FakeReply(200, {"Items": [
            movie("900", "TEST-101", "/data/media/custom/TEST-101.mkv"),
            movie("901", "TEST-101", "/data/media/custom/TEST-101-4K.mkv",
                  width=3840, height=2160),
        ]})
        seen = []
        lib = emby_mod.EmbyLibrary(HOST, KEY, server_type="jellyfin",
                                   library_filter="自建库",
                                   on_index_built=seen.append)
        entry = lib.index()["TEST101"]
        assert entry["item_ids"] == ["900", "901"]
        assert [row["res"] for row in entry["versions"]] == ["1080P", "4K"]
        assert seen and "TEST101" in seen[0]

    def test_library_filter_avoids_scanning_other_libraries(self, emby_mod, fake_http):
        fake_http.routes["/Library/VirtualFolders"] = FakeReply(200, [
            folder("自建库", item_id="lib-1", path_infos=["/data/media/custom"]),
            folder("普通电影", item_id="lib-2", locations=["/data/media/movies"]),
        ])
        fake_http.routes["/System/Info"] = FakeReply(200, {"Id": "srv-1"})
        fake_http.routes["/Items"] = FakeReply(200, {"Items": []})
        lib = emby_mod.EmbyLibrary(HOST, KEY, server_type="jellyfin",
                                   library_filter="/data/media/movies")
        lib.index()
        item_calls = [row for row in fake_http.inst().calls if row["url"].endswith("/Items")]
        assert [row["params"]["ParentId"] for row in item_calls] == ["lib-2"]

    def test_backfill_folder_id_from_user_views(self, emby_mod, fake_http):
        """Jellyfin 某版本 `VirtualFolders` 不带 Id：用 `/Users/{id}/Views` 补齐。"""
        fake_http.routes["/Library/VirtualFolders"] = FakeReply(200, [
            folder("自建库", path_infos=["/data/media/custom"]),
        ])
        fake_http.routes["/Users"] = FakeReply(200, [
            {"Id": "u1", "Policy": {"IsAdministrator": True}},
        ])
        fake_http.routes["/Users/u1/Views"] = FakeReply(200, {
            "Items": [{"Id": "lib-9", "Name": "自建库"}],
        })
        fake_http.routes["/System/Info"] = FakeReply(200, {"Id": "srv-1"})
        fake_http.routes["/Items"] = FakeReply(200, {"Items": []})
        rows = emby_mod.EmbyLibrary(HOST, KEY, server_type="jellyfin").list_libraries()
        assert rows[0]["id"] == "lib-9"

    def test_auto_mode_probes_root_path_and_switches(self, emby_mod, fake_http):
        """手填地址 + `auto`：先按 Emby 说，取不到库列表就试无前缀根路径并切到 Jellyfin。"""
        fake_http.routes["/Library/VirtualFolders"] = FakeReply(200, [
            folder("自建库", item_id="lib-1", path_infos=["/data/media/custom"]),
        ])
        fake_http.routes["/System/Info"] = FakeReply(200, {"Id": "srv-1"})
        fake_http.routes["/Items"] = FakeReply(200, {"Items": []})
        lib = emby_mod.EmbyLibrary(HOST, KEY, server_type="auto", library_filter="自建库")
        lib.index()
        assert lib.server_type == "jellyfin"

    def test_emby_mode_keeps_prefix(self, emby_mod, fake_http):
        fake_http.routes["/emby/Library/VirtualFolders"] = FakeReply(200, [
            folder("自建库", item_id="lib-1", locations=["/data/media/custom"]),
        ])
        fake_http.routes["/emby/System/Info"] = FakeReply(200, {"Id": "srv-1"})
        fake_http.routes["/emby/Items"] = FakeReply(200, {"Items": [
            movie("900", "TEST-101", "/data/media/custom/TEST-101.mkv"),
        ]})
        lib = emby_mod.EmbyLibrary("http://198.51.100.10:8096/emby", KEY, server_type="emby")
        entry = lib.index()["TEST101"]
        assert entry["url"] == f"{HOST}/web/index.html#!/item?id=900&serverId=srv-1"
        for row in fake_http.inst().calls:
            assert "/emby/" in row["url"]
            assert row["headers"]["X-Emby-Token"] == KEY
            assert "Authorization" not in row["headers"]


# ---------------------------------------------------------------- 3. 写侧客户端


class TestClientJellyfin:
    def test_refresh_item_uses_root_path(self, emby_mod, fake_http):
        lib = emby_mod.EmbyClient(HOST, KEY, server_type="jellyfin")
        ok, err = lib.refresh_item("12598", replace=True)
        assert (ok, err) == (True, "")
        row = fake_http.inst().calls[0]
        assert row["url"] == f"{HOST}/Items/12598/Refresh"
        assert row["headers"]["Authorization"] == f'MediaBrowser Token="{KEY}"'
        assert row["params"]["ReplaceAllMetadata"] == "true"

    def test_merge_versions_uses_root_path(self, emby_mod, fake_http):
        lib = emby_mod.EmbyClient(HOST_SUB, KEY, server_type="jellyfin")
        assert lib.merge_versions(["11", "22"]) is True
        row = fake_http.inst().calls[0]
        assert row["url"] == f"{HOST_SUB}/Videos/MergeVersions"
        assert row["params"] == {"Ids": "11,22"}

    def test_refresh_library_uses_root_path_and_invalidates(self, emby_mod, fake_http):
        invalidated = []

        class Lib:
            def invalidate(self):
                invalidated.append(True)

        lib = emby_mod.EmbyClient(HOST, KEY, library=Lib(), server_type="jellyfin")
        assert lib.refresh_library() is True
        assert fake_http.inst().calls[0]["url"] == f"{HOST}/Library/Refresh"
        assert invalidated == [True]

    def test_emby_mode_keeps_prefix(self, emby_mod, fake_http):
        lib = emby_mod.EmbyClient(HOST, KEY, server_type="emby")
        assert lib.refresh_library() is True
        assert fake_http.inst().calls[0]["url"] == f"{HOST}/emby/Library/Refresh"


# ---------------------------------------------------------------- 4. 图片代理


class TestImageProxyJellyfin:
    def test_jellyfin_url_and_headers(self, imgproxy, monkeypatch, sandbox_paths):
        seen = {}

        def fake_fetch(url, headers):
            seen.update(url=url, headers=dict(headers))
            return b"\x89PNG\r\n\x1a\n" + b"0" * 32, 200

        monkeypatch.setattr(imgproxy, "_emby_fetch", fake_fetch)
        monkeypatch.setattr(imgproxy, "_store", lambda path, blob: None)
        blob = imgproxy.emby_image(HOST, KEY, "900", "Primary", server_type="jellyfin")
        assert blob
        assert seen["url"] == f"{HOST}/Items/900/Images/Primary"
        assert seen["headers"]["X-Emby-Token"] == KEY
        assert seen["headers"]["Authorization"] == f'MediaBrowser Token="{KEY}"'

    def test_jellyfin_keeps_sub_path(self, imgproxy, monkeypatch, sandbox_paths):
        seen = {}
        monkeypatch.setattr(imgproxy, "_emby_fetch",
                            lambda url, headers: seen.update(url=url) or (b"\x89PNG", 200))
        monkeypatch.setattr(imgproxy, "_store", lambda path, blob: None)
        imgproxy.emby_image("http://jellyfin.example.test:8096/jellyfin/", KEY, "900",
                            "Backdrop/0", server_type="jellyfin")
        assert seen["url"] == ("http://jellyfin.example.test:8096/jellyfin"
                               "/Items/900/Images/Backdrop/0")

    def test_emby_default_unchanged(self, imgproxy, monkeypatch, sandbox_paths):
        seen = {}
        monkeypatch.setattr(imgproxy, "_emby_fetch",
                            lambda url, headers: seen.update(url=url, headers=dict(headers))
                            or (b"\x89PNG", 200))
        monkeypatch.setattr(imgproxy, "_store", lambda path, blob: None)
        imgproxy.emby_image("http://198.51.100.10:8096/emby", KEY, "900")
        assert seen["url"] == f"{HOST}/emby/Items/900/Images/Primary"
        assert "Authorization" not in seen["headers"]


# ---------------------------------------------------------------- 5. 媒体库筛选


class TestPickLibrariesFilter:
    FOLDERS = [
        folder("自建库", item_id="lib-1", locations=["/data/media/custom/"],
               collection="homevideos"),
        folder("普通电影", item_id="lib-2", locations=["/data/media/movies"], collection="movies"),
        folder("电视剧", item_id="lib-3", locations=["/data/media/tv"], collection="tvshows"),
    ]

    def test_empty_filter_keeps_default_behaviour(self, emby_mod):
        picked = emby_mod.pick_libraries(self.FOLDERS)
        assert [item["Name"] for item in picked] == ["普通电影"]

    def test_filter_by_id(self, emby_mod):
        picked = emby_mod.pick_libraries(self.FOLDERS, "lib-1")
        assert [item["Name"] for item in picked] == ["自建库"]

    def test_filter_by_name_ignores_case(self, emby_mod):
        picked = emby_mod.pick_libraries(self.FOLDERS, "电视剧")
        assert [item["Name"] for item in picked] == ["电视剧"]

    def test_filter_by_path_prefix(self, emby_mod):
        picked = emby_mod.pick_libraries(self.FOLDERS, "/data/media/custom")
        assert [item["Name"] for item in picked] == ["自建库"]

    def test_filter_accepts_multiple_terms_and_separators(self, emby_mod):
        picked = emby_mod.pick_libraries(self.FOLDERS, "lib-1，电视剧；/data/media/movies")
        assert [item["Name"] for item in picked] == ["自建库", "普通电影", "电视剧"]

    def test_filter_miss_returns_empty_not_all(self, emby_mod):
        """填了不存在的词条 → 空表（绝不退回全部电影库，否则筛选等于没生效）。"""
        assert emby_mod.pick_libraries(self.FOLDERS, "不存在的库") == []
        assert emby_mod.pick_libraries(self.FOLDERS, "/data/media/nope") == []

    def test_path_prefix_requires_directory_boundary(self, emby_mod):
        """前缀必须落在目录边界上：`/data/media/cust` 不该命中 `/data/media/custom`。"""
        assert emby_mod.pick_libraries(self.FOLDERS, "/data/media/cust") == []

    def test_windows_separator_is_normalized(self, emby_mod):
        picked = emby_mod.pick_libraries(self.FOLDERS, "\\data\\media\\custom\\")
        assert [item["Name"] for item in picked] == ["自建库"]

    def test_folder_locations_reads_path_infos(self, emby_mod):
        row = folder("自建库", item_id="lib-1", locations=["/a"],
                     path_infos=["/b", "/a"])
        assert emby_mod._folder_locations(row) == ["/a", "/b"]


# ---------------------------------------------------------------- 6. MoviePilot 配置复用


class _Conf:
    def __init__(self, kind, host, apikey, enabled=True):
        self.type = kind
        self.config = {"host": host, "apikey": apikey}
        self.enabled = enabled


def _install_media_server_helper(monkeypatch, configs):
    module = types.ModuleType("app.sdk.services")

    class _Helper:
        def get_configs(self):
            return configs

    module.MediaServerHelper = _Helper
    monkeypatch.setitem(sys.modules, "app.sdk.services", module)


class TestMpMediaServerConf:
    def test_auto_picks_first_usable(self, emby_mod, monkeypatch):
        _install_media_server_helper(monkeypatch, {
            "jf": _Conf("jellyfin", "http://jellyfin.example.test:8096", "jf-key"),
            "em": _Conf("emby", "http://198.51.100.10:8096", KEY),
        })
        assert emby_mod.mp_media_server_conf("auto") == (
            "jellyfin", "http://jellyfin.example.test:8096", "jf-key")

    def test_preferred_type_filters(self, emby_mod, monkeypatch):
        _install_media_server_helper(monkeypatch, {
            "jf": _Conf("jellyfin", "http://jellyfin.example.test:8096", "jf-key"),
            "em": _Conf("emby", "http://198.51.100.10:8096", KEY),
        })
        assert emby_mod.mp_media_server_conf("emby") == ("emby", "http://198.51.100.10:8096", KEY)
        assert emby_mod.mp_media_server_conf("jellyfin")[0] == "jellyfin"

    def test_disabled_and_incomplete_are_skipped(self, emby_mod, monkeypatch):
        _install_media_server_helper(monkeypatch, {
            "off": _Conf("emby", "http://198.51.100.10:8096", KEY, enabled=False),
            "half": _Conf("jellyfin", "http://jellyfin.example.test:8096", ""),
            "ok": _Conf("emby", "http://198.51.100.11:8096", "k2"),
        })
        assert emby_mod.mp_media_server_conf("auto") == ("emby", "http://198.51.100.11:8096", "k2")

    def test_mp_emby_conf_keeps_two_tuple_shape(self, emby_mod, monkeypatch):
        _install_media_server_helper(monkeypatch, {
            "jf": _Conf("jellyfin", "http://jellyfin.example.test:8096", "jf-key"),
        })
        assert emby_mod.mp_emby_conf() == ("", "")

    def test_failure_degrades_to_empty(self, emby_mod, monkeypatch):
        monkeypatch.delitem(sys.modules, "app.sdk.services", raising=False)
        assert emby_mod.mp_media_server_conf("auto") == ("", "", "")


# ---------------------------------------------------------------- 7. 端点


class TestMediaLibrariesApi:
    def test_route_is_bear_and_has_summary(self, api_mod):
        routes = {route["path"]: route for route in api_mod.AVHelper().get_api()}
        route = routes.get("/media-libraries")
        assert route is not None
        # M-2：只认 POST，旧 GET 由宿主回 405（不再把密钥写进访问日志）
        assert route["methods"] == ["POST"]
        assert route["auth"] == "bear"
        assert str(route["summary"]).strip()

    def test_endpoint_uses_saved_connection_not_draft_key(self, api_mod, store, monkeypatch):
        """H-2 / M-2：请求只能指向**已保存**的服务器，密钥一律用已保存的那份。"""
        seen = {}

        class FakeLibrary:
            def __init__(self, host="", apikey="", on_index_built=None,
                         server_type="emby", library_filter=""):
                seen.update(host=host, apikey=apikey, server_type=server_type,
                            library_filter=library_filter)
                self.server_type = server_type

            def list_libraries(self):
                return [{"id": "lib-1", "name": "自建库", "collectionType": "movies",
                         "locations": ["/data/media/custom"], "selected": True}]

        monkeypatch.setattr(api_mod.emby, "EmbyLibrary", FakeLibrary)
        plugin = api_mod.AVHelper()
        plugin._enabled = True
        plugin._store = store
        plugin._emby_host = "http://jellyfin.example.test:8096"
        plugin._emby_apikey = KEY
        plugin._media_server_type = "jellyfin"
        request = FakeRequest(method="POST", body={
            "server_type": "jellyfin",
            # 与已保存的一致（只差尾斜杠）：归一后同一台，应当放行
            "host": "http://jellyfin.example.test:8096/",
            "apikey": "attacker-supplied-key",
            "library_filter": "自建库",
        })
        result = call(plugin.api_media_libraries(request))
        assert result["success"] is True and result["ready"] is True
        assert result["serverType"] == "jellyfin"
        assert result["libraries"][0]["name"] == "自建库"
        assert seen == {
            "host": "http://jellyfin.example.test:8096",
            # 请求体里的 apikey 不认：只用已保存的密钥（否则就是把它送给调用方指定的主机）
            "apikey": KEY,
            "server_type": "jellyfin",
            "library_filter": "自建库",
        }

    def test_foreign_host_is_rejected_without_network(self, api_mod, store, monkeypatch):
        """H-2：伪造 host（含内网/元数据/userinfo/带查询串）一律 4xx 且不发请求。"""
        calls = []

        class FakeLibrary:
            def __init__(self, *args, **kwargs):
                calls.append((args, kwargs))

            def list_libraries(self):
                return []

        monkeypatch.setattr(api_mod.emby, "EmbyLibrary", FakeLibrary)
        plugin = api_mod.AVHelper()
        plugin._enabled = True
        plugin._store = store
        plugin._emby_host = "http://jellyfin.example.test:8096"
        plugin._emby_apikey = KEY
        plugin._media_server_type = "jellyfin"
        bad_hosts = (
            "http://169.254.169.254",
            "http://jellyfin.example.test@evil.example:8096",
            "http://jellyfin.example.test:8096/?apikey=leak",
            "http://jellyfin.example.test:8096/#frag",
            "http://jellyfin.example.test:8096\nX-Injected: 1",
            "file:///etc/passwd",
            "http://127.0.0.1:3001/api/v1/plugin/AVHelper/bootstrap",
        )
        for host in bad_hosts:
            response = call(plugin.api_media_libraries(
                FakeRequest(method="POST", body={"host": host})))
            assert getattr(response, "status_code", None) == 400, host
            assert calls == [], host

    def test_query_apikey_is_ignored(self, api_mod, store, monkeypatch):
        """M-2：查询串里的 `apikey` 不再被读取（旧链接/反代日志里的密钥不会再生效）。"""
        seen = {}

        class FakeLibrary:
            def __init__(self, host="", apikey="", **kwargs):
                seen.update(host=host, apikey=apikey)
                self.server_type = "emby"

            def list_libraries(self):
                return []

        monkeypatch.setattr(api_mod.emby, "EmbyLibrary", FakeLibrary)
        plugin = api_mod.AVHelper()
        plugin._enabled = True
        plugin._store = store
        plugin._emby_host = "http://198.51.100.10:8096"
        plugin._emby_apikey = KEY
        result = call(plugin.api_media_libraries(
            FakeRequest(method="POST", query={"apikey": "from-query"}, body={})))
        assert result["success"] is True
        assert seen == {"host": "http://198.51.100.10:8096", "apikey": KEY}

    def test_endpoint_without_config_returns_message(self, api_mod, store, monkeypatch):
        monkeypatch.setattr(api_mod.emby, "mp_media_server_conf",
                            lambda preferred="auto": ("", "", ""))
        plugin = api_mod.AVHelper()
        plugin._enabled = True
        plugin._store = store
        plugin._emby_host = ""
        plugin._emby_apikey = ""
        result = call(plugin.api_media_libraries(FakeRequest(method="POST", body={})))
        assert result["success"] is False
        assert result["ready"] is False
        assert result["libraries"] == []
        assert "未配置" in result["message"]
