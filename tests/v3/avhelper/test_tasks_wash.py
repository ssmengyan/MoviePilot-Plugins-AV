"""洗版收尾：删旧媒体文件的四重校验、洗版方式归一与 PT 广场直下（0.11.0 阶段二/三）。

`tests/` 会随公开仓库发布，这里所有路径都是 `tmp_path` 下的临时目录，
不出现任何真实媒体库坐标。
"""

from types import SimpleNamespace

import pytest


class FakeChain:
    """宿主下载链替身：只实现 `download()`。"""

    def __init__(self, result=("qb", "HASH123", "layout", "添加下载成功")):
        self.result = result
        self.calls = []

    def download(self, **kwargs):
        self.calls.append(kwargs)
        return self.result


class FakeNotifier:
    def __init__(self):
        self.started = []

    def download_start(self, number, cand, image=""):
        self.started.append((number, dict(cand), image))
        return {"title": "开始下载"}


class FakeEmbyClient:
    def __init__(self):
        self.refreshed = 0

    def refresh_library(self):
        self.refreshed += 1
        return True


class FakePlugin:
    def __init__(self, *, chain=None, lookup=None, client=None, rule=None):
        self.chain = chain or FakeChain()
        self._proxy = ""
        self._lookup = lookup
        self._client = client
        self._rule = rule or {"savePath": "/media/9kg/avi", "category": "avi",
                              "downloader": "qb", "prefSites": []}

    def global_rule(self):
        return dict(self._rule)

    def emby(self):
        return SimpleNamespace(lookup=lambda number: self._lookup)

    def emby_client(self):
        return self._client

    def thumbs_of(self, numbers):
        return {}

    def image_url(self, url):
        return f"/img?url={url}"


def make_engine(tasks_mod, store, plugin):
    """造一个 TaskEngine（限流器与通知器都是最小替身）。"""
    engine = tasks_mod.TaskEngine(plugin, store, SimpleNamespace(), FakeNotifier())
    engine.searcher.resolve = lambda content, site=None: (b"torrent-bytes", "")
    return engine


@pytest.fixture
def store(store_mod, tmp_path):
    instance = store_mod.Store(db_path=tmp_path / "avhelper.db")
    instance.init()
    return instance


# ---------------------------------------------------------------------------
# 一、容器路径映射
# ---------------------------------------------------------------------------


class TestContainerPath:
    def test_emby_media_prefix_maps_to_lowercase(self, tasks_mod):
        assert tasks_mod.container_media_path("/Media/9kg/avi/x.mkv") == "/media/9kg/avi/x.mkv"

    def test_lowercase_prefix_untouched(self, tasks_mod):
        assert tasks_mod.container_media_path("/media/9kg/avi/x.mkv") == "/media/9kg/avi/x.mkv"

    def test_windows_separators_normalised(self, tasks_mod):
        assert tasks_mod.container_media_path("\\media\\9kg\\avi\\x.mkv") == "/media/9kg/avi/x.mkv"

    def test_empty(self, tasks_mod):
        assert tasks_mod.container_media_path(None) == ""
        assert tasks_mod.container_media_path("  ") == ""


# ---------------------------------------------------------------------------
# 二、四重校验
# ---------------------------------------------------------------------------


