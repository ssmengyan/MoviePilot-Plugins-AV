# -*- coding: utf-8 -*-
"""演员三语标准映射（方案 A：纯内存只读，服务详情/卡片中文名展示）。

数据来自随包内置的 `resources/mapping_actor.xml`（见 `resources/NOTICE.md`；用户可用
`{data_root}/resources/mapping_actor.xml` 覆盖，走 `paths.resource_file()`）。

- 别名索引是多值表（`Dict[str, List[str]]`）：归一化去掉标点后，不同的人会撞成同一个键
  （`男優` 命中 207 条记录）。`actor_lookup()` 只在这个键指向多条记录时才消歧
  （`jp` 精确 → `zh_cn` 精确 → 归一化后精确），挑不出唯一候选就返回 `None`；
- 带 `【誤認注意】`/`【同名異人】` 的别名一律不入索引；
- 复合名 `中文（日文）` 按「整串 → 括号外 → 括号内」依次试。

本模块的失败模式是**降级而不是抛异常**：资源缺失/损坏只 warning，`ready()` 转 `False`，
查询返回 `None`/`[]`。`load()` 只解析一次并缓存（`force=True` 才重来），全程 `threading.RLock` 保护。
"""

from __future__ import annotations

import re
import threading
import unicodedata
import xml.etree.ElementTree as ET
from typing import Any, Dict, Iterable, List, Optional, Tuple

from . import paths

try:  # 宿主日志；离线脚本/单测直接导入本模块时退回标准库（本模块不依赖宿主任何 API）
    from app.sdk.logging import logger
except Exception:  # pragma: no cover - 只在本机脚本与无宿主环境走到
    import logging

    logger = logging.getLogger("avhelper.namemap")

# ---------------------------------------------------------------- 常量

ACTOR_XML = "mapping_actor.xml"

#: `actor_lookup()` 返回的记录里 `source` 字段的值
SOURCE_UPSTREAM = "amane"

ENTITY_ACTOR = "actor"

#: 演员 `canonical_id` 前缀：`amane:三上悠亚`
ACTOR_ID_PREFIX = "amane:"

#: 归一化时丢弃的 Unicode 类别：标点/符号/空白/控制符（保留 `Lm` 的 `々`、保留汉字与假名）
_SKIP_CATEGORIES = frozenset({
    "Pc", "Pd", "Pe", "Pf", "Pi", "Po", "Ps", "Sm", "Sk", "So",
    "Zs", "Zl", "Zp", "Cc", "Cf",
})

#: 上游的歧义警告标记：整条别名不入索引
_MARK_RE = re.compile(r"[【\[]\s*(?:誤認注意|误认注意|同名異人|同名异人)\s*[】\]]")

#: 复合名里的括号：全角/半角圆括号与方括号（`（…）` / `(…)` / `［…］` / `[…]`）。
_BRACKET_RE = re.compile(r"[（(\[［]\s*([^）)\]］]*?)\s*[）)\]］]")


# ---------------------------------------------------------------- 归一化 / 别名解析

def normalize(text: Any) -> str:
    """NFKC → 去空白/标点/符号 → `lower()`，用于**一切索引键**（内存索引与入库同一口径）。

    实测三个坑（REPORT-4 §3）：NFKC 只改动 3/11249 个串（全角数字、`＠`），但第三方文本不可控，
    仍要留着；丢标点会让不同的人撞键（`Marin`/`Marin.`），所以索引必须是多值表；
    `.lower()` 会改动 218 个别名（`AV女優→av女優`），拉丁部分必须小写。

    注意：归一化**不做**繁简转换（`女优` 与 `女優` 是两个键），也**不**把 `々` 当标点丢掉
    （`奈々 ≠ 奈奈`）。
    """
    s = unicodedata.normalize("NFKC", str(text or ""))
    return "".join(ch for ch in s
                   if not ch.isspace() and unicodedata.category(ch) not in _SKIP_CATEGORIES).lower()


