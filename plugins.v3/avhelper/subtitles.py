"""Configured subtitle providers and their shared search and download contract."""

import asyncio
import re
from concurrent.futures import ThreadPoolExecutor

from . import mpsubtitles, subtitlecat, subtitlejson
from .subtitlecommon import SubtitleError
from .subtitlequery import clean_query, movie_number

PROVIDERS = {"subtitlecat": subtitlecat}
LANGUAGES = {"zh-CN": "简体中文", "zh-TW": "繁体中文", "en": "英语", "ja": "日语", "ko": "韩语"}
DEFAULT_LANGUAGES = ("zh-CN", "zh-TW")


def _selection(value, allowed, default):
    if not isinstance(value, (tuple, list)):
        return list(default)
    return list(dict.fromkeys(item for item in value if isinstance(item, str) and item in allowed))


def settings(config):
    external = config.get("subtitle_external_sources")
    if not isinstance(external, list):
        enabled = _selection(config.get("subtitle_sites"), PROVIDERS, PROVIDERS)
        external = [{"type": key, "enabled": key in enabled} for key in PROVIDERS]
    sources = {}
    for source in external:
        key = source.get("type") if isinstance(source, dict) else None
        if isinstance(key, str) and key not in sources:
            if key in PROVIDERS:
                sources[key] = {"type": key, "enabled": source.get("enabled") is not False}
            elif len(sources) < 24 and (custom := subtitlejson.config(source)):
                sources[key] = custom
    native = config.get("subtitle_mp_sites")
    native = native if isinstance(native, list) else []
    return {
        "sites": [key for key, source in sources.items() if source["enabled"]],
        "externalSources": list(sources.values()),
        "moviePilotSites": list(dict.fromkeys(
            key for key in native if isinstance(key, str) and re.fullmatch(r"mp:[1-9][0-9]*", key)
        )),
        "languages": _selection(config.get("subtitle_languages"), LANGUAGES, DEFAULT_LANGUAGES),
    }


def options(config, *, chain=None):
    native = mpsubtitles.sources(chain)
    external_types = [
        {"id": key, "name": provider.NAME, "url": provider.ORIGIN}
        for key, provider in PROVIDERS.items()
    ]
    native_sites = [
        {"id": key, "name": site["name"], "description": mpsubtitles.source_description(site, chain), "url": ""}
        for key, site in native.items()
    ]
    native_enabled = [key for key in config["moviePilotSites"] if key in native]
    active = config["sites"] + native_enabled
    return {
        "sites": active,
        "languages": config["languages"],
        "siteOptions": [site for site in external_types + [
            {"id": source["type"], "name": source["name"], "url": subtitlejson.origin(source)}
            for source in config.get("externalSources", ()) if "searchUrl" in source
        ] + native_sites if site["id"] in active],
        "moviePilotSiteOptions": native_sites,
        "externalSourceTypes": external_types,
        "languageOptions": [{"id": key, "name": name} for key, name in LANGUAGES.items()],
    }


def search(number, config, *, limiter, requested=None, proxy=""):
    active = config["sites"]
    sites = active if requested is None else _selection(requested, active, ())
    if not sites:
        raise SubtitleError("请选择至少一个已启用的字幕搜索站点。")
    languages = config["languages"] or list(LANGUAGES)
    custom = {item["type"]: item for item in config.get("externalSources", ()) if "searchUrl" in item}

    def search_site(site):
        provider = PROVIDERS.get(site)
        name = provider.NAME if provider else custom[site]["name"]
        try:
            found = (provider.search(number, proxy=proxy, languages=languages, limiter=limiter) if provider else
                     subtitlejson.search(number, custom[site], config["languages"]))
        except SubtitleError as exc:
            return {"site": site, "name": name, "error": str(exc)}
        return _site_result(site, name, found)

    with ThreadPoolExecutor(max_workers=min(3, len(sites))) as executor:
        results = list(executor.map(search_site, sites))
    return _combine(results)


def _site_result(site, name, result):
    scan = result.get("scan")
    return {
        **result,
        "candidates": [
            {**candidate, "site": site, "siteName": name}
            for candidate in result["candidates"]
            if candidate["languages"] or candidate.get("unavailable")
        ],
        "scans": [{**scan, "site": site, "siteName": name}] if scan else [],
    }


def continue_search(site, cursor, config, *, limiter, proxy=""):
    provider = PROVIDERS.get(site) if isinstance(site, str) and site in config["sites"] else None
    continuation = getattr(provider, "continue_search", None)
    if not continuation or not isinstance(cursor, str) or not cursor:
        raise SubtitleError("该站点无法继续检查，请重新搜索。")
    languages = config["languages"] or list(LANGUAGES)
    result = continuation(cursor, proxy=proxy, languages=languages, limiter=limiter)
    return _combine([_site_result(site, provider.NAME, result)])


def _combine(results):
    successes = [result for result in results if "error" not in result]
    errors = [result for result in results if "error" in result]
    if not successes:
        raise SubtitleError("；".join(error["error"] for error in errors))
    return {
        "number": successes[0]["number"],
        "candidates": [candidate for result in successes for candidate in result["candidates"]],
        "truncated": any(result["truncated"] for result in successes),
        "scans": [scan for result in successes for scan in result.get("scans", [])],
        "errors": errors + [error for result in successes for error in result.get("errors", [])],
    }


async def search_all(number, config, *, limiter, requested=None, proxy="", chain=None):
    try:
        number = clean_query(number)
    except ValueError as exc:
        raise SubtitleError(str(exc)) from exc
    enabled_native = config["moviePilotSites"]
    native = await asyncio.to_thread(mpsubtitles.sources, chain) if enabled_native else {}
    native = {key: native[key] for key in enabled_native if key in native}
    active = config["sites"] + list(native)
    selection = active if requested is None else _selection(requested, active, ())
    external = [key for key in selection if key in config["sites"]]
    native = {key: native[key] for key in selection if key in native}
    jobs = []
    if external:
        jobs.append(_search_group(
            "external", "外部字幕源",
            asyncio.to_thread(search, number, config, requested=external, proxy=proxy, limiter=limiter),
        ))
    if native:
        jobs.append(_search_group(
            "moviepilot", "MoviePilot 字幕站点",
            mpsubtitles.search(number, native, config["languages"], chain=chain, limiter=limiter),
        ))
    if not jobs:
        raise SubtitleError("请选择至少一个已启用的字幕搜索站点。")
    movie = movie_number(number)
    return {**_combine(await asyncio.gather(*jobs)), "isNumber": bool(movie), "movieNumber": movie}


async def _search_group(site, name, job):
    try:
        return await job
    except SubtitleError as exc:
        return {"site": site, "name": name, "error": str(exc)}


def download(site, path, config, *, limiter, proxy="", chain=None):
    if isinstance(site, str) and site in config.get("moviePilotSites", ()):
        return mpsubtitles.download(site, path, mpsubtitles.sources(chain))
    if not isinstance(site, str) or site not in config["sites"]:
        raise SubtitleError("字幕站点未启用或不受支持。")
    provider = PROVIDERS.get(site)
    custom = next((item for item in config.get("externalSources", ())
                   if item["type"] == site and "searchUrl" in item), None)
    if provider is None and custom is None:
        raise SubtitleError("字幕站点未启用或不受支持。")
    return provider.download(path, proxy=proxy, limiter=limiter) if provider else subtitlejson.download(custom, path)
