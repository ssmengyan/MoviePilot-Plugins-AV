"""读侧轻量投影、有界 TTL 缓存与列表组装（零 SQL N+1 / 零网络请求）。"""

from __future__ import annotations

import json
import threading
import time
from collections import OrderedDict
from typing import Any, Dict, Iterable, List, Optional, Set, Tuple

from app.sdk.logging import logger

from . import cache, emby
from .store import PLUGIN_SOURCES

FILM_VIEW_TTL = 30
DOWNLOAD_KEYS_TTL = 30
DOWNLOADING_KEYS_TTL = 5

DOWNLOAD_STATES = ("downloading", "paused", "completed", "failed", "cancelled", "none")
LIBRARY_STATES = ("in_library", "pending_import", "not_in_library")
_DOWNLOAD_STATE_MAP = {
    "downloaded": "completed",
    "downloading": "downloading",
    "paused": "paused",
    "failed": "failed",
    "cancelled": "cancelled",
    "canceled": "cancelled",
}


class BoundedTTLCache:
    """线程安全的有界 TTL 内存缓存（OrderedDict LRU + RLock）。"""

    def __init__(self, maxsize: int = 512, ttl: float = FILM_VIEW_TTL) -> None:
        self.maxsize = max(1, int(maxsize or 1))
        self.ttl = max(0.0, float(ttl or 0.0))
        self._data: "OrderedDict[str, Tuple[float, Any]]" = OrderedDict()
        self._lock = threading.RLock()

    def get(self, key: str) -> Optional[Any]:
        """读取未过期条目并刷新 LRU 顺序；不存在或过期返回 None。"""
        now = time.time()
        with self._lock:
            item = self._data.get(key)
            if item is None:
                return None
            stamp, value = item
            if self.ttl > 0 and now - stamp >= self.ttl:
                self._data.pop(key, None)
                return None
            self._data.move_to_end(key)
            return dict(value) if isinstance(value, dict) else value

    def set(self, key: str, value: Any) -> None:
        """写入条目并在超过 `maxsize` 时淘汰最久未用项。"""
        now = time.time()
        with self._lock:
            if key in self._data:
                self._data.move_to_end(key)
            self._data[key] = (now, dict(value) if isinstance(value, dict) else value)
            while len(self._data) > self.maxsize:
                self._data.popitem(last=False)

    def invalidate(self, key: str) -> None:
        """删除单个缓存键。"""
        with self._lock:
            self._data.pop(key, None)

    def clear(self) -> None:
        """清空全部缓存条目。"""
        with self._lock:
            self._data.clear()

    def __len__(self) -> int:
        with self._lock:
            return len(self._data)


def num_key(number: Any) -> str:
    """番号索引键：去空白 + 统一大写。"""
    return str(number or "").strip().upper()


def canon_of(number: Any) -> str:
    """跨层匹配键：`emby.canon_key()` 优先，回退 `emby.norm_key()`。"""
    fn = getattr(emby, "canon_key", None)
    if callable(fn):
        try:
            return str(fn(number) or "")
        except Exception:
            pass
    return emby.norm_key(number)


def shown_of(number: Any) -> str:
    """展示番号：`emby.parse_av_number()` 解析得出就用它，解析不出原样回传。"""
    fn = getattr(emby, "parse_av_number", None)
    if callable(fn):
        try:
            return str(getattr(fn(number), "display_number", "") or "")
        except Exception:
            pass
    return str(number or "").strip()


def pick_choice(value: Any, choices: Iterable[str], default: str) -> str:
    """配置枚举项：不认识时回落默认值。"""
    text = str(value or "").strip().lower()
    return text if text in tuple(choices) else default


def pick_bool(value: Any, default: bool) -> bool:
    """配置开关：缺键/空串回落默认，支持字符串布尔。"""
    if value is None or value == "":
        return bool(default)
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    text = str(value).strip().lower()
    if text in ("false", "0", "off", "no", "none"):
        return False
    if text in ("true", "1", "on", "yes"):
        return True
    return bool(default)


def to_int(value: Any, default: int = 0) -> int:
    """容错整数转换。"""
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return default


def version_labels(tags: Any) -> List[str]:
    """`version_tags` 字典 → 展示角标数组（中字 → AI破解 → 流出 → 分辨率 → VR → 版本/分集）。"""
    if not isinstance(tags, dict):
        return []
    out: List[str] = []

    def add(label: str) -> None:
        if label and label not in out:
            out.append(label)

    if tags.get("is_zh_sub"):
        add("中字")
    if tags.get("is_ai_uncensored"):
        add("AI破解")
    if tags.get("is_uncensored_leak"):
        add("流出")
    add(str(tags.get("resolution") or "").strip())
    if tags.get("is_vr"):
        add("VR")
    add(str(tags.get("edition") or "").strip())
    part = tags.get("part_no")
    if part not in (None, "", 0, "0"):
        text = str(part).strip().upper()
        add(text if text.startswith("CD") else f"CD{text}")
    if tags.get("is_iso"):
        add("ISO")
    return out


