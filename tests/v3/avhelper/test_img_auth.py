"""`/img` 的准入闸门（M-4 方案 c）：`?emby=` 短期签名 + 每 IP 限流 + 全局并发上限。

三条判据，都对着**"这条匿名端点能被人怎么用"**写，不对着实现细节：

1. `imgsign`：签名覆盖 id + type + 过期时间，按 UTC 自然日分桶（同一天签出来完全一样），
   过期/改 id/改 type/乱码一律 False 且不抛异常；换宿主 `SECRET_KEY` 后旧签名全失效；
2. 端点：没签名 403（且**不**去媒体服务器取图）、签名对 200、过期/串号/串 type 403；
   限流排在 304 探针**之前**（否则 ETag 就成了"这张图存不存在"的无凭据预言机）；
3. 闸门的边界：每 IP 令牌桶 + 突发、超限 429 + `Retry-After`、并发槽只罩回源
   （磁盘缓存命中不占槽）、磁盘写入预算用满后照常回图但不落盘。
"""

import inspect
import json
import os
import urllib.error
import urllib.parse
from pathlib import Path

import pytest

from test_api_scrape import FakeRequest, _load_entry, img_req, signed, use_emby

PLUGIN_DIR = Path(__file__).resolve().parents[3] / "plugins.v3" / "avhelper"

JPEG = b"\xff\xd8\xff\xe0jpeg"


# ---------------------------------------------------------------------------
# 夹具
# ---------------------------------------------------------------------------


@pytest.fixture(scope="session")
def api_mod():
    """插件入口模块（与其它单测共用同一份 `avhelper_under_test`）。"""
    return _load_entry()


@pytest.fixture
def store(store_mod, tmp_path):
    """真 Store（临时库）。"""
    instance = store_mod.Store(db_path=tmp_path / "avhelper_img_auth.db")
    instance.init()
    return instance


@pytest.fixture
def plugin(api_mod, store):
    """不跑 `init_plugin()` 的插件实例（闸门走懒建默认值）。"""
    instance = api_mod.AVHelper()
    instance._enabled = True
    instance._proxy = ""
    instance._store = store
    instance._emby_host = ""
    instance._emby_apikey = ""
    instance._img_gate_obj = None
    return instance


@pytest.fixture
def imgproxy_mod(api_mod):
    """`imgproxy` 模块（与入口模块共用同一个副本）。"""
    return api_mod.imgproxy


@pytest.fixture(autouse=True)
def clean_state(api_mod):
    """签名密钥与磁盘写入预算是模块级状态：每条用例前后都清干净，避免串味。"""
    budget = api_mod.imgproxy._BUDGET
    saved = dict(budget)
    api_mod.imgsign.reset()
    try:
        yield
    finally:
        api_mod.imgsign.reset()
        budget.update(saved)


class _Resp:
    """`urllib` 响应对象的最小替身。"""

    def __init__(self, body: bytes, status: int = 200):
        self.body = body
        self.status = status

    def read(self, size: int = -1) -> bytes:
        return self.body if size is None or size < 0 else self.body[:size]

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


class _Client:
    """`request.client` 的最小替身（限流键来自它）。"""

    def __init__(self, host: str):
        self.host = host


def ip_req(ip: str, if_none_match: str = "") -> FakeRequest:
    """带来源 IP 的请求（`/img` 的限流就是按它分桶）。"""
    request = img_req(if_none_match)
    request.client = _Client(ip)
    return request


# ---------------------------------------------------------------------------
# A. 签名本身
# ---------------------------------------------------------------------------