class TestSafeDelete:
    @staticmethod
    def _new_video(root):
        path = root / "SNIS-896-LTX.mkv"
        path.write_bytes(b"new")
        return [str(path)]

    def test_requires_new_video(self, tasks_mod, tmp_path):
        old = tmp_path / "SNIS-896.mkv"
        old.write_bytes(b"old")
        result = tasks_mod.safe_delete_old_media([str(old)], allowed_roots=[str(tmp_path)])
        assert not result["deleted"]
        assert old.read_bytes() == b"old"

    def test_same_stem_keeps_shared_nfo(self, tasks_mod, tmp_path):
        old = tmp_path / "SNIS-896.mkv"
        new = tmp_path / "SNIS-896.mp4"
        shared = tmp_path / "SNIS-896.nfo"
        for path in (old, new, shared):
            path.write_bytes(b"video")
        tasks_mod.safe_delete_old_media([str(old)], new_paths=[str(new)], allowed_roots=[str(tmp_path)])
        assert new.exists() and shared.exists() and not old.exists()

    def test_deletes_video_and_companion_nfo(self, tasks_mod, tmp_path):
        root = tmp_path / "media"
        folder = root / "SNIS-896"
        folder.mkdir(parents=True)
        old = folder / "SNIS-896.mkv"
        old.write_bytes(b"old")
        nfo = old.with_suffix(".nfo")
        nfo.write_bytes(b"nfo")
        keep = folder / "SNIS-896.srt"
        keep.write_bytes(b"srt")

        result = tasks_mod.safe_delete_old_media([str(old)], new_paths=self._new_video(root),
                                                 allowed_roots=[str(root)])
        assert result["deleted"] == [str(old.resolve()), str(nfo.resolve())]
        assert not old.exists() and not nfo.exists()
        # 同目录的非目标文件不动
        assert keep.exists()
        assert folder.exists()

    def test_removes_empty_parent_only(self, tasks_mod, tmp_path):
        root = tmp_path / "media"
        folder = root / "SNIS-896"
        folder.mkdir(parents=True)
        old = folder / "SNIS-896.mkv"
        old.write_bytes(b"old")
        result = tasks_mod.safe_delete_old_media([str(old)], new_paths=self._new_video(root),
                                                 allowed_roots=[str(root)])
        assert result["deleted"] == [str(old.resolve())]
        assert not folder.exists()

    def test_rejects_path_outside_root(self, tasks_mod, tmp_path):
        root = tmp_path / "media"
        root.mkdir()
        outside = tmp_path / "other" / "x.mkv"
        outside.parent.mkdir()
        outside.write_bytes(b"x")
        result = tasks_mod.safe_delete_old_media([str(outside)], allowed_roots=[str(root)])
        assert result["deleted"] == []
        assert result["skipped"][0]["reason"] == "不在允许的媒体根目录内"
        assert outside.exists()

    def test_rejects_root_itself(self, tasks_mod, tmp_path):
        root = tmp_path / "media"
        root.mkdir()
        result = tasks_mod.safe_delete_old_media([str(root)], allowed_roots=[str(root)])
        assert result["deleted"] == []
        assert result["skipped"][0]["reason"] == "不在允许的媒体根目录内"
        assert root.exists()

    def test_rejects_directory(self, tasks_mod, tmp_path):
        root = tmp_path / "media"
        folder = root / "SNIS-896"
        folder.mkdir(parents=True)
        result = tasks_mod.safe_delete_old_media([str(folder)], allowed_roots=[str(root)])
        assert result["deleted"] == []
        assert result["skipped"][0]["reason"] == "不是文件（目录或已不存在）"
        assert folder.exists()

    def test_rejects_non_media_file(self, tasks_mod, tmp_path):
        root = tmp_path / "media"
        root.mkdir()
        text = root / "notes.txt"
        text.write_bytes(b"x")
        result = tasks_mod.safe_delete_old_media([str(text)], allowed_roots=[str(root)])
        assert result["deleted"] == []
        assert result["skipped"][0]["reason"] == "不是媒体文件"
        assert text.exists()

    def test_skips_when_same_as_new_file(self, tasks_mod, tmp_path):
        root = tmp_path / "media"
        root.mkdir()
        fresh = root / "SNIS-896-LTX.mkv"
        fresh.write_bytes(b"new")
        result = tasks_mod.safe_delete_old_media([str(fresh)], new_paths=[str(fresh)],
                                                 allowed_roots=[str(root)])
        assert result["deleted"] == []
        assert result["skipped"][0]["reason"] == "与新下载文件同路径"
        assert fresh.exists()

    def test_no_roots_means_no_delete(self, tasks_mod, tmp_path, monkeypatch):
        monkeypatch.setattr(tasks_mod, "DEFAULT_MEDIA_ROOTS", ())
        root = tmp_path / "media"
        root.mkdir()
        old = root / "SNIS-896.mkv"
        old.write_bytes(b"old")
        result = tasks_mod.safe_delete_old_media([str(old)])
        assert result["deleted"] == []
        assert "媒体根目录" in result["message"]
        assert old.exists()

    def test_message_counts_deleted_files(self, tasks_mod, tmp_path):
        root = tmp_path / "media"
        root.mkdir()
        old = root / "SNIS-896.mkv"
        old.write_bytes(b"old")
        result = tasks_mod.safe_delete_old_media([str(old)], new_paths=self._new_video(root),
                                                 allowed_roots=[str(root)])
        assert result["message"] == "已删除 1 个旧文件"


# ---------------------------------------------------------------------------
# 三、洗版方式与下单快照
# ---------------------------------------------------------------------------


