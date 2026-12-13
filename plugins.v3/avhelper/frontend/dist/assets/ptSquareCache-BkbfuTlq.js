import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { e as errorText, u as unwrap } from './usePluginApi-BloxvG9w.js';
import { u as unscopedKey, s as scopedKey, a as setBounded, C as CACHE_LIMITS, r as registerCache } from './cacheScope-Clc5Ia5R.js';

const {reactive,ref} = await importShared('vue');
const squareFilter = reactive({
  site: "",
  kind: "all",
  ai: false,
  cnsub: false,
  res4k: false,
  free: false,
  libFilter: "all",
  keyword: ""
});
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
const WASH_MODE_KEY = "avhelper.pt.washMode";
function normalizeWashMode(value) {
  return String(value ?? "") === "replace" ? "replace" : "merge";
}
function loadWashMode() {
  try {
    const store = typeof globalThis === "undefined" ? null : globalThis.localStorage;
    if (!store || typeof store.getItem !== "function") return "merge";
    return normalizeWashMode(store.getItem(WASH_MODE_KEY));
  } catch {
    return "merge";
  }
}
function saveWashMode(mode) {
  try {
    const store = typeof globalThis === "undefined" ? null : globalThis.localStorage;
    if (!store || typeof store.setItem !== "function") return;
    store.setItem(WASH_MODE_KEY, normalizeWashMode(mode));
  } catch {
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
  let raw;
  try {
    raw = await client.post("plugin/pt-square/download", {
      token: ticket,
      washMode: washMode || "",
      ...deliveryPayload(delivery)
    });
  } catch (err) {
    return { ok: false, message: `提交下载失败：${errorText(err)}`, data: {} };
  }
  const payload = unwrap(raw) || {};
  const data = payload && typeof payload === "object" ? payload : {};
  if (data.success === false || data.ok === false) {
    return { ok: false, message: String(data.message || "提交下载失败，请刷新列表后重试"), data };
  }
  return { ok: true, message: String(data.message || "已提交下载"), data };
}

export { squareSites as a, squareFilter as b, saveWashMode as c, submitPtDownload as d, comparisonLabel as e, filterKey as f, squareOf as g, loadWashMode as l, mergeSquareItems as m, rememberSquare as r, squareCache as s, torrent4k as t };
