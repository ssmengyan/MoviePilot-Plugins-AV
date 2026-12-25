import base64
import json
import sys
from contextlib import nullcontext
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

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


def test_search_and_download_through_registered_routes(provider, monkeypatch):
    entry = _load_entry()
    plugin = entry.AVHelper()
    plugin._proxy = "http://localhost:8888"

    def fake_fetch(path, *, proxy, max_size, params=None):
        assert proxy == plugin._proxy
        if path == "/index.php":
            assert params == {"search": "ABC-123"}
            return SEARCH
        if path == "/subs/123/ABC-123.1.zh.html":
            return DETAIL
        if path == "/subs/124/ABC-123-extra.html":
            raise provider.SubtitleCatError("test timeout")
        if path == "/subs/456/ABC-123%2B.zh-zh-TW.srt":
            assert max_size == provider.MAX_SRT
            return SRT
        pytest.fail(f"Unexpected URL {path}")

    def fake_size(path, *, proxy):
        assert path == "/subs/456/ABC-123%2B.zh-zh-TW.srt"
        assert proxy == plugin._proxy
        return len(SRT)

    monkeypatch.setattr(provider, "_fetch", fake_fetch)
    monkeypatch.setattr(provider, "_download_size", fake_size)
    app = FastAPI()
    routes = [route for route in plugin.get_api() if route["path"].startswith("/subtitles/")]
    assert len(routes) == 4
    for route in routes:
        assert route["auth"] == "bear"
        app.add_api_route(route["path"], route["endpoint"], methods=route["methods"])

    client = TestClient(app)
    response = client.get("/subtitles/search", params={"number": "abc123"}).json()
    assert response["success"] is True
    assert response["data"]["number"] == "ABC-123"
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


def test_empty_result(provider, monkeypatch):
    monkeypatch.setattr(provider, "_fetch", lambda *args, **kwargs: b'<table class="sub-table"></table>')
    assert provider.search("ABC-123") == {"number": "ABC-123", "candidates": [], "truncated": False}


def test_keyword_search_through_subtitle_route(provider, monkeypatch):
    plugin = _load_entry().AVHelper()
    term = "示例 作品 & 演员"

    def fetch(path, *, proxy, max_size, params=None):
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

    def size(path, *, proxy):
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


def test_size_is_measured_per_download_and_deduplicated(provider, monkeypatch):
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
    provider._add_download_sizes(candidates, proxy="")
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
def test_download_refuses_noncanonical_paths(provider, monkeypatch, path):
    def unexpected(*args, **kwargs):
        pytest.fail("Unexpected upstream request")

    monkeypatch.setattr(provider, "_fetch", unexpected)
    with pytest.raises(provider.SubtitleCatError):
        provider.download(path)


def test_download_checks_for_srt(provider, monkeypatch):
    path = "/subs/123/ABC-123.srt"
    monkeypatch.setattr(provider, "_fetch", lambda *args, **kwargs: b"<html>Blocked</html>")
    with pytest.raises(provider.SubtitleCatError, match="\\.srt"):
        provider.download(path)
    encoded = SRT.decode("ascii").encode("utf-16")
    monkeypatch.setattr(provider, "_fetch", lambda *args, **kwargs: encoded)
    assert base64.b64decode(provider.download(path)["content"]) == encoded


