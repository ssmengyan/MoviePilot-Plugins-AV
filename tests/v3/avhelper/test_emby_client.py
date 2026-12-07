"""`EmbyClient` 轻量控制客户端与 Emby 番号/索引解析单测（全部用假 HTTP 层，绝不连真 Emby）。"""

import json

import pytest


class FakeReply:
    """一次假响应：状态码 + JSON 正文（或纯文本正文）。"""

    def __init__(self, status=200, payload=None, text=""):
        self.status_code = status
        self._payload = payload
        self.text = text if text else (json.dumps(payload) if payload is not None else "")

    def json(self):
        if self._payload is None:
            raise ValueError("no json")
        return self._payload


class FakeRequestUtils:
    """按 `(method, path-substring)` 路由的假 `RequestUtils`，记录每一次调用。"""

    def __init__(self, *args, **kwargs):
        self.timeout = kwargs.get("timeout")
        # M-3：`RequestUtils(...)` 的构造参数（主要是 `verify`）要能被用例读到
        self.verify = kwargs.get("verify")
        self.calls = []
        self.routes = {}
        self.hits = {}

    def on(self, method, path_part, reply):
        self.routes.setdefault((method.lower(), path_part), []).append(reply)
        self.hits.setdefault((method.lower(), path_part), 0)
        return self

    def get_res(self, url, params=None, **kwargs):
        return self._reply("get", url, params, kwargs)

    def post_res(self, url, data=None, params=None, **kwargs):
        return self._reply("post", url, params, kwargs, data=data)

    def delete_res(self, url, data=None, params=None, **kwargs):
        return self._reply("delete", url, params, kwargs, data=data)

    def _reply(self, method, url, params, kwargs, data=None):
        self.calls.append({
            "method": method,
            "url": url,
            "params": dict(params or {}),
            "data": data,
            "headers": dict(kwargs.get("headers") or {}),
            "json": kwargs.get("json"),
        })
        matches = sorted(
            (k for k in self.routes if k[0] == method and k[1] in url),
            key=lambda k: len(k[1]),
            reverse=True,
        )
        if not matches:
            return FakeReply(404, text="not routed")
        key = matches[0]
        replies = self.routes[key]
        nth = self.hits[key]
        self.hits[key] = nth + 1
        return replies[min(nth, len(replies) - 1)]


@pytest.fixture
def fake_http(emby_mod, monkeypatch):
    """装好假 HTTP 层，返回假实例。"""
    inst = FakeRequestUtils()

    def factory(*args, **kwargs):
        # 每次构造都把 kwargs 记下来（`verify` 就靠这条路断言）
        inst.verify = kwargs.get("verify")
        return inst

    monkeypatch.setattr(emby_mod, "RequestUtils", factory)
    return inst


@pytest.fixture
def boom_http(emby_mod, monkeypatch):
    """让底层每次请求都抛异常 —— 验「绝不抛异常」这条纪律。"""

    class Boom:
        def __init__(self, *args, **kwargs):
            pass

        def _raise(self, *args, **kwargs):
            raise RuntimeError("connection reset")

        get_res = post_res = delete_res = _raise

    monkeypatch.setattr(emby_mod, "RequestUtils", Boom)
    return Boom


def _client(emby_mod, host="http://emby.test:8096", apikey="KEY"):
    return emby_mod.EmbyClient(host, apikey)


class TestTlsVerification:
    """M-3：媒体服务器请求必须显式 `verify=True`。

    宿主 `RequestUtils` 的构造参数默认是 `verify=False`（MP v3 源码），不写就是关 TLS 校验；
    这里的假 HTTP 层把 kwargs 记下来，盯住两处调用点（读写两侧）都不会退回去。
    """

    def test_library_reader_requests_with_verify(self, emby_mod, fake_http):
        lib = emby_mod.EmbyLibrary("http://emby.test:8096", "KEY", server_type="emby")
        fake_http.on("get", "/emby/Library/VirtualFolders", FakeReply(200, payload=[
            {"ItemId": "11311", "Name": "JAV", "CollectionType": "movies",
             "Locations": ["/media/9kg/avi"]},
        ]))
        rows = lib.list_libraries()
        assert [row["name"] for row in rows] == ["JAV"]
        assert fake_http.verify is True

    def test_write_client_requests_with_verify(self, emby_mod, fake_http):
        client = _client(emby_mod)
        fake_http.on("post", "/emby/Library/Refresh", FakeReply(204))
        assert client.refresh_library() is True
        assert fake_http.verify is True


