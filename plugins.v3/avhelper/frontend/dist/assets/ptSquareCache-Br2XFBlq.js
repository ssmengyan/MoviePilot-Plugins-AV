import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { u as unwrap } from './usePluginApi-BrvGqySZ.js';
import { u as unscopedKey, s as scopedKey, a as setBounded, C as CACHE_LIMITS, r as registerCache } from './cacheScope-Clc5Ia5R.js';

const {reactive,ref} = await importShared('vue');
function newSquareFilter() {
  return {
    site: "",
    kind: "all",
    ai: false,
    cnsub: false,
    res4k: false,
    free: false,
    libFilter: "all",
    keyword: ""
  };
}
const squareFilter = reactive(newSquareFilter());
function posterSites(available, allowed, preferred) {
  const scope = available.filter((name) => name && (!allowed.length || allowed.includes(name)));
  return [.../* @__PURE__ */ new Set([...preferred.filter((name) => scope.includes(name)), ...scope])];
}
function clearSquareFilters(state) {
  Object.assign(state, newSquareFilter(), { site: state.site, keyword: state.keyword });
}
const pageStore = reactive(/* @__PURE__ */ new Map());
const squareCache = {
  get(key) {
    return pageStore.get(scopedKey(key));
  },
  set(key, page) {
    setBounded(pageStore, scopedKey(key), page, CACHE_LIMITS.square);
  },
  has(key) {
    return pageStore.has(scopedKey(key));
  },
  delete(key) {
    pageStore.delete(scopedKey(key));
  },
  clear() {
    pageStore.clear();
  },
  forEach(callback) {
    pageStore.forEach((page, key) => callback(page, unscopedKey(key)));
  },
  get size() {
    return pageStore.size;
  }
};
const squareSites = ref([]);
const tableStore = reactive(/* @__PURE__ */ new Map());
const squareTable = {
  get(number) {
    const key = scopedKey(number);
    return key ? tableStore.get(key) : void 0;
  },
  set(number, snapshot) {
    const key = scopedKey(number);
    if (!key) return;
    setBounded(tableStore, key, snapshot, CACHE_LIMITS.squareTable);
  },
  has(number) {
    const key = scopedKey(number);
    return !!key && tableStore.has(key);
  },
  delete(number) {
    const key = scopedKey(number);
    if (key) tableStore.delete(key);
  },
  clear() {
    tableStore.clear();
  },
  forEach(callback) {
    tableStore.forEach((snapshot, key) => callback(snapshot, unscopedKey(key)));
  },
  get size() {
    return tableStore.size;
  }
};
function clearPtSquareCaches() {
  pageStore.clear();
  tableStore.clear();
  submitted.clear();
}
registerCache("pt-square", clearPtSquareCaches);
function normalizeKind(value) {
  const raw = String(value ?? "");
  if (raw === "censored" || raw === "uncensored") return raw;
  return "all";
}
function normalizeLibFilter(value) {
  const raw = String(value ?? "");
  if (raw === "unowned" || raw === "owned" || raw === "fresh") return raw;
  return "all";
}
function flagOf(value) {
  return value ? "1" : "0";
}
function filterKey(state) {
  const value = state || {};
  return [
    String(value.site ?? "").trim(),
    normalizeKind(value.kind),
    flagOf(value.ai),
    flagOf(value.cnsub),
    flagOf(value.res4k),
    flagOf(value.free),
    normalizeLibFilter(value.libFilter),
    encodeURIComponent(String(value.keyword ?? "").trim())
  ].join("|");
}
function torrent4k(row) {
  return /^(2160p|4k|uhd)$/i.test(String(row?.res || "").trim());
}
function comparisonLabel(row) {
  return row?.comparison?.label || "版本待核实";
}
function withLead(card) {
  const first = card.torrents?.[0];
  return {
    ...card,
    cnsub: !!first?.cnsub,
    aiUncensored: !!first?.aiUncensored,
    res4k: torrent4k(first),
    free: !!first?.free,
    upgradeHint: card.lib ? comparisonLabel(first) : ""
  };
}
function cardKeyOf(card) {
  return String(card?.key || card?.number || "").trim();
}
function compareRefresh(previous, next) {
  const promo = (row) => row.discountLabel || (row.free ? "免费" : "普通");
  return next.map((row) => {
    const old = previous.find((item) => item.token === row.token && item.site === row.site);
    const changes = [];
    if (!old) changes.push("新增资源");
    else {
      if (old.size !== row.size) changes.push("大小 " + (old.size || "未知") + " → " + (row.size || "未知"));
      if (promo(old) !== promo(row) || old.free !== row.free) changes.push("促销 " + promo(old) + " → " + promo(row));
      if (old.spec !== row.spec) changes.push("规格变化");
    }
    return { ...row, change: changes.join(" · ") };
  });
}
function mergeTorrents(current, incoming) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const list of [current, incoming]) {
    for (const torrent of list || []) {
      const token = String(torrent?.token || "");
      if (!token || seen.has(token)) continue;
      seen.add(token);
      out.push(torrent);
    }
  }
  return out;
}
function mergeSquareItems(current, incoming) {
  const out = (current || []).slice();
  const index = /* @__PURE__ */ new Map();
  out.forEach((card, position) => index.set(cardKeyOf(card), position));
  for (const card of incoming || []) {
    const key = cardKeyOf(card);
    const position = index.get(key);
    if (position === void 0) {
      index.set(key, out.length);
      out.push(withLead(card));
      continue;
    }
    const previous = out[position];
    const changed = previous.lib?.id !== card.lib?.id || previous.lib?.versionSummary !== card.lib?.versionSummary;
    const kept = changed ? previous.torrents?.map((row) => ({ ...row, comparison: void 0 })) : previous.torrents;
    out[position] = withLead({
      ...previous,
      ...card,
      title: previous.title || card.title,
      key: previous.key || card.key,
      number: previous.number || card.number,
      cover: card.cover || previous.cover,
      thumb: card.thumb || previous.thumb,
      lib: card.lib || previous.lib,
      torrents: mergeTorrents(kept, card.torrents)
    });
  }
  return out;
}
function rememberSquare(number, snapshot) {
  const key = String(number ?? "").trim();
  if (!key) return;
  const lib = snapshot?.lib || null;
  squareTable.set(key, {
    number: key,
    torrents: Array.isArray(snapshot?.torrents) ? snapshot.torrents : [],
    lib,
    versionSummary: String(snapshot?.versionSummary ?? lib?.versionSummary ?? "")
  });
}
function squareOf(number) {
  const key = String(number ?? "").trim();
  if (!key) return null;
  return squareTable.get(key) || null;
}
const submitting = reactive(/* @__PURE__ */ new Set());
const submitted = reactive(/* @__PURE__ */ new Map());
function ptDownloadState(token) {
  const key = scopedKey(token);
  if (submitting.has(key)) return "busy";
  if (submitted.has(key)) return "done";
}
function resetPtSubmitted() {
  for (const key of submitted.keys()) {
    if (key === scopedKey(unscopedKey(key))) submitted.delete(key);
  }
}
function deliveryPayload(delivery) {
  const out = {};
  if (!delivery || typeof delivery !== "object") return out;
  const keys = ["downloader", "savePath", "category"];
  for (const key of keys) {
    const value = delivery[key];
    if (typeof value === "string" && value.trim()) out[key] = value.trim();
  }
  return out;
}
async function submitPtDownload(api, token, washMode = "", delivery = null) {
  const ticket = String(token || "").trim();
  if (!ticket) return { ok: false, message: "资源票据为空，请刷新列表后重试", data: {} };
  const client = api;
  if (!client || typeof client.post !== "function") {
    return { ok: false, message: "宿主请求器不可用", data: {} };
  }
  const key = scopedKey(ticket);
  if (submitting.has(key) || submitted.has(key)) {
    return { ok: false, message: submitting.has(key) ? "正在提交，请稍候" : "该资源已提交", data: {} };
  }
  const uncertain = "未收到明确回执，请先核对下载器，避免重复提交";
  submitting.add(key);
  try {
    const raw = await client.post("plugin/pt-square/download", {
      token: ticket,
      washMode: washMode ? "merge" : "",
      ...deliveryPayload(delivery)
    });
    const payload = unwrap(raw);
    const data = payload && typeof payload === "object" ? payload : {};
    if (raw?.success === false || raw?.ok === false || data.success === false || data.ok === false) {
      return { ok: false, message: String(raw?.message || data.message || "提交失败，请刷新列表后重试"), data };
    }
    if (data.success !== true && data.ok !== true) return { ok: false, message: uncertain, data };
    setBounded(submitted, key, true, CACHE_LIMITS.squareTable);
    return { ok: true, message: String(data.message || "已提交下载"), data };
  } catch (err) {
    const failure = err?.payload ?? err?.response?.data;
    const rejected = failure?.success === false || failure?.ok === false;
    return { ok: false, message: rejected && failure.message ? String(failure.message) : uncertain, data: failure || {} };
  } finally {
    submitting.delete(key);
  }
}

export { squareFilter as a, squareSites as b, ptDownloadState as c, clearSquareFilters as d, compareRefresh as e, filterKey as f, rememberSquare as g, submitPtDownload as h, comparisonLabel as i, squareOf as j, mergeSquareItems as m, newSquareFilter as n, posterSites as p, resetPtSubmitted as r, squareCache as s, torrent4k as t };
