"""榜单快照和后台补全。每个实例只有一个详情队列，图片另限两路。"""
from __future__ import annotations

import json
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from app.sdk.logging import logger

from . import cache, imgproxy, paths, projection

BOARDS = [(p, k) for k in ("censored", "uncensored", "fc2") for p in cache.WARM_RANK_PERIODS]
_LOCKS = [threading.Lock() for _ in range(128)]


def detail_lock(number):
    return _LOCKS[hash(number) % len(_LOCKS)]


def _detail_path(number):
    return paths.meta_dir() / "ranking-v1" / cache.cache_file("detail:" + number).name


def _stamp(path):
    try:
        return path.stat().st_mtime
    except OSError:
        return 0


def local_detail(plugin, number, mid="", *, promote=False):
    """共享与专用详情取更新的有效版本。打开详情后才转存到共享缓存。"""
    key = "detail:" + number
    special, shared = _detail_path(number), cache.cache_file(key)
    for path in sorted((special, shared), key=_stamp, reverse=True):
        stamp = _stamp(path)
        if not stamp or time.time() - stamp > cache.TTL_DETAIL:
            continue
        try:
            data = json.loads(path.read_bytes())
        except (ValueError, OSError):
            continue
        if not isinstance(data, dict) or not data.get("number") or not plugin._detail_matches_number(data, number):
            continue
        if mid and data.get("id") and str(data["id"]) != str(mid):
            continue
        # 旧官网详情缺少分类字段，交给抽屉按需更新，不用它覆盖共享缓存。
        if promote and data.get("source") == "web" and "tags" not in data:
            return data, stamp
        if promote and path == special and stamp > _stamp(shared):
            cache.cache_write(plugin, key, data, cache.TTL_DETAIL)
            if isinstance(data.get("magnets"), list):
                cache.cache_write(plugin, "magnets:" + number,
                                  {"number": number, "magnets": data["magnets"]}, cache.TTL_DETAIL)
        return data, stamp
    return {}, 0


def card(plugin, raw):
    """榜单本身通常不含演员、时长和磁力数。只用本地详情补齐。"""
    number = str(raw.get("number") or "")
    data, stamp = local_detail(plugin, number, raw.get("id"))
    row = dict(raw)
    for field in ("actors", "duration", "maker_name", "magnets_count", "has_cnsub"):
        if data.get(field):
            row[field] = data[field]
    if isinstance(data.get("magnets"), list):
        row["magnets_count"] = len(data["magnets"])
    return row, int(stamp * 1000)


def _pictures(row):
    for field in ("cover_url", "thumb_url"):
        if row.get(field):
            yield row[field]
    if not row.get("cover_url") and row.get("thumb_url"):
        yield projection.big_cover(row["thumb_url"])
    for p in (row.get("preview_images") or [])[:40]:
        if isinstance(p, dict):
            yield p.get("large_url") or p.get("thumb_url")
    for a in (row.get("actors") or [])[:3]:
        if isinstance(a, dict):
            yield a.get("avatar_url")


def _valid(data):
    return (isinstance(data, dict) and isinstance(data.get("movies"), list) and bool(data["movies"])
            and all(isinstance(m, dict) and isinstance(m.get("number"), str) and m["number"].strip()
                    for m in data["movies"]))


def load(plugin, period, kind, fresh=False):
    """仅用有效非空响应替换快照。手动刷新失败要明确返回失败。"""
    def fetch():
        data = plugin.cli().rankings(period=period, kind=kind)
        return data if _valid(data) else None

    return cache.cached(plugin, f"rank:{period}:{kind}", cache.TTL_RANK, fetch, fresh=fresh)


