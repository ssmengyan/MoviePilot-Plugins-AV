"""PT 广场：成人区浏览聚合、同番号选种与直下票据池。

职责边界：

- **浏览**交给 `sitesearch.SiteSearcher.browse()`（站点适配器与分页都在那一层），
  本模块只做「同番号聚合 → 打分 → 批量读侧索引 → 过滤」这一层编排；
- **换票票据**只存在于服务端内存：站点 `_enclosure` 里带 API Key / Passkey，
  **绝不**进返回前端的 JSON。前端拿到的是 `pt_` 开头的短 token，
  下载时用 token 换回服务端缓存的候选（`take_ticket()`）。
"""

from __future__ import annotations

import hashlib
import time
from typing import Any, Dict, List, Optional, Tuple

from app.sdk.logging import logger

from . import emby, namemap, scoring, sitesearch, versioning
from .projection import BoundedTTLCache

TICKET_TTL = 1800          # 票据 30 分钟：够用户挑完再下，过期要求刷新列表
PAGE_TTL = 180             # 页面结果 3 分钟：筛选来回切不重复回源
TICKET_MAX = 2048
PAGE_MAX = 64

TICKETS: BoundedTTLCache = BoundedTTLCache(maxsize=TICKET_MAX, ttl=TICKET_TTL)
PAGES: BoundedTTLCache = BoundedTTLCache(maxsize=PAGE_MAX, ttl=PAGE_TTL)

# 允许做成人区浏览的适配器（其余站点没有「最新发布」接口）
BROWSE_ADAPTERS = (sitesearch.ADAPTER_MTEAM, sitesearch.ADAPTER_ROUSI)


def square_sites(plugin: Any) -> List[Dict[str, Any]]:
    """可用成人区站点清单（只列馒头与肉丝）。"""
    out: List[Dict[str, Any]] = []
    try:
        sites = plugin.engine.sites() or []
    except Exception as error:
        logger.error(f"AVHelper 读取站点目录失败（PT 广场）：{error}")
        return out
    for site in sites:
        name = str(site.get("name") or "")
        if not name:
            continue
        adapter = sitesearch.detect_adapter(site)
        if adapter not in BROWSE_ADAPTERS:
            continue
        out.append({
            "name": name,
            "adapter": adapter,
            "adapterLabel": sitesearch.ADAPTER_LABELS.get(adapter, ""),
        })
    return out


def ticket_id(site_name: Any, torrent_id: Any, title: Any) -> str:
    """票据 id：站点 + 种子 id/标题的稳定哈希（同一资源反复浏览拿到同一张票据）。"""
    seed = f"{site_name}|{torrent_id}|{title}"
    return "pt_" + hashlib.sha1(seed.encode("utf-8")).hexdigest()[:16]


def remember_ticket(site_name: str, number: str, actor: str, thumb: str,
                    cand: Dict[str, Any]) -> str:
    """把候选（含 `_enclosure`）存进票据池，返回给前端的 token。"""
    token = ticket_id(site_name, cand.get("_torrent_id") or "", cand.get("title") or "")
    TICKETS.set(token, {
        "site_name": str(site_name or ""),
        "number": str(number or ""),
        "actor": str(actor or ""),
        "thumb": str(thumb or ""),
        # 候选整份留在服务端：`_enclosure` 与站点 cookie 都不能出内存
        "cand": dict(cand),
        "at": time.time(),
    })
    return token


def take_ticket(token: Any) -> Optional[Dict[str, Any]]:
    """取回票据（过期或不存在返回 None，调用方回「请刷新列表重试」）。"""
    key = str(token or "").strip()
    if not key:
        return None
    return TICKETS.get(key)


