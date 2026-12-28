"""使用实际选种、订阅、任务和下载链，只替换站点、下载器与通知通道。"""
import pytest

from test_tasks_autodownload import _engine, _rule


@pytest.fixture
def flow(tasks_mod, store_mod, tmp_path):
    engine, store, chain, notifier = _engine(tasks_mod, store_mod, tmp_path)
    engine.limiter.site_available = lambda name: (True, "")
    engine.limiter.site_gap = engine.limiter.throttle = engine.limiter.note_site_search = lambda *args: None
    engine.sites = lambda: [{"name": "A"}, {"name": "B"}]
    calls, titles = [], {"A": "1080p", "B": "1080p 未破解"}

    def search(site, keyword):
        name = site["name"]
        calls.append((keyword, name))
        return [{"site_name": name, "title": f"{keyword} {titles[name]}", "seeders": 20,
                 "enclosure": "http://example.invalid/" + name}], ""

    engine.searcher.search = search
    yield engine, store, chain, notifier, calls, titles
    store.close()


@pytest.mark.parametrize("label,wide,ai", [
    ("1080p", False, False), ("无码", True, False), ("普通破解", True, False),
    ("流出", True, False), ("未破解", False, False), ("非AI破解", False, False),
    ("非无码", False, False), ("LTX 原版", False, False), ("LXT", True, True),
    ("AI 模型破解", True, True), ("LTX", True, True), ("無碼", True, False),
])
def test_pt_and_bt_use_same_evidence(scoring_mod, label, wide, ai):
    title = "IPZZ-961 " + label
    for candidate in (
        scoring_mod.candidate_from_torrent({"title": "IPZZ-961", "description": label}),
        scoring_mod.candidate_from_magnet({"name": title}),
        scoring_mod.candidate_from_external_bt({"title": title}, "external"),
    ):
        for mode, accepted in (("any", True), ("uncensored", wide), ("ai", ai)):
            ranked = scoring_mod.rank_candidates([candidate], {"versionFilter": mode})
            assert ranked[0]["pass"] is accepted and ranked[0]["picked"] is accepted
            assert ("版本不符" in ranked[0]["breakdown"]) is not accepted


def test_hard_requirement_continues_search_and_retries_number(flow):
    engine, store, chain, notifier, calls, titles = flow
    rule = _rule(trigger="notify", versionFilter="uncensored", btFallback=False)
    store.sub_add("number", "IPZZ-961", rule)
    assert engine.check()["summary"]["hits"] == 0
    assert not chain.calls and not notifier.notices
    assert [name for _, name in calls] == ["A", "B"]
    titles["B"] = "1080p LXT"
    assert engine.check()["summary"]["hits"] == 1
    assert len(notifier.notices) == 1
    assert len(store.open_tasks()) == 1
    task = store.task_get(store.open_tasks()[0]["id"])
    assert [(c["site"], c["picked"]) for c in task["cands"]] == [("B", True), ("A", False)]
    assert engine.check()["summary"]["hits"] == 0 and len(calls) == 4


def test_auto_only_ai_and_old_preference(flow):
    engine, store, chain, _, calls, titles = flow
    store.sub_add("number", "IPZZ-961", _rule(trigger="notify", preferUncensored=True))
    assert engine.check()["summary"]["hits"] == 1 and len(calls) == 1
    store.sub_add("number", "IPZZ-961", _rule(versionFilter="ai", btFallback=False))
    titles.update(A="普通破解", B="LTX")
    assert engine.check()["summary"]["hits"] == 1
    assert len(chain.calls) == 1 and "example.invalid/B" in str(chain.calls[0])


def test_actor_rotates_unmatched_jobs_and_stops_after_match_or_cancel(flow):
    engine, store, chain, _, calls, titles = flow
    sid = store.sub_add("actor", "演员", _rule(versionFilter="ai", btFallback=False))
    movies = [{"number": "IPZZ-" + str(i)} for i in range(101, 106)]
    engine.plugin.cli().movies = movies
    assert engine.check()["summary"]["hits"] == 0
    assert len(calls) == 6 and len(store.open_tasks()) == 3
    calls.clear()
    engine.check()
    assert {n for n, _ in calls} == {"IPZZ-101", "IPZZ-104", "IPZZ-105"}
    assert len(store.open_tasks()) == 5 and not chain.calls
    canceled = next(t for t in store.open_tasks() if t["number"] == "IPZZ-102")
    store.task_set_state(canceled["id"], "canceled")
    calls.clear()
    titles["A"] = "LTX"
    assert engine.check()["summary"]["hits"] == 1
    assert [n for n, _ in calls] == ["IPZZ-103", "IPZZ-104", "IPZZ-105"]
    assert len(chain.calls) == 3
    calls.clear()
    engine.check()
    assert calls == [("IPZZ-101", "A")]
    store.sub_del(sid)
    assert store.kv_get(f"actor_retry:{sid}") is None


def test_fallback_and_manual_override(flow):
    engine, store, chain, _, _, _ = flow
    engine.plugin.magnets_cached = lambda number: [{"name": "IPZZ-961-LXT", "hash": "a" * 40}]
    task = engine.build_task("IPZZ-961", "", _rule(trigger="notify", versionFilter="ai"))
    assert task["cands"][0]["src"] == "BT" and task["cands"][0]["picked"]
    rejected = next(c for c in task["cands"] if c["site"] == "A")
    assert not engine.download(task["id"], cid=rejected["cid"])["ok"] and not chain.calls
    assert engine.download(task["id"], cid=rejected["cid"], force=True)["ok"]
    assert len(chain.calls) == 1


def test_old_negated_sample_cannot_be_recommended(scoring_mod):
    cand = {"src": "PT", "uncensored": True, "title": "IPZZ-961 未破解", "seeders": 30}
    assert not scoring_mod.score_candidate(cand, {"versionFilter": "uncensored"})["pass"]
