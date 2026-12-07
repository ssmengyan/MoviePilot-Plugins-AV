import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { A as ActorRow } from './ActorRow-CwRlhWZp.js';
import { B as BackToTop } from './BackToTop-eioH5Qmq.js';
import { E as EmptyState } from './EmptyState-v-gSJQvE.js';
import { E as ErrorState } from './ErrorState-ClfMNbBd.js';
import { P as PosterGridSkeleton } from './PosterGridSkeleton-COfMu03l.js';
import { T as Thumb } from './Thumb-CEMrOs3I.js';
import { h as hostToast, e as errorText } from './usePluginApi-BloxvG9w.js';
import { s as splitActorName } from './actorName-Dwo9_xIK.js';
import { c as cssUrl } from './cssUrl-BPDSSGOV.js';
import { s as seedFromCard } from './detailSeed-PcdXsAPZ.js';
import { w as warmImage, a as createDetailPrefetcher, P as PREFETCH_N } from './prefetchDetail-DW8O6dPH.js';
import { n as normalizeCacheScope, a as setBounded, C as CACHE_LIMITS, r as registerCache } from './cacheScope-Clc5Ia5R.js';
import { u as usePagedList } from './usePagedList-Bf5DtHlv.js';
import { i as isSeenOrOwned, a as seenBadge } from './filmMemory-bAgBG8op.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