class TestSignature:
    def test_same_day_is_stable_and_next_day_moves(self, api_mod):
        """同一自然日签出来的 `e`/`s` 完全一样 —— 浏览器缓存键就是 URL，变了就全量重下。"""
        sign = api_mod.imgsign
        day = 86400
        first = sign.params("12598", "Primary", now=day * 20000 + 10)
        second = sign.params("12598", "Primary", now=day * 20000 + day - 1)
        third = sign.params("12598", "Primary", now=day * 20001 + 10)
        assert first == second
        assert third[0] != first[0] and third[1] != first[1]
        # 过期时刻 = 当日日终 + 7 天：07:10 签出的 URL 至少还能用 7 天
        assert int(first[0]) == (20000 + 8) * day

    def test_valid_signature_verifies(self, api_mod):
        sign = api_mod.imgsign
        exp, sig = sign.params("12598", "Primary")
        assert sign.verify("12598", "Primary", exp, sig) is True
        assert sign.verify("12598", "Primary", int(exp), sig.upper()) is True

    def test_id_and_type_are_both_signed(self, api_mod):
        """签名覆盖 id + type：拿 A 的签名去取 B 的图（或换个 type）必须失败。"""
        sign = api_mod.imgsign
        exp, sig = sign.params("12598", "Primary")
        assert sign.verify("12599", "Primary", exp, sig) is False
        assert sign.verify("12598", "Backdrop/0", exp, sig) is False

    def test_expired_or_malformed_inputs_are_refused(self, api_mod):
        sign = api_mod.imgsign
        exp, sig = sign.params("12598", "Primary", now=86400 * 20000 + 10)
        later = 86400 * 20000 + 9 * 86400        # 过期之后
        assert sign.verify("12598", "Primary", exp, sig, now=later) is False
        assert sign.verify("12598", "Primary", exp, sig, now=int(exp)) is False  # 等于过期时刻也算过期
        for bad_exp, bad_sig in (("", ""), ("abc", sig), (exp, ""), (exp, "0" * 32),
                                 (exp, sig[:-1]), ("9" * 40, sig), (None, None)):
            assert sign.verify("12598", "Primary", bad_exp, bad_sig) is False, (bad_exp, bad_sig)

    def test_host_secret_key_rotation_invalidates_old_links(self, api_mod, monkeypatch):
        """密钥从宿主 `SECRET_KEY` 派生（`recipevault.digest("img")`）：换了密钥旧链接全失效。"""
        import types

        sign = api_mod.imgsign
        monkeypatch.setattr(api_mod.recipevault, "_settings",
                            lambda: types.SimpleNamespace(SECRET_KEY="host-secret-a"))
        sign.reset()
        exp, sig = sign.params("12598", "Primary")
        assert sign.verify("12598", "Primary", exp, sig) is True

        monkeypatch.setattr(api_mod.recipevault, "_settings",
                            lambda: types.SimpleNamespace(SECRET_KEY="host-secret-b"))
        sign.reset()
        assert sign.verify("12598", "Primary", exp, sig) is False

    def test_http_url_carries_signature_that_the_endpoint_accepts(
        self, plugin, api_mod, imgproxy_mod, monkeypatch,
    ):
        """后端生成的 `?emby=` 地址与端点校验必须同源：拿生成的 URL 直接打端点。"""
        seen = {}
        monkeypatch.setattr(
            imgproxy_mod, "emby_image",
            lambda host, apikey, item_id, img_type="Primary", server_type="emby":
            seen.update(item_id=item_id, img_type=img_type) or JPEG,
        )
        use_emby(plugin)
        address = plugin.emby_image_url("12598", "Backdrop/0")
        query = urllib.parse.parse_qs(urllib.parse.urlparse(address).query)
        assert plugin.api_img(
            img_req(),
            emby=query["emby"][0], type=query["type"][0],
            e=query["e"][0], s=query["s"][0],
        ).status_code == 200
        assert seen == {"item_id": "12598", "img_type": "Backdrop/0"}


# ---------------------------------------------------------------------------
# B. 端点的校验顺序
# ---------------------------------------------------------------------------


