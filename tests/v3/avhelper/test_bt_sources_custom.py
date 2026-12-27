"""外部 BT 「自定义 REST」协议与受保护 `.torrent` 直链的单测（v1.1.8）。

覆盖六块：

1. **协议归一**：`custom` 协议、`authHeader` / `authPrefix` / `headers` / `params` / `mapping`；
2. **SSRF 边界（本批硬门槛）**：模板占位符不得进 scheme / host / userinfo，渲染后
   `scheme` 与 `netloc` 必须与模板逐字相同（关键词再恶意也改不了目标主机）；
3. **注入防护**：请求头名称 / 值 / 危险头黑名单、参数编码、密钥只写一个目标头；
4. **模板与映射**：`{code}` / `{keyword}` / `{q}` 三占位、`params` 合并、点路径各级取值与 6 层上限、
   字段映射覆盖 + 未映射字段回落；
5. **探活口径**：有效可下载条数、四类错误提示分开、响应摘要与密钥脱敏、`public_sources` 不吐明文；
6. **受保护 `.torrent`**：同源才带密钥、401 回「种子地址需要鉴权」、`sitesearch.resolve()` 与
   `tasks.download()` 的下单链真能带请求头取回字节。

全部用假 HTTP 层与假引擎，不连真实服务；地址只用文档保留网段与 `.test` 域名。
"""

import sys
import urllib.parse

import pytest

from conftest import _load

BT_HOST = "https://bt-api.example.test/search"
AVDB_HOST = "http://198.51.100.20:8000/api/v1/articles/torrents"
KEY = "test-key-123"
HEADER_SECRET = "header-secret-1"


@pytest.fixture(scope="module")
def btsources():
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


def _custom(**overrides):
    """一条「自定义 REST」源（Avdb 形状），键可由用例覆盖。"""
    source = {
        "name": "Avdb",
        "protocol": "custom",
        "url": AVDB_HOST + "?keyword={code}",
        "apikey": KEY,
        "authHeader": "X-API-Key",
        "headers": [{"key": "X-Custom", "value": HEADER_SECRET}],
        "params": [{"key": "num", "value": "20"}],
        "mapping": {"listPath": "data.items", "title": "name",
                    "downloadUrl": "torrent.url", "size": "file_size",
                    "seeders": "seed_count", "pubdate": "publish_time"},
        "enabled": True,
        "priority": 1,
        "verifySsl": True,
    }
    source.update(overrides)
    return source


# ---------------------------------------------------------------- 1. 配置归一


class TestCustomNormalize:
    def test_custom_protocol_and_advanced_fields_survive(self, btsources):
        rows = btsources.normalize_sources([_custom()])
        assert len(rows) == 1
        row = rows[0]
        assert row["protocol"] == "custom"
        assert row["authHeader"] == "X-API-Key"
        assert row["headers"] == [{"key": "X-Custom", "value": HEADER_SECRET}]
        assert row["params"] == [{"key": "num", "value": "20"}]
        assert row["mapping"]["listPath"] == "data.items"
        assert row["mapping"]["downloadUrl"] == "torrent.url"

    def test_old_sources_gain_empty_advanced_fields_only(self, btsources):
        """旧配置（只有 json/torznab 那几键）归一后其余行为字段都是空表 / 空串。"""
        rows = btsources.normalize_sources(
            [{"name": "Jackett", "url": BT_HOST, "protocol": "json"}])
        row = rows[0]
        assert row["protocol"] == "json"
        assert row["authHeader"] == ""
        assert row["authPrefix"] == ""
        assert row["headers"] == [] and row["params"] == [] and row["mapping"] == {}

    def test_bad_header_rows_are_dropped(self, btsources):
        rows = btsources.normalize_sources([_custom(headers=[
            {"key": "X-Ok", "value": "v"},
            {"key": "Bad Name", "value": "v"},          # 含空格
            {"key": "Host", "value": "evil.test"},      # 危险头
            {"key": "X-CRLF", "value": "a\r\nB: c"},    # CRLF 注入
            {"key": "x-ok", "value": "dup"},            # 重名只留第一条
        ])])
        assert rows[0]["headers"] == [{"key": "X-Ok", "value": "v"}]

    def test_params_and_mapping_are_normalized(self, btsources):
        rows = btsources.normalize_sources([_custom(params=[
            {"key": "num", "value": "20"},
            {"key": "", "value": "x"},
            {"key": "bad&name", "value": "x"},
        ], mapping={"listPath": "data.items", "title": "a.b.",
                    "size": "a.b.c.d.e.f.g", "unknown": "x"})])
        assert rows[0]["params"] == [{"key": "num", "value": "20"}]
        assert rows[0]["mapping"] == {"listPath": "data.items"}

    def test_illegal_auth_header_falls_back_to_default(self, btsources):
        rows = btsources.normalize_sources([_custom(authHeader="Bad Header")])
        assert rows[0]["authHeader"] == ""


