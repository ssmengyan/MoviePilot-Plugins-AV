"""影片记忆与防重下（`docs/AVHelper-影片记忆与防重下设计.md` §6.1）单测。

覆盖五层：
1. **Store**：`film_memory` 幂等建表与老库升级（不动旧表行数与列序）、`canon_key` 跨后缀归并、
   `memory_sync_emby`（首次写入 / 更新版本并清 `deleted_at` / 消失补 `deleted_at` / 空索引护栏 /
   不覆写墓碑）、`memory_upsert`（手动标 `discarded` / 更新与清空 `note` / `unhide=True` 解除墓碑）；
2. **EmbyLibrary 回调**：索引非空时回调一次、回调抛异常不破坏索引、空索引不回调；`memory_rows()` 一部片一行；
3. **Tasks**：`duplicate_reason` 第 4 处查重（`sub` 拦、`manual` 放）、`_flush_done` 同步写记忆与版本、
   `_flush_gone` 进度 ≥95 补记 / 低进度不误记、`sync_queue` 空队列短路；
4. **Projection**：`seen_info` 双键匹配 / 优先级 / 无 N+1、`movie().seen`、`fill_posters` 补 `seen`；
5. **PTSquare 与 API**：`lib_filter="fresh"` 过滤、`/memory` 三端点 bear 鉴权、CRUD 回执形状、非法输入、缓存失效。
"""

import json
import sqlite3
import time

import pytest

from test_api_scrape import FakeClient, FakeEmbyLib, FakeEngine, FakeRequest, _load_entry, call
from test_ptsquare import FakePlugin as PtPlugin
from test_ptsquare import row as pt_row
from test_tasks_queue import make_engine, make_entry, seed


@pytest.fixture(scope="module")
def api_mod():
    """插件入口模块（`__init__.py`），与 `test_api_scrape` 同一份已加载的模块。"""
    return _load_entry()


@pytest.fixture
def store(store_mod, tmp_path):
    """真 Store（临时库）。"""
    instance = store_mod.Store(db_path=tmp_path / "avhelper_memory.db")
    instance.init()
    return instance


@pytest.fixture
def plugin(api_mod, store):
    """不跑 `init_plugin()` 的插件实例（替身与 `test_api_scrape.plugin` 同一套）。"""
    instance = api_mod.AVHelper()
    instance._enabled = True
    instance._proxy = ""
    instance._store = store
    instance._engine = FakeEngine()
    instance._emby_host = ""
    instance._emby_apikey = ""
    instance._emby_lib = FakeEmbyLib()
    # 未配置状态下的缓存签名（与 `_media_sig()` 同形，避免每次重建只读实例）
    instance._emby_sig = ("emby", "", "", "")
    instance._client = FakeClient()
    instance._batch_index_cache = (0.0, {})
    instance._detail_summary_cache = None
    instance._javdb_auth_cache = (0.0, {})
    return instance


# ---------------------------------------------------------------------------
# 一、Store 层
# ---------------------------------------------------------------------------


class TestStoreSchema:
    def test_table_created_idempotently(self, store_mod, tmp_path):
        store = store_mod.Store(db_path=tmp_path / "a.db")
        store.init()
        store.init()
        cols = [r[1] for r in store._connect().execute("PRAGMA table_info(film_memory)").fetchall()]
        assert cols == list(store_mod.Store._FM_COLUMNS)
        idx = {r[1] for r in store._connect().execute("PRAGMA index_list(film_memory)").fetchall()}
        assert "idx_film_memory_updated" in idx

    def test_old_db_upgrade_keeps_old_tables_intact(self, store_mod, tmp_path):
        """老库（没有 film_memory）升级：只多一张表，旧表行数与列序一字不动。"""
        store = store_mod.Store(db_path=tmp_path / "b.db")
        store.init()
        conn = sqlite3.connect(str(tmp_path / "b.db"))
        conn.execute("DROP TABLE film_memory")
        conn.execute("INSERT INTO downloads(key, number, title, state, source) VALUES('IPZZ961','IPZZ-961','某片','downloaded','plugin')")
        conn.commit()
        before_cols = [r[1] for r in conn.execute("PRAGMA table_info(downloads)").fetchall()]
        conn.close()
        store = store_mod.Store(db_path=tmp_path / "b.db")
        store.init()
        conn = sqlite3.connect(str(tmp_path / "b.db"))
        after_cols = [r[1] for r in conn.execute("PRAGMA table_info(downloads)").fetchall()]
        count = conn.execute("SELECT COUNT(*) FROM downloads").fetchone()[0]
        tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
        conn.close()
        assert "film_memory" in tables
        assert after_cols == before_cols == list(store_mod._DL_COLUMNS)
        assert count == 1
        assert store.download_map()["IPZZ961"]["state"] == "downloaded"


