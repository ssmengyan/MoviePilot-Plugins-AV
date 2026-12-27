"""外部 BT / 资源库标准接口与多源优先级的单测（v1.1.0 阶段三，Issue #5）。

覆盖四块：

1. `btsources.py`：配置归一（非法 scheme 丢弃、id 稳定去重、priority 缺省）、JSON 协议
   （多种响应形状 / `{keyword}` 模板 / 只有 hash 时自动拼磁力 / 大小单位换算）、Torznab
   协议（命名空间属性 / enclosure / size）、**XXE 拦截**、响应大小上限、密钥不外泄；
2. `scoring.py`：`candidate_from_external_bt()` 的字段映射与 `rank_candidates()` 的
   「PT 先于 BT / 多源优先级」排序；
3. `tasks.py`：未配置外部源时 **0 请求**、`btMode=always` 与 PT 同搜合并、`fallback` 仍按
   旧口径兜底、外部 BT 候选能按指定下载器/目录/分类投递、`_enclosure` 被公开载荷剥掉；
4. API 层：`/bt-sources`（GET/POST）与 `/bt-sources/test` 都是 bear，`/bootstrap` 的摘要
   不含 `apikey`。

全部用假 HTTP 层与假引擎，不连任何真实服务；地址只用文档保留网段与 `.test` 域名。
"""


import pytest

from conftest import _load
from test_api_scrape import FakeRequest, _load_entry, call

BT_HOST = "https://bt-api.example.test/search"
TORZNAB_HOST = "http://198.51.100.20:9117/api/v2.0/indexers/all/results/torznab"
KEY = "test-key-123"


@pytest.fixture(scope="module")
def api_mod():
    """插件入口模块（`__init__.py`）。"""
    return _load_entry()


@pytest.fixture
def store(store_mod, tmp_path):
    """真 Store（临时库）。"""
    instance = store_mod.Store(db_path=tmp_path / "bt_sources.db")
    instance.init()
    return instance


@pytest.fixture(scope="module")
def btsources():
    """外部 BT 源模块。"""
    return _load("btsources")


def _fake_fetch(monkeypatch, module, text="", error=""):
    """把模块的 `_fetch_text` 换成假实现，返回记录调用参数的列表。"""
    calls = []

    def fetch(url, *, headers=None, verify=True, proxy=""):
        calls.append({"url": url, "headers": dict(headers or {}),
                      "verify": verify, "proxy": proxy})
        return text, error

    monkeypatch.setattr(module, "_fetch_text", fetch)
    return calls


# ---------------------------------------------------------------- 1. 配置归一


class TestNormalizeSources:
    def test_fields_are_normalized(self, btsources):
        rows = btsources.normalize_sources([
            {"name": " AVDB API ", "protocol": "JSON", "url": BT_HOST, "apikey": KEY,
             "enabled": "false", "priority": "3", "verifySsl": "0"},
            {"name": "Jackett", "url": TORZNAB_HOST, "protocol": "torznab"},
        ])
        assert [row["name"] for row in rows] == ["AVDB API", "Jackett"]
        first, second = rows
        assert first["protocol"] == "json"
        assert first["enabled"] is False
        assert first["priority"] == 3
        assert first["verifySsl"] is False
        assert second["protocol"] == "torznab"
        assert second["enabled"] is True
        assert second["priority"] == 2          # 缺省按列表顺序
        assert second["verifySsl"] is True
        assert all(row["id"] for row in rows)

    def test_ids_are_stable_and_unique(self, btsources):
        raw = [{"name": "Jackett", "url": TORZNAB_HOST},
               {"name": "Jackett", "url": TORZNAB_HOST}]
        first = btsources.normalize_sources(raw)
        again = btsources.normalize_sources(raw)
        assert [row["id"] for row in first] == [row["id"] for row in again]
        assert len({row["id"] for row in first}) == 2

    def test_unknown_protocol_falls_back_to_json(self, btsources):
        rows = btsources.normalize_sources([{"name": "x", "url": BT_HOST, "protocol": "rss"}])
        assert rows[0]["protocol"] == "json"

    def test_invalid_scheme_is_rejected(self, btsources):
        rows = btsources.normalize_sources([
            {"name": "file", "url": "file:///etc/passwd"},
            {"name": "ftp", "url": "ftp://example.test/x"},
            {"name": "bare", "url": "/var/tmp/x"},
            {"name": "noscheme", "url": "bt-api.example.test/search"},
            {"name": "", "url": BT_HOST},
            {"name": "ok", "url": BT_HOST},
        ])
        assert [row["name"] for row in rows] == ["ok"]

    def test_non_list_input(self, btsources):
        assert btsources.normalize_sources(None) == []
        assert btsources.normalize_sources("oops") == []
        assert btsources.normalize_sources({"a": {"name": "a", "url": BT_HOST}})[0]["name"] == "a"

    def test_enabled_sorted_by_priority(self, btsources):
        rows = btsources.normalize_sources([
            {"name": "c", "url": BT_HOST, "priority": 3},
            {"name": "off", "url": BT_HOST, "priority": 0, "enabled": False},
            {"name": "a", "url": BT_HOST, "priority": 1},
        ])
        assert [row["name"] for row in btsources.enabled_sources(rows)] == ["a", "c"]

    def test_public_sources_hides_apikey(self, btsources):
        rows = btsources.normalize_sources([
            {"name": "a", "url": BT_HOST, "apikey": KEY},
            {"name": "b", "url": TORZNAB_HOST},
        ])
        public = btsources.public_sources(rows)
        assert "apikey" not in public[0]
        assert public[0]["hasApikey"] is True
        assert public[1]["hasApikey"] is False
        assert KEY not in str(public)


