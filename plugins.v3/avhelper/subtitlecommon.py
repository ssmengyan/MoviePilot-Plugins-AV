"""Shared subtitle metadata and file handling for tracker and JSON sources."""

import base64
import re
from datetime import datetime
from email.message import Message
from pathlib import PurePosixPath
from urllib.parse import unquote, urlsplit

MAX_DOWNLOAD = 16 * 1024 * 1024
LANGUAGE_CODES = {
    "zh-CN": ("zh-cn", "zh-hans", "chs", "sc", "简体中文", "简体", "简中", "简"),
    "zh-TW": ("zh-tw", "zh-hant", "cht", "tc", "繁體中文", "繁体中文", "繁體", "繁体", "繁中", "繁"),
    "zh": ("zh", "zho", "chi", "cn", "chinese", "中文"),
    "en": ("en", "eng", "english", "英文", "英语"),
    "ja": ("ja", "jpn", "japanese", "日文", "日语"),
    "ko": ("ko", "kor", "korean", "韩文", "韓文", "韩语"),
}
FILE_TYPES = {".srt", ".ass", ".ssa", ".vtt", ".sub", ".smi", ".sup", ".idx"}
ARCHIVES = {".zip": (b"PK\x03\x04",), ".rar": (b"Rar!\x1a\x07",), ".7z": (b"7z\xbc\xaf\x27\x1c",)}


class SubtitleError(ValueError):
    """A search or download problem safe to display in the plugin."""


def language_code(value) -> str:
    text = str(value or "").strip().lower().replace("_", "-")
    for code, aliases in LANGUAGE_CODES.items():
        if text in aliases:
            return code
    tag = re.fullmatch(r"(en|ja|ko|zh)(?:-([a-z]{4}))?(?:-([a-z]{2}|[0-9]{3}))?", text)
    if not tag:
        return "und"
    primary, script, region = tag.groups()
    if primary != "zh":
        return primary
    if script:
        return {"hans": "zh-CN", "hant": "zh-TW"}.get(script, "zh")
    if region in ("cn", "sg"):
        return "zh-CN"
    if region in ("tw", "hk", "mo"):
        return "zh-TW"
    return "zh"


def language_allowed(code: str, languages: list[str]) -> bool:
    return not languages or code in languages or (code == "zh" and any(
        language in languages for language in ("zh-CN", "zh-TW")
    ))


def upload_time(value) -> str:
    text = str(value or "").strip()
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?", text):
        return ""
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        return datetime.fromisoformat(text).isoformat(sep=" ")
    except ValueError:
        return ""


def subtitle_filename(filename: str, disposition: str, url: str, title: str, content: bytes) -> str:
    message = Message()
    message["Content-Disposition"] = disposition
    response_names = (message.get_filename() or "", unquote(urlsplit(url).path.rsplit("/", 1)[-1]))
    archive = next((ext for ext, magic in ARCHIVES.items() if content.startswith(magic)), "")
    names = (*response_names, filename) if archive else (filename, *response_names)
    for candidate in names:
        name = PurePosixPath(candidate.replace("\\", "/")).name
        suffix = PurePosixPath(name).suffix.lower()
        if archive and suffix == archive:
            break
        if not archive and (suffix in FILE_TYPES or suffix in ARCHIVES):
            break
    else:
        suffix = archive or (".srt" if b"-->" in content else "")
        name = title[:120] + suffix
    sample = content[:512]
    if sample.startswith((b"\xff\xfe", b"\xfe\xff")):
        sample = sample.decode("utf-16", errors="ignore").encode("utf-8")
    markup = sample.lstrip(b"\xef\xbb\xbf \t\r\n").lower()
    microdvd = suffix == ".sub" and re.match(rb"\{\d+\}\{\d*\}[^\r\n]", markup)
    if (not suffix or markup.startswith((b"<!doctype", b"<html", b"<head", b"<body"))
            or markup.startswith(b"{") and not microdvd
            or suffix in ARCHIVES and suffix != archive
            or suffix == ".srt" and b"-->" not in content and "-->".encode("utf-16-le") not in content
            and "-->".encode("utf-16-be") not in content):
        raise SubtitleError("站点没有返回有效的字幕文件。")
    return re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", name)


def browser_file(filename: str, content: bytes) -> dict:
    return {"filename": filename, "content": base64.b64encode(content).decode("ascii")}
