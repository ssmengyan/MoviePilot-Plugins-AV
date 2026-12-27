"""字幕补全走真实队列、临时 SQLite、媒体目录和字幕源统一接口。"""

import io
import json
import zipfile
from types import SimpleNamespace

import pytest

from test_api_scrape import FakeRequest, _load_entry, call
from test_tasks_queue import make_engine, make_entry, seed

SRT = b"1\n00:00:01,500 --> 00:00:02,500\nTesting\n"


@pytest.fixture
def scene(monkeypatch, tmp_path, tasks_mod, store_mod):
    api = _load_entry()
    engine, store, _, _ = make_engine(tasks_mod, store_mod, tmp_path)
    plugin = api.AVHelper()
    plugin._store = store
    plugin._proxy = ""
    plugin._subtitle_auto = True
    plugin.chain = None
    plugin._batch_index_cache = (0.0, {})
    engine.plugin.schedule_subtitles = plugin.schedule_subtitles
    plugin.global_rule = lambda: {"savePath": str(tmp_path)}
    lib = api.emby.EmbyLibrary("http://example.invalid", "test")
    plugin.emby = lambda: lib
    index = {}
    lib._build = lambda: dict(index)
    video = tmp_path / "IPZZ-961.mp4"
    video.write_bytes(b"video")
    item = {"Id": "42", "Name": "IPZZ-961", "Path": str(video),
            "MediaSources": [{"Id": "1", "Path": str(video), "MediaStreams": [{"Type": "Video"}]}]}

    def publish():
        index["IPZZ961"] = {"id": "42", "name": "IPZZ-961", "path": str(video),
                            "versions": api.emby.extract_item_versions(item)}
        lib.invalidate()

    publish()
    calls = []
    refresh = []
    plugin.emby_client = lambda: SimpleNamespace(
        refresh_item=lambda item_id, replace: (refresh.append((item_id, replace)) or True, ""))
    scheduled = []
    monkeypatch.setattr(api, "add_plugin_once_job", lambda *a, **kw: scheduled.append(a))

    async def search(number, config, **kw):
        calls.append(number)
        return {"candidates": [{"site": "subtitlecat", "languages": [
            {"code": "ja", "path": "ja"}, {"code": "zh-TW", "path": "tw"},
            {"code": "zh-CN", "path": ""}, {"code": "zh-CN", "path": "cn"}]}]}

    def download(site, path, config, **kw):
        calls.append(path)
        return api.subtitles.subtitlecat.browser_file("untrusted/../../file.srt", SRT)

    monkeypatch.setattr(api.subtitles, "search_all", search)
    monkeypatch.setattr(api.subtitles, "download", download)
    payload = {"id": "42", "itemId": "42", "sourceId": "1", "number": "IPZZ-961", "path": "../ignored"}
    return SimpleNamespace(**locals())


def version(scene):
    return scene.plugin.api_library()["items"][0]["lib"]["versions"][0]


def submit(scene):
    return call(scene.plugin.api_library_subtitles(FakeRequest(scene.payload)))


def test_alias_rows_cannot_submit_the_same_source_twice(scene):
    original = scene.index["IPZZ961"]
    other = {**original["versions"][0], "itemId": "44", "path": "IPZZ-961-LTX.mp4"}
    alias = {"id": "44", "name": "IPZZ-961", "versions": [other]}
    original["versions"].append(other)
    rows = scene.api.emby.library_rows({"ALT90": alias, **scene.index})
    assert [r["number"] for r in rows] == ["IPZZ-961"]
    assert len(rows[0]["lib"]["versions"]) == 2


def test_filename_and_title_agree_over_provider_id(scene):
    scene.index["ALT90"] = scene.index.pop("IPZZ961")
    assert submit(scene)["success"]
    assert scene.calls == ["IPZZ-961", "cn"]