class TestLogScrubbing:
    """M-2：进日志的异常文本里的 `apikey=` / `token=` / `X-Emby-Token:` 一律抹成 `***`。"""

    def test_query_and_header_forms_are_redacted(self, emby_mod):
        text = emby_mod._scrub(
            'HTTP 401 for url: http://emby/Items?apikey=SECRETKEY&api_key=OTHER '
            'headers {"X-Emby-Token": "TOPSECRET"} Authorization: MediaBrowser Token="abc"'
        )
        for leaked in ("SECRETKEY", "OTHER", "TOPSECRET", "abc"):
            assert leaked not in text, leaked
        assert "apikey=***" in text and "X-Emby-Token\": \"***" in text

    def test_plain_text_is_untouched(self, emby_mod):
        assert emby_mod._scrub("connection reset by peer") == "connection reset by peer"


class TestEmbyClientRefreshItem:
    """`EmbyClient.refresh_item()`：通知 Emby 重刷条目元数据与图片。"""

    def test_refresh_item_success_and_query_params(self, emby_mod, fake_http):
        c = _client(emby_mod)
        fake_http.on("post", "/emby/Items/12598/Refresh", FakeReply(204))
        ok, err = c.refresh_item("12598")
        assert (ok, err) == (True, "")
        assert len(fake_http.calls) == 1
        call = fake_http.calls[0]
        assert call["url"] == "http://emby.test:8096/emby/Items/12598/Refresh"
        assert call["headers"]["X-Emby-Token"] == "KEY"
        assert call["params"] == {
            "Recursive": "true",
            "MetadataRefreshMode": "FullRefresh",
            "ImageRefreshMode": "FullRefresh",
            "ReplaceAllMetadata": "false",
            "ReplaceAllImages": "false",
        }

    def test_refresh_item_replace_true(self, emby_mod, fake_http):
        c = _client(emby_mod)
        fake_http.on("post", "/emby/Items/99/Refresh", FakeReply(200))
        ok, err = c.refresh_item(" 99 ", replace=True)
        assert (ok, err) == (True, "")
        params = fake_http.calls[0]["params"]
        assert params["ReplaceAllMetadata"] == "true"
        assert params["ReplaceAllImages"] == "true"

    def test_refresh_item_rejects_empty_id_and_unconfigured_client(self, emby_mod, fake_http):
        c = _client(emby_mod)
        ok, err = c.refresh_item("   ")
        assert ok is False and "item_id" in err
        assert not fake_http.calls

        unconfigured = _client(emby_mod, host="", apikey="")
        ok2, err2 = unconfigured.refresh_item("12598")
        assert ok2 is False and "未配置" in err2
        assert not fake_http.calls

    def test_refresh_item_http_error_and_exception(self, emby_mod, fake_http, boom_http):
        c = _client(emby_mod)
        fake_http.on("post", "/emby/Items/12598/Refresh", FakeReply(500, text="boom\nerror"))
        # fake_http was overwritten by boom_http fixture order; test fake_http first separately
        ok, err = c.refresh_item("12598")
        assert ok is False and "请求未发出" in err

    def test_refresh_item_http_status_error(self, emby_mod, fake_http):
        c = _client(emby_mod)
        fake_http.on("post", "/emby/Items/12598/Refresh", FakeReply(404, text="not found"))
        ok, err = c.refresh_item("12598")
        assert ok is False and "HTTP 404" in err and "not found" in err