def json_tags(value: Any) -> Dict[str, Any]:
    """`downloads.version_tags` JSON 串或 dict → 统一转 dict。"""
    if isinstance(value, dict):
        return value
    if isinstance(value, str) and value.strip():
        try:
            loaded = json.loads(value)
        except ValueError:
            return {}
        return loaded if isinstance(loaded, dict) else {}
    return {}


def download_state_name(value: Any) -> str:
    """台账/队列 state → 投影 `states.download`。"""
    text = _DOWNLOAD_STATE_MAP.get(str(value or "").strip().lower(), "")
    return text if text in DOWNLOAD_STATES else "none"


def big_cover(url: Any) -> str:
    """把小缩略图地址推到大图档（`small_covers/` / `thumbs/` → `covers/`）。"""
    text = str(url or "")
    if not text:
        return ""
    if "/covers/" in text:
        return text
    for small in ("/small_covers/", "/thumbs/"):
        if small in text:
            return text.replace(small, "/covers/", 1)
    return ""


#: 只该留在服务端的候选字段：`_enclosure` 是站点换票配方（M-Team `x-api-key` /
#: 肉丝 `Bearer` / NexusPHP `passkey`，base64 只是编码不是加密），下发前端等于泄露账号密钥；
#: `_source_id` 是外部 BT 源的内部 id（只给下载链找请求头用，前端不需要）。
PRIVATE_CAND_KEYS = ("_enclosure", "_source_id")


def public_task(task: Any) -> Dict[str, Any]:
    """单个任务过 `public_tasks()`；不是字典时回空字典（调用方不必再判类型）。"""
    rows = public_tasks([task] if isinstance(task, dict) else [])
    return rows[0] if rows else {}


def public_tasks(tasks: Any) -> List[Dict[str, Any]]:
    """剥掉只该留在服务端的候选字段（`PRIVATE_CAND_KEYS`）。"""
    out: List[Dict[str, Any]] = []
    for task in tasks or []:
        if not isinstance(task, dict):
            continue
        cands = task.get("cands")
        if isinstance(cands, list):
            task = dict(task)
            task["cands"] = [
                {k: v for k, v in cand.items() if k not in PRIVATE_CAND_KEYS}
                if isinstance(cand, dict)
                else cand
                for cand in cands
            ]
        out.append(task)
    return out


def sanitize_payload(payload: Any, depth: int = 0) -> Any:
    """把返回体里所有 `task` / `tasks` 过一道 `public_tasks()`（**唯一出口**）。

    安全批次一 H-1：`/tasks/search` 曾经直接 `return {"task": task}`，于是省下来的那一个
    端点把换票配方原样下发（`/tasks`、`/bootstrap`、`/tasks/acquire` 都过了 `public_tasks`）。
    与其在每个处理器里各记一次，不如在 `get_api()` 注册时给**所有**端点包一层这个函数 ——
    新增端点自动覆盖，漏写就地失效。

    只认这两个键（任务体在接口里的两种叫法）并逐层下钻到 4 层，其余键原样保留；非 dict/list
    的返回（`/img` 的 `Response`、字符串、`None`）直接透传，不复制图片字节。
    """
    if depth > 4:
        return payload
    if isinstance(payload, list):
        return [sanitize_payload(item, depth + 1) for item in payload]
    if not isinstance(payload, dict):
        return payload
    out: Dict[str, Any] = {}
    for key, value in payload.items():
        if key == "task" and isinstance(value, dict):
            out[key] = public_task(value)
        elif key == "tasks" and isinstance(value, list):
            out[key] = public_tasks(value)
        else:
            out[key] = sanitize_payload(value, depth + 1)
    return out


def downloading_keys(plugin: Any) -> Set[str]:
    """队列里还在下载的番号键集合（5 秒内存缓存）。"""
    now = time.time()
    stamp, keys = plugin._downloading_keys_cache
    if stamp and now - stamp < DOWNLOADING_KEYS_TTL:
        return keys
    found: Set[str] = set()
    try:
        for entry in (plugin.store.kv_get("queue", []) or []):
            if not isinstance(entry, dict):
                continue
            if str(entry.get("state") or "") in ("done", "failed", "canceled"):
                continue
            key = emby.norm_key(entry.get("number"))
            if key:
                found.add(key)
    except Exception as error:
        logger.error(f"AVHelper 读取下载队列失败（下载中徽标跳过）：{error}")
        return keys
    plugin._downloading_keys_cache = (now, found)
    return found


