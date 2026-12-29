"""按媒体源判断字幕。只从媒体库取视频路径，浏览器和字幕站都不能指定落盘路径。"""

import asyncio
import base64
import io
import os
import re
import secrets
import tempfile
import threading
import time
import zipfile
import zlib
from pathlib import Path

from app.sdk.logging import logger

from . import emby, projection, subtitles, tasks, versioning
from .subtitlecommon import FILE_TYPES, MAX_DOWNLOAD, SubtitleError
from .subtitlequery import movie_number, number_matcher

_TEXT = {".srt", ".ass", ".ssa", ".vtt"}
_LOCK = threading.Lock()
_BUSY = set()
PENDING = "subtitle_pending"


def configured_roots(raw):
    """保留无效配置供诊断。显式配置失效时不能回退到下载目录。"""
    if raw is None or raw == "" or raw == []:
        return []
    values = raw if isinstance(raw, list) else [raw]
    return list(dict.fromkeys(tasks.container_media_path(v).rstrip("/") or "/"
                              for v in values if isinstance(v, str))) or ["/"]


def _safe_root(folder):
    if not folder.is_absolute() or folder == folder.parent or ".." in folder.parts:
        return False
    return not (len(folder.parts) > 1 and folder.parts[1] in {
        "config", "app", "moviepilot", "etc", "proc", "sys", "dev", "usr", "boot", "run",
    })


def root_status(plugin):
    """只检查已保存的目录，不接收请求指定的文件系统路径。"""
    result = []
    paths = (Path(tasks.container_media_path(root)) for root in _roots(plugin) if root)
    for path in dict.fromkeys(paths):
        message = ""
        try:
            if not _safe_root(path):
                message = "请选择具体的媒体目录"
            elif path.resolve(strict=True) != path:
                message = "不支持符号链接"
            elif not path.is_dir() or not os.access(path, os.R_OK | os.X_OK):
                message = "目录不可访问，请检查挂载和读取权限"
            elif not os.access(path, os.W_OK):
                message = "目录不可写"
        except (OSError, RuntimeError, ValueError):
            message = "目录不可访问，请检查挂载"
        result.append({"path": str(path), "error": message})
    return result


def _locate(path, roots):
    video = Path(tasks.container_media_path(path))
    if (not video.is_absolute() or ".." in video.parts or video.suffix.lower() in {".strm", ".iso"}
            or not emby._MEDIA_EXT.search(video.name)):
        return None, "unsupported"
    if not any(_safe_root(folder) and folder in video.parents
               for folder in (Path(tasks.container_media_path(r)) for r in roots)):
        return None, "unauthorized"
    try:
        if video.resolve(strict=True) != video:
            return None, "symlink"
        if video.is_file() and os.access(video, os.R_OK):
            return video, ""
    except (OSError, RuntimeError, ValueError):
        pass
    return None, "inaccessible"


def _video(path, roots):
    return _locate(path, roots)[0]


def _sidecars(folder):
    """一次请求内每个目录只列一次。仅匹配同名及带语言、forced 等后缀的字幕。"""
    stems = set()
    try:
        with os.scandir(folder) as entries:
            for entry in entries:
                stem, ext = os.path.splitext(entry.name.casefold())
                if ext not in FILE_TYPES or not entry.is_file(follow_symlinks=False):
                    continue
                stems.add(stem)
                while "." in stem:
                    stem, _, tag = stem.rpartition(".")
                    if not re.fullmatch(r"[a-z]{2,3}(?:[-_][a-z0-9]{2,4})*|forced|default|foreign|sdh|简中|繁中|中文|简体|繁体", tag):
                        break
                    stems.add(stem)
    except OSError:
        return None
    return stems


def _tagged(row):
    if row.get("state") != "downloaded":
        return False
    tags = projection.json_tags(row.get("version_tags"))
    title = str(row.get("title") or "").strip()
    # 旧台账没有站点和标签来源。有种名时重新核对，避免把字幕区提示当成片源中字。
    return versioning.subtitle_in_title(title) or bool(
        tags.get("is_zh_sub") and (not title or tags.get("subtitle_source") == "candidate"))


def _roots(plugin):
    return getattr(plugin, "_subtitle_roots", None) or (
        *tasks.DEFAULT_MEDIA_ROOTS, plugin.global_rule().get("savePath"))