class TestEndpointSignature:
    def test_missing_signature_is_403_without_upstream_call(
        self, plugin, api_mod, imgproxy_mod, monkeypatch,
    ):
        calls = []
        monkeypatch.setattr(imgproxy_mod, "emby_image",
                            lambda *args, **kwargs: calls.append(args) or JPEG)
        use_emby(plugin)
        response = plugin.api_img(img_req(), emby="12598", type="Primary")
        assert response.status_code == 403
        assert calls == []

    def test_expired_or_foreign_signature_is_403(self, plugin, api_mod, imgproxy_mod, monkeypatch):
        monkeypatch.setattr(imgproxy_mod, "emby_image", lambda *args, **kwargs: JPEG)
        use_emby(plugin)
        sign = api_mod.imgsign
        stale_exp, stale_sig = sign.params("12598", "Primary", now=86400 * 20000 + 10)
        assert plugin.api_img(img_req(), emby="12598", type="Primary",
                              e=stale_exp, s=stale_sig).status_code == 403
        other_exp, other_sig = sign.params("99999", "Primary")
        assert plugin.api_img(img_req(), emby="12598", type="Primary",
                              e=other_exp, s=other_sig).status_code == 403
        # `?emby_person=` 走同一条分支，同样要签名
        assert plugin.api_img(img_req(), emby_person="10775").status_code == 403

    def test_bad_id_and_type_stay_404_before_signature(self, plugin, api_mod, imgproxy_mod, monkeypatch):
        """非法 id/type 仍是 404（不是 403）：保住既有语义，也不给「id 存在吗」的额外预言机。"""
        calls = []
        monkeypatch.setattr(imgproxy_mod, "emby_image",
                            lambda *args, **kwargs: calls.append(args) or JPEG)
        assert plugin.api_img(img_req(), emby="../../etc/passwd").status_code == 404
        assert plugin.api_img(img_req(), emby="12598", type="Whatever",
                              **signed(api_mod, "12598")).status_code == 404
        assert calls == []

    def test_signed_url_response_headers(self, plugin, api_mod, imgproxy_mod, monkeypatch):
        monkeypatch.setattr(imgproxy_mod, "emby_image", lambda *args, **kwargs: JPEG)
        use_emby(plugin)
        response = plugin.api_img(img_req(), emby="12598", type="Primary",
                                  **signed(api_mod, "12598"))
        assert response.status_code == 200
        assert response.headers.get("x-content-type-options") == "nosniff"
        again = plugin.api_img(img_req(if_none_match=response.headers["etag"]),
                               emby="12598", type="Primary", **signed(api_mod, "12598"))
        assert again.status_code == 304
        assert again.headers.get("x-content-type-options") == "nosniff"

    def test_url_branch_stays_anonymous_but_nosniff(self, plugin, imgproxy_mod, monkeypatch):
        monkeypatch.setattr(imgproxy_mod, "fetch", lambda url, proxy="": JPEG)
        response = plugin.api_img(img_req(), url="https://tp.spfcas.com/x.jpg")
        assert response.status_code == 200
        assert response.headers.get("x-content-type-options") == "nosniff"


# ---------------------------------------------------------------------------
# C. 限流与并发
# ---------------------------------------------------------------------------