def _option(token: str, cand: Dict[str, Any]) -> Dict[str, Any]:
    """候选 → 前端可见的种子选项（**不含** `_enclosure`）。"""
    return {
        "token": token,
        "site": str(cand.get("site") or ""),
        "title": str(cand.get("title") or ""),
        "sub": str(cand.get("sub") or ""),
        "spec": str(cand.get("spec") or ""),
        "res": str(cand.get("res") or ""),
        "size": str(cand.get("size") or ""),
        "seeders": int(cand.get("seeders") or 0),
        "pubdate": str(cand.get("pubdate") or ""),
        "free": bool(cand.get("free")),
        "discountLabel": str(cand.get("discountLabel") or ""),
        "cnsub": bool(cand.get("cnsub")),
        "uncensored": bool(cand.get("uncensored")),
        "aiUncensored": bool(cand.get("aiUncensored")),
        "score": int(cand.get("score") or 0),
        "pass": bool(cand.get("pass")),
        "pageUrl": str(cand.get("_page_url") or ""),
    }


def _option_flags(option: Dict[str, Any]) -> Dict[str, bool]:
    """选项的标签位（筛选与卡片徽标共用一套判定）。"""
    return {
        "ai": bool(option.get("aiUncensored")),
        "cnsub": bool(option.get("cnsub")),
        "res4k": str(option.get("res") or "").lower() in ("2160p", "4k", "uhd"),
        "free": bool(option.get("free")),
    }


def _keep_option(option: Dict[str, Any], *, ai: bool, cnsub: bool, res4k: bool,
                 free: bool) -> bool:
    """标签筛选：点亮哪一项就要求哪一项为真（多项叠加是与关系）。"""
    flags = _option_flags(option)
    if ai and not flags["ai"]:
        return False
    if cnsub and not flags["cnsub"]:
        return False
    if res4k and not flags["res4k"]:
        return False
    if free and not (flags["free"] or option.get("discountLabel")):
        return False
    return True


def _filter_kind(option: Dict[str, Any], kind: str) -> bool:
    """有码 / 无码分类筛选（只在服务端不能筛的站点上用，见 `square_payload()`）。"""
    if kind == "uncensored":
        return bool(option.get("uncensored"))
    if kind == "censored":
        return not bool(option.get("uncensored"))
    return True


def page_cache_key(*, site: str, kind: str, ai: bool, cnsub: bool, res4k: bool,
                   free: bool, lib_filter: str, keyword: str, page: int) -> str:
    """页面缓存键：筛选位顺序固定，避免同一组筛选因书写顺序不同而重复回源。"""
    flags = "".join("1" if value else "0" for value in (ai, cnsub, res4k, free))
    return f"{site}|{kind}|{flags}|{lib_filter}|{keyword}|{int(page)}"


def _pick_site(plugin: Any, name: str, keyword: str) -> Tuple[Optional[Dict[str, Any]], List[Dict[str, Any]]]:
    """原生索引器仅支持指定站点的关键词检索，最新发布仍由成人区适配器提供。"""
    names = square_sites(plugin)
    target = str(name or "").strip()
    if not target:
        if not names:
            return None, []
        target = str(names[0].get("name") or "")
    if not keyword and not any(row["name"] == target for row in names):
        return None, names
    try:
        sites = plugin.engine.sites() or []
    except Exception as error:
        logger.error(f"AVHelper 读取站点配置失败（PT 广场）：{error}")
        return None, names
    for site in sites:
        if str(site.get("name") or "") == target:
            return site, names
    return None, names


def _other_names(keyword: str) -> List[str]:
    """完整姓名有唯一映射时提供其他写法。部分姓名和普通关键词始终按原文检索。"""
    if not keyword or any(ch.isdigit() for ch in keyword):
        return []
    actor = namemap.actor_lookup(keyword) or {}
    names = [str(actor.get(key) or "").strip() for key in ("jp", "zh", "tw")]
    return [name for name in dict.fromkeys(names) if name and name != keyword]


def _lib_of(index: Dict[str, Any], number: str) -> Optional[Dict[str, Any]]:
    """从 Emby 索引里取库内条目（两种键都试）。"""
    for key in (emby.canon_key(number), emby.norm_key(number)):
        if key and isinstance(index.get(key), dict):
            return index[key]
    return None