# ---------------------------------------------------------------- 2. SSRF 边界


class TestTemplateSafety:
    @pytest.mark.parametrize("url", [
        "http://{host}/api?keyword={code}",
        "https://user:pass@{host}/api",                # sensitive-ok：反例夹具（SSRF 要挡的正是这种写法）
        "http://bt.example.test:{port}/x",
        "https://{user}@bt.example.test/x",
    ])
    def test_placeholder_in_authority_is_rejected(self, btsources, url):
        assert btsources.template_problem(url)
        assert btsources.normalize_sources([_custom(url=url)]) == []

    def test_placeholder_in_path_and_query_is_fine(self, btsources):
        assert btsources.template_problem(AVDB_HOST + "/{code}?kw={keyword}&x={q}") == ""
        assert btsources.template_problem(AVDB_HOST + "?keyword={code}") == ""

    @pytest.mark.parametrize("keyword", [
        "x/../y",
        "x?z=@evil.test",
        "https://evil.test/",
        "a%2f..%2f..",
        "SSIS 001&next=http://evil.test",
    ])
    def test_rendered_authority_never_changes(self, btsources, keyword):
        template = "https://bt-api.example.test/s?k={code}"
        url, problem = btsources.build_source_url(
            {"protocol": "custom", "url": template}, keyword)
        assert problem == ""
        before = urllib.parse.urlsplit(template)
        after = urllib.parse.urlsplit(url)
        assert (after.scheme, after.netloc) == (before.scheme, before.netloc)
        # 关键词一律 quote(safe="")：斜杠、问号、@ 都被编码进查询串
        assert "evil.test/" not in url

    def test_source_issues_reports_host_placeholder(self, btsources):
        issues = btsources.source_issues(_custom(url="http://{host}/api?k={code}"))
        assert any("主机名" in issue for issue in issues)

    def test_rendered_host_mismatch_is_refused(self, btsources, monkeypatch):
        """即使模板通过校验，渲染后主机变了也必须拒绝发请求（第二道闸）。"""
        calls = _fake_fetch(monkeypatch, btsources, "{}")
        monkeypatch.setattr(btsources, "build_template_url",
                            lambda source, keyword: "https://evil.test/s?k=1")
        result = btsources.search_source(_custom(), "SSIS-001")
        assert result["ok"] is False
        assert "主机" in result["message"]
        assert calls == []


# ---------------------------------------------------------------- 3. 请求头与注入


class TestHeaders:
    def test_custom_source_sends_single_auth_header(self, btsources):
        headers = btsources.request_headers(_custom())
        assert headers["X-API-Key"] == KEY
        assert "Authorization" not in headers
        assert headers["X-Custom"] == HEADER_SECRET

    def test_authorization_header_uses_prefix(self, btsources):
        headers = btsources.request_headers(
            _custom(authHeader="Authorization", authPrefix="Token"))
        assert headers["Authorization"] == f"Token {KEY}"
        assert "X-API-Key" not in headers

    def test_authorization_default_prefix_is_bearer(self, btsources):
        headers = btsources.request_headers(_custom(authHeader="Authorization"))
        assert headers["Authorization"] == f"Bearer {KEY}"

    def test_legacy_json_source_keeps_double_header(self, btsources):
        """旧 json 源（没写 authHeader）行为零变化：仍是 X-API-Key + Bearer 双头。"""
        headers = btsources.json_headers({"apikey": KEY})
        assert headers["X-API-Key"] == KEY
        assert headers["Authorization"] == f"Bearer {KEY}"

    def test_json_source_with_explicit_auth_header_sends_one(self, btsources):
        headers = btsources.json_headers(
            {"apikey": KEY, "authHeader": "X-API-Key"})
        assert headers["X-API-Key"] == KEY
        assert "Authorization" not in headers

    def test_custom_header_cannot_shadow_auth_header(self, btsources):
        headers = btsources.request_headers(_custom(headers=[
            {"key": "x-api-key", "value": "shadow"}]))
        assert headers["X-API-Key"] == KEY

    def test_header_injection_is_rejected_by_issues(self, btsources):
        issues = btsources.source_issues(_custom(headers=[
            {"key": "X-Bad", "value": "a\nB: c"}]))
        assert any("非法字符" in issue for issue in issues)
        issues = btsources.source_issues(_custom(headers=[
            {"key": "Transfer-Encoding", "value": "chunked"}]))
        assert any("不允许覆盖" in issue for issue in issues)

    def test_torznab_headers_only_ua_and_custom(self, btsources):
        headers = btsources.torznab_headers(_custom(protocol="torznab"))
        assert headers["X-Custom"] == HEADER_SECRET
        assert "X-API-Key" not in headers


