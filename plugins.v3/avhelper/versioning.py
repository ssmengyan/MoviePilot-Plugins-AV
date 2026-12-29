"""单个媒体源或 PT 资源的版本证据与比较。缺少标记不能证明不存在该特征。"""

from __future__ import annotations

import re

_AI = re.compile(r"(?<![A-Za-z0-9])(?:LTX|LXT|AICRACK)(?![A-Za-z0-9])|(?<![A-Za-z])AI[-_ ]*(?:模型)?破解", re.I)
_NOT_AI = re.compile(r"(?:非|不[是含]|无|未(?:使用)?)\s*(?:AI|LTX|LXT)[-_ ]*(?:模型)?(?:破解)?", re.I)
_ORIGINAL = re.compile(r"(?:未|无|非|没有|不是|不含)\s*破解|原版未处理|原版|(?:非|不是)\s*[无無][码碼]|\bnot\s+uncensored\b", re.I)
_STANDARD = re.compile(r"(?:普通|常规|传统|手工)破解")
_UNCENSORED = re.compile(r"无码|無碼|流出|破解|uncensored|leak", re.I)
_NO_CN = re.compile(r"(?:无|無|非|没有|不含|未带|不带)\s*(?:中文字幕|中字|中文|字幕)")
_CN = re.compile(r"中字|中文|软中|简体|(?<![a-z0-9])chs(?![a-z0-9])|\bgb\b", re.I)
_CAPACITY = re.compile(r"\d+(?:\.\d+)?\s*gb\b", re.I)
_UC_SUFFIX = re.compile(r"(?:^|[-_\s])UC(?![A-Za-z0-9])", re.I)
_C_SUFFIX = re.compile(r"(?:^|[-_\s])C(?![A-Za-z0-9])", re.I)
_QUALITY = {"720p": 1, "hd": 1, "1080p": 2, "fhd": 2, "4k": 3, "2160p": 3, "uhd": 3, "8k": 4}
_LABELS = ("", "720P", "1080P", "4K", "8K")


def identify(text: str, *, local=False, ai_hint=False, cn_hint=False, uncensored_hint=False) -> dict:
    """先移除否定短语再寻找独立的正向证据，冲突时不参与肯定筛选。"""
    cleaned, not_ai = _NOT_AI.subn(" ", text)
    cleaned, original = _ORIGINAL.subn(" ", cleaned)
    ai = bool(_AI.search(cleaned) or ai_hint)
    standard = bool(_STANDARD.search(cleaned))
    if (ai and (not_ai or original or standard)) or (standard and original):
        crack = "conflict"
    elif ai:
        crack = "ai"
    elif standard:
        crack = "standard"
    elif original:
        crack = "original"
    else:
        crack = "unknown"

    cleaned, no_cn = _NO_CN.subn(" ", cleaned)
    uc = local and bool(_UC_SUFFIX.search(cleaned))
    cn = cn_hint or uc or (local and _C_SUFFIX.search(cleaned)) or _CN.search(_CAPACITY.sub(" ", cleaned))
    subtitle = ("conflict" if no_cn else "yes") if cn else ("no" if no_cn else "unknown")
    broad = uc or _UNCENSORED.search(cleaned) or (uncensored_hint and not not_ai and not original)
    return {
        "crackType": crack,
        "subtitle": subtitle,
        "uncensored": crack in ("ai", "standard") or (crack == "unknown" and bool(broad)),
    }


def subtitle_in_title(title: str) -> bool:
    title = re.sub(r"字幕[区區]\s*[含有]\s*(?:中文字幕|中字)", " ", title)
    return identify(title, local=True)["subtitle"] == "yes"


def _axes(row: dict) -> tuple[int, str, str]:
    # 旧记录只有布尔值，False 同时包含未识别的情况。
    evidence = row.get("version") or {}
    return (
        _QUALITY.get(str(row.get("res") or "").strip().lower(), 0),
        evidence.get("crackType", "ai" if row.get("aiUncensored") else "unknown"),
        evidence.get("subtitle", "yes" if row.get("cnsub") else "unknown"),
    )


def summary(rows: list[dict]) -> str:
    """多版本逐条列出，避免把不同文件的特征组成一个虚构版本。"""
    labels = []
    for row in rows:
        res, crack, cn = _axes(row)
        parts = [_LABELS[res]] if res else []
        if crack in ("ai", "standard", "original"):
            parts.append({"ai": "AI破解", "standard": "普通破解", "original": "原版"}[crack])
        elif row.get("uncensored"):
            parts.append("破解")
        if cn == "yes":
            parts.append("中字")
        if "conflict" in (crack, cn):
            parts.append("标记冲突")
        labels.append(" · ".join(parts))
    if len(labels) < 2:
        return labels[0] if labels else ""
    return " / ".join(label or "版本未知" for label in labels)


def _result(kind: str, label: str, reason: str = "", gains=()) -> dict:
    return {"kind": kind, "label": label, "reasons": [reason] if reason else [], "gains": list(gains)}


def compare(entry: dict | None, candidate: dict) -> dict:
    """逐文件比较。只显示相对所有现有版本均成立的提升。"""
    if not entry:
        return _result("none", "")
    rows = entry.get("versions")
    if not isinstance(rows, list) or not rows or entry.get("incomplete") or any(
            not isinstance(row, dict) for row in rows):
        return _result("unknown", "版本待核实", "库内版本信息不完整")
    new = _axes(candidate)
    common = {"resolution", "ai", "subtitle"}
    uncertain = tradeoff = False
    for row in rows:
        old = _axes(row)
        if not old[0] or not new[0] or "conflict" in old + new:
            uncertain = True
            continue
        if old == new and old[1] != "unknown":
            return _result("same", "已有同规版")
        gains = set()
        loss = new[0] < old[0]
        if new[0] > old[0]:
            gains.add("resolution")
        if "unknown" in (old[1], new[1]):
            uncertain = True
        elif new[1] != old[1]:
            if new[1] == "ai":
                gains.add("ai")
            else:
                loss = True
        if new[2] != old[2]:
            if "unknown" in (old[2], new[2]):
                uncertain = True
            elif new[2] == "yes":
                gains.add("subtitle")
            else:
                loss = True
        tradeoff |= loss
        common &= gains
    if uncertain:
        return _result("unknown", "版本待核实", "版本标记缺失或相互冲突")
    if tradeoff:
        return _result("tradeoff", "查看版本", "本地版本在部分规格上占优或类型不同")
    if not common:
        return _result("tradeoff", "查看版本", "本地各版本已有不同规格")
    parts = []
    if "resolution" in common:
        parts.append("升级 " + _LABELS[new[0]])
    if "ai" in common:
        parts.append("AI破解" if parts else "升级 AI破解")
    if "subtitle" in common:
        parts.append("补中字")
    return _result("better", "·".join(parts), gains=sorted(common))
