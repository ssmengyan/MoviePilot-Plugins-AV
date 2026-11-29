import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { P as PREFETCH_N, c as createDetailPrefetcher } from './prefetchDetail-DgM0Hk7e.js';

const {reactive,ref} = await importShared('vue');
const rankCache = reactive(/* @__PURE__ */ new Map());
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

export { prefetchCards as a, prefetchDetail as b, kindState as k, periodState as p, rankCache as r };
