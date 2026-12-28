"""候选种子打分：逐项可解释，数值与交互演示原型完全一致（执行方案 §6.5）。

打分只依赖种子标题/站点/做种数等已有字段，不请求网络；`cnsub` 与 `uncensored` 由标题正则判定，
正则先在真实站点种名上验证过（中字/中文/chs/简体/gb、无码/破解/uncensored/leak/流出）。
"""

import re
from typing import Any, Dict, List, Optional

from . import versioning

# 标题特征正则（执行方案 §6.5 指定的特征，并按方案要求"先在真实种名上调好再上线"）
# 注意：chs/gb 必须加词边界——裸 `gb` 会命中 `GBR`（英国区码），把普通种子误判成有中字。
_CNSUB_RE = re.compile(r"中字|中文|简体|\bchs\b|\bgb\b", re.IGNORECASE)
VERSION_FILTERS = {"uncensored": "仅破解/无码", "ai": "仅 AI 破解"}
_RES_2160_RE = re.compile(r"2160p|4k|uhd", re.IGNORECASE)
_RES_1080_RE = re.compile(r"1080p|fhd", re.IGNORECASE)
_RES_720_RE = re.compile(r"720p", re.IGNORECASE)
_H265_RE = re.compile(r"h\.?265|x265|hevc", re.IGNORECASE)
_H264_RE = re.compile(r"h\.?264|x264|avc", re.IGNORECASE)
_GROUP_RE = re.compile(r"-\[?([A-Za-z0-9@._-]{2,20})\]?\s*$")


def detect_resolution(title: str) -> str:
    """从种名判定分辨率，返回 2160p/1080p/720p 或空串。"""
    text = title or ""
    if _RES_2160_RE.search(text):
        return "2160p"
    if _RES_1080_RE.search(text):
        return "1080p"
    if _RES_720_RE.search(text):
        return "720p"
    return ""


def detect_cnsub(title: str) -> bool:
    """从种名判定是否带中文字幕。"""
    return bool(_CNSUB_RE.search(title or ""))


def detect_uncensored(title: str) -> bool:
    """从种名判定是否无码/破解版。"""
    return versioning.identify(title or "")["uncensored"]


def detect_ai_uncensored(title: str) -> bool:
    """从种名判定是否 AI 破解（`-LTX` / `-LXT` 模型破解）。"""
    return versioning.identify(title or "")["crackType"] == "ai"


def detect_codec(title: str) -> str:
    """从种名判定编码，未知时返回空串。"""
    text = title or ""
    if _H265_RE.search(text):
        return "H265"
    if _H264_RE.search(text):
        return "H264"
    return ""


def detect_group(title: str) -> str:
    """从种名尾部解析发布组，解析不到返回空串。"""
    match = _GROUP_RE.search((title or "").strip())
    return match.group(1) if match else ""


def publisher_label(cand: Dict[str, Any]) -> str:
    """拼「发布源」文案：站点（+ 发布组）。

    种名里解析不出发布组时旧版会兜底成「<站点> 发布」，再叠上模板自带的「 发布」就变成
    「馒头 / 馒头 发布 发布」；这里把与站点同名的兜底组去掉，只留站点，历史数据也一并纠正。
    """
    site = str(cand.get("site") or "").strip()
    group = str(cand.get("group") or "").strip()
    if group and group.replace(" ", "") in (site, site + "发布"):
        group = ""
    if not group:
        return site or "未知来源"
    if group.endswith("发布"):            # 「BT 匿名发布」这类整句，别再补一个「发布」
        return f"{site} / {group}" if site else group
    return f"{site} / {group} 发布" if site else f"{group} 发布"


def human_size(size_bytes: Any) -> str:
    """字节数转人类可读大小。"""
    try:
        value = float(size_bytes or 0)
    except (TypeError, ValueError):
        return "—"
    if value <= 0:
        return "—"
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if value < 1024 or unit == "TB":
            return f"{value:.1f} {unit}" if unit in ("GB", "TB") else f"{value:.0f} {unit}"
        value /= 1024
    return "—"