class TestStoreMemory:
    def test_canon_key_merges_suffix_variants(self, store_mod, tmp_path):
        store = store_mod.Store(db_path=tmp_path / "c.db")
        store.init()
        assert store.memory_upsert("IPZZ-912", source="plugin", title="基础版")
        assert store.memory_upsert("IPZZ-912-C", source="emby", last_version="1080P · 中字")
        assert store.memory_upsert("IPZZ-912-LTX", source="manual", note="4K 破解看过")
        rows = store.memory_list()
        assert len(rows) == 1
        row = rows[0]
        assert row["key"] == "IPZZ912"
        assert row["number"] == "IPZZ-912"          # 空串不覆盖：首次写入的展示番号留着
        assert row["title"] == "基础版"
        assert row["last_version"] == "1080P · 中字"
        assert row["note"] == "4K 破解看过"
        assert sorted(row["sources"]) == ["emby", "manual", "plugin"]

    def test_sync_emby_first_write_then_update_then_delete(self, store_mod, tmp_path):
        store = store_mod.Store(db_path=tmp_path / "d.db")
        store.init()
        assert store.memory_sync_emby([{"number": "IPZZ-822", "title": "IPZZ-822 某片",
                                         "versionSummary": "1080P"}]) == {"synced": 1, "deleted": 0}
        row = store.memory_map()["IPZZ822"]
        assert row["sources"] == ["emby"] and row["deleted_at"] == "" and row["last_version"] == "1080P"
        assert row["first_seen_at"] and row["last_seen_at"]
        # 再次同步：更新版本摘要，并刷新 last_seen_at
        time.sleep(1.1)
        result = store.memory_sync_emby([{"number": "IPZZ-822", "title": "IPZZ-822 某片",
                                           "versionSummary": "4K · 中字"}])
        assert result == {"synced": 1, "deleted": 0}
        row = store.memory_map()["IPZZ822"]
        assert row["last_version"] == "4K · 中字"
        assert row["last_seen_at"] >= row["first_seen_at"]
        assert row["deleted_at"] == ""
        # 消失：本次索引里没有它 → 补 deleted_at（状态仍是 seen，不丢记录）
        result = store.memory_sync_emby([{"number": "AAA-001", "title": "AAA-001"}])
        assert result["deleted"] == 1
        row = store.memory_map()["IPZZ822"]
        assert row["deleted_at"] and row["sources"] == ["emby"]
        # 又回来了：清 deleted_at
        store.memory_sync_emby([{"number": "IPZZ-822", "title": "x", "versionSummary": "4K"}])
        assert store.memory_map()["IPZZ822"]["deleted_at"] == ""

    def test_sync_emby_empty_rows_is_a_guard(self, store_mod, tmp_path):
        """空索引（Emby 断连）绝不能把全库标成已删。"""
        store = store_mod.Store(db_path=tmp_path / "e.db")
        store.init()
        store.memory_sync_emby([{"number": "IPZZ-822"}, {"number": "AAA-001"}])
        assert store.memory_sync_emby([]) == {"synced": 0, "deleted": 0}
        assert all(row["deleted_at"] == "" for row in store.memory_list())

    def test_sync_emby_never_unhides_tombstone(self, store_mod, tmp_path):
        store = store_mod.Store(db_path=tmp_path / "f.db")
        store.init()
        store.memory_sync_emby([{"number": "IPZZ-822", "title": "原名"}])
        assert store.memory_hide("IPZZ-822") is True
        assert store.memory_map() == {}
        assert store.memory_list(include_hidden=True)[0]["hidden"] == 1
        # 被动快照：不解除墓碑、不改展示字段
        assert store.memory_sync_emby([{"number": "IPZZ-822", "title": "被改过的名字",
                                        "versionSummary": "4K"}]) == {"synced": 0, "deleted": 0}
        hidden = store.memory_list(include_hidden=True)[0]
        assert hidden["hidden"] == 1 and hidden["title"] == "原名"
        # 主动写入（手动标记 / 重新下载）才解除
        assert store.memory_upsert("IPZZ-822", status="seen", source="manual", unhide=True) is True
        assert store.memory_map()["IPZZ822"]["hidden"] == 0

    def test_upsert_discarded_note_and_unhide(self, store_mod, tmp_path):
        store = store_mod.Store(db_path=tmp_path / "g.db")
        store.init()
        store.memory_upsert("IPZZ-961", source="plugin", status="seen", title="某片")
        # 升级到 discarded 随时允许
        assert store.memory_upsert("IPZZ-961", status="discarded", source="manual", note="剧情一般")
        row = store.memory_map()["IPZZ961"]
        assert row["status"] == "discarded" and row["note"] == "剧情一般"
        # 被动写入不许把 discarded 降回 seen
        store.memory_upsert("IPZZ-961", source="emby", status="seen", in_library=True)
        assert store.memory_map()["IPZZ961"]["status"] == "discarded"
        # note=None 保留原值；传空串显式清空
        store.memory_upsert("IPZZ-961", source="emby", in_library=True)
        assert store.memory_map()["IPZZ961"]["note"] == "剧情一般"
        store.memory_upsert("IPZZ-961", status="discarded", source="manual", note="")
        assert store.memory_map()["IPZZ961"]["note"] == ""
        # unhide=True 才允许改回 seen（手动 / 重新下载）
        store.memory_upsert("IPZZ-961", status="seen", source="plugin", unhide=True)
        assert store.memory_map()["IPZZ961"]["status"] == "seen"
        assert "plugin" in store.memory_map()["IPZZ961"]["sources"]

    def test_hide_missing_key_inserts_tombstone(self, store_mod, tmp_path):
        store = store_mod.Store(db_path=tmp_path / "h.db")
        store.init()
        assert store.memory_hide("IPZZ-123") is True
        assert store.memory_hide("IPZZ-123") is True        # 幂等
        assert store.memory_map() == {}
        assert len(store.memory_list(include_hidden=True)) == 1
        assert store.memory_sync_emby([{"number": "IPZZ-123"}])["synced"] == 0
        assert store.memory_map() == {}

    def test_empty_number_is_rejected(self, store_mod, tmp_path):
        store = store_mod.Store(db_path=tmp_path / "i.db")
        store.init()
        assert store.memory_upsert("") is False
        assert store.memory_hide("") is False

    def test_seed_downloads_backfills_old_ledger_idempotently(self, store_mod, tmp_path):
        """升级前就在台账里的老片 → 回填进记忆；只认 hidden=0 / downloaded / PLUGIN_SOURCES。"""
        store = store_mod.Store(db_path=tmp_path / "j.db")
        store.init()
        store.download_upsert("OLD-001", state="downloaded", source="plugin", title="老片一",
                              actor="某演员", completed_at="2026-09-01 08:00:00",
                              version_tags='{"resolution": "4K", "is_zh_sub": true}')
        store.download_upsert("OLD-002", state="downloaded", source="queue", title="老片二",
                              completed_at="2026-09-02 08:00:00")
        # 这些不该回填：没下完 / 非 PLUGIN_SOURCES / 墓碑行
        store.download_upsert("OLD-003", state="downloading", source="plugin")
        store.download_upsert("OLD-004", state="downloaded", source="library")
        store.download_upsert("OLD-005", state="downloaded", source="plugin")
        store.download_delete("OLD-005")
        assert store.memory_seed_downloads() == 2
        memory = store.memory_map()
        assert set(memory) == {"OLD1", "OLD2"}
        row = memory["OLD1"]
        assert row["sources"] == ["plugin"] and row["status"] == "seen"
        assert row["title"] == "老片一" and row["actor"] == "某演员"
        assert "4K" in row["last_version"] and "中字" in row["last_version"]
        assert row["last_seen_at"] == "2026-09-01 08:00:00"
        # 幂等：再跑一条都不插
        assert store.memory_seed_downloads() == 0
        assert len(store.memory_list()) == 2

    def test_seed_downloads_never_overwrites_existing_or_tombstone(self, store_mod, tmp_path):
        store = store_mod.Store(db_path=tmp_path / "k.db")
        store.init()
        # 已有 discarded + 备注：回填不许改成 seen、不许抹备注
        store.memory_upsert("OLD-001", status="discarded", source="manual", note="剧情一般")
        # 已有墓碑：回填不许解除
        store.memory_upsert("OLD-002", source="manual")
        store.memory_hide("OLD-002")
        store.download_upsert("OLD-001", state="downloaded", source="plugin", title="老片一")
        store.download_upsert("OLD-002", state="downloaded", source="plugin", title="老片二")
        store.download_upsert("OLD-003", state="downloaded", source="plugin", title="老片三")
        assert store.memory_seed_downloads() == 1          # 只有 OLD-003 是新插入
        row = store.memory_map()["OLD1"]
        assert row["status"] == "discarded" and row["note"] == "剧情一般"
        assert row["sources"] == ["manual"]                 # only_insert：连来源都不动
        assert "OLD2" not in store.memory_map()
        hidden = [r for r in store.memory_list(include_hidden=True) if r["key"] == "OLD2"][0]
        assert hidden["hidden"] == 1 and hidden["sources"] == ["manual"]
        assert store.memory_map()["OLD3"]["title"] == "老片三"

    def test_seed_downloads_respects_sources_filter(self, store_mod, tmp_path):
        store = store_mod.Store(db_path=tmp_path / "l.db")
        store.init()
        store.download_upsert("OLD-001", state="downloaded", source="plugin")
        store.download_upsert("OLD-002", state="downloaded", source="queue")
        assert store.memory_seed_downloads(sources=["queue"]) == 1
        assert set(store.memory_map()) == {"OLD2"}
        assert store.memory_seed_downloads(sources=[]) == 0

    def test_sync_emby_single_lock_single_transaction(self, store_mod, tmp_path, monkeypatch):
        """整批合入只进一次锁；中途抛异常整批回滚（合入与消失标记都不会留一半）。"""
        store = store_mod.Store(db_path=tmp_path / "m.db")
        store.init()
        store.memory_sync_emby([{"number": "IPZZ-822"}, {"number": "AAA-001"}])

        class CountingLock:
            def __init__(self, inner):
                self.inner = inner
                self.entered = 0

            def __enter__(self):
                self.entered += 1
                return self.inner.__enter__()

            def __exit__(self, *args):
                return self.inner.__exit__(*args)

        lock = CountingLock(store._lock)
        monkeypatch.setattr(store, "_lock", lock)
        result = store.memory_sync_emby([{"number": "IPZZ-822", "versionSummary": "4K"},
                                         {"number": "BBB-002"}, {"number": "CCC-003"}])
        assert result == {"synced": 3, "deleted": 1}       # IPZZ-822 更新 + 两条新插入；AAA-001 消失
        assert lock.entered == 1

        # 第二条合入时炸 → 抛出且一条都没写进去（BBB-002 没落、CCC-003 没落，AAA-001 的 deleted_at 还在）
        real = store._memory_upsert_conn
        calls = {"n": 0}

        def flaky(conn, key, number, **kwargs):
            calls["n"] += 1
            if calls["n"] == 2:
                raise RuntimeError("磁盘炸了")
            return real(conn, key, number, **kwargs)

        monkeypatch.setattr(store, "_memory_upsert_conn", flaky)
        lock.entered = 0
        with pytest.raises(RuntimeError):
            store.memory_sync_emby([{"number": "DDD-004"}, {"number": "EEE-005"}])
        assert lock.entered == 1
        memory = store.memory_map()
        assert "DDD4" not in memory and "EEE5" not in memory
        assert memory["AAA1"]["deleted_at"] != ""         # 之前那一轮写下的状态原样留着
        assert memory["IPZZ822"]["last_version"] == "4K"


