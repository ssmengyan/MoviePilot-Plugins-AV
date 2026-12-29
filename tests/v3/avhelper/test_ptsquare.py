"""PT 广场（`ptsquare.py`）与成人区浏览适配（`sitesearch.browse` 的纯函数部分）单测。

覆盖方案 §八.1 的四类：

1. 馒头成人区浏览参数：真人 JAV 分类集合、创建时间倒序、标签直筛；
2. 置顶过滤：无关键词时剔除 `topping_level > 0` 的全站历史置顶帖；
3. 同番号聚合：多条种子并成一张卡、组内按通过/分数排序、标签与库状态过滤；
4. 票据池：返回载荷**绝不含** `_enclosure`，票据可换回候选、过期即失效。
"""

import json
from types import SimpleNamespace

import pytest

MTEAM_SITE = {"id": "1", "name": "馒头", "domain": "kp.m-team.cc",
              "apikey": "fake-key", "url": "https://kp.m-team.cc/"}
ROUSI_SITE = {"id": "2", "name": "Rousi", "domain": "rousi.pro",
              "apikey": "fake-key", "url": "https://rousi.pro/"}
OTHER_SITE = {"id": "3", "name": "某站", "domain": "example.com", "url": "https://example.com/"}

BASE_RULE = {
    "res": "1080p", "mustCnsub": False, "preferUncensored": True,
    "preferAiUncensored": True, "allow4k": True, "minSeeders": 0,
    "prefSites": ["馒头"], "sites": [], "btFallback": True,
}


def row(title, *, size=1024 ** 3, seeders=10, free=False, res="1080p",
        cnsub=False, ai=False, uncensored=None, cover="", torrent_id="1",
        site_name="馒头", description=""):
    """造一条「已映射成插件内部结构」的种子行（`browse()` 的 `rows[]` 形状）。"""
    if uncensored is None:
        uncensored = ai
    return {
        "title": title,
        "description": description,
        "enclosure": f"[recipe-secret]{title}",
        "page_url": f"https://kp.m-team.cc/detail/{torrent_id}",
        "site_name": site_name,
        "size": size,
        "seeders": seeders,
        "pubdate": "2026-11-28 10:00:00",
        "downloadvolumefactor": 0.0 if free else 1.0,
        "res_hint": "2160p" if res == "2160p" else "",
        "cnsub_hint": cnsub,
        "uncensored_hint": bool(uncensored),
        "ai_uncensored_hint": bool(ai),
        "discount_label": "FREE" if free else "",
        "cover_hint": cover,
        "torrent_id": str(torrent_id),
        "topping_level": 0,
    }


class FakeSearcher:
    def __init__(self, rows, adapter="mteam", has_more=False):
        self.rows = list(rows)
        self.adapter = adapter
        self.has_more = has_more
        self.calls = []

    def browse(self, site, **kwargs):
        self.calls.append((site, dict(kwargs)))
        return {"rows": [dict(item) for item in self.rows],
                "page": int(kwargs.get("page") or 1),
                "hasMore": bool(self.has_more),
                "total": len(self.rows),
                "note": "",
                "adapter": self.adapter}


class FakeLimiter:
    def __init__(self, ok=True, why=""):
        self.ok = ok
        self.why = why
        self.throttled = 0
        self.notes = []
        self.cooled = []

    def site_available(self, name):
        return (self.ok, self.why)

    def throttle(self):
        self.throttled += 1

    def note_site_search(self, name):
        self.notes.append(name)

    def site_cooldown(self, name):
        self.cooled.append(name)


class FakeEmby:
    def __init__(self, index=None):
        self._index = dict(index or {})

    def index(self):
        return dict(self._index)


class FakeStore:
    def __init__(self, favs=()):
        self.favs = [{"name": name} for name in favs]

    def fav_list(self):
        return list(self.favs)


class FakeEngine:
    def __init__(self, sites, searcher):
        self._sites = list(sites)
        self.searcher = searcher

    def sites(self):
        return list(self._sites)