# ---------------------------------------------------------------- 4. 模板与字段映射


class TestTemplateAndMapping:
    @pytest.mark.parametrize("mark", ["{code}", "{keyword}", "{q}"])
    def test_three_placeholders(self, btsources, mark):
        url = btsources.build_json_url({"url": BT_HOST + f"?kw={mark}"}, "SSIS 001")
        assert url == BT_HOST + "?kw=SSIS%20001"

    def test_params_are_merged_and_encoded(self, btsources):
        url = btsources.build_custom_url({
            "url": AVDB_HOST + "?keyword={code}",
            "params": [{"key": "num", "value": "20"},
                       {"key": "kw", "value": "{keyword}"}],
        }, "SSIS 001/2")
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)
        assert query["keyword"] == ["SSIS 001/2"]
        assert query["num"] == ["20"]
        assert query["kw"] == ["SSIS 001/2"]

    def test_no_placeholder_appends_q(self, btsources):
        url = btsources.build_custom_url({"url": BT_HOST + "?page=1"}, "SSIS-001")
        assert "page=1" in url and "q=SSIS-001" in url

    def test_existing_q_is_not_duplicated(self, btsources):
        url = btsources.build_json_url({"url": BT_HOST + "?q=old"}, "SSIS-001")
        assert url.count("q=") == 1

    def test_pick_path_walks_dicts_and_indexes(self, btsources):
        payload = {"a": {"b": [{"c": "hit"}]}, "list": [{"x": 1}, {"x": 2}]}
        assert btsources.pick_path(payload, "a.b.0.c") == "hit"
        assert btsources.pick_path(payload, "list.1.x") == 2
        assert btsources.pick_path(payload, "a.missing") is None
        assert btsources.pick_path(payload, "list.9") is None
        assert btsources.pick_path(payload, "a.b.0.c.d") is None

    def test_pick_path_depth_limit(self, btsources):
        deep = {"a": {"b": {"c": {"d": {"e": {"f": {"g": "too deep"}}}}}}}
        assert btsources.pick_path(deep, "a.b.c.d.e.f") == {"g": "too deep"}
        assert btsources.pick_path(deep, "a.b.c.d.e.f.g") is None
        assert btsources.path_problem("a.b.c.d.e.f.g")

    def test_mapping_overrides_and_falls_back(self, btsources):
        payload = [{
            "name": "SSIS-001 4K",
            "file_size": "4.8 GB",
            "seed_count": 12,
            "publish_time": "2026-01-02",
            "torrent": {"url": "https://bt-api.example.test/t/1.torrent"},
            "detail": {"url": "https://bt-api.example.test/p/1"},
        }]
        mapping = {"title": "name", "downloadUrl": "torrent.url",
                   "size": "file_size", "seeders": "seed_count",
                   "pubdate": "publish_time", "pageUrl": "detail.url"}
        rows = btsources.parse_source_payload(payload, mapping)
        assert len(rows) == 1
        row = rows[0]
        assert row["title"] == "SSIS-001 4K"
        assert row["_enclosure"] == "https://bt-api.example.test/t/1.torrent"
        assert row["page_url"] == "https://bt-api.example.test/p/1"
        assert row["size"] == int(4.8 * 1024 ** 3)
        assert row["seeders"] == 12
        assert row["pubdate"] == "2026-01-02"

    def test_mapping_miss_falls_back_to_loose_aliases(self, btsources):
        payload = [{"title": "x", "magnet": "magnet:?xt=urn:btih:" + "a" * 40}]
        rows = btsources.parse_source_payload(payload, {"magnet": "nope.here"})
        assert rows[0]["hash"] == "a" * 40

    def test_list_path_selects_nested_list(self, btsources):
        payload = {"data": {"items": [{"title": "a"}, {"title": "b"}]},
                   "other": [{"title": "c"}]}
        rows = btsources.parse_source_payload(payload, {"listPath": "data.items"})
        assert [row["title"] for row in rows] == ["a", "b"]

    def test_list_path_accepts_dict_with_list_inside(self, btsources):
        payload = {"data": {"items": [{"title": "a"}]}}
        rows = btsources.parse_source_payload(payload, {"listPath": "data"})
        assert rows[0]["title"] == "a"

    def test_extract_hash_scans_new_keys(self, btsources):
        digest = "b" * 40
        assert btsources.extract_hash({"magnet_url": "magnet:?xt=urn:btih:" + digest}) == digest
        assert btsources.extract_hash({"downloadUrl": "https://x/y?urn:btih:" + digest}) == digest


