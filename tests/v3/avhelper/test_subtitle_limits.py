"""字幕搜索的跨站节流、主机冷却和分页回归。所有请求均使用本地响应。"""

import asyncio
from contextlib import nullcontext
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from test_api_scrape import _load_entry


def test_pt_sites_finish_in_order_with_one_gap_between_requests(monkeypatch):
    entry = _load_entry()
    native = entry.subtitles.mpsubtitles
    events = []
    limiter = entry.RateLimiter(sleep=lambda _: None)
    monkeypatch.setattr(limiter, "site_gap", lambda: events.append("gap"))
    sites = {f"mp:{i}": {"id": i, "name": str(i), "subtitles": True} for i in (1, 2, 3, 4)}
    limiter.site_cooldown("2")

    def search(*, site, **kwargs):
        events.append("start" + site["name"])
        events.append("end" + site["name"])
        if site["id"] == 3:
            raise RuntimeError("HTTP 429")
        return []

    chain = SimpleNamespace(search_subtitles=search)
    result = asyncio.run(native.search("ABC-123", sites, [], limiter=limiter, chain=chain))
    assert events == ["start1", "end1", "gap", "start3", "end3", "gap", "start4", "end4"]
    assert [error["site"] for error in result["errors"]] == ["mp:2", "mp:3"]


@pytest.mark.parametrize("status", [403, 429])
@pytest.mark.parametrize("stage", ["search", "detail", "head", "continue", "download"])
def test_subtitlecat_block_stops_requests_across_routes(monkeypatch, status, stage):
    entry = _load_entry()
    cat = entry.subtitles.subtitlecat
    plugin = entry.AVHelper()
    plugin.chain = None
    plugin._limiter = entry.RateLimiter(sleep=lambda _: None)
    app = FastAPI()
    for route in plugin.get_api():
        if route["path"].startswith("/subtitles/"):
            app.add_api_route(route["path"], route["endpoint"], methods=route["methods"])
    client = TestClient(app)
    page = ('<table class="sub-table">' + "".join(
        f'<tr><td><a href="/subs/{i}/ABC-123.html">ABC-123</a></td></tr>' for i in range(1, 34)
    ) + '</table>').encode()
    path = "/subs/1/ABC-123.srt"
    detail = f'<div class="sub-single"><a id="download_zh-CN" href="{path}">Download</a></div>'.encode()
    calls = []

    def request(url, *, head=False, **kwargs):
        step = ("head" if head else "search" if url.endswith("index.php") else "download"
                if url.endswith(".srt") else "continue" if int(url.split("/")[-2]) > 8 else "detail")
        calls.append(step)
        body = page if step == "search" else detail
        return nullcontext(SimpleNamespace(status_code=status if step == stage else 200,
                                           headers={}, iter_content=lambda _: [body]))

    monkeypatch.setattr(cat.requests, "get", request)
    monkeypatch.setattr(cat.requests, "head", lambda url, **kw: request(url, head=True, **kw))

    def search():
        return client.get("/subtitles/search", params={"number": "ABC-123"}).json()

    def download():
        return client.post("/subtitles/download", json={"site": "subtitlecat", "path": path}).json()

    result = search()
    if stage in ("continue", "download"):
        cursor = result["data"]["scans"][0]["cursor"]
        payload = {"site": "subtitlecat", "cursor": cursor}
        result = download() if stage == "download" else client.post("/subtitles/continue", json=payload).json()
    assert not result["success"] and str(status) in result["message"]
    assert 1 <= calls.count(stage) <= 2
    assert plugin.limiter.cooling("www.subtitlecat.com") > 0
    count = len(calls)
    assert not search()["success"]
    assert not download()["success"]
    if stage in ("continue", "download"):
        assert not client.post("/subtitles/continue", json=payload).json()["success"]
    assert len(calls) == count


@pytest.mark.parametrize(("meta", "more"), [
    ({"total": "53"}, True), ({"totalCount": 20}, False),
    ({"totalPages": 2}, True), ({"totalPages": 1}, False), ({}, True),
])
def test_mteam_first_page_metadata_and_timestamps(monkeypatch, meta, more):
    entry = _load_entry()
    native = entry.subtitles.mpsubtitles
    site = {"id": 7, "name": "PT", "url": "https://kp.m-team.cc", "apikey": "fixture"}
    rows = [{"id": i, "name": "ABC-123", "lang": 25 if i < 4 else 6} for i in range(20)]
    rows[0]["createdDate"] = 1735689600
    rows[1]["createdDate"] = "1735689600123"
    rows[2]["lastModifiedDate"] = "2025-01-02 00:00:00"
    rows[3]["createdDate"] = 1735689600.5
    monkeypatch.setattr(native, "_mteam_request", lambda *a, **kw: {**meta, "data": rows})
    result = asyncio.run(native.search("ABC-123", {"mp:7": site}, ["zh-CN"],
                                       limiter=entry.RateLimiter(sleep=lambda _: None)))
    assert result["truncated"] is more
    assert [item["uploadedAt"] for item in result["candidates"]] == [
        "2025-01-01 00:00:00+00:00", "2025-01-01 00:00:00.123000+00:00", "2025-01-02 00:00:00",
        "2025-01-01 00:00:00.500000+00:00",
    ]


def test_subtitlecat_cooldown_preserves_other_sources(monkeypatch):
    entry = _load_entry()
    service = entry.subtitles
    limiter = entry.RateLimiter(sleep=lambda _: None)
    limiter.note_blocked(service.subtitlecat.ORIGIN, reason="HTTP 429")
    monkeypatch.setattr(service.subtitlecat.requests, "get", lambda *a, **kw: pytest.fail("unexpected retry"))
    config = service.settings({"subtitle_mp_sites": ["mp:7"]})
    site = {"id": 7, "name": "PT", "url": "https://kp.m-team.cc", "apikey": "fixture"}
    monkeypatch.setattr(service.mpsubtitles, "sources", lambda chain: {"mp:7": site})
    monkeypatch.setattr(service.mpsubtitles, "_mteam_request", lambda *a, **kw: [
        {"id": 1, "name": "ABC-123", "lang": 25},
    ])
    result = asyncio.run(service.search_all("ABC-123", config, limiter=limiter))
    assert [row["site"] for row in result["candidates"]] == ["mp:7"]
    assert "429" in result["errors"][0]["error"]
    assert not result["truncated"]