class FakePlugin:
    def __init__(self, rows, *, sites=None, adapter="mteam", index=None, views=None,
                 favs=(), limiter=None, rule=None):
        self.engine = FakeEngine(sites if sites is not None else [MTEAM_SITE],
                                 FakeSearcher(rows, adapter))
        self.limiter = limiter if limiter is not None else FakeLimiter()
        self._emby = FakeEmby(index)
        self.store = FakeStore(favs)
        self._views = dict(views or {})
        self._rule = dict(rule or BASE_RULE)

    def global_rule(self):
        return dict(self._rule)

    def emby(self):
        return self._emby

    def film_views(self, numbers):
        return {number: self._views[number] for number in numbers if number in self._views}

    def image_url(self, url):
        return f"/img?url={url}"


@pytest.fixture(autouse=True)
def clean_caches(ptsquare_mod):
    """票据池与页面缓存是模块级状态：每个用例前后都清，避免跨用例互相命中。"""
    ptsquare_mod.forget()
    yield
    ptsquare_mod.forget()


# ---------------------------------------------------------------------------
# 一、站点清单与浏览参数
# ---------------------------------------------------------------------------


class TestSites:
    def test_only_mteam_and_rousi(self, ptsquare_mod):
        plugin = FakePlugin([], sites=[MTEAM_SITE, ROUSI_SITE, OTHER_SITE])
        names = [item["name"] for item in ptsquare_mod.square_sites(plugin)]
        assert names == ["馒头", "Rousi"]

    def test_default_site_is_first_available(self, ptsquare_mod):
        plugin = FakePlugin([row("SNIS-896 中字")], sites=[ROUSI_SITE], adapter="rousi")
        payload = ptsquare_mod.square_payload(plugin)
        assert payload["site"] == "Rousi"

    def test_no_site_returns_failure(self, ptsquare_mod):
        plugin = FakePlugin([], sites=[OTHER_SITE])
        payload = ptsquare_mod.square_payload(plugin)
        assert payload["success"] is False
        assert "成人区站点" in payload["message"]


class TestBrowsePayload:
    def test_mteam_jav_categories(self, sitesearch_mod):
        assert sitesearch_mod.MTEAM_JAV_CENSORED == ["410", "424", "431", "437"]
        assert sitesearch_mod.MTEAM_JAV_UNCENSORED == ["429", "430", "432", "426"]
        assert sitesearch_mod.MTEAM_JAV_ALL == [
            "410", "424", "431", "437", "429", "430", "432", "426"]

    def test_browse_payload_defaults(self, sitesearch_mod):
        payload = sitesearch_mod.mteam_browse_payload()
        assert payload["mode"] == "adult"
        assert payload["categories"] == sitesearch_mod.MTEAM_JAV_ALL
        assert payload["pageNumber"] == 1
        assert payload["pageSize"] == sitesearch_mod.BROWSE_PAGE_SIZE
        assert payload["sortField"] == "CREATED_DATE"
        assert payload["sortDirection"] == "DESC"
        assert payload["visible"] == 1
        assert "labelsNew" not in payload and "keyword" not in payload

    def test_browse_payload_labels_and_page_clamp(self, sitesearch_mod):
        payload = sitesearch_mod.mteam_browse_payload(
            categories=sitesearch_mod.MTEAM_JAV_UNCENSORED,
            labels=["AI破解", "中字", "4k"], keyword="三上", page=0)
        assert payload["categories"] == ["429", "430", "432", "426"]
        assert payload["labelsNew"] == ["AI破解", "中字", "4k"]
        assert payload["keyword"] == "三上"
        assert payload["pageNumber"] == 1          # 0 被夹到 1

    def test_drop_toppings_without_keyword(self, sitesearch_mod):
        rows = [
            {"title": "new", "topping_level": 0},
            {"title": "old-topped", "topping_level": 2},
            {"title": "also-new", "topping_level": 0},
        ]
        kept = sitesearch_mod.drop_toppings(rows, "")
        assert [item["title"] for item in kept] == ["new", "also-new"]

    def test_drop_toppings_keeps_all_with_keyword(self, sitesearch_mod):
        rows = [{"title": "old-topped", "topping_level": 3}]
        assert sitesearch_mod.drop_toppings(rows, "SNIS-896") == rows