def candidate_from_torrent(torrent: Any, pref_sites: Optional[List[str]] = None, *,
                           version: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """把一条搜索结果（宿主 TorrentInfo 或站点适配层返回的 dict）转成统一候选结构。

    站点适配层能给出权威元数据时（馒头成人区带 `standard`/`hasChineseSubtitle` 等），
    优先用 `*_hint` 字段；没有提示的站点退回种名/副标题正则。
    """
    title = str(_get(torrent, "title"))
    description = str(_get(torrent, "description"))
    site = str(_get(torrent, "site_name"))
    res = str(_get(torrent, "res_hint", "")) or detect_resolution(title)
    codec = str(_get(torrent, "codec_hint", "")) or detect_codec(title) or "—"
    if version is not None:
        cnsub = version["subtitle"] == "yes"
    else:
        cnsub = bool(_get(torrent, "cnsub_hint", False)) or detect_cnsub(title) or detect_cnsub(description)
        version = versioning.identify(f"{title} {description}",
                                      ai_hint=_get(torrent, "ai_uncensored_hint", False),
                                      uncensored_hint=_get(torrent, "uncensored_hint", False))
    uncensored = version["uncensored"]
    ai_uncensored = version["crackType"] == "ai"
    try:
        seeders = int(_get(torrent, "seeders", 0) or 0)
    except (TypeError, ValueError):
        seeders = 0
    try:
        dvf = _get(torrent, "downloadvolumefactor", None)
        free = dvf is not None and float(dvf) == 0
    except (TypeError, ValueError):
        free = False
    # AI 破解本身就是广义无码，`spec` 只写更具体的那一条（两个都写等于同一件事说两遍）
    if ai_uncensored:
        spec = f"{res or '未知'} / {codec} / AI破解"
    else:
        spec = f"{res or '未知'} / {codec}" + (" / 无码" if uncensored else "")
    return {
        "src": "PT",
        "site": site,
        "spec": spec,
        "cnsub": cnsub,
        "uncensored": uncensored,
        "aiUncensored": ai_uncensored,
        # 促销展示文本（`FREE` / `50%` / `30%`）：站点适配层给就原样用，没有则空串
        "discountLabel": str(_get(torrent, "discount_label", "") or ""),
        "size": human_size(_get(torrent, "size", 0)),
        "seeders": seeders,
        "free": free,
        "res": res,
        "pref": bool(pref_sites) and site in (pref_sites or []),
        "group": detect_group(title),
        "title": title,
        # 副标题（0.6.3 加）：馒头 `smallDescr` / 肉丝 `subtitle` / MP 索引器的 `description`
        # 都是站点发布者自己填的那一行。**任务页候选行下面显示的就是它**（原来是种子原名）：
        # 同一部片在同一站的多条记录，种名往往一字不差（实测 SONE-565 在馒头 10 条里 6 条同名），
        # 真正区分它们的是副标题（「S1美女20周年纪念版 4k x265 简体中文软字幕 + 演员清单」）。
        "sub": str(description or "").strip(),
        # 发布时间（原始格式，界面只截到日期）：老片的重发/新种靠它区分先后
        "pubdate": str(_get(torrent, "pubdate")).strip(),
        "score": 0,
        "pass": True,
        "breakdown": "",
        "picked": False,
    }


def _get(row: Any, key: str, default: Any = "") -> Any:
    """同时兼容 dict 与宿主对象（TorrentInfo）的取字段写法。"""
    if isinstance(row, dict):
        value = row.get(key)
    else:
        value = getattr(row, key, None)
    return default if value is None else value


def candidate_from_magnet(magnet: Dict[str, Any], pref_sites: Optional[List[str]] = None) -> Dict[str, Any]:
    """把 javdb 磁力记录转成 BT 兜底候选。

    注意：javdb 磁力记录的 `size` 单位是 **MB**（实测 7895 ≈ 7.9GB），不是字节，
    直接按字节格式化会得到荒唐的“8 KB”。
    """
    title = str(magnet.get("name") or "")
    version = versioning.identify(title, uncensored_hint=magnet.get("uncensored"))
    uncensored = version["uncensored"]
    ai_uncensored = version["crackType"] == "ai"
    res = detect_resolution(title) or "1080p"
    if ai_uncensored:
        spec = f"{res} / {detect_codec(title) or 'H264'} / AI破解"
    else:
        spec = f"{res} / {detect_codec(title) or 'H264'}" + (" / 无码" if uncensored else "")
    try:
        size_mb = float(magnet.get("size") or 0)
    except (TypeError, ValueError):
        size_mb = 0.0
    return {
        "src": "BT",
        "site": "BT 公网",
        "spec": spec,
        "cnsub": bool(magnet.get("cnsub")) or detect_cnsub(title),
        "uncensored": uncensored,
        "aiUncensored": ai_uncensored,
        "discountLabel": "",
        "size": human_size(size_mb * 1024 * 1024) if size_mb else "—",
        "seeders": int(magnet.get("seeders") or 0),
        "free": True,
        "res": res,
        "pref": False,
        "group": "BT 匿名发布",
        "title": title,
        # BT 兜底没有「发布页」，也没有站点填的副标题/发布时间：两个字段留空，
        # 界面据此不画原帖链接与副标题行（不要编造）
        "sub": "",
        "pubdate": "",
        "hash": str(magnet.get("hash") or ""),
        "score": 0,
        "pass": True,
        "breakdown": "",
        "picked": False,
    }


def candidate_from_external_bt(item: Dict[str, Any], source_name: str,
                               source_priority: int = 0, source_id: str = "") -> Dict[str, Any]:
    """把外部 BT / 资源库源（`btsources.map_json_item()` / `parse_torznab()`）的记录转成候选。

    与 `candidate_from_magnet()` 的区别：

    * `site` 是**源名称**（如 `Jackett` / `AVDB API`），`sourceType="external_bt"` 与
      `sourcePriority` 一起交给 `rank_candidates()` 做多源优先级排序；
    * `_enclosure` 可能是磁力也可能是直链 `.torrent`（`SiteSearcher.resolve()` 两种都能处理）；
    * `source_id` 是外部源在 `kv:bt_sources` 里的稳定 id，只落在 `_source_id` 这个服务端字段上：
      下载**受保护**的 `.torrent` 直链时靠它找回该源的请求头（密钥不进候选的公开载荷）；
    * `size` 已经是**字节数**（`btsources.size_bytes_of()` 归一好的），不会把 MB 当成字节。
    """
    row = item if isinstance(item, dict) else {}
    title = str(row.get("title") or "")
    version = versioning.identify(title, uncensored_hint=row.get("uncensored"))
    uncensored = version["uncensored"]
    ai_uncensored = version["crackType"] == "ai"
    res = detect_resolution(title) or "1080p"
    codec = detect_codec(title) or "H264"
    if ai_uncensored:
        spec = f"{res} / {codec} / AI破解"
    else:
        spec = f"{res} / {codec}" + (" / 无码" if uncensored else "")
    digest = str(row.get("hash") or "")
    enclosure = str(row.get("_enclosure") or "")
    if not enclosure and digest:
        enclosure = f"magnet:?xt=urn:btih:{digest}"
    try:
        seeders = int(row.get("seeders") or 0)
    except (TypeError, ValueError):
        seeders = 0
    try:
        size_value = int(row.get("size") or 0)
    except (TypeError, ValueError):
        size_value = 0
    return {
        "src": "BT",
        "site": str(source_name or "外部 BT"),
        "sourceType": "external_bt",
        "sourcePriority": int(source_priority or 0),
        "spec": spec,
        "cnsub": bool(row.get("cnsub")) or detect_cnsub(title),
        "uncensored": uncensored,
        "aiUncensored": ai_uncensored,
        "discountLabel": "",
        "size": human_size(size_value) if size_value else "—",
        "seeders": seeders,
        "free": True,
        "res": res,
        "pref": False,
        "group": detect_group(title),
        "title": title,
        "sub": "",
        "pubdate": str(row.get("pubdate") or "").strip(),
        "hash": digest,
        "score": 0,
        "pass": True,
        "breakdown": "",
        "picked": False,
        # 下载与详情展示用（`_enclosure` / `_source_id` 会被 `public_tasks()` 剥掉，只留在服务端）
        "_enclosure": enclosure,
        "_page_url": str(row.get("page_url") or ""),
        "_site_name": "",
        "_source_id": str(source_id or ""),
    }


def matches_version(cand: Dict[str, Any], rule: Dict[str, Any]) -> bool:
    """试算和重查也会读取历史候选，需重新核对标题中的否定或冲突标记。"""
    mode = rule.get("versionFilter")
    if mode not in VERSION_FILTERS:
        return True
    evidence = versioning.identify(f"{cand.get('title') or ''} {cand.get('sub') or ''}",
                                   ai_hint=cand.get("aiUncensored") is True,
                                   uncensored_hint=cand.get("uncensored") is True)
    return evidence["crackType"] == "ai" if mode == "ai" else evidence["uncensored"]


def score_candidate(cand: Dict[str, Any], rule: Dict[str, Any]) -> Dict[str, Any]:
    """按订阅规则给单个候选打 0-100 分并生成明细（数值取演示原型口径）。"""
    score = 0
    passed = True
    why: List[str] = []

    # 分辨率策略（规则里的 `res`）**参与打分**：'1080p' 优先 / '2160p' 4K 优先 / 'only4k' 仅 4K。
    # 2026-10-13 修：此前这里从不读 `rule['res']`，于是「4K 优先」与「1080P 优先」打分一模一样
    # （1080P 恒 +30、4K 恒 +16），「仅 4K」也不排除 1080P —— 选项摆着却不起作用。
    strategy = str(rule.get("res") or "1080p")
    res = cand.get("res") or ""
    if strategy == "only4k":
        if res == "2160p":
            score += 30
            why.append("4K +30（仅 4K）")
        else:
            passed = False
            why.append(f"{res or '未知'} ✗（仅 4K）")
    elif strategy == "2160p":
        if res == "2160p":
            score += 30
            why.append("4K +30（4K 优先）")
        elif res == "1080p":
            score += 16
            why.append("1080P 次选 +16")
        else:
            score += 5
            why.append(f"{res or '未知'} +5")
    elif res == "1080p":
        score += 30
        why.append("1080P +30")
    elif res == "2160p":
        # 「允许 4K 择优」只在这个策略下有意义（1080P 没有好种时才升级 4K）
        if rule.get("allow4k"):
            score += 16
            why.append("4K 择优 +16")
        else:
            why.append("4K 未开择优 +0")
    else:
        score += 5
        why.append(f"{res or '未知'} +5")

    if not matches_version(cand, rule):
        passed = False
        why.append(f"版本不符 ✗（{VERSION_FILTERS[rule['versionFilter']]}）")

    if cand.get("cnsub"):
        score += 32
        why.append("中字 +32")
    elif rule.get("mustCnsub"):
        passed = False
        why.append("缺中字 ✗")

    # AI 破解与「无码/破解」互斥取一：AI 破解本身就是广义无码，两项都加会让同一条资源
    # 比普通无码高出 30 分，规则里的其他权重全部失去意义。
    if cand.get("aiUncensored") and rule.get("preferAiUncensored", True):
        score += 16
        why.append("AI破解 +16")
    elif cand.get("uncensored") and rule.get("preferUncensored"):
        score += 14
        why.append("破解 +14")

    if cand.get("src") == "PT":
        score += 8
        why.append("PT 源 +8")
    else:
        score -= 6
        why.append("BT 兜底 -6")

    if cand.get("pref"):
        score += 10
        why.append("优先站 +10")

    seeders = int(cand.get("seeders") or 0)
    min_seeders = int(rule.get("minSeeders") or 0)
    if cand.get("src") == "BT" and seeders <= 0:
        # BT 磁力不提供做种数，按“未知”处理，不能因此淘汰（否则兜底永远不成立）
        why.append("做种未知（BT 磁力）")
    elif seeders < min_seeders:
        passed = False
        why.append(f"做种{seeders} ✗")
    elif seeders >= 50:
        score += 10
        why.append(f"做种{seeders} +10")
    elif seeders >= 10:
        score += 6
        why.append(f"做种{seeders} +6")
    else:
        score += 2
        why.append(f"做种{seeders} +2")

    if cand.get("free"):
        score += 3
        why.append("免费 +3")

    cand["score"] = max(0, min(100, score))
    cand["pass"] = passed
    cand["breakdown"] = " · ".join(why)
    return cand


def _prefer_pt(rule: Dict[str, Any]) -> bool:
    """`preferPtOverBt` 归一（缺键/非法值 = 开启，与 `DEFAULT_RULE` 同口径）。"""
    value = rule.get("preferPtOverBt")
    if value is None:
        return True
    if isinstance(value, bool):
        return value
    text = str(value).strip().lower()
    if text in ("false", "0", "off", "no", "none"):
        return False
    if text in ("true", "1", "on", "yes"):
        return True
    return True


def _res_tier(rule: Dict[str, Any], res: str) -> int:
    """排序用的分辨率档（数字越小档位越高），口径与 `score_candidate` 一致。

    策略首选档 > 次选档 > 其余。`only4k` 下非 4K 候选已被 `passed=False` 排除，
    剩下的候选全在同一档，不重复判定。1080p 策略下 4K 只有开了 `allow4k` 才成次选档：
    与打分口径一致（`allow4k` 关时 4K 加 0 分、720P/未知 +5 分），4K 与 720P 之间的
    先后仍交给分数决定。
    """
    strategy = str(rule.get("res") or "1080p")
    if strategy == "only4k":
        return 0
    if strategy == "2160p":
        if res == "2160p":
            return 0
        if res == "1080p":
            return 1
        return 2
    if res == "1080p":
        return 0
    if res == "2160p" and rule.get("allow4k"):
        return 1
    return 2


def _version_tier(cand: Dict[str, Any], rule: Dict[str, Any]) -> int:
    """排序用的版本档（数字越小档位越高）：AI 破解 > 无码/破解 > 普通。

    镜像 `score_candidate` 的 `if ai... elif uncensored...` 口径：`preferAiUncensored`
    关掉时 AI 破解候选落到无码档、按 `preferUncensored` 判定（默认关）；两个开关都关时
    所有候选同档，排序退回没有版本档时的口径（可回退）。
    """
    if cand.get("aiUncensored") and rule.get("preferAiUncensored", True):
        return 0
    if cand.get("uncensored") and rule.get("preferUncensored"):
        return 1
    return 2


def rank_candidates(cands: List[Dict[str, Any]], rule: Dict[str, Any]) -> List[Dict[str, Any]]:
    """给全部候选打分并排序：通过优先，其次分辨率档、PT/BT 与源优先级、版本档
    （AI 破解 / 无码）与分数，首个通过的标记为推荐。

    排序口径（v1.1.0 阶段三，Issue #5；「优先」开关的硬优先档）：

    * 合格（`pass`）永远排在前面；
    * **分辨率档**：由 `rule.res` 与候选 `res` 决定，口径与打分一致（策略首选档 >
      次选档 > 其余），保证「4K 优先」不被 AI 破解层压过；
    * **PT/BT 与源优先级**（仅 `rule.preferPtOverBt` 开，默认开）：同分辨率档内
      **PT 先于 BT**，外部 BT 源之间按 `sourcePriority` 升序；这一层在版本档之前，
      所以 PT 普通种压过 BT 的 AI 破解磁力。关掉它则该层不生效，同分辨率档内改按
      版本档 → 分数 → 外部源优先级混排；
    * **版本档**：`preferAiUncensored` 开启时，AI 破解候选排在同分辨率同 PT/BT 档内
      所有非 AI 破解候选之前；`preferUncensored` 同层次之（AI 破解档高于无码/破解档），
      两个开关都关时该层全等；
    * 最后按匹配分降序（相同时 PT 略优）。

    分数本身不动：`score_candidate` 仍是 0-100 的可解释明细，档位只加在排序上，
    界面展示的匹配分不会因此跳变。

    `btMode`（`fallback` / `always`）不参与排序 —— 它只决定“要不要去查外部 BT 源”，
    那是 `TaskEngine.search_candidates()` 的事。
    """
    for cand in cands:
        score_candidate(cand, rule)
    prefer_pt = _prefer_pt(rule)

    def sort_key(cand: Dict[str, Any]):
        passed = 0 if cand.get("pass") else 1
        res_tier = _res_tier(rule, str(cand.get("res") or ""))
        ver_tier = _version_tier(cand, rule)
        score = -int(cand.get("score") or 0)
        try:
            priority = int(cand.get("sourcePriority") or 0)
        except (TypeError, ValueError):
            priority = 0
        is_pt = cand.get("src") == "PT"
        if prefer_pt:
            if is_pt:
                return (passed, res_tier, 0, 0, ver_tier, score, 0)
            return (passed, res_tier, 1, priority, ver_tier, score, 0)
        return (passed, res_tier, ver_tier, score, priority, 0 if is_pt else 1)

    cands.sort(key=sort_key)
    for cand in cands:
        cand["picked"] = False
    for cand in cands:
        if cand.get("pass"):
            cand["picked"] = True
            break
    return cands


def explain(task_cands: List[Dict[str, Any]], rule: Dict[str, Any]) -> str:
    """生成“为什么选它”的一句话说明（对应演示页脚文案）。"""
    best = next((c for c in task_cands if c.get("pass")), None)
    res_label = {"1080p": "1080P 优先", "2160p": "4K 优先", "only4k": "仅 4K"}.get(
        str(rule.get("res") or "1080p"), "1080P 优先"
    )
    rule_text = f"规则「{res_label}"
    if rule.get("mustCnsub"):
        rule_text += " / 必须中字"
    if rule.get("versionFilter") in VERSION_FILTERS:
        rule_text += " / " + VERSION_FILTERS[rule["versionFilter"]]
    if rule.get("preferAiUncensored") and rule.get("versionFilter") != "ai":
        rule_text += " / AI破解优先"
    if rule.get("preferUncensored"):
        rule_text += " / 破解优先"
    rule_text += f" / 做种≥{int(rule.get('minSeeders') or 0)}」逐项打分；"
    if not best:
        return rule_text + "没有候选满足规则 → 不自动下载，等你自己判断"
    return (
        f"{rule_text}推荐 {best.get('src')} {best.get('site')} {best.get('spec')}。"
        f"明细：{best.get('breakdown')}"
    )
