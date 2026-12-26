"""下载投递三件（下载器 / 保存目录 / 分类）与单次覆盖的单测（v1.1.0 §1，Issue #4）。

钉住五件事：

1. **空保存目录不能变成当前目录**：`savePath=""` 时交给下载链的 `download_dir` 必须是
   `None`（旧写法 `Path("")` 到了宿主那边等价于 `Path(".")`，种子会落到进程工作目录）。
2. **配置里的三件在四条下载链上都透传**（任务下载 / 订阅自动下载 / 磁力 / 站点广场直下）。
3. **显式空分类保留**：`merge_rule({"category": ""})` 保留空串，投递时翻译成
   `category=None`；缺键仍是默认分类。
4. **单次覆盖（delivery）优先生效，且不回写全局规则**。
5. `downloader_options()` 的过滤 / 排序 / 降级，以及 `/bootstrap` 的 `downloaders` 与 `rev` 指纹。
"""

import sys
import types

import pytest

from test_api_scrape import FakeRequest, _load_entry, call


@pytest.fixture(scope="module")
def api_mod():
    """插件入口模块（`__init__.py`）。"""
    return _load_entry()


@pytest.fixture
def store(store_mod, tmp_path):
    """真 Store（临时库）。"""
    instance = store_mod.Store(db_path=tmp_path / "delivery_api.db")
    instance.init()
    return instance

# ---------------------------------------------------------------- 替身


class _Chain:
    """下载链替身：只记下每次 `download(**kwargs)` 的入参。"""

    def __init__(self):
        self.calls = []

    def download(self, **kwargs):
        self.calls.append(kwargs)
        return ("qb-main", "f" * 40, "", "添加下载成功")


class _Notifier:
    def __init__(self):
        self.notices = []

    def _push(self, title, body=""):
        notice = {"title": title, "body": body}
        self.notices.append(notice)
        return notice

    info = _push

    def download_start(self, number, cand, image=""):
        return self._push("开始下载", number)

    def candidate_ready(self, number, count, task_id=""):
        return self._push("发现候选，等你确认", f"{number} · {count} 个结果")

    def sub_hit_number(self, number):
        return self._push("订阅命中，开始搜索", f"番号 {number}")

    def sub_new_actor(self, actor, number):
        return self._push("订阅命中新片", f"{actor} 新作 {number}")

    def limited(self, reason):
        return self._push("检查被限流", reason)

    def auth_expired(self, detail=""):
        return self._push("登录已失效", detail)


class _Limiter:
    def check_allowed(self, max_per_day, min_interval):
        return True, ""

    def note_check(self):
        return None

    def site_available(self, name):
        return True, ""

    def throttle(self):
        return None

    def note_site_search(self, name):
        return None

    def site_gap(self):
        return None

    def site_cooldown(self, name):
        return None


class _Searcher:
    def resolve(self, content, site):
        return str(content or ""), ""


class _Plugin:
    """插件替身：只提供下载链、磁力缓存与封面查询。"""

    def __init__(self):
        self.chain = _Chain()
        self.rule = {}

    def global_rule(self):
        return dict(self.rule)

    def magnets_cached(self, number):
        return []

    def magnets_failed_recently(self, number):
        return False

    def thumbs_of(self, numbers):
        return {}

    def remember_thumbs(self, mapping):
        return None

    def fill_thumbs(self, rows):
        return False

    def image_url(self, url):
        return str(url or "")


def _engine(tasks_mod, store_mod, tmp_path, rule=None):
    store = store_mod.Store(db_path=tmp_path / "delivery.db")
    store.init()
    plugin = _Plugin()
    plugin.rule = dict(rule or {})
    engine = tasks_mod.TaskEngine(plugin, store, _Limiter(), _Notifier())
    engine.searcher = _Searcher()
    return engine, store, plugin.chain