# ---------------------------------------------------------------- 2. JSON 协议


class TestJsonProtocol:
    def test_placeholder_is_replaced(self, btsources):
        url = btsources.build_json_url({"url": BT_HOST + "?kw={keyword}&x=1"}, "SSIS 001")
        assert url == BT_HOST + "?kw=SSIS%20001&x=1"

    def test_q_is_appended_preserving_existing_query(self, btsources):
        url = btsources.build_json_url({"url": BT_HOST + "?page=1"}, "SSIS-001")
        assert "page=1" in url and "q=SSIS-001" in url

    def test_existing_q_is_not_duplicated(self, btsources):
        url = btsources.build_json_url({"url": BT_HOST + "?q=old"}, "SSIS-001")
        assert url.count("q=") == 1

    def test_headers_carry_apikey_only_in_headers(self, btsources):
        headers = btsources.json_headers({"apikey": KEY})
        assert headers["X-API-Key"] == KEY
        assert headers["Authorization"] == f"Bearer {KEY}"
        assert btsources.json_headers({}) == {"User-Agent": btsources.UA,
                                              "Accept": "application/json"}

    def test_parse_top_level_array(self, btsources):
        rows = btsources.parse_json_payload([
            {"title": "aaa", "magnet": "magnet:?xt=urn:btih:" + "a" * 40},
        ])
        assert rows[0]["title"] == "aaa"
        assert rows[0]["hash"] == "a" * 40

    @pytest.mark.parametrize("key", ["items", "results", "data", "torrents", "magnets"])
    def test_parse_common_list_keys(self, btsources, key):
        rows = btsources.parse_json_payload({key: [{"name": "bbb", "hash": "b" * 40}]})
        assert rows[0]["title"] == "bbb"
        # 只有 hash 时自动拼磁力
        assert rows[0]["_enclosure"] == "magnet:?xt=urn:btih:" + "b" * 40

    def test_parse_nested_data(self, btsources):
        rows = btsources.parse_json_payload({"data": {"items": [{"title": "ccc"}]}})
        assert rows[0]["title"] == "ccc"

    def test_field_mapping_and_size_units(self, btsources):
        rows = btsources.parse_json_payload({"items": [{
            "name": "SSIS-001 4K 中字",
            "download_url": "https://bt-api.example.test/t/1.torrent",
            "info_hash": "c" * 40,
            "size": "4.8 GB",
            "peers": "12",
            "published_at": "2026-01-02",
            "detail_url": "https://bt-api.example.test/p/1",
            "cnsub": True,
        }]})
        row = rows[0]
        assert row["title"] == "SSIS-001 4K 中字"
        assert row["_enclosure"] == "https://bt-api.example.test/t/1.torrent"
        assert row["hash"] == "c" * 40
        assert row["size"] == int(4.8 * 1024 ** 3)
        assert row["seeders"] == 12
        assert row["pubdate"] == "2026-01-02"
        assert row["page_url"] == "https://bt-api.example.test/p/1"
        assert row["cnsub"] is True

    def test_size_mb_field(self, btsources):
        rows = btsources.parse_json_payload([{"title": "x", "size_mb": 2}])
        assert rows[0]["size"] == 2 * 1024 * 1024

    def test_parse_size_variants(self, btsources):
        assert btsources.parse_size(1024) == 1024
        assert btsources.parse_size("850 MB") == 850 * 1024 ** 2
        assert btsources.parse_size("4.8 GB") == int(4.8 * 1024 ** 3)
        assert btsources.parse_size("1 TB") == 1024 ** 4
        assert btsources.parse_size("2048") == 2048
        assert btsources.parse_size("unknown") == 0
        assert btsources.parse_size(-5) == 0
        assert btsources.parse_size(None) == 0

    def test_extract_hash_sources(self, btsources):
        assert btsources.extract_hash({"hash": "d" * 40}) == "d" * 40
        assert btsources.extract_hash({"infoHash": "e" * 40}) == "e" * 40
        assert btsources.extract_hash({"magnet": "magnet:?xt=urn:btih:" + "f" * 40}) == "f" * 40
        assert btsources.extract_hash({"hash": "short"}) == ""


# ---------------------------------------------------------------- 3. Torznab 协议