# ---------------------------------------------------------------------------
# 二、EmbyLibrary 回调与 memory_rows
# ---------------------------------------------------------------------------


class TestEmbyCallback:
    def test_callback_fires_on_non_empty_index(self, emby_mod, monkeypatch):
        seen = []
        lib = emby_mod.EmbyLibrary("http://emby.invalid:8096", "k",
                                    on_index_built=lambda index: seen.append(index))
        index = {"IPZZ961": {"id": "1", "name": "IPZZ-961"}, "IPZZ961UC": {"id": "1", "name": "IPZZ-961"}}
        monkeypatch.setattr(lib, "_build", lambda: dict(index))
        assert lib.index() == index
        assert len(seen) == 1 and seen[0] == index
        # 缓存命中不再重建 → 不再回调
        lib.index()
        assert len(seen) == 1

    def test_callback_exception_does_not_break_index(self, emby_mod, monkeypatch):
        def boom(_index):
            raise RuntimeError("记忆表炸了")

        lib = emby_mod.EmbyLibrary("http://emby.invalid:8096", "k", on_index_built=boom)
        monkeypatch.setattr(lib, "_build", lambda: {"IPZZ961": {"id": "1"}})
        assert lib.index() == {"IPZZ961": {"id": "1"}}
        assert lib.lookup("IPZZ-961") == {"IPZZ961": {"id": "1"}} or lib.lookup("IPZZ-961") is not None

    def test_empty_index_never_calls_back(self, emby_mod, monkeypatch):
        seen = []
        lib = emby_mod.EmbyLibrary("http://emby.invalid:8096", "k",
                                   on_index_built=lambda index: seen.append(index))
        monkeypatch.setattr(lib, "_build", lambda: {})
        assert lib.index() == {}
        assert seen == []

    def test_memory_rows_one_row_per_item(self, emby_mod):
        index = {
            "IPZZ912": {"id": "1", "name": "IPZZ-912", "versionSummary": "1080P · 中字"},
            "IPZZ912UC": {"id": "1", "name": "IPZZ-912", "versionSummary": "1080P · 中字"},
            "AAA1": {"id": "2", "name": "AAA-001", "versionSummary": ""},
        }
        rows = emby_mod.memory_rows(index)
        assert [r["number"] for r in rows] == ["IPZZ-912", "AAA-001"]
        assert rows[0]["title"] == "IPZZ-912" and rows[0]["versionSummary"] == "1080P · 中字"
        assert emby_mod.memory_rows({}) == []


