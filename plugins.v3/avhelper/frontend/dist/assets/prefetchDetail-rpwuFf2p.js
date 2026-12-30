import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { r as registerCache, s as scopedKey, a as setBounded, C as CACHE_LIMITS } from './cacheScope-Clc5Ia5R.js';
import { u as unwrap } from './usePluginApi-BrvGqySZ.js';

const {reactive} = await importShared('vue');
const detailCache = reactive(/* @__PURE__ */ new Map());
const longState = reactive(/* @__PURE__ */ new Map());
function cachedDetail(number) {
  const key = scopedKey(number);
  return key ? detailCache.get(key) : void 0;
}
function putDetail(number, data) {
  const key = scopedKey(number);
  if (!key) return;
  setBounded(detailCache, key, { data: data || {}, t: Date.now(), error: "" }, CACHE_LIMITS.detail);
}
function putDetailError(number, error) {
  const key = scopedKey(number);
  if (!key) return;
  setBounded(detailCache, key, { data: {}, t: Date.now(), error }, CACHE_LIMITS.detail);
}
function dropDetail(number) {
  const key = scopedKey(number);
  if (key) detailCache.delete(key);
}
function clearDetailCache() {
  detailCache.clear();
  longState.clear();
}
registerCache("detail", clearDetailCache);
function longStateOf(number) {
  const key = scopedKey(number);
  return key && longState.get(key) || null;
}
function putLongState(number, state) {
  const key = scopedKey(number);
  if (!key) return;
  setBounded(longState, key, state, CACHE_LIMITS.long);
}
function dropLong(number) {
  const key = scopedKey(number);
  if (key) longState.delete(key);
}
function setLongUrl(number, url) {
  const entry = cachedDetail(number);
  if (entry && entry.data) entry.data.longimage = url;
}
async function fetchLongUrl(api, number, force = false) {
  if (!api || typeof api.get !== "function") return { ok: false, message: "宿主请求器不可用" };
  const params = { number };
  if (force) params.force = 1;
  try {
    const raw = await api.get("plugin/longimage", { params });
    const payload = raw && typeof raw === "object" && "data" in raw ? raw.data : raw;
    if (payload && typeof payload === "object" && payload.success === false) {
      return { ok: false, message: String(payload.message || payload.detail || "") };
    }
    const url = String(payload && (payload.url || payload.longimage) || "");
    return { ok: true, url };
  } catch (err) {
    const payload = err?.payload || err?.response?.data;
    const message = String(payload?.message || payload?.detail || err?.message || "请稍后重试");
    return { ok: false, message };
  }
}

const PREFETCH_N = 6;
function warmImage(url) {
  const src = String(url ?? "");
  if (!src) return;
  const image = new Image();
  image.decoding = "async";
  image.src = src;
}
const NUMBER_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const inFlight = /* @__PURE__ */ new Set();
function createDetailPrefetcher(api) {
  const queue = { jobs: [], busy: false, gen: 0, req: null };
  function getApi() {
    const value = api();
    return value && typeof value.get === "function" ? value : null;
  }
  async function pump() {
    if (queue.busy) return;
    let job = queue.jobs.shift();
    while (job && (cachedDetail(job.number) || inFlight.has(job.number))) job = queue.jobs.shift();
    if (!job) return;
    const client = getApi();
    if (!client) {
      queue.jobs = [];
      return;
    }
    const gen = queue.gen;
    const controller = new AbortController();
    const req = { controller, promise: null };
    queue.busy = true;
    queue.req = req;
    inFlight.add(job.number);
    req.promise = (async () => {
      try {
        const params = { number: job.number };
        if (job.id) params.id = job.id;
        const payload = unwrap(
          await client.get("plugin/detail", { params, signal: controller.signal })
        );
        if (gen !== queue.gen) return;
        if (payload && typeof payload === "object" && payload.success === false) return;
        if (cachedDetail(job.number)) return;
        putDetail(job.number, payload || {});
      } catch {
      } finally {
        inFlight.delete(job.number);
        if (queue.req === req) {
          queue.req = null;
          queue.busy = false;
        }
        void pump();
      }
    })();
  }
  function enqueue(number, id) {
    const num = String(number ?? "").trim();
    if (!num || !NUMBER_RE.test(num)) return;
    if (cachedDetail(num)) return;
    if (queue.jobs.some((job) => job.number === num)) return;
    if (inFlight.has(num)) return;
    queue.jobs.push({ number: num, id: String(id ?? "") });
    void pump();
  }
  function flush() {
    queue.jobs = [];
    queue.gen += 1;
    const req = queue.req;
    if (!req) {
      queue.busy = false;
      return;
    }
    queue.busy = true;
    try {
      req.controller.abort();
    } catch {
    }
    const resume = () => void pump();
    Promise.resolve(req.promise).then(resume, resume);
  }
  return {
    enqueue,
    enqueueMany(movies, n = PREFETCH_N) {
      (movies || []).slice(0, n).forEach((movie) => enqueue(movie?.number, movie?.id));
    },
    flush,
    idle: () => !queue.busy
  };
}

export { PREFETCH_N as P, createDetailPrefetcher as a, putDetail as b, cachedDetail as c, dropDetail as d, dropLong as e, putLongState as f, fetchLongUrl as g, clearDetailCache as h, longStateOf as l, putDetailError as p, setLongUrl as s, warmImage as w };