def test_manual_uses_server_path_language_order_and_no_overwrite(scene):
    assert version(scene)["canFetch"]
    assert submit(scene)["success"]
    assert scene.calls == ["IPZZ-961", "cn"]
    assert scene.refresh == [("42", False)]
    assert scene.video.with_suffix(".zh-CN.srt").read_bytes() == SRT
    assert version(scene)["subtitles"] == ["external"]
    assert not submit(scene)["success"]
    assert len(scene.calls) == 2


@pytest.mark.parametrize("kind", ["embedded", "external", "tagged", "unknown", "filename", "sidecar"])
def test_already_present_or_unknown_blocks_download(scene, kind):
    streams = scene.item["MediaSources"][0]["MediaStreams"]
    if kind == "tagged":
        scene.store.download_upsert("IPZZ-961", version_tags={"is_zh_sub": True}, state="downloaded")
    elif kind == "unknown":
        streams.clear()
    elif kind == "filename":
        scene.item["MediaSources"][0]["Path"] = str(scene.video.with_name("IPZZ-961-UC.mp4"))
    elif kind == "sidecar":
        scene.video.with_suffix(".zh-Hans.default.ass").write_bytes(b"present")
    else:
        streams.append({"Type": "Subtitle", "IsExternal": kind == "external"})
    scene.publish()
    expected = {"unknown": [], "filename": ["tagged"], "sidecar": ["external"]}
    assert version(scene)["subtitles"] == expected.get(kind, [kind])
    assert not submit(scene)["success"] and not scene.calls


def test_reject_changed_source_and_out_of_root(scene):
    scene.payload["sourceId"] = "2"
    assert not submit(scene)["success"]
    scene.payload["sourceId"] = "1"
    scene.plugin.global_rule = lambda: {"savePath": str(scene.video.parent / "elsewhere")}
    assert not submit(scene)["success"] and not scene.calls


def test_queue_delay_reload_and_multiversion(scene):
    old = scene.video.with_name("IPZZ-961-old.mp4")
    old.write_bytes(b"old")
    scene.index.clear()
    seed(scene.store, make_entry(state="done", progress=100, replace_old_paths=[str(old)]))
    scene.engine.queue(fresh=True)
    assert len(scene.scheduled) == 1 and not scene.calls
    scene.plugin.job_subtitles()
    assert scene.store.kv_get("subtitle_pending") and not scene.calls
    scene.item["MediaSources"].append({"Id": "2", "Path": str(old), "MediaStreams": [{"Type": "Video"}]})
    scene.publish()
    scene.plugin.job_subtitles()
    scene.plugin.job_subtitles()
    assert not scene.store.kv_get("subtitle_pending")
    assert scene.calls == ["IPZZ-961", "cn"]
    assert not old.with_suffix(".zh-CN.srt").exists()
    assert scene.video.with_suffix(".zh-CN.srt").read_bytes() == SRT


@pytest.mark.parametrize("kind", ["hint", "disabled", "canceled", "failed"])
def test_queue_skips_non_targets(scene, kind):
    scene.plugin._subtitle_auto = kind != "disabled"
    state = kind if kind in {"canceled", "failed"} else "done"
    seed(scene.store, make_entry(state=state, progress=100, cnsub=kind == "hint"))
    scene.engine.queue(fresh=True)
    assert not scene.scheduled
    if kind == "hint":
        assert json.loads(scene.store.download_map()["IPZZ961"]["version_tags"])["is_zh_sub"]
        assert version(scene)["subtitles"] == ["tagged"]


def test_concurrent_sidecar_is_preserved(scene, monkeypatch):
    target = scene.video.with_suffix(".srt")

    def race(*a, **kw):
        target.write_bytes(b"existing")
        return scene.download(*a, **kw)

    monkeypatch.setattr(scene.api.subtitles, "download", race)
    assert not submit(scene)["success"]
    assert target.read_bytes() == b"existing" and not scene.video.with_suffix(".zh-CN.srt").exists()