def test_provider_scope_and_partial_results(monkeypatch):
    service = _load_entry().subtitles
    calls = []

    def provider(name, result=None):
        def search(number, *, proxy, languages):
            calls.append((name, number, proxy, tuple(languages)))
            if result is None:
                raise service.SubtitleError("site unavailable")
            return result

        def download(path, *, proxy):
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
    result = service.search("abc123", config, proxy="fixture")
    assert result["candidates"][0]["site"] == "first"
    assert result["errors"] == [{"site": "second", "name": "Second", "error": "site unavailable"}]
    assert sorted(calls) == [
        ("First", "abc123", "fixture", ("en", "ja")),
        ("Second", "abc123", "fixture", ("en", "ja")),
    ]
    assert service.search("abc123", config, requested=["first"])["errors"] == []
    assert service.download("second", "/two", config)["filename"] == "Second/two"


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

    class SearchChain:
        async def async_search_subtitles_by_title(self, number, *, sites, cache_local):
            assert (number, sites, cache_local) == ("ABC-123", [7], False)
            return rows

    monkeypatch.setitem(sys.modules, "app.chain.search", SimpleNamespace(SearchChain=SearchChain))
    monkeypatch.setattr(native, "SitesHelper", lambda: SimpleNamespace(get_indexers=lambda: [
            site, {**site, "id": 8, "name": "影片站点", "subtitles": False, "cookie": ""},
    ]))
    plugin = entry.AVHelper()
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
    assert "2026-12-25" not in str(candidate)
    language, other_language = candidate["languages"]
    assert language["code"] == "zh-CN"
    assert language["sizeBytes"] == 1024
    assert other_language["code"] == "zh-TW"
    assert "secret-download" not in str(response)

    def get_file(url, **kwargs):
        headers = kwargs["headers"]
        assert kwargs["allow_redirects"] is False
        if url == signed_link:
            assert headers["Cookie"] == "session=secret-cookie"
            response = SimpleNamespace(is_redirect=True, headers={"Location": "https://cdn.example/file"})
        else:
            assert url == "https://cdn.example/file"
            assert "Cookie" not in headers
            response = SimpleNamespace(is_redirect=False, status_code=200, headers={}, iter_content=lambda _: [SRT])
        return nullcontext(response)

    monkeypatch.setattr(native.requests, "get", get_file)
    payload = {"path": language["path"], "site": "mp:7"}
    assert client.post("/subtitles/download", json={**payload, "path": signed_link}).json()["success"] is False
    downloaded = client.post("/subtitles/download", json=payload).json()["data"]
    assert downloaded["filename"] == "ABC-123.srt"
    assert base64.b64decode(downloaded["content"]) == SRT

    plugin._subtitle_config = service.settings({"subtitle_mp_sites": ["mp:7"]})
    monkeypatch.setattr(service.PROVIDERS["subtitlecat"], "search", lambda number, **_: {
        "number": number, "truncated": False, "candidates": [{
            "title": number, "languages": [{"code": "zh-CN", "path": "/subs/123/file.srt"}],
        }],
    })
    combined = client.get("/subtitles/search", params={"number": "ABC-123"}).json()["data"]
    assert [candidate["site"] for candidate in combined["candidates"]] == ["subtitlecat", "mp:7"]

    plugin._subtitle_config = service.settings({"subtitle_external_sources": []})
    assert client.post("/subtitles/download", json=payload).json()["success"] is False
    assert plugin._subtitle_config["externalSources"] == []


def test_moviepilot_mteam_numeric_subtitle_language(monkeypatch):
    import asyncio

    native = _load_entry().subtitles.mpsubtitles
    origin = "https://kp.m-team.cc"
    site = {"id": 5, "name": "馒头", "url": origin, "apikey": "fixture-key"}
    other_site = {"id": 7, "name": "测试 PT", "url": "https://tracker.example"}
    filename = "ABF-412-LTX.srt"
    other_row = SimpleNamespace(site=7, title="ABF-412-LTX", file_name=filename, language="25",
                                subtitle_id="1", size=56920, page_url="", enclosure=other_site["url"], site_ua=None)
    calls = []

    def post(url, **kwargs):
        assert kwargs["allow_redirects"] is False
        assert kwargs["headers"]["x-api-key"] == "fixture-key"
        calls.append(url)
        if url == "https://api.m-team.cc/api/subtitle/search":
            assert kwargs["json"]["keyword"] == "ABF-412"
            data = {"data": [{"id": "72240", "name": "ABF-412-LTX", "filename": filename, "lang": "25",
                              "size": "56920", "createdDate": "2026-12-25 11:52:01", "torrent": {"id": "1"}}]}
        else:
            assert url == "https://api.m-team.cc/api/subtitle/genlink"
            assert kwargs["data"] == {"id": "72240"}
            data = "fixture%2Btoken%3D"
        return SimpleNamespace(status_code=200, json=lambda: {"code": "0", "data": data})

    class SearchChain:
        async def async_search_subtitles_by_title(self, number, *, sites, cache_local):
            assert (number, sites, cache_local) == ("ABF-412", [7], False)
            return [other_row]

    monkeypatch.setitem(sys.modules, "app.chain.search", SimpleNamespace(SearchChain=SearchChain))
    monkeypatch.setattr(native.requests, "post", post)
    sites = {"mp:5": site, "mp:7": other_site}
    result = asyncio.run(native.search("ABF-412", sites, ["zh-CN", "zh-TW"]))
    candidate, = result["candidates"]
    subtitle, = candidate["languages"]
    assert candidate["site"] == "mp:5"
    assert candidate["url"] == f"{origin}/detail/1"
    assert candidate["uploadedAt"] == "2026-12-25 11:52:01"
    assert (subtitle["code"], subtitle["sizeBytes"]) == ("zh-CN", 56920)
    assert len(calls) == 1

    def get_file(url, **kwargs):
        assert url == "https://api.m-team.cc/api/subtitle/dlV2?credential=fixture%2Btoken%3D"
        assert "x-api-key" not in kwargs["headers"]
        return nullcontext(SimpleNamespace(is_redirect=False, status_code=200, headers={},
                                           iter_content=lambda _: [SRT]))

    monkeypatch.setattr(native.requests, "get", get_file)
    downloaded = native.download("mp:5", subtitle["path"], sites)
    assert downloaded["filename"] == filename
    assert base64.b64decode(downloaded["content"]) == SRT

    for value, expected in [(28, "zh-TW"), ("6", "en"), ("15", "ja"), ("16", "ko"), ("18", "und")]:
        assert native._language(value, site) == expected
    assert native._language("25", other_site) == "und"


