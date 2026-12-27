import base64
import json
import socket
import sys
from contextlib import contextmanager, nullcontext
from io import BytesIO
from types import SimpleNamespace
from zipfile import ZipFile

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from urllib3.response import HTTPResponse

from test_api_scrape import _load_entry


SRT = b"1\r\n00:00:01,000 --> 00:00:02,000\r\nLocal test line.\r\n"
SEARCH = b"""
<table class="table sub-table"><tbody>
  <tr><td><a href="subs/123/ABC-123.1.zh.html">ABC-123.1.zh</a></td>
      <td><span class="sub-table__metric-value">72 KB</span></td></tr>
  <tr><td><a href="subs/123/ABC-123.1.zh.html">duplicate</a></td></tr>
  <tr><td><a href="subs/124/ABC-123-extra.html">ABC-123 extra</a></td></tr>
  <tr><td><a href="subs/123/ABC-1234.html">ABC-1234</a></td></tr>
  <tr><td><a href="https://example.org/subs/123/ABC-123.html">ABC-123</a></td></tr>
</tbody></table>
"""
DETAIL = b"""
<div class="sub-single">
  <button id="zh-CN" onclick="translate_from_server_folder()">Translate</button>
</div>
<div class="sub-single">
  <a id="download_zh-TW" href="/subs/456/ABC-123%2B.zh-zh-TW.srt">Download</a>
</div>
"""


@pytest.fixture
def provider():
    return _load_entry().subtitles.PROVIDERS["subtitlecat"]


@pytest.fixture
def limiter():
    return _limiter(_load_entry())


@pytest.mark.parametrize(("url", "normalized", "message"), [
    ("  https://字幕.example:443/搜索/{number}?q={number}&filter=a%2Bb  ",
     "https://xn--p8so3e.example/%E6%90%9C%E7%B4%A2/{number}?q={number}&filter=a%2Bb", ""),
    ("https://sub..example/?q={number}", "", "域名"),
    ("https://-sub.example/?q={number}", "", "域名"),
    ("https://{number}.example/", "", "域名"),
    ("https://subs.example:8443/?q={number}", "", "HTTPS"),
    ("http://subs.example/?q={number}", "", "HTTPS"),
    ("https://user:pass@subs.example/?q={number}", "", "HTTPS"),  # sensitive-ok: reject URL userinfo
    ("https://subs.example/#q={number}", "", "HTTPS"),
    ("https://subs.example/?q=sample", "", "{number}"),
    ("https://subs.example/?q={number}&text=" + "中" * 180, "", "1500"),
])
def test_validate_json_source_address_uses_config_rules(monkeypatch, url, normalized, message):
    entry = _load_entry()
    plugin = entry.AVHelper()
    plugin.chain = None
    plugin._limiter = _limiter(entry)
    route = next(route for route in plugin.get_api() if route["path"] == "/subtitles/validate-source")
    app = FastAPI()
    app.add_api_route(route["path"], route["endpoint"], methods=route["methods"])

    def unexpected_network(*args, **kwargs):
        pytest.fail("Address validation should not resolve or visit the host")

    monkeypatch.setattr(entry.subtitles.subtitlejson, "public_addresses", unexpected_network)
    result = TestClient(app).post(route["path"], json={"searchUrl": url}).json()
    source = entry.subtitles.subtitlejson.config({
        "type": "json-0123456789abcdef", "name": "Fixture", "searchUrl": url, "fields": "",
    })
    if normalized:
        assert result == {"success": True, "data": {"searchUrl": normalized}}
        assert source["searchUrl"] == normalized
    else:
        assert result["success"] is False and message in result["message"]
        assert source is None


@pytest.mark.parametrize(("label", "code"), [
    ("en-US", "en"), ("en-GB", "en"), ("ja-JP", "ja"), ("ko_KR", "ko"),
    ("zh-Hans-CN", "zh-CN"), ("zh-Hant-CN", "zh-TW"), ("zh-Hant-HK", "zh-TW"),
    ("zh-SG", "zh-CN"), ("zh-HK", "zh-TW"), ("zh", "zh"), ("zh-US", "zh"),
    ("English", "en"), ("fr-CA", "und"), ("en-custom-text", "und"),
])
def test_json_source_filters_regional_language_codes(monkeypatch, label, code):
    provider = _load_entry().subtitles.subtitlejson
    source = provider.config({
        "type": "json-0123456789abcdef", "name": "Fixture",
        "searchUrl": "https://subs.example/api?q={number}", "fields": "",
    })
    rows = [{"title": "ABC-123", "language": label, "downloadUrl": "/ABC-123.srt"}]
    monkeypatch.setattr(provider, "_read", lambda *args: (json.dumps(rows).encode(), ""))
    selected = ["zh-CN"] if code == "zh" else ["en"] if code == "und" else [code]
    candidates = provider.search("ABC-123", source, selected)["candidates"]
    if code == "und":
        assert not candidates
        candidates = provider.search("ABC-123", source, [])["candidates"]
    subtitle, = candidates[0]["languages"]
    assert subtitle["code"] == code