# ---------------------------------------------------------------- 5. 探活与脱敏


class TestTestSource:
    def test_usable_count_and_message(self, btsources, monkeypatch):
        _fake_fetch(monkeypatch, btsources, (
            '{"data":{"items":['
            '{"name":"a","torrent":{"url":"https://bt-api.example.test/t/1.torrent"}},'
            '{"name":"b","torrent":{}}]}}'))
        result = btsources.test_source(_custom())
        assert result["ok"] is True
        assert result["warn"] is False
        assert result["count"] == 2
        assert result["usableCount"] == 1
        assert "有效可下载 1 条" in result["message"]

    def test_hit_but_no_download_field_warns_with_sample_keys(self, btsources, monkeypatch):
        _fake_fetch(monkeypatch, btsources, (
            '{"data":{"items":[{"name":"a","tid":7},{"name":"b","tid":8}]}}'))
        result = btsources.test_source(_custom())
        assert result["ok"] is True
        assert result["warn"] is True
        assert result["count"] == 2
        assert result["usableCount"] == 0
        assert "有效可下载 0 条" in result["message"]
        assert "name" in result["message"] and "tid" in result["message"]

    def test_validation_failure_is_its_own_class(self, btsources):
        result = btsources.test_source(_custom(url="http://{host}/api?k={code}"))
        assert result["ok"] is False
        assert "模板 / 请求头校验未通过" in result["message"]
        assert "主机名" in result["message"]

    def test_non_json_is_its_own_class(self, btsources, monkeypatch):
        _fake_fetch(monkeypatch, btsources, "<html>nope</html>")
        result = btsources.test_source(_custom())
        assert result["ok"] is False
        assert "响应不是 JSON" in result["message"]

    def test_list_path_miss_reports_top_level_keys(self, btsources, monkeypatch):
        _fake_fetch(monkeypatch, btsources, '{"code":0,"data":null}')
        result = btsources.test_source(_custom())
        assert result["ok"] is False
        assert "listPath" in result["message"] or "data.items" in result["message"]
        assert "code" in result["message"] and "data" in result["message"]

    def test_http_error_carries_scrubbed_body_digest(self, btsources, monkeypatch):
        calls = _fake_fetch(monkeypatch, btsources, text="",
                            error=f"HTTP 401（{AVDB_HOST}） · {{\"detail\": \"bad key {KEY}\"}}")
        result = btsources.test_source(_custom())
        assert result["ok"] is False
        assert calls and "num=20" in calls[0]["url"]
        assert "HTTP 401" in result["message"]
        assert KEY not in result["message"]
        assert "***" in result["message"]

    def test_body_digest_is_collapsed_and_truncated(self, btsources):
        class _Response:
            status_code = 500
            text = "{\n  \"detail\":\n  \"" + "x" * 300 + "\"\n}"

        digest = btsources._body_digest(_Response())
        assert "\n" not in digest
        assert len(digest) <= 120

    def test_request_headers_use_single_auth_header(self, btsources, monkeypatch):
        calls = _fake_fetch(monkeypatch, btsources, '{"data":{"items":[]}}')
        btsources.search_source(_custom(), "SSIS-001")
        assert calls[0]["headers"]["X-API-Key"] == KEY
        assert "Authorization" not in calls[0]["headers"]

    def test_public_sources_has_no_secret_values(self, btsources):
        rows = btsources.normalize_sources([_custom()])
        public = btsources.public_sources(rows)
        assert public[0]["hasApikey"] is True
        assert public[0]["headerCount"] == 1
        assert public[0]["paramCount"] == 1
        assert "headers" not in public[0] and "params" not in public[0]
        assert KEY not in str(public) and HEADER_SECRET not in str(public)

    def test_scrub_for_source_masks_literal_secrets(self, btsources):
        text = f"bad key {KEY} / header {HEADER_SECRET} / short abc"
        scrubbed = btsources.scrub_for_source(text, _custom())
        assert KEY not in scrubbed
        assert HEADER_SECRET not in scrubbed
        assert "abc" in scrubbed          # 长度 < 6 的头值不抹（误伤太大）
        assert scrubbed.count("***") >= 2