class TestRateGate:
    def test_per_ip_bucket_returns_429_with_retry_after(self, plugin, imgproxy_mod, monkeypatch):
        monkeypatch.setattr(imgproxy_mod, "fetch", lambda url, proxy="": JPEG)
        gate = plugin.img_gate()
        gate.reconfigure(rate=1, concurrency=4)       # 突发 = 速率 × 6 秒 = 6 张
        allowed = [plugin.api_img(ip_req("203.0.113.9"), url="https://tp.spfcas.com/a.jpg").status_code
                   for _ in range(6)]
        assert allowed == [200] * 6
        blocked = plugin.api_img(ip_req("203.0.113.9"), url="https://tp.spfcas.com/a.jpg")
        assert blocked.status_code == 429
        assert int(blocked.headers.get("retry-after") or 0) >= 1
        assert blocked.headers.get("cache-control") == "no-store"
        # 换个来源不受影响（每 IP 独立）
        assert plugin.api_img(ip_req("203.0.113.10"),
                              url="https://tp.spfcas.com/a.jpg").status_code == 200

    def test_rate_limit_runs_before_the_etag_probe(self, plugin, api_mod, imgproxy_mod, monkeypatch):
        """被限的请求不许拿到 304：ETag 命中本身就是「这张图在缓存里」的信息。"""
        monkeypatch.setattr(imgproxy_mod, "emby_image", lambda *args, **kwargs: JPEG)
        use_emby(plugin)
        plugin.img_gate().reconfigure(rate=1, concurrency=4)
        etag = ""
        for _ in range(6):
            response = plugin.api_img(ip_req("203.0.113.7"), emby="12598", type="Primary",
                                      **signed(api_mod, "12598"))
            etag = str(response.headers.get("etag") or "")
        assert etag
        blocked = plugin.api_img(ip_req("203.0.113.7", if_none_match=etag), emby="12598",
                                 type="Primary", **signed(api_mod, "12598"))
        assert blocked.status_code == 429

    def test_concurrency_slot_only_covers_cache_miss(self, plugin, api_mod, imgproxy_mod, monkeypatch):
        """并发槽只罩回源：槽占满时「磁盘缓存命中」的图仍能 304（热路径不被回源拖住）。"""
        monkeypatch.setattr(imgproxy_mod, "emby_image", lambda *args, **kwargs: JPEG)
        use_emby(plugin)
        plugin.img_gate().reconfigure(rate=100, concurrency=2)
        # 先把一张图落到磁盘缓存（替身 `emby_image` 不写盘）
        path = imgproxy_mod.emby_cache_path("12598", "Primary")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as handle:
            handle.write(JPEG)
        etag = str(imgproxy_mod.cached_etag(emby_id="12598") or "")
        assert etag
        slots = [plugin.img_gate().slot() for _ in range(2)]
        assert all(entry.__enter__() is True for entry in slots)
        try:
            # 缓存已落地 → 走 304 分支，不占槽
            hit = plugin.api_img(ip_req("203.0.113.5", if_none_match=etag), emby="12598",
                                 type="Primary", **signed(api_mod, "12598"))
            assert hit.status_code == 304
            # 另一张没缓存的图 → 抢不到槽就 429（不排队等，别占住同步线程池）
            busy = plugin.api_img(ip_req("203.0.113.5"), emby="12600", type="Primary",
                                  **signed(api_mod, "12600"))
            assert busy.status_code == 429
        finally:
            for entry in slots:
                entry.__exit__(None, None, None)
        after = plugin.api_img(ip_req("203.0.113.5"), emby="12600", type="Primary",
                               **signed(api_mod, "12600"))
        assert after.status_code == 200
        assert "203.0.113.5" in plugin.img_gate()._buckets

    def test_gate_values_are_clamped(self, api_mod):
        """设置台填 0 / 乱码 / 超大值都夹回区间（不能填 0 就把限流关掉）。"""
        gate = api_mod.imgproxy.ImageGate(rate=0, concurrency=0)
        assert gate.rate == api_mod.imgproxy.IMG_RATE_DEFAULT
        assert gate.concurrency == api_mod.imgproxy.IMG_CONCURRENCY_DEFAULT
        gate.reconfigure(rate="abc", concurrency="999")
        assert gate.rate == api_mod.imgproxy.IMG_RATE_DEFAULT
        assert gate.concurrency == api_mod.imgproxy.IMG_CONCURRENCY_MAX
        gate.reconfigure(rate=1000, concurrency=1)
        assert gate.rate == api_mod.imgproxy.IMG_RATE_MAX and gate.concurrency == 1

    def test_forwarded_header_is_not_trusted(self, plugin):
        """`X-Forwarded-For` 可伪造 → 限流键只认直连对端（无对端就归到同一个桶）。"""
        request = img_req()
        request.headers = {"x-forwarded-for": "1.2.3.4"}
        assert plugin.api_img(request).status_code == 404      # 没有 url/emby：404，但限流键已取过
        assert list(plugin.img_gate()._buckets) == ["-"]


# ---------------------------------------------------------------------------
# D. 匿名写磁盘缓存的预算
# ---------------------------------------------------------------------------