class TestWashMode:
    @pytest.mark.parametrize("value,expected", [
        ("merge", "merge"), (" MERGE ", "merge"), ("replace", "replace"),
        ("Replace", "replace"), ("", ""), (None, ""), ("other", ""), (1, ""),
    ])
    def test_normalisation(self, tasks_mod, value, expected):
        assert tasks_mod.wash_mode_of(value) == expected

    def test_snapshot_empty_when_not_in_library(self, tasks_mod, store):
        plugin = FakePlugin(lookup=None)
        engine = make_engine(tasks_mod, store, plugin)
        assert engine._wash_snapshot("SNIS-896", "") == ("", [], [])

    def test_snapshot_defaults_to_merge_for_owned_number(self, tasks_mod, store):
        entry = {"id": "900", "item_ids": ["900", "901"],
                 "versions": [{"path": "/media/9kg/avi/a.mkv", "res": "1080P"},
                              {"path": "/media/9kg/avi/b.mkv", "res": "4K"}]}
        engine = make_engine(tasks_mod, store, FakePlugin(lookup=entry))
        mode, paths, ids = engine._wash_snapshot("SNIS-896", "")
        assert mode == "merge"
        assert paths == ["/media/9kg/avi/a.mkv", "/media/9kg/avi/b.mkv"]
        assert ids == ["900", "901"]

    def test_snapshot_keeps_explicit_replace(self, tasks_mod, store):
        entry = {"id": "900", "versions": [{"path": "/media/9kg/avi/a.mkv"}]}
        engine = make_engine(tasks_mod, store, FakePlugin(lookup=entry))
        mode, paths, ids = engine._wash_snapshot("SNIS-896", "replace")
        assert mode == "replace"
        assert paths == ["/media/9kg/avi/a.mkv"]
        assert ids == ["900"]


# ---------------------------------------------------------------------------
# 四、PT 广场直下
# ---------------------------------------------------------------------------


class TestDownloadDirect:
    def _ticket(self):
        return {
            "site_name": "馒头",
            "number": "SNIS-896",
            "actor": "三上悠亚",
            "thumb": "/img?url=cover",
            "cand": {"title": "SNIS-896-LTX 4K", "spec": "2160p / H265 / AI破解",
                     "size": "12.3 GB", "site": "馒头", "_site_name": "馒头",
                     "_enclosure": "[recipe]https://api.m-team.cc/genDlToken",
                     "_page_url": "https://kp.m-team.cc/detail/1"},
        }

    def test_empty_ticket_is_rejected(self, tasks_mod, store):
        engine = make_engine(tasks_mod, store, FakePlugin())
        result = engine.download_direct({})
        assert result["ok"] is False
        assert result["success"] is False
        assert "刷新列表" in result["message"]

    def test_ticket_without_candidate_is_rejected(self, tasks_mod, store):
        engine = make_engine(tasks_mod, store, FakePlugin())
        result = engine.download_direct({"number": "SNIS-896"})
        assert result["ok"] is False

    def test_download_writes_queue_and_ledger(self, tasks_mod, store):
        plugin = FakePlugin()
        engine = make_engine(tasks_mod, store, plugin)
        result = engine.download_direct(self._ticket())
        assert result["ok"] is True and result["success"] is True
        assert result["hash"] == "HASH123"
        assert result["number"] == "SNIS-896"
        queue = store.kv_get(tasks_mod.QUEUE_KEY, [])
        assert len(queue) == 1
        assert queue[0]["hash"] == "HASH123"
        assert queue[0]["number"] == "SNIS-896"
        # 未入库的新片：不写洗版字段
        assert "wash_mode" not in queue[0]
        ledger = store.download_map(("plugin",)) if hasattr(store, "download_map") else {}
        assert "SNIS896" in ledger

    def test_replace_mode_records_old_paths(self, tasks_mod, store):
        entry = {"id": "900", "item_ids": ["900"],
                 "versions": [{"path": "/media/9kg/avi/old.mkv", "res": "1080P"}]}
        engine = make_engine(tasks_mod, store, FakePlugin(lookup=entry))
        result = engine.download_direct(self._ticket(), wash_mode="replace")
        assert result["ok"] is True
        row = store.kv_get(tasks_mod.QUEUE_KEY, [])[0]
        assert row["wash_mode"] == "replace"
        assert row["replace_old_paths"] == ["/media/9kg/avi/old.mkv"]
        assert row["old_emby_ids"] == ["900"]

    def test_snapshot_precedes_external_submission(self, tasks_mod, store, tmp_path):
        old = tmp_path / "SNIS-896.mkv"
        old.write_bytes(b"initial")
        plugin = FakePlugin(lookup={"id": "1", "versions": [{"path": str(old)}]})
        engine = make_engine(tasks_mod, store, plugin)

        def accept(**kwargs):
            old.write_bytes(b"changed during submission")
            return "qb", "HASH123", "", "ok"

        plugin.chain.download = accept
        assert engine.download_direct(self._ticket(), wash_mode="replace")["ok"]
        entry = store.kv_get(tasks_mod.QUEUE_KEY, [])[0]
        assert entry["old_file_ids"][old.as_posix()][2] == len(b"initial")

    def test_downloader_rejection_reports_failure(self, tasks_mod, store):
        plugin = FakePlugin(chain=FakeChain(result=None))
        engine = make_engine(tasks_mod, store, plugin)
        result = engine.download_direct(self._ticket())
        assert result["ok"] is False
        assert "下载器" in result["message"]
        assert store.kv_get(tasks_mod.QUEUE_KEY, []) == []