function defaultPageKey(item) {
  if (!item || typeof item !== "object") return String(item ?? "");
  return `${item.id ?? ""}|${item.number ?? ""}`;
}
function mergePageProgress(base, items, keyOf) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of base) {
    const key = keyOf(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  for (const item of items) {
    const key = keyOf(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}
function hasMoreAfterFetch(result) {
  return !(result && result.exhausted);
}
function isFailure(value) {
  return !!value && typeof value === "object" && value.ok === false;
}
async function fetchPagesConcurrently(fetchPage, options = {}) {
  const startPage = Math.max(1, Number(options.startPage) || 1);
  const maxPages = Math.max(1, Number(options.maxPages) || 20);
  const concurrency = Math.max(1, Math.floor(Number(options.concurrency) || 3));
  const lastPage = startPage + maxPages - 1;
  const keyOf = options.keyOf || defaultPageKey;
  const shouldStop = options.shouldStop || (() => false);
  const acc = [];
  const seen = /* @__PURE__ */ new Set();
  const buffered = /* @__PURE__ */ new Map();
  let nextPage = startPage;
  let dispatchPage = startPage;
  let pages = 0;
  let exhausted = false;
  let stopped = false;
  let error = "";
  const flush = () => {
    while (buffered.has(nextPage)) {
      const items = buffered.get(nextPage);
      buffered.delete(nextPage);
      pages += 1;
      for (const item of items) {
        const key = keyOf(item);
        if (seen.has(key)) continue;
        seen.add(key);
        acc.push(item);
      }
      options.onProgress?.(acc.slice(), nextPage, pages);
      nextPage += 1;
    }
  };
  const canDispatch = () => !error && !exhausted && !stopped && dispatchPage <= lastPage;
  const runPage = async (page) => {
    let result;
    try {
      result = await fetchPage(page);
    } catch (err) {
      if (!error) error = String(err?.message || err || "请求失败");
      return;
    }
    if (isFailure(result)) {
      if (!error) error = String(result.message || "请求失败");
      return;
    }
    const items = Array.isArray(result?.items) ? result.items : [];
    if (!items.length) {
      exhausted = true;
      return;
    }
    buffered.set(page, items);
    if (result.hasMore === false) exhausted = true;
  };
  const inflight = /* @__PURE__ */ new Set();
  const fill = () => {
    while (inflight.size < concurrency && canDispatch()) {
      const page = dispatchPage;
      dispatchPage += 1;
      const task = runPage(page).then(() => {
        inflight.delete(task);
      });
      inflight.add(task);
    }
  };
  fill();
  while (inflight.size) {
    await Promise.race(inflight);
    flush();
    if (!error && !exhausted && !stopped && dispatchPage <= lastPage && shouldStop()) {
      stopped = true;
    }
    fill();
  }
  flush();
  const capped = !error && !stopped && !exhausted && pages >= maxPages;
  return {
    items: acc,
    pages,
    exhausted: exhausted && !error && !stopped,
    capped,
    stopped: stopped && !error,
    error
  };
}

const {reactive} = await importShared('vue');
const scopes = reactive(/* @__PURE__ */ new Map());
function stateOf(pluginId) {
  const scope = normalizeCacheScope(pluginId);
  const hit = scopes.get(scope);
  if (hit) return hit;
  const created = {
    page: reactive(/* @__PURE__ */ new Map()),
    // `reactive` 与 `page` 同一理由：`scopes` 是 `reactive(Map)`，取值时会对深层对象再包一层代理；
    // 创建时就包好才能保证每次 `actorRankCache()` 拿到的是**同一个**引用（组件卸载重挂也认它）。
    rank: reactive({ error: "", data: null })
  };
  setBounded(scopes, scope, created, CACHE_LIMITS.scopes);
  return created;
}
function actorPageCache(pluginId = "") {
  return stateOf(pluginId).page;
}
function putActorPage(pluginId, key, entry) {
  const name = String(key || "");
  if (!name) return;
  setBounded(actorPageCache(pluginId), name, entry, CACHE_LIMITS.actorPages);
}
function actorRankCache(pluginId = "") {
  return stateOf(pluginId).rank;
}
function clearActorsCaches() {
  scopes.clear();
}
registerCache("actors", clearActorsCaches);

const {defineComponent:_defineComponent} = await importShared('vue');

const {createTextVNode:_createTextVNode,resolveComponent:_resolveComponent,withCtx:_withCtx,createVNode:_createVNode,createElementVNode:_createElementVNode,openBlock:_openBlock,createBlock:_createBlock,createCommentVNode:_createCommentVNode,toDisplayString:_toDisplayString,createElementBlock:_createElementBlock,normalizeClass:_normalizeClass,renderList:_renderList,Fragment:_Fragment,vModelCheckbox:_vModelCheckbox,withDirectives:_withDirectives,normalizeStyle:_normalizeStyle,withModifiers:_withModifiers,withKeys:_withKeys,unref:_unref} = await importShared('vue');

const _hoisted_1 = { class: "avh-actors__toolbar" };
const _hoisted_2 = { class: "avh-profile" };
const _hoisted_3 = { class: "avh-profile__av" };
const _hoisted_4 = { class: "avh-profile__main" };
const _hoisted_5 = { class: "avh-profile__name" };
const _hoisted_6 = {
  key: 0,
  class: "avh-profile__zh"
};
const _hoisted_7 = {
  key: 1,
  class: "avh-profile__alias"
};
const _hoisted_8 = { class: "avh-kv" };
const _hoisted_9 = {
  key: 0,
  class: "avh-kv__item"
};
const _hoisted_10 = {
  key: 1,
  class: "avh-kv__item"
};
const _hoisted_11 = {
  key: 2,
  class: "avh-kv__item"
};
const _hoisted_12 = {
  key: 3,
  class: "avh-kv__item"
};
const _hoisted_13 = {
  key: 4,
  class: "avh-kv__item"
};
const _hoisted_14 = {
  key: 5,
  class: "avh-kv__item"
};
const _hoisted_15 = {
  key: 6,
  class: "avh-kv__item"
};
const _hoisted_16 = { class: "avh-kv__item" };
const _hoisted_17 = { class: "avh-acts" };
const _hoisted_18 = { class: "avh-secttl" };
const _hoisted_19 = {
  key: 0,
  class: "avh-filmyears"
};
const _hoisted_20 = ["aria-pressed"];
const _hoisted_21 = ["aria-pressed", "onClick"];
const _hoisted_22 = { class: "avh-filmyears__n" };
const _hoisted_23 = {
  class: "avh-filmyears__hide",
  title: "隐藏已在库、曾下载或有影片记忆（看过 / 不收藏）的作品"
};
const _hoisted_24 = {
  key: 1,
  class: "avh-films"
};
const _hoisted_25 = ["title", "aria-label", "onClick", "onKeydown", "onMouseenter"];
const _hoisted_26 = { class: "avh-film__ft" };
const _hoisted_27 = { class: "avh-film__fn" };
const _hoisted_28 = {
  key: 0,
  class: "avh-film__ftt"
};
const _hoisted_29 = { class: "avh-film__fd" };
const _hoisted_30 = {
  key: 0,
  class: "avh-tag avh-tag--lib"
};
const _hoisted_31 = ["title"];
const _hoisted_32 = {
  key: 3,
  class: "avh-morebar"
};
const _hoisted_33 = {
  key: 4,
  class: "avh-morebar"
};
const _hoisted_34 = { class: "avh-hint avh-morebar__tip" };
const _hoisted_35 = {
  key: 5,
  class: "avh-morebar"
};
const _hoisted_36 = { class: "avh-hint" };
const _hoisted_37 = { class: "avh-actors__toolbar" };
const _hoisted_38 = { class: "avh-hint" };
const _hoisted_39 = { class: "avh-favsort" };
const _hoisted_40 = ["aria-pressed", "onClick"];
const _hoisted_41 = { class: "avh-actors" };
const _hoisted_42 = {
  key: 0,
  class: "avh-hint avh-actors__empty"
};
const _hoisted_43 = { class: "avh-hint" };
const _hoisted_44 = {
  key: 0,
  class: "avh-loading"
};
const _hoisted_45 = {
  key: 2,
  class: "avh-hint"
};
const _hoisted_46 = {
  key: 0,
  class: "avh-actors avh-actors--pick"
};
const _hoisted_47 = {
  key: 1,
  class: "avh-hint"
};
const {computed,nextTick,onUnmounted,ref,watch} = await importShared('vue');
const FILM_PAGE = 30;
const FAVS_PAGE_SIZE = 60;
const ALL_LIMIT = 50;
const ALL_MAX_PAGES = 20;
const ALL_CONCURRENCY = 3;
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "ActorsView",
  props: {
    store: {},
    pluginId: { default: "" },
    api: { default: null },
    toast: {},
    focusActor: { default: "" }
  },
  emits: ["refreshSide", "openMovie"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const t = hostToast(props.toast);
    function filmTag(mv) {
      return seenBadge(mv);
    }
    function filmTagClass(tone) {
      if (tone === "downloading") return "avh-tag--dlg";
      if (tone === "downloaded") return "avh-tag--dl";
      if (tone === "discarded") return "avh-tag--disc";
      if (tone === "emby_deleted") return "avh-tag--del";
      return "avh-tag--seen";
    }
    const pageCache = actorPageCache(props.pluginId);
    const rankCache = actorRankCache(props.pluginId);
    async function apiGet(path, params) {
      const api = props.api;
      if (!api || typeof api.get !== "function") return { ok: false, message: "宿主请求器不可用" };
      try {
        const raw = await api.get(`plugin/${path}`, params ? { params } : void 0);
        const payload = raw && typeof raw === "object" && "success" in raw && "data" in raw ? raw.data : raw;
        if (payload && typeof payload === "object" && payload.success === false) {
          return { ok: false, message: String(payload.message || payload.detail || "接口返回失败") };
        }
        return { ok: true, payload };
      } catch (err) {
        return { ok: false, message: errorText(err) };
      }
    }
    const rootEl = ref(null);
    const actor = ref("");
    const actorYear = ref("");
    const loadingMore = ref(false);
    const pageRetrying = ref(false);
    const year = computed(() => actorYear.value);
    const favs = computed(
      () => Array.isArray(props.store.favs.value) ? props.store.favs.value : []
    );
    const hasFavs = computed(() => favs.value.length > 0);
    const favQuery = ref("");
    const FAV_SORTS = [
      { key: "fav", name: "收藏顺序" },
      { key: "sub", name: "已订阅优先" },
      { key: "name", name: "按名称排序" }
    ];
    const favSort = ref("fav");
    const subscribedActorNames = computed(() => {
      const out = /* @__PURE__ */ new Set();
      const subs = Array.isArray(props.store.subs.value) ? props.store.subs.value : [];
      for (const item of subs) {
        if (item.type !== "actor") continue;
        const name = String(item.name || "");
        if (name) out.add(name);
      }
      return out;
    });
    function isActorSubscribed(name) {
      const target = String(name || "");
      return target ? subscribedActorNames.value.has(target) : false;
    }
    const visibleFavs = computed(() => {
      const keyword = String(favQuery.value || "").trim().toLowerCase();
      const rows = keyword ? favs.value.filter((item) => {
        const name = String(item.name || "");
        return [name, String(item.zh || ""), aliasOf(name)].some(
          (field) => field.toLowerCase().indexOf(keyword) >= 0
        );
      }) : favs.value.slice();
      if (favSort.value === "sub") {
        return rows.slice().sort((a, b) => {
          const left = isActorSubscribed(String(a.name || "")) ? 0 : 1;
          const right = isActorSubscribed(String(b.name || "")) ? 0 : 1;
          return left - right;
        });
      }
      if (favSort.value === "name") {
        return rows.slice().sort((a, b) => {
          const left = splitActorName(String(a.name || ""), String(a.zh || "")).primary;
          const right = splitActorName(String(b.name || ""), String(b.zh || "")).primary;
          return left.localeCompare(right, "zh-Hans-CN");
        });
      }
      return rows;
    });
    const {
      rows: pagedRows,
      shown: shownRows,
      total: pagedTotal,
      hasMore: hasMoreRows,
      sentinel
    } = usePagedList(visibleFavs, { pageSize: FAVS_PAGE_SIZE });
    const pagedHint = computed(() => hasMoreRows.value ? `已显示 ${shownRows.value} / ${pagedTotal.value} 位 · 继续下滑自动加载` : `已全部加载（${pagedTotal.value} 位）`);
    function findFav(name) {
      return favs.value.filter((item) => item.name === name)[0] || null;
    }
    function actorAvatarOf(name) {
      const fav = findFav(name);
      if (fav && fav.avatar) return fav.avatar;
      const rank = rankCache.data;
      if (rank) {
        const hit = rank.filter((item) => item.name === name)[0];
        if (hit && hit.avatar) return hit.avatar;
      }
      const page = pageCache.get(`page:actor:${name}`);
      if (page && page.data && page.data.entity && page.data.entity.avatar) return page.data.entity.avatar;
      return "";
    }
    function favAvatar(item) {
      return String(item.avatar || actorAvatarOf(String(item.name || "")));
    }
    const aliases = computed(
      () => props.store.aliases && typeof props.store.aliases.value === "object" && props.store.aliases.value ? props.store.aliases.value : {}
    );
    function aliasOf(name) {
      return aliases.value[String(name || "")] || "";
    }
    const aliasDraft = ref(null);
    const aliasSaving = ref(false);
    function openAliasDialog() {
      if (!actor.value) return;
      aliasDraft.value = aliasOf(actor.value);
    }
    async function saveAlias() {
      const name = actor.value;
      if (!name || aliasDraft.value === null || aliasSaving.value) return;
      aliasSaving.value = true;
      try {
        const res = await props.store.setAlias(name, aliasDraft.value);
        if (!res.ok) {
          t.warning("保存备注失败");
          t.info(res.message || "请稍后重试");
          return;
        }
        t.success(res.message || "已保存备注");
        t.info(name);
        aliasDraft.value = null;
      } finally {
        aliasSaving.value = false;
      }
    }
    async function clearAlias() {
      const name = actor.value;
      if (!name || aliasSaving.value) return;
      aliasDraft.value = "";
      await saveAlias();
    }
    const pageEntry = computed(
      () => actor.value ? pageCache.get(`page:actor:${actor.value}`) || null : null
    );
    const pageLoading = computed(() => !!actor.value && !pageEntry.value);
    const pageError = computed(() => pageEntry.value ? pageEntry.value.error : "");
    const pageData = computed(() => pageEntry.value ? pageEntry.value.data : {});
    const entity = computed(() => pageData.value.entity || {});
    const movies = computed(
      () => Array.isArray(pageData.value.movies) ? pageData.value.movies : []
    );
    const displayName = computed(() => splitActorName(entity.value.name || actor.value, entity.value.zh));
    const faved = computed(() => !!findFav(actor.value));
    const sub = computed(
      () => (Array.isArray(props.store.subs.value) ? props.store.subs.value : []).filter(
        (item) => item.type === "actor" && item.name === actor.value
      )[0] || null
    );
    const yearInfo = computed(() => {
      const years = [];
      const yearCount = {};
      movies.value.forEach((mv) => {
        const value = String(mv.date || "").slice(0, 4);
        if (/^\d{4}$/.test(value)) {
          if (!yearCount[value]) {
            yearCount[value] = 0;
            years.push(value);
          }
          yearCount[value] += 1;
        }
      });
      return { years, yearCount };
    });
    const hideSeen = ref(false);
    const list = computed(() => {
      const byYear = year.value ? movies.value.filter((mv) => String(mv.date || "").slice(0, 4) === year.value) : movies.value;
      return hideSeen.value ? byYear.filter((mv) => !isSeenOrOwned(mv)) : byYear;
    });
    const hasMore = computed(() => !!pageData.value.hasMore);
    const totalCount = computed(() => Number(pageData.value.total || 0) || movies.value.length);
    const filmsTitle = computed(() => {
      const loaded = `作品史（按发行时间倒序，已加载 ${movies.value.length} 部`;
      const site = totalCount.value > movies.value.length ? ` / 站点记录 ${totalCount.value} 部` : "";
      const scope = year.value ? `，${year.value} 年 ${list.value.length} 部` : "";
      return `${loaded}${site}${scope}）`;
    });
    const moreLabel = computed(
      () => year.value ? `继续加载 ${FILM_PAGE} 部（往更早的年份找）` : `加载更多（已显示 ${movies.value.length} / 共 ${totalCount.value} 部）`
    );
    const filteredEmpty = computed(() => movies.value.length > 0 && list.value.length === 0);
    const filmsEmptyText = computed(() => {
      if (filteredEmpty.value) {
        return hasMore.value ? `已加载的 ${movies.value.length} 部都被「隐藏已看/在库」筛掉了，继续加载试试。` : "这个演员已加载的作品都已看过或在库（可关掉「隐藏已看/在库」查看）。";
      }
      if (!year.value) return "这位演员暂无作品数据。";
      if (hasMore.value) {
        return `已加载的 ${movies.value.length} 部里没有 ${year.value} 年的作品，继续加载试试。`;
      }
      return "该年份没有作品记录。";
    });
    async function loadPage(name, force = false) {
      const key = `page:actor:${name}`;
      if (!force && pageCache.has(key)) return;
      const res = await apiGet("actor", { name, page: 1, limit: FILM_PAGE });
      if (!res.ok) {
        putActorPage(props.pluginId, key, { error: res.message || "抓取失败，请稍后重试", data: {} });
        t.warning("演员抓取失败");
        t.info(res.message || "抓取失败，请稍后重试");
        return;
      }
      putActorPage(props.pluginId, key, { error: "", data: res.payload || {} });
    }
    function openActor(name) {
      const target = String(name || "");
      if (!target) return;
      actor.value = target;
      actorYear.value = "";
      allCapped.value = false;
      void loadPage(target);
      void nextTick(() => rootEl.value?.scrollIntoView({ block: "start" }));
    }
    function backToList() {
      actor.value = "";
    }
    watch(
      [actor, aliases],
      () => {
        if (aliasDraft.value === null) return;
        aliasDraft.value = aliasOf(actor.value);
      },
      { flush: "sync" }
    );
    async function retryPage() {
      const name = actor.value;
      if (!name) return;
      pageRetrying.value = true;
      allCapped.value = false;
      try {
        pageCache.delete(`page:actor:${name}`);
        await loadPage(name, true);
      } finally {
        pageRetrying.value = false;
      }
    }
    function pickYear(value) {
      actorYear.value = value;
    }
    function yearCountOf(items, target) {
      return items.filter((mv) => String(mv.date || "").slice(0, 4) === target).length;
    }
    async function loadMoreFilms() {
      const name = actor.value;
      const entry = pageEntry.value;
      if (!name || !entry || loadingMore.value || allLoading.value) return;
      const data = entry.data || {};
      const limit = Number(data.limit) || FILM_PAGE;
      const page = (Number(data.page) || 1) + 1;
      const before = year.value ? yearCountOf(movies.value, year.value) : 0;
      loadingMore.value = true;
      try {
        const res = await apiGet("actor", { name, page, limit });
        if (!res.ok) {
          t.warning("加载更多失败");
          t.info(res.message || "请稍后重试");
          return;
        }
        const next = res.payload || {};
        const base = Array.isArray(data.movies) ? data.movies : [];
        const seen = {};
        base.forEach((x) => {
          seen[`${x.id || ""}|${x.number || ""}`] = true;
        });
        const add = (next.movies || []).filter((x) => !seen[`${x.id || ""}|${x.number || ""}`]);
        data.movies = base.concat(add);
        data.page = page;
        data.hasMore = !!next.hasMore;
        data.total = next.total || data.total;
        data.entity = next.entity || data.entity;
        allCapped.value = false;
        if (actor.value !== name) return;
        if (year.value && yearCountOf(data.movies, year.value) === before) {
          t.warning("继续加载");
          t.info(`这一批没有 ${year.value} 年的作品，已加载 ${data.movies.length} 部`);
        }
      } finally {
        loadingMore.value = false;
      }
    }
    const allLoading = ref(false);
    const allStop = ref(false);
    const allPages = ref(0);
    const allCapped = ref(false);
    const allLabel = computed(() => {
      const loaded = movies.value.length;
      const total = totalCount.value;
      if (allLoading.value) {
        return total > loaded ? `⏸ 停止（已加载 ${loaded} / ${total} 部）` : `⏸ 停止（已加载 ${loaded} 部）`;
      }
      if (total > loaded) return `⏬ 加载全部（还有 ${total - loaded} 部）`;
      return "⏬ 加载全部";
    });
    async function loadAllFilms() {
      const name = actor.value;
      const entry = pageEntry.value;
      if (!name || !entry || loadingMore.value) return;
      if (allLoading.value) {
        allStop.value = true;
        return;
      }
      const data = entry.data || {};
      const loadedLimit = Number(data.limit) || FILM_PAGE;
      const loadedPage = Number(data.page) || 1;
      const resume = loadedLimit === ALL_LIMIT && loadedPage >= 1 && movies.value.length > 0;
      const startPage = resume ? loadedPage + 1 : 1;
      const base = movies.value.slice();
      const keyOf = (mv) => `${mv.id || ""}|${mv.number || ""}`;
      let merged = base;
      allLoading.value = true;
      allStop.value = false;
      allCapped.value = false;
      allPages.value = 0;
      let result;
      try {
        result = await fetchPagesConcurrently(
          async (page) => {
            const res = await apiGet("actor", { name, page, limit: ALL_LIMIT });
            if (!res.ok) return { ok: false, message: res.message || "请稍后重试" };
            const next = res.payload || {};
            data.limit = ALL_LIMIT;
            data.total = Number(next.total || 0) || data.total;
            data.entity = next.entity || data.entity;
            return {
              items: Array.isArray(next.movies) ? next.movies : [],
              hasMore: !!next.hasMore,
              total: Number(next.total || 0) || void 0
            };
          },
          {
            startPage,
            maxPages: ALL_MAX_PAGES,
            concurrency: ALL_CONCURRENCY,
            keyOf,
            // 切走演员 / 返回列表：立刻停发新页（已在飞的照常收，不会留悬挂 Promise）
            shouldStop: () => allStop.value || actor.value !== name,
            // 边抓边显示：每推进一页就写回缓存 → 列表当场变长，且**顺序严格不乱**
            onProgress: (items, page, pages) => {
              merged = mergePageProgress(base, items, keyOf);
              data.movies = merged;
              data.page = page;
              allPages.value = pages;
            }
          }
        );
      } finally {
        allLoading.value = false;
        allStop.value = false;
      }
      data.movies = merged;
      data.hasMore = hasMoreAfterFetch(result);
      allCapped.value = !!result?.capped;
      if (result?.error) {
        t.warning(allPages.value ? "「加载全部」中断" : "「加载全部」失败");
        t.info(result.error);
      }
      if (actor.value !== name) return;
      if (result?.stopped) t.info(`已停止，共加载 ${merged.length} 部`);
      if (allCapped.value) {
        t.info(`已一次拉满 ${ALL_MAX_PAGES * ALL_LIMIT} 部，再点「加载全部」可以继续`);
      }
    }
    async function setFav(name, zh, avatar, next) {
      if (next) {
        const res2 = await props.store.addFav(name, zh, avatar);
        if (!res2.ok) {
          t.warning("收藏失败");
          t.info(res2.message || "请稍后重试");
          return false;
        }
        t.success("已收藏");
        t.info(`${name} 会出现在「我的演员」里`);
        emit("refreshSide");
        return true;
      }
      const res = await props.store.delFav(name);
      if (!res.ok) {
        t.warning("取消收藏失败");
        t.info(res.message || "请稍后重试");
        return false;
      }
      t.warning("已取消收藏");
      t.info(name);
      emit("refreshSide");
      return true;
    }
    async function toggleFav() {
      const name = actor.value;
      if (!name) return;
      const wasFav = !!findFav(name);
      const avatar = String(entity.value.avatar || "") || actorAvatarOf(name);
      await setFav(name, String(entity.value.zh || ""), avatar, !wasFav);
    }
    const subscribing = ref(false);
    async function subscribeActor() {
      const name = actor.value;
      if (!name || sub.value || subscribing.value) return;
      subscribing.value = true;
      try {
        const res = await props.store.subscribeNumber(name, "actor");
        if (!res.ok) {
          t.warning("订阅失败");
          t.info(res.message || "请稍后重试");
          return;
        }
        if (!findFav(name)) {
          await props.store.addFav(name, String(entity.value.zh || ""), String(entity.value.avatar || ""));
        }
        t.success("订阅已创建");
        t.info(`${name} · 在「订阅」栏里可以看到它`);
        emit("refreshSide");
      } finally {
        subscribing.value = false;
      }
    }
    const checking = ref(false);
    async function checkActor() {
      const name = actor.value;
      if (!name || checking.value) return;
      checking.value = true;
      t.info(`正在检查 ${name}`);
      try {
        const res = await props.store.runCheck(name);
        if (!res.ok) {
          t.warning(`检查失败：${res.message || "请稍后重试"}`);
          return;
        }
        if (res.kind === "limited") {
          t.warning(res.message || "距上次检查不足间隔，已跳过");
        } else {
          t.success("检查完成");
          t.info(res.message || "检查完成");
        }
        emit("refreshSide");
      } finally {
        checking.value = false;
      }
    }
    function filmCover(mv) {
      return String(mv.cover || mv.thumb || "");
    }
    function picStyle(mv) {
      const src = filmCover(mv);
      if (!src) return void 0;
      return { "--bg": `url('${cssUrl(src)}')` };
    }
    function filmKey(mv, index) {
      return `${mv.number || ""}#${index}`;
    }
    function openFilm(mv) {
      const num = String(mv.number || "");
      if (!num) return;
      emit("openMovie", { number: num, id: String(mv.id || ""), seed: seedFromCard(mv) });
    }
    const prefetcher = createDetailPrefetcher(() => props.api);
    function prefetchFilm(mv) {
      prefetcher.enqueue(mv.number, mv.id);
    }
    watch(
      list,
      (items) => prefetcher.enqueueMany(items, PREFETCH_N),
      { immediate: true }
    );
    watch(actor, () => prefetcher.flush());
    onUnmounted(() => prefetcher.flush());
    watch(
      () => pagedRows.value.map((item) => favAvatar(item)).join("\n"),
      () => pagedRows.value.forEach((item) => warmImage(favAvatar(item))),
      { immediate: true }
    );
    const pickerOpen = ref(false);
    const pickerLoading = ref(false);
    const pickerError = ref("");
    const pickerRows = ref([]);
    const pickerQuery = ref("");
    const pickerAdded = ref([]);
    const addingName = ref("");
    function pickerFaved(name) {
      return pickerAdded.value.indexOf(name) >= 0 || !!findFav(name);
    }
    const pickerFiltered = computed(() => {
      const keyword = String(pickerQuery.value || "").trim().toLowerCase();
      if (!keyword) return pickerRows.value;
      return pickerRows.value.filter(
        (item) => [String(item.name || ""), String(item.zh || "")].some(
          (field) => field.toLowerCase().indexOf(keyword) >= 0
        )
      );
    });
    async function loadRank(force) {
      if (!force && rankCache.data) {
        pickerRows.value = rankCache.data.filter((item) => !findFav(item.name));
        return;
      }
      pickerLoading.value = true;
      pickerError.value = "";
      const res = await apiGet("actors");
      pickerLoading.value = false;
      if (!res.ok) {
        const message = res.message || "演员榜抓取失败，请稍后重试";
        rankCache.data = null;
        rankCache.error = message;
        pickerError.value = message;
        t.warning("演员榜抓取失败");
        t.info(res.message || "请稍后重试");
        return;
      }
      const payload = res.payload || {};
      const rawList = Array.isArray(payload.actors) ? payload.actors : Array.isArray(payload.data && payload.data.actors) ? payload.data.actors : [];
      const rankList = rawList.filter((item) => item && typeof item === "object").map((item) => ({
        name: String(item.name || ""),
        zh: String(item.zh || ""),
        avatar: String(item.avatar || "")
      })).filter((item) => !!item.name);
      rankCache.error = "";
      rankCache.data = rankList;
      pickerRows.value = rankList.filter((item) => !findFav(item.name));
    }
    async function openPicker() {
      pickerOpen.value = true;
      pickerAdded.value = [];
      pickerQuery.value = "";
      await loadRank(false);
    }
    async function retryRank() {
      rankCache.data = null;
      rankCache.error = "";
      pickerAdded.value = [];
      pickerQuery.value = "";
      await loadRank(true);
    }
    async function pickAdd(row) {
      const name = String(row.name || "");
      if (!name || pickerFaved(name) || addingName.value) return;
      addingName.value = name;
      try {
        const ok = await setFav(name, String(row.zh || ""), String(row.avatar || ""), true);
        if (ok) pickerAdded.value = [...pickerAdded.value, name];
      } finally {
        addingName.value = "";
      }
    }
    watch(
      () => props.focusActor,
      (name) => {
        if (name) openActor(name);
      },
      { immediate: true }
    );
    return (_ctx, _cache) => {
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_text_field = _resolveComponent("v-text-field");
      const _component_v_card_title = _resolveComponent("v-card-title");
      const _component_v_card_text = _resolveComponent("v-card-text");
      const _component_v_spacer = _resolveComponent("v-spacer");
      const _component_v_card_actions = _resolveComponent("v-card-actions");
      const _component_v_card = _resolveComponent("v-card");
      const _component_v_dialog = _resolveComponent("v-dialog");
      return _openBlock(), _createElementBlock("div", {
        ref_key: "rootEl",
        ref: rootEl,
        class: "avh-actors-view"
      }, [
        actor.value ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
          _createElementVNode("div", _hoisted_1, [
            _createVNode(_component_v_btn, {
              variant: "outlined",
              size: "small",
              onClick: backToList
            }, {
              default: _withCtx(() => _cache[9] || (_cache[9] = [
                _createTextVNode("← 返回")
              ])),
              _: 1
            })
          ]),
          pageLoading.value ? (_openBlock(), _createBlock(PosterGridSkeleton, {
            key: 0,
            count: 12,
            "min-width": 216
          })) : pageError.value ? (_openBlock(), _createBlock(ErrorState, {
            key: 1,
            message: pageError.value,
            retrying: pageRetrying.value,
            onRetry: retryPage
          }, null, 8, ["message", "retrying"])) : (_openBlock(), _createElementBlock(_Fragment, { key: 2 }, [
            _createElementVNode("div", _hoisted_2, [
              _createElementVNode("div", _hoisted_3, [
                _createVNode(Thumb, {
                  src: entity.value.avatar,
                  alt: actor.value,
                  "plugin-id": _ctx.pluginId
                }, null, 8, ["src", "alt", "plugin-id"])
              ]),
              _createElementVNode("div", _hoisted_4, [
                _createElementVNode("h2", _hoisted_5, _toDisplayString(displayName.value.primary), 1),
                displayName.value.secondary ? (_openBlock(), _createElementBlock("div", _hoisted_6, _toDisplayString(displayName.value.secondary), 1)) : _createCommentVNode("", true),
                aliasOf(actor.value) ? (_openBlock(), _createElementBlock("div", _hoisted_7, _toDisplayString(aliasOf(actor.value)), 1)) : _createCommentVNode("", true),
                _createElementVNode("div", _hoisted_8, [
                  entity.value.videos_count ? (_openBlock(), _createElementBlock("span", _hoisted_9, [
                    _cache[10] || (_cache[10] = _createElementVNode("b", null, "作品", -1)),
                    _createTextVNode(_toDisplayString(entity.value.videos_count), 1)
                  ])) : _createCommentVNode("", true),
                  entity.value.age ? (_openBlock(), _createElementBlock("span", _hoisted_10, [
                    _cache[11] || (_cache[11] = _createElementVNode("b", null, "年龄", -1)),
                    _createTextVNode(_toDisplayString(entity.value.age), 1)
                  ])) : _createCommentVNode("", true),
                  entity.value.birthday ? (_openBlock(), _createElementBlock("span", _hoisted_11, [
                    _cache[12] || (_cache[12] = _createElementVNode("b", null, "生日", -1)),
                    _createTextVNode(_toDisplayString(entity.value.birthday), 1)
                  ])) : _createCommentVNode("", true),
                  entity.value.height ? (_openBlock(), _createElementBlock("span", _hoisted_12, [
                    _cache[13] || (_cache[13] = _createElementVNode("b", null, "身高", -1)),
                    _createTextVNode(_toDisplayString(entity.value.height) + "cm", 1)
                  ])) : _createCommentVNode("", true),
                  entity.value.cup ? (_openBlock(), _createElementBlock("span", _hoisted_13, [
                    _cache[14] || (_cache[14] = _createElementVNode("b", null, "罩杯", -1)),
                    _createTextVNode(_toDisplayString(entity.value.cup), 1)
                  ])) : _createCommentVNode("", true),
                  entity.value.birthplace ? (_openBlock(), _createElementBlock("span", _hoisted_14, [
                    _cache[15] || (_cache[15] = _createElementVNode("b", null, "出身", -1)),
                    _createTextVNode(_toDisplayString(entity.value.birthplace), 1)
                  ])) : _createCommentVNode("", true),
                  entity.value.instagram ? (_openBlock(), _createElementBlock("span", _hoisted_15, [
                    _cache[16] || (_cache[16] = _createElementVNode("b", null, "IG", -1)),
                    _createTextVNode(_toDisplayString(entity.value.instagram), 1)
                  ])) : _createCommentVNode("", true),
                  _createElementVNode("span", _hoisted_16, [
                    _cache[17] || (_cache[17] = _createElementVNode("b", null, "本次返回作品", -1)),
                    _createTextVNode(_toDisplayString(movies.value.length) + " 部", 1)
                  ])
                ]),
                _createElementVNode("div", _hoisted_17, [
                  _createVNode(_component_v_btn, {
                    color: sub.value ? void 0 : "primary",
                    variant: sub.value ? "outlined" : "flat",
                    size: "small",
                    loading: subscribing.value,
                    disabled: !!sub.value || subscribing.value,
                    onClick: subscribeActor
                  }, {
                    default: _withCtx(() => [
                      _createTextVNode(_toDisplayString(sub.value ? "✓ 已订阅新片" : "📌 订阅该演员的新片"), 1)
                    ]),
                    _: 1
                  }, 8, ["color", "variant", "loading", "disabled"]),
                  _createVNode(_component_v_btn, {
                    color: "primary",
                    variant: "tonal",
                    size: "small",
                    loading: checking.value,
                    onClick: checkActor
                  }, {
                    default: _withCtx(() => _cache[18] || (_cache[18] = [
                      _createTextVNode("⚡ 检查她的新片")
                    ])),
                    _: 1
                  }, 8, ["loading"]),
                  _createVNode(_component_v_btn, {
                    variant: "outlined",
                    size: "small",
                    onClick: toggleFav
                  }, {
                    default: _withCtx(() => [
                      _createTextVNode(_toDisplayString(faved.value ? "★ 已收藏" : "☆ 收藏该演员"), 1)
                    ]),
                    _: 1
                  }),
                  _createVNode(_component_v_btn, {
                    variant: "outlined",
                    size: "small",
                    onClick: openAliasDialog
                  }, {
                    default: _withCtx(() => _cache[19] || (_cache[19] = [
                      _createTextVNode("✎ 备注")
                    ])),
                    _: 1
                  })
                ])
              ])
            ]),
            _createElementVNode("div", _hoisted_18, _toDisplayString(filmsTitle.value), 1),
            yearInfo.value.years.length > 1 ? (_openBlock(), _createElementBlock("div", _hoisted_19, [
              _createElementVNode("button", {
                type: "button",
                class: _normalizeClass({ "avh-filmyears__on": !year.value }),
                "aria-pressed": !year.value,
                onClick: _cache[0] || (_cache[0] = ($event) => pickYear(""))
              }, "全部 " + _toDisplayString(movies.value.length) + _toDisplayString(hasMore.value ? "+" : ""), 11, _hoisted_20),
              (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(yearInfo.value.years, (y) => {
                return _openBlock(), _createElementBlock("button", {
                  key: y,
                  type: "button",
                  class: _normalizeClass({ "avh-filmyears__on": year.value === y }),
                  "aria-pressed": year.value === y,
                  onClick: ($event) => pickYear(y)
                }, [
                  _createTextVNode(_toDisplayString(y), 1),
                  _createElementVNode("span", _hoisted_22, _toDisplayString(" " + yearInfo.value.yearCount[y]), 1)
                ], 10, _hoisted_21);
              }), 128))
            ])) : _createCommentVNode("", true),
            _createElementVNode("label", _hoisted_23, [
              _withDirectives(_createElementVNode("input", {
                "onUpdate:modelValue": _cache[1] || (_cache[1] = ($event) => hideSeen.value = $event),
                type: "checkbox",
                class: "avh-filmyears__hidebox"
              }, null, 512), [
                [_vModelCheckbox, hideSeen.value]
              ]),
              _cache[20] || (_cache[20] = _createTextVNode(" 隐藏已看/在库 "))
            ]),
            list.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_24, [
              (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(list.value, (mv, index) => {
                return _openBlock(), _createElementBlock("div", {
                  key: filmKey(mv, index),
                  class: "avh-film",
                  title: mv.title || mv.number || "",
                  role: "button",
                  tabindex: "0",
                  "aria-label": `打开 ${mv.number || "影片"} 详情`,
                  onClick: ($event) => openFilm(mv),
                  onKeydown: [
                    _withKeys(_withModifiers(($event) => openFilm(mv), ["prevent"]), ["enter"]),
                    _withKeys(_withModifiers(($event) => openFilm(mv), ["prevent"]), ["space"])
                  ],
                  onMouseenter: ($event) => prefetchFilm(mv)
                }, [
                  _createElementVNode("div", {
                    class: "avh-film__pic",
                    style: _normalizeStyle(picStyle(mv))
                  }, [
                    _createVNode(Thumb, {
                      variant: "thumb",
                      src: filmCover(mv),
                      alt: mv.number || "",
                      "plugin-id": _ctx.pluginId
                    }, null, 8, ["src", "alt", "plugin-id"])
                  ], 4),
                  _createElementVNode("div", _hoisted_26, [
                    _createElementVNode("div", _hoisted_27, _toDisplayString(mv.number || ""), 1),
                    mv.title ? (_openBlock(), _createElementBlock("div", _hoisted_28, _toDisplayString(mv.title), 1)) : _createCommentVNode("", true),
                    _createElementVNode("div", _hoisted_29, [
                      _createElementVNode("span", null, _toDisplayString(mv.date || ""), 1),
                      _createElementVNode("span", {
                        class: _normalizeClass(["avh-tag", { "avh-tag--on": !!mv.cnsub }])
                      }, _toDisplayString(mv.cnsub ? "中字" : "无中字"), 3),
                      _createElementVNode("span", null, "🧲 " + _toDisplayString(mv.magnets || 0), 1),
                      mv.lib ? (_openBlock(), _createElementBlock("span", _hoisted_30, "已入库")) : _createCommentVNode("", true),
                      filmTag(mv) ? (_openBlock(), _createElementBlock("span", {
                        key: 1,
                        class: _normalizeClass(["avh-tag", filmTagClass(filmTag(mv)?.tone || "")]),
                        title: filmTag(mv)?.tooltip || ""
                      }, _toDisplayString(filmTag(mv)?.text || ""), 11, _hoisted_31)) : _createCommentVNode("", true)
                    ])
                  ])
                ], 40, _hoisted_25);
              }), 128))
            ])) : _createCommentVNode("", true),
            !list.value.length ? (_openBlock(), _createBlock(EmptyState, {
              key: 2,
              text: filmsEmptyText.value
            }, null, 8, ["text"])) : _createCommentVNode("", true),
            hasMore.value ? (_openBlock(), _createElementBlock("div", _hoisted_32, [
              _createVNode(_component_v_btn, {
                variant: "outlined",
                size: "small",
                loading: loadingMore.value,
                disabled: allLoading.value,
                onClick: loadMoreFilms
              }, {
                default: _withCtx(() => [
                  _createTextVNode(_toDisplayString(moreLabel.value), 1)
                ]),
                _: 1
              }, 8, ["loading", "disabled"]),
              _createVNode(_component_v_btn, {
                variant: allLoading.value ? "outlined" : "tonal",
                color: allLoading.value ? "warning" : "primary",
                size: "small",
                disabled: loadingMore.value,
                onClick: loadAllFilms
              }, {
                default: _withCtx(() => [
                  _createTextVNode(_toDisplayString(allLabel.value), 1)
                ]),
                _: 1
              }, 8, ["variant", "color", "disabled"])
            ])) : _createCommentVNode("", true),
            allCapped.value ? (_openBlock(), _createElementBlock("div", _hoisted_33, [
              _createElementVNode("span", _hoisted_34, " 已一次拉满 " + _toDisplayString(ALL_MAX_PAGES * ALL_LIMIT) + " 部， 再点一次「加载全部」可以接着往下拉。 ", 1)
            ])) : !hasMore.value && movies.value.length > FILM_PAGE ? (_openBlock(), _createElementBlock("div", _hoisted_35, [
              _createElementVNode("span", _hoisted_36, "已加载全部 " + _toDisplayString(movies.value.length) + " 部", 1)
            ])) : _createCommentVNode("", true)
          ], 64))
        ], 64)) : (_openBlock(), _createElementBlock(_Fragment, { key: 1 }, [
          hasFavs.value ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
            _createElementVNode("div", _hoisted_37, [
              _createElementVNode("span", _hoisted_38, "共 " + _toDisplayString(favs.value.length) + " 位", 1),
              _createVNode(_component_v_text_field, {
                modelValue: favQuery.value,
                "onUpdate:modelValue": _cache[2] || (_cache[2] = ($event) => favQuery.value = $event),
                class: "avh-actors__search",
                density: "compact",
                variant: "outlined",
                "hide-details": "",
                clearable: "",
                "single-line": "",
                "prepend-inner-icon": "mdi-magnify",
                placeholder: "搜索演员原名 / 中文名 / 备注…",
                "aria-label": "按演员原名、中文名或备注过滤收藏"
              }, null, 8, ["modelValue"]),
              _createElementVNode("div", _hoisted_39, [
                (_openBlock(), _createElementBlock(_Fragment, null, _renderList(FAV_SORTS, (item) => {
                  return _createElementVNode("button", {
                    key: item.key,
                    type: "button",
                    class: _normalizeClass({ "avh-favsort__on": favSort.value === item.key }),
                    "aria-pressed": favSort.value === item.key,
                    onClick: ($event) => favSort.value = item.key
                  }, _toDisplayString(item.name), 11, _hoisted_40);
                }), 64))
              ]),
              _cache[22] || (_cache[22] = _createElementVNode("div", { class: "avh-actors__spacer" }, null, -1)),
              _createVNode(_component_v_btn, {
                variant: "outlined",
                size: "small",
                onClick: openPicker
              }, {
                default: _withCtx(() => _cache[21] || (_cache[21] = [
                  _createTextVNode("➕ 添加演员")
                ])),
                _: 1
              })
            ]),
            _createElementVNode("div", _hoisted_41, [
              (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(_unref(pagedRows), (item) => {
                return _openBlock(), _createBlock(ActorRow, {
                  key: item.name,
                  name: String(item.name || ""),
                  zh: item.zh || "",
                  avatar: favAvatar(item),
                  "plugin-id": _ctx.pluginId,
                  alias: aliasOf(String(item.name || "")),
                  subscribed: isActorSubscribed(String(item.name || "")),
                  onSelect: openActor
                }, null, 8, ["name", "zh", "avatar", "plugin-id", "alias", "subscribed"]);
              }), 128))
            ]),
            !visibleFavs.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_42, "没有匹配的演员。")) : _createCommentVNode("", true),
            _createElementVNode("div", {
              ref_key: "sentinel",
              ref: sentinel,
              class: "avh-actors__more"
            }, [
              _createElementVNode("span", _hoisted_43, _toDisplayString(pagedHint.value), 1)
            ], 512)
          ], 64)) : (_openBlock(), _createBlock(EmptyState, {
            key: 1,
            text: "还没有收藏演员"
          }, {
            default: _withCtx(() => [
              _createVNode(_component_v_btn, {
                color: "primary",
                variant: "flat",
                onClick: openPicker
              }, {
                default: _withCtx(() => _cache[23] || (_cache[23] = [
                  _createTextVNode("➕ 从演员榜挑选")
                ])),
                _: 1
              })
            ]),
            _: 1
          }))
        ], 64)),
        _createVNode(_component_v_dialog, {
          modelValue: pickerOpen.value,
          "onUpdate:modelValue": _cache[5] || (_cache[5] = ($event) => pickerOpen.value = $event),
          "max-width": "880",
          scrollable: "",
          attach: "body"
        }, {
          default: _withCtx(() => [
            _createVNode(_component_v_card, null, {
              default: _withCtx(() => [
                _createVNode(_component_v_card_title, { class: "d-flex align-center" }, {
                  default: _withCtx(() => _cache[24] || (_cache[24] = [
                    _createTextVNode("从演员榜挑选")
                  ])),
                  _: 1
                }),
                _createVNode(_component_v_card_text, null, {
                  default: _withCtx(() => [
                    pickerLoading.value ? (_openBlock(), _createElementBlock("div", _hoisted_44, "正在抓取演员榜…")) : pickerError.value ? (_openBlock(), _createBlock(ErrorState, {
                      key: 1,
                      message: pickerError.value,
                      retrying: pickerLoading.value,
                      onRetry: retryRank
                    }, null, 8, ["message", "retrying"])) : !pickerRows.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_45, "演员榜里的人都已收藏。")) : (_openBlock(), _createElementBlock(_Fragment, { key: 3 }, [
                      _createVNode(_component_v_text_field, {
                        modelValue: pickerQuery.value,
                        "onUpdate:modelValue": _cache[3] || (_cache[3] = ($event) => pickerQuery.value = $event),
                        class: "avh-actorpick__q",
                        density: "compact",
                        variant: "outlined",
                        "hide-details": "",
                        clearable: "",
                        "single-line": "",
                        "prepend-inner-icon": "mdi-magnify",
                        placeholder: "搜索演员原名 / 中文名…",
                        "aria-label": "按演员原名或中文名过滤演员榜"
                      }, null, 8, ["modelValue"]),
                      _cache[25] || (_cache[25] = _createElementVNode("div", { class: "avh-actorpick__tip avh-hint" }, "点 ➕ 加入收藏", -1)),
                      pickerFiltered.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_46, [
                        (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(pickerFiltered.value, (row) => {
                          return _openBlock(), _createBlock(ActorRow, {
                            key: row.name,
                            picker: "",
                            name: String(row.name || ""),
                            zh: row.zh || "",
                            avatar: row.avatar || "",
                            "plugin-id": _ctx.pluginId,
                            favorited: pickerFaved(String(row.name || "")),
                            adding: addingName.value === String(row.name || ""),
                            onAdd: ($event) => pickAdd(row)
                          }, null, 8, ["name", "zh", "avatar", "plugin-id", "favorited", "adding", "onAdd"]);
                        }), 128))
                      ])) : (_openBlock(), _createElementBlock("div", _hoisted_47, "没有匹配的演员。"))
                    ], 64))
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_actions, null, {
                  default: _withCtx(() => [
                    _createVNode(_component_v_spacer),
                    _createVNode(_component_v_btn, {
                      color: "error",
                      variant: "outlined",
                      onClick: _cache[4] || (_cache[4] = ($event) => pickerOpen.value = false)
                    }, {
                      default: _withCtx(() => _cache[26] || (_cache[26] = [
                        _createTextVNode("关闭")
                      ])),
                      _: 1
                    })
                  ]),
                  _: 1
                })
              ]),
              _: 1
            })
          ]),
          _: 1
        }, 8, ["modelValue"]),
        actor.value ? (_openBlock(), _createBlock(BackToTop, { key: 2 })) : _createCommentVNode("", true),
        _createVNode(_component_v_dialog, {
          "model-value": aliasDraft.value !== null,
          "max-width": "460",
          attach: "body",
          "onUpdate:modelValue": _cache[8] || (_cache[8] = (value) => {
            if (!value) aliasDraft.value = null;
          })
        }, {
          default: _withCtx(() => [
            _createVNode(_component_v_card, null, {
              default: _withCtx(() => [
                _createVNode(_component_v_card_title, { class: "d-flex align-center" }, {
                  default: _withCtx(() => [
                    _createTextVNode("备注：" + _toDisplayString(actor.value), 1)
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_text, null, {
                  default: _withCtx(() => [
                    _createVNode(_component_v_text_field, {
                      "model-value": aliasDraft.value ?? "",
                      label: "备注名",
                      placeholder: "例如：桥本有菜",
                      variant: "outlined",
                      density: "comfortable",
                      autofocus: "",
                      "hide-details": "",
                      "onUpdate:modelValue": _cache[6] || (_cache[6] = (value) => aliasDraft.value = String(value ?? ""))
                    }, null, 8, ["model-value"]),
                    _cache[27] || (_cache[27] = _createElementVNode("div", {
                      class: "avh-hint",
                      style: { "margin-top": "8px" }
                    }, " 只影响界面显示，原名不变；清空后保存即等于清除备注。 ", -1))
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_actions, null, {
                  default: _withCtx(() => [
                    _createVNode(_component_v_btn, {
                      variant: "outlined",
                      size: "small",
                      disabled: aliasSaving.value || !aliasOf(actor.value),
                      onClick: clearAlias
                    }, {
                      default: _withCtx(() => _cache[28] || (_cache[28] = [
                        _createTextVNode("清除")
                      ])),
                      _: 1
                    }, 8, ["disabled"]),
                    _createVNode(_component_v_spacer),
                    _createVNode(_component_v_btn, {
                      variant: "outlined",
                      onClick: _cache[7] || (_cache[7] = ($event) => aliasDraft.value = null)
                    }, {
                      default: _withCtx(() => _cache[29] || (_cache[29] = [
                        _createTextVNode("取消")
                      ])),
                      _: 1
                    }),
                    _createVNode(_component_v_btn, {
                      color: "primary",
                      variant: "flat",
                      loading: aliasSaving.value,
                      onClick: saveAlias
                    }, {
                      default: _withCtx(() => _cache[30] || (_cache[30] = [
                        _createTextVNode("保存")
                      ])),
                      _: 1
                    }, 8, ["loading"])
                  ]),
                  _: 1
                })
              ]),
              _: 1
            })
          ]),
          _: 1
        }, 8, ["model-value"])
      ], 512);
    };
  }
});

const ActorsView = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-389d7e62"]]);

export { ActorsView as default };