def _cand(site="站点甲", src="PT", pas=True, picked=True, score=80):
    return {
        "src": src, "site": site, "spec": "1080p / H264", "res": "1080p", "cnsub": True,
        "uncensored": False, "size": "1.2 GB", "seeders": 20, "free": False,
        "pref": True, "group": "", "title": "IPZZ-961", "score": score,
        "pass": pas, "picked": picked, "breakdown": "",
        "_enclosure": "http://site.example/download/1" if src == "PT" else "",
        "_site_name": site, "_page_url": "", "adapter": "",
        **({"hash": "a" * 40} if src == "BT" else {}),
    }


def _rule(**overrides):
    base = {
        "res": "1080p", "mustCnsub": False, "preferUncensored": True, "allow4k": True,
        "minSeeders": 3, "sites": [], "prefSites": [], "btFallback": True,
        "trigger": "notify", "maxPerDay": 6, "minIntervalMin": 240,
        "savePath": "", "category": "avi", "downloader": "",
    }
    base.update(overrides)
    return base


CUSTOM_DIR = "/data/media/av-custom"
NUM = "IPZZ-961"


# ---------------------------------------------------------------- 1. 归一规则


class TestResolveDelivery:
    def test_missing_or_none_category_falls_back_to_default(self, tasks_mod):
        assert tasks_mod.merge_rule({})["category"] == tasks_mod.DEFAULT_CATEGORY
        assert tasks_mod.merge_rule({"category": None})["category"] == tasks_mod.DEFAULT_CATEGORY

    def test_explicit_empty_category_survives_merge(self, tasks_mod):
        """用户主动清空分类：`""` 必须原样保留（旧写法会 or 回默认分类）。"""
        assert tasks_mod.merge_rule({"category": ""})["category"] == ""
        assert tasks_mod.merge_rule({"category": "  "})["category"] == ""

    def test_empty_save_path_yields_none_dir(self, tasks_mod):
        download_dir, category_arg, downloader_arg, save, category = tasks_mod.resolve_delivery(
            _rule())
        assert download_dir is None
        assert category_arg == "avi"
        assert downloader_arg is None
        assert save == ""
        assert category == "avi"

    def test_empty_category_yields_none_category_arg(self, tasks_mod):
        download_dir, category_arg, _downloader, save, category = tasks_mod.resolve_delivery(
            _rule(category=""))
        assert download_dir is None
        assert category_arg is None
        assert save == ""
        assert category == ""

    def test_rule_values_are_passed_through(self, tasks_mod):
        download_dir, category_arg, downloader_arg, save, category = tasks_mod.resolve_delivery(
            _rule(savePath=CUSTOM_DIR, category="avx", downloader="qb-main"))
        assert download_dir == tasks_mod.Path(CUSTOM_DIR)
        assert category_arg == "avx"
        assert downloader_arg == "qb-main"
        assert save == CUSTOM_DIR
        assert category == "avx"

    def test_override_wins_and_strips(self, tasks_mod):
        download_dir, category_arg, downloader_arg, save, category = tasks_mod.resolve_delivery(
            _rule(savePath=CUSTOM_DIR, category="avx", downloader="qb-main"),
            {"savePath": "  /data/other  ", "category": "avz", "downloader": " tr "},
        )
        assert download_dir == tasks_mod.Path("/data/other")
        assert category_arg == "avz"
        assert downloader_arg == "tr"
        assert save == "/data/other"
        assert category == "avz"

    def test_override_none_means_no_override(self, tasks_mod):
        download_dir, category_arg, downloader_arg, _save, _category = tasks_mod.resolve_delivery(
            _rule(savePath=CUSTOM_DIR, category="avx", downloader="qb-main"),
            {"savePath": None, "category": None, "downloader": None},
        )
        assert download_dir == tasks_mod.Path(CUSTOM_DIR)
        assert category_arg == "avx"
        assert downloader_arg == "qb-main"

    def test_override_empty_strings_clear_values(self, tasks_mod):
        download_dir, category_arg, downloader_arg, save, category = tasks_mod.resolve_delivery(
            _rule(savePath=CUSTOM_DIR, category="avx", downloader="qb-main"),
            {"savePath": "", "category": "", "downloader": ""},
        )
        assert download_dir is None
        assert category_arg is None
        assert downloader_arg is None
        assert save == ""
        assert category == ""