def test_search_and_download_through_registered_routes(provider, monkeypatch):
    entry = _load_entry()
    plugin = entry.AVHelper()
    plugin.chain = None
    plugin._limiter = _limiter(entry)
    plugin._proxy = "http://localhost:8888"

    def fake_fetch(path, *, proxy, max_size, limiter, params=None):
        assert limiter is plugin.limiter
        assert proxy == plugin._proxy
        if path == "/index.php":
            assert params == {"search": "abc123"}
            return SEARCH
        if path == "/subs/123/ABC-123.1.zh.html":
            return DETAIL
        if path == "/subs/124/ABC-123-extra.html":
            raise provider.SubtitleCatError("test timeout")
        if path == "/subs/456/ABC-123%2B.zh-zh-TW.srt":
            assert max_size == provider.MAX_SRT
            return SRT
        pytest.fail(f"Unexpected URL {path}")

    def fake_size(path, *, proxy, limiter):
        assert limiter is plugin.limiter
        assert path == "/subs/456/ABC-123%2B.zh-zh-TW.srt"
        assert proxy == plugin._proxy
        return len(SRT)

    monkeypatch.setattr(provider, "_fetch", fake_fetch)
    monkeypatch.setattr(provider, "_download_size", fake_size)
    app = FastAPI()
    routes = [route for route in plugin.get_api() if route["path"].startswith("/subtitles/")]
    assert len(routes) == 5
    for route in routes:
        assert route["auth"] == "bear"
        app.add_api_route(route["path"], route["endpoint"], methods=route["methods"])

    client = TestClient(app)
    response = client.get("/subtitles/search", params={"number": "abc123"}).json()
    assert response["success"] is True
    assert response["data"]["number"] == "abc123"
    assert response["data"]["movieNumber"] == "ABC-123"
    regular, extra = response["data"]["candidates"]
    assert regular["site"] == "subtitlecat"
    assert regular["sourceSize"] == "72 KB"
    assert regular["title"] == "ABC-123.1.zh"
    assert regular["languages"] == [
        {"code": "zh-CN", "path": ""},
        {"code": "zh-TW", "path": "/subs/456/ABC-123%2B.zh-zh-TW.srt", "sizeBytes": len(SRT)},
    ]
    assert extra["unavailable"] is True
    assert extra["title"] == "ABC-123 extra"

    response = client.post("/subtitles/download", json={"site": regular["site"], "path": regular["languages"][1]["path"]}).json()
    assert response["success"] is True
    assert response["data"]["filename"] == "ABC-123+.zh-zh-TW.srt"
    assert base64.b64decode(response["data"]["content"]) == SRT

    options = client.get("/subtitles/options").json()["data"]
    assert options["sites"] == ["subtitlecat"]
    assert {"id": "ja", "name": "日语"} in options["languageOptions"]

    plugin._subtitle_config = entry.subtitles.settings({
        "subtitle_sites": ["subtitlecat"],
        "subtitle_languages": ["zh-TW"],
    })
    response = client.get("/subtitles/search", params={"number": "abc123", "sites": "subtitlecat"}).json()
    assert [language["code"] for language in response["data"]["candidates"][0]["languages"]] == ["zh-TW"]

    for requested in ("", "unknown"):
        response = client.get("/subtitles/search", params={"number": "abc123", "sites": requested}).json()
        assert response["success"] is False

    plugin._subtitle_config = entry.subtitles.settings({"subtitle_sites": []})
    response = client.post("/subtitles/download", json={"site": "subtitlecat", "path": regular["languages"][1]["path"]})
    assert response.json()["success"] is False


def test_empty_result(provider, monkeypatch, limiter):
    monkeypatch.setattr(provider, "_fetch", lambda *args, **kwargs: b'<table class="sub-table"></table>')
    assert provider.search("ABC-123", limiter=limiter) == {"number": "ABC-123", "candidates": [], "truncated": False}


@pytest.mark.parametrize("term", ["示例 作品 & 演员", "Studio 54"])
def test_keyword_search_through_subtitle_route(provider, monkeypatch, term):
    entry = _load_entry()
    plugin = entry.AVHelper()
    plugin.chain = None
    plugin._limiter = _limiter(entry)

    def fetch(path, *, proxy, max_size, limiter, params=None):
        assert limiter is plugin.limiter
        if path == "/index.php":
            assert params == {"search": term}
            return b'<table class="sub-table"><tr><td><a href="subs/123/result.html">Alternate title</a></td></tr></table>'
        assert path == "/subs/123/result.html"
        return DETAIL

    monkeypatch.setattr(provider, "_fetch", fetch)
    monkeypatch.setattr(provider, "_download_size", lambda *args, **kwargs: None)
    app = FastAPI()
    app.add_api_route("/subtitles/search", plugin.api_subtitles_search)
    client = TestClient(app)
    data = client.get("/subtitles/search", params={"number": f" {term} "}).json()["data"]
    assert data["number"] == term
    assert data["isNumber"] is False
    assert [item["title"] for item in data["candidates"]] == ["Alternate title"]
    for value in ("  ", "a" * 121, "before\nafter"):
        assert client.get("/subtitles/search", params={"number": value}).json()["success"] is False