# ---------------------------------------------------------------------------
# 二、同番号聚合与过滤
# ---------------------------------------------------------------------------


class TestAggregation:
    def test_same_number_merges_into_one_card(self, ptsquare_mod):
        plugin = FakePlugin([
            row("SNIS-896 1080p 中字", res="1080p", cnsub=True, torrent_id="11"),
            row("SNIS-896-LTX 4K", res="2160p", ai=True, torrent_id="12"),
            row("ABF-125 中字", cnsub=True, torrent_id="13"),
        ])
        payload = ptsquare_mod.square_payload(plugin)
        assert payload["success"] is True
        numbers = [item["number"] for item in payload["items"]]
        assert numbers == ["SNIS-896", "ABF-125"]
        card = payload["items"][0]
        assert len(card["torrents"]) == 2
        # 组内按「通过 + 分数」降序（1080P 中字在 1080P 优先策略下分数更高）
        assert [item["score"] for item in card["torrents"]] == sorted(
            [item["score"] for item in card["torrents"]], reverse=True)
        # 卡片与下载目标始终对应同一条实际候选。
        assert card["aiUncensored"] is False and card["res4k"] is False
        assert card["cnsub"] is True
        assert card["torrents"][0]["pass"] is True

    def test_separate_versions_and_ticket_identity(self, ptsquare_mod, tasks_mod, store_mod, tmp_path):
        plugin = FakePlugin([
            row("TEST-001-LTX 1080p 中字", torrent_id="31"),
            row("TEST-001 原版 4K 中字", res="2160p", free=True, torrent_id="32"),
        ], index={"TEST1": {"id": "1", "versions": [
            {"res": "1080P", "aiUncensored": True, "cnsub": True}]}})
        card = ptsquare_mod.square_payload(plugin)["items"][0]
        first, second = card["torrents"]
        assert card["aiUncensored"] and not card["res4k"] and not card["free"]
        assert first["comparison"]["kind"] == "same"
        assert card["upgradeHint"] == first["comparison"]["label"] == "已有同规版"
        assert second["comparison"]["kind"] == "tradeoff"
        ticket = ptsquare_mod.take_ticket(second["token"])
        assert ticket["cand"]["_torrent_id"] == "32"
        assert ptsquare_mod.square_payload(plugin, ai=True, res4k=True)["items"] == []

        calls = []

        def accept(**kwargs):
            calls.append(kwargs["content"])
            return "qb", "TESTHASH", "", "ok"

        store = store_mod.Store(db_path=tmp_path / "avhelper.db")
        store.init()
        plugin.chain = SimpleNamespace(download=accept)
        plugin._emby.lookup = lambda number: plugin._emby._index["TEST1"]
        notifier = SimpleNamespace(download_start=lambda *args, **kwargs: {})
        engine = tasks_mod.TaskEngine(plugin, store, plugin.limiter, notifier)
        engine._site_by_name = lambda name: MTEAM_SITE
        engine.searcher.resolve = lambda content, site: (content, "")
        assert engine.download_direct(ticket, wash_mode="merge")["ok"]
        assert calls == ["[recipe-secret]TEST-001 原版 4K 中字"]
        assert store.kv_get(tasks_mod.QUEUE_KEY, [])[0]["spec"] == second["spec"]

    @pytest.mark.parametrize("title,ai,cn", [
        ("非AI破解 4.8 GB", False, False), ("未破解 无中字", False, False),
        ("AICRACK 中字", True, True), ("LXT 无中文字幕", True, False),
        ("AI破解 非AI破解", False, False), ("LTX 未破解", False, False),
    ])
    def test_version_evidence(self, ptsquare_mod, title, ai, cn):
        plugin = FakePlugin([row("TEST-001 1080p " + title)])
        card = ptsquare_mod.square_payload(plugin)["items"][0]
        assert card["aiUncensored"] is ai
        assert card["cnsub"] is cn
        assert bool(ptsquare_mod.square_payload(plugin, ai=True)["items"]) is ai

    def test_unrecognised_titles_skipped_by_default(self, ptsquare_mod):
        plugin = FakePlugin([
            row("Ocean Taylor OnlyFans Pack", torrent_id="21"),
            row("SNIS-896 中字", torrent_id="22"),
        ])
        payload = ptsquare_mod.square_payload(plugin)
        assert [item["number"] for item in payload["items"]] == ["SNIS-896"]

    def test_include_pack_keeps_collections(self, ptsquare_mod):
        plugin = FakePlugin([row("Ocean Taylor OnlyFans Pack", torrent_id="21")])
        payload = ptsquare_mod.square_payload(plugin, include_pack=True)
        assert len(payload["items"]) == 1
        assert payload["items"][0]["key"].startswith("PACK")
        assert payload["items"][0]["lib"] is None

    def test_tag_filter_keeps_only_matching_torrents(self, ptsquare_mod):
        plugin = FakePlugin([
            row("SNIS-896 1080p", res="1080p", torrent_id="31"),
            row("SNIS-896-LTX 4K", res="2160p", ai=True, torrent_id="32"),
        ])
        payload = ptsquare_mod.square_payload(plugin, ai=True)
        card = payload["items"][0]
        assert len(card["torrents"]) == 1
        assert card["torrents"][0]["aiUncensored"] is True

    def test_free_filter_drops_unmatched_groups(self, ptsquare_mod):
        plugin = FakePlugin([
            row("SNIS-896 1080p", free=False, torrent_id="41"),
            row("ABF-125 1080p", free=True, torrent_id="42"),
        ])
        payload = ptsquare_mod.square_payload(plugin, free=True)
        assert [item["number"] for item in payload["items"]] == ["ABF-125"]

    def test_lib_filter_and_upgrade_hint(self, ptsquare_mod):
        index = {"SNIS896": {
            "id": "900", "name": "SNIS-896 某部片", "path": "/media/9kg/avi/a.mkv",
            "url": "http://emby/web", "versionSummary": "1080P · 中字",
            "versions": [{"sourceId": "1", "name": "a", "path": "/media/9kg/avi/a.mkv",
                          "res": "1080P", "cnsub": True, "aiUncensored": False,
                          "uncensored": False}],
            "item_ids": ["900"],
        }}
        plugin = FakePlugin([
            row("SNIS-896-LTX 4K 中字", res="2160p", ai=True, cnsub=True, torrent_id="51"),
            row("ABF-125 1080p", torrent_id="52"),
        ], index=index)

        payload = ptsquare_mod.square_payload(plugin)
        owned = {item["number"]: item for item in payload["items"]}
        assert owned["SNIS-896"]["lib"]["versionSummary"] == "1080P · 中字"
        assert owned["SNIS-896"]["upgradeHint"] == "版本待核实"
        assert owned["ABF-125"]["lib"] is None
        assert owned["ABF-125"]["upgradeHint"] == ""

        unowned = ptsquare_mod.square_payload(plugin, lib_filter="unowned", fresh=True)
        assert [item["number"] for item in unowned["items"]] == ["ABF-125"]

        only_owned = ptsquare_mod.square_payload(plugin, lib_filter="owned", fresh=True)
        assert [item["number"] for item in only_owned["items"]] == ["SNIS-896"]

    def test_actor_and_favourite_flags(self, ptsquare_mod):
        views = {"SNIS-896": {
            "number": "SNIS-896", "cover": "/img?url=cover",
            "actors": [{"name": "三上悠亚", "jp": "三上悠亜", "avatar": ""}],
            "states": {"download": "none", "library": "not_in_library"},
        }}
        plugin = FakePlugin([row("SNIS-896 中字", torrent_id="61")],
                            views=views, favs=["三上悠亜"])
        card = ptsquare_mod.square_payload(plugin)["items"][0]
        assert card["actor"] == "三上悠亚"
        assert card["actorFavorited"] is True
        assert card["downloaded"] is False

    def test_cover_hint_wrapped_by_proxy(self, ptsquare_mod):
        plugin = FakePlugin([row("SNIS-896 中字",
                                 cover="https://img.m-team.cc/x.jpg", torrent_id="71")])
        card = ptsquare_mod.square_payload(plugin)["items"][0]
        assert card["cover"] == "/img?url=https://img.m-team.cc/x.jpg"

    def test_rousi_kind_filter(self, ptsquare_mod):
        plugin = FakePlugin([
            row("SNIS-896 1080p", torrent_id="81"),
            row("ABF-125-LTX 4K", ai=True, res="2160p", torrent_id="82"),
        ], sites=[ROUSI_SITE], adapter="rousi")
        uncensored = ptsquare_mod.square_payload(plugin, kind="uncensored")
        assert [item["number"] for item in uncensored["items"]] == ["ABF-125"]
        censored = ptsquare_mod.square_payload(plugin, kind="censored", fresh=True)
        assert [item["number"] for item in censored["items"]] == ["SNIS-896"]