# ---------------------------------------------------------------------------
# 三、Tasks 层
# ---------------------------------------------------------------------------


class TestDuplicateReason:
    def test_sub_blocked_by_discarded_memory(self, tasks_mod, store_mod, tmp_path):
        engine, store, _, _ = make_engine(tasks_mod, store_mod, tmp_path)
        store.memory_upsert("IPZZ-961-C", status="discarded", source="manual")
        reason = engine.duplicate_reason("IPZZ-961", "sub")
        assert "影片记忆" in reason and "不收藏" in reason

    def test_sub_blocked_by_deleted_emby_memory(self, tasks_mod, store_mod, tmp_path):
        engine, store, _, _ = make_engine(tasks_mod, store_mod, tmp_path)
        store.memory_sync_emby([{"number": "IPZZ-822"}])
        store.memory_sync_emby([{"number": "AAA-001"}])
        reason = engine.duplicate_reason("IPZZ-822", "sub")
        assert "影片记忆" in reason and "曾入库已删" in reason

    def test_sub_blocked_by_seen_memory(self, tasks_mod, store_mod, tmp_path):
        engine, store, _, _ = make_engine(tasks_mod, store_mod, tmp_path)
        store.memory_upsert("IPZZ-700", source="manual")
        assert "曾下载" in engine.duplicate_reason("IPZZ-700", "sub")

    def test_manual_source_passes(self, tasks_mod, store_mod, tmp_path):
        engine, store, _, _ = make_engine(tasks_mod, store_mod, tmp_path)
        store.memory_upsert("IPZZ-961", status="discarded", source="manual")
        assert engine.duplicate_reason("IPZZ-961", "manual") == ""
        assert engine.duplicate_reason("IPZZ-961", "") == ""

    def test_hidden_memory_does_not_block(self, tasks_mod, store_mod, tmp_path):
        engine, store, _, _ = make_engine(tasks_mod, store_mod, tmp_path)
        store.memory_upsert("IPZZ-961", status="discarded", source="manual")
        store.memory_hide("IPZZ-961")
        assert engine.duplicate_reason("IPZZ-961", "sub") == ""