@pytest.mark.parametrize(("first_match", "auto_checked"), [(1, 8), (9, 16), (25, 24)])
def test_subtitlecat_batched_search_and_continuation(provider, monkeypatch, first_match, auto_checked):
    entry = _load_entry()
    plugin = entry.AVHelper()
    plugin.chain = None
    plugin._limiter = _limiter(entry)
    search_calls = []
    detail_calls = []
    size_calls = []
    no_download = b'<div class="sub-single"><button id="zh-CN">Translate</button></div>'
    search_html = ('<table class="sub-table">' + "".join(
        f'<tr><td><a href="/subs/{index}/ABC-123.html">ABC-123 result {index}</a></td></tr>'
        for index in range(1, 34)
    ) + '</table>').encode()

    def fetch(path, *, params=None, **kwargs):
        if path == "/index.php":
            search_calls.append(params)
            return search_html
        index = int(path.split("/")[2])
        detail_calls.append(index)
        if index not in (first_match, 25, 33):
            return no_download
        return f'<div class="sub-single"><a id="download_zh-CN" href="/subs/{index}/ABC-123.srt">Download</a></div>'.encode()

    def size(path, *, proxy, limiter):
        assert limiter is plugin.limiter
        size_calls.append(int(path.split("/")[2]))
        return 1024

    monkeypatch.setattr(provider, "_fetch", fetch)
    monkeypatch.setattr(provider, "_download_size", size)
    app = FastAPI()
    for route in plugin.get_api():
        if route["path"].startswith("/subtitles/"):
            app.add_api_route(route["path"], route["endpoint"], methods=route["methods"])
    client = TestClient(app)

    initial = client.get("/subtitles/search", params={"number": "ABC-123"}).json()["data"]
    scan, = initial["scans"]
    assert (scan["site"], scan["checked"], scan["total"]) == ("subtitlecat", auto_checked, 33)
    assert sorted(detail_calls) == list(range(1, auto_checked + 1))
    assert size_calls == ([first_match] if first_match <= auto_checked else [])

    paths = [item["url"] for item in initial["candidates"]]
    for checked in range(auto_checked + 8, 34, 8):
        assert client.post("/subtitles/continue", json={"site": "unknown", "cursor": scan["cursor"]}).json()["success"] is False
        later = client.post("/subtitles/continue", json={"site": scan["site"], "cursor": scan["cursor"]}).json()["data"]
        scan, = later["scans"]
        assert scan["checked"] == checked
        paths.extend(item["url"] for item in later["candidates"])

    last = client.post("/subtitles/continue", json={"site": scan["site"], "cursor": scan["cursor"]}).json()["data"]
    assert last["scans"][0]["checked"] == 33
    assert "cursor" not in last["scans"][0]
    paths.extend(item["url"] for item in last["candidates"])
    assert len(set(paths)) == len(paths) == 33
    assert sorted(detail_calls) == list(range(1, 34))
    assert search_calls == [{"search": "ABC-123"}]
    assert sorted(size_calls) == sorted({first_match, 25, 33})

    plugin._subtitle_config = entry.subtitles.settings({"subtitle_sites": []})
    response = client.post("/subtitles/continue", json={
        "site": "subtitlecat", "cursor": initial["scans"][0]["cursor"],
    }).json()
    assert response["success"] is False


def test_size_is_measured_per_download_and_deduplicated(provider, monkeypatch, limiter):
    paths = []
    zh_cn = "/subs/123/ABC-123-zh-CN.srt"
    zh_tw = "/subs/123/ABC-123-zh-TW.srt"
    unknown = "/subs/123/ABC-123-en.srt"
    candidates = [
        {"languages": [{"path": zh_cn}, {"path": zh_tw}, {"path": unknown}, {"path": ""}]},
        {"languages": [{"path": zh_tw}]},
    ]

    def head(url, **kwargs):
        assert kwargs["headers"]["Accept-Encoding"] == "identity"
        assert kwargs["allow_redirects"] is False
        path = url.removeprefix(provider.ORIGIN)
        paths.append(path)
        lengths = {zh_cn: "22526", zh_tw: "22499"}
        headers = {"Content-Length": lengths[path]} if path in lengths else {}
        return nullcontext(SimpleNamespace(status_code=200, headers=headers))

    monkeypatch.setattr(provider.requests, "head", head)
    provider._add_download_sizes(candidates, proxy="", limiter=limiter)
    assert sorted(paths) == sorted([zh_cn, zh_tw, unknown])
    assert [[row.get("sizeBytes") for row in candidate["languages"]] for candidate in candidates] == [
        [22526, 22499, None, None], [22499],
    ]


@pytest.mark.parametrize("path", [
    "https://example.org/subs/123/ABC-123.srt",
    "/subs/123/%2FABC-123.srt",
    "/subs/123/%252FABC-123.srt",
    "/subs/123/../456/ABC-123.srt",
    "/subs/123/ABC-123.srt?url=https://example.org",
    "/subs/123/ABC-123.html",
])
def test_download_refuses_noncanonical_paths(provider, monkeypatch, path, limiter):
    def unexpected(*args, **kwargs):
        pytest.fail("Unexpected upstream request")

    monkeypatch.setattr(provider, "_fetch", unexpected)
    with pytest.raises(provider.SubtitleCatError):
        provider.download(path, limiter=limiter)


def test_download_checks_for_srt(provider, monkeypatch, limiter):
    path = "/subs/123/ABC-123.srt"
    monkeypatch.setattr(provider, "_fetch", lambda *args, **kwargs: b"<html>Blocked</html>")
    with pytest.raises(provider.SubtitleCatError, match="\\.srt"):
        provider.download(path, limiter=limiter)
    encoded = SRT.decode("ascii").encode("utf-16")
    monkeypatch.setattr(provider, "_fetch", lambda *args, **kwargs: encoded)
    assert base64.b64decode(provider.download(path, limiter=limiter)["content"]) == encoded


def test_provider_scope_and_partial_results(monkeypatch, limiter):
    service = _load_entry().subtitles
    calls = []

    def provider(name, result=None):
        def search(number, *, proxy, languages, limiter):
            calls.append((name, number, proxy, tuple(languages)))
            if result is None:
                raise service.SubtitleError("site unavailable")
            return result

        def download(path, *, proxy, limiter):
            return {"filename": name + path}

        return SimpleNamespace(NAME=name, search=search, download=download)

    monkeypatch.setattr(service, "PROVIDERS", {
        "first": provider("First", {
            "number": "ABC-123",
            "candidates": [{"title": "first", "languages": [{"code": "en", "path": "/one"}]}],
            "truncated": False,
        }),
        "second": provider("Second"),
    })
    config = {"sites": ["first", "second"], "languages": ["en", "ja"]}
    result = service.search("abc123", config, proxy="fixture", limiter=limiter)
    assert result["candidates"][0]["site"] == "first"
    assert result["errors"] == [{"site": "second", "name": "Second", "error": "site unavailable"}]
    assert sorted(calls) == [
        ("First", "abc123", "fixture", ("en", "ja")),
        ("Second", "abc123", "fixture", ("en", "ja")),
    ]
    assert service.search("abc123", config, requested=["first"], limiter=limiter)["errors"] == []
    assert service.download("second", "/two", config, limiter=limiter)["filename"] == "Second/two"


