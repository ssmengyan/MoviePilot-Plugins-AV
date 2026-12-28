import { n as normalizeExternalSubtitleSources } from './subtitleOptions-D1JIoFfZ.js';

const POLICY_MIN_INTERVAL_MIN = 240;
const POLICY_MAX_PER_DAY = 6;

const BT_SOURCE_MAPPING_KEYS = [
  "listPath",
  "title",
  "magnet",
  "downloadUrl",
  "hash",
  "size",
  "seeders",
  "pubdate",
  "pageUrl"
];
function btSourceUrlOk(value) {
  const text = str(value).trim();
  if (!text) return false;
  try {
    const parsed = new URL(text);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}
const URL_AUTHORITY = /^[a-zA-Z][\w+.\-]*:\/\/([^/?#]*)/;
function btSourceTemplateIssue(value) {
  const text = str(value).trim();
  if (!text) return "";
  const scheme = text.includes("://") ? text.slice(0, text.indexOf("://")) : "";
  if (scheme && /[{}]/.test(scheme)) {
    return "模板占位符不能出现在协议头里";
  }
  const authority = URL_AUTHORITY.exec(text);
  if (authority && /[{}]/.test(authority[1] || "")) {
    return "模板占位符不能出现在主机名 / 端口 / 用户信息里（只允许放在路径与查询参数中）";
  }
  return "";
}
const BT_SOURCE_FORBIDDEN_HEADERS = [
  "host",
  "content-length",
  "transfer-encoding",
  "connection",
  "proxy-authorization"
];
const HEADER_NAME = /^[A-Za-z0-9-]+$/;
function btHeaderIssue(key, value) {
  const name = str(key).trim();
  if (!name) return "请求头名称不能为空";
  if (!HEADER_NAME.test(name)) return "请求头名称只能含字母、数字与连字符";
  if (BT_SOURCE_FORBIDDEN_HEADERS.includes(name.toLowerCase())) {
    return `请求头 ${name} 不允许覆盖（危险头）`;
  }
  const body = str(value);
  if (/[\r\n\u0000]/.test(body)) return `请求头 ${name} 的值不能含换行或空字符`;
  if (body.length > 1024) return `请求头 ${name} 的值过长`;
  return "";
}
function btParamIssue(key, value) {
  const name = str(key).trim();
  if (!name) return "查询参数名不能为空";
  if (/[\r\n\u0000&=?#]/.test(name)) return `查询参数名「${name.slice(0, 24)}」含非法字符`;
  if (name.length > 64) return "查询参数名过长";
  const body = str(value);
  if (/[\r\n\u0000]/.test(body)) return `查询参数 ${name} 的值不能含换行或空字符`;
  if (body.length > 512) return `查询参数 ${name} 的值过长`;
  return "";
}
function btMappingPathIssue(value) {
  const text = str(value).trim();
  if (!text) return "";
  const parts = text.split(".");
  if (parts.length > 6) return `字段路径 ${text.slice(0, 40)} 超过 6 层`;
  for (const part of parts) {
    if (!part.trim()) return `字段路径 ${text.slice(0, 40)} 含空段`;
    if (part.trim() !== part || /[{}]/.test(part)) return `字段路径 ${text.slice(0, 40)} 含非法字符`;
    if (!/^(\d+|[A-Za-z0-9_-]+)$/.test(part)) return `字段路径 ${text.slice(0, 40)} 只认纯键名与数组下标`;
  }
  return "";
}
function blankBtSourceMapping() {
  return {
    listPath: "",
    title: "",
    magnet: "",
    downloadUrl: "",
    hash: "",
    size: "",
    seeders: "",
    pubdate: "",
    pageUrl: ""
  };
}
function toBtSourceMapping(raw) {
  const row = raw && typeof raw === "object" ? raw : {};
  const out = blankBtSourceMapping();
  for (const key of BT_SOURCE_MAPPING_KEYS) out[key] = str(row[key]).trim();
  return out;
}
function toBtSourcePairs(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    const row = item && typeof item === "object" ? item : {};
    const key = str(row.key ?? row.name).trim();
    if (!key) continue;
    out.push({ key, value: str(row.value) });
  }
  return out;
}
function sourceKey(name, url, index) {
  const base = (name || url).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return base.slice(0, 24) || `src${index + 1}`;
}
function toBtSources(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const used = /* @__PURE__ */ new Set();
  raw.forEach((item, index) => {
    const row = item && typeof item === "object" ? item : {};
    const name = str(row.name).trim();
    const url = str(row.url).trim();
    if (!name || !btSourceUrlOk(url) || btSourceTemplateIssue(url)) return;
    const protocol = str(row.protocol).trim().toLowerCase() === "torznab" ? "torznab" : str(row.protocol).trim().toLowerCase() === "custom" ? "custom" : "json";
    let id = str(row.id).trim() || sourceKey(name, url, index);
    let suffix = 2;
    const baseId = id;
    while (used.has(id)) {
      id = `${baseId}-${suffix}`;
      suffix += 1;
    }
    used.add(id);
    const parsedPriority = Number.parseInt(str(row.priority), 10);
    out.push({
      id,
      name,
      protocol,
      url,
      apikey: str(row.apikey).trim(),
      authHeader: str(row.authHeader).trim(),
      authPrefix: str(row.authPrefix),
      headers: toBtSourcePairs(row.headers),
      params: toBtSourcePairs(row.params),
      mapping: toBtSourceMapping(row.mapping),
      enabled: pickBool(row.enabled, true),
      priority: Number.isFinite(parsedPriority) ? parsedPriority : index + 1,
      verifySsl: pickBool(row.verifySsl, true),
      ...typeof row.hasApikey === "boolean" ? { hasApikey: row.hasApikey } : {}
    });
  });
  return out;
}
function blankBtSource(priority = 1) {
  return {
    id: "",
    name: "",
    protocol: "json",
    url: "",
    apikey: "",
    authHeader: "",
    authPrefix: "",
    headers: [],
    params: [],
    mapping: blankBtSourceMapping(),
    enabled: true,
    priority,
    verifySsl: true
  };
}
function toDownloaderOptions(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of raw) {
    const row = item && typeof item === "object" ? item : {};
    const name = str(row.name).trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const option = { name };
    const type = str(row.type).trim();
    if (type) option.type = type;
    if (row.default === true) option.default = true;
    out.push(option);
  }
  return out;
}
function toMediaServerType(value) {
  const text = str(value).trim().toLowerCase();
  return text === "emby" || text === "jellyfin" ? text : "auto";
}
const LIBRARY_FILTER_SPLIT = /[,，、;；\n\r]+/;
function libraryFilterTerms(value) {
  return str(value).split(LIBRARY_FILTER_SPLIT).map((item) => item.trim()).filter(Boolean);
}
function toLibraryFilter(terms) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const raw of terms || []) {
    const term = str(raw).trim();
    if (!term || seen.has(term)) continue;
    seen.add(term);
    out.push(term);
  }
  return out.join("，");
}
function toggleLibraryFilter(value, term) {
  const target = str(term).trim();
  if (!target) return str(value);
  const terms = libraryFilterTerms(value);
  const index = terms.indexOf(target);
  if (index >= 0) terms.splice(index, 1);
  else terms.push(target);
  return toLibraryFilter(terms);
}
const RULE_FALLBACK = {
  res: "1080p",
  mustCnsub: false,
  versionFilter: "any",
  preferUncensored: false,
  preferAiUncensored: true,
  allow4k: true,
  minSeeders: 3,
  sites: [],
  prefSites: ["馒头", "Rousi"],
  btFallback: true,
  btMode: "fallback",
  preferPtOverBt: true,
  trigger: "notify",
  maxPerDay: 6,
  minIntervalMin: POLICY_MIN_INTERVAL_MIN,
  savePath: "",
  category: "avi",
  downloader: ""
};
function str(value, fallback = "") {
  return typeof value === "string" ? value : value === null || value === void 0 ? fallback : String(value);
}
const CACHE_MAX_GB_FALLBACK = 1;
const CACHE_MAX_GB_MIN = 0.1;
const CACHE_MAX_GB_MAX = 4096;
function toCacheGbText(value) {
  if (typeof value === "string" && !value.trim()) return String(CACHE_MAX_GB_FALLBACK);
  const parsed = typeof value === "number" ? value : Number.parseFloat(str(value));
  if (!Number.isFinite(parsed) || parsed <= 0) return String(CACHE_MAX_GB_FALLBACK);
  const clamped = Math.min(Math.max(parsed, CACHE_MAX_GB_MIN), CACHE_MAX_GB_MAX);
  return String(Number(clamped.toFixed(3)));
}
function toCacheGb(value) {
  return Number.parseFloat(toCacheGbText(value));
}
const IMG_RATE_FALLBACK = 20;
const IMG_RATE_MIN = 1;
const IMG_RATE_MAX = 200;
const IMG_CONCURRENCY_FALLBACK = 8;
const IMG_CONCURRENCY_MIN = 1;
const IMG_CONCURRENCY_MAX = 32;
function toIntText(value, fallback, min, max) {
  if (typeof value === "string" && !value.trim()) return String(fallback);
  const parsed = typeof value === "number" ? value : Number.parseFloat(str(value));
  if (!Number.isFinite(parsed) || parsed <= 0) return String(fallback);
  return String(Math.round(Math.min(Math.max(parsed, min), max)));
}
function toImgRateText(value) {
  return toIntText(value, IMG_RATE_FALLBACK, IMG_RATE_MIN, IMG_RATE_MAX);
}
function toImgConcurrencyText(value) {
  return toIntText(value, IMG_CONCURRENCY_FALLBACK, IMG_CONCURRENCY_MIN, IMG_CONCURRENCY_MAX);
}
function strList(value) {
  return Array.isArray(value) ? value.map((item) => str(item)).filter(Boolean) : [];
}
function bool(value, fallback) {
  return typeof value === "boolean" ? value : fallback;
}
function pickBool(value, fallback) {
  if (value === null || value === void 0 || value === "") return fallback;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  const text = String(value).trim().toLowerCase();
  if (text === "false" || text === "0" || text === "off" || text === "no" || text === "none") return false;
  if (text === "true" || text === "1" || text === "on" || text === "yes") return true;
  return fallback;
}
function num(value, fallback, floor = false, min = null) {
  let parsed = typeof value === "number" ? value : Number.parseFloat(str(value));
  if (!Number.isFinite(parsed)) return fallback;
  if (floor) parsed = Math.floor(parsed);
  if (min !== null && parsed < min) return min;
  return parsed;
}
const versionOptions = {
  any: "不限",
  prefer: "破解/无码优先",
  uncensored: "仅破解/无码",
  ai: "仅 AI 破解"
};
function versionChoice(rule) {
  return rule.versionFilter === "any" && rule.preferUncensored ? "prefer" : rule.versionFilter;
}
function versionPatch(key) {
  return { versionFilter: key === "prefer" ? "any" : key, preferUncensored: key === "prefer" };
}
function toRuleState(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const res = str(src.res, RULE_FALLBACK.res);
  return {
    res: res === "2160p" || res === "only4k" || res === "1080p" ? res : RULE_FALLBACK.res,
    mustCnsub: bool(src.mustCnsub, RULE_FALLBACK.mustCnsub),
    versionFilter: src.versionFilter === "uncensored" || src.versionFilter === "ai" ? src.versionFilter : "any",
    preferUncensored: src.versionFilter !== "uncensored" && src.versionFilter !== "ai" && pickBool(src.preferUncensored, RULE_FALLBACK.preferUncensored),
    // 缺键回落 `true`（后端 `DEFAULT_RULE` 同值）；`false` / `'0'` / `'off'` 这类字符串布尔
    // 也必须归到关闭，否则老配置里存成 `"0"` 的开关会在界面上显示成打开。
    preferAiUncensored: pickBool(src.preferAiUncensored, RULE_FALLBACK.preferAiUncensored),
    allow4k: bool(src.allow4k, RULE_FALLBACK.allow4k),
    minSeeders: num(src.minSeeders, RULE_FALLBACK.minSeeders, true, 0),
    // 「缺这个键」与「用户清空了列表」是两回事（0.9.3 D2 的测试查出来的）：
    // 前者要回落后端 `DEFAULT_RULE` 的默认值（`馒头` / `Rousi`，否则界面显示"无优先站"
    // 而后端实际按两个优先站打分），后者必须保留空数组。
    sites: Array.isArray(src.sites) ? strList(src.sites) : RULE_FALLBACK.sites,
    prefSites: Array.isArray(src.prefSites) ? strList(src.prefSites) : RULE_FALLBACK.prefSites,
    btFallback: bool(src.btFallback, RULE_FALLBACK.btFallback),
    // `btMode` 只认 `always`，其余一律 `fallback`（与后端 `merge_rule()` 同口径）
    btMode: str(src.btMode) === "always" ? "always" : "fallback",
    preferPtOverBt: pickBool(src.preferPtOverBt, RULE_FALLBACK.preferPtOverBt),
    trigger: str(src.trigger) === "auto" ? "auto" : "notify",
    // 限流参数不由界面放宽：每日上限封顶政策值 6（后端 `merge_rule()` 还会再夹一道），
    // 间隔拿不到就把政策固定值原样带回去。
    maxPerDay: Math.min(num(src.maxPerDay, RULE_FALLBACK.maxPerDay, true, 1), POLICY_MAX_PER_DAY),
    minIntervalMin: Math.max(
      num(src.minIntervalMin, RULE_FALLBACK.minIntervalMin, true, 1),
      POLICY_MIN_INTERVAL_MIN
    ),
    savePath: str(src.savePath, RULE_FALLBACK.savePath).trim(),
    // `category` 是**三态**字段，与后端 `merge_rule()` 同一口径：
    //   缺键 / `null` → 默认分类；显式空串（用户主动清空）→ 原样保留；其余去首尾空白。
    // 写成 `str(src.category, fallback)` 不够：空串虽已保留，但不会被去空白，
    // 且「用户清空」与「后端旧字段缺失」在两边解释不一致（v1.1.0 §1）。
    category: typeof src.category === "string" ? src.category.trim() : src.category === null || src.category === void 0 ? RULE_FALLBACK.category : str(src.category).trim(),
    downloader: str(src.downloader, RULE_FALLBACK.downloader).trim()
  };
}
function toCheckInfo(raw) {
  if (!raw || typeof raw !== "object") return null;
  const src = raw;
  const info = {
    allowed: typeof src.allowed === "boolean" ? src.allowed : void 0,
    reason: str(src.reason) || void 0,
    nextAt: epochSecondsToMs(src.nextAt),
    ...src.scheduled ? { scheduled: str(src.scheduled) } : {},
    checkedToday: Number.isFinite(Number(src.checkedToday)) ? Number(src.checkedToday) : void 0,
    lastCheck: epochSecondsToMs(src.lastCheck),
    maxPerDay: Number.isFinite(Number(src.maxPerDay)) ? Number(src.maxPerDay) : void 0,
    minIntervalMin: Number.isFinite(Number(src.minIntervalMin)) ? Number(src.minIntervalMin) : void 0
  };
  const known = Object.values(info).some((value) => value !== void 0);
  return known ? info : null;
}
function epochSecondsToMs(value) {
  if (value === null || value === void 0 || value === "") return void 0;
  const parsed = typeof value === "number" ? value : Number.parseFloat(str(value));
  if (!Number.isFinite(parsed) || parsed < 0) return void 0;
  return parsed > 1e12 ? Math.floor(parsed) : Math.floor(parsed * 1e3);
}
function formatBytes(value) {
  const parsed = typeof value === "number" ? value : Number.parseFloat(str(value));
  if (!Number.isFinite(parsed) || parsed < 0) return "";
  if (parsed < 1024) return `${Math.round(parsed)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let size = parsed / 1024;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size >= 100 ? Math.round(size) : size.toFixed(1)} ${units[index]}`;
}
function formatMoment(value) {
  let date;
  if (typeof value === "number") {
    date = new Date(value);
  } else {
    const text = str(value).trim();
    if (!text) return "";
    date = /^\d+$/.test(text) ? new Date(Number(text)) : new Date(text.includes("T") ? text : text.replace(" ", "T"));
    if (Number.isNaN(date.getTime())) return text;
  }
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function formatCheckTime(value, kind) {
  if (value === void 0) return "—";
  if (value <= 0) return kind === "next" ? "现在可检查" : "从未检查";
  return formatMoment(value) || "—";
}
function sameValue(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) {
    const left = Array.isArray(a) ? a.map((item) => str(item)) : [];
    const right = Array.isArray(b) ? b.map((item) => str(item)) : [];
    return left.length === right.length && left.every((item, index) => item === right[index]);
  }
  return a === b;
}
function sameRule(a, b) {
  if (!a || !b) return a === b;
  return Object.keys(RULE_FALLBACK).every((key) => sameValue(a[key], b[key]));
}
function sameSubtitleSources(a, b) {
  return a.length === b.length && a.every((source, index) => {
    const saved = b[index];
    return source.type === saved.type && source.enabled === saved.enabled && source.name === saved.name && source.searchUrl === saved.searchUrl && source.fields === saved.fields;
  });
}
function sameHost(a, b) {
  if (!a || !b) return a === b;
  return a.enabled === b.enabled && a.proxy === b.proxy && a.javdb_bin === b.javdb_bin && a.data_root === b.data_root && a.emby_host === b.emby_host && a.emby_apikey === b.emby_apikey && a.media_server_type === b.media_server_type && a.media_library_filter === b.media_library_filter && a.cache_max_gb === b.cache_max_gb && a.img_rate_limit === b.img_rate_limit && a.img_concurrency === b.img_concurrency && sameValue(a.subtitle_mp_sites, b.subtitle_mp_sites) && sameSubtitleSources(a.subtitle_external_sources, b.subtitle_external_sources) && a.subtitle_auto === b.subtitle_auto && sameValue(a.subtitle_roots, b.subtitle_roots) && sameValue(a.subtitle_languages, b.subtitle_languages);
}
function subtitleRoot(value) {
  const path = value.trim().replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/media\//i, "/media/");
  return path === "/" ? path : path.replace(/\/$/, "");
}
function validSubtitleRoot(path) {
  return /^\/[^/]/.test(path) && !/[\x00-\x1f]/.test(path) && !path.split("/").some((p) => p === "." || p === "..") && !/^\/(app|config|moviepilot|etc|proc|sys|dev|usr|boot|run)(\/|$)/.test(path);
}
function configSelection(value, defaults) {
  return Array.isArray(value) ? [...new Set(value.filter((item) => typeof item === "string" && !!item))] : defaults;
}
function normalizeHostConfig(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    enabled: src.enabled === true,
    proxy: str(src.proxy),
    javdb_bin: str(src.javdb_bin),
    data_root: str(src.data_root),
    emby_host: str(src.emby_host),
    emby_apikey: str(src.emby_apikey),
    media_server_type: toMediaServerType(src.media_server_type),
    media_library_filter: str(src.media_library_filter).trim(),
    cache_max_gb: toCacheGbText(src.cache_max_gb),
    // `/img` 两道闸（M-4 方案 c）：与 `HostConfigDraft` / `sameHost` 同一份归一，
    // 否则草稿初始化/hydrate/读回对账三处都拿不到这两个字段（合并时补上）。
    img_rate_limit: toImgRateText(src.img_rate_limit),
    img_concurrency: toImgConcurrencyText(src.img_concurrency),
    subtitle_mp_sites: configSelection(src.subtitle_mp_sites, []).filter((id) => /^mp:[1-9]\d*$/.test(id)),
    subtitle_external_sources: normalizeExternalSubtitleSources(src.subtitle_external_sources, src.subtitle_sites),
    subtitle_auto: src.subtitle_auto !== false,
    subtitle_roots: [...new Set(strList(src.subtitle_roots).map(subtitleRoot).filter(Boolean))],
    subtitle_languages: configSelection(src.subtitle_languages, ["zh-CN", "zh-TW"])
  };
}
function embyHalfFilled(config) {
  const host = str(config?.emby_host).trim();
  const key = str(config?.emby_apikey).trim();
  if (host && !key || !host && key) {
    return "媒体服务器地址与 API 密钥要一起填；两栏都留空 = 复用 MoviePilot「设置 → 媒体服务器」。";
  }
  return "";
}

export { normalizeHostConfig as A, BT_SOURCE_MAPPING_KEYS as B, CACHE_MAX_GB_FALLBACK as C, sameRule as D, sameHost as E, embyHalfFilled as F, toDownloaderOptions as G, toImgConcurrencyText as H, IMG_RATE_FALLBACK as I, toImgRateText as J, toCacheGbText as K, toMediaServerType as L, epochSecondsToMs as M, formatMoment as N, POLICY_MAX_PER_DAY as P, RULE_FALLBACK as R, btSourceTemplateIssue as a, blankBtSource as b, btSourceUrlOk as c, btHeaderIssue as d, btParamIssue as e, btMappingPathIssue as f, toBtSourceMapping as g, toBtSourcePairs as h, subtitleRoot as i, toggleLibraryFilter as j, toCacheGb as k, libraryFilterTerms as l, formatBytes as m, CACHE_MAX_GB_MIN as n, formatCheckTime as o, IMG_CONCURRENCY_FALLBACK as p, toRuleState as q, versionOptions as r, str as s, toBtSources as t, versionChoice as u, validSubtitleRoot as v, versionPatch as w, POLICY_MIN_INTERVAL_MIN as x, blankBtSourceMapping as y, toCheckInfo as z };