class TestCacheWriteBudget:
    def test_budget_refuses_after_limit(self, api_mod, imgproxy_mod, monkeypatch):
        monkeypatch.setattr(imgproxy_mod, "IMG_CACHE_WRITE_BYTES_PER_HOUR", 100)
        imgproxy_mod._BUDGET.update(hour=-1, bytes=0)
        assert imgproxy_mod.cache_write_ok(60) is True
        assert imgproxy_mod.cache_write_ok(60) is False       # 60 + 60 > 100
        assert imgproxy_mod.cache_write_ok(40) is True        # 刚好用满
        assert imgproxy_mod.cache_write_ok(1) is False

    def test_fetch_skips_store_when_budget_is_used_up(self, api_mod, imgproxy_mod, sandbox_paths,
                                                    monkeypatch):
        writes = []
        monkeypatch.setattr(imgproxy_mod, "_store", lambda path, data: writes.append(len(data)))
        monkeypatch.setattr(imgproxy_mod, "cache_write_ok", lambda size: False)
        monkeypatch.setattr(imgproxy_mod, "_open", lambda *args, **kwargs: _Resp(JPEG))
        assert imgproxy_mod.fetch("https://tp.spfcas.com/budget.jpg") == JPEG
        assert writes == []

    def test_fetch_stores_when_budget_allows(self, api_mod, imgproxy_mod, sandbox_paths, monkeypatch):
        writes = []
        monkeypatch.setattr(imgproxy_mod, "_store", lambda path, data: writes.append(len(data)))
        monkeypatch.setattr(imgproxy_mod, "_open", lambda *args, **kwargs: _Resp(JPEG))
        assert imgproxy_mod.fetch("https://tp.spfcas.com/ok.jpg") == JPEG
        assert writes == [len(JPEG)]


# ---------------------------------------------------------------------------
# E. 路由表 / FastAPI 参数表
# ---------------------------------------------------------------------------


class TestRouteWiring:
    def test_img_route_is_still_the_only_anonymous_endpoint(self, plugin):
        routes = {route["path"]: route for route in plugin.get_api()}
        assert routes["/img"].get("allow_anonymous") is True
        assert sorted(p for p, r in routes.items() if r.get("allow_anonymous")) == ["/img"]

    def test_signature_params_are_declared_for_the_host(self, plugin):
        """`e`/`s` 必须出现在注册端点的签名里，宿主才会把它们解析成查询参数。"""
        endpoint = {route["path"]: route for route in plugin.get_api()}["/img"]["endpoint"]
        params = inspect.signature(endpoint).parameters
        for name in ("request", "url", "emby", "emby_person", "type", "e", "s"):
            assert name in params, name

    def test_form_exposes_the_two_gate_knobs(self, plugin, api_mod):
        """新增配置项必须同时出现在 `get_form()` 的表单与 model 里（不然存不住）。"""
        form, model = plugin.get_form()
        text = json.dumps(form, ensure_ascii=False)
        assert "img_rate_limit" in text and "img_concurrency" in text
        assert model["img_rate_limit"] == api_mod.imgproxy.IMG_RATE_DEFAULT
        assert model["img_concurrency"] == api_mod.imgproxy.IMG_CONCURRENCY_DEFAULT



# ---------------------------------------------------------------------------
# F. 取图失败的错误分档（1.1.7）
#
# 1.1.6 把所有取不到的图一律回 404，前端于是把「图床 TLS 瞬断」当成「这张图不存在」永久锁死
# （实测 11 张预览图里 4~5 张永远空着，单独重开灯箱又能出来）。现在的口径：
#   上游瞬断重试耗尽 → 502；上游真没有 / 白名单外 / 非法入参 → 404；签名过期 → 403。
# 三者都带 `Cache-Control: no-store`，前端据此决定重试还是放弃。
# ---------------------------------------------------------------------------

SAMPLE_URL = "https://tp.mllsh.com/rhe951l4q/samples/zn/ZN84d8_l_0.jpg"


class _AlwaysResets:
    """每次回源都抛连接瞬断（`tp.mllsh.com` 的实测形态），并记下打了几次。"""

    def __init__(self):
        self.calls = 0

    def __call__(self, *args, **kwargs):
        self.calls += 1
        raise ConnectionResetError(104, "Connection reset by peer")


class _Always404:
    """上游真 404（图床说这张没有）：不应重试。"""

    def __init__(self, url):
        self.url = url
        self.calls = 0

    def __call__(self, *args, **kwargs):
        self.calls += 1
        raise urllib.error.HTTPError(self.url, 404, "Not Found", {}, None)