def _limiter(entry):
    return entry.RateLimiter(sleep=lambda _: None)


def test_moviepilot_source_search_and_browser_download(monkeypatch):
    entry = _load_entry()
    service = entry.subtitles
    native = service.mpsubtitles
    origin = "https://tracker.example"
    signed_link = f"{origin}/subtitle?token=secret-download"
    site = {"id": 7, "name": "测试 PT", "url": origin, "subtitles": True, "cookie": "session=secret-cookie"}
    rows = [
        SimpleNamespace(site=7, title="ABC-123 中文", file_name="ABC-123.srt", language="CHS",
                        subtitle_id="10", size=1024, page_url=f"{origin}/detail/20",
                        enclosure=signed_link, site_ua="Fixture", pubdate="2026-12-25 08:00:00"),
        SimpleNamespace(site=7, title="ABC-1234", file_name="ABC-1234.srt", language="CHS",
                        subtitle_id="11", size=1024, page_url="", enclosure=signed_link, site_ua=None),
        SimpleNamespace(site=7, title="ABC-123 繁中", file_name="ABC-123.cht.srt", language="CHT",
                        subtitle_id="12", size=512, page_url=f"{origin}/detail/20",
                        enclosure=signed_link, site_ua="Fixture"),
    ]

    def native_search(*, site, keyword, page):
        assert (site["id"], keyword, page) == (7, "abc123", 0)
        return rows

    monkeypatch.setattr(native, "SitesHelper", lambda: SimpleNamespace(get_indexers=lambda: [
            site, {**site, "id": 8, "name": "影片站点", "subtitles": False, "cookie": ""},
    ]))
    plugin = entry.AVHelper()
    plugin.chain = None
    plugin._limiter = _limiter(entry)
    plugin.chain = SimpleNamespace(search_subtitles=native_search)
    plugin._subtitle_config = service.settings({
        "subtitle_sites": [], "subtitle_mp_sites": ["mp:7", "mp:8"],
    })
    app = FastAPI()
    for route in plugin.get_api():
        if route["path"].startswith("/subtitles/"):
            app.add_api_route(route["path"], route["endpoint"], methods=route["methods"])
    client = TestClient(app)
    response = client.get("/subtitles/options").json()["data"]
    assert response["sites"] == ["mp:7"]
    assert [site["id"] for site in response["moviePilotSiteOptions"]] == ["mp:7"]
    assert "secret-cookie" not in str(response)
    assert plugin._subtitle_config["externalSources"] == [{"type": "subtitlecat", "enabled": False}]

    response = client.get("/subtitles/search", params={"number": "abc123", "sites": "mp:7"}).json()
    assert response["success"] is True
    candidate, = response["data"]["candidates"]
    assert candidate["url"] == f"{origin}/detail/20"
    assert candidate["uploadedAt"] == "2026-12-25 08:00:00"
    language, other_language = candidate["languages"]
    assert language["code"] == "zh-CN"
    assert language["sizeBytes"] == 1024
    assert other_language["code"] == "zh-TW"
    assert "secret-download" not in str(response)

    transport = sys.modules[f"{native.__package__}.subtitlehttp"]
    addresses = {"tracker.example": "1.1.1.1", "cdn.example": "8.8.8.8"}
    calls = []

    def resolve(host, port, **kwargs):
        return [(socket.AF_INET, socket.SOCK_STREAM, 0, "", (addresses[host], port))]

    def pool(**tls):
        host = tls["server_hostname"]
        assert host == tls["assert_hostname"]

        def request(method, url, *, headers, **kwargs):
            assert method == "GET" and kwargs["redirect"] is False
            assert headers["Host"] == host
            calls.append(host)
            if host == "tracker.example":
                assert url == "https://1.1.1.1/subtitle?token=secret-download"
                assert headers["Cookie"] == "session=secret-cookie"
                return HTTPResponse(status=302, headers={"Location": "https://cdn.example/file"})
            assert url == "https://8.8.8.8/file"
            assert "Cookie" not in headers
            return HTTPResponse(status=200, body=BytesIO(SRT), preload_content=False)

        return nullcontext(SimpleNamespace(request=request))

    monkeypatch.setattr(transport.socket, "getaddrinfo", resolve)
    monkeypatch.setattr(transport, "PoolManager", pool)
    payload = {"path": language["path"], "site": "mp:7"}
    assert client.post("/subtitles/download", json={**payload, "path": signed_link}).json()["success"] is False
    downloaded = client.post("/subtitles/download", json=payload).json()["data"]
    assert downloaded["filename"] == "ABC-123.srt"
    assert base64.b64decode(downloaded["content"]) == SRT
    assert calls == ["tracker.example", "cdn.example"]

    addresses["cdn.example"] = "10.1.2.3"  # sensitive-ok: reject CDN redirect to a private IP
    calls.clear()
    blocked = client.post("/subtitles/download", json=payload).json()
    assert blocked["success"] is False and "公网" in blocked["message"]
    assert calls == ["tracker.example"]

    addresses["tracker.example"] = "10.1.2.4"  # sensitive-ok: reject a tracker resolving to a private IP
    calls.clear()
    blocked = client.post("/subtitles/download", json=payload).json()
    assert blocked["success"] is False and "公网" in blocked["message"]
    assert calls == []

    plugin._subtitle_config = service.settings({"subtitle_mp_sites": ["mp:7"]})
    monkeypatch.setattr(service.PROVIDERS["subtitlecat"], "search", lambda number, **_: {
        "number": number, "truncated": False, "candidates": [{
            "title": number, "languages": [{"code": "zh-CN", "path": "/subs/123/file.srt"}],
        }],
    })
    combined = client.get("/subtitles/search", params={"number": "abc123"}).json()["data"]
    assert [candidate["site"] for candidate in combined["candidates"]] == ["subtitlecat", "mp:7"]

    plugin._subtitle_config = service.settings({"subtitle_external_sources": []})
    assert client.post("/subtitles/download", json=payload).json()["success"] is False
    assert plugin._subtitle_config["externalSources"] == []