def _lib_payload(entry: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """库内条目 → 前端卡片/抽屉用的 `lib` 结构（无画像时也给出空摘要，界面据空串不画）。"""
    if not isinstance(entry, dict) or not entry:
        return None
    return {
        "id": str(entry.get("id") or ""),
        "name": str(entry.get("name") or ""),
        "url": str(entry.get("url") or ""),
        "versionSummary": emby.version_summary(entry.get("versions") or []),
        "versions": [{key: row[key] for key in ("itemId", "sourceId", "res", "cnsub",
                      "aiUncensored", "uncensored", "version") if key in row}
                     for row in (entry.get("versions") or []) if isinstance(row, dict)],
        "itemIds": list(entry.get("item_ids") or []),
    }


def _fav_names(plugin: Any) -> set:
    """收藏演员名集合（含中文名与原名两种写法）。"""
    names = set()
    try:
        for row in plugin.store.fav_list() or []:
            if not isinstance(row, dict):
                continue
            for key in ("name", "zh"):
                text = str(row.get(key) or "").strip()
                if text:
                    names.add(text)
    except Exception as error:
        logger.error(f"AVHelper 读取收藏演员失败（PT 广场）：{error}")
    return names


def _actor_of(view: Dict[str, Any]) -> Tuple[str, str]:
    """投影里的演员 → (展示名, 原名)。"""
    actors = view.get("actors") if isinstance(view, dict) else None
    if not isinstance(actors, list) or not actors:
        return "", ""
    first = actors[0] if isinstance(actors[0], dict) else {}
    return str(first.get("name") or ""), str(first.get("jp") or "")


def _cover_of(plugin: Any, group: Dict[str, Any], view: Dict[str, Any]) -> str:
    """封面优先级：组内首条 `cover_hint` → 投影封面（详情缓存大图 / Emby 库封面）→ 空串。"""
    hint = str(group.get("cover_hint") or "").strip()
    if hint:
        try:
            wrapped = plugin.image_url(hint)
            if wrapped:
                return str(wrapped)
        except Exception:
            pass
    return str((view or {}).get("cover") or "")


def square_payload(plugin: Any, *, site: str = "", kind: str = "all", ai: bool = False,
                   cnsub: bool = False, res4k: bool = False, free: bool = False,
                   lib_filter: str = "all", keyword: str = "", page: int = 1,
                   fresh: bool = False, include_pack: bool = False) -> Dict[str, Any]:
    """PT 广场一页数据：浏览 → 同番号聚合 → 打分 → 批量读侧索引 → 过滤。"""
    kind = str(kind or "all").strip().lower()
    if kind not in ("all", "censored", "uncensored"):
        kind = "all"
    lib_filter = str(lib_filter or "all").strip().lower()
    if lib_filter not in ("all", "fresh", "unowned", "owned"):
        lib_filter = "all"
    page = max(1, int(page or 1))
    keyword = str(keyword or "").strip()

    site_conf, names = _pick_site(plugin, site, keyword)
    site_name = str((site_conf or {}).get("name") or "")
    payload: Dict[str, Any] = {
        "success": True,
        "sites": [{"name": row["name"], "adapterLabel": row["adapterLabel"]} for row in names],
        "site": site_name,
        "otherKeywords": _other_names(keyword),
        "items": [],
        "page": page,
        "hasMore": False,
        "cachedAt": "",
        "message": "",
    }
    if site_conf is None:
        payload["success"] = False
        payload["message"] = ("所选站点不可用，请重新选择搜索站点" if site else
                              "没有可用的成人区站点（需要已启用馒头或 Rousi）")
        return payload

    # 缓存键仅包含实际发送给站点的条件。切换本地标签时复用该页的全部版本。
    adapter = sitesearch.detect_adapter(site_conf)
    mteam = adapter == sitesearch.ADAPTER_MTEAM
    cache_key = page_cache_key(site=site_name, kind=kind if mteam else "all",
                               ai=ai and (mteam or not keyword), cnsub=cnsub and mteam,
                               res4k=res4k and mteam, free=False, lib_filter="all",
                               keyword=keyword, page=page)
    cache_key += "|pack" if include_pack else "|single"
    filters = dict(kind="all" if mteam else kind, ai=ai, cnsub=cnsub, res4k=res4k, free=free)
    if not fresh:
        cached = PAGES.get(cache_key)
        if isinstance(cached, dict):
            groups = cached.pop("groups", {})
            return _project_page(plugin, cached, groups, lib_filter, **filters)

    limiter = getattr(plugin, "limiter", None)
    if limiter is not None and callable(getattr(limiter, "site_available", None)):
        ok, why = limiter.site_available(site_name)
        if not ok:
            payload["success"] = False
            payload["message"] = str(why or "站点暂不可用")
            return payload
        try:
            limiter.throttle()
        except Exception as error:
            logger.warning(f"AVHelper PT 广场节流失败（按未节流继续）：{error}")

    searcher = getattr(getattr(plugin, "engine", None), "searcher", None)
    if searcher is None:
        payload["success"] = False
        payload["message"] = "搜索器未就绪"
        return payload
    result = searcher.browse(site_conf, kind=kind, ai_only=ai, cnsub_only=cnsub,
                             res_4k=res4k, keyword=keyword, page=page) or {}
    if limiter is not None and callable(getattr(limiter, "note_site_search", None)):
        try:
            limiter.note_site_search(site_name)
        except Exception:
            pass
    note = str(result.get("note") or "")
    if note and is_blocked_note(note) and callable(getattr(limiter, "site_cooldown", None)):
        try:
            limiter.site_cooldown(site_name)
        except Exception:
            pass

    if note:
        payload["success"] = False
        payload["message"] = note
        return payload

    rows = [row for row in (result.get("rows") or []) if isinstance(row, dict)]
    rule = plugin.global_rule()
    pref_sites = [str(item) for item in (rule.get("prefSites") or [])]
    groups: Dict[str, Dict[str, Any]] = {}
    for row in rows:
        title = str(row.get("title") or "")
        description = str(row.get("description") or "")
        parsed = emby.extract_av_from_title(title, description)
        if not (parsed.matched and parsed.norm_key):
            if not include_pack:
                continue
            # 合集包：独立成行，编号取标题前 40 字（没有番号可聚合，也就没有库内画像）
            pack_key = "PACK" + hashlib.sha1(title.encode("utf-8")).hexdigest()[:8]
            group = groups.get(pack_key)
            if group is None:
                group = {"key": pack_key, "number": title[:40] or "合集",
                         "torrents": [], "cover_hint": "", "pack": True}
                groups[pack_key] = group
        else:
            key = parsed.norm_key
            group = groups.get(key)
            if group is None:
                group = {"key": key, "number": parsed.display_number,
                         "torrents": [], "cover_hint": "", "pack": False}
                groups[key] = group
        version = versioning.identify(
            f"{title} {description}", ai_hint=row.get("ai_uncensored_hint"),
            cn_hint=row.get("cnsub_hint"), uncensored_hint=row.get("uncensored_hint"))
        cand = scoring.candidate_from_torrent(row, pref_sites, version=version)
        cand["adapter"] = adapter
        cand["_enclosure"] = str(row.get("enclosure") or "")
        # 原生索引器的详情链接可能包含凭据，同名资源需要用下载地址区分票据。
        cand["_page_url"] = "" if adapter == sitesearch.ADAPTER_MP else str(row.get("page_url") or "")
        cand["_site_name"] = str(row.get("site_name") or "")
        cand["_torrent_id"] = str(row.get("torrent_id") or "")
        if adapter == sitesearch.ADAPTER_MP and not cand["_torrent_id"]:
            cand["_torrent_id"] = hashlib.sha256(cand["_enclosure"].encode()).hexdigest()
        scoring.score_candidate(cand, rule)
        if not group.get("cover_hint"):
            group["cover_hint"] = str(row.get("cover_hint") or "")
        token = remember_ticket(site_name, group["number"], "", "", cand)
        group["torrents"].append(dict(_option(token, cand), version=version))

    for group in groups.values():
        group["torrents"].sort(key=lambda item: (not item.get("pass"), -int(item.get("score") or 0)))

    # 只复用站点结果。本地库、下载和记忆可能在页面缓存有效期内改变。
    payload["page"] = int(result.get("page") or page)
    payload["hasMore"] = bool(result.get("hasMore"))
    payload["cachedAt"] = time.strftime("%Y-%m-%d %H:%M:%S")
    PAGES.set(cache_key, dict(payload, groups=groups))
    return _project_page(plugin, payload, groups, lib_filter, **filters)


def _project_page(plugin: Any, payload: dict, groups: dict, lib_filter: str, *,
                  kind: str, ai: bool, cnsub: bool, res4k: bool, free: bool) -> dict:
    # 所有标签须同时命中同一条资源。比较结果只写入副本，不修改其他筛选条件共用的缓存。
    matched = {
        key: [dict(item) for item in group["torrents"]
              if _filter_kind(item, kind) and _keep_option(item, ai=ai, cnsub=cnsub, res4k=res4k, free=free)]
        for key, group in groups.items()
    }
    if not any(matched.values()):
        payload.update(items=[], hiddenCount=len(groups), message="该筛选下暂无结果")
        return payload
    numbers = [g["number"] for key, g in groups.items() if matched[key] and not g.get("pack")]
    try:
        views = plugin.film_views(numbers) if numbers else {}
    except Exception as error:
        logger.error(f"AVHelper PT 广场读侧投影失败：{error}")
        views = {}
    try:
        library = plugin.emby()
        lib_index = library.index() or {}
        stale = getattr(library, "index_stale", False)
    except Exception as error:
        logger.error(f"AVHelper PT 广场读取 Emby 索引失败：{error}")
        lib_index = {}
        stale = True
    favs = _fav_names(plugin)

    items: List[Dict[str, Any]] = []
    for key, group in groups.items():
        options = matched[key]
        if not options:
            continue
        number = str(group["number"])
        view = views.get(number) or {}
        lib_entry = _lib_of(lib_index, number) if not group.get("pack") else None
        if stale and lib_entry:
            lib_entry = dict(lib_entry, incomplete=True)
        if lib_filter == "unowned" and lib_entry:
            continue
        if lib_filter == "owned" and not lib_entry:
            continue
        rep = options[0]
        actor, actor_jp = _actor_of(view)
        cover = _cover_of(plugin, group, view)
        states = view.get("states") if isinstance(view.get("states"), dict) else {}
        dl_state = str(states.get("download") or "")
        seen = view.get("seen") if isinstance(view.get("seen"), dict) else None
        # 「未看过」（影片记忆 §4.2）：在库 / 已下载 / 有影片记忆（曾入库已删、不收藏…）一律滤掉，
        # 只留真正没经历过的番号；洗版的人请切回「已入库」或「全部」。
        if lib_filter == "fresh" and (lib_entry or dl_state == "completed" or seen):
            continue
        # 卡片与默认操作必须指向同一条资源，各备选行单独比较。
        flags = _option_flags(rep)
        for item in options:
            item["number"] = number
            item["comparison"] = versioning.compare(lib_entry, item)
        items.append({
            "key": key,
            "number": number,
            "title": str(rep.get("sub") or "") or str(rep.get("title") or ""),
            "cover": cover,
            "thumb": cover,
            "actor": actor,
            "actorFavorited": bool((actor and actor in favs) or (actor_jp and actor_jp in favs)),
            "downloaded": dl_state == "completed" or bool(states.get("library") == "in_library"),
            "downloading": dl_state == "downloading",
            # 影片记忆 §4.1：与 `movie().seen` 同一个投影，卡片徽标与选种弹层的提醒横幅都读它
            "seen": seen,
            "cnsub": flags["cnsub"],
            "aiUncensored": flags["ai"],
            "res4k": flags["res4k"],
            "free": flags["free"],
            "lib": _lib_payload(lib_entry),
            "upgradeHint": rep["comparison"]["label"],
            "torrents": options,
        })

    payload["items"] = items
    payload["hiddenCount"] = max(0, len(groups) - len(items))
    payload["message"] = "" if items else "该筛选下暂无结果"
    return payload


def is_blocked_note(note: Any) -> bool:
    """浏览说明里是否出现站点防爬特征（403 / 429 / 频繁）。"""
    text = str(note or "").lower()
    return any(mark in text for mark in ("403", "429", "too many", "频繁", "forbidden"))


def forget() -> None:
    """清空票据池与页面缓存（测试与「清空缓存」共用）。"""
    TICKETS.clear()
    PAGES.clear()