# ---------------------------------------------------------------- 6. 受保护 .torrent


class TestProtectedTorrent:
    def test_torrent_headers_same_host_only(self, btsources):
        source = btsources.normalize_sources([_custom()])[0]
        same = btsources.torrent_headers(source, AVDB_HOST + "/download/1.torrent")
        assert same["X-API-Key"] == KEY and same["X-Custom"] == HEADER_SECRET
        cross = btsources.torrent_headers(source, "https://cdn.example.test/1.torrent")
        assert "X-API-Key" not in cross and "X-Custom" not in cross
        assert cross["User-Agent"] == btsources.UA

    def test_auth_failure_says_auth_required(self, btsources, monkeypatch):
        seen = {}

        def fake_bytes(url, *, headers=None, verify=True, proxy=""):
            seen["headers"] = dict(headers or {})
            return None, 401, "HTTP 401"

        monkeypatch.setattr(btsources, "_fetch_bytes_raw", fake_bytes)
        source = btsources.normalize_sources([_custom()])[0]
        blob, why = btsources.fetch_torrent_bytes(
            source, AVDB_HOST + "/download/1.torrent")
        assert blob is None
        assert btsources.AUTH_HINT in why
        assert "HTTP 401" in why
        assert seen["headers"]["X-API-Key"] == KEY

    def test_bytes_are_returned(self, btsources, monkeypatch):
        payload = b"d8:announce35:https://tracker.example.test/announce" + b"x" * 80

        def fake_bytes(url, *, headers=None, verify=True, proxy=""):
            return payload, 200, ""

        monkeypatch.setattr(btsources, "_fetch_bytes_raw", fake_bytes)
        source = btsources.normalize_sources([_custom()])[0]
        blob, why = btsources.fetch_torrent_bytes(
            source, AVDB_HOST + "/download/1.torrent")
        assert blob == payload and why == ""

    def test_tiny_blob_is_not_a_torrent(self, btsources, monkeypatch):
        monkeypatch.setattr(btsources, "_fetch_bytes_raw",
                            lambda url, **kwargs: (b"<html>nope</html>", 200, ""))
        source = btsources.normalize_sources([_custom()])[0]
        blob, why = btsources.fetch_torrent_bytes(
            source, AVDB_HOST + "/download/1.torrent")
        assert blob is None
        assert "不是种子文件" in why


class TestSitesearchExternalResolve:
    def _source(self, btsources):
        return {**btsources.normalize_sources([_custom()])[0], "_proxy": ""}

    def test_resolve_fetches_bytes_with_source_headers(self, btsources, monkeypatch):
        sitesearch = _load("sitesearch")
        seen = {}
        payload = b"d8:announce" + b"x" * 120

        def fake_bytes(url, *, headers=None, verify=True, proxy=""):
            seen["url"] = url
            seen["headers"] = dict(headers or {})
            return payload, 200, ""

        monkeypatch.setattr(btsources, "_fetch_bytes_raw", fake_bytes)
        searcher = sitesearch.SiteSearcher(chain=None)
        content, why = searcher.resolve(
            AVDB_HOST + "/download/1.torrent", {}, external=self._source(btsources))
        assert content == payload
        assert why == ""
        assert seen["headers"]["X-API-Key"] == KEY

    def test_resolve_reports_auth_required(self, btsources, monkeypatch):
        sitesearch = _load("sitesearch")
        monkeypatch.setattr(btsources, "_fetch_bytes_raw",
                            lambda url, **kwargs: (None, 403, "HTTP 403"))
        searcher = sitesearch.SiteSearcher(chain=None)
        content, why = searcher.resolve(
            AVDB_HOST + "/download/1.torrent", {}, external=self._source(btsources))
        assert content is None
        assert btsources.AUTH_HINT in why
        assert "Avdb" in why

    def test_magnet_still_passes_through(self, btsources):
        sitesearch = _load("sitesearch")
        searcher = sitesearch.SiteSearcher(chain=None)
        magnet = "magnet:?xt=urn:btih:" + "c" * 40
        content, why = searcher.resolve(magnet, {})
        assert content == magnet and why == ""