@pytest.mark.parametrize(("timestamps", "expected"), [
    ([{"uploaded_at": "2026-12-25T08:00:00Z", "pubdate": "2026-12-24 08:00:00"},
      {"pubdate": "2026-12-26 08:00:00"}, {}], "2026-12-25 08:00:00+00:00"),
    ([{}, {"uploaded_at": "invalid", "pubdate": "2026-12-25 08:00:00+08:00"}],
     "2026-12-25 08:00:00+08:00"),
    ([{"pubdate": "invalid"}, {}], ""),
])
def test_moviepilot_group_keeps_first_valid_upload_time(monkeypatch, timestamps, expected):
    import asyncio

    native = _load_entry().subtitles.mpsubtitles
    site = {"id": 7, "name": "测试 PT", "url": "https://tracker.example", "subtitles": True}
    rows = [
        SimpleNamespace(site=7, title="ABC-123 中文", file_name="", language="CHS",
                        subtitle_id=str(index), size=1024, page_url=f"{site['url']}/detail/20",
                        enclosure=f"{site['url']}/subtitle?id={index}", site_ua=None, **timestamp)
        for index, timestamp in enumerate(timestamps, start=1)
    ]

    chain = SimpleNamespace(search_subtitles=lambda **_: rows)
    result = asyncio.run(native.search("ABC-123", {"mp:7": site}, ["zh-CN"], chain=chain, limiter=_limiter(_load_entry())))
    candidate, = result["candidates"]
    assert len(candidate["languages"]) == len(rows)
    assert candidate["uploadedAt"] == expected


def test_subtitle_proxy_connects_to_checked_ip(monkeypatch):
    native = _load_entry().subtitles.mpsubtitles
    transport = sys.modules[f"{native.__package__}.subtitlehttp"]
    proxy = "http://proxy.example:8080"
    monkeypatch.setattr(socket, "getaddrinfo", lambda *args, **kwargs: [
        (socket.AF_INET, socket.SOCK_STREAM, 0, "", ("8.8.8.8", 443)),
    ])

    def pool(proxy_url, **options):
        assert proxy_url == proxy
        assert options["server_hostname"] == options["assert_hostname"] == "cdn.example"

        def request(method, url, *, headers, **kwargs):
            assert url == "https://8.8.8.8/file?credential=sample%2Bvalue%3D"
            assert headers["Host"] == "cdn.example"
            assert method == "GET" and kwargs["redirect"] is False
            return HTTPResponse(status=200, body=BytesIO(SRT), preload_content=False)

        return nullcontext(SimpleNamespace(request=request))

    monkeypatch.setattr(transport, "ProxyManager", pool)
    with transport.public_get("https://cdn.example/file?credential=sample%2Bvalue%3D",
                              {}, {"https": proxy}) as response:
        assert response.read() == SRT


def test_moviepilot_mteam_numeric_subtitle_language(monkeypatch):
    import asyncio

    native = _load_entry().subtitles.mpsubtitles
    origin = "https://kp.m-team.cc"
    site = {"id": 5, "name": "馒头", "url": origin, "apikey": "fixture-key"}
    other_site = {"id": 7, "name": "测试 PT", "url": "https://tracker.example", "subtitles": True}
    filename = "ABF-412-LTX.srt"
    other_row = SimpleNamespace(site=7, title="ABF-412-LTX", file_name=filename, language="25",
                                subtitle_id="1", size=56920, page_url="", enclosure=other_site["url"], site_ua=None)
    calls = []

    def post(url, **kwargs):
        assert kwargs["allow_redirects"] is False
        assert kwargs["headers"]["x-api-key"] == "fixture-key"
        calls.append(url)
        if url == "https://api.m-team.cc/api/subtitle/search":
            assert kwargs["json"]["keyword"] == "abf412"
            data = {"data": [{"id": "72240", "name": "ABF-412-LTX", "filename": filename, "lang": "25",
                              "size": "56920", "createdDate": "2026-12-25T11:52:01.250+08:00", "torrent": {"id": "1"}}]}
        else:
            assert url == "https://api.m-team.cc/api/subtitle/genlink"
            assert kwargs["data"] == {"id": "72240"}
            data = "fixture%2Btoken%3D"
        return SimpleNamespace(status_code=200, json=lambda: {"code": "0", "data": data})

    def native_search(*, site, keyword, page):
        assert (site["id"], keyword, page) == (7, "abf412", 0)
        return [other_row]

    chain = SimpleNamespace(search_subtitles=native_search)
    monkeypatch.setattr(native.requests, "post", post)
    sites = {"mp:5": site, "mp:7": other_site}
    result = asyncio.run(native.search("abf412", sites, ["zh-CN", "zh-TW"], chain=chain, limiter=_limiter(_load_entry())))
    candidate, = result["candidates"]
    subtitle, = candidate["languages"]
    assert candidate["site"] == "mp:5"
    assert candidate["url"] == f"{origin}/detail/1"
    assert candidate["uploadedAt"] == "2026-12-25 11:52:01.250000+08:00"
    assert (subtitle["code"], subtitle["sizeBytes"]) == ("zh-CN", 56920)
    assert len(calls) == 1

    def get_file(url, headers, proxies):
        assert url == "https://api.m-team.cc/api/subtitle/dlV2?credential=fixture%2Btoken%3D"
        assert "x-api-key" not in headers
        return nullcontext(HTTPResponse(status=200, body=BytesIO(SRT), preload_content=False))

    monkeypatch.setattr(native, "public_get", get_file)
    downloaded = native.download("mp:5", subtitle["path"], sites)
    assert downloaded["filename"] == filename
    assert base64.b64decode(downloaded["content"]) == SRT

    for value, expected in [(28, "zh-TW"), ("6", "en"), ("15", "ja"), ("16", "ko"), ("18", "und")]:
        assert native._language(value, site) == expected
    assert native._language("25", other_site) == "und"


