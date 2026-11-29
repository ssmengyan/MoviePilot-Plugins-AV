"""v4 刮削线 `store.py` 保留边界的单测：连接升级 / 备份 / 迁移兼容 / 旧表保留 / 慢盘韧性。"""

import os
import sqlite3
import threading
import types
from pathlib import Path

import pytest


def make_store(store_mod, tmp_path, name="avhelper.db"):
    """在临时目录上建一个干净的库。"""
    store = store_mod.Store(db_path=tmp_path / name)
    store.init()
    return store


LEGACY_DOWNLOADS_DDL = """
CREATE TABLE downloads(
  key TEXT PRIMARY KEY, number TEXT DEFAULT '', title TEXT DEFAULT '', actor TEXT DEFAULT '',
  thumb TEXT DEFAULT '', size INTEGER DEFAULT 0, hash TEXT DEFAULT '', path TEXT DEFAULT '',
  downloader TEXT DEFAULT '', state TEXT DEFAULT 'downloading', source TEXT DEFAULT 'plugin',
  created_at TEXT DEFAULT '', completed_at TEXT DEFAULT '', updated_at TEXT DEFAULT '',
  hidden INTEGER DEFAULT 0)
"""


def columns_of(store, table):
    return {r[1] for r in store._connect().execute(f"PRAGMA table_info({table})").fetchall()}


def columns_list(store, table):
    return [r[1] for r in store._connect().execute(f"PRAGMA table_info({table})").fetchall()]


def assert_scrape_log_tail(store):
    cols = columns_list(store, "scrape_log")
    assert cols[-3:] == ["reason", "http_status", "run_id"], cols


def tables_of(store):
    rows = store._connect().execute(
        "SELECT name FROM sqlite_master WHERE type='table'"
    ).fetchall()
    return {r[0] for r in rows}


class TestConnectionUpgrade:
    """连接模型：WAL + 线程本地长连接 + 写锁不变 + 库文件被换掉后重开。"""

    def test_wal_and_pragmas(self, store_mod, tmp_path):
        store = make_store(store_mod, tmp_path)
        conn = store._connect()
        assert conn.execute("PRAGMA journal_mode").fetchone()[0].lower() == "wal"
        assert conn.execute("PRAGMA busy_timeout").fetchone()[0] == 30000
        assert conn.execute("PRAGMA synchronous").fetchone()[0] == 1
        assert conn.execute("PRAGMA foreign_keys").fetchone()[0] == 1

    def test_wal_files_appear(self, store_mod, tmp_path):
        store = make_store(store_mod, tmp_path)
        store.kv_set("k", "v")
        assert Path(str(store.db_path) + "-wal").exists()
        assert Path(str(store.db_path) + "-shm").exists()

    def test_connection_is_thread_local(self, store_mod, tmp_path):
        store = make_store(store_mod, tmp_path)
        mine = store._connect()
        assert store._connect() is mine

        other = {}

        def worker():
            other["conn"] = store._connect()
            other["again"] = store._connect()
            store.kv_set("from_thread", 1)

        thread = threading.Thread(target=worker)
        thread.start()
        thread.join(10)
        assert other["conn"] is other["again"]
        assert other["conn"] is not mine
        assert store.kv_get("from_thread") == 1

    def test_writes_take_the_lock_reads_do_not(self, store_mod, tmp_path):
        store = make_store(store_mod, tmp_path)
        store.kv_set("k", "v")

        store._lock.acquire()
        try:
            wrote = threading.Event()
            read = {}

            def writer():
                store.kv_set("blocked", 1)
                wrote.set()

            def reader():
                read["value"] = store.kv_get("k")
                read["done"] = True

            wt = threading.Thread(target=writer)
            wt.start()
            rt = threading.Thread(target=reader)
            rt.start()
            rt.join(5)
            assert read.get("done") is True
            assert read.get("value") == "v"
            assert not wrote.wait(0.3)
        finally:
            store._lock.release()
        assert wrote.wait(5)
        assert store.kv_get("blocked") == 1

    def test_first_touch_on_missing_db_bootstraps(self, store_mod, tmp_path):
        db = tmp_path / "deep" / "avhelper.db"
        store = store_mod.Store(db_path=db)
        store.kv_set("k", "v")
        assert store.kv_get("k") == "v"
        assert {"meta", "media_item", "name_map", "translate", "scrape_log", "actor"} <= tables_of(store)

    def test_reopens_after_db_file_swapped(self, store_mod, tmp_path):
        db = tmp_path / "avhelper.db"
        store = store_mod.Store(db_path=db)
        store.init()
        store.kv_set("who", "old")
        assert store.kv_get("who") == "old"

        incoming = tmp_path / "incoming.db"
        fresh = store_mod.Store(db_path=incoming)
        fresh.init()
        fresh.kv_set("who", "new")
        fresh.close()

        store._local.conn.close()
        os.replace(incoming, db)
        for suffix in ("-wal", "-shm"):
            stale = Path(str(db) + suffix)
            if stale.exists():
                stale.unlink()

        assert store.kv_get("who") == "new"
        store.kv_set("after", 1)
        assert store.kv_get("after") == 1
        assert store._local.ident == store._db_ident()

    def test_stale_ident_forces_reconnect(self, store_mod, tmp_path):
        store = make_store(store_mod, tmp_path)
        store.kv_set("k", "v")
        old_conn = store._connect()
        store._local.ident = ("stale", 0)
        assert store._connect() is not old_conn
        assert store.kv_get("k") == "v"


