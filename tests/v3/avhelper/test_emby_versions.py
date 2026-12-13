"""Emby 库内版本画像与升级对比（0.11.0 阶段二）单测。

覆盖 `emby.extract_item_versions()` 的分辨率来源（视频流优先、文件名兜底）、
版本特征判定、`version_summary()` 的摘要口径，`compare_upgrade()` 的升级提示，
以及 `EmbyLibrary._build()` 把同一番号的多条独立条目归并进同一份画像。
"""


def item(item_id, name, path, *, sources=None, created="2026-11-20T10:00:00.0000000Z"):
    """造一条 Emby 条目（形状与 `/emby/Items` 返回一致）。"""
    data = {"Id": str(item_id), "Name": name, "Path": path, "DateCreated": created,
            "ProviderIds": {}}
    if sources is not None:
        data["MediaSources"] = sources
    return data


def source(path, *, width=0, height=0, source_id="1", display=""):
    """造一条 `MediaSources`（视频流按 Emby 的形状放在 `MediaStreams` 里）。"""
    return {
        "Id": source_id,
        "Path": path,
        "Name": path.rsplit("/", 1)[-1],
        "MediaStreams": [{
            "Type": "Video",
            "Width": width,
            "Height": height,
            "DisplayTitle": display or f"{width}x{height}",
        }],
    }


class TestExtractVersions:
    def test_stream_resolution_4k(self, emby_mod):
        rows = emby_mod.extract_item_versions(item(
            "1", "SNIS-896", "/media/9kg/avi/SNIS-896-LTX.mkv",
            sources=[source("/media/9kg/avi/SNIS-896-LTX.mkv", width=3840, height=2160)]))
        assert len(rows) == 1
        assert rows[0]["res"] == "4K"
        assert rows[0]["aiUncensored"] is True
        assert rows[0]["cnsub"] is False
        assert rows[0]["sourceId"] == "1"
        assert rows[0]["path"] == "/media/9kg/avi/SNIS-896-LTX.mkv"

    def test_stream_resolution_1080p_and_720p(self, emby_mod):
        rows = emby_mod.extract_item_versions(item(
            "1", "A", "/m/a.mkv",
            sources=[source("/m/a.mkv", width=1920, height=1080, source_id="1"),
                     source("/m/b.mkv", width=1280, height=720, source_id="2")]))
        assert [row["res"] for row in rows] == ["1080P", "720P"]

    def test_stream_missing_falls_back_to_filename(self, emby_mod):
        rows = emby_mod.extract_item_versions(item(
            "1", "SNIS-896", "/media/9kg/avi/SNIS-896-C_4K.mkv",
            sources=[{"Id": "1", "Path": "/media/9kg/avi/SNIS-896-C_4K.mkv"}]))
        assert rows[0]["res"] == "4K"
        assert rows[0]["cnsub"] is True

    def test_no_media_sources_uses_top_path(self, emby_mod):
        rows = emby_mod.extract_item_versions(
            item("1", "SNIS-896", "/media/9kg/avi/SNIS-896-UC_中字.mp4"))
        assert len(rows) == 1
        assert rows[0]["path"] == "/media/9kg/avi/SNIS-896-UC_中字.mp4"
        assert rows[0]["cnsub"] is True
        assert rows[0]["uncensored"] is True
        assert rows[0]["res"] == ""

    def test_flags_from_name_and_title(self, emby_mod):
        rows = emby_mod.extract_item_versions(item(
            "1", "SNIS-896 中文字幕", "/media/9kg/avi/SNIS-896.mkv"))
        assert rows[0]["cnsub"] is True
        assert rows[0]["aiUncensored"] is False

    def test_non_dict_item_is_empty(self, emby_mod):
        assert emby_mod.extract_item_versions(None) == []


class TestVersionSummary:
    def test_summary_order(self, emby_mod):
        rows = [
            {"res": "1080P", "cnsub": True, "aiUncensored": False, "uncensored": False},
            {"res": "4K", "cnsub": True, "aiUncensored": True, "uncensored": True},
        ]
        assert emby_mod.version_summary(rows) == "1080P · 中字 / 4K · AI破解 · 中字"

    def test_summary_plain_uncensored(self, emby_mod):
        rows = [{"res": "1080P", "cnsub": False, "aiUncensored": False,
                 "uncensored": True}]
        assert emby_mod.version_summary(rows) == "1080P · 破解"

    def test_summary_without_resolution(self, emby_mod):
        assert emby_mod.version_summary([{"res": "", "cnsub": True}]) == "中字"
        assert emby_mod.version_summary([]) == ""


