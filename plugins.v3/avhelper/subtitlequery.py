"""Search input and optional exact AV number matching for subtitle providers."""

import re

from .emby import parse_av_number


def parse_query(value: str) -> tuple[str, re.Pattern | None]:
    text = value.strip()
    if not text or len(text) > 120 or not text.isprintable():
        raise ValueError("请输入 1 到 120 个可显示字符作为番号或关键词。")
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9 _-]{1,39}", text):
        return text, None
    compact = re.fullmatch(r"([A-Za-z]{2,16})([0-9]{1,8})", text)
    parsed = parse_av_number("-".join(compact.groups()) if compact else text)
    if not parsed.matched or not re.fullmatch(r"[A-Z0-9]+(?:-[A-Z0-9]+)*", parsed.display_number):
        return text, None
    return parsed.display_number, number_matcher(parsed.display_number)


def number_matcher(number: str) -> re.Pattern:
    parts = number.split("-")
    if parts[-1].isdigit() and not parts[0].isdigit():
        parts[-1] = r"0*" + (parts[-1].lstrip("0") or "0")
    token = r"[-_ ]*".join(parts)
    return re.compile(rf"(?<![A-Za-z0-9]){token}(?![0-9])", re.I)