class TestLegacyMissingColumns:
    """老库已有旧表结构时，`init()` 必须正常补列建索引、绝不丢数据或抛异常。"""

    LEGACY_LOG_DDL = """
    CREATE TABLE scrape_log(
      id INTEGER PRIMARY KEY AUTOINCREMENT, source_name TEXT NOT NULL, key TEXT DEFAULT '',
      status TEXT NOT NULL, latency_ms INTEGER DEFAULT 0, error_summary TEXT DEFAULT '',
      created_at TEXT DEFAULT '');
    CREATE INDEX idx_scrape_log_source ON scrape_log(source_name, id DESC);
    """

    def _legacy_db(self, store_mod, tmp_path):
        db = tmp_path / "legacy074.db"
        with sqlite3.connect(db) as conn:
            conn.executescript(self.LEGACY_LOG_DDL)
            conn.execute(
                "INSERT INTO scrape_log(source_name, key, status, created_at) "
                "VALUES('javtxt','SNOS380','ok','2026-10-14 10:00:00')"
            )
            conn.executescript(LEGACY_DOWNLOADS_DDL)
            conn.execute(
                "INSERT INTO downloads(key, number, title) "
                "VALUES('IPZZ961','IPZZ-961','老片')"
            )
        return db

    def test_init_survives_legacy_scrape_log(self, store_mod, tmp_path):
        db = self._legacy_db(store_mod, tmp_path)
        store = store_mod.Store(db_path=db)
        store.init()
        assert {"reason", "http_status", "run_id"} <= columns_of(store, "scrape_log")
        assert_scrape_log_tail(store)
        row = store._connect().execute("SELECT key FROM scrape_log").fetchone()
        assert row and row[0] == "SNOS380"
        names = {
            row[0]
            for row in store._exec("SELECT name FROM sqlite_master WHERE type='index'", fetch=True)
        }
        assert "idx_scrape_log_run" in names

    def test_indexes_exist_after_init(self, store_mod, tmp_path):
        store = make_store(store_mod, tmp_path)
        names = {
            row[0]
            for row in store._exec("SELECT name FROM sqlite_master WHERE type='index'", fetch=True)
        }
        assert {
            "idx_scrape_log_run",
            "idx_meta_next_retry",
            "idx_meta_last_scraped",
            "idx_site_snapshot_fetched",
            "idx_downloads_completed",
        } <= names

    def test_broken_index_does_not_block_init(self, store_mod, tmp_path, monkeypatch):
        db = self._legacy_db(store_mod, tmp_path)
        store = store_mod.Store(db_path=db)
        monkeypatch.setattr(
            store_mod,
            "_INDEXES",
            store_mod._INDEXES + (("idx_broken", "scrape_log(不存在的列)"),),
        )
        store.init()
        assert "run_id" in columns_of(store, "scrape_log")