def downloaded_keys(plugin: Any) -> Set[str]:
    """台账里 `state=='downloaded'` 且是本插件下载的番号键集合（30 秒内存缓存）。

    集合里同时放 `norm_key`（台账主键原样）与 `canon_key`（干净号）两种键：榜单番号是
    `IPZZ-912`，而台账里存的可能带着后缀 `IPZZ912UC`，只按单键查会漏配（影片记忆 §1.3）。
    """
    now = time.time()
    stamp, keys = plugin._download_keys
    if stamp and now - stamp < DOWNLOAD_KEYS_TTL:
        return keys
    found: Set[str] = set()
    try:
        for key, row in (plugin.store.download_map(PLUGIN_SOURCES) or {}).items():
            if isinstance(row, dict) and str(row.get("state") or "") == "downloaded":
                found.add(str(key))
                canon = canon_of(key)
                if canon:
                    found.add(canon)
    except Exception as error:
        logger.error(f"AVHelper 读取已下载台账失败：{error}")
        return keys
    plugin._download_keys = (now, found)
    return found


def _detail_cache(plugin: Any) -> BoundedTTLCache:
    cached = getattr(plugin, "_detail_summary_cache", None)
    if not isinstance(cached, BoundedTTLCache):
        cached = BoundedTTLCache(maxsize=512, ttl=FILM_VIEW_TTL)
        plugin._detail_summary_cache = cached
    return cached


def _summary_cache_keys(number: Any) -> List[str]:
    text = str(number or "").strip()
    if not text:
        return []
    canon = canon_of(text)
    norm = emby.norm_key(text)
    shown = shown_of(text)
    upper = num_key(text)
    disp = emby.display_number(norm or canon) if (norm or canon) else ""
    return list(dict.fromkeys([k for k in (canon, norm, upper, shown, disp, text) if k]))


def invalidate_detail(plugin: Any, number: Any = "") -> None:
    """失效指定番号（或全部）的详情摘要有界缓存。"""
    dc = _detail_cache(plugin)
    text = str(number or "").strip()
    if not text:
        dc.clear()
        return
    for key in _summary_cache_keys(text):
        dc.invalidate(key)


def forget_all(plugin: Any) -> None:
    """失效读侧投影全部进程内缓存。"""
    plugin._batch_index_cache = (0.0, {})
    plugin._download_keys = (0.0, set())
    plugin._downloading_keys_cache = (0.0, set())
    _detail_cache(plugin).clear()


def _batch_index(plugin: Any) -> Dict[str, Any]:
    """30s 级批量索引缓存：一次读齐 num2thumb / num2actor / download_map。"""
    now = time.time()
    cache_tuple = getattr(plugin, "_batch_index_cache", (0.0, {}))
    stamp, cached = cache_tuple if isinstance(cache_tuple, tuple) and len(cache_tuple) == 2 else (0.0, {})
    if stamp and now - stamp < FILM_VIEW_TTL and isinstance(cached, dict) and cached:
        return cached
    thumbs: Dict[str, Any] = {}
    actors: Dict[str, Any] = {}
    ledger: Dict[str, Dict[str, Any]] = {}
    try:
        raw = plugin.store.kv_get(cache.THUMB_KEY, {})
        if isinstance(raw, dict):
            thumbs = raw
    except Exception as error:
        logger.error(f"AVHelper 读取 num2thumb 失败：{error}")
    try:
        raw = plugin.store.kv_get("num2actor", {})
        if isinstance(raw, dict):
            actors = raw
    except Exception as error:
        logger.error(f"AVHelper 读取 num2actor 失败：{error}")
    try:
        ledger = dict(plugin.store.download_map(PLUGIN_SOURCES) or {})
    except Exception as error:
        logger.error(f"AVHelper 读取下载台账失败：{error}")
    memory: Dict[str, Dict[str, Any]] = {}
    try:
        memory = dict(plugin.store.memory_map() or {})
    except Exception as error:
        logger.error(f"AVHelper 读取影片记忆失败：{error}")
    # 台账主键是保留后缀的 `norm_key`（`IPZZ912UC`），而榜单番号是干净号（`IPZZ-912`）：
    # 这里预先按 `canon_key` 再建一张桥接表，读侧双键查不到时用它兜底（零 N+1）。
    ledger_canon: Dict[str, Dict[str, Any]] = {}
    for key, row in ledger.items():
        canon = canon_of(key)
        if canon and canon not in ledger_canon:
            ledger_canon[canon] = row
    data = {"thumbs": thumbs, "actors": actors, "ledger": ledger, "memory": memory,
            "ledger_canon": ledger_canon}
    plugin._batch_index_cache = (now, data)
    return data


def _lookup_two(map_src: Dict[str, Any], number: Any) -> Dict[str, Any]:
    """按 `(canon_key, norm_key)` 双键在一张 map 里取行（影片记忆 §4.1）；都没有返回空 dict。"""
    for key in (canon_of(number), emby.norm_key(number)):
        if key and isinstance(map_src.get(key), dict):
            return map_src[key]
    return {}


