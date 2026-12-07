"""加载性能（阶段五 05）的门禁：`/bootstrap` 体积统计与 `/img` 协商缓存。

三组判据，全部对着**实测瓶颈**写，不测实现细节：

1. `cache.cache_size()` 的 Stale-While-Revalidate：首屏热路径不碰磁盘、过期时先回旧值再后台
   单飞重算、`force=True` 仍同步重算（手动清缓存后回执里的体积必须是清理之后的数）；
2. `imgproxy.cached_etag()`：只靠一次 `os.stat()` 给出稳定 ETag，不读图片字节；
3. `api_img`：`If-None-Match` 命中磁盘缓存时直接 304（0 字节读取、0 次 SHA1），
   外网 URL 图下发 `max-age=86400`、媒体库原图保持 `no-cache` 且 `forget_emby()` 后
   ETag 立刻变化（绝不把旧图当成新的）。
"""

import os
import threading
import time
from pathlib import Path

import pytest

from test_api_scrape import FakeRequest, _load_entry, signed

PLUGIN_DIR = Path(__file__).resolve().parents[3] / "plugins.v3" / "avhelper"


# ---------------------------------------------------------------------------
# 夹具
# ---------------------------------------------------------------------------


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
    """不跑 `init_plugin()` 的插件实例（体积缓存回到冷启动态）。"""
    instance = api_mod.AVHelper()
    instance._enabled = True
    instance._proxy = ""
    instance._store = store
    instance._emby_host = ""
    instance._emby_apikey = ""
    instance._cache_size_cache = (0.0, 0)
    return instance


@pytest.fixture(autouse=True)
def clean_flight(api_mod):
    """单飞登记表是模块级的：每条用例前后都清干净，避免串味。"""
    table = api_mod.cache._CACHE_SIZE_SCANNING
    table.clear()
    try:
        yield
    finally:
        table.clear()


def wait_until(predicate, timeout=3.0):
    """等一个条件成立（后台线程是异步的，用轮询代替 sleep 固定值）。"""
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return True
        time.sleep(0.01)
    return False


def img_req(if_none_match: str = "") -> FakeRequest:
    request = FakeRequest(method="GET")
    request.headers = {"if-none-match": if_none_match} if if_none_match else {}
    return request


# ---------------------------------------------------------------------------
# A. `cache_size()`：热路径不阻塞
# ---------------------------------------------------------------------------