class TestMigrationBackup:
    """迁移在线备份、`schema_meta` 版本表与幂等性。"""

    def test_legacy_db_is_backed_up_and_stamped(self, store_mod, tmp_path):
        db = tmp_path / "old.db"
        first = store_mod.Store(db_path=db)
        first.init()
        first.known_add("IPZZ-961")
        with sqlite3.connect(db) as conn:
            conn.execute("DROP TABLE schema_meta")
        again = store_mod.Store(db_path=db)
        again.init()
        backups = sorted(tmp_path.glob("old.db.pre-migrate-v0-*.bak"))
        assert len(backups) == 1
        with sqlite3.connect(backups[0]) as conn:
            assert conn.execute("SELECT COUNT(*) FROM known").fetchone()[0] == 1
            assert conn.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        info = again.schema_info()
        assert info["version"] == store_mod._SCHEMA_VERSION
        assert info["target"] == store_mod._SCHEMA_VERSION
        assert info["migrated_at"] and info["backup"].endswith(".bak")
        assert info["note"] == store_mod._MIGRATIONS[-1][1]

    def test_fresh_db_needs_no_backup(self, store_mod, tmp_path):
        store = store_mod.Store(db_path=tmp_path / "new.db")
        store.init()
        assert list(tmp_path.glob("*.bak")) == []
        assert store.schema_version() == store_mod._SCHEMA_VERSION

    def test_second_init_does_not_back_up_again(self, store_mod, tmp_path):
        db = tmp_path / "x.db"
        store_mod.Store(db_path=db).init()
        for _ in range(3):
            store_mod.Store(db_path=db).init()
        assert list(tmp_path.glob("*.bak")) == []

    def test_backups_are_pruned_to_three(self, store_mod, tmp_path):
        store = store_mod.Store(db_path=tmp_path / "x.db")
        store.init()
        for index in range(5):
            old = tmp_path / f"x.db.pre-migrate-v0-2026100{index}-0000.bak"
            old.write_bytes(b"SQLite format 3\x00")
            os.utime(old, (1000 + index, 1000 + index))
        assert store._prune_backups(keep=3) == 2
        assert len(list(tmp_path.glob("*.bak"))) == 3
        newest = sorted(p.name for p in tmp_path.glob("*.bak"))[-1]
        assert "20261004" in newest

    def test_backup_failure_does_not_block_migration(self, store_mod, tmp_path, monkeypatch):
        db = tmp_path / "old.db"
        store = store_mod.Store(db_path=db)
        store.init()
        with sqlite3.connect(db) as conn:
            conn.execute("DROP TABLE schema_meta")
        real_connect = store_mod.sqlite3.connect

        def fake_connect(target, *args, **kwargs):
            if str(target).endswith(".bak"):
                raise sqlite3.OperationalError("disk full")
            return real_connect(target, *args, **kwargs)

        monkeypatch.setattr(store_mod.sqlite3, "connect", fake_connect)
        again = store_mod.Store(db_path=db)
        again.init()
        assert again.schema_version() == store_mod._SCHEMA_VERSION
        assert list(tmp_path.glob("*.bak")) == []


class TestSchemaUpgrade:
    """历史表结构保留（绝不 DROP）、索引存在与幂等升级。"""

    V4_TABLES = ("meta", "media_item", "name_map", "translate", "scrape_log", "actor")

    def test_old_tables_preserved(self, store_mod, tmp_path):
        store = make_store(store_mod, tmp_path)
        tables = tables_of(store)
        for name in self.V4_TABLES:
            assert name in tables

    def test_media_item_indexes(self, store_mod, tmp_path):
        store = make_store(store_mod, tmp_path)
        rows = store._connect().execute(
            "SELECT name FROM sqlite_master WHERE type='index'"
        ).fetchall()
        names = {r[0] for r in rows}
        assert {"idx_media_item_key", "idx_media_item_emby"} <= names

    def test_downloads_v4_columns(self, store_mod, tmp_path):
        store = make_store(store_mod, tmp_path)
        assert {"version_tags", "emby_id", "failed_reason"} <= columns_of(store, "downloads")

    def test_meta_and_scrape_log_v080_columns(self, store_mod, tmp_path):
        store = make_store(store_mod, tmp_path)
        assert "field_sources_json" in columns_of(store, "meta")
        assert {"reason", "http_status", "run_id"} <= columns_of(store, "scrape_log")
        assert_scrape_log_tail(store)

    def test_legacy_meta_gets_field_sources_column(self, store_mod, tmp_path):
        db = tmp_path / "legacy-meta.db"
        store = store_mod.Store(db_path=db)
        store.init()
        with sqlite3.connect(db) as conn:
            conn.execute(
                "INSERT INTO meta(key, display_number, title_zh, field_sources_json) "
                "VALUES('SNOS380', 'SNOS-380', '老中文标题', '{\"plot_zh\": \"javtxt\"}')"
            )
            conn.execute("ALTER TABLE meta DROP COLUMN field_sources_json")
        assert "field_sources_json" not in columns_of(store, "meta")

        again = store_mod.Store(db_path=db)
        again.init()
        assert "field_sources_json" in columns_of(again, "meta")
        row = again._connect().execute(
            "SELECT title_zh, field_sources_json FROM meta WHERE key='SNOS380'"
        ).fetchone()
        assert row == ("老中文标题", "{}")

    def test_legacy_db_gets_v4_columns_and_keeps_rows(self, store_mod, tmp_path):
        db = tmp_path / "legacy.db"
        with sqlite3.connect(db) as conn:
            conn.executescript(LEGACY_DOWNLOADS_DDL)
            conn.execute("INSERT INTO downloads(key, number, title) VALUES('IPZZ961','IPZZ-961','老片')")
        store = store_mod.Store(db_path=db)
        store.init()
        assert {"version_tags", "emby_id", "failed_reason"} <= columns_of(store, "downloads")
        rows = store.download_list()
        assert len(rows) == 1 and rows[0]["title"] == "老片"
        assert rows[0]["version_tags"] == "{}" and rows[0]["emby_id"] == ""

    def test_init_is_idempotent(self, store_mod, tmp_path):
        db = tmp_path / "avhelper.db"
        store = store_mod.Store(db_path=db)
        store.init()
        store.fav_add("演员A", "甲", "")
        store.alias_set("演员A", "小甲")
        store.known_add("IPZZ-961")
        before = (len(store.fav_list()), len(store.known_all()), len(store.alias_map()))
        for _ in range(3):
            store.init()
        after = (len(store.fav_list()), len(store.known_all()), len(store.alias_map()))
        assert before == after