class TestFlushWritesMemory:
    def test_flush_done_writes_memory_and_version(self, tasks_mod, store_mod, tmp_path):
        engine, store, chain, _ = make_engine(tasks_mod, store_mod, tmp_path)
        seed(store, make_entry(number="IPZZ-912", spec="IPZZ-912 2160p 中字 LTX模型破解", state="done",
                               progress=100))
        engine.queue(fresh=True)
        assert store.kv_get("queue", []) == []
        ledger = store.download_map()["IPZZ912"]
        assert ledger["state"] == "downloaded"
        row = store.memory_map()["IPZZ912"]
        assert row["sources"] == ["plugin"] and row["status"] == "seen"
        assert "4K" in row["last_version"] and "AI破解" in row["last_version"] and "中字" in row["last_version"]
        assert row["last_seen_at"] == ledger["completed_at"]
        assert json.loads(ledger["version_tags"]) == {"is_ai_uncensored": True, "is_zh_sub": True,
                                                       "resolution": "4K"}

    def test_flush_done_unhides_tombstone(self, tasks_mod, store_mod, tmp_path):
        engine, store, _, _ = make_engine(tasks_mod, store_mod, tmp_path)
        store.memory_upsert("IPZZ-912", status="discarded", source="manual")
        store.memory_hide("IPZZ-912")
        seed(store, make_entry(number="IPZZ-912", state="done", progress=100))
        engine.queue(fresh=True)
        row = store.memory_map()["IPZZ912"]
        assert row["hidden"] == 0 and row["status"] == "seen"

    def test_flush_gone_records_nearly_done_entry(self, tasks_mod, store_mod, tmp_path):
        """下完立刻删种删文件（Emby 还没扫到）：消失前进度 ≥95 → 按已完成补记台账与记忆。"""
        engine, store, chain, notifier = make_engine(tasks_mod, store_mod, tmp_path)
        store.download_upsert("IPZZ-961", state="downloading", hash="h" * 40, source="plugin")
        seed(store, make_entry(progress=97, spec="IPZZ-961 1080p"))
        chain.torrents = []
        engine.queue(fresh=True)
        engine.queue(fresh=True)
        assert store.kv_get("queue", []) == []
        ledger = store.download_map()["IPZZ961"]
        assert ledger["state"] == "downloaded" and ledger["completed_at"]
        row = store.memory_map()["IPZZ961"]
        assert row["sources"] == ["plugin"]
        assert any("已完成" in title for title, _ in notifier.notices)

    def test_flush_gone_low_progress_not_recorded(self, tasks_mod, store_mod, tmp_path):
        engine, store, chain, _ = make_engine(tasks_mod, store_mod, tmp_path)
        store.download_upsert("IPZZ-961", state="downloading", hash="h" * 40, source="plugin")
        seed(store, make_entry(progress=40))
        chain.torrents = []
        engine.queue(fresh=True)
        engine.queue(fresh=True)
        assert store.kv_get("queue", []) == []
        assert store.download_map()["IPZZ961"]["state"] == "downloading"
        assert store.memory_map() == {}

    def test_flush_gone_failed_entry_never_recorded_even_if_nearly_done(self, tasks_mod, store_mod, tmp_path):
        engine, store, chain, _ = make_engine(tasks_mod, store_mod, tmp_path)
        store.download_upsert("IPZZ-961", state="failed", hash="h" * 40, source="plugin")
        seed(store, make_entry(progress=99, state="failed"))
        chain.torrents = []
        engine.queue(fresh=True)
        engine.queue(fresh=True)
        assert store.download_map()["IPZZ961"]["state"] == "failed"
        assert store.memory_map() == {}

    def test_sync_queue_short_circuits_on_empty_or_gray_queue(self, tasks_mod, store_mod, tmp_path):
        engine, store, chain, _ = make_engine(tasks_mod, store_mod, tmp_path)
        calls = []
        monkey = pytest.MonkeyPatch()
        monkey.setattr(engine, "queue", lambda fresh=False: calls.append(fresh) or [])
        try:
            assert engine.sync_queue() is False
            seed(store, make_entry(state="done", progress=100), make_entry(id="q0002", state="failed"))
            assert engine.sync_queue() is False
            assert calls == []
            seed(store, make_entry())
            assert engine.sync_queue() is True
            assert calls == [True]
        finally:
            monkey.undo()