def seen_info(plugin: Any, number: Any, *, ledger_map: Optional[Dict[str, Any]] = None,
              memory_map: Optional[Dict[str, Any]] = None,
              lib_entry: Optional[Dict[str, Any]] = None,
              ledger_canon: Optional[Dict[str, Any]] = None) -> Optional[Dict[str, Any]]:
    """统一 `seen` 投影（影片记忆 §4.1）：这个番号「经历过没有、以哪种方式」；没经历过返回 `None`。

    两种来源都按 `(canon_of(number), norm_key(number))` 双键查（修后缀漏配）：
    - `memory_map`：`film_memory` 表（`store.memory_map()`），主键本就是 `canon_key`；
    - `ledger_map`：下载台账，**只认 `state == "downloaded"`**；主键带后缀时再查一次
      `ledger_canon`（`_batch_index()` 预建的 `canon_key → 台账行` 桥接表）。

    状态优先级：`discarded`（用户标了不收藏）→ `downloaded`（台账已完成）→ `emby_deleted`
    （记忆含 `emby` 来源且已从库里消失：`deleted_at` 非空或此刻索引里没有它）→ `seen`。
    `date` 依次取 `deleted_at`（仅 `emby_deleted`）/ 台账 `completed_at` / `last_seen_at` /
    `first_seen_at` 的前 10 位。两张 map 没传就从 `_batch_index()` 拿（30 秒缓存，零 N+1）。
    """
    text = str(number or "").strip()
    if not text:
        return None
    if ledger_map is None or memory_map is None or ledger_canon is None:
        batch = _batch_index(plugin)
        if ledger_map is None:
            ledger_map = batch.get("ledger") or {}
        if memory_map is None:
            memory_map = batch.get("memory") or {}
        if ledger_canon is None:
            ledger_canon = batch.get("ledger_canon") or {}
    memory = _lookup_two(memory_map or {}, text)
    ledger = _lookup_two(ledger_map or {}, text)
    if not ledger:
        canon = canon_of(text)
        hit = (ledger_canon or {}).get(canon)
        if isinstance(hit, dict):
            ledger = hit
    ledger_done = bool(isinstance(ledger, dict) and str(ledger.get("state") or "") == "downloaded")
    if not memory and not ledger:
        return None
    memory = memory if isinstance(memory, dict) and memory else {}
    ledger = ledger if isinstance(ledger, dict) and ledger else {}
    note = str(memory.get("note") or "")
    version = str(memory.get("last_version") or "")
    sources = [str(item) for item in (memory.get("sources") or []) if str(item)]
    deleted_at = str(memory.get("deleted_at") or "")
    if str(memory.get("status") or "") == "discarded":
        status = "discarded"
    elif ledger_done:
        status = "downloaded"
    elif "emby" in sources and (deleted_at or not lib_entry):
        status = "emby_deleted"
    elif memory:
        status = "seen"
    else:
        return None        # 台账里有这个番号但没下完（下载中 / 失败）：不算「经历过」
    date = ""
    if status == "emby_deleted":
        date = deleted_at[:10]
    if not date and ledger_done:
        date = str(ledger.get("completed_at") or ledger.get("created_at") or "")[:10]
    if not date:
        date = str(memory.get("last_seen_at") or memory.get("first_seen_at") or "")[:10]
    if not version and ledger_done:
        version = " · ".join(version_labels(json_tags(ledger.get("version_tags"))))
    if ledger_done and "plugin" not in sources:
        sources = sources + ["plugin"]
    return {
        "status": status,
        "date": date,
        "version": version,
        "note": note,
        "sources": sources,
    }


def _read_detail_summary(plugin: Any, text: str, candidates: List[str]) -> Dict[str, Any]:
    """从 BoundedTTLCache 或 7 天磁盘缓存读取单番号详情摘要，并将演员过内存 namemap。"""
    dc = _detail_cache(plugin)
    cache_key = canon_of(text) or emby.norm_key(text) or num_key(text) or text
    hit = dc.get(cache_key)
    if isinstance(hit, dict):
        return hit

    detail: Any = None
    for cand in candidates:
        detail = cache.cache_read(f"detail:{cand}", cache.TTL_DETAIL)
        if isinstance(detail, dict):
            break
    if not isinstance(detail, dict):
        return {}

    actors_summary: List[Dict[str, str]] = []
    namemap_mod = None
    loader = getattr(plugin, "namemap_module", None)
    if callable(loader):
        try:
            namemap_mod = loader()
        except Exception:
            namemap_mod = None

    for raw_actor in (detail.get("actors") or []):
        if not isinstance(raw_actor, dict):
            continue
        raw_name = str(raw_actor.get("name") or "").strip()
        if not raw_name:
            continue
        disp = raw_name
        jp = str(raw_actor.get("jp") or "").strip()
        if namemap_mod is not None and callable(getattr(namemap_mod, "actor_display", None)):
            try:
                info = namemap_mod.actor_display(raw_name) or {}
                disp = str(info.get("name") or raw_name)
                jp = str(info.get("jp") or jp)
            except Exception:
                pass
        avatar_raw = str(raw_actor.get("avatar_url") or raw_actor.get("avatar") or "")
        actors_summary.append({"name": disp, "jp": jp, "avatar_raw": avatar_raw})

    summary = {
        "title": str(detail.get("title") or detail.get("origin_title") or ""),
        "original_title": str(detail.get("origin_title") or ""),
        "actors": actors_summary,
        "cover_raw": str(detail.get("cover_url") or ""),
        "thumb_raw": str(detail.get("thumb_url") or ""),
    }
    dc.set(cache_key, summary)
    return summary