# ---------------------------------------------------------------------------
# 三、缓存与限流
# ---------------------------------------------------------------------------


class TestPosterSearch:
    def test_actor_search_merges_by_film_and_keeps_ticket_identity(self, ptsquare_mod, monkeypatch):
        monkeypatch.setattr(ptsquare_mod.namemap, "actor_lookup", lambda word: (
            {"zh": "山野", "jp": "山の", "tw": "山野"} if word == "山野" else None))
        plugin = FakePlugin([
            row("MIDV-946 山野", torrent_id="1"),
            row("MIDV-946-LXT 山野", torrent_id="2"),
            row("ABF-125 山野", torrent_id="3"),
            row("山野 合集", torrent_id="4"),
        ])
        page = ptsquare_mod.square_payload(plugin, site="馒头", keyword=" 山野 ")
        assert [call[1]["keyword"] for call in plugin.engine.searcher.calls] == ["山野"]
        assert page["otherKeywords"] == ["山の"]
        assert [(card["number"], len(card["torrents"])) for card in page["items"]] == [
            ("MIDV-946", 2), ("ABF-125", 1)]
        for card in page["items"]:
            for torrent in card["torrents"]:
                ticket = ptsquare_mod.take_ticket(torrent["token"])
                assert ticket["number"] == card["number"]
                assert ticket["cand"]["_enclosure"] == "[recipe-secret]" + torrent["title"]
        partial = ptsquare_mod.square_payload(plugin, site="馒头", keyword="山")
        assert partial["otherKeywords"] == []
        assert plugin.engine.searcher.calls[-1][1]["keyword"] == "山"

    def test_local_filter_reuses_versions_and_keeps_empty_page_navigable(self, ptsquare_mod):
        plugin = FakePlugin([
            row("MIDV-946-LTX 山野", torrent_id="1", site_name="Rousi"),
            row("MIDV-946 山野 中字", torrent_id="2", site_name="Rousi"),
            row("ABF-125-LXT 山野 中字", torrent_id="3", site_name="Rousi"),
        ], sites=[ROUSI_SITE], adapter="rousi")
        plugin.engine.searcher.has_more = True
        run = ptsquare_mod.square_payload
        one = run(plugin, keyword="山野", kind="uncensored", ai=True, cnsub=True)
        assert [c["number"] for c in one["items"]] == ["ABF-125"]
        assert one["hiddenCount"] == 1
        other = run(plugin, keyword="山野", kind="censored")
        assert [t["title"] for t in other["items"][0]["torrents"]] == ["MIDV-946 山野 中字"]
        empty = run(plugin, keyword="山野", res4k=True)
        assert not empty["items"] and empty["hasMore"] and empty["hiddenCount"] == 2
        assert len(run(plugin, keyword="山野")["items"][0]["torrents"]) == 2
        assert plugin.limiter.notes == ["Rousi"]
        run(plugin, keyword="山野", page=2)
        assert plugin.engine.searcher.calls[-1][1]["page"] == 2
        assert plugin.limiter.notes == ["Rousi", "Rousi"]

    def test_native_requires_explicit_site_and_keyword_and_keeps_links_private(self, ptsquare_mod, sitesearch_mod):
        plugin = FakePlugin([], sites=[OTHER_SITE])
        calls = []

        def search(**kwargs):
            calls.append(kwargs)
            return [dict(title="MIDV-946 山野", enclosure=f"private-file-{i}",
                         page_url=f"private-page-{i}") for i in range(2)]

        plugin.engine.searcher = sitesearch_mod.SiteSearcher(SimpleNamespace(search_site_torrents=search))
        assert not ptsquare_mod.square_payload(plugin, site="某站")["success"]
        assert not ptsquare_mod.square_payload(plugin, keyword="山野")["success"]
        page = ptsquare_mod.square_payload(plugin, site="某站", keyword="山野")
        assert calls == [{"site": OTHER_SITE, "keyword": "山野", "mtype": None}]
        assert "private-" not in json.dumps(page)
        assert not page["hasMore"]
        options = page["items"][0]["torrents"]
        assert [ptsquare_mod.take_ticket(t["token"])["cand"]["_enclosure"] for t in options] == [
            "private-file-0", "private-file-1"]

    def test_failed_query_can_retry_and_normal_empty_keeps_pagination(self, ptsquare_mod):
        plugin = FakePlugin([])
        replies = iter([{"note": "HTTP 429"}, {"rows": [], "hasMore": True}])
        plugin.engine.searcher.browse = lambda *args, **kwargs: next(replies)
        error = ptsquare_mod.square_payload(plugin, keyword="山野")
        assert not error["success"] and error["message"] == "HTTP 429"
        assert plugin.limiter.cooled == ["馒头"]
        retry = ptsquare_mod.square_payload(plugin, keyword="山野")
        assert retry["success"] and retry["hasMore"] and not retry["items"]