# ---------------------------------------------------------------------------
# 四、Projection 层
# ---------------------------------------------------------------------------


class TestSeenProjection:
    @staticmethod
    def _plugin(plugin, store):
        plugin.film_cache_forget()
        return plugin

    def test_seen_info_priority_and_double_keys(self, projection_mod, plugin, store):
        # 只有台账（已完成）→ downloaded；带后缀的番号也必须命中
        store.download_upsert("IPZZ-912-UC", state="downloaded", source="plugin", completed_at="2026-10-11 09:00:00")
        plugin.film_cache_forget()
        info = projection_mod.seen_info(plugin, "IPZZ-912")
        assert info["status"] == "downloaded" and info["date"] == "2026-10-11"
        assert "plugin" in info["sources"]
        # discarded 压过一切
        store.memory_upsert("IPZZ-912", status="discarded", source="manual", note="剧情一般")
        plugin.film_cache_forget()
        info = projection_mod.seen_info(plugin, "IPZZ-912")
        assert info["status"] == "discarded" and info["note"] == "剧情一般"
        # emby 来源 + 从库里消失 → emby_deleted，date 取 deleted_at
        store.memory_sync_emby([{"number": "AAA-001", "versionSummary": "1080P"}])
        store.memory_sync_emby([{"number": "BBB-002"}])
        plugin.film_cache_forget()
        info = projection_mod.seen_info(plugin, "AAA-001")
        assert info["status"] == "emby_deleted"
        assert info["date"] == store.memory_map()["AAA1"]["deleted_at"][:10]
        assert info["version"] == "1080P" and info["sources"] == ["emby"]
        # 还在库里（传入 lib_entry）→ 只是 seen
        store.memory_sync_emby([{"number": "BBB-002"}])
        plugin.film_cache_forget()
        info = projection_mod.seen_info(plugin, "BBB-002", lib_entry={"id": "x"})
        assert info["status"] == "seen"
        # 索引里没有它（Emby 断连时的空索引）也算 emby_deleted
        assert projection_mod.seen_info(plugin, "BBB-002", lib_entry=None)["status"] == "emby_deleted"
        # 什么都没有 → None；台账里没下完的不算
        assert projection_mod.seen_info(plugin, "ZZZ-000") is None
        store.download_upsert("CCC-333", state="downloading", source="plugin")
        plugin.film_cache_forget()
        assert projection_mod.seen_info(plugin, "CCC-333") is None

    def test_movie_attaches_seen_and_downloaded(self, projection_mod, plugin, store):
        store.download_upsert("IPZZ-912-UC", state="downloaded", source="plugin",
                              completed_at="2026-10-11 09:00:00", version_tags='{"is_zh_sub": true}')
        plugin.film_cache_forget()
        item = projection_mod.movie(plugin, {"number": "IPZZ-912", "title": "某片"})
        assert item["downloaded"] is True
        assert item["seen"]["status"] == "downloaded" and "中字" in item["seen"]["version"]
        plain = projection_mod.movie(plugin, {"number": "ZZZ-000"})
        assert "downloaded" not in plain and "seen" not in plain

    def test_batch_index_reads_once(self, projection_mod, plugin, store, monkeypatch):
        """无 N+1：一次 project_films 里台账与记忆各只读一次 SQL，不管传入多少番号。"""
        counters = {"ledger": 0, "memory": 0}
        real_ledger, real_memory = store.download_map, store.memory_map

        def ledger(*a, **k):
            counters["ledger"] += 1
            return real_ledger(*a, **k)

        def memory(*a, **k):
            counters["memory"] += 1
            return real_memory(*a, **k)

        monkeypatch.setattr(store, "download_map", ledger)
        monkeypatch.setattr(store, "memory_map", memory)
        plugin.film_cache_forget()
        store.download_upsert("IPZZ-912", state="downloaded", source="plugin")
        views = projection_mod.project_films(plugin, [f"IPZZ-{n}" for n in range(900, 920)])
        assert views["IPZZ-912"]["seen"]["status"] == "downloaded"
        assert counters == {"ledger": 1, "memory": 1}

    def test_fill_posters_adds_seen_and_downloaded(self, projection_mod, plugin, store):
        store.download_upsert("IPZZ-912", state="downloaded", source="plugin")
        plugin.film_cache_forget()
        tasks = [{"id": "t1", "number": "IPZZ-912", "cands": []},
                 {"id": "t2", "number": "ZZZ-000", "cands": []}]
        assert plugin.fill_posters(tasks) is True
        assert tasks[0]["seen"]["status"] == "downloaded" and tasks[0]["downloaded"] is True
        assert "seen" not in tasks[1] and "downloaded" not in tasks[1]

    def test_memory_payload_shape(self, projection_mod, plugin, store):
        store.memory_sync_emby([{"number": "IPZZ-822", "title": "IPZZ-822 某片", "versionSummary": "1080P"}])
        store.memory_upsert("IPZZ-961", status="discarded", source="manual", note="剧情一般")
        plugin.film_cache_forget()
        payload = projection_mod.memory_payload(plugin)
        assert payload["success"] is True
        by_key = {row["key"]: row for row in payload["items"]}
        assert set(by_key) == {"IPZZ822", "IPZZ961"}
        row = by_key["IPZZ961"]
        for field in ("key", "number", "title", "actor", "actors", "thumb", "status", "sources",
                      "lastVersion", "note", "firstSeenAt", "lastSeenAt", "deletedAt", "lib", "seen"):
            assert field in row, field
        assert row["status"] == "discarded" and row["note"] == "剧情一般" and row["lib"] is None
        assert row["seen"]["status"] == "discarded"
        assert payload["counts"] == {"total": 2, "inLibrary": 0, "deleted": 0, "discarded": 1}