class TestDownloadsV4Columns:
    """`downloads` 三列的写入与合并口径。"""

    def test_upsert_writes_and_exposes_new_columns(self, store_mod, tmp_path):
        store = make_store(store_mod, tmp_path)
        store.download_upsert(
            "IPZZ-961",
            state="downloading",
            source="plugin",
            version_tags={"is_zh_sub": True, "resolution": "1080p"},
            emby_id="12598",
        )
        row = store.download_map()["IPZZ961"]
        assert row["version_tags"] == '{"is_zh_sub": true, "resolution": "1080p"}'
        assert row["emby_id"] == "12598"
        assert row["failed_reason"] == ""

        store.download_upsert(
            "IPZZ-961",
            state="failed",
            source="plugin",
            failed_reason="种子状态 error",
        )
        row = store.download_map()["IPZZ961"]
        assert row["state"] == "failed" and row["failed_reason"] == "种子状态 error"
        assert row["emby_id"] == "12598"
        assert "is_zh_sub" in row["version_tags"]

    def test_upsert_accepts_string_tags(self, store_mod, tmp_path):
        store = make_store(store_mod, tmp_path)
        store.download_upsert("IPZZ-961", version_tags='{"is_iso": true}')
        assert store.download_map()["IPZZ961"]["version_tags"] == '{"is_iso": true}'

    def test_seed_only_fills_empty(self, store_mod, tmp_path):
        store = make_store(store_mod, tmp_path)
        store.download_upsert(
            "SNOS-380",
            source="plugin",
            state="downloading",
            version_tags={"resolution": "1080p"},
            emby_id="12598",
            failed_reason="先前的失败",
        )
        store.download_seed([
            {
                "number": "SNOS-380",
                "source": "library",
                "state": "downloaded",
                "version_tags": {"resolution": "2160p"},
                "emby_id": "99999",
                "failed_reason": "库里的写法",
            }
        ])
        row = store.download_map()["SNOS380"]
        assert row["version_tags"] == '{"resolution": "1080p"}'
        assert row["emby_id"] == "12598"
        assert row["failed_reason"] == "先前的失败"
        assert row["state"] == "downloaded"

    def test_seed_fills_empty_new_columns(self, store_mod, tmp_path):
        store = make_store(store_mod, tmp_path)
        store.download_seed([
            {
                "number": "SNOS-380",
                "source": "library",
                "state": "downloaded",
                "version_tags": {"is_zh_sub": True},
                "emby_id": "12598",
            }
        ])
        row = store.download_map()["SNOS380"]
        assert row["version_tags"] == '{"is_zh_sub": true}' and row["emby_id"] == "12598"

    def test_old_rows_read_as_empty_defaults(self, store_mod, tmp_path):
        db = tmp_path / "legacy.db"
        with sqlite3.connect(db) as conn:
            conn.executescript(LEGACY_DOWNLOADS_DDL)
            conn.execute("INSERT INTO downloads(key, number, title) VALUES('IPZZ961','IPZZ-961','老片')")
        store = store_mod.Store(db_path=db)
        store.init()
        row = store.download_map()["IPZZ961"]
        assert row["version_tags"] == "{}" and row["emby_id"] == "" and row["failed_reason"] == ""
        assert set(row) == {
            "key",
            "number",
            "title",
            "actor",
            "thumb",
            "size",
            "hash",
            "path",
            "downloader",
            "state",
            "source",
            "created_at",
            "completed_at",
            "updated_at",
            "hidden",
            "version_tags",
            "emby_id",
            "failed_reason",
        }