@pytest.mark.parametrize(("term", "expected_query", "expected_titles"), [
    ("arm987", "arm987", ["ARM-987"]),
    ("测试 & 作品", "%E6%B5%8B%E8%AF%95+%26+%E4%BD%9C%E5%93%81", ["ARM-987", "ARM-9870"]),
])
def test_generic_pt_fallback_search_and_language(monkeypatch, term, expected_query, expected_titles):
    import asyncio

    native = _load_entry().subtitles.mpsubtitles
    site = {"id": 4, "name": "任意 NexusPHP 站点", "url": "https://tracker.example/",
            "cookie": "session=fixture", "subtitles": True}
    other_languages = "".join(
        f'<tr><td><img alt="English"></td><td><a href="downloadsubs.php?subid={index}">'
        'ARM-987</a></td></tr>'
        for index in range(10, 10 + native.MAX_RESULTS_PER_SITE + 1)
    )
    markup = f"""<table>{other_languages}
      <tr><td><img alt="简体中文"></td>
        <td><a href="downloadsubs.php?torrentid=1&amp;subid=2">ARM-987</a></td>
        <td><span title="2026-12-20 19:34:10">4天</span></td><td>1.92 KB</td></tr>
      <tr><td><img alt="简体中文"></td><td><a href="downloadsubs.php?subid=3">ARM-9870</a></td></tr>
      <tr><td><a href="https://outside.example/downloadsubs.php?subid=4">ARM-987</a></td></tr>
    </table>""".encode("utf-8")

    def native_search(*, site, keyword, page):
        assert (site["id"], keyword, page) == (4, term, 0)
        return []

    def get(url, **kwargs):
        assert kwargs["headers"]["Cookie"] == "session=fixture"
        assert kwargs["allow_redirects"] is False
        assert url == f"https://tracker.example/subtitles.php?search={expected_query}"
        return nullcontext(SimpleNamespace(status_code=200, iter_content=lambda _: [markup]))

    monkeypatch.setattr(native, "_observe_native_search", lambda: nullcontext(
        SimpleNamespace(attempted=True, outcome="success", error=None)
    ))
    monkeypatch.setattr(native.requests, "get", get)
    limiter = _limiter(_load_entry())
    search_calls = []
    note_search = limiter.note_site_search

    def record(name):
        search_calls.append(name)
        note_search(name)

    monkeypatch.setattr(limiter, "note_site_search", record)
    result = asyncio.run(native.search(
        term, {"mp:4": site}, ["zh-CN", "zh-TW"],
        chain=SimpleNamespace(search_subtitles=native_search), limiter=limiter,
    ))
    assert search_calls == [site["name"], site["name"]]
    assert [candidate["title"] for candidate in result["candidates"]] == expected_titles
    assert result["truncated"] is False
    candidate = result["candidates"][0]
    subtitle, = candidate["languages"]
    assert candidate["url"] == f"https://tracker.example/subtitles.php?search={expected_query}"
    assert candidate["uploadedAt"] == "2026-12-20 19:34:10"
    assert subtitle["code"] == "zh-CN"


@pytest.mark.parametrize(("status", "reason"), [(302, "返回跳转"), (401, "拒绝访问"), (403, "拒绝访问"), (404, "请求失败")])
def test_generic_pt_failure_is_reported_alongside_successful_sites(monkeypatch, status, reason):
    import asyncio

    native = _load_entry().subtitles.mpsubtitles
    sites = {
        "mp:4": {"id": 4, "name": "请求失败的站点", "url": "https://failed.example/", "cookie": "session=fixture"},
        "mp:5": {"id": 5, "name": "正常站点", "url": "https://ok.example/", "cookie": "session=fixture"},
    }
    markup = b'<table><tr><td>English</td><td><a href="downloadsubs.php?subid=5">ARM-987</a></td></tr></table>'

    def get(url, **kwargs):
        assert kwargs["allow_redirects"] is False
        if url.startswith(sites["mp:4"]["url"]):
            return nullcontext(SimpleNamespace(status_code=status))
        return nullcontext(SimpleNamespace(status_code=200, iter_content=lambda _: [markup]))

    monkeypatch.setattr(native.requests, "get", get)
    result = asyncio.run(native.search("ARM-987", sites, ["en"], limiter=_limiter(_load_entry())))
    assert [candidate["site"] for candidate in result["candidates"]] == ["mp:5"]
    error, = result["errors"]
    assert (error["site"], error["name"]) == ("mp:4", "请求失败的站点")
    assert reason in error["error"] and f"HTTP {status}" in error["error"]
    with pytest.raises(native.SubtitleError, match=f"HTTP {status}"):
        asyncio.run(native.search("ARM-987", {"mp:4": sites["mp:4"]}, ["en"], limiter=_limiter(_load_entry())))