def annotate(plugin, rows):
    batch = projection._batch_index(plugin)
    roots = _roots(plugin)
    folders = {}
    for row in rows:
        versions = row["lib"]["versions"]
        number = row["number"]
        record = (projection._lookup_two(batch["ledger"], number)
                  or batch["ledger_canon"].get(emby.canon_key(number)) or {})
        # 台账只有一条，不能把一份种子的标签套给同番号的所有版本。
        tagged = len(versions) == 1 and _tagged(record)
        out = []
        for source in versions:
            video, reason = _locate(source.get("path"), roots)
            tracks = set(source.get("subtitleTracks") or [])
            if video:
                if video.parent not in folders:
                    folders[video.parent] = (_sidecars(video.parent),
                                             os.access(video.parent, os.W_OK | os.X_OK))
                stems, writable = folders[video.parent]
                if stems is not None and video.stem.casefold() in stems:
                    tracks.add("external")
                if stems is None:
                    reason = "inaccessible"
                elif not writable:
                    reason = "readonly"
            if tracks:
                reason = "present"
            elif not movie_number(number):
                reason = "number"
            elif not source.get("streamsKnown"):
                reason = "streams"
            # 推测标签只阻止自动和批量补字幕，单片仍可手动补救。
            if not tracks and (source.get("cnsub") or tagged):
                tracks.add("tagged")
            out.append({**source, "subtitles": sorted(tracks),
                        "canFetch": not reason, "fetchBlock": reason})
        row["lib"]["versions"] = out


def _text_file(data, number):
    """只读 ZIP 内唯一匹配的文本，不解压路径，不接受二进制或网页。"""
    raw = base64.b64decode(data["content"], validate=True)
    filename = Path(data["filename"])
    ext = filename.suffix.lower()
    other = movie_number(filename.stem.split(".")[0])
    if other and emby.canon_key(other) != emby.canon_key(number):
        raise ValueError
    if ext == ".zip":
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            files = [f for f in archive.infolist() if Path(f.filename).suffix.lower() in _TEXT
                     and not Path(f.filename).name.startswith((".", "_"))]
            if len(files) != 1:
                files = [f for f in files if number_matcher(number).search(Path(f.filename).name)]
            if len(files) != 1 or files[0].file_size > MAX_DOWNLOAD or files[0].flag_bits & 1:
                raise ValueError
            member = files[0]
            other = movie_number(Path(member.filename).stem.split(".")[0])
            if other and emby.canon_key(other) != emby.canon_key(number):
                raise ValueError
            ext = Path(member.filename).suffix.lower()
            with archive.open(member) as stream:
                raw = stream.read(MAX_DOWNLOAD + 1)
    if ext not in _TEXT or not 0 < len(raw) <= MAX_DOWNLOAD:
        raise ValueError
    if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        raw = raw.decode("utf-16").encode("utf-8")
    sample = raw[:65536].lstrip(b"\xef\xbb\xbf \r\n\t")
    cue = (rb"(?im)^Dialogue:\s*" if ext in {".ass", ".ssa"} else
           rb"(?m)^[ \t]*(?:\d{1,3}:)?\d\d:\d\d[,.]\d{1,3}[ \t]*-->[ \t]*(?:\d{1,3}:)?\d\d:\d\d[,.]\d{1,3}")
    if b"\0" in raw or sample.startswith(b"<") or not re.search(cue, sample):
        raise ValueError
    return ext, raw


class NoMatch(SubtitleError):
    """所有来源均成功查询，但没有匹配的字幕。"""


def _find(plugin, number):
    config = plugin._subtitle_config
    kwargs = dict(proxy=plugin._proxy, limiter=plugin.limiter, chain=plugin.chain)
    result = asyncio.run(subtitles.search_all(number, config, **kwargs))
    languages = config["languages"] or list(subtitles.LANGUAGES)
    choices = []
    for candidate in result["candidates"]:
        for lang in candidate["languages"]:
            code = lang["code"]
            if not lang.get("path"):
                continue
            if code in languages:
                priority = languages.index(code)
            elif code == "zh" and any(x.startswith("zh-") for x in languages):
                priority = min(i for i, x in enumerate(languages) if x.startswith("zh-"))
            else:
                continue
            choices.append((priority, candidate["site"], lang["path"], code))
    for _, site, ticket, code in sorted(choices, key=lambda c: c[0])[:3]:
        try:
            ext, raw = _text_file(subtitles.download(site, ticket, config, **kwargs), number)
            return "." + code + ext, raw
        except (ValueError, OSError, RuntimeError, zipfile.BadZipFile, EOFError, zlib.error):
            continue
    if choices:
        raise SubtitleError("字幕下载失败或文件无法自动匹配，请到「字幕搜索」手动选择。")
    if result.get("errors"):
        raise SubtitleError("部分字幕源查询失败，其余站点没有可下载的字幕。")
    raise NoMatch("未找到符合偏好语言的可下载字幕。")


def _save(video, identity, suffix, raw):
    # 同目录临时文件写完后以硬链接发布，目标已存在时原子失败。
    target = video.with_name(video.stem + suffix)
    with tempfile.NamedTemporaryFile(dir=video.parent, prefix=".avh-") as temp:
        temp.write(raw)
        temp.flush()
        os.chmod(temp.name, 0o644)
        stems = _sidecars(video.parent)
        if not identity or tasks._video_identity(video) != identity or stems is None:
            raise SubtitleError("影片或目录已变化，请刷新媒体库。")
        if video.stem.casefold() in stems:
            raise SubtitleError("影片已有外挂字幕，已跳过。")
        os.link(temp.name, target)