class TestCacheSizeStaleWhileRevalidate:
    def test_cold_read_returns_immediately_and_scans_in_background(
        self, api_mod, plugin, sandbox_paths,
    ):
        """冷启动（`stamp == 0`）不阻塞 `/bootstrap`：先回 0，后台单飞算出精确体积。"""
        (sandbox_paths / "images").mkdir(parents=True, exist_ok=True)
        (sandbox_paths / "images" / "cover.jpg").write_bytes(b"x" * 4096)

        cache = api_mod.cache
        seen = []
        real_scan = cache.scan_cache_size

        def slow_scan():
            seen.append(threading.current_thread().name)
            time.sleep(0.2)                     # 模拟数千个文件的 rglob + stat
            return real_scan()

        api_mod.cache.scan_cache_size = slow_scan
        try:
            started = time.monotonic()
            first = cache.cache_size(plugin)
            elapsed = time.monotonic() - started
            assert first == 0, "冷启动应立刻回占位值，而不是等扫描"
            assert elapsed < 0.1, f"冷读被磁盘扫描拖住了：{elapsed:.2f}s"
            # 后台线程真的跑起来了，并把精确体积写回内存缓存
            assert wait_until(lambda: plugin._cache_size_cache[1] > 0), "后台扫描没有回写体积"
            assert seen and seen[0].startswith("avhelper-cache-size")
        finally:
            api_mod.cache.scan_cache_size = real_scan

    def test_expired_cache_returns_stale_value_and_refreshes_in_background(
        self, api_mod, plugin, sandbox_paths,
    ):
        """已过期：立刻回上次的值（stale），后台重算；不会让用户对着轮询等磁盘。"""
        cache = api_mod.cache
        plugin._cache_size_cache = (time.time() - cache.CACHE_SIZE_TTL - 5, 12345)
        scanned = []

        def fake_scan():
            scanned.append(1)
            return 777

        original = cache.scan_cache_size
        api_mod.cache.scan_cache_size = fake_scan
        try:
            value = cache.cache_size(plugin)
            assert value == 12345, "过期时也必须先回旧值（SWR）"
            assert wait_until(lambda: plugin._cache_size_cache[1] == 777), "后台没有重算"
            assert len(scanned) == 1
        finally:
            api_mod.cache.scan_cache_size = original

    def test_single_flight_starts_only_one_scan(self, api_mod, plugin, sandbox_paths):
        """同一实例连拍多次（轮询一拍一次）也只允许一个扫描在飞。"""
        cache = api_mod.cache
        scanned = []
        gate = threading.Event()

        def fake_scan():
            scanned.append(1)
            gate.wait(2.0)
            return 1

        original = cache.scan_cache_size
        api_mod.cache.scan_cache_size = fake_scan
        try:
            plugin._cache_size_cache = (0.0, 0)
            for _ in range(8):
                assert cache.cache_size(plugin) == 0
            gate.set()
            assert wait_until(lambda: not cache._CACHE_SIZE_SCANNING)
            assert len(scanned) == 1, f"单飞失效，起了 {len(scanned)} 个扫描"
        finally:
            api_mod.cache.scan_cache_size = original
            gate.set()

    def test_force_recomputes_synchronously(self, api_mod, plugin, sandbox_paths):
        """`force=True`（手动清缓存后 / 预热 / 单测）必须当场给出新体积。"""
        (sandbox_paths / "images").mkdir(parents=True, exist_ok=True)
        (sandbox_paths / "images" / "a.jpg").write_bytes(b"a" * 1000)
        (sandbox_paths / "images" / "b.jpg").write_bytes(b"b" * 2000)
        plugin._cache_size_cache = (time.time(), 999999)      # 故意留一个错的旧值
        total = api_mod.cache.cache_size(plugin, force=True)
        assert total == 3000, f"force=True 没有同步重算：{total}"
        assert plugin._cache_size_cache[1] == 3000

    def test_fresh_value_hits_memory_without_scanning(self, api_mod, plugin, sandbox_paths):
        """未过期时直接命中内存：连扫描函数都不该被调用。"""
        cache = api_mod.cache
        plugin._cache_size_cache = (time.time(), 4321)

        def boom():
            raise AssertionError("未过期却扫了磁盘")

        original = cache.scan_cache_size
        api_mod.cache.scan_cache_size = boom
        try:
            assert cache.cache_size(plugin) == 4321
            assert cache.cache_size(plugin, force=False) == 4321
        finally:
            api_mod.cache.scan_cache_size = original

    def test_forget_returns_to_cold_state(self, api_mod, plugin):
        """`cache_size_forget()` 之后回到冷启动态（下一拍先回 0、后台再算）。"""
        plugin._cache_size_cache = (time.time(), 555)
        api_mod.cache.cache_size_forget(plugin)
        assert plugin._cache_size_cache == (0.0, 0)


# ---------------------------------------------------------------------------
# B. 磁盘缓存 ETag 探针：只 stat、不读字节
# ---------------------------------------------------------------------------


class TestCachedEtag:
    def test_etag_derives_from_stat_only(self, api_mod, imgproxy_mod, sandbox_paths):
        """ETag 由 `(st_size, st_mtime_ns)` 拼出，且带双引号（合法 ETag 形状）。"""
        path = imgproxy_mod.emby_cache_path("12598", "Primary")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as handle:
            handle.write(b"\xff\xd8\xff\xe0payload")
        info = os.stat(path)
        etag = imgproxy_mod.cached_etag(emby_id="12598", img_type="Primary")
        assert etag == '"s%x-%x"' % (info.st_size, info.st_mtime_ns)
        assert etag.startswith('"') and etag.endswith('"')

    def test_missing_file_has_no_etag(self, imgproxy_mod, sandbox_paths):
        assert imgproxy_mod.cached_etag(emby_id="404404") is None
        assert imgproxy_mod.cached_etag(url="https://tp.spfcas.com/none.jpg") is None
        assert imgproxy_mod.cached_etag() is None

    def test_invalid_image_type_has_no_etag(self, imgproxy_mod, sandbox_paths):
        """非法类型不拼缓存键（与 `forget_emby()` 同一套白名单口径）。"""
        assert imgproxy_mod.cached_etag(emby_id="12598", img_type="../../x") is None

    def test_etag_changes_after_forget(self, imgproxy_mod, sandbox_paths):
        """删掉缓存文件后 ETag 消失；重写（原子替换）之后必然是新值。"""
        path = imgproxy_mod.emby_cache_path("777", "Primary")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as handle:
            handle.write(b"first")
        first = imgproxy_mod.cached_etag(emby_id="777")
        assert imgproxy_mod.forget_emby("777") is True
        assert imgproxy_mod.cached_etag(emby_id="777") is None
        time.sleep(0.01)
        imgproxy_mod._store(path, b"second-longer")
        assert imgproxy_mod.cached_etag(emby_id="777") != first