# ---------------------------------------------------------------- 2. 四条下载链


class TestDownloadChains:
    def _task(self, engine):
        task = {
            "id": "t" + "0" * 10,
            "number": NUM,
            "actor": "",
            "cands": [_cand()],
            "state": "await",
            "reason": "",
            "thumb": "",
            "auto": False,
            "rule": _rule(savePath=CUSTOM_DIR, category="avx", downloader="qb-main"),
            "source": "manual",
            "pending": "",
        }
        engine.store.task_add(task)
        return task

    def test_task_download_passes_config(self, tasks_mod, store_mod, tmp_path):
        engine, store, chain = _engine(tasks_mod, store_mod, tmp_path)
        task = self._task(engine)
        result = engine.download(task["id"])
        assert result["ok"] is True
        call_kwargs = chain.calls[0]
        assert call_kwargs["download_dir"] == tasks_mod.Path(CUSTOM_DIR)
        assert call_kwargs["category"] == "avx"
        assert call_kwargs["downloader"] == "qb-main"
        entry = (store.kv_get(tasks_mod.QUEUE_KEY) or [])[0]
        assert entry["savePath"] == CUSTOM_DIR
        assert entry["category"] == "avx"

    def test_task_download_empty_save_path_gives_none(self, tasks_mod, store_mod, tmp_path):
        engine, store, chain = _engine(tasks_mod, store_mod, tmp_path)
        task = self._task(engine)
        task["rule"] = _rule()
        store.task_add(task)
        assert engine.download(task["id"])["ok"] is True
        assert chain.calls[0]["download_dir"] is None
        entry = (store.kv_get(tasks_mod.QUEUE_KEY) or [])[0]
        assert entry["savePath"] == ""

    def test_task_delivery_override_wins_over_task_rule(self, tasks_mod, store_mod, tmp_path):
        engine, store, chain = _engine(tasks_mod, store_mod, tmp_path)
        task = self._task(engine)
        result = engine.download(task["id"], delivery={"savePath": "", "category": "one-off",
                                                       "downloader": "tr"})
        assert result["ok"] is True
        call_kwargs = chain.calls[0]
        assert call_kwargs["download_dir"] is None
        assert call_kwargs["category"] == "one-off"
        assert call_kwargs["downloader"] == "tr"
        entry = (store.kv_get(tasks_mod.QUEUE_KEY) or [])[0]
        assert entry["savePath"] == ""
        assert entry["category"] == "one-off"

    def test_queue_row_save_path_extends_wash_roots(self, tasks_mod, store_mod, tmp_path):
        """队列行存的是实际生效目录，洗版删旧白名单要自动带上自定义目录。"""
        engine, store, _chain = _engine(tasks_mod, store_mod, tmp_path)
        task = self._task(engine)
        engine.download(task["id"])
        entry = (store.kv_get(tasks_mod.QUEUE_KEY) or [])[0]
        assert CUSTOM_DIR in engine._media_roots(entry)

    def test_magnet_download_passes_config(self, tasks_mod, store_mod, tmp_path):
        engine, store, chain = _engine(
            tasks_mod, store_mod, tmp_path,
            rule=_rule(savePath=CUSTOM_DIR, category="avx", downloader="qb-main"))
        result = engine.download_magnet(NUM, "a" * 40, "某个种子")
        assert result["ok"] is True
        call_kwargs = chain.calls[0]
        assert call_kwargs["download_dir"] == tasks_mod.Path(CUSTOM_DIR)
        assert call_kwargs["category"] == "avx"
        assert call_kwargs["downloader"] == "qb-main"
        entry = (store.kv_get(tasks_mod.QUEUE_KEY) or [])[0]
        assert entry["savePath"] == CUSTOM_DIR
        assert entry["category"] == "avx"

    def test_magnet_download_empty_save_path_gives_none(self, tasks_mod, store_mod, tmp_path):
        engine, _store, chain = _engine(tasks_mod, store_mod, tmp_path, rule=_rule())
        assert engine.download_magnet(NUM, "a" * 40)["ok"] is True
        assert chain.calls[0]["download_dir"] is None
        assert chain.calls[0]["category"] == "avi"
        assert chain.calls[0]["downloader"] is None

    def test_magnet_delivery_override(self, tasks_mod, store_mod, tmp_path):
        engine, store, chain = _engine(tasks_mod, store_mod, tmp_path, rule=_rule())
        engine.download_magnet(NUM, "a" * 40, delivery={"savePath": CUSTOM_DIR,
                                                       "category": "", "downloader": "tr"})
        call_kwargs = chain.calls[0]
        assert call_kwargs["download_dir"] == tasks_mod.Path(CUSTOM_DIR)
        assert call_kwargs["category"] is None
        assert call_kwargs["downloader"] == "tr"
        entry = (store.kv_get(tasks_mod.QUEUE_KEY) or [])[0]
        assert entry["savePath"] == CUSTOM_DIR
        assert entry["category"] == ""

    def test_square_direct_passes_config(self, tasks_mod, store_mod, tmp_path):
        engine, store, chain = _engine(
            tasks_mod, store_mod, tmp_path,
            rule=_rule(savePath=CUSTOM_DIR, category="avx", downloader="qb-main"))
        ticket = {"cand": _cand(), "number": NUM, "actor": "", "thumb": ""}
        result = engine.download_direct(ticket)
        assert result["ok"] is True
        call_kwargs = chain.calls[0]
        assert call_kwargs["download_dir"] == tasks_mod.Path(CUSTOM_DIR)
        assert call_kwargs["category"] == "avx"
        assert call_kwargs["downloader"] == "qb-main"
        entry = (store.kv_get(tasks_mod.QUEUE_KEY) or [])[0]
        assert entry["savePath"] == CUSTOM_DIR

    def test_square_direct_empty_save_path_gives_none(self, tasks_mod, store_mod, tmp_path):
        engine, _store, chain = _engine(tasks_mod, store_mod, tmp_path, rule=_rule())
        ticket = {"cand": _cand(), "number": NUM, "actor": "", "thumb": ""}
        assert engine.download_direct(ticket)["ok"] is True
        assert chain.calls[0]["download_dir"] is None

    def test_square_direct_delivery_override(self, tasks_mod, store_mod, tmp_path):
        engine, store, chain = _engine(tasks_mod, store_mod, tmp_path,
                                       rule=_rule(savePath=CUSTOM_DIR, category="avx"))
        ticket = {"cand": _cand(), "number": NUM, "actor": "", "thumb": ""}
        engine.download_direct(ticket, delivery={"savePath": "", "category": "", "downloader": ""})
        call_kwargs = chain.calls[0]
        assert call_kwargs["download_dir"] is None
        assert call_kwargs["category"] is None
        assert call_kwargs["downloader"] is None
        entry = (store.kv_get(tasks_mod.QUEUE_KEY) or [])[0]
        assert entry["savePath"] == ""
        assert entry["category"] == ""

    def test_subscription_auto_download_passes_config(self, tasks_mod, store_mod, tmp_path):
        """订阅检查 → 自动下载这条路同样按规则投递（Issue #4 的四个入口之一）。"""
        engine, store, chain = _engine(tasks_mod, store_mod, tmp_path)
        engine.search_candidates = lambda keyword, rule, only_sites=None: ([_cand()], [])
        rule = _rule(savePath=CUSTOM_DIR, category="avx", downloader="qb-main", trigger="auto")
        store.sub_add("number", NUM, rule)
        engine.check()
        assert len(chain.calls) == 1
        call_kwargs = chain.calls[0]
        assert call_kwargs["download_dir"] == tasks_mod.Path(CUSTOM_DIR)
        assert call_kwargs["category"] == "avx"
        assert call_kwargs["downloader"] == "qb-main"