def project_films(plugin: Any, numbers: Iterable[Any]) -> Dict[str, Dict[str, Any]]:
    """零 SQL N+1、零网络请求的读侧轻量投影：批量组装番号视图。"""
    wanted: List[str] = []
    for item in (numbers or []):
        text = str(item or "").strip()
        if text and text not in wanted:
            wanted.append(text)
    if not wanted:
        return {}

    try:
        lib_index = plugin.emby().index() or {}
    except Exception as error:
        logger.error(f"AVHelper 读取 Emby 索引失败（投影按未入库处理）：{error}")
        lib_index = {}

    batch = _batch_index(plugin)
    thumbs_map = batch.get("thumbs") or {}
    actors_map = batch.get("actors") or {}
    ledger_map = batch.get("ledger") or {}
    memory_map = batch.get("memory") or {}
    ledger_canon = batch.get("ledger_canon") or {}
    dl_active = downloading_keys(plugin)

    out: Dict[str, Dict[str, Any]] = {}
    for text in wanted:
        canon = canon_of(text)
        norm = emby.norm_key(text)
        shown = shown_of(text)
        upper = num_key(text)
        disp = emby.display_number(norm or canon) if (norm or canon) else ""
        detail_cands = list(dict.fromkeys([c for c in (shown, disp, upper, text) if c]))
        lookup_keys = list(dict.fromkeys([k for k in (canon, norm, upper) if k]))

        lib_entry: Dict[str, Any] = {}
        for k in (norm, canon, upper):
            if k and isinstance(lib_index.get(k), dict):
                lib_entry = lib_index[k]
                break
        emby_id = str(lib_entry.get("id") or "")

        ledger_entry: Dict[str, Any] = {}
        for k in lookup_keys:
            if isinstance(ledger_map.get(k), dict):
                ledger_entry = ledger_map[k]
                break

        seen = seen_info(plugin, text, ledger_map=ledger_map, memory_map=memory_map,
                         ledger_canon=ledger_canon, lib_entry=lib_entry)

        thumb_raw = ""
        for k in detail_cands + ([norm] if norm else []):
            if k and thumbs_map.get(k):
                thumb_raw = str(thumbs_map[k])
                break

        summary = _read_detail_summary(plugin, text, detail_cands)

        known_actor = ""
        if not (summary and summary.get("actors")):
            for k in detail_cands + ([norm] if norm else []):
                if k and actors_map.get(k):
                    known_actor = str(actors_map[k])
                    break

        is_downloading = bool((norm and norm in dl_active) or (upper and upper in dl_active))
        if (not lib_entry and not summary and not ledger_entry and not thumb_raw
                and not known_actor and not is_downloading and not seen):
            continue

        parse_src = str(lib_entry.get("path") or lib_entry.get("name") or text)
        raw_tags: Dict[str, Any] = {}
        parse_fn = getattr(emby, "parse_av_number", None)
        if callable(parse_fn):
            try:
                raw_tags = json_tags(getattr(parse_fn(parse_src), "version_tags", None))
            except Exception:
                raw_tags = {}
        labels = version_labels(raw_tags)

        actors_out: List[Dict[str, str]] = []
        if summary and summary.get("actors"):
            for actor in summary["actors"]:
                actors_out.append({
                    "name": str(actor.get("name") or ""),
                    "jp": str(actor.get("jp") or ""),
                    "avatar": plugin.image_url(actor.get("avatar_raw")),
                })
        elif known_actor:
            zh = plugin.actor_zh(known_actor)
            actors_out.append({
                "name": zh or known_actor,
                "jp": known_actor if zh else "",
                "avatar": "",
            })

        raw_cover = str((summary or {}).get("cover_raw") or (summary or {}).get("thumb_raw") or thumb_raw or "")
        cover = plugin.emby_image_url(emby_id) or plugin.image_url(raw_cover)

        dl_state = download_state_name(ledger_entry.get("state"))
        if dl_state == "none" and is_downloading:
            dl_state = "downloading"

        out[text] = {
            "key": canon or norm or upper,
            "number": shown or disp or text,
            "title": str((summary or {}).get("title") or ""),
            "original_title": str((summary or {}).get("original_title") or ""),
            "plot": "",
            "actors": actors_out,
            "cover": cover,
            "cover_raw": raw_cover,
            "version_tags": labels,
            "badge": "/".join(labels),
            "states": {
                "download": dl_state,
                "library": "in_library" if emby_id else "not_in_library",
            },
            "emby_id": emby_id,
            # 影片记忆 §4.1：统一 `seen` 投影（没经历过就没有这个键）
            "seen": seen,
        }
    return out