class TestDisplayNumberNormalisation:
    """`display_number` 的数字段先 int 再补零。"""

    @pytest.mark.parametrize("text,display,key", [
        ("ipzz00586_1_4K.mp4", "IPZZ-586", "IPZZ586"),
        ("IPZZ-00586.mp4", "IPZZ-586", "IPZZ586"),
        ("MIDV-0946.mp4", "MIDV-946", "MIDV946"),
        ("MIDV-0946", "MIDV-946", "MIDV946"),
        ("CAWB-040.mp4", "CAWB-040", "CAWB40"),
        ("SSIS-001.mp4", "SSIS-001", "SSIS1"),
    ])
    def test_extra_leading_zeros_dropped(self, emby_mod, text, display, key):
        parsed = emby_mod.parse_av_number(text)
        assert (parsed.display_number, parsed.norm_key) == (display, key)

    def test_three_digit_padding_still_works(self, emby_mod):
        assert emby_mod.parse_av_number("SSIS-01.mp4").display_number == "SSIS-001"
        assert emby_mod.parse_av_number("SSIS-1.mp4").matched is False


class TestProviderIdsCaseInsensitive:
    """`_item_keys()` 取 `ProviderIds` 必须大小写不敏感。"""

    @staticmethod
    def _item(provider_ids):
        return {
            "Id": "12292",
            "Name": "",
            "Path": "/Media/9kg/avi/zzz.mp4",
            "ProviderIds": provider_ids,
        }

    @pytest.mark.parametrize("spelling", ["MetaTube", "metatube", "METATUBE", "Metatube"])
    def test_any_spelling_yields_the_key(self, emby_mod, spelling):
        keys = emby_mod._item_keys(self._item({spelling: "JavBus:CAWD-989"}))
        assert "CAWD989" in keys, keys

    def test_lower_and_upper_agree(self, emby_mod):
        low = emby_mod._item_keys(self._item({"metatube": "JavBus:CAWD-989"}))
        up = emby_mod._item_keys(self._item({"MetaTube": "JavBus:CAWD-989"}))
        assert low == up

    @pytest.mark.parametrize("spelling", ["JavDB", "javdb", "JAVDB"])
    def test_javdb_provider_also_read(self, emby_mod, spelling):
        keys = emby_mod._item_keys(self._item({spelling: "javdb:abc123"}))
        assert "ABC123" in keys, keys

    def test_missing_or_null_provider_ids_is_harmless(self, emby_mod):
        assert emby_mod._item_keys(self._item(None))
        assert emby_mod._item_keys({"Id": "1", "Name": "", "Path": "/x/y.mp4"})


class TestNameWithTrailingText:
    """「番号在前、后面挂内容」→ `matched=False` 是预期行为。"""

    @pytest.mark.parametrize("text", [
        "IPZZ-912 某部片",
        "SNOS-380 中文翻译标题在这里",
        "IPZZ-912 完全不是番号的一段中文标题",
    ])
    def test_trailing_content_is_not_matched(self, emby_mod, text):
        parsed = emby_mod.parse_av_number(text)
        assert parsed.matched is False
        assert parsed.display_number == "" and parsed.norm_key == ""

    def test_pure_version_suffix_still_matches(self, emby_mod):
        assert emby_mod.parse_av_number("MIDV-946 中字").matched is True


class TestBareDigitsAreNotNumbers:
    """纯数字串绝不许被当番号。"""

    @pytest.mark.parametrize("text", ["12598", "11311", "007", "2026", "12345678",
                                      "0", "99999999999"])
    def test_pure_digits_rejected(self, emby_mod, text):
        parsed = emby_mod.parse_av_number(text)
        assert parsed.matched is False
        assert parsed.display_number == "" and parsed.norm_key == ""

    @pytest.mark.parametrize("text,display,key", [
        ("SSIS-001", "SSIS-001", "SSIS1"),
        ("FC2-PPV-1234567", "FC2-PPV-1234567", "FC2PPV1234567"),
        ("CAWB-040", "CAWB-040", "CAWB40"),
        ("1PONDO123", "1PONDO-123", "1PONDO123"),
    ])
    def test_real_numbers_still_match(self, emby_mod, text, display, key):
        parsed = emby_mod.parse_av_number(text)
        assert (parsed.display_number, parsed.norm_key) == (display, key)

    def test_domain_watermark_fragment_rejected(self, emby_mod):
        assert emby_mod.parse_av_number("hhd800").matched is False
        assert emby_mod.parse_av_number("hhd800.com@MIDV-946.mp4").norm_key == "MIDV946"

    def test_canon_key_still_never_empty(self, emby_mod):
        assert emby_mod.canon_key("12598") == "12598"
        assert emby_mod.canon_key("12598") == emby_mod.norm_key("12598")