# ---------------------------------------------------------------- 3. 接口层单次覆盖


class _RecordingEngine:
    """接口层替身：只记下三个下载端点收到的参数（含 `delivery` / `cid`）。"""

    def __init__(self):
        self.calls = []

    def download(self, tid, site_name="", image_base="", force=False, wash_mode="",
                 delivery=None, cid=""):
        self.calls.append(("download", tid, delivery, cid))
        return {"ok": True, "message": "已提交下载", "hash": "f" * 40, "number": NUM,
                "notice": None}

    def download_magnet(self, number, info_hash, name="", delivery=None):
        self.calls.append(("magnet", info_hash, delivery))
        return {"ok": True, "message": "已提交下载", "hash": info_hash, "downloader": "qb"}

    def download_direct(self, ticket, *, wash_mode="", image_base="", delivery=None):
        self.calls.append(("direct", ticket.get("number"), delivery))
        return {"ok": True, "message": "已提交下载", "hash": "f" * 40, "number": NUM}

    def site_options(self):
        return []

    def downloader_options(self):
        return []

    def task_list(self, limit=50):
        return []

    def queue(self, fresh=False):
        return []


@pytest.fixture
def _api(api_mod, store):
    """最小插件实例：真实 Store + 记录型引擎。"""
    instance = api_mod.AVHelper()
    instance._enabled = True
    instance._store = store
    instance._engine = _RecordingEngine()
    instance._batch_index_cache = (0.0, {})
    instance._detail_summary_cache = None
    return instance