def parse_keywords(raw: Any) -> List[Tuple[str, str]]:
    """`keyword` 属性（`,a,b【誤認注意】,`）→ `[('a', ''), ('b', '【誤認注意】')]`。

    只按 **ASCII 逗号**切分（实测别名里没有 ASCII 逗号；6 条含全角 `，` 的应被当成一个别名，
    切了就错）。返回 `(裸名, 命中的标记)`；**纯标记片段**（整条就是 `【同名異人】`，实测 88 条）
    回 `('', 标记)` —— 它进不了索引，但统计口径要数得到它（它与另外 1 条噪声别名一起构成
    REPORT-4 的「归一化后为空的别名 89 条」）。
    """
    out: List[Tuple[str, str]] = []
    for part in str(raw or "").split(","):
        part = part.strip()
        if not part:
            continue
        hit = _MARK_RE.search(part)
        bare = _MARK_RE.sub("", part).strip()
        if bare or hit:
            out.append((bare, hit.group(0) if hit else ""))
    return out


def keywords_norm(tokens: Iterable[Any]) -> str:
    """归一化别名串 `,k1,k2,`（首尾带逗号）。

    **口径与 S1 的 `store.namemap_find()` 对齐**：它在 SQL 里用
    `keywords_norm LIKE '%,'||?||',%'` 做整词匹配，所以必须首尾带逗号，否则子串会误命中
    （`女优` 会命中 `未知男优`）。REPORT-4 §5.1 的参考实现用的是 `|k1|k2|`，S1 落地时统一定成
    逗号版，两边只能有一份口径 —— 这里跟随 store。
    """
    seen: set = set()
    keys: List[str] = []
    for token in tokens or []:
        text = str(token or "").strip().strip(",")
        if text and text not in seen:
            seen.add(text)
            keys.append(text)
    return "," + ",".join(keys) + "," if keys else ","


# ---------------------------------------------------------------- 模块状态（load 时一次性重建）

_LOCK = threading.RLock()

_LOADED = False
_ACTOR_OK = False

_ACTOR_INDEX: Dict[str, List[str]] = {}      # normalize(别名) → [canonical_id, ...]（多值！）
_ACTOR_BY_ID: Dict[str, Dict[str, Any]] = {}  # canonical_id → 记录

_COUNTS: Dict[str, int] = {}


def _resource_path(name: str):
    """资源定位（**单测的注入点**）：默认走 `paths.resource_file()`，用户覆盖目录优先。"""
    return paths.resource_file(name)


def _warn(message: str, *args: Any) -> None:
    """降级日志：资源出问题只 warning，绝不抛异常。"""
    try:
        logger.warning(message, *args)
    except Exception:  # pragma: no cover - 日志本身不该成为失败点
        pass


# ---------------------------------------------------------------- 装载：演员表


def _unique_id(base: str, used: Dict[str, Any]) -> str:
    """`canonical_id` 防撞：上游将来新增同名记录时也不能静默丢掉一条（当前数据 0 次触发）。"""
    if base not in used:
        return base
    for index in range(2, 1000):
        candidate = f"{base}#{index}"
        if candidate not in used:
            return candidate
    return base  # pragma: no cover - 1000 个同名记录，现实中不存在


def _name_tokens(names: Iterable[Any]) -> List[str]:
    """把记录自己的三语名也并进别名 token（入库与内存索引共用同一份 token 串）。"""
    out: List[str] = []
    for name in names:
        key = normalize(name)
        if key and key not in out:
            out.append(key)
    return out