def fetch(plugin, number, source, *, stopped=None):
    """手动和定时任务共享。调用方传入重新查库、按版本标注的源。"""
    video = _video(source.get("path"), _roots(plugin))
    if not video or not source.get("canFetch") or not movie_number(number):
        raise SubtitleError("影片已有字幕，或暂时无法确认文件和字幕轨道，请刷新媒体库。")
    with _LOCK:
        if video in _BUSY:
            raise SubtitleError("该版本正在补字幕。")
        _BUSY.add(video)
    try:
        identity = tasks._video_identity(video)
        if not identity:
            raise SubtitleError("无法读取影片，请检查媒体目录映射。")
        suffix, raw = _find(plugin, movie_number(number))
        if stopped is not None and stopped.is_set():
            raise InterruptedError
        if _video(source.get("path"), _roots(plugin)) != video:
            raise SubtitleError("影片路径或补字幕目录授权已变化，请刷新媒体库。")
        _save(video, identity, suffix, raw)
    finally:
        with _LOCK:
            _BUSY.discard(video)
    try:
        client = plugin.emby_client()
        if client and client.refresh_item(source["itemId"], replace=False)[0]:
            return "外挂字幕已保存，已通知媒体库刷新。"
    except Exception:
        logger.warning("AVHelper 已保存字幕，通知媒体库刷新失败")
    return "外挂字幕已保存，请稍后在媒体服务器中刷新影片。"


def manual(plugin, payload):
    library = plugin.emby()
    library.invalidate()
    rows = emby.library_rows(library.index())
    if not library.index_stale:
        for row in rows:
            if row["number"] != payload.get("number") or row["lib"]["id"] != payload.get("id"):
                continue
            annotate(plugin, [row])
            for source in row["lib"]["versions"]:
                if (source["itemId"], source["sourceId"]) == (payload.get("itemId"), payload.get("sourceId")):
                    return fetch(plugin, row["number"], source)
    raise SubtitleError("媒体库条目已变化，请刷新列表后重试。")


_WORKER = threading.Lock()


def enqueue(plugin, entry):
    number = movie_number(entry["number"])
    if not number or not entry.get("id"):
        return False
    job = {"number": number, "old": entry.get("replace_old_paths") or [],
           "created": time.time(), "attempts": 0}
    plugin.store.kv_update(PENDING, lambda jobs: {**(jobs or {}), entry["id"]: job})
    return True


def process(plugin):
    """下载页和定时同步都能触发。尚未入库的任务留到下次同步，插件重载后仍可继续。"""
    if not _WORKER.acquire(blocking=False):
        return
    try:
        jobs = plugin.store.kv_get(PENDING, {}) or {}
        if not jobs:
            return
        if not plugin._subtitle_auto:
            plugin.store.kv_set(PENDING, {})
            return
        library = plugin.emby()
        library.invalidate()
        index = library.index()
        changes = {}
        for key, job in jobs.items():
            number = job["number"]
            if time.time() - job["created"] > 86400:
                changes[key] = None
                continue
            entry = index.get(emby.canon_key(number)) or index.get(emby.norm_key(number))
            if not entry or library.index_stale or time.time() < job.get("retryAt", 0):
                continue
            confirmed = emby.confirmed_number(entry)
            if confirmed and emby.canon_key(confirmed) != emby.canon_key(number):
                changes[key] = None
                continue
            versions = [v for v in entry["versions"] if v["path"] not in job["old"]]
            if len(versions) != 1:
                continue
            row = {"number": number, "lib": {"versions": versions}}
            annotate(plugin, [row])
            source = row["lib"]["versions"][0]
            if source["subtitles"]:
                changes[key] = None
                continue
            if not source["canFetch"]:
                continue
            try:
                message = fetch(plugin, number, source)
                changes[key] = None
            except (SubtitleError, OSError) as exc:
                attempts = job["attempts"] + 1
                changes[key] = dict(job, attempts=attempts, retryAt=time.time() + 300) if attempts < 3 else None
                message = str(exc) if isinstance(exc, SubtitleError) else "无法写入字幕，请检查媒体目录权限。"
            except Exception as exc:
                changes[key] = None
                message = f"字幕源异常（{type(exc).__name__}），可在已入库中重试。"
            logger.info(f"AVHelper 自动补字幕 {number} {message}")

        def merge(current):
            for key, update in changes.items():
                if current.get(key) == jobs[key]:
                    if update:
                        current[key] = update
                    else:
                        del current[key]
            return current

        if changes:
            plugin.store.kv_update(PENDING, merge)
    finally:
        _WORKER.release()


