# -*- coding: utf-8 -*-
"""`namemap.py` 的单测：三份映射表的解析口径、冲突消歧、标签双层索引、繁→简 FMM、资源降级、入库同步。

全部离线：只读随包 `resources/`（外加几个受控的小 XML 夹具与临时库），不联网、不碰线上数据。

断言的数字来自 `_tmp/p0/REPORT-4.md` 的实测；**三处与该报告不同**（都是本实现重新实测的值，
报告那几处口径不同，见 `_tmp/s3/REPORT-S3.md`）：
① `男優` 命中 **207** 条记录（报告写 220，那是含重复片段的计数）；
② 标签索引 **1017 / 724** 键（报告写 1000 / 716：本实现把记录自己的三语名补进"还没有人认领"的键）；
③ 标签冲突键 **4** 个（报告写 3：`騎乗位` 与 `骑乘位` 归一化后是两个不同的键）。
"""

import importlib.util
import sys
import types
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

PLUGIN_DIR = Path(__file__).resolve().parents[3] / "plugins.v3" / "avhelper"
#: 与 conftest 的合成包**分开**：本文件加载的 namemap 不进入 conftest 那个包，
#: 避免给 `store.py` 的 `_norm_lookup()` 换掉归一化口径、影响别人的单测
PKG_NAME = "avhelper_namemap_under_test"

#: 真实数据里 `あやね遥菜` 记录上的一个**带标记别名**（`みさちゃん【誤認注意】`）：必须查不到
MARKED_ALIAS = "みさちゃん"
#: 真实冲突键的实测规模（REPORT-4 §3.2；本实现重新实测为 207）
MALE_ALIAS = "男優"
MALE_ALIAS_CANDIDATES = 207