# ---------------------------------------------------------------- 7. 下单链（tasks）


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
        return self._push("发现候选", number)

    def sub_hit_number(self, number):
        return self._push("订阅命中", number)

    def sub_new_actor(self, actor, number):
        return self._push("订阅命中新片", number)

    def limited(self, reason):
        return self._push("检查被限流", reason)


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

    def cooling(self, host):
        return 0.0

    def wait_host(self, host, **_kwargs):
        return None


class _Plugin:
    def __init__(self, sources, rule):
        self.chain = _Chain()
        self._sources = list(sources)
        self.rule = dict(rule)
        self._proxy = ""

    def bt_sources(self):
        return list(self._sources)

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


class TestDownloadChain:
    def test_download_chain_uses_source_headers(self, btsources, store_mod, tasks_mod,
                                                tmp_path, monkeypatch):
        sitesearch = _load("sitesearch")
        scoring = _load("scoring")
        store = store_mod.Store(db_path=tmp_path / "protected.db")
        store.init()
        source = btsources.normalize_sources([_custom()])[0]
        plugin = _Plugin([source], _rule(downloader="qb-main"))
        plugin._proxy = "http://proxy.example.test:7890"
        engine = tasks_mod.TaskEngine(plugin, store, _Limiter(), _Notifier())
        seen = {}
        payload = b"d8:announce" + b"y" * 120

        def fake_bytes(url, *, headers=None, verify=True, proxy=""):
            seen["url"] = url
            seen["headers"] = dict(headers or {})
            seen["proxy"] = proxy
            return payload, 200, ""

        monkeypatch.setattr(btsources, "_fetch_bytes_raw", fake_bytes)
        searcher = sitesearch.SiteSearcher(chain=None)
        engine.searcher = searcher
        engine.sites = lambda: []

        cand = scoring.candidate_from_external_bt(
            {"title": "SSIS-001 1080p", "hash": "a" * 40,
             "_enclosure": AVDB_HOST + "/download/1.torrent"},
            "Avdb", 1, source_id=str(source["id"]))
        task = {"id": "t-protected", "number": "SSIS-001", "actor": "", "cands": [cand],
                "state": "await", "reason": "", "thumb": "", "auto": False,
                "rule": _rule(downloader="qb-main"), "source": "manual", "pending": ""}
        store.task_add(task)

        result = engine.download(task["id"])
        assert result["ok"] is True, result
        assert seen["url"] == AVDB_HOST + "/download/1.torrent"
        assert seen["headers"]["X-API-Key"] == KEY
        assert seen["proxy"] == "http://proxy.example.test:7890"
        assert plugin.chain.calls[0]["content"] == payload
        # 候选上的内部字段不下发前端
        public = _load("projection").public_tasks([task])
        assert "_source_id" not in public[0]["cands"][0]
        assert "_enclosure" not in public[0]["cands"][0]

    def test_download_chain_error_says_auth_required(self, btsources, store_mod, tasks_mod,
                                                     tmp_path, monkeypatch):
        sitesearch = _load("sitesearch")
        scoring = _load("scoring")
        store = store_mod.Store(db_path=tmp_path / "protected-auth.db")
        store.init()
        source = btsources.normalize_sources([_custom()])[0]
        plugin = _Plugin([source], _rule(downloader="qb-main"))
        engine = tasks_mod.TaskEngine(plugin, store, _Limiter(), _Notifier())
        monkeypatch.setattr(btsources, "_fetch_bytes_raw",
                            lambda url, **kwargs: (None, 401, "HTTP 401"))
        engine.searcher = sitesearch.SiteSearcher(chain=None)
        engine.sites = lambda: []

        cand = scoring.candidate_from_external_bt(
            {"title": "SSIS-001", "hash": "a" * 40,
             "_enclosure": AVDB_HOST + "/download/1.torrent"},
            "Avdb", 1, source_id=str(source["id"]))
        task = {"id": "t-auth", "number": "SSIS-001", "actor": "", "cands": [cand],
                "state": "await", "reason": "", "thumb": "", "auto": False,
                "rule": _rule(downloader="qb-main"), "source": "manual", "pending": ""}
        store.task_add(task)

        result = engine.download(task["id"])
        assert result["ok"] is False
        assert btsources.AUTH_HINT in result["message"]
        assert plugin.chain.calls == []


def test_host_stubs_have_network_module():
    """夹具装了宿主 `app.sdk.network` 空壳：`_fetch_text` 的延迟导入不会炸。"""
    assert "app.sdk.network" in sys.modules