def film_extra(plugin: Any, view: Any, number: Any = "", emby_id: str = "",
               download_state: str = "") -> Dict[str, Any]:
    """将单条投影转成 `/library` 与 `/downloads` 共用的追加字段。"""
    data = view if isinstance(view, dict) else {}
    raw_states = data.get("states") if isinstance(data.get("states"), dict) else {}
    states = {
        "download": str(raw_states.get("download") or "")
        if str(raw_states.get("download") or "") in DOWNLOAD_STATES
        else "none",
        "library": str(raw_states.get("library") or "")
        if str(raw_states.get("library") or "") in LIBRARY_STATES
        else "not_in_library",
    }
    if download_state:
        states["download"] = download_state_name(download_state)
    if emby_id:
        states["library"] = "in_library"
    out: Dict[str, Any] = {
        "key": str(data.get("key") or "") or canon_of(number),
        "display_number": str(data.get("number") or "") or shown_of(number),
        "original_title": str(data.get("original_title") or ""),
        "actors": list(data.get("actors") or []),
        "cover": plugin.emby_image_url(emby_id) or str(data.get("cover") or ""),
        "version_tags": list(data.get("version_tags") or []),
        "states": states,
    }
    title = str(data.get("title") or "").strip()
    if title:
        out["title"] = title
    return out


def movie(plugin: Any, raw: Dict[str, Any], kind: str = "", actor: str = "") -> Dict[str, Any]:
    """把 javdb 记录归一化成契约里的 movie 结构（图片转代理地址）。"""
    number = str(raw.get("number") or "")
    who = actor or next((str(a["name"]) for a in raw.get("actors") or []
                         if isinstance(a, dict) and a.get("name")), "")
    if not who:
        known = _batch_index(plugin)["actors"]
        who = str(known.get(number) or known.get(number.upper()) or "")
    title = str(raw.get("title") or raw.get("origin_title") or "")
    uncensored = (
        kind == "uncensored"
        or str(raw.get("type") or "").lower() == "uncensored"
        or number.upper().startswith("FC2")
    )
    is_vr = "VR】" in title or str(raw.get("type") or "").strip().lower() == "vr"
    item: Dict[str, Any] = {
        "number": number,
        "title": title,
        "cover": plugin.image_url(
            raw.get("cover_url") or ("" if is_vr else big_cover(raw.get("thumb_url")))
        ),
        "thumb": plugin.image_url(raw.get("thumb_url") or raw.get("cover_url")),
        "date": str(raw.get("release_date") or ""),
        "duration": int(raw.get("duration") or 0),
        "cnsub": bool(raw.get("has_cnsub")),
        "uncensored": bool(uncensored),
        "magnets": int(raw.get("magnets_count") or 0),
        "maker": str(raw.get("maker_name") or ""),
        "score": raw.get("score") or "",
        "actor": who,
        "actor_avatar": plugin.image_url(raw.get("actor_avatar")),
        "id": str(raw.get("id") or ""),
    }
    lib = plugin.emby().lookup(number)
    if lib:
        item["lib"] = lib
    norm = emby.norm_key(number)
    canon = canon_of(number)
    downloaded = downloaded_keys(plugin)
    if (norm and norm in downloaded) or (canon and canon in downloaded):
        item["downloaded"] = True
    downloading = downloading_keys(plugin)
    if (norm and norm in downloading) or (canon and canon in downloading):
        item["downloading"] = True
    seen = seen_info(plugin, number, lib_entry=lib if lib else None)
    if seen:
        item["seen"] = seen
    return item


def duplicate_note(plugin: Any, number: Any) -> str:
    """番号本插件下载过 → 返回提示语（只提示不拦截）。"""
    key = emby.norm_key(number)
    if not key:
        return ""
    try:
        row = (plugin.store.download_map(PLUGIN_SOURCES) or {}).get(key) or {}
    except Exception as error:
        logger.error(f"AVHelper 查询已下载台账失败：{error}")
        return ""
    if str(row.get("state") or "") != "downloaded":
        return ""
    done = str(row.get("completed_at") or row.get("created_at") or "")[:10]
    return (
        f"（该番号 {done} 已下载过，本次为重复下载）"
        if done
        else "（该番号已下载过，本次为重复下载）"
    )