class TestCacheAndLimit:
    def test_cache_reuses_site_rows_but_compares_current_library(self, ptsquare_mod):
        plugin = FakePlugin([row("TEST-101-LTX 1080p 中字")])
        first = ptsquare_mod.square_payload(plugin)["items"][0]
        assert first["upgradeHint"] == ""
        plugin._emby._index["TEST101"] = {"id": "1", "versions": [
            {"res": "1080P", "aiUncensored": True, "cnsub": True, "path": "/private/local-file"}]}
        second = ptsquare_mod.square_payload(plugin, lib_filter="owned")["items"][0]
        assert second["upgradeHint"] == "已有同规版"
        assert "/private/local-file" not in json.dumps(second)
        plugin._emby.index_stale = True
        assert ptsquare_mod.square_payload(plugin)["items"][0]["upgradeHint"] == "版本待核实"
        assert first["torrents"][0]["comparison"]["kind"] == "none"
        assert second["torrents"][0]["comparison"]["kind"] == "same"
        assert len(plugin.engine.searcher.calls) == 1

    def test_page_cache_hits_until_fresh(self, ptsquare_mod):
        plugin = FakePlugin([row("SNIS-896 中字", torrent_id="91")])
        ptsquare_mod.square_payload(plugin)
        ptsquare_mod.square_payload(plugin)
        assert len(plugin.engine.searcher.calls) == 1
        ptsquare_mod.square_payload(plugin, fresh=True)
        assert len(plugin.engine.searcher.calls) == 2

    def test_filter_change_bypasses_cache(self, ptsquare_mod):
        plugin = FakePlugin([row("SNIS-896 中字", torrent_id="92")])
        ptsquare_mod.square_payload(plugin)
        ptsquare_mod.square_payload(plugin, ai=True)
        assert len(plugin.engine.searcher.calls) == 2

    def test_page_cache_key_is_order_stable(self, ptsquare_mod):
        first = ptsquare_mod.page_cache_key(site="馒头", kind="all", ai=True, cnsub=False,
                                            res4k=True, free=False, lib_filter="all",
                                            keyword="三上", page=1)
        second = ptsquare_mod.page_cache_key(site="馒头", kind="all", ai=True, cnsub=False,
                                             res4k=True, free=False, lib_filter="all",
                                             keyword="三上", page=1)
        assert first == second
        other = ptsquare_mod.page_cache_key(site="馒头", kind="all", ai=False, cnsub=False,
                                            res4k=True, free=False, lib_filter="all",
                                            keyword="三上", page=1)
        assert other != first

    def test_site_unavailable_returns_message(self, ptsquare_mod):
        plugin = FakePlugin([row("SNIS-896 中字")],
                            limiter=FakeLimiter(ok=False, why="馒头 本小时已达 30 次上限"))
        payload = ptsquare_mod.square_payload(plugin)
        assert payload["success"] is False
        assert "30 次上限" in payload["message"]
        assert plugin.engine.searcher.calls == []

    def test_browse_counts_and_throttles(self, ptsquare_mod):
        plugin = FakePlugin([row("SNIS-896 中字")])
        ptsquare_mod.square_payload(plugin)
        assert plugin.limiter.notes == ["馒头"]
        assert plugin.limiter.throttled == 1