@pytest.mark.parametrize(("configured_host", "request_host", "file_url", "page_url", "expected_page"), [
    ("subs.example", "subs.example", "/files/ARM-987.srt", "https://[invalid.example/subtitle.html", ""),
    ("xn--p8so3e.example", "xn--p8so3e.example", "https://字幕.example/files/ARM-987.srt",
     "//字幕.example/subtitle.html", "https://xn--p8so3e.example/subtitle.html"),
    ("字幕.example", "xn--p8so3e.example", "https://xn--p8so3e.example/files/ARM-987.srt",
     "https://字幕.example/subtitle.html", "https://xn--p8so3e.example/subtitle.html"),
])
def test_custom_json_source_search_download_and_public_resolution(
    monkeypatch, configured_host, request_host, file_url, page_url, expected_page, limiter,
):
    service = _load_entry().subtitles
    provider = service.subtitlejson
    site_id = "json-0123456789abcdef"
    config = service.settings({"subtitle_external_sources": [{
        "type": site_id, "name": "字幕接口", "searchUrl": f"https://{configured_host}/api?q={{number}}",
        "fields": '{"results":"data.items","language":"lang","download":"file"}',
    }]})
    assert config["sites"] == [site_id]
    rows = {"data": {"items": [
        {"title": "ARM-987", "lang": "zh_CN", "file": "https://[invalid.example/subtitle.srt"},
        {"title": "ARM-987", "lang": "zh_CN", "file": file_url, "sizeBytes": 31,
         "uploadedAt": "2026-12-25T11:52:01Z",
         "url": page_url},
        {"title": "ARM-987", "lang": "zh_CN", "file": "https://其他.example/ARM-987.srt"},
    ]}}
    response_bodies = {"/api?q=arm987": json.dumps(rows).encode(), "/files/ARM-987.srt": SRT}

    def pool(address, **kwargs):
        assert address == "8.8.8.8"
        assert kwargs["server_hostname"] == kwargs["assert_hostname"] == request_host

        def get(method, path, **options):
            assert method == "GET" and options["headers"]["Host"] == request_host
            assert options["redirect"] is False
            return SimpleNamespace(status=200, read=lambda *args, **kw: response_bodies[path],
                                   headers={}, close=lambda: None)
        return nullcontext(SimpleNamespace(request=get))

    monkeypatch.setattr(provider, "HTTPSConnectionPool", pool)
    monkeypatch.setattr(socket, "getaddrinfo", lambda *args, **kwargs: [(None, None, None, None, ("8.8.8.8", 443))])
    candidate, = service.search("arm987", config, limiter=limiter)["candidates"]
    subtitle, = candidate["languages"]
    assert (candidate["site"], subtitle["code"]) == (site_id, "zh-CN")
    assert candidate["url"] == expected_page
    assert candidate["uploadedAt"] == "2026-12-25 11:52:01+00:00"
    download = service.download(site_id, subtitle["path"], config, limiter=limiter)
    assert download["filename"] == "ARM-987.srt"
    assert base64.b64decode(download["content"]) == SRT

    response_bodies["/api?q=Sample%20%26%20Title"] = json.dumps(rows).encode()
    keyword_result = service.search("Sample & Title", config, limiter=limiter)
    assert [item["title"] for item in keyword_result["candidates"]] == ["ARM-987"]

    monkeypatch.setattr(provider, "MAX_RESULTS", 1)
    response_bodies["/api?q=ARM-987"] = json.dumps(rows).encode()
    assert service.search("ARM-987", config, limiter=limiter)["truncated"] is False
    rows["data"]["items"].append({"title": "ARM-987", "lang": "zh_CN", "file": "/files/other.srt"})
    response_bodies["/api?q=ARM-987"] = json.dumps(rows).encode()
    assert service.search("ARM-987", config, limiter=limiter)["truncated"] is True

    monkeypatch.setattr(socket, "getaddrinfo", lambda *args, **kwargs: [(None, None, None, None, ("127.0.0.1", 443))])
    with pytest.raises(service.SubtitleError, match="不在公网"):
        service.search("ARM-987", config, limiter=limiter)



@pytest.mark.parametrize("route", ["mteam", "native", "generic"])
@pytest.mark.parametrize("status", [403, 429])
def test_pt_search_cooldown_blocks_all_paths(monkeypatch, route, status):
    import asyncio

    entry = _load_entry()
    native = entry.subtitles.mpsubtitles
    site = {"id": 4, "name": route, "url": "https://tracker.example", "cookie": "session=fixture"}
    if route == "mteam":
        site.update(url="https://kp.m-team.cc", apikey="fixture-key")
    if route == "native":
        site["subtitles"] = True
    requests_made = []
    throttle_calls = []

    def get(*args, **kwargs):
        requests_made.append("generic")
        return nullcontext(SimpleNamespace(status_code=status))

    def post(*args, **kwargs):
        requests_made.append("mteam")
        return SimpleNamespace(status_code=status)

    @contextmanager
    def observe():
        value = SimpleNamespace(attempted=False, outcome="skipped", error=None)
        observations.append(value)
        yield value

    observations = []

    def search_native(**kwargs):
        requests_made.append("native")
        observations[-1].attempted = True
        observations[-1].outcome = "error"
        observations[-1].error = f"HTTP {status}"
        return []

    chain = SimpleNamespace(search_subtitles=search_native)
    monkeypatch.setattr(native, "_observe_native_search", observe)
    monkeypatch.setattr(native.requests, "get", get)
    monkeypatch.setattr(native.requests, "post", post)
    limiter = _limiter(entry)
    monkeypatch.setattr(limiter, "throttle", lambda: throttle_calls.append(True))

    def search(limiter):
        return asyncio.run(native.search("ARM-987", {"mp:4": site}, [], chain=chain, limiter=limiter))

    cooling = _limiter(entry)
    cooling.site_cooldown(site["name"])
    with pytest.raises(native.SubtitleError, match="冷却"):
        search(cooling)
    assert requests_made == []

    with pytest.raises(native.SubtitleError, match=f"HTTP {status}|被站点限制"):
        search(limiter)
    assert not limiter.site_available(site["name"])[0]
    with pytest.raises(native.SubtitleError, match="冷却"):
        search(limiter)
    assert requests_made == [route]
    assert throttle_calls == [True]