# ---------------------------------------------------------------------------
# 五、PTSquare 与 API
# ---------------------------------------------------------------------------


class TestPtSquareFresh:
    def test_fresh_filters_seen_and_owned(self, ptsquare_mod):
        views = {
            "SNIS-896": {"states": {"download": "completed", "library": "not_in_library"},
                         "seen": {"status": "downloaded"}},
            "MIDV-946": {"seen": {"status": "emby_deleted"}},
        }
        plugin = PtPlugin([pt_row("SNIS-896 中字"), pt_row("MIDV-946 1080p"),
                            pt_row("IPX-700 1080p"), pt_row("SONE-565 1080p")],
                           views=views,
                           index={"IPX700": {"id": "9", "name": "IPX-700", "path": "", "url": ""}})
        payload = ptsquare_mod.square_payload(plugin, lib_filter="fresh", fresh=True)
        assert [item["number"] for item in payload["items"]] == ["SONE-565"]
        # 全部：四张都在，且卡片带 seen
        payload = ptsquare_mod.square_payload(plugin, lib_filter="all", fresh=True)
        assert len(payload["items"]) == 4
        assert payload["items"][0]["seen"]["status"] == "downloaded"
        # 未入库（老口径）只看 lib
        payload = ptsquare_mod.square_payload(plugin, lib_filter="unowned", fresh=True)
        assert [item["number"] for item in payload["items"]] == ["SNIS-896", "MIDV-946", "SONE-565"]