# ---------------------------------------------------------------------------
# 四、票据池
# ---------------------------------------------------------------------------


class TestTickets:
    def test_payload_never_leaks_enclosure(self, ptsquare_mod):
        plugin = FakePlugin([row("SNIS-896-LTX 4K", ai=True, res="2160p", torrent_id="101")])
        payload = ptsquare_mod.square_payload(plugin)
        text = json.dumps(payload, ensure_ascii=False)
        assert "_enclosure" not in text
        assert "recipe-secret" not in text
        option = payload["items"][0]["torrents"][0]
        assert set(option) >= {"token", "site", "title", "sub", "spec", "res", "size",
                               "seeders", "pubdate", "free", "discountLabel", "cnsub",
                               "uncensored", "aiUncensored", "score", "pass", "pageUrl"}
        assert option["token"].startswith("pt_") and len(option["token"]) == 19

    def test_ticket_round_trip(self, ptsquare_mod):
        plugin = FakePlugin([row("SNIS-896-LTX 4K", ai=True, res="2160p", torrent_id="102")])
        payload = ptsquare_mod.square_payload(plugin)
        token = payload["items"][0]["torrents"][0]["token"]
        ticket = ptsquare_mod.take_ticket(token)
        assert isinstance(ticket, dict)
        assert ticket["number"] == "SNIS-896"
        assert ticket["cand"]["_enclosure"].startswith("[recipe-secret]")
        assert ticket["cand"]["_site_name"] == "馒头"
        assert ticket["cand"]["adapter"] == "mteam"

    def test_ticket_id_is_stable(self, ptsquare_mod):
        first = ptsquare_mod.ticket_id("馒头", "102", "SNIS-896-LTX")
        second = ptsquare_mod.ticket_id("馒头", "102", "SNIS-896-LTX")
        other = ptsquare_mod.ticket_id("馒头", "103", "SNIS-896-LTX")
        assert first == second
        assert first != other
        assert first.startswith("pt_")

    def test_unknown_ticket_returns_none(self, ptsquare_mod):
        assert ptsquare_mod.take_ticket("") is None
        assert ptsquare_mod.take_ticket("pt_not-exists") is None

    def test_expired_ticket_is_gone(self, ptsquare_mod):
        plugin = FakePlugin([row("SNIS-896 中字", torrent_id="103")])
        token = ptsquare_mod.square_payload(plugin)["items"][0]["torrents"][0]["token"]
        ptsquare_mod.TICKETS.invalidate(token)
        assert ptsquare_mod.take_ticket(token) is None