class TestApiDeliveryOverride:
    def test_snapshot_failure_keeps_download_receipt(self, _api):
        calls = []

        def unavailable(fresh=False):
            calls.append(fresh)
            raise OSError("queue unavailable")

        _api.engine.queue = unavailable
        result = call(_api.api_task_download(FakeRequest({"id": "t1"})))
        assert result["success"] and result["hash"] == "f" * 40
        assert result["queue"] is None and calls == [False]

    def test_task_download_accepts_delivery(self, _api):
        body = {"id": "t1", "downloader": "qb-main", "savePath": " /data/other ",
                "category": ""}
        call(_api.api_task_download(FakeRequest(body)))
        name, tid, delivery, _cid = _api.engine.calls[-1]
        assert (name, tid) == ("download", "t1")
        assert delivery == {"downloader": "qb-main", "savePath": " /data/other ", "category": ""}

    def test_task_download_forwards_candidate_key(self, _api):
        """FND-002 契约：`cid`（用户点的那一行）必须走到引擎，不能只发站点。"""
        call(_api.api_task_download(FakeRequest({"id": "t1", "site": "馒头", "cid": "c2"})))
        assert _api.engine.calls[-1][3] == "c2"
        # 老前端不带该键：原样传空串，引擎走 `site` 回退
        call(_api.api_task_download(FakeRequest({"id": "t1", "site": "馒头"})))
        assert _api.engine.calls[-1][3] == ""

    def test_task_download_without_override_keeps_none(self, _api):
        call(_api.api_task_download(FakeRequest({"id": "t1"})))
        assert _api.engine.calls[-1][2] is None

    def test_task_download_none_values_are_not_overrides(self, _api):
        call(_api.api_task_download(FakeRequest({"id": "t1", "downloader": None,
                                                 "savePath": None, "category": None})))
        assert _api.engine.calls[-1][2] is None

    def test_magnet_download_accepts_delivery(self, _api):
        call(_api.api_magnet_download(FakeRequest({"hash": "a" * 40, "number": NUM,
                                                   "category": "one-off"})))
        name, info_hash, delivery = _api.engine.calls[-1]
        assert name == "magnet" and info_hash == "a" * 40
        assert delivery == {"category": "one-off"}

    def test_pt_square_download_accepts_delivery(self, _api, monkeypatch, api_mod):
        ticket = {"cand": _cand(), "number": NUM, "actor": "", "thumb": ""}
        monkeypatch.setattr(api_mod.ptsquare, "take_ticket", lambda token: dict(ticket))
        call(_api.api_pt_square_download(FakeRequest({"token": "pt_1", "downloader": "tr"})))
        name, number, delivery = _api.engine.calls[-1]
        assert (name, number) == ("direct", NUM)
        assert delivery == {"downloader": "tr"}

    def test_delivery_does_not_touch_saved_rule(self, _api, store, api_mod):
        """单次覆盖只影响这一次投递，全局规则快照一字不动。"""
        store.kv_set(api_mod.GLOBAL_RULE_KEY, _rule(savePath=CUSTOM_DIR, category="avx"))
        before = _api.global_rule()
        call(_api.api_task_download(FakeRequest({"id": "t1", "savePath": "", "category": "",
                                                 "downloader": ""})))
        assert _api.global_rule() == before
        assert _api.global_rule()["savePath"] == CUSTOM_DIR
        assert _api.global_rule()["category"] == "avx"