# ---------------------------------------------------------------------------
# 五、完成后的洗版收尾
# ---------------------------------------------------------------------------


class TestWashAfterDone:
    def test_legacy_replace_preserves_old(self, tasks_mod, store, tmp_path, monkeypatch):
        monkeypatch.setattr(tasks_mod, "safe_delete_old_media", lambda *a, **kw: pytest.fail("旧记录不得删旧"))
        root = tmp_path / "media"
        root.mkdir()
        old = root / "SNIS-896.mkv"
        old.write_bytes(b"old")
        client = FakeEmbyClient()
        engine = make_engine(tasks_mod, store, FakePlugin(client=client))
        engine._media_roots = lambda entry: [str(root)]
        engine._wash_after_done({
            "number": "SNIS-896", "wash_mode": "replace",
            "replace_old_paths": [str(old)], "savePath": str(root), "hash": "",
        })
        assert old.exists()
        assert client.refreshed == 0

    @pytest.mark.parametrize("case", [
        "query_failed", "directory", "empty", "hardlink", "same", "wrong_number",
        "truncated", "incomplete", "old_changed", "title_only", "multiple_old", "valid",
    ])
    def test_verify_files_before_cleanup(self, tasks_mod, store, tmp_path, monkeypatch, case):
        old = tmp_path / "SNIS-896.mkv"
        old.write_bytes(b"old")
        new = tmp_path / ("ABF-125.mkv" if case == "wrong_number" else "SNIS-896-LTX.mkv")
        if case == "hardlink":
            new.hardlink_to(old)
        elif case == "directory":
            new.mkdir()
        elif case == "same":
            new = old
        else:
            new.write_bytes(b"" if case == "empty" else b"new")
        lookup = {"id": "900", "versions": [{"path": str(old)}]}
        if case == "multiple_old":
            lookup["versions"].append({"path": str(tmp_path / "SNIS-896-C.mkv")})
        engine = make_engine(tasks_mod, store, FakePlugin(lookup=lookup))
        entry = dict(engine._prepare_wash("SNIS-896", "replace"),
                     number="SNIS-896", savePath=str(tmp_path), hash="ABC")
        if case == "old_changed":
            old.write_bytes(b"replacement")
        torrent = {"content_path": "" if case == "title_only" else str(new), "name": new.name,
                   "amount_left": int(case == "incomplete"), "size": 4 if case == "truncated" else 3}
        engine._query_torrents = lambda hashes: ({"abc": torrent}, case != "query_failed")
        calls = []

        def capture(paths, **kwargs):
            calls.append((paths, kwargs["new_paths"]))
            return {}

        monkeypatch.setattr(tasks_mod, "safe_delete_old_media", capture)
        engine._wash_after_done(entry)
        assert calls == ([([str(old)], [str(new)])] if case == "valid" else [])
        assert old.exists() and new.exists()

    def test_merge_refreshes_and_schedules(self, tasks_mod, store):
        client = FakeEmbyClient()
        scheduled = []
        plugin = FakePlugin(client=client)
        plugin.schedule_merge_versions = lambda number, ids: scheduled.append((number, ids))
        engine = make_engine(tasks_mod, store, plugin)
        engine._wash_after_done({"number": "SNIS-896", "wash_mode": "merge",
                                 "old_emby_ids": ["900"]})
        assert client.refreshed == 1
        assert scheduled == [("SNIS-896", ["900"])]

    def test_no_wash_mode_is_noop(self, tasks_mod, store):
        client = FakeEmbyClient()
        engine = make_engine(tasks_mod, store, FakePlugin(client=client))
        engine._wash_after_done({"number": "SNIS-896"})
        assert client.refreshed == 0
