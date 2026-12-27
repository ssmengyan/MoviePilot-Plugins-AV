"""Search input and optional exact AV number matching for subtitle providers."""

import re

from .emby import parse_av_number


def clean_query(value: str) -> str:
    text = value.strip()
    if not text or len(text) > 120 or not text.isprintable():
        raise ValueError("请输入 1 到 120 个可显示字符作为番号或关键词。")
    return text


def movie_number(text: str) -> str:
    # Phrases such as "Studio 54" should keep keyword search semantics.
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_-]{1,39}", text):
        return ""
    compact = re.fullmatch(r"([A-Za-z]{2,16})([0-9]{1,8})", text)
    parsed = parse_av_number("-".join(compact.groups()) if compact else text)
    if not parsed.matched or not re.fullmatch(r"[A-Z0-9]+(?:-[A-Z0-9]+)*", parsed.display_number):
        return ""
    return parsed.display_number


def parse_query(value: str) -> tuple[str, re.Pattern | None]:
    text = clean_query(value)
    number = movie_number(text)
    return text, number_matcher(number) if number else None


def number_matcher(number: str) -> re.Pattern:
    parts = number.split("-")
    if parts[-1].isdigit() and not parts[0].isdigit():
        parts[-1] = r"0*" + (parts[-1].lstrip("0") or "0")
    if parts[:2] == ["FC2", "PPV"]:
        parts[1] = "PPV?"
    token = r"[-_ ]*".join(parts)
    return re.compile(rf"(?<![A-Za-z0-9]){token}(?![0-9])", re.I)