def _load_actors(path) -> Tuple[Dict[str, List[str]], Dict[str, Dict[str, Any]], Dict[str, int]]:
    """解析 `mapping_actor.xml` → `(别名索引, canonical_id → 记录, 计数)`。"""
    index: Dict[str, List[str]] = {}
    by_id: Dict[str, Dict[str, Any]] = {}
    counts = {"actors": 0, "alias_keys": 0, "multi_target_keys": 0,
              "marker_aliases": 0, "empty_aliases": 0, "javdb_actor_ids": 0}

    for element in ET.parse(path).getroot():
        pairs = parse_keywords(element.get("keyword"))
        zh = str(element.get("zh_cn") or "").strip()
        tw = str(element.get("zh_tw") or "").strip()
        jp = str(element.get("jp") or "").strip()
        href = str(element.get("href") or "").strip()
        head = zh or jp or tw
        if not head:
            continue                     # 三个名字全空的记录没法建索引
        cid = _unique_id(ACTOR_ID_PREFIX + head, by_id)

        tokens: List[str] = []
        for bare, mark in pairs:
            key = normalize(bare)
            if mark:
                counts["marker_aliases"] += 1     # 上游自己标注的歧义别名（含纯标记那 88 条）
            if not key:
                counts["empty_aliases"] += 1
            if not key or mark:
                continue                 # 歧义别名/空别名一律不入索引
            if key not in tokens:
                tokens.append(key)
        for key in _name_tokens((zh, tw, jp)):
            if key not in tokens:
                tokens.append(key)

        javdb_id = href.rsplit("/actors/", 1)[1].strip() if "/actors/" in href else ""
        if javdb_id and "/" in javdb_id:
            javdb_id = javdb_id.split("/")[0]
        if javdb_id:
            counts["javdb_actor_ids"] += 1

        record = {
            "canonical_id": cid,
            "entity_type": ENTITY_ACTOR,
            "zh": zh, "zh_cn": zh,
            "tw": tw, "zh_tw": tw,
            "jp": jp,
            "avatar": "",                # 上游这张表**没有头像 URL**（只有主页链接），上层另取
            "javdb_actor_id": javdb_id,
            "href": href,
            "source": SOURCE_UPSTREAM,
            "aliases": [bare for bare, _mark in pairs if bare],
            "keywords_raw": str(element.get("keyword") or ""),
            "keywords_norm": keywords_norm(tokens),
        }
        by_id[cid] = record
        for key in tokens:
            bucket = index.setdefault(key, [])
            if cid not in bucket:
                bucket.append(cid)
        counts["actors"] += 1

    counts["alias_keys"] = len(index)
    counts["multi_target_keys"] = sum(1 for bucket in index.values() if len(bucket) > 1)
    return index, by_id, counts


def load(force: bool = False) -> None:
    """解析演员映射表并缓存（`force=True` 才重来）。**线程安全，绝不抛异常**。"""
    global _LOADED, _ACTOR_OK, _ACTOR_INDEX, _ACTOR_BY_ID, _COUNTS

    with _LOCK:
        if _LOADED and not force:
            return

        actor_index: Dict[str, List[str]] = {}
        actor_by_id: Dict[str, Dict[str, Any]] = {}
        actor_counts = {"actors": 0, "alias_keys": 0, "multi_target_keys": 0,
                        "marker_aliases": 0, "empty_aliases": 0, "javdb_actor_ids": 0}
        actor_ok = False
        try:
            actor_index, actor_by_id, actor_counts = _load_actors(_resource_path(ACTOR_XML))
            actor_ok = True
        except Exception as error:
            _warn("namemap: 演员映射表不可用（%s: %s），演员查询返回 None",
                  type(error).__name__, error)

        _ACTOR_INDEX, _ACTOR_BY_ID = actor_index, actor_by_id
        _ACTOR_OK = actor_ok
        _LOADED = True
        _COUNTS = dict(actor_counts)

        if not actor_ok:
            _warn("namemap: 演员映射表不可用，可把同名文件放进 {data_root}/resources/ 覆盖")


def ready() -> bool:
    """演员映射表是否装载成功。"""
    return bool(_LOADED and _ACTOR_OK)