TORZNAB_XML = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:torznab="http://torznab.com/schemas/2015/feed">
  <channel>
    <title>Indexer</title>
    <item>
      <title>SSIS-001 1080p 中字</title>
      <link>https://bt-api.example.test/p/9</link>
      <pubDate>Wed, 01 Jan 2026 10:00:00 +0000</pubDate>
      <size>5368709120</size>
      <enclosure url="https://bt-api.example.test/t/9.torrent" length="5368709120"
                 type="application/x-bittorrent"/>
      <torznab:attr name="seeders" value="42"/>
      <torznab:attr name="infohash" value="%s"/>
    </item>
    <item>
      <title>SSIS-002 magnet only</title>
      <torznab:attr name="magneturl" value="magnet:?xt=urn:btih:%s"/>
      <torznab:attr name="size" value="2048"/>
      <torznab:attr name="seeders" value="7"/>
    </item>
  </channel>
</rss>
""" % ("a" * 40, "b" * 40)


class TestTorznabProtocol:
    def test_build_url_merges_params(self, btsources):
        url = btsources.build_torznab_url({"url": TORZNAB_HOST + "?x=1", "apikey": KEY},
                                          "SSIS-001")
        assert "t=search" in url and "q=SSIS-001" in url and "x=1" in url
        assert f"apikey={KEY}" in url

    def test_build_url_caps_mode(self, btsources):
        url = btsources.build_torznab_url({"url": TORZNAB_HOST}, "SSIS-001", caps=True)
        assert "t=caps" in url and "q=" not in url

    def test_parse_items_with_namespaced_attrs(self, btsources):
        rows = btsources.parse_torznab(TORZNAB_XML)
        assert len(rows) == 2
        first, second = rows
        assert first["title"] == "SSIS-001 1080p 中字"
        assert first["_enclosure"] == "https://bt-api.example.test/t/9.torrent"
        assert first["hash"] == "a" * 40
        assert first["seeders"] == 42
        assert first["size"] == 5368709120
        assert first["page_url"] == "https://bt-api.example.test/p/9"
        assert first["pubdate"].startswith("Wed, 01 Jan 2026")
        assert second["_enclosure"] == "magnet:?xt=urn:btih:" + "b" * 40
        assert second["seeders"] == 7
        assert second["size"] == 2048

    def test_doctype_is_rejected(self, btsources):
        payload = ('<?xml version="1.0"?><!DOCTYPE rss [<!ENTITY x "y">]>'
                   "<rss><channel><item><title>t</title></item></channel></rss>")
        with pytest.raises(ValueError):
            btsources.parse_torznab(payload)

    def test_entity_declaration_is_rejected(self, btsources):
        with pytest.raises(ValueError):
            btsources.parse_torznab("<rss><!ENTITY boom SYSTEM \"file:///etc/passwd\"></rss>")

    def test_oversized_body_is_rejected(self, btsources):
        big = "<rss>" + "x" * (btsources.MAX_RESPONSE_BYTES + 10) + "</rss>"
        with pytest.raises(ValueError):
            btsources.parse_torznab(big)

    def test_broken_xml_is_rejected(self, btsources):
        with pytest.raises(ValueError):
            btsources.parse_torznab("<rss><channel>")

    def test_valid_url_rules(self, btsources):
        assert btsources.valid_url("https://bt-api.example.test/search")
        assert btsources.valid_url("http://198.51.100.20:9117/x")
        assert not btsources.valid_url("file:///etc/passwd")
        assert not btsources.valid_url("javascript:alert(1)")
        assert not btsources.valid_url("")


# ---------------------------------------------------------------- 4. 检索与探活


class TestSearchSource:
    def test_json_source_items(self, btsources, monkeypatch):
        calls = _fake_fetch(monkeypatch, btsources,
                            '{"items":[{"title":"SSIS-001","hash":"' + "a" * 40 + '"}]}')
        result = btsources.search_source({"name": "x", "protocol": "json", "url": BT_HOST},
                                         "SSIS-001")
        assert result["ok"] is True
        assert len(result["items"]) == 1
        assert "q=SSIS-001" in calls[0]["url"]

    def test_torznab_source_items(self, btsources, monkeypatch):
        calls = _fake_fetch(monkeypatch, btsources, TORZNAB_XML)
        result = btsources.search_source({"name": "j", "protocol": "torznab",
                                          "url": TORZNAB_HOST, "apikey": KEY}, "SSIS-001")
        assert result["ok"] is True and len(result["items"]) == 2
        assert "t=search" in calls[0]["url"]

    def test_http_failure_reports_reason_without_apikey(self, btsources, monkeypatch):
        _fake_fetch(monkeypatch, btsources, text="", error="HTTP 403（含 apikey=" + KEY + "）")
        result = btsources.search_source({"name": "j", "protocol": "torznab",
                                          "url": TORZNAB_HOST, "apikey": KEY}, "SSIS-001")
        assert result["ok"] is False
        assert KEY not in str(result)

    def test_invalid_url_never_requests(self, btsources, monkeypatch):
        calls = _fake_fetch(monkeypatch, btsources, "{}")
        result = btsources.search_source({"name": "x", "protocol": "json",
                                          "url": "file:///etc/passwd"}, "SSIS-001")
        assert result["ok"] is False
        assert calls == []

    def test_cooling_source_is_skipped(self, btsources, monkeypatch):
        calls = _fake_fetch(monkeypatch, btsources, "{}")

        class Limiter:
            def __init__(self):
                self.waits = []

            def cooling(self, host):
                return 600.0

            def wait_host(self, host, **_kwargs):
                self.waits.append(host)

        limiter = Limiter()
        result = btsources.search_source({"name": "x", "protocol": "json", "url": BT_HOST},
                                         "SSIS-001", limiter=limiter)
        assert result["ok"] is False
        assert "冷却" in result["message"]
        assert calls == [] and limiter.waits == []

    def test_limiter_throttles_by_host(self, btsources, monkeypatch):
        _fake_fetch(monkeypatch, btsources, "[]")

        class Limiter:
            def __init__(self):
                self.waits = []

            def cooling(self, host):
                return 0.0

            def wait_host(self, host, **_kwargs):
                self.waits.append(host)

        limiter = Limiter()
        btsources.search_source({"name": "x", "protocol": "json", "url": BT_HOST},
                                "SSIS-001", limiter=limiter)
        assert limiter.waits == ["bt-api.example.test"]

    def test_disabled_source_is_refused_without_request(self, btsources, monkeypatch):
        calls = _fake_fetch(monkeypatch, btsources, "[]")
        result = btsources.search_source({"name": "x", "protocol": "json",
                                          "url": BT_HOST, "enabled": False}, "SSIS-001")
        assert result["ok"] is False
        assert "停用" in result["message"]
        assert calls == []


class TestTestSource:
    def test_json_counts_items(self, btsources, monkeypatch):
        _fake_fetch(monkeypatch, btsources, '[{"title":"a"},{"title":"b"}]')
        result = btsources.test_source({"name": "x", "protocol": "json", "url": BT_HOST})
        assert result["ok"] is True
        assert result["count"] == 2
        assert result["elapsedMs"] >= 0

    def test_disabled_draft_can_still_be_tested(self, btsources, monkeypatch):
        """「测试连通」与启停无关：关掉的源也要能先测一下再决定。"""
        calls = _fake_fetch(monkeypatch, btsources, "[]")
        result = btsources.test_source({"name": "x", "protocol": "json",
                                        "url": BT_HOST, "enabled": False})
        assert result["ok"] is True
        assert len(calls) == 1

    def test_torznab_caps_probe(self, btsources, monkeypatch):
        calls = _fake_fetch(monkeypatch, btsources, "<caps><server/></caps>")
        result = btsources.test_source({"name": "j", "protocol": "torznab", "url": TORZNAB_HOST})
        assert result["ok"] is True
        assert "t=caps" in calls[0]["url"]
        assert "连通" in result["message"]

    def test_invalid_config(self, btsources):
        result = btsources.test_source({"name": "x", "url": "file:///etc/passwd"})
        assert result["ok"] is False
        assert result["count"] == 0

    def test_error_message_is_scrubbed(self, btsources, monkeypatch):
        _fake_fetch(monkeypatch, btsources, text="", error="HTTP 401 apikey=" + KEY)
        result = btsources.test_source({"name": "j", "protocol": "torznab",
                                        "url": TORZNAB_HOST, "apikey": KEY})
        assert result["ok"] is False
        assert KEY not in result["message"]


# ---------------------------------------------------------------- 5. 打分与排序


def _pt(site="站点甲", score_hint=0):
    return {
        "src": "PT", "site": site, "spec": "1080p / H264", "cnsub": True,
        "uncensored": False, "aiUncensored": False, "discountLabel": "", "size": "1.2 GB",
        "seeders": 30, "free": False, "res": "1080p", "pref": False, "group": "",
        "title": "SSIS-001", "sub": "", "pubdate": "", "score": score_hint, "pass": True,
        "breakdown": "", "picked": False, "_enclosure": "http://site.example/download/1",
        "_site_name": site, "_page_url": "", "adapter": "",
    }


def _external(source_name, priority, *, cnsub=True, seeders=30, title="SSIS-001 1080p"):
    return {
        "title": title + (" 中字" if cnsub else ""),
        "_enclosure": "magnet:?xt=urn:btih:" + "a" * 40,
        "hash": "a" * 40,
        "size": 1024 ** 3,
        "seeders": seeders,
        "pubdate": "",
        "page_url": "",
        "cnsub": cnsub,
        "uncensored": False,
        "_priority": priority,
        "_source": source_name,
    }


def _rule(**overrides):
    base = {
        "res": "1080p", "mustCnsub": False, "preferUncensored": True,
        "preferAiUncensored": True, "allow4k": True, "minSeeders": 3,
        "sites": [], "prefSites": [], "btFallback": True,
        "btMode": "fallback", "preferPtOverBt": True,
        "trigger": "notify", "maxPerDay": 6, "minIntervalMin": 240,
        "savePath": "", "category": "avi", "downloader": "",
    }
    base.update(overrides)
    return base


class TestCandidateFromExternalBt:
    def test_shape(self, scoring_mod):
        cand = scoring_mod.candidate_from_external_bt(
            {"title": "SSIS-001 4K 中字", "_enclosure": "https://x/1.torrent",
             "hash": "a" * 40, "size": 1024 ** 3, "seeders": 9,
             "pubdate": "2026-01-01", "page_url": "https://x/p/1"},
            "Jackett", 2)
        assert cand["src"] == "BT"
        assert cand["site"] == "Jackett"
        assert cand["sourceType"] == "external_bt"
        assert cand["sourcePriority"] == 2
        assert cand["hash"] == "a" * 40
        assert cand["_enclosure"] == "https://x/1.torrent"
        assert cand["_page_url"] == "https://x/p/1"
        assert cand["_site_name"] == ""
        assert cand["cnsub"] is True
        assert cand["res"] == "2160p"
        assert cand["size"] == "1.0 GB"

    def test_hash_only_becomes_magnet(self, scoring_mod):
        cand = scoring_mod.candidate_from_external_bt({"title": "x", "hash": "b" * 40}, "src")
        assert cand["_enclosure"] == "magnet:?xt=urn:btih:" + "b" * 40


class TestRankCandidates:
    def test_prefer_pt_puts_pt_first(self, scoring_mod):
        # PT 那条分数更低（没有中字、做种少），但开了 preferPtOverBt 仍排在前面
        pt = _pt()
        pt["cnsub"] = False
        bt = scoring_mod.candidate_from_external_bt(
            _external("Jackett", 1, cnsub=True, seeders=60), "Jackett", 1)
        cands = [bt, pt]
        scoring_mod.rank_candidates(cands, _rule(preferPtOverBt=True))
        assert cands[0]["src"] == "PT"
        assert cands[0]["picked"] is True
        assert cands[1]["picked"] is False

    def test_prefer_pt_off_ranks_by_score(self, scoring_mod):
        # 关掉 preferPtOverBt：外部源加中字 + 做种多，总分高于那条没中字的 PT
        pt = _pt()
        pt["cnsub"] = False
        bt = scoring_mod.candidate_from_external_bt(
            _external("Jackett", 1, cnsub=True, seeders=60), "Jackett", 1)
        cands = [pt, bt]
        scoring_mod.rank_candidates(cands, _rule(preferPtOverBt=False))
        assert cands[0]["src"] == "BT"
        assert cands[0]["picked"] is True

    def test_external_sources_sorted_by_priority(self, scoring_mod):
        low = scoring_mod.candidate_from_external_bt(_external("A", 1), "A", 1)
        high = scoring_mod.candidate_from_external_bt(_external("B", 5), "B", 5)
        cands = [high, low]
        scoring_mod.rank_candidates(cands, _rule(preferPtOverBt=True))
        assert [c["site"] for c in cands] == ["A", "B"]

    def test_missing_prefer_flag_defaults_true(self, scoring_mod):
        pt = _pt()
        pt["cnsub"] = False
        bt = scoring_mod.candidate_from_external_bt(
            _external("Jackett", 1, seeders=60), "Jackett", 1)
        rule = _rule()
        rule.pop("preferPtOverBt")
        cands = [bt, pt]
        scoring_mod.rank_candidates(cands, rule)
        assert cands[0]["src"] == "PT"


class TestMergeRuleBtFields:
    def test_bt_mode_normalized(self, tasks_mod):
        assert tasks_mod.merge_rule({})["btMode"] == "fallback"
        assert tasks_mod.merge_rule({"btMode": "ALWAYS"})["btMode"] == "always"
        assert tasks_mod.merge_rule({"btMode": "weird"})["btMode"] == "fallback"
        assert tasks_mod.merge_rule({})["preferPtOverBt"] is True
        assert tasks_mod.merge_rule({"preferPtOverBt": "0"})["preferPtOverBt"] is False



# ---------------------------------------------------------------- 6. 任务引擎集成


class _Chain:
    def __init__(self):
        self.calls = []

    def download(self, **kwargs):
        self.calls.append(kwargs)
        return ("qb-main", "f" * 40, "", "添加下载成功")


class _Notifier:
    def _push(self, title, body=""):
        return {"title": title, "body": body}

    info = _push

    def download_start(self, number, cand, image=""):
        return self._push("开始下载", number)

    def candidate_ready(self, number, count, task_id=""):
        return self._push("发现候选，等你确认", number)

    def sub_hit_number(self, number):
        return self._push("订阅命中", number)

    def sub_new_actor(self, actor, number):
        return self._push("订阅命中新片", number)

    def limited(self, reason):
        return self._push("检查被限流", reason)


class _Limiter:
    def __init__(self):
        self.waits = []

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

    def cooling(self, host):
        return 0.0

    def wait_host(self, host, **_kwargs):
        self.waits.append(host)


class _Searcher:
    def __init__(self):
        self.search_calls = []

    def search(self, site, keyword):
        self.search_calls.append((site.get("name"), keyword))
        return ([{
            "title": "SSIS-001 1080p 中字",
            "site_name": site.get("name"),
            "enclosure": "http://site.example/download/1",
            "seeders": 30,
            "size": 1024 ** 3,
            "description": "",
            "page_url": "",
            "pubdate": "",
        }], "")

    def resolve(self, content, site):
        return str(content or ""), ""


class _Plugin:
    def __init__(self, sources=None, rule=None):
        self.chain = _Chain()
        self._sources = list(sources or [])
        self.rule = dict(rule or {})
        self.magnet_calls = 0

    def bt_sources(self):
        return list(self._sources)

    def global_rule(self):
        return dict(self.rule)

    def magnets_cached(self, number):
        self.magnet_calls += 1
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


def _engine(tasks_mod, store_mod, tmp_path, *, sources=None, rule=None):
    store = store_mod.Store(db_path=tmp_path / "bt_engine.db")
    store.init()
    plugin = _Plugin(sources, rule)
    engine = tasks_mod.TaskEngine(plugin, store, _Limiter(), _Notifier())
    engine.searcher = _Searcher()
    engine.sites = lambda: [{"name": "站点甲", "id": 1}]
    return engine, store, plugin


def _source(name="Jackett", priority=1, protocol="torznab"):
    return {"id": name.lower(), "name": name, "protocol": protocol,
            "url": TORZNAB_HOST, "apikey": KEY, "enabled": True,
            "priority": priority, "verifySsl": True}


EXTERNAL_ITEM = {
    "title": "SSIS-001 1080p 中字",
    "hash": "a" * 40,
    "_enclosure": "magnet:?xt=urn:btih:" + "a" * 40,
    "size": 1024 ** 3,
    "seeders": 20,
}


class TestEngineExternalBt:
    def test_no_sources_means_zero_requests(self, tasks_mod, store_mod, tmp_path, monkeypatch):
        btsources_mod = _load("btsources")
        calls = []

        def fake_search(*args, **kwargs):
            calls.append(args)
            return {"ok": True, "items": [], "message": ""}

        monkeypatch.setattr(btsources_mod, "search_source", fake_search)
        engine, _store, plugin = _engine(tasks_mod, store_mod, tmp_path)
        cands, _notes = engine.search_candidates("SSIS-001", _rule(btMode="always"))
        assert calls == []
        assert plugin.magnet_calls == 0
        assert [c["src"] for c in cands] == ["PT"]

    def test_disabled_source_is_never_requested(self, tasks_mod, store_mod, tmp_path,
                                                monkeypatch):
        """回归：设置台关掉的源不允许再被请求（`bt_sources()` 给的是全部配置）。"""
        btsources_mod = _load("btsources")
        asked = []

        def fake_search(source, keyword, **kwargs):
            asked.append(source.get("name"))
            return {"ok": True, "items": [], "message": ""}

        monkeypatch.setattr(btsources_mod, "search_source", fake_search)
        off = _source("OffSource", priority=1)
        off["enabled"] = False
        on = _source("OnSource", priority=2)
        engine, _store, _plugin = _engine(tasks_mod, store_mod, tmp_path,
                                          sources=[off, on])
        engine.search_candidates("SSIS-001", _rule(btMode="always"))
        assert asked == ["OnSource"]

    def test_all_sources_disabled_means_zero_requests(self, tasks_mod, store_mod, tmp_path,
                                                     monkeypatch):
        btsources_mod = _load("btsources")
        asked = []
        monkeypatch.setattr(btsources_mod, "search_source",
                            lambda source, keyword, **kw: asked.append(source) or {
                                "ok": True, "items": []})
        first = _source("A", priority=1)
        second = _source("B", priority=2)
        first["enabled"] = False
        second["enabled"] = False
        engine, _store, plugin = _engine(tasks_mod, store_mod, tmp_path,
                                         sources=[first, second])
        cands, _notes = engine.search_candidates("SSIS-001", _rule(btMode="always"))
        assert asked == []
        assert plugin.magnet_calls == 0
        assert [c["src"] for c in cands] == ["PT"]

    def test_plugin_proxy_is_passed_through(self, tasks_mod, store_mod, tmp_path, monkeypatch):
        """回归：搜种必须走插件代理（与 `/bt-sources/test` 同一条通路）。"""
        btsources_mod = _load("btsources")
        seen = []

        def fake_search(source, keyword, **kwargs):
            seen.append(kwargs.get("proxy"))
            return {"ok": True, "items": [], "message": ""}

        monkeypatch.setattr(btsources_mod, "search_source", fake_search)
        engine, _store, plugin = _engine(tasks_mod, store_mod, tmp_path,
                                         sources=[_source()])
        plugin._proxy = "http://proxy.example.test:7890"
        engine.search_candidates("SSIS-001", _rule(btMode="always"))
        assert seen == ["http://proxy.example.test:7890"]

    def test_always_mode_merges_even_when_pt_hit(self, tasks_mod, store_mod, tmp_path,
                                                monkeypatch):
        btsources_mod = _load("btsources")
        monkeypatch.setattr(btsources_mod, "search_source", lambda *a, **k: {
            "ok": True, "items": [dict(EXTERNAL_ITEM)], "message": "命中 1 条",
        })
        engine, _store, _plugin = _engine(tasks_mod, store_mod, tmp_path,
                                          sources=[_source()])
        cands, notes = engine.search_candidates("SSIS-001", _rule(btMode="always"))
        assert {c["src"] for c in cands} == {"PT", "BT"}
        assert any("外部源 Jackett 命中 1 条" in note for note in notes)
        # PT 优先：第一条仍是 PT，且被标记为推荐
        assert cands[0]["src"] == "PT"
        assert cands[0]["picked"] is True

    def test_fallback_mode_skips_when_pt_hit(self, tasks_mod, store_mod, tmp_path, monkeypatch):
        btsources_mod = _load("btsources")
        calls = []
        monkeypatch.setattr(btsources_mod, "search_source",
                            lambda *a, **k: calls.append(a) or {"ok": True, "items": []})
        engine, _store, _plugin = _engine(tasks_mod, store_mod, tmp_path,
                                          sources=[_source()])
        engine.search_candidates("SSIS-001", _rule(btMode="fallback"))
        assert calls == []

    def test_fallback_mode_queries_when_pt_miss(self, tasks_mod, store_mod, tmp_path,
                                                monkeypatch):
        btsources_mod = _load("btsources")
        monkeypatch.setattr(btsources_mod, "search_source", lambda *a, **k: {
            "ok": True, "items": [dict(EXTERNAL_ITEM)], "message": "命中 1 条",
        })
        engine, _store, _plugin = _engine(tasks_mod, store_mod, tmp_path,
                                          sources=[_source()])
        engine.searcher.search = lambda site, keyword: ([], "")
        cands, _notes = engine.search_candidates("SSIS-001", _rule(btMode="fallback"))
        assert [c["src"] for c in cands] == ["BT"]
        assert cands[0]["site"] == "Jackett"

    def test_source_failure_only_adds_note(self, tasks_mod, store_mod, tmp_path, monkeypatch):
        btsources_mod = _load("btsources")
        monkeypatch.setattr(btsources_mod, "search_source", lambda *a, **k: {
            "ok": False, "items": [], "message": "HTTP 500"})
        engine, _store, _plugin = _engine(tasks_mod, store_mod, tmp_path,
                                          sources=[_source()])
        cands, notes = engine.search_candidates("SSIS-001", _rule(btMode="always"))
        assert any("HTTP 500" in note for note in notes)
        assert all(c["src"] == "PT" for c in cands)

    def test_external_candidate_is_delivered_to_downloader(self, tasks_mod, store_mod,
                                                           tmp_path):
        engine, store, _plugin = _engine(tasks_mod, store_mod, tmp_path)
        cand = tasks_mod.scoring.candidate_from_external_bt(
            dict(EXTERNAL_ITEM), "Jackett", 1)
        task = {"id": "t0", "number": "SSIS-001", "actor": "", "cands": [cand],
                "state": "await", "reason": "", "thumb": "", "auto": False,
                "rule": _rule(downloader="qb-main", savePath="/data/media/av",
                              category="avx"),
                "source": "manual", "pending": ""}
        store.task_add(task)
        result = engine.download(task["id"])
        assert result["ok"] is True
        call_kwargs = engine.plugin.chain.calls[0]
        assert str(call_kwargs["content"]).startswith("magnet:?xt=urn:btih:")
        assert call_kwargs["downloader"] == "qb-main"
        assert call_kwargs["category"] == "avx"
        assert "media" in str(call_kwargs["download_dir"])

    def test_public_tasks_strips_enclosure(self, tasks_mod, store_mod, tmp_path):
        engine, store, _plugin = _engine(tasks_mod, store_mod, tmp_path)
        cand = tasks_mod.scoring.candidate_from_external_bt(
            {"title": "x", "_enclosure": "https://bt-api.example.test/t/1.torrent",
             "hash": "a" * 40}, "Jackett", 1)
        task = {"id": "t1", "number": "SSIS-001", "actor": "", "cands": [cand],
                "state": "await", "reason": "", "thumb": "", "auto": False,
                "rule": _rule(), "source": "manual", "pending": ""}
        store.task_add(task)
        public = _load("projection").public_tasks([task])
        assert "_enclosure" not in public[0]["cands"][0]


class TestExternalCandidateDelivery:
    """外部 BT 候选的两种下载地址都要能投递（磁力 / 直链 .torrent）。"""

    def _task(self, tasks_mod, store, cand, rule):
        task = {"id": "t9", "number": "SSIS-001", "actor": "", "cands": [cand],
                "state": "await", "reason": "", "thumb": "", "auto": False,
                "rule": rule, "source": "manual", "pending": ""}
        store.task_add(task)
        return task

    def test_direct_torrent_link_is_fetched_then_delivered(self, tasks_mod, store_mod,
                                                          tmp_path):
        sitesearch_mod = _load("sitesearch")
        engine, store, _plugin = _engine(tasks_mod, store_mod, tmp_path)
        searcher = sitesearch_mod.SiteSearcher(chain=None)
        seen = []

        def fake_fetch(url, site=None, recipe=None):
            seen.append(url)
            return b"d8:announce-test"

        searcher._fetch_bytes = fake_fetch
        engine.searcher = searcher
        cand = tasks_mod.scoring.candidate_from_external_bt(
            {"title": "SSIS-001", "hash": "a" * 40,
             "_enclosure": "https://bt-api.example.test/t/1.torrent"}, "Jackett", 1)
        task = self._task(tasks_mod, store, cand, _rule(downloader="qb-main"))
        result = engine.download(task["id"])
        assert result["ok"] is True
        assert seen == ["https://bt-api.example.test/t/1.torrent"]
        assert engine.plugin.chain.calls[0]["content"] == b"d8:announce-test"

    def test_magnet_is_passed_through_untouched(self, tasks_mod, store_mod, tmp_path):
        engine, store, _plugin = _engine(tasks_mod, store_mod, tmp_path)
        magnet = "magnet:?xt=urn:btih:" + "b" * 40
        cand = tasks_mod.scoring.candidate_from_external_bt(
            {"title": "SSIS-001", "_enclosure": magnet, "hash": "b" * 40}, "Jackett", 1)
        task = self._task(tasks_mod, store, cand, _rule())
        assert engine.download(task["id"])["ok"] is True
        assert engine.plugin.chain.calls[0]["content"] == magnet


# ---------------------------------------------------------------- 7. API 层


class _EngineStub:
    """`/bootstrap` 用的最小引擎替身。"""

    def site_options(self):
        return []

    def downloader_options(self):
        return []

    def task_list(self, limit=50):
        return []

    def queue(self, fresh=False):
        return []


def _plugin(api_mod, store):
    instance = api_mod.AVHelper()
    instance._enabled = True
    instance._store = store
    instance._engine = _EngineStub()
    instance._batch_index_cache = (0.0, {})
    instance._detail_summary_cache = None
    return instance


class TestBtSourcesApi:
    def test_routes_are_bear_with_summary(self, api_mod):
        routes = {route["path"]: route for route in api_mod.AVHelper().get_api()}
        source_route = routes.get("/bt-sources")
        test_route = routes.get("/bt-sources/test")
        assert source_route is not None and test_route is not None
        assert source_route["auth"] == "bear"
        assert test_route["auth"] == "bear"
        assert source_route["methods"] == ["GET", "POST"]
        assert test_route["methods"] == ["POST"]
        assert str(source_route["summary"]).strip()
        assert str(test_route["summary"]).strip()

    def test_post_normalizes_and_persists(self, api_mod, store):
        plugin = _plugin(api_mod, store)
        body = {"sources": [
            {"name": "Jackett", "protocol": "torznab", "url": TORZNAB_HOST, "apikey": KEY},
            {"name": "bad", "url": "file:///etc/passwd"},
        ]}
        result = call(plugin.api_bt_sources(FakeRequest(body, method="POST")))
        assert result["success"] is True
        assert [row["name"] for row in result["sources"]] == ["Jackett"]
        assert result["sources"][0]["apikey"] == KEY
        again = call(plugin.api_bt_sources(FakeRequest(method="GET")))
        assert again["count"] == 1
        assert again["enabledCount"] == 1
        assert "apikey" in again["sources"][0]

    def test_test_endpoint_uses_draft_source(self, api_mod, store, monkeypatch):
        seen = {}

        def fake_test(source, keyword="", proxy=""):
            seen.update(source=source, keyword=keyword, proxy=proxy)
            return {"ok": True, "count": 3, "elapsedMs": 12, "message": "命中 3 条"}

        monkeypatch.setattr(api_mod.btsources, "test_source", fake_test)
        plugin = _plugin(api_mod, store)
        body = {"source": {"name": "x", "protocol": "json", "url": BT_HOST}}
        result = call(plugin.api_bt_sources_test(FakeRequest(body, method="POST")))
        assert result["success"] is True
        assert result["ok"] is True
        assert result["count"] == 3
        assert seen["source"]["url"] == BT_HOST
        assert seen["keyword"] == api_mod.btsources.DEFAULT_TEST_KEYWORD

    def test_test_endpoint_by_id(self, api_mod, store, monkeypatch):
        plugin = _plugin(api_mod, store)
        call(plugin.api_bt_sources(FakeRequest(
            {"sources": [{"name": "Jackett", "url": TORZNAB_HOST}]}, method="POST")))
        ident = plugin.bt_sources()[0]["id"]
        monkeypatch.setattr(api_mod.btsources, "test_source",
                            lambda source, keyword="", proxy="": {
                                "ok": False, "count": 0, "elapsedMs": 1,
                                "message": "HTTP 500"})
        result = call(plugin.api_bt_sources_test(FakeRequest({"id": ident}, method="POST")))
        assert result["ok"] is False
        assert "HTTP 500" in result["message"]

    def test_missing_source_conf(self, api_mod, store):
        plugin = _plugin(api_mod, store)
        result = call(plugin.api_bt_sources_test(FakeRequest({}, method="POST")))
        assert result["success"] is False
        assert result["ok"] is False

    def test_bootstrap_summary_has_no_apikey(self, api_mod, store, sandbox_paths):
        plugin = _plugin(api_mod, store)
        call(plugin.api_bt_sources(FakeRequest({"sources": [
            {"name": "Jackett", "url": TORZNAB_HOST, "apikey": KEY},
            {"name": "off", "url": BT_HOST, "enabled": False},
        ]}, method="POST")))

        payload = plugin.api_bootstrap()
        assert payload["btSourcesCount"] == 1
        assert [row["name"] for row in payload["btSources"]] == ["Jackett", "off"]
        assert payload["btSources"][0]["hasApikey"] is True
        assert KEY not in str(payload)

        rev = payload["rev"]
        call(plugin.api_bt_sources(FakeRequest({"sources": []}, method="POST")))
        changed = plugin.api_bootstrap(rev=rev)
        assert "unchanged" not in changed
        assert changed["btSourcesCount"] == 0