@pytest.fixture(scope="session")
def imgproxy_mod(api_mod):
    """`imgproxy` 模块（与入口模块共用同一个副本）。"""
    return api_mod.imgproxy


# ---------------------------------------------------------------------------
# C. `api_img`：304 不读盘 + 分级 Cache-Control
# ---------------------------------------------------------------------------


class TestImageProxyConditional:
    def test_disk_etag_hit_returns_304_without_reading_bytes(
        self, plugin, api_mod, imgproxy_mod, sandbox_paths, monkeypatch,
    ):
        """命中磁盘缓存 → 304，且**不读文件内容、不算 SHA1、不回源**。"""
        path = imgproxy_mod.emby_cache_path("12598", "Primary")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as handle:
            handle.write(b"\xff\xd8\xff\xe0cached")
        etag = imgproxy_mod.cached_etag(emby_id="12598")

        def boom(*args, **kwargs):
            raise AssertionError("命中磁盘 ETag 后不该再回源取图")

        monkeypatch.setattr(imgproxy_mod, "emby_image", boom)
        monkeypatch.setattr(imgproxy_mod, "fetch", boom)
        # 读字节的通道全部堵死：任何 open() 都算失败（写缓存走 `_store`，这条路径不该碰）
        opened = []
        real_open = open

        def tracking_open(file, *args, **kwargs):
            opened.append(str(file))
            return real_open(file, *args, **kwargs)

        monkeypatch.setattr("builtins.open", tracking_open)

        use_emby(plugin)
        response = plugin.api_img(img_req(if_none_match=etag), emby="12598", type="Primary",
                                  **signed(api_mod, "12598"))
        assert response.status_code == 304
        assert response.body in (b"", None)
        assert response.headers.get("etag") == etag
        assert opened == [], f"304 路径仍然读了文件：{opened}"

    def test_url_image_is_cached_for_a_day(self, plugin, api_mod, imgproxy_mod, sandbox_paths, monkeypatch):
        """外网 URL 图内容不可变 → 24 小时浏览器本地直取（切栏 0 请求）。"""
        monkeypatch.setattr(imgproxy_mod, "fetch", lambda url, proxy="": b"\xff\xd8\xff\xe0jpeg")
        response = plugin.api_img(img_req(), url="https://tp.spfcas.com/x.jpg")
        assert response.status_code == 200
        assert response.headers.get("cache-control") == "public, max-age=86400"
        assert str(response.headers.get("etag") or "").startswith('"')

    def test_emby_image_stays_revalidated(self, plugin, api_mod, imgproxy_mod, sandbox_paths, monkeypatch):
        """媒体库原图会被「重刷元数据」换掉 → 保持 no-cache + stat ETag 协商。"""
        monkeypatch.setattr(
            imgproxy_mod, "emby_image",
            lambda host, apikey, item_id, img_type="Primary", server_type="emby":
            b"\xff\xd8\xff\xe0emby",
        )
        use_emby(plugin)
        response = plugin.api_img(img_req(), emby="12598", type="Primary",
                                  **signed(api_mod, "12598"))
        assert response.status_code == 200
        assert response.headers.get("cache-control") == "public, no-cache"
        etag = str(response.headers.get("etag") or "")
        assert etag

        # 协商：同一个 ETag 再来一次 → 304
        again = plugin.api_img(img_req(if_none_match=etag), emby="12598", type="Primary",
                               **signed(api_mod, "12598"))
        assert again.status_code == 304

        # 重刷元数据 → `forget_emby()` 删缓存 → 旧 ETag 绝不能换来 304（否则界面一直是旧封面）
        assert imgproxy_mod.forget_emby("12598") is True
        monkeypatch.setattr(
            imgproxy_mod, "emby_image",
            lambda host, apikey, item_id, img_type="Primary", server_type="emby":
            b"\xff\xd8\xff\xe0new-cover-bytes",
        )
        fresh = plugin.api_img(img_req(if_none_match=etag), emby="12598", type="Primary",
                               **signed(api_mod, "12598"))
        assert fresh.status_code == 200, "换图后仍回了旧 304（缓存陈旧）"
        assert str(fresh.headers.get("etag") or "") != etag

    def test_weak_and_listed_etags_are_understood(
        self, plugin, api_mod, imgproxy_mod, sandbox_paths, monkeypatch,
    ):
        """浏览器可能发 `W/"…"` 或逗号列表：都要认，否则 304 永远命中不了。"""
        monkeypatch.setattr(imgproxy_mod, "fetch", lambda url, proxy="": b"\xff\xd8\xff\xe0jpeg")
        first = plugin.api_img(img_req(), url="https://tp.spfcas.com/w.jpg")
        etag = str(first.headers.get("etag") or "")
        weak = plugin.api_img(img_req(if_none_match=f'W/{etag}'), url="https://tp.spfcas.com/w.jpg")
        assert weak.status_code == 304
        listed = plugin.api_img(
            img_req(if_none_match=f'"nope", {etag}'), url="https://tp.spfcas.com/w.jpg",
        )
        assert listed.status_code == 304
        mismatch = plugin.api_img(img_req(if_none_match='"nope"'), url="https://tp.spfcas.com/w.jpg")
        assert mismatch.status_code == 200