# ---------------------------------------------------------------- 演员查询

def _split_composite(name: Any) -> Tuple[List[str], List[str]]:
    """把 D13 的复合名 `中文（日文）` 拆成 `(括号外的段, 括号内的段)`，各自保序去重。

    全角/半角圆括号与方括号都认（`（…）`/`(…)`/`［…］`/`[…]`）。不是复合名（没有括号）时
    回 `([整串], [])` —— 调用方据此原地走老路径。多组括号（`A（B）C（D）`）时括号外会给
    `['A', 'C']`、括号内 `['B', 'D']`。
    """
    text = str(name or "").strip()
    if not text or not _BRACKET_RE.search(text):
        return ([text], []) if text else ([], [])
    outside: List[str] = []
    inside: List[str] = []
    pos = 0
    for match in _BRACKET_RE.finditer(text):
        segment = text[pos:match.start()].strip()
        if segment and segment not in outside:
            outside.append(segment)
        inner = match.group(1).strip()
        if inner and inner not in inside:
            inside.append(inner)
        pos = match.end()
    tail = text[pos:].strip()
    if tail and tail not in outside:
        outside.append(tail)
    if not outside and not inside:       # `（）` 这种整串都是括号的写法：原样当整串试
        return [text], []
    return outside, inside


def _lookup_index(name: Any) -> Tuple[str, List[str]]:
    """按候选写法查别名索引，返回 `(命中的写法, canonical_id 列表)`；都没命中回 `("", [])`。

    顺序：**整串 → 括号外 → 括号内**。

    - **整串排第一**是实测逼出来的：上游自己就有带括号的别名，`素人(多人)` 整串是
      `amane:素人(多人)` 的键，而它的"括号外" `素人` 指向**另一位**记录（14 个上游写法会
      被错抢，见 `_tmp/s3/recon7_brackets.py`）。整串先试 → 这些写法行为一个字不变。
    - D13 写进 Emby 的 `皆川千遥（みながわ千遥）` 整串不是任何键（实测 12/12），于是落到
      "括号外 → 括号内"，两种情况都能命中。
    """
    text = str(name or "").strip()
    if not text:
        return "", []
    outside, inside = _split_composite(text)
    ordered: List[str] = [text]
    if outside != [text]:                # 是复合名才追加拆分结果（否则只有整串一个候选）
        ordered += outside + inside
    for candidate in ordered:
        ids = _ACTOR_INDEX.get(normalize(candidate))
        if ids:
            return candidate, ids
    return "", []


def _pick(records: List[Dict[str, Any]], probe: str) -> Optional[Dict[str, Any]]:
    """从一个键的多个候选里挑唯一命中：只有一个候选直接用；多个时 `jp` 精确 → `zh_cn` 精确
    → 归一化后精确。

    每一层只要**恰好一个**候选才算命中；某一层有多个候选说明这个名字本身就歧义
    （`Marin`/`Marin.` 只能靠原文精确区分），交给下一层，全都挑不出就回 `None` —— **不许猜**。
    """
    if not records:
        return None
    if len(records) == 1:
        return records[0]       # 键只指向一条记录：命中的是它的别名，不存在歧义
    key = normalize(probe)
    for field in ("jp", "zh_cn"):
        for level in ("exact", "normalized"):
            hits = [r for r in records
                    if (str(r.get(field) or "") == probe if level == "exact"
                        else normalize(r.get(field)) == key)]
            if len(hits) == 1:
                return hits[0]
            if len(hits) > 1:
                break
    return None