def test_zip_reads_only_one_text_member(scene):
    def archive(names):
        body = io.BytesIO()
        with zipfile.ZipFile(body, "w") as z:
            for name in names:
                z.writestr(name, SRT)
        return scene.api.subtitles.subtitlecat.browser_file("test.zip", body.getvalue())

    read = scene.api.librarysubs._text_file
    assert read(archive(["../../IPZZ-961.srt", "ignored.exe"]), "IPZZ-961") == (".srt", SRT)
    with pytest.raises(ValueError):
        read(archive(["IPZZ-961.en.srt", "IPZZ-961.zh.srt"]), "IPZZ-961")
    with pytest.raises(ValueError):
        read(archive(["IPZZ-962.srt"]), "IPZZ-961")


def batch(scene, **data):
    return call(scene.plugin.api_subtitle_batch(FakeRequest(data)))


def finish(scene):
    runner = scene.plugin._batch_runner()
    runner.worker.join(timeout=5)
    assert not runner.worker.is_alive()
    return scene.plugin.api_subtitle_progress()["data"]


def test_batch_rechecks_selection_deduplicates_and_skips_existing(scene):
    other = dict(scene.payload, itemId="999")
    items = [scene.payload, scene.payload, other]
    result = batch(scene, action="start", items=items)
    assert result["success"] and result["data"]["total"] == 2
    stats = finish(scene)
    assert stats["done"] == 2 and stats["saved"] == stats["skipped"] == 1
    assert scene.video.with_suffix(".zh-CN.srt").read_bytes() == SRT
    assert scene.refresh == [("42", False)]
    assert batch(scene, action="start", items=items)["success"]
    assert finish(scene)["skipped"] == 2
    assert scene.calls == ["IPZZ-961", "cn"]


def test_batch_cancel_is_job_scoped_and_prevents_pending_write(scene, monkeypatch):
    import threading

    entered, release = threading.Event(), threading.Event()

    async def slow(*args, **kw):
        entered.set()
        assert release.wait(5)
        return await scene.search(*args, **kw)

    monkeypatch.setattr(scene.api.subtitles, "search_all", slow)
    job = batch(scene, action="start", items=[scene.payload])["data"]["job"]
    try:
        assert entered.wait(3)
        assert not batch(scene, action="start", items=[scene.payload])["success"]
        assert not batch(scene, action="stop", job="older")["success"]
        assert batch(scene, action="stop", job=job)["data"]["status"] == "stopping"
    finally:
        release.set()
    assert finish(scene)["status"] == "stopped"
    assert not scene.video.with_suffix(".zh-CN.srt").exists()
    assert not scene.refresh


def test_batch_continues_after_error_and_no_match(scene, monkeypatch):
    items = [scene.payload]
    for key in ("2", "3"):
        file = scene.tmp_path / ("IPZZ-961-part" + key + ".mp4")
        file.write_bytes(b"video")
        scene.item["MediaSources"].append(dict(scene.item["MediaSources"][0], Id=key, Path=str(file)))
        items.append(dict(scene.payload, sourceId=key))
    scene.publish()
    attempts = []

    async def search(*args, **kw):
        attempts.append(1)
        if len(attempts) == 1:
            raise OSError("private error")
        if len(attempts) == 2:
            return {"candidates": []}
        return await scene.search(*args, **kw)

    monkeypatch.setattr(scene.api.subtitles, "search_all", search)
    scene.plugin._batch_runner().gap = 0
    assert batch(scene, action="start", items=items)["success"]
    stats = finish(scene)
    assert stats["done"] == 3 and stats["status"] == "done"
    assert stats["failed"] == stats["missing"] == stats["saved"] == 1
    assert len(stats["issues"]) == 2 and "private error" not in str(stats)


@pytest.mark.parametrize("items", [None, [], [{}], [None], [{"path": "/tmp/video.mp4"}]])
def test_batch_refuses_invalid_selection(scene, items):
    assert not batch(scene, action="start", items=items)["success"]
    assert scene.plugin.api_subtitle_progress()["data"]["status"] == "idle"


def test_batch_does_not_use_stale_index(scene, monkeypatch):
    monkeypatch.setattr(type(scene.lib), "index_stale", property(lambda _: True))
    assert batch(scene, action="start", items=[scene.payload])["success"]
    assert finish(scene)["status"] == "error"
    assert not scene.calls