def library_items(plugin: Any) -> List[Dict[str, Any]]:
    """Emby 库实时列表 + 读侧投影字段。"""
    try:
        index = plugin.emby().index() or {}
    except Exception as error:
        logger.error(f"AVHelper 读取 Emby 索引失败（已入库列表）：{error}")
        return []
    wanted: List[str] = []
    for key in emby.best_keys(index).values():
        entry = index.get(key) or {}
        wanted.append(emby.shown_number(key, entry.get("name")))
        wanted.append(emby.display_number(key))
        wanted.append(key)
    try:
        thumbs = plugin.thumbs_of(wanted)
    except Exception as error:
        logger.error(f"AVHelper 取已入库封面失败：{error}")
        thumbs = {}
    try:
        known_actors: Dict[str, Any] = plugin.store.kv_get("num2actor", {}) or {}
    except Exception as error:
        logger.error(f"AVHelper 取演员索引失败：{error}")
        known_actors = {}
    rows = emby.library_rows(index, thumbs, known_actors)
    numbers = [str(r.get("number") or "") for r in rows if isinstance(r, dict)]
    try:
        views = plugin.film_views(numbers)
    except Exception as error:
        logger.error(f"AVHelper 组装 film_view 失败（已入库列表只给原有字段）：{error}")
        views = {}
    for row in rows:
        if not isinstance(row, dict):
            continue
        lib = row.get("lib") if isinstance(row.get("lib"), dict) else {}
        row.update(
            film_extra(
                plugin,
                views.get(str(row.get("number") or "")),
                number=row.get("number"),
                emby_id=str(lib.get("id") or ""),
            )
        )
    return rows


def downloads_payload(plugin: Any) -> Dict[str, Any]:
    """组装 `/downloads` 的 `{success, items, counts}`。"""
    try:
        rows = plugin.store.download_list(PLUGIN_SOURCES) or []
    except Exception as error:
        logger.error(f"AVHelper 读取下载台账失败：{error}")
        return {
            "success": False,
            "message": "下载台账读取失败",
            "items": [],
            "counts": {"total": 0, "inLibrary": 0, "missing": 0},
        }
    try:
        media = plugin.emby()
        library = media.index() or {}
        valid = not getattr(media, "index_stale", False) and getattr(media, "ready", lambda: True)()
        checked = getattr(media, "index_updated_at", "")
    except Exception as error:
        logger.error(f"AVHelper 读取媒体库索引失败：{error}")
        library, valid, checked = {}, False, ""
    try:
        views = plugin.film_views(
            [str(r.get("number") or r.get("key") or "") for r in rows if isinstance(r, dict)]
        )
    except Exception as error:
        logger.error(f"AVHelper 组装 film_view 失败（台账只给原有字段）：{error}")
        views = {}

    items: List[Dict[str, Any]] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        key = str(row.get("key") or "")
        try:
            lib = library.get(key) or {}
            emby_id = str((lib or {}).get("id") or row.get("emby_id") or "")
            number = str(row.get("number") or "")
            item: Dict[str, Any] = {
                "key": key,
                "number": number,
                "title": str(row.get("title") or ""),
                "actor": str(row.get("actor") or ""),
                "thumb": plugin.image_url(row.get("thumb")),
                "size": int(row.get("size") or 0),
                "sizeText": cache.size_text(row.get("size")),
                "hash": str(row.get("hash") or ""),
                "state": str(row.get("state") or "downloading"),
                "source": str(row.get("source") or "plugin"),
                "createdAt": str(row.get("created_at") or ""),
                "completedAt": str(row.get("completed_at") or ""),
                "path": str(row.get("path") or ""),
                "lib": library.get(key),
                "libraryUnknown": not valid,
                "libraryCheckedAt": checked,
                "failed_reason": str(row.get("failed_reason") or ""),
            }
            extra = film_extra(
                plugin,
                views.get(number) or views.get(key),
                number=number or key,
                emby_id=emby_id,
                download_state=item["state"],
            )
            if not extra["version_tags"]:
                extra["version_tags"] = version_labels(json_tags(row.get("version_tags")))
            item.update(extra)
            items.append(item)
        except Exception as error:
            logger.error(f"AVHelper 组装台账条目失败 {key}：{error}")

    in_library = sum(1 for item in items if item.get("lib"))
    payload: Dict[str, Any] = {
        "success": True,
        "items": items,
        "libraryValid": valid, "libraryCheckedAt": checked,
        "counts": {"total": len(items), "inLibrary": in_library if valid else 0,
                   "missing": len(items) - in_library if valid else 0},
    }
    try:
        state = plugin.engine.downloader_state() or {}
        payload["downloader_offline"] = not bool(state.get("online"))
        payload["downloader_error"] = str(state.get("error") or "")
    except Exception as error:
        logger.error(f"AVHelper 探测下载器状态失败（按在线处理）：{error}")
        payload["downloader_offline"] = False
        payload["downloader_error"] = ""
    return payload