class TestLegacyBehaviourKept:
    """老接口语义没被升级破坏。"""

    def test_alias_kv_and_ledger_still_work(self, store_mod, tmp_path):
        store = make_store(store_mod, tmp_path)
        store.alias_set("桃園怜奈", "桃子")
        assert store.alias_map() == {"桃園怜奈": "桃子"}
        store.alias_set("桃園怜奈", "")
        assert store.alias_map() == {}
        value = store.kv_update("queue", lambda old: (old or []) + ["新的"])
        assert value == ["新的"]
        assert store.kv_get("queue") == ["新的"]

        store.download_upsert("IPZZ-961", source="plugin", state="downloaded")
        assert store.download_delete("IPZZ-961") is True
        assert store.download_list(store_mod.PLUGIN_SOURCES) == []

    def test_threads_writing_concurrently_do_not_lose_rows(self, store_mod, tmp_path):
        store = make_store(store_mod, tmp_path)

        def worker(tag):
            for idx in range(15):
                store.known_add(f"{tag}-{idx}")

        threads = [threading.Thread(target=worker, args=(f"T{n}",)) for n in range(4)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(20)
        assert len(store.known_all()) == 60


class TestSlowDiskResilience:
    """慢盘韧性（busy_timeout 30s / locked 退避一次 / 慢 SQL 日志）。"""

    def test_busy_timeout_is_raised_to_30s(self, store_mod, tmp_path):
        store = make_store(store_mod, tmp_path)
        conn = store._connect()
        assert conn.execute("PRAGMA busy_timeout").fetchone()[0] == store_mod.BUSY_TIMEOUT_MS
        assert store_mod.BUSY_TIMEOUT_MS == 30000

    def test_locked_write_is_retried_once(self, store_mod, monkeypatch):
        waits: list = []
        monkeypatch.setattr(store_mod.time, "sleep", lambda sec: waits.append(sec))

        class _Cur:
            @staticmethod
            def fetchall():
                return [(1,)]

        class _Flaky:
            def __init__(self):
                self.calls = 0

            def execute(self, sql, args):
                self.calls += 1
                if self.calls == 1:
                    raise sqlite3.OperationalError("database is locked")
                return _Cur()

        conn = _Flaky()
        assert store_mod._run(conn, "UPDATE t SET a=1", (), False) is None
        assert conn.calls == 2 and waits == [store_mod.LOCK_RETRY_SLEEP]

    def test_other_operational_errors_are_not_retried(self, store_mod):
        class _Bad:
            calls = 0

            def execute(self, sql, args):
                _Bad.calls += 1
                raise sqlite3.OperationalError("no such column: x")

        with pytest.raises(sqlite3.OperationalError):
            store_mod._run(_Bad(), "UPDATE t SET x=1", (), False)
        assert _Bad.calls == 1

    def test_slow_sql_is_logged_once_per_window(self, store_mod, monkeypatch):
        rows: list = []
        monkeypatch.setattr(
            store_mod,
            "logger",
            types.SimpleNamespace(warning=lambda msg: rows.append(msg), error=lambda msg: rows.append(msg)),
        )
        monkeypatch.setattr(store_mod, "_slow_last", 0.0)
        store_mod._log_slow("SELECT * FROM meta WHERE key=?", 500)
        store_mod._log_slow("SELECT * FROM meta WHERE key=?", 500)
        assert len(rows) == 1
        assert "慢查询" in rows[0]

    def test_fast_sql_is_not_logged(self, store_mod, monkeypatch):
        rows: list = []
        monkeypatch.setattr(
            store_mod,
            "logger",
            types.SimpleNamespace(warning=lambda msg: rows.append(msg), error=lambda msg: rows.append(msg)),
        )
        monkeypatch.setattr(store_mod, "_slow_last", 0.0)
        store_mod._log_slow("SELECT 1", store_mod.SLOW_SQL_MS - 1)
        assert rows == []
