import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { P as PREFETCH_N, a as createDetailPrefetcher } from './prefetchDetail-DKLT0qNP.js';
import { r as registerCache, u as unscopedKey, s as scopedKey, a as setBounded, C as CACHE_LIMITS } from './cacheScope-Clc5Ia5R.js';

const {reactive,ref} = await importShared('vue');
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

export { resetRanksAfterLogin as a, rankRevision as b, prefetchCards as c, prefetchDetail as d, kindState as k, periodState as p, rankCache as r };
