"""同站多候选的精准挑种（FND-002，前端批次一）。

**用户症状**：同一个站点常有多条候选（同名不同版本 / 4K / 字幕 / 被淘汰的那几条），
任务页与站点搜索页点第 2 条「下载」，下来的永远是**第 1 条**；点淘汰行的「仍要下载」
也还是第 1 条。根因是前端只把 `site` 发回来、后端按 `site` 取该站第一条合格项。

现在的契约（两处实现口径必须一致，`docs/AVHelper-API契约.md` 有表）：

1. 任务里每条候选带一个稳定唯一键 `cid`（= 落库时 `cands` 的数组下标，`c0`/`c1`…）；
2. `POST /tasks/download` 优先按 `cid` 命中；**不带该键时仍是旧的 `site` 回退**
   （老前端、老任务不许坏）；
3. 带了 `cid` 却对不上（任务被重搜过）→ 直接失败，**不许**拿别的候选顶替 ——
   那正是这个 bug 的形态。

老任务（本次改版之前落库的）没有 `cid` 字段：后端按当前下标回落到同一个形状。
这个回落是可靠的 —— 任务落库后候选顺序不再重排（`_with_enclosure()` 用同一个下标
索引服务端私存的换票配方）。
"""

from test_tasks_autodownload import _cand, _engine, _rule


def _three_candidates():
    """同站三条：合格 A（picked）、合格 4K B、淘汰 C —— 每条的下载地址都不同。"""
    ready = _cand(site="馒头", pas=True, picked=True, score=88)
    ready["_enclosure"] = "http://m-team/download/A"
    four_k = _cand(site="馒头", pas=True, picked=False, score=70)
    four_k["spec"] = "2160p / H264"
    four_k["res"] = "2160p"
    four_k["_enclosure"] = "http://m-team/download/B"
    dead = _cand(site="馒头", pas=False, picked=False, score=0)
    dead["_enclosure"] = "http://m-team/download/C"
    return [ready, four_k, dead]


def _task(store, cands, number="IPZZ-961"):
    """落一条待确认任务（不回 `cid` 的那条路：老库里的任务就长这样）。"""
    task = {
        "id": "t" + number.replace("-", ""),
        "number": number,
        "actor": "",
        "cands": cands,
        "reason": "",
        "state": "await",
        "thumb": "http://img/1.jpg",
        "auto": False,
        "rule": _rule(trigger="notify"),
        "source": "manual",
        "pending": "",
    }
    store.task_add(task)
    return task["id"]


def _content(chain, index=-1):
    return str(chain.calls[index]["content"])


def _state(store, tid):
    return str((store.task_get(tid) or {}).get("state") or "")


# ---------------------------------------------------------------- 1. 键的生成


class TestCandidateKey:
    def test_build_task_stamps_stable_keys(self, tasks_mod, store_mod, tmp_path):
        engine, store, _chain, _notifier = _engine(tasks_mod, store_mod, tmp_path)
        engine.search_candidates = lambda keyword, rule, only_sites=None: (
            _three_candidates(), [])
        task = engine.build_task("IPZZ-961", rule=_rule(), source="manual")

        assert [c["cid"] for c in task["cands"]] == ["c0", "c1", "c2"]
        # 落库再读一遍：键跟着任务走（前端拿的就是这一份）
        stored = store.task_get(task["id"])
        assert [c["cid"] for c in stored["cands"]] == ["c0", "c1", "c2"]

    def test_existing_keys_are_not_renumbered(self, tasks_mod):
        """候选已带 `cid` 时不按下标重打（调用方自己的键优先）。"""
        cands = [{"site": "馒头", "cid": "x9"}, {"site": "馒头"}]
        tasks_mod.stamp_candidate_keys(cands)
        assert [c.get("cid") for c in cands] == ["x9", "c1"]

    def test_missing_key_falls_back_to_index(self, tasks_mod):
        assert tasks_mod.candidate_key({"site": "馒头"}, 3) == "c3"
        assert tasks_mod.candidate_key({"site": "馒头", "cid": "c7"}, 3) == "c7"
        assert tasks_mod.candidate_key({}, 0) == "c0"