def actor_lookup(name: Any) -> Optional[dict]:
    """按任意写法查一位演员：`{canonical_id, zh, zh_cn, tw, zh_tw, jp, avatar, javdb_actor_id, …}`。

    支持 **D13 的复合名**（`皆川千遥（みながわ千遥）`）—— 这正是写进 Emby 的 `People[].Name`
    形态，二次刮削拿它回查必须命中：先试整串（上游自己就有带括号的别名），再试括号外、括号内。

    命中多个候选时优先 `jp` 精确 → `zh_cn` 精确 → 归一化后精确；**挑不出唯一候选返回 `None`**
    （如 `男優` 一个键命中 207 条记录，任何"取第一个"都是瞎猜）。要全部候选用
    `actor_lookup_all()`。

    返回的是**缓存里的记录本身**（µs 级），调用方只读、不要就地改它。
    """
    probe, ids = _lookup_index(name)
    if not ids:
        return None
    records = [_ACTOR_BY_ID[cid] for cid in ids if cid in _ACTOR_BY_ID]
    return _pick(records, probe) if records else None


def actor_lookup_all(name: Any) -> List[dict]:
    """一个写法命中**全部**候选记录（REPORT-4 §4.2 要求：冲突键必须暴露而不是丢掉）。

    复合名（`中文（日文）`）按 `_lookup_index()` 的顺序取**第一个命中**的写法，
    再把那个键的全部候选交回来。
    """
    _probe, ids = _lookup_index(name)
    return [_ACTOR_BY_ID[cid] for cid in ids if cid in _ACTOR_BY_ID]


def actor_display(name: Any, alias: str = "") -> Dict[str, str]:
    """给上层的展示三元组 `{'name', 'jp', 'zh', 'alias'}`。

    `alias` 是用户手工备注（`actor_alias`）时优先拿它去查表；查不到就退回站点给的 `name`，
    `name` 字段最终取映射的简中名、没有映射时原样回传 `name`。

    传进来的是**复合名**（`皆川千遥（みながわ千遥）`）时，查不到映射就按括号**拆开兜底**：
    `name`/`zh` 给括号外的中文名、`jp` 给括号内的日文名（不再把整串当成一个中文名）。
    非复合名且查不到映射时 `zh`/`jp` 仍是空串 —— 调用方要能区分"映射里没这个人"和
    "原样把站点给的名字回传"，`name` 字段负责后者。
    """
    record = actor_lookup(alias) or actor_lookup(name) or {}
    outside, inside = _split_composite(name)
    composite = bool(inside)
    raw = str(name or "").strip()
    return {
        "name": str(record.get("zh") or (outside[0] if composite and outside else raw)),
        "jp": str(record.get("jp") or (inside[0] if composite else "")),
        "zh": str(record.get("zh") or (outside[0] if composite and outside else "")),
        "alias": str(alias or ""),
    }


# ---------------------------------------------------------------- 自检

def stats() -> Dict[str, int]:
    """演员映射表规模与健康度（全部整数）。"""
    return {
        "actors": int(_COUNTS.get("actors", 0)),
        "alias_keys": int(_COUNTS.get("alias_keys", 0)),
        "multi_target_keys": int(_COUNTS.get("multi_target_keys", 0)),
        "marker_aliases": int(_COUNTS.get("marker_aliases", 0)),
        "empty_aliases": int(_COUNTS.get("empty_aliases", 0)),
        "javdb_actor_ids": int(_COUNTS.get("javdb_actor_ids", 0)),
        "loaded": 1 if _LOADED else 0,
        "ready": 1 if ready() else 0,
        "actors_loaded": 1 if _ACTOR_OK else 0,
    }


def _selfcheck() -> None:  # pragma: no cover - 供 `python -m` 式手跑，单测覆盖同一批断言
    load()
    for key, value in stats().items():
        print(f"  {key:18} {value}")
    for name in ("三上悠亜", "橋本ありな", "雛形みくる", "男優"):
        hit = actor_lookup(name)
        print(f"  actor {name:8} → {(hit or {}).get('zh') or '—'}"
              f"（候选 {len(actor_lookup_all(name))}）")


if __name__ == "__main__":  # pragma: no cover
    _selfcheck()