def _load(name: str):
    """按路径加载插件模块（同 conftest 的手法：先挂一个合成包，相对导入才有父包）。"""
    if PKG_NAME not in sys.modules:
        package = types.ModuleType(PKG_NAME)
        package.__path__ = [str(PLUGIN_DIR)]
        sys.modules[PKG_NAME] = package
    key = f"{PKG_NAME}.{name}"
    if key in sys.modules:
        return sys.modules[key]
    spec = importlib.util.spec_from_file_location(key, PLUGIN_DIR / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[key] = module
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def nm():
    """加载好的 `namemap` 模块（真实三份资源，`load()` 已跑过一次）。"""
    module = _load("namemap")
    module.load()
    return module


@pytest.fixture(scope="module", autouse=True)
def _builtin_resources(nm, tmp_path_factory):
    """把数据根指到一个空目录：保证读的是**随包内置**那份资源，本机用户覆盖目录不干扰断言。"""
    paths_mod = sys.modules[f"{PKG_NAME}.paths"]
    saved = paths_mod._DATA_ROOT
    paths_mod._DATA_ROOT = tmp_path_factory.mktemp("namemap-empty-data-root")
    yield
    paths_mod._DATA_ROOT = saved


# ---------------------------------------------------------------- 归一化与别名解析

class TestNormalizeAndKeywords:
    """`normalize()` / `parse_keywords()` / `keywords_norm()` 的口径（REPORT-4 §3、§5.1）。"""

    def test_nfkc_punct_and_lower(self, nm):
        assert nm.normalize("Ａ＠Ｂ.") == "ab"                 # 全角 + 标点（NFKC + 丢 Po/Ps）
        assert nm.normalize("ギャル２人组") == "ギャル2人组"       # 全角数字被 NFKC 折半角
        assert nm.normalize("AV女優") == "av女優"               # 拉丁部分必须小写
        assert nm.normalize("エマ・ローレンス") == "エマローレンス"  # `・`(Po) 会被丢
        assert nm.normalize(None) == "" and nm.normalize("  ") == ""

    def test_iteration_mark_is_not_punctuation(self, nm):
        """`々` 是 `Lm` 不是标点：`奈々 ≠ 奈奈`，必须留着。"""
        assert nm.normalize("奈々") == "奈々"

    def test_only_ascii_comma_splits_aliases(self, nm):
        """全角逗号不是分隔符（实测 6 条别名含 `，`，切成 ASCII 逗号才正确）。"""
        assert [bare for bare, _ in nm.parse_keywords(",愛好，文化,x,")] == ["愛好，文化", "x"]

    def test_marker_pair_parsing(self, nm):
        assert nm.parse_keywords(",a,b【誤認注意】,") == [("a", ""), ("b", "【誤認注意】")]
        # 纯标记片段要保留下来（统计口径要数得到），裸名为空
        assert nm.parse_keywords(",【同名異人】,x,") == [("", "【同名異人】"), ("x", "")]

    def test_keywords_norm_is_comma_wrapped(self, nm):
        """S1 的 `store.namemap_find()` 用 `LIKE '%,'||?||',%'` 整词匹配，首尾逗号不能少。"""
        assert nm.keywords_norm(["a", "b", "a"]) == ",a,b,"
        assert nm.keywords_norm([]) == ","


# ---------------------------------------------------------------- 真实映射表的规模与结构

class TestRealTables:
    """随包资源的结构与规模（属性式解析、标记别名排除、冲突键）。"""

    def test_xml_is_attribute_style(self, nm):
        """`mapping_actor.xml` 是**属性式**记录（`<a zh_cn= … />`，无子元素）。"""
        root = ET.parse(PLUGIN_DIR / "resources" / "mapping_actor.xml").getroot()
        assert root.tag == "actor"
        records = list(root)
        assert len(records) == 5351
        assert {el.tag for el in records} == {"a"}
        assert all(len(el) == 0 for el in records[:50])            # 没有子元素

    def test_actor_counts(self, nm):
        stats = nm.stats()
        assert stats["actors"] == 5351
        assert stats["alias_keys"] == 15588                        # distinct normalize(别名)
        assert stats["javdb_actor_ids"] == 5115                    # href 里的 /actors/<id>
        assert stats["marker_aliases"] == 531                      # 【誤認注意】445 + 【同名異人】86
        assert stats["empty_aliases"] == 89                        # 88 条纯标记 + 1 条噪声

    def test_conflict_keys_are_six_not_190(self, nm):
        """标记别名不入索引：实测冲突键 6 个；不排除会涨到 190。"""
        assert nm.stats()["multi_target_keys"] == 6

    def test_stats_values_are_ints(self, nm):
        assert all(isinstance(value, int) for value in nm.stats().values())
        assert nm.stats()["loaded"] == 1 and nm.ready() is True

    def test_actor_record_shape(self, nm):
        record = nm.actor_lookup("三上悠亜")
        assert record["canonical_id"] == "amane:三上悠亚"           # 前缀 + zh_cn
        assert record["zh"] == record["zh_cn"] == "三上悠亚"
        assert record["tw"] == record["zh_tw"] == "三上悠亞"
        assert record["jp"] == "三上悠亜"
        assert record["javdb_actor_id"] == "Av2e"
        assert record["avatar"] == ""                              # 上游表里没有头像 URL
        assert record["source"] == "amane"
        assert record["keywords_norm"].startswith(",") and record["keywords_norm"].endswith(",")

    def test_marked_alias_is_excluded(self, nm):
        """`あやね遥菜` 有一条 `みさちゃん【誤認注意】`：裸名不入索引，记录本身仍可按名字查到。"""
        record = nm.actor_lookup("あやね遥菜")
        assert record and record["canonical_id"] == "amane:あやね遥菜"
        assert MARKED_ALIAS not in record["keywords_norm"]
        assert nm.actor_lookup(MARKED_ALIAS) is None
        assert nm.actor_lookup_all(MARKED_ALIAS) == []

    def test_marked_alias_does_not_leak_to_its_owner(self, nm):
        """`市川潤` 被 `石川サダフミ` 标了误认注意：命中只能来自真正用这个名字的那条记录。"""
        ids = [record["canonical_id"] for record in nm.actor_lookup_all("市川潤")]
        assert "amane:石川サダフミ" not in ids
        assert ids == ["amane:市川润"]


# ---------------------------------------------------------------- 演员查询

class TestActorLookup:
    """`actor_lookup()` 的消歧优先级与 `actor_lookup_all()` / `actor_glossary()` / `actor_display()`。"""

    def test_hit_by_jp_zh_and_tw(self, nm):
        assert nm.actor_lookup("三上悠亜")["zh"] == "三上悠亚"       # 日文原名
        assert nm.actor_lookup("三上悠亚")["canonical_id"] == "amane:三上悠亚"  # 简中
        assert nm.actor_lookup("三上悠亞")["jp"] == "三上悠亜"       # 繁中
        assert nm.actor_lookup("桃乃木かな")["zh"] == "桃乃木香奈"
        assert nm.actor_lookup("深田えいみ")["zh"] == "深田咏美"

    def test_conflict_prefers_exact_jp_then_zh(self, nm):
        """`バカボン`/`バカボン×` 归一化后同键：靠**原文精确**区分，不许取第一个。"""
        assert nm.actor_lookup("バカボン")["canonical_id"] == "amane:バカボン"
        assert nm.actor_lookup("バカボン×")["canonical_id"] == "amane:バカボン×"
        assert nm.actor_lookup("沙織")["canonical_id"] == "amane:沙织"     # jp 精确
        assert nm.actor_lookup("沙织")["canonical_id"] == "amane:沙织"     # zh_cn 精确
        # 小写 `marin` 两条候选在两层精确里都撞（Marin / Marin.）→ 不猜
        assert nm.actor_lookup("marin") is None
        assert nm.actor_lookup("Marin")["canonical_id"] == "amane:Marin"

    def test_ambiguous_key_returns_none_not_a_guess(self, nm):
        assert len(nm.actor_lookup_all(MALE_ALIAS)) == MALE_ALIAS_CANDIDATES
        assert nm.actor_lookup(MALE_ALIAS) is None

    def test_lookup_all_exposes_every_candidate(self, nm):
        ids = [record["canonical_id"] for record in nm.actor_lookup_all(MALE_ALIAS)]
        assert len(ids) == len(set(ids)) == MALE_ALIAS_CANDIDATES
        assert ids[0] == "amane:未知男优"
        assert nm.actor_lookup_all("三上悠亜")[0]["canonical_id"] == "amane:三上悠亚"

    def test_unknown_and_empty_return_none(self, nm):
        for name in ("雛形みくる", "石川澪", "辻あずき", "", None, "  "):
            assert nm.actor_lookup(name) is None
            assert nm.actor_lookup_all(name) == []

    def test_actor_display_shape(self, nm):
        assert nm.actor_display("桃乃木かな") == {
            "name": "桃乃木香奈", "jp": "桃乃木かな", "zh": "桃乃木香奈", "alias": "",
        }
        # 没有映射：name 原样回传，jp/zh 留空（不许拿别的名字顶上）
        assert nm.actor_display("雛形みくる") == {
            "name": "雛形みくる", "jp": "", "zh": "", "alias": "",
        }
        # 用户备注优先参与查表（命中就是映射里的规范名）
        assert nm.actor_display("雛形みくる", alias="桃乃木かな")["name"] == "桃乃木香奈"


class TestCompositeName:
    """D13 复合名 `中文（日文）`（= 写进 Emby `People[].Name` 的形态）必须能回查映射表。

    S11 全库实测：修复前 12/12 全 `None` —— `normalize()` 会把全角括号连里面的日文名一起
    吃掉，整串变成 `皆川千遥みながわ千遥` 这种不存在的键。
    """

    #: 库里真实存在的演员（`皆川千遥` ← `みながわ千遥`）
    EXPECT = "amane:皆川千遥"

    def test_all_three_forms_resolve_to_same_record(self, nm):
        assert nm.actor_lookup("みながわ千遥")["canonical_id"] == self.EXPECT
        assert nm.actor_lookup("皆川千遥")["canonical_id"] == self.EXPECT
        assert nm.actor_lookup("皆川千遥（みながわ千遥）")["canonical_id"] == self.EXPECT
        assert nm.actor_lookup_all("皆川千遥（みながわ千遥）")[0]["canonical_id"] == self.EXPECT

    def test_halfwidth_and_square_brackets(self, nm):
        assert nm.actor_lookup("皆川千遥(みながわ千遥)")["canonical_id"] == self.EXPECT    # 半角圆括号
        assert nm.actor_lookup("皆川千遥［みながわ千遥］")["canonical_id"] == self.EXPECT  # 全角方括号
        assert nm.actor_lookup("皆川千遥[みながわ千遥]")["canonical_id"] == self.EXPECT    # 半角方括号
        assert nm.actor_lookup("皆川千遥 ( みながわ千遥 )")["canonical_id"] == self.EXPECT  # 带空白

    def test_outside_wins_then_inside(self, nm):
        """优先级：括号外（中文名）→ 括号内（日文名）。"""
        assert nm.actor_lookup("三上悠亚（深田えいみ）")["canonical_id"] == "amane:三上悠亚"
        # 括号外查不到 → 退到括号内
        assert nm.actor_lookup("雛形みくる（みながわ千遥）")["canonical_id"] == self.EXPECT

    def test_whole_string_wins_over_the_outside_part(self, nm):
        """**回归锁**：上游自己有带括号的别名（实测 14 个写法），它们的"括号外" `素人`
        指向另一位记录 —— 整串必须优先，否则这些老写法会被静默错抢。"""
        assert nm.actor_lookup("素人(多人)")["canonical_id"] == "amane:素人(多人)"
        assert nm.actor_lookup("素人(円光娘)")["canonical_id"] == "amane:素人(援交)"
        assert nm.actor_lookup("素人(患者)")["canonical_id"] == "amane:素人(患者)"
        assert nm.actor_lookup("恵美梨（アニー丽）")["canonical_id"] == "amane:恵美梨"

    def test_unknown_composite_still_none(self, nm):
        assert nm.actor_lookup("雛形みくる（ひながたみくる）") is None
        assert nm.actor_lookup("石川澪（いしかわみお）") is None
        assert nm.actor_lookup_all("雛形みくる（ひながたみくる）") == []
        assert nm.actor_lookup("（）") is None and nm.actor_lookup("") is None

    def test_composite_with_conflict_key_still_disambiguates(self, nm):
        """括号外是冲突键时消歧规则照旧（`バカボン` 靠原文精确；`男優` 207 候选仍不许猜）。"""
        assert nm.actor_lookup("バカボン（ダミー）")["canonical_id"] == "amane:バカボン"
        assert nm.actor_lookup("男優（ダミー）") is None

    def test_actor_display_handles_composite(self, nm):
        # 有映射：用映射里的规范三语名
        assert nm.actor_display("皆川千遥（みながわ千遥）") == {
            "name": "皆川千遥", "jp": "みながわ千遥", "zh": "皆川千遥", "alias": "",
        }
        # 没有映射：按括号拆开兜底（括号外给 name/zh、括号内给 jp），不把整串当成一个中文名
        assert nm.actor_display("雛形みくる（ひながたみくる）") == {
            "name": "雛形みくる", "jp": "ひながたみくる", "zh": "雛形みくる", "alias": "",
        }


# ---------------------------------------------------------------- 资源缺失 / 用户覆盖

class TestResourcesAndDegrade:
    """资源解析走 `paths.resource_file()`（用户覆盖优先，D3）；缺失只降级不抛异常。"""

    @pytest.fixture
    def real_tables(self, nm):
        """用完夹具资源后**无条件**换回随包真实资源（断言中途失败也不会污染后续用例）。"""
        yield
        nm.load(force=True)
        assert nm.stats()["actors"] == 5351

    def test_missing_resources_degrade(self, nm, real_tables):
        with pytest.MonkeyPatch.context() as patch:
            patch.setattr(nm, "_resource_path", lambda name: Path("Z:/nope") / name)
            nm.load(force=True)
            assert nm.ready() is False
            assert nm.stats()["actors"] == 0
            assert nm.stats()["ready"] == 0 and nm.stats()["loaded"] == 1
            assert nm.actor_lookup("三上悠亜") is None
            assert nm.actor_lookup_all("三上悠亜") == []

    def test_user_override_directory_wins(self, nm, tmp_path, real_tables):
        """`{data_root}/resources/` 里的同名文件优先于随包内置那份（D3）。"""
        paths_mod = sys.modules[f"{PKG_NAME}.paths"]
        override = tmp_path / "resources"
        override.mkdir(parents=True)
        (override / "mapping_actor.xml").write_text(
            '<?xml version="1.0" encoding="utf-8"?><actor>'
            '<a zh_cn="测试演员" zh_tw="測試演員" jp="テスト俳優" keyword=",テスト俳優," '
            'href="https://javdb.com/actors/TEST1"/></actor>', encoding="utf-8")
        with pytest.MonkeyPatch.context() as patch:
            patch.setattr(paths_mod, "_DATA_ROOT", tmp_path)
            nm.load(force=True)
            assert nm.stats()["actors"] == 1
            assert nm.actor_lookup("テスト俳優")["canonical_id"] == "amane:测试演员"

    def test_synthetic_tables(self, nm, tmp_path, real_tables):
        """受控小夹具：解析与标记排除。"""
        (tmp_path / "mapping_actor.xml").write_text(
            '<?xml version="1.0" encoding="utf-8"?><actor>'
            '<a zh_cn="甲" zh_tw="甲" jp="コウ" keyword=",コウ,甲,甲【誤認注意】,【同名異人】," '
            'href="https://javdb.com/actors/AAA"/></actor>', encoding="utf-8")
        with pytest.MonkeyPatch.context() as patch:
            patch.setattr(nm, "_resource_path", lambda name: tmp_path / name)
            nm.load(force=True)
            assert nm.ready() is True
            assert nm.stats()["actors"] == 1
            assert nm.stats()["marker_aliases"] == 2        # `甲【誤認注意】` + 纯标记 `【同名異人】`
            assert nm.stats()["empty_aliases"] == 1         # 纯标记那条归一化后为空（两类都数它）
            assert nm.actor_lookup("甲")["javdb_actor_id"] == "AAA"
            assert nm.actor_lookup("甲【誤認注意】") is None   # 标记别名整条不入索引
