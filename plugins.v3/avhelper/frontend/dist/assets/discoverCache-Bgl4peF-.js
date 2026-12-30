import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { P as PREFETCH_N, c as cachedDetail, d as dropDetail, a as createDetailPrefetcher } from './prefetchDetail-rpwuFf2p.js';
import { r as registerCache, u as unscopedKey, s as scopedKey, a as setBounded, C as CACHE_LIMITS } from './cacheScope-Clc5Ia5R.js';

const {reactive,ref} = await importShared('vue');
function acceptRank(key, data, stale) {
  const previous = new Map(rankCache.get(key)?.data?.map((m) => [m.number, m]));
  for (const movie of data) {
    const old = previous.get(movie.number);
    const detail = cachedDetail(movie.number);
    if (!detail || !movie.detailAt) continue;
    if (detail.error || old?.detailAt && movie.detailAt > old.detailAt || movie.actor && !detail.data?.movie?.actor || old?.id && old.id !== movie.id) {
      dropDetail(movie.number);
    }
  }
  const pending = data.some((m) => m.detailAt === 0);
  rankCache.set(key, { error: "", data, stale, recheckAt: Date.now() + (pending ? 15e3 : 3e5) });
}
const rankStore = reactive(/* @__PURE__ */ new Map());
const rankCache = {
  get(key) {
    return rankStore.get(scopedKey(key));
  },
  set(key, entry) {
    setBounded(rankStore, scopedKey(key), entry, CACHE_LIMITS.rank);
  },
  has(key) {
    return rankStore.has(scopedKey(key));
  },
  delete(key) {
    rankStore.delete(scopedKey(key));
  },
  clear() {
    rankStore.clear();
  },
  forEach(callback) {
    rankStore.forEach((entry, key) => callback(entry, unscopedKey(key)));
  },
  values() {
    return [...rankStore.values()];
  },
  get size() {
    return rankStore.size;
  }
};
function clearRankCache() {
  rankStore.clear();
}
registerCache("rank", clearRankCache);
const rankRevision = ref(0);
function resetRanksAfterLogin() {
  const prefix = scopedKey("rank:");
  for (const key of rankStore.keys()) {
    if (key.startsWith(prefix)) rankStore.delete(key);
  }
  rankRevision.value++;
}
const periodState = ref("week");
const kindState = ref("censored");
const rankPrefetcher = createDetailPrefetcher(() => hostApi);
let hostApi = null;
function prefetchDetail(api, number, id) {
  if (!api || typeof api.get !== "function") return;
  hostApi = api;
  rankPrefetcher.enqueue(number, id);
}
function prefetchCards(api, movies, n = PREFETCH_N) {
  if (!api || typeof api.get !== "function") return;
  hostApi = api;
  rankPrefetcher.enqueueMany(movies, n);
}

export { resetRanksAfterLogin as a, rankRevision as b, prefetchCards as c, acceptRank as d, prefetchDetail as e, kindState as k, periodState as p, rankCache as r };