# ---------------------------------------------------------------- 2. 精准挑种


class TestDownloadByCandidateKey:
    def test_second_candidate_is_not_the_first(self, tasks_mod, store_mod, tmp_path):
        """点同站第 2 条（合格 4K B）：下的是 B，不是该站第一条 A。"""
        engine, store, chain, _notifier = _engine(tasks_mod, store_mod, tmp_path)
        tid = _task(store, _three_candidates())

        result = engine.download(tid, "馒头", "", False, "", cid="c1")

        assert result["ok"] is True
        assert len(chain.calls) == 1
        assert _content(chain).endswith("/B")
        assert _state(store, tid) == "pushed"

    def test_rejected_candidate_with_force(self, tasks_mod, store_mod, tmp_path):
        """点淘汰行 C 的「仍要下载」（`force=true`）：下的是 C。"""
        engine, store, chain, _notifier = _engine(tasks_mod, store_mod, tmp_path)
        tid = _task(store, _three_candidates())

        result = engine.download(tid, "馒头", "", True, "", cid="c2")

        assert result["ok"] is True
        assert _content(chain).endswith("/C")

    def test_cid_wins_even_when_site_points_elsewhere(self, tasks_mod, store_mod, tmp_path):
        """`cid` 与 `site` 同时给时以 `cid` 为准（前端两者都会带）。"""
        engine, store, chain, _notifier = _engine(tasks_mod, store_mod, tmp_path)
        tid = _task(store, _three_candidates())

        engine.download(tid, "馒头", "", False, "", cid="c1")
        assert _content(chain).endswith("/B")

    def test_old_task_without_cid_matches_by_index(self, tasks_mod, store_mod, tmp_path):
        """老任务（库里没有 `cid`）：前端按下标回落发 `c1`，照样命中 B。"""
        engine, store, chain, _notifier = _engine(tasks_mod, store_mod, tmp_path)
        tid = _task(store, _three_candidates())
        assert all("cid" not in cand for cand in store.task_get(tid)["cands"])

        result = engine.download(tid, "馒头", "", False, "", cid="c1")

        assert result["ok"] is True
        assert _content(chain).endswith("/B")

    def test_unknown_cid_is_refused_without_fallback(self, tasks_mod, store_mod, tmp_path):
        """`cid` 对不上（任务被重搜过）：报错、不下种、状态回 `await` 可重试。"""
        engine, store, chain, _notifier = _engine(tasks_mod, store_mod, tmp_path)
        tid = _task(store, _three_candidates())

        result = engine.download(tid, "馒头", "", False, "", cid="c9")

        assert result["ok"] is False
        assert "候选已变化" in result["message"]
        assert chain.calls == []
        assert _state(store, tid) == "await"


# ---------------------------------------------------------------- 3. 兼容旧前端


class TestSiteFallbackKept:
    def test_site_only_still_downloads_first_pass(self, tasks_mod, store_mod, tmp_path):
        """老前端只发 `site`：行为与改版前一致（该站第一条合格项）。"""
        engine, store, chain, _notifier = _engine(tasks_mod, store_mod, tmp_path)
        tid = _task(store, _three_candidates())

        result = engine.download(tid, "馒头", "", False, "")

        assert result["ok"] is True
        assert _content(chain).endswith("/A")

    def test_site_only_with_force_still_downloads_first_row(self, tasks_mod, store_mod, tmp_path):
        """老前端点淘汰行（`site` + `force`）：仍是该站第一条（改版之前的既有语义）。"""
        engine, store, chain, _notifier = _engine(tasks_mod, store_mod, tmp_path)
        dead_only = [_cand(site="Rousi", pas=False, picked=False)]
        dead_only[0]["_enclosure"] = "http://rousi/download/D"
        tid = _task(store, dead_only)

        result = engine.download(tid, "Rousi", "", True, "")

        assert result["ok"] is True
        assert _content(chain).endswith("/D")