class TestMemoryApi:
    @staticmethod
    def routes(plugin):
        return {row["path"]: row for row in plugin.get_api()}

    def test_route_registered_and_bear(self, plugin):
        routes = self.routes(plugin)
        assert routes["/memory"]["auth"] == "bear"
        assert routes["/memory"]["methods"] == ["GET", "POST", "DELETE"]
        assert str(routes["/memory"]["summary"]).strip()
        assert sorted(p for p, r in routes.items() if r.get("allow_anonymous")) == ["/img"]

    def test_get_empty_then_post_then_delete(self, plugin):
        plugin.film_cache_forget()
        empty = call(plugin.api_memory(FakeRequest(method="GET")))
        assert empty["success"] is True and empty["items"] == []
        assert empty["counts"] == {"total": 0, "inLibrary": 0, "deleted": 0, "discarded": 0}

        res = call(plugin.api_memory(FakeRequest(
            body={"number": "IPZZ-961", "status": "discarded", "note": "剧情一般", "title": "某片"},
            method="POST")))
        assert res["success"] is True and "不收藏" in res["message"]
        assert res["seen"]["status"] == "discarded"
        assert res["item"]["key"] == "IPZZ961" and res["item"]["note"] == "剧情一般"
        assert res["counts"] == {"total": 1, "inLibrary": 0, "deleted": 0, "discarded": 1}

        # 改成已看过：seen 就地更新
        res = call(plugin.api_memory(FakeRequest(body={"number": "IPZZ-961", "status": "seen"}, method="POST")))
        assert res["seen"]["status"] == "seen" and res["seen"]["note"] == "剧情一般"

        # 忘掉记录
        res = call(plugin.api_memory(FakeRequest(method="DELETE", query={"key": "IPZZ961"})))
        assert res["success"] is True and "忘掉" in res["message"]
        assert res["items"] == [] and res["counts"]["total"] == 0
        assert plugin.store.memory_list(include_hidden=True)[0]["hidden"] == 1

    def test_post_invalid_inputs(self, plugin):
        res = call(plugin.api_memory(FakeRequest(body={"status": "seen"}, method="POST")))
        assert res["success"] is False and "缺少番号" in res["message"]
        res = call(plugin.api_memory(FakeRequest(body={"number": "IPZZ-961", "status": "bogus"}, method="POST")))
        assert res["success"] is False and "状态" in res["message"]
        assert plugin.store.memory_list() == []

    def test_delete_missing_key_and_clear_download(self, plugin):
        res = call(plugin.api_memory(FakeRequest(method="DELETE", query={})))
        assert res["success"] is False and "缺少 key" in res["message"]
        plugin.store.download_upsert("IPZZ-961", state="downloaded", source="plugin")
        plugin.store.memory_upsert("IPZZ-961", source="plugin")
        res = call(plugin.api_memory(FakeRequest(method="DELETE", query={"key": "IPZZ-961", "clear_download": "1"})))
        assert res["success"] is True and res["clear_download"] is True
        assert plugin.store.download_map() == {}
        assert plugin.store.memory_map() == {}

    def test_writes_invalidate_projection_cache(self, plugin):
        """写操作后 30 秒批量索引必须重建：新写的记忆要立刻能从缓存里读到，删掉的要立刻消失。"""
        call(plugin.api_memory(FakeRequest(method="GET")))
        assert plugin._batch_index_cache[1]["memory"] == {}
        call(plugin.api_memory(FakeRequest(body={"number": "IPZZ-961", "status": "seen"}, method="POST")))
        call(plugin.api_memory(FakeRequest(method="GET")))
        assert "IPZZ961" in plugin._batch_index_cache[1]["memory"]
        call(plugin.api_memory(FakeRequest(method="DELETE", query={"key": "IPZZ-961"})))
        call(plugin.api_memory(FakeRequest(method="GET")))
        assert plugin._batch_index_cache[1]["memory"] == {}

    def test_queue_sync_job(self, plugin, monkeypatch):
        calls = []
        monkeypatch.setattr(plugin._engine, "sync_queue", lambda: calls.append(1) or False, raising=False)
        assert plugin.job_queue_sync() is False and calls == [1]
        plugin.film_cache_forget()
        plugin._batch_index_cache = (time.time(), {"x": 1})
        monkeypatch.setattr(plugin._engine, "sync_queue", lambda: calls.append(2) or True, raising=False)
        assert plugin.job_queue_sync() is True
        assert plugin._batch_index_cache == (0.0, {})

    def test_emby_index_built_hook_syncs_memory(self, plugin):
        index = {"IPZZ822": {"id": "5", "name": "IPZZ-822", "versionSummary": "1080P"},
                 "IPZZ822UC": {"id": "5", "name": "IPZZ-822", "versionSummary": "1080P"}}
        plugin._on_emby_index_built(index)
        row = plugin.store.memory_map()["IPZZ822"]
        assert row["sources"] == ["emby"] and row["last_version"] == "1080P"
        assert len(plugin.store.memory_list()) == 1
        # 消失 → 补 deleted_at 并失效缓存
        plugin._batch_index_cache = (time.time(), {"x": 1})
        plugin._on_emby_index_built({"AAA1": {"id": "6", "name": "AAA-001"}})
        assert plugin.store.memory_map()["IPZZ822"]["deleted_at"]
        assert plugin._batch_index_cache == (0.0, {})

    def test_old_ledger_is_seeded_into_memory(self, plugin, store):
        """升级前的老台账：`seed_downloads()` 与首次 `GET /memory` 都会幂等回填进记忆。"""
        store.download_upsert("OLD-001", state="downloaded", source="plugin", title="老片一",
                              completed_at="2026-09-01 08:00:00")
        assert plugin.seed_memory() == 1
        assert plugin.seed_memory() == 0                    # 进程内只跑一次
        assert plugin.seed_memory(force=True) == 0          # 重跑也是幂等的（已有行只插不覆盖）
        row = store.memory_map()["OLD1"]
        assert row["title"] == "老片一" and row["sources"] == ["plugin"]
        assert row["last_seen_at"] == "2026-09-01 08:00:00"
        # 直接把台账再塞一条、重置标志 → 首次 GET 路径也能把它带出来
        store.download_upsert("OLD-002", state="downloaded", source="plugin", title="老片二")
        plugin._memory_seeded = False
        res = call(plugin.api_memory(FakeRequest(method="GET")))
        assert {item["key"] for item in res["items"]} == {"OLD1", "OLD2"}
        assert res["counts"]["total"] == 2
        assert plugin._memory_seeded is True