@pytest.mark.parametrize(("term", "expected_query", "expected_titles"), [
    ("ARM-987", "ARM-987", ["ARM-987"]),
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

    async def native_search(number, sites):
        assert (number, sites) == (term, [4])
        return []

    def get(url, **kwargs):
        assert kwargs["headers"]["Cookie"] == "session=fixture"
        assert kwargs["allow_redirects"] is False
        assert url == f"https://tracker.example/subtitles.php?search={expected_query}"
        return nullcontext(SimpleNamespace(status_code=200, iter_content=lambda _: [markup]))

    monkeypatch.setattr(native, "_search_native", native_search)
    monkeypatch.setattr(native.requests, "get", get)
    result = asyncio.run(native.search(term, {"mp:4": site}, ["zh-CN", "zh-TW"]))
    assert [candidate["title"] for candidate in result["candidates"]] == expected_titles
    assert result["truncated"] is False
    candidate = result["candidates"][0]
    subtitle, = candidate["languages"]
    assert candidate["url"] == f"https://tracker.example/subtitles.php?search={expected_query}"
    assert candidate["uploadedAt"] == "2026-12-20 19:34:10"
    assert subtitle["code"] == "zh-CN"


def test_custom_json_source_search_download_and_public_resolution(monkeypatch):
    service = _load_entry().subtitles
    provider = service.subtitlejson
    site_id = "json-0123456789abcdef"
    config = service.settings({"subtitle_external_sources": [{
        "type": site_id, "name": "字幕接口", "searchUrl": "https://subs.example/api?q={number}",
        "fields": '{"results":"data.items","language":"lang","download":"file"}',
    }]})
    assert config["sites"] == [site_id]
    rows = {"data": {"items": [
        {"title": "ARM-987", "lang": "zh_CN", "file": "https://[invalid.example/subtitle.srt"},
        {"title": "ARM-987", "lang": "zh_CN", "file": "/files/ARM-987.srt", "sizeBytes": 31,
         "url": "https://[invalid.example/subtitle.html"},
        {"title": "ARM-987", "lang": "zh_CN", "file": "https://outside.example/ARM-987.srt"},
    ]}}
    response_bodies = {"/api?q=ARM-987": json.dumps(rows).encode(), "/files/ARM-987.srt": SRT}

    def pool(address, **kwargs):
        assert address == "8.8.8.8"
        assert kwargs["server_hostname"] == kwargs["assert_hostname"] == "subs.example"

        def get(method, path, **options):
            assert method == "GET" and options["headers"]["Host"] == "subs.example"
            assert options["redirect"] is False
            return SimpleNamespace(status=200, read=lambda *args, **kw: response_bodies[path],
                                   headers={}, close=lambda: None)
        return nullcontext(SimpleNamespace(request=get))

    monkeypatch.setattr(provider, "HTTPSConnectionPool", pool)
    monkeypatch.setattr(provider.socket, "getaddrinfo", lambda *args, **kwargs: [(None, None, None, None, ("8.8.8.8", 443))])
    candidate, = service.search("ARM-987", config)["candidates"]
    subtitle, = candidate["languages"]
    assert (candidate["site"], subtitle["code"]) == (site_id, "zh-CN")
    assert candidate["url"] == ""
    download = service.download(site_id, subtitle["path"], config)
    assert download["filename"] == "ARM-987.srt"
    assert base64.b64decode(download["content"]) == SRT

    response_bodies["/api?q=Sample%20%26%20Title"] = json.dumps(rows).encode()
    keyword_result = service.search("Sample & Title", config)
    assert [item["title"] for item in keyword_result["candidates"]] == ["ARM-987"]

    monkeypatch.setattr(provider, "MAX_RESULTS", 1)
    assert service.search("ARM-987", config)["truncated"] is False
    rows["data"]["items"].append({"title": "ARM-987", "lang": "zh_CN", "file": "/files/other.srt"})
    response_bodies["/api?q=ARM-987"] = json.dumps(rows).encode()
    assert service.search("ARM-987", config)["truncated"] is True

    monkeypatch.setattr(provider.socket, "getaddrinfo", lambda *args, **kwargs: [(None, None, None, None, ("127.0.0.1", 443))])
    with pytest.raises(service.SubtitleError, match="不在公网"):
        service.search("ARM-987", config)