class TestCompareUpgrade:
    LIB_1080_CN = {
        "versions": [{"res": "1080P", "cnsub": True, "aiUncensored": False,
                      "version": {"crackType": "original", "subtitle": "yes"}}],
    }

    def test_not_in_library_returns_empty(self, emby_mod):
        assert emby_mod.compare_upgrade(None, {"res": "2160p"}) == ""
        assert emby_mod.compare_upgrade({}, {"res": "2160p"}) == ""

    def test_resolution_upgrade(self, emby_mod):
        cand = {"res": "2160p", "version": {"crackType": "original", "subtitle": "yes"}}
        assert emby_mod.compare_upgrade(self.LIB_1080_CN, cand) == "升级 4K"

    def test_ai_upgrade_only(self, emby_mod):
        assert emby_mod.compare_upgrade(
            self.LIB_1080_CN, {"res": "1080p", "aiUncensored": True, "cnsub": True}) == "升级 AI破解"

    def test_combined_upgrade(self, emby_mod):
        text = emby_mod.compare_upgrade(self.LIB_1080_CN,
                                        {"res": "2160p", "aiUncensored": True, "cnsub": True})
        assert text == "升级 4K·AI破解"

    def test_cnsub_only(self, emby_mod):
        lib = {"versions": [{"res": "4K", "version": {"crackType": "ai", "subtitle": "no"}}]}
        cand = {"res": "2160p", "cnsub": True, "aiUncensored": True}
        assert emby_mod.compare_upgrade(lib, cand) == "补中字"

    def test_same_spec(self, emby_mod):
        cand = {"res": "1080p", "cnsub": True, "aiUncensored": True}
        assert emby_mod.compare_upgrade({"versions": [cand]}, cand) == "已有同规版"
        assert emby_mod.compare_upgrade({"versions": [cand]}, dict(cand, res="4K")) == "升级 4K"

    def test_missing_evidence_never_implies_upgrade(self, emby_mod):
        cand = {"res": "2160p", "aiUncensored": True}
        for lib in ({"id": "1"}, {"versions": [{"res": "1080P", "aiUncensored": False}]}):
            assert emby_mod.compare_upgrade(lib, cand) == "版本待核实"

    def test_cross_version_tradeoff_and_existing_match(self, emby_mod):
        local = {"res": "4K", "version": {"crackType": "original", "subtitle": "yes"}}
        cand = {"res": "1080p", "aiUncensored": True, "cnsub": True}
        assert emby_mod.compare_upgrade({"versions": [local]}, cand) == "查看版本"
        assert emby_mod.compare_upgrade({"versions": [local, cand]}, cand) == "已有同规版"

    def test_shared_title_and_top_path_do_not_label_other_sources(self, emby_mod):
        versions = emby_mod.extract_item_versions(item(
            "1", "TEST-001 AI破解 中字", "/m/TEST-001-LTX.mkv",
            sources=[source("/m/TEST-001-LTX.mkv", width=1920),
                     source("/m/TEST-001.mkv", width=3840, source_id="2"),
                     source("", width=1920, source_id="3")]))
        assert [v["aiUncensored"] for v in versions] == [True, False, False]
        assert not any(v["cnsub"] for v in versions)
        assert emby_mod.version_summary(versions) == "1080P · AI破解 / 4K / 1080P"


class TestBuildMergesVersions:
    """同一番号的两条独立 Emby 条目 → 一份索引条目带全部 item_ids 与画像。"""

    def test_partial_pages_preserve_last_complete_index(self, emby_mod, monkeypatch):
        monkeypatch.setattr(emby_mod, "PAGE", 1)
        library = self._library(emby_mod, [])
        monkeypatch.setattr(library, "_items", emby_mod.EmbyLibrary._items.__get__(library))
        original = library._api
        movie = item("1", "TEST-101", "/m/TEST-101-LTX.mkv")
        pages = [{"Items": [movie], "TotalRecordCount": 1}]

        def fetch(path, **params):
            if path.endswith("/Items"):
                return pages[params["StartIndex"]]
            return original(path, **params)

        monkeypatch.setattr(library, "_api", fetch)
        snapshots = []
        monkeypatch.setattr(library, "_notify_index_built", snapshots.append)
        assert library.index()["TEST101"]["versions"][0]["aiUncensored"]
        for broken in (None, {}, {"Items": []}, {"Items": [movie]}):
            pages[:] = [{"Items": [movie], "TotalRecordCount": 2}, broken]
            library._built_at = library._failed_at = 0
            assert library.index() == snapshots[0]
            assert library.index_stale
        assert len(snapshots) == 1

    def _library(self, emby_mod, items):
        class FakeLibrary(emby_mod.EmbyLibrary):
            def _api(self, path, **params):
                if path == "/emby/Library/VirtualFolders":
                    return [{"ItemId": "11311", "Name": "JAV", "Locations": ["/media/9kg/avi"]}]
                if path == "/emby/System/Info":
                    return {"Id": "srv"}
                return None

            def _items(self, parent):
                return list(items)

        return FakeLibrary("http://emby.invalid:8096", "fake-key")

    def test_merge_versions_and_item_ids(self, emby_mod):
        items = [
            item("900", "SNIS-896 某部片", "/media/9kg/avi/SNIS-896-C.mkv",
                 sources=[source("/media/9kg/avi/SNIS-896-C.mkv", width=1920, height=1080)]),
            item("901", "SNIS-896 某部片", "/media/9kg/avi/SNIS-896-LTX_4K.mkv",
                 sources=[source("/media/9kg/avi/SNIS-896-LTX_4K.mkv", width=3840, height=2160)]),
        ]
        index = self._library(emby_mod, items)._build()
        entry = index["SNIS896"]
        assert entry["id"] == "900"                 # 先扫到的那条仍是主条目
        assert entry["item_ids"] == ["900", "901"]
        assert [row["res"] for row in entry["versions"]] == ["1080P", "4K"]
        assert entry["versionSummary"] == "1080P · 中字 / 4K · AI破解"

    def test_single_item_profile(self, emby_mod):
        items = [item("900", "SNIS-896 某部片", "/media/9kg/avi/SNIS-896.mkv",
                      sources=[source("/media/9kg/avi/SNIS-896.mkv",
                                      width=1920, height=1080)])]
        entry = self._library(emby_mod, items)._build()["SNIS896"]
        assert entry["item_ids"] == ["900"]
        assert entry["versionSummary"] == "1080P"