class TestUpstreamErrorTier:
    def _no_backoff(self, imgproxy_mod, monkeypatch):
        monkeypatch.setattr(imgproxy_mod, "_retry_delay", lambda attempt, rand=None: 0)

    def test_upstream_exhausted_returns_502_no_store(self, plugin, imgproxy_mod, sandbox_paths,
                                                    monkeypatch):
        self._no_backoff(imgproxy_mod, monkeypatch)
        http = _AlwaysResets()
        monkeypatch.setattr(imgproxy_mod, "_open", http)
        response = plugin.api_img(ip_req("203.0.113.20"), url=SAMPLE_URL)
        assert http.calls == 1 + imgproxy_mod.UPSTREAM_RETRIES      # 首次 + 2 次重试
        assert response.status_code == 502
        assert response.headers.get("cache-control") == "no-store"
        assert response.headers.get("x-content-type-options") == "nosniff"

    def test_upstream_real_404_is_not_502(self, plugin, imgproxy_mod, sandbox_paths, monkeypatch):
        http = _Always404(SAMPLE_URL)
        monkeypatch.setattr(imgproxy_mod, "_open", http)
        response = plugin.api_img(ip_req("203.0.113.21"), url=SAMPLE_URL)
        assert http.calls == 1                                     # 上游 404 不重试
        assert response.status_code == 404
        assert response.headers.get("cache-control") == "no-store"

    def test_upstream_retry_can_recover(self, plugin, imgproxy_mod, sandbox_paths, monkeypatch):
        """第一次瞬断、第二次成功：端点在同一个请求里就把图回出去（前端根本看不到错误）。"""
        self._no_backoff(imgproxy_mod, monkeypatch)
        calls = []

        def flaky(*args, **kwargs):
            calls.append(1)
            if len(calls) == 1:
                raise OSError("UNEXPECTED_EOF_WHILE_READING")
            return _Resp(JPEG)

        monkeypatch.setattr(imgproxy_mod, "_open", flaky)
        response = plugin.api_img(ip_req("203.0.113.22"), url=SAMPLE_URL)
        assert len(calls) == 2
        assert response.status_code == 200
        assert response.body == JPEG

    def test_signature_403_and_bad_id_404_carry_no_store(self, plugin, api_mod, imgproxy_mod,
                                                         monkeypatch):
        monkeypatch.setattr(imgproxy_mod, "emby_image", lambda *args, **kwargs: JPEG)
        use_emby(plugin)
        stale_exp, stale_sig = api_mod.imgsign.params("12598", "Primary", now=86400 * 20000 + 10)
        expired = plugin.api_img(img_req(), emby="12598", type="Primary", e=stale_exp, s=stale_sig)
        assert expired.status_code == 403
        assert expired.headers.get("cache-control") == "no-store"
        assert plugin.api_img(img_req(), emby="../../etc/passwd").status_code == 404
        bad_id = plugin.api_img(img_req(), emby="../../etc/passwd")
        assert bad_id.headers.get("cache-control") == "no-store"
        assert bad_id.headers.get("x-content-type-options") == "nosniff"

    def test_url_branch_404_carries_no_store(self, plugin, imgproxy_mod, sandbox_paths,
                                             monkeypatch):
        monkeypatch.setattr(imgproxy_mod, "_open", _Always404(SAMPLE_URL))
        response = plugin.api_img(img_req(), url=SAMPLE_URL)
        assert response.status_code == 404
        assert response.headers.get("cache-control") == "no-store"

    def test_monkeypatched_fetch_still_reports_404(self, plugin, imgproxy_mod, sandbox_paths,
                                                   monkeypatch):
        """既有单测把 `fetch()` 整个换掉时，线程本地里不能残留上一条「瞬时失败」结论。"""
        imgproxy_mod._set_fetch_error(imgproxy_mod.FETCH_UPSTREAM_ERROR)
        monkeypatch.setattr(imgproxy_mod, "fetch", lambda url, proxy="": None)
        response = plugin.api_img(ip_req("203.0.113.23"), url=SAMPLE_URL)
        assert response.status_code == 404