class RankWarmer:
    def __init__(self, plugin):
        self.plugin = plugin
        self.stop = threading.Event()
        self.wake = threading.Event()
        self.lock = threading.Lock()
        self.fetch_locks = {b: threading.Lock() for b in BOARDS}
        self.root = paths.meta_dir() / "ranking-v1"
        self.snapshot = self.root / "boards.json"
        self.boards = {}
        self.priority = BOARDS[0]
        self.generation = 0
        if self.snapshot.is_file():
            try:
                saved = json.loads(self.snapshot.read_bytes())
                self.boards = {b: saved[":".join(b)] for b in BOARDS if _valid(saved.get(":".join(b)))}
            except (OSError, ValueError, AttributeError):
                logger.warning("AVHelper 榜单快照不可用，将重新读取")

    def start(self):
        threading.Thread(target=self.run, name="avhelper-rank", daemon=True).start()

    def close(self):
        self.stop.set()
        self.wake.set()

    def get(self, board, fresh=False, background=False):
        if board not in self.fetch_locks:
            return None
        if not fresh and not background:
            with self.lock:
                old = self.boards.get(board)
            if old:
                return old
        with self.fetch_locks[board]:
            data = load(self.plugin, *board, fresh=fresh)
            if not _valid(data) or self.stop.is_set():
                return None
            stamp = _stamp(cache.cache_file("rank:" + ":".join(board)))
            with self.lock:
                if self.boards.get(board, {}).get("at") == stamp and not fresh:
                    return self.boards[board]
                row = {"movies": data["movies"], "at": stamp}
                boards = {**self.boards, board: row}
                cache.atomic_json(self.snapshot, {":".join(b): x for b, x in boards.items()})
                self.boards = boards
                self.generation += 1
                if not background:
                    self.priority = board
                    self.wake.set()
            return row

    def run(self):
        while not self.stop.is_set():
            self.wake.clear()
            try:
                for board in BOARDS:
                    if self.stop.is_set():
                        return
                    if board[1] == cache.WARM_KIND or board in self.boards:
                        self.get(board, background=True)
                self.fill()
            except Exception:
                logger.exception("AVHelper 榜单补全异常，保留已有快照")
            self.wake.wait(900)

    def _image(self, url):
        if self.stop.is_set() or self.wake.is_set() or imgproxy.cached(url):
            return
        budget = imgproxy.budget_state()
        if budget["hour"] == int(time.time() // 3600) and budget["bytes"] >= budget["limit"] * 0.8:
            return
        with self.plugin.img_gate().slot() as slot:
            if slot:
                imgproxy.fetch(url, proxy=self.plugin._proxy, ranking=True)

    def fill(self):
        with self.lock:
            version = self.generation
            boards = dict(self.boards)
            priority = self.priority
        if not boards:
            return
        rows = {}
        images = {}
        for board in sorted(boards, key=lambda b: b != priority):
            for row in boards[board]["movies"]:
                rows.setdefault(row["number"], row)
                for url in _pictures(row):
                    if url:
                        images[imgproxy.rank_path(url)] = url
        self.plugin.remember_thumbs(list(rows.values()))
        details = set()
        failures = updated = 0
        with ThreadPoolExecutor(max_workers=2, thread_name_prefix="avh-poster") as pool:
            futures = [pool.submit(self._image, url) for url in images.values() if not imgproxy.cached(url)]
            later = []
            for number, row in rows.items():
                if self.stop.is_set() or self.wake.is_set():
                    return
                mid = row.get("id") or ""
                path = _detail_path(number)
                details.add(path)
                with detail_lock(number):
                    data, stamp = local_detail(self.plugin, number, mid)
                    due = (time.time() - stamp >= cache.TTL_RANK or
                           (not isinstance(data.get("magnets"), list) and not path.exists()))
                    if due and failures < 3:
                        result = self.plugin.cli().detail(number, mid=mid, with_magnets=True)
                        if self.stop.is_set():
                            return
                        if (isinstance(result, dict) and result.get("number")
                                and self.plugin._detail_matches_number(result, number)
                                and (not mid or not result.get("id") or str(result["id"]) == str(mid))):
                            data = result
                            cache.atomic_json(path, cache.detail_for_disk(data))
                            self.plugin.invalidate_detail(number)
                            failures = 0
                            updated += 1
                        else:
                            failures += 1
                            if self.plugin.cli().cooldown_left("detail:" + number):
                                failures = 3
                for i, url in enumerate(_pictures(data)):
                    if not url:
                        continue
                    name = imgproxy.rank_path(url)
                    if name in images:
                        continue
                    images[name] = url
                    if not imgproxy.cached(url):
                        if i < 4:
                            futures.append(pool.submit(self._image, url))
                        else:
                            later.append(url)
                if due and failures < 3 and self.stop.wait(1.2):
                    return
            futures.extend(pool.submit(self._image, url) for url in later)
            for future in futures:
                future.result()
        with self.lock:
            if version == self.generation and not self.stop.is_set() and self.snapshot.is_file():
                removed = self.clean(details, images)
                logger.info(f"AVHelper 榜单缓存：{len(boards)} 档，{len(rows)} 部，更新 {updated} 部，清理 {removed} 项")

    def clean(self, details, images):
        """只处理独立目录里的预热文件，按所有榜单的并集保留。"""
        removed = 0
        for folder, keep, ext in ((self.root, details, "json"),
                                  (paths.images_dir() / "ranking-v1", {Path(name) for name in images}, "jpg")):
            if folder.is_symlink() or not folder.is_dir():
                continue
            for file in folder.iterdir():
                if file not in keep and re.fullmatch(r"[0-9a-f]{40}\." + ext, file.name):
                    file.unlink(missing_ok=True)
                    removed += 1
        return removed