def test_native_request_at_hourly_limit_does_not_fall_back(monkeypatch):
    import asyncio

    entry = _load_entry()
    native = entry.subtitles.mpsubtitles
    limits = sys.modules[f"{native.__package__}.ratelimit"]
    limiter = _limiter(entry)
    site = {"id": 4, "name": "PT", "url": "https://tracker.example", "cookie": "session=fixture", "subtitles": True}
    for _ in range(limits.SITE_HOURLY_MAX - 1):
        limiter.note_site_search(site["name"])
    monkeypatch.setattr(native, "_observe_native_search", lambda: nullcontext(
        SimpleNamespace(attempted=True, outcome="success", error=None)
    ))
    monkeypatch.setattr(native.requests, "get", lambda *a, **k: pytest.fail("generic fallback bypassed hourly limit"))
    chain = SimpleNamespace(search_subtitles=lambda **_: [])
    with pytest.raises(native.SubtitleError, match="本小时已达"):
        asyncio.run(native.search("ARM-987", {"mp:4": site}, [], chain=chain, limiter=limiter))


def test_legacy_native_host_with_empty_result_does_not_retry_via_generic_page(monkeypatch):
    import asyncio

    entry = _load_entry()
    native = entry.subtitles.mpsubtitles
    site = {"id": 4, "name": "PT", "url": "https://tracker.example", "cookie": "session=fixture", "subtitles": True}
    chain = SimpleNamespace(search_subtitles=lambda **_: [])
    monkeypatch.setattr(native, "_observe_native_search", nullcontext)
    monkeypatch.setattr(native.requests, "get", lambda *a, **k: pytest.fail("native result has unknown HTTP status"))
    result = asyncio.run(native.search("ARM-987", {"mp:4": site}, [], chain=chain, limiter=_limiter(entry)))
    assert result["candidates"] == []
    assert result["errors"] == []


@pytest.mark.parametrize(("body", "error"), [
    (b'<form action="takelogin.php"><input type="password"></form>', "返回登录页"),
    (b"<html><h1>Dashboard</h1></html>", "无法识别"),
    (b'<form action="subtitles.php"><input name="search"></form><p>No subtitles found</p>', ""),
    (
        (b'<form action="?"><input name="search"><select name="lang_id"></select></form>'
         b'<p>Sorry, nothing here pal :(</p>'),
        "",
    ),
])
def test_unverified_pt_source_without_native_chain(monkeypatch, body, error):
    import asyncio

    entry = _load_entry()
    service = entry.subtitles
    native = service.mpsubtitles
    site = {"id": 4, "name": "PT", "url": "https://tracker.example", "cookie": "session=fixture", "subtitles": True}
    native_only = {**site, "id": 5, "cookie": None}
    tracker = {"id": 6, "name": "Other", "url": site["url"], "cookie": "session=fixture"}
    monkeypatch.setattr(native, "SitesHelper", lambda: SimpleNamespace(get_indexers=lambda: [site, native_only, tracker]))
    config = service.settings({"subtitle_external_sources": [], "subtitle_mp_sites": ["mp:4"]})
    assert [s["description"] for s in service.options(config)["moviePilotSiteOptions"]] == [
        "通用 PT 字幕页（未验证）", "通用 PT 字幕页（未验证）",
    ]
    chain = SimpleNamespace(search_subtitles=lambda **_: [])
    assert [s["description"] for s in service.options(config, chain=chain)["moviePilotSiteOptions"]] == [
        "MoviePilot 原生字幕搜索", "MoviePilot 原生字幕搜索", "通用 PT 字幕页（未验证）",
    ]
    monkeypatch.setattr(native.requests, "get", lambda *a, **k: nullcontext(
        SimpleNamespace(status_code=200, iter_content=lambda _: [body])
    ))

    if error:
        with pytest.raises(native.SubtitleError, match=error):
            asyncio.run(service.search_all("ARM-987", config, limiter=_limiter(entry)))
    else:
        result = asyncio.run(service.search_all("ARM-987", config, limiter=_limiter(entry)))
        assert result["candidates"] == []
        assert result["errors"] == []


@pytest.mark.parametrize("filename", ["wrong.srt", "wrong.ass"])
def test_download_uses_real_zip_type_over_search_filename(filename):
    common = sys.modules[f"{_load_entry().subtitles.__package__}.subtitlecommon"]
    payload = BytesIO()
    with ZipFile(payload, "w") as archive:
        archive.writestr("subtitle.srt", SRT)
    content = payload.getvalue()
    url = "https://tracker.example/file"
    assert common.subtitle_filename(filename, 'attachment; filename="subtitle.zip"', url, "Title", content) == "subtitle.zip"
    assert common.subtitle_filename(filename, "", url, "Title", content) == "Title.zip"


def test_download_accepts_microdvd_sub_but_rejects_json():
    common = sys.modules[f"{_load_entry().subtitles.__package__}.subtitlecommon"]
    url = "https://tracker.example/file"
    assert common.subtitle_filename("title.sub", "", url, "Title", b"{5}{98}Test line") == "title.sub"
    with pytest.raises(common.SubtitleError, match="没有返回有效"):
        common.subtitle_filename("title.sub", "", url, "Title", b'{"error":"login required"}')


@pytest.mark.parametrize("prefix", ["FC2-PP-", "FC2-PPV-"])
def test_fc2_query_matches_both_spellings_without_changing_input(prefix):
    query = sys.modules[f"{_load_entry().subtitles.__package__}.subtitlequery"]
    term = prefix + "1234567"
    raw, matcher = query.parse_query(term)
    assert raw == term
    assert matcher.search("FC2-PP-1234567.srt")
    assert matcher.search("FC2-PPV-1234567.srt")
    assert not matcher.search("FC2-PPV-12345670.srt")