# ---------------------------------------------------------------- 4. 下载器清单


class _Conf:
    """宿主下载器配置替身（对象属性形态）。"""

    def __init__(self, name, type_, enabled=True, default=False):
        self.name = name
        self.type = type_
        self.enabled = enabled
        self.default = default


def _install_downloader_helper(monkeypatch, configs=None, boom=False):
    module = types.ModuleType("app.sdk.services")

    class _Helper:
        def get_configs(self):
            if boom:
                raise RuntimeError("宿主下载器配置读取失败")
            return configs

    module.DownloaderHelper = _Helper
    monkeypatch.setitem(sys.modules, "app.sdk.services", module)
    return module


class TestDownloaderOptions:
    def test_filters_disabled_and_sorts_default_first(self, tasks_mod, store_mod, tmp_path,
                                                      monkeypatch):
        engine, _store, _chain = _engine(tasks_mod, store_mod, tmp_path)
        _install_downloader_helper(monkeypatch, {
            "qb-backup": _Conf("qb-backup", "qbittorrent"),
            "qb-main": _Conf("qb-main", "qbittorrent", default=True),
            "tr-off": _Conf("tr-off", "transmission", enabled=False),
        })
        options = engine.downloader_options()
        assert [row["name"] for row in options] == ["qb-main", "qb-backup"]
        assert options[0]["default"] is True
        assert options[0]["type"] == "qbittorrent"

    def test_accepts_dict_configs_and_falsy_enabled_strings(self, tasks_mod, store_mod,
                                                            tmp_path, monkeypatch):
        engine, _store, _chain = _engine(tasks_mod, store_mod, tmp_path)
        _install_downloader_helper(monkeypatch, {
            "a": {"name": "a", "type": "qbittorrent", "enabled": "false"},
            "b": {"name": "b", "type": "transmission", "enabled": True, "default": True},
        })
        options = engine.downloader_options()
        assert [row["name"] for row in options] == ["b"]
        assert options[0]["default"] is True

    def test_empty_configs_returns_empty_list(self, tasks_mod, store_mod, tmp_path, monkeypatch):
        engine, _store, _chain = _engine(tasks_mod, store_mod, tmp_path)
        _install_downloader_helper(monkeypatch, None)
        assert engine.downloader_options() == []

    def test_exception_degrades_to_empty_list(self, tasks_mod, store_mod, tmp_path, monkeypatch):
        engine, _store, _chain = _engine(tasks_mod, store_mod, tmp_path)
        _install_downloader_helper(monkeypatch, boom=True)
        assert engine.downloader_options() == []

    def test_bootstrap_exposes_downloaders_and_counts_into_rev(self, api_mod, store,
                                                               sandbox_paths):
        plugin = api_mod.AVHelper()
        plugin._enabled = True
        plugin._store = store

        engine = _RecordingEngine()
        rows = [{"name": "qb-main", "type": "qbittorrent", "default": True}]
        engine.downloader_options = lambda: list(rows)
        plugin._engine = engine

        full = plugin.api_bootstrap()
        assert full["downloaders"] == rows
        rev = full["rev"]

        # 清单变化必须改变指纹（否则前端拿着旧 rev 会被短路，下拉框永远不更新）
        engine.downloader_options = lambda: []
        changed = plugin.api_bootstrap(rev=rev)
        assert "unchanged" not in changed
        assert changed["downloaders"] == []
        assert changed["rev"] != rev