def fill_posters(plugin: Any, *groups: Any) -> bool:
    """给任务 / 下载队列行补 `poster` 并追加读侧投影字段。"""
    items = [x for group in groups for x in (group or []) if isinstance(x, dict)]
    missing = [str(x.get("number") or "") for x in items if x.get("number")]
    if not missing:
        return False
    try:
        views = plugin.film_views(missing)
    except Exception as error:
        logger.error(f"AVHelper 组装 poster 失败（任务行只给原有字段）：{error}")
        return False
    changed = False
    for item in items:
        view = views.get(str(item.get("number") or "")) or {}
        poster = str(view.get("cover") or "") or str(item.get("thumb") or "")
        if poster and item.get("poster") != poster:
            item["poster"] = poster
            changed = True
        title = str(view.get("title") or "")
        if title and not str(item.get("title") or ""):
            item["title"] = title
            changed = True
        for key in ("cover", "badge"):
            value = view.get(key)
            if value and item.get(key) != value:
                item[key] = value
                changed = True
        actors = view.get("actors")
        if isinstance(actors, list) and actors and not item.get("actors"):
            item["actors"] = actors
            changed = True
        tags = view.get("version_tags")
        if isinstance(tags, list) and tags and not item.get("version_tags"):
            item["version_tags"] = tags
            changed = True
        states = view.get("states")
        if isinstance(states, dict) and states and not item.get("states"):
            item["states"] = states
            changed = True
        # 影片记忆 §4.1：任务 / 站点搜索行补 `seen` 与 `downloaded`（候选表卡片头要画状态胶囊）
        seen = view.get("seen")
        if isinstance(seen, dict) and seen and item.get("seen") != seen:
            item["seen"] = seen
            changed = True
        if not item.get("downloaded") and isinstance(states, dict) and states:
            if str(states.get("download") or "") == "completed" or str(states.get("library") or "") == "in_library":
                item["downloaded"] = True
                changed = True
    return changed


def memory_payload(plugin: Any) -> Dict[str, Any]:
    """组装 `/memory` 的 `{success, items, counts}`（影片记忆 §4.3）。

    每条含 `key, number, title, actor, actors, thumb, status, sources, lastVersion, note,
    firstSeenAt, lastSeenAt, deletedAt, lib, seen`；`counts` 给 `total / inLibrary / deleted / discarded`。
    `lib` 是此刻 Emby 索引里的条目（不在库为 `null`），`seen` 与 `movie().seen` 同一个投影。
    """
    empty_counts = {"total": 0, "inLibrary": 0, "deleted": 0, "discarded": 0}
    try:
        rows = plugin.store.memory_list() or []
    except Exception as error:
        logger.error(f"AVHelper 读取影片记忆失败：{error}")
        return {"success": False, "message": "影片记忆读取失败", "items": [], "counts": empty_counts}
    try:
        library = plugin.emby().index() or {}
    except Exception as error:
        logger.error(f"AVHelper 读取 Emby 索引失败（记忆库状态一律算不在库）：{error}")
        library = {}
    try:
        views = plugin.film_views(
            [str(row.get("number") or row.get("key") or "") for row in rows if isinstance(row, dict)]
        )
    except Exception as error:
        logger.error(f"AVHelper 组装 film_view 失败（记忆只给原有字段）：{error}")
        views = {}
    batch = _batch_index(plugin)
    ledger_map = batch.get("ledger") or {}
    memory_map = batch.get("memory") or {}
    ledger_canon = batch.get("ledger_canon") or {}

    items: List[Dict[str, Any]] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        key = str(row.get("key") or "")
        number = str(row.get("number") or key)
        lib_entry: Dict[str, Any] = {}
        for k in (emby.norm_key(number), emby.canon_key(number), key):
            if k and isinstance(library.get(k), dict):
                lib_entry = library[k]
                break
        view = views.get(number) or views.get(key) or {}
        seen = seen_info(plugin, number, ledger_map=ledger_map, memory_map=memory_map,
                         ledger_canon=ledger_canon, lib_entry=lib_entry or None)
        item: Dict[str, Any] = {
            "key": key,
            "number": number,
            "title": str((view or {}).get("title") or row.get("title") or ""),
            "actor": str(row.get("actor") or ""),
            "actors": list((view or {}).get("actors") or []),
            "thumb": plugin.image_url(row.get("thumb")) or str((view or {}).get("cover") or ""),
            "status": str(row.get("status") or "seen"),
            "sources": list(row.get("sources") or []),
            "lastVersion": str(row.get("last_version") or ""),
            "note": str(row.get("note") or ""),
            "firstSeenAt": str(row.get("first_seen_at") or ""),
            "lastSeenAt": str(row.get("last_seen_at") or ""),
            "deletedAt": str(row.get("deleted_at") or ""),
            "lib": lib_entry or None,
            "seen": seen,
        }
        items.append(item)
    counts = {
        "total": len(items),
        "inLibrary": sum(1 for item in items if item.get("lib")),
        "deleted": sum(1 for item in items if item.get("deletedAt")),
        "discarded": sum(1 for item in items if item.get("status") == "discarded"),
    }
    return {"success": True, "items": items, "counts": counts}
