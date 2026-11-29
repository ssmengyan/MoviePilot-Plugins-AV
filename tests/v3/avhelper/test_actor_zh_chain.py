"""0.10.1 演员中文名链路：内存映射优先、收藏回填与收藏落库不丢名。

覆盖 `__init__.py` 的 `resolve_actor_zh()`、`_enriched_favs()` 与四个读接口的取值：
`/actors`（演员榜）、`/actor`（演员档案）、`/search`（搜索演员区）、`/bootstrap`（收藏列表），
以及 `POST /favs` 的空 `zh` 兜底（`actor_fav` 的冲突更新是 `zh=excluded.zh`，空串会清名）。
"""

import pytest
from test_api_scrape import FakeRequest, _load_entry, call

#: 假的 `namemap`：只认识两位演员，其余一律未命中。
ZH = {"河北彩花": "河北彩花", "三上悠亜": "三上悠亚"}


@pytest.fixture(scope="module")
def _api_mod():
    return _load_entry()


@pytest.fixture
def _store(store_mod, tmp_path):
    instance = store_mod.Store(db_path=tmp_path / "avhelper_zh.db")
    instance.init()
    return instance


@pytest.fixture
def plugin(_api_mod, _store):
    instance = _api_mod.AVHelper()
    instance._enabled = True
    instance._store = _store
    # 直接替换实例方法：`resolve_actor_zh()` 只经 `self.actor_zh()` 查映射表
    instance.actor_zh = lambda name: ZH.get(str(name or "").strip(), "")
    return instance


class FakeCli:
    """只回放映射表里那两位演员的最小客户端替身。"""

    def actors_rank(self):
        return {"actors": [
            {"name": "三上悠亜", "name_zht": "三上悠亞", "avatar_url": "a.jpg", "id": "1"},
            {"name": "未知演员", "name_zht": "未知演員", "avatar_url": "b.jpg", "id": "2"},
        ]}

    def search(self, keyword):
        return {"movies": [], "actors": [
            {"name": "三上悠亜", "name_zht": "三上悠亞", "avatar_url": "a.jpg", "id": "1"},
        ]}

    def actor(self, name, page=1, limit=30):
        return {"entity": {"name": name, "name_zht": "三上悠亞", "videos_count": 0}, "movies": []}


class TestResolveActorZh:
    def test_memory_map_wins_then_raw_value(self, plugin):
        # 映射表命中：忽略调用方给的繁体
        assert plugin.resolve_actor_zh("三上悠亜", "三上悠亞") == "三上悠亚"
        # 未命中：回退原始值
        assert plugin.resolve_actor_zh("未知演员", "未知演員") == "未知演員"
        # 两者都没有：空串（前端据此只显示原名）
        assert plugin.resolve_actor_zh("未知演员", "") == ""
        assert plugin.resolve_actor_zh("未知演员", "   ") == ""

    def test_actor_zh_is_read_only_mapping_lookup(self, plugin):
        # 汉字艺名映射到自己时，结果与原名相同（前端据此不重复渲染第二行）
        assert plugin.resolve_actor_zh("河北彩花", "") == "河北彩花"


class TestEnrichedFavs:
    def test_empty_zh_is_filled_without_writing_database(self, plugin, _store):
        _store.fav_add("三上悠亜", "", "")
        _store.fav_add("河北彩花", "河北彩花", "")
        rows = plugin._enriched_favs()
        assert [row["zh"] for row in rows] == ["三上悠亚", "河北彩花"]
        # 纯内存回填：库里那条空串保持原样
        assert [row["zh"] for row in _store.fav_list()] == ["", "河北彩花"]

    def test_bootstrap_returns_enriched_favs(self, plugin, _store, sandbox_paths):
        _store.fav_add("三上悠亜", "", "")
        payload = plugin.api_bootstrap()
        assert payload["favs"][0]["zh"] == "三上悠亚"


class TestActorReadApis:
    def test_actors_rank_and_search_use_resolver(self, plugin, sandbox_paths):
        plugin._client = FakeCli()
        rank = plugin.api_actors()
        assert [row["zh"] for row in rank["actors"]] == ["三上悠亚", "未知演員"]
        found = plugin.api_search("三上")
        assert found["actors"][0]["zh"] == "三上悠亚"

    def test_actor_profile_entity_uses_resolver(self, plugin, sandbox_paths):
        plugin._client = FakeCli()
        res = plugin.api_actor("三上悠亜")
        assert res["entity"]["name"] == "三上悠亜"
        assert res["entity"]["zh"] == "三上悠亚"


class TestFavsApiKeepsZh:
    def test_post_with_empty_zh_falls_back_to_memory_map(self, plugin, _store):
        res = call(plugin.api_favs(FakeRequest({"name": "三上悠亜", "zh": ""})))
        assert res["success"] is True
        assert res["favs"][0]["zh"] == "三上悠亚"
        assert _store.fav_list()[0]["zh"] == "三上悠亚"

    def test_post_with_explicit_zh_wins(self, plugin, _store):
        call(plugin.api_favs(FakeRequest({"name": "三上悠亜", "zh": "自定义名"})))
        assert _store.fav_list()[0]["zh"] == "自定义名"

    def test_get_returns_enriched_rows(self, plugin, _store):
        _store.fav_add("三上悠亜", "", "")
        res = call(plugin.api_favs(FakeRequest(method="GET")))
        assert res["favs"][0]["zh"] == "三上悠亚"

    def test_actor_subscription_fav_keeps_zh(self, plugin, _store):
        call(plugin.api_subs(FakeRequest({"type": "actor", "name": "三上悠亜"})))
        assert _store.fav_list()[0]["zh"] == "三上悠亚"


def test_push_kind_scrape_label_matches_frontend_fallback():
    """分类键名保持 `scrape`（旧配置兼容），展示文案对齐「Emby 扫描入库」。"""
    from conftest import _load

    notify_mod = _load("notify")
    assert notify_mod.PUSH_KINDS["scrape"] == "入库通知（Emby 扫描入库）"