def use_emby(plugin, host="http://media.invalid:8096", apikey="fake-apikey"):
    """给插件配上媒体服务器（不真连）。"""
    plugin._emby_host = host
    plugin._emby_apikey = apikey
    plugin._emby_client = None
    plugin._emby_client_sig = None
    return plugin


class TestManualCachePurgeAndDetailMismatch:
    def test_manual_cache_clean_purges_images_and_json_while_keeping_db_and_bin(
        self, api_mod, plugin, sandbox_paths,
    ):
        """手动清理缓存必须真实清掉图片与 JSON（即使未超容量上限），但严格保留库/备份/二进制。"""
        img_dir = sandbox_paths / "images"
        meta_dir = sandbox_paths / "meta"
        bin_dir = sandbox_paths / "bin"
        img_dir.mkdir(parents=True, exist_ok=True)
        meta_dir.mkdir(parents=True, exist_ok=True)
        bin_dir.mkdir(parents=True, exist_ok=True)

        img = img_dir / "poster.jpg"
        img.write_bytes(b"a" * 8192)
        meta = meta_dir / "cached.json"
        meta.write_text('{"number":"ITEM-001"}', encoding="utf-8")
        db_file = meta_dir / "avhelper.db"
        db_file.write_bytes(b"SQLite" * 10)
        backup = meta_dir / "avhelper.db.pre-migrate-v1-20261203.bak"
        backup.write_bytes(b"backup")
        binary = bin_dir / "javdb"
        binary.write_bytes(b"bin")
        plugin.store.cache_put("detail:ITEM-001", str(meta), 3600)
        plugin._cache_max_gb = 3.0

        res = plugin.api_cache_clean()
        assert res["success"] is True
        assert res["freed"] >= 8192
        assert not img.exists()
        assert not meta.exists()
        assert db_file.exists()
        assert backup.exists()
        assert binary.exists()
        assert plugin.store.cache_all() == []

    def test_detail_pair_heals_poisoned_cache_and_replaces_it(
        self, api_mod, plugin, sandbox_paths,
    ):
        """命中历史串片缓存时自动作废并重抓正确条目。"""
        calls = []

        class _StubClient:
            def detail(self, number, mid="", with_magnets=False):
                calls.append((number, mid, with_magnets))
                return {"number": number, "title": f"title-{number}", "magnets": []}

            def last_error(self, key):
                return ""

        plugin._client = _StubClient()
        plugin._cache_write("detail:ITEM-002", {"number": "ITEM-001", "title": "wrong"}, 3600)

        detail, _ = plugin._detail_pair("ITEM-002")
        assert detail is not None
        assert detail["number"] == "ITEM-002"
        assert calls == [("ITEM-002", "", True)]
        reloaded = plugin._cache_read("detail:ITEM-002", 3600)
        assert reloaded and reloaded["number"] == "ITEM-002"

    def test_client_detail_retries_without_mid_when_mid_returns_other_number(
        self, api_mod,
    ):
        """JavdbClient.detail 带 mid 返回别的番号时，自动丢弃 mid 改按 number 重抓。"""
        cli = api_mod.JavdbClient(bin_path="javdb")
        seen = []

        def fake_run(key, args, force=False, timeout=None):
            seen.append(list(args))
            if "--id" in args:
                return {"number": "ITEM-001", "title": "wrong-by-id"}
            return {"number": "ITEM-002", "title": "right-by-number"}

        cli._run = fake_run  # type: ignore[method-assign]
        res = cli.detail("ITEM-002", mid="stale-id-of-001", with_magnets=True)
        assert res is not None
        assert res["number"] == "ITEM-002"
        assert seen == [
            ["detail", "--id", "stale-id-of-001", "--magnets"],
            ["detail", "ITEM-002", "--magnets"],
        ]