class SubtitleBatch:
    """每个插件实例只有一份批次。切换页面不打断任务，重载时停止。"""

    gap = 3.0

    def __init__(self):
        self.lock = threading.RLock()
        self.stop = threading.Event()
        self.state = {"status": "idle"}
        self.worker = None

    def snapshot(self):
        with self.lock:
            return {**self.state, "issues": list(self.state.get("issues", []))}

    def cancel(self, job_id=None):
        with self.lock:
            if job_id is not None and job_id != self.state.get("job"):
                raise SubtitleError("任务已变化，请刷新进度。")
            if self.state["status"] == "running":
                self.stop.set()
                self.state["status"] = "stopping"
            return self.snapshot()

    def command(self, plugin, payload):
        if payload.get("action") == "stop" and payload.get("job"):
            return self.cancel(payload["job"])
        items = payload.get("items")
        if payload.get("action") != "start" or not isinstance(items, list) or not 0 < len(items) <= 5000:
            raise SubtitleError("每批请选择 1 至 5000 个无字幕版本。")
        selection = {}
        for item in items:
            if not isinstance(item, dict):
                raise SubtitleError("请刷新影片列表后重试。")
            key = tuple(item.get(k) for k in ("number", "id", "itemId", "sourceId"))
            if not all(isinstance(v, str) and 0 < len(v) <= 256 for v in key):
                raise SubtitleError("缺少影片标识，请刷新列表后重试。")
            selection.setdefault(key[2:], key)
        if not plugin._subtitle_config["sites"] and not plugin._subtitle_config["moviePilotSites"]:
            raise SubtitleError("请先在字幕设置中启用搜索站点。")
        with self.lock:
            if self.state["status"] in ("running", "stopping"):
                raise SubtitleError("已有批量补字幕任务，请等待结束。")
            self.stop.clear()
            self.state = dict(status="running", job=secrets.token_hex(8), total=len(selection),
                              done=0, saved=0, missing=0, skipped=0, failed=0, current="", issues=[], message="")
            self.worker = threading.Thread(target=self._run, args=(plugin, list(selection.values())),
                                           name="AVHelper-subtitle-batch", daemon=True)
            try:
                self.worker.start()
            except RuntimeError as exc:
                self.state = {"status": "idle"}
                raise SubtitleError("无法启动后台任务，请稍后再试。") from exc
            return self.snapshot()

    def _run(self, plugin, targets):
        status, message = "done", ""
        try:
            library = plugin.emby()
            library.invalidate()
            index = None
            rows = {}
            seen = set()
            for number, item_id, media_id, source_id in targets:
                if self.stop.is_set():
                    break
                # 使用媒体库的缓存周期。索引更新后重建映射，不为每个文件请求全库。
                latest = library.index()
                if library.index_stale or not latest:
                    raise SubtitleError("媒体库读取失败或为空，任务已停止。请刷新后重试。")
                if latest is not index:
                    index = latest
                    rows = {(r["number"], r["lib"]["id"]): r for r in emby.library_rows(index)}
                row = rows.get((number, item_id))
                result, reason = "skipped", ""
                if row:
                    annotate(plugin, [row])
                    source = next((s for s in row["lib"]["versions"]
                                   if (s["itemId"], s["sourceId"]) == (media_id, source_id)), None)
                    if source and source["canFetch"] and not source["subtitles"] and source["path"] not in seen:
                        if seen and self.stop.wait(self.gap):
                            break
                        if self.stop.is_set():
                            break
                        seen.add(source["path"])
                        with self.lock:
                            self.state["current"] = number
                        try:
                            fetch(plugin, number, source, stopped=self.stop)
                            result = "saved"
                        except InterruptedError:
                            if self.stop.is_set():
                                break
                            result, reason = "failed", "文件操作中断"
                        except NoMatch:
                            result, reason = "missing", "没有匹配字幕"
                        except SubtitleError as exc:
                            result, reason = "failed", str(exc)[:160]
                        except Exception as exc:
                            logger.warning(f"AVHelper 批量补字幕失败：{type(exc).__name__}")
                            result, reason = "failed", "请检查字幕源及目录权限"
                with self.lock:
                    self.state["done"] += 1
                    self.state[result] += 1
                    self.state["current"] = ""
                    if reason:
                        self.state["issues"] = [*self.state["issues"][-19:], f"{number} · {reason}"]
        except SubtitleError as exc:
            status, message = "error", str(exc)
        except Exception as exc:
            logger.warning(f"AVHelper 批量补字幕中断：{type(exc).__name__}")
            status, message = "error", "无法核对媒体库，请刷新后重试。"
        finally:
            with self.lock:
                self.state.update(status="stopped" if self.stop.is_set() else status, current="", message=message)
