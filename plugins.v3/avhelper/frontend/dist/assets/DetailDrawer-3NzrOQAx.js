import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { E as EmptyState } from './EmptyState-v-gSJQvE.js';
import { E as ErrorState } from './ErrorState-ClfMNbBd.js';
import { T as Thumb } from './Thumb-DaFW_eAt.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';
import { h as hostToast } from './usePluginApi-BjaE5nzs.js';
import { s as splitActorName } from './actorName-Dwo9_xIK.js';
import { c as createLibraryRefresher } from './libraryRefresh-D9H2rizj.js';
import { p as pushBottomToast, a as playBottomToasts } from './bottomToast-BaSx_bbH.js';
import { c as cssUrl } from './cssUrl-BPDSSGOV.js';
import { s as safeUrl } from './safeUrl-DQNyFKuT.js';
import { a as cachedDetail, l as longState, p as putDetailError, b as putDetail, f as fetchLongUrl, s as setLongUrl, d as dropDetail } from './prefetchDetail-DgM0Hk7e.js';
import { r as rankCache } from './discoverCache-CGxtdC3A.js';

const {defineComponent:_defineComponent$1} = await importShared('vue');

const {createElementVNode:_createElementVNode$1,toDisplayString:_toDisplayString$1,openBlock:_openBlock$1,createElementBlock:_createElementBlock$1,createCommentVNode:_createCommentVNode$1,resolveComponent:_resolveComponent$1,withKeys:_withKeys,withCtx:_withCtx$1,createBlock:_createBlock$1} = await importShared('vue');

const _hoisted_1$1 = ["src"];
const _hoisted_2$1 = { class: "avh-lb__ctr" };
const {onBeforeUnmount: onBeforeUnmount$1,onMounted: onMounted$1,ref: ref$1} = await importShared('vue');

const _sfc_main$1 = /* @__PURE__ */ _defineComponent$1({
  __name: "Lightbox",
  emits: ["closed"],
  setup(__props, { expose: __expose, emit: __emit }) {
    const open = ref$1(false);
    const list = ref$1([]);
    const idx = ref$1(0);
    const failed = ref$1(false);
    const emit = __emit;
    function show(index) {
      idx.value = index;
      failed.value = false;
    }
    function openAt(images, index = 0) {
      const items = (images || []).filter(Boolean).map((item) => String(item));
      if (!items.length) return;
      list.value = items;
      let next = Number(index) || 0;
      if (next < 0) next = items.length - 1;
      if (next < 0 || next >= items.length) next = 0;
      show(next);
      open.value = true;
    }
    function step(delta) {
      const total = list.value.length;
      if (!total) return;
      show(((idx.value + delta + total) % total + total) % total);
    }
    function close() {
      open.value = false;
      emit("closed");
    }
    function onImgError() {
      failed.value = true;
    }
    function onKeydown(event) {
      if (!open.value) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        step(-1);
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        step(1);
      }
    }
    onMounted$1(() => document.addEventListener("keydown", onKeydown, true));
    onBeforeUnmount$1(() => document.removeEventListener("keydown", onKeydown, true));
    function onBackdrop(event) {
      if (event.target === event.currentTarget) close();
    }
    const isOpen = () => open.value;
    __expose({ openAt, step, close, isOpen });
    return (_ctx, _cache) => {
      const _component_v_overlay = _resolveComponent$1("v-overlay");
      return _openBlock$1(), _createBlock$1(_component_v_overlay, {
        modelValue: open.value,
        "onUpdate:modelValue": _cache[2] || (_cache[2] = ($event) => open.value = $event),
        "z-index": 3e3,
        class: "avh-lb-overlay",
        onKeydown: _withKeys(close, ["esc"])
      }, {
        default: _withCtx$1(() => [
          open.value ? (_openBlock$1(), _createElementBlock$1("div", {
            key: 0,
            class: "avh-lb",
            onClick: onBackdrop
          }, [
            _createElementVNode$1("img", {
              class: "avh-lb__img",
              src: list.value[idx.value] || "",
              alt: "",
              onError: onImgError
            }, null, 40, _hoisted_1$1),
            _createElementVNode$1("div", {
              class: "avh-lb__nav avh-lb__prev",
              role: "button",
              "aria-label": "上一张",
              onClick: _cache[0] || (_cache[0] = ($event) => step(-1))
            }, "‹"),
            _createElementVNode$1("div", {
              class: "avh-lb__nav avh-lb__next",
              role: "button",
              "aria-label": "下一张",
              onClick: _cache[1] || (_cache[1] = ($event) => step(1))
            }, "›"),
            _createElementVNode$1("div", _hoisted_2$1, _toDisplayString$1(idx.value + 1) + " / " + _toDisplayString$1(list.value.length) + _toDisplayString$1(failed.value ? "（图片加载失败）" : ""), 1),
            _createElementVNode$1("div", {
              class: "avh-lb__close",
              role: "button",
              "aria-label": "关闭",
              onClick: close
            }, "✕")
          ])) : _createCommentVNode$1("", true)
        ]),
        _: 1
      }, 8, ["modelValue"]);
    };
  }
});

const Lightbox = /* @__PURE__ */ _export_sfc(_sfc_main$1, [["__scopeId", "data-v-174e2165"]]);

const {defineComponent:_defineComponent} = await importShared('vue');

const {toDisplayString:_toDisplayString,createElementVNode:_createElementVNode,createTextVNode:_createTextVNode,resolveComponent:_resolveComponent,withCtx:_withCtx,openBlock:_openBlock,createBlock:_createBlock,createCommentVNode:_createCommentVNode,createVNode:_createVNode,createElementBlock:_createElementBlock,unref:_unref,Fragment:_Fragment,renderList:_renderList,normalizeClass:_normalizeClass,normalizeStyle:_normalizeStyle} = await importShared('vue');

const _hoisted_1 = { class: "avh-detail__head" };
const _hoisted_2 = { class: "avh-detail__title" };
const _hoisted_3 = { class: "avh-hero" };
const _hoisted_4 = { class: "avh-hero__big" };
const _hoisted_5 = ["src", "alt"];
const _hoisted_6 = {
  key: 1,
  class: "avh-hint"
};
const _hoisted_7 = { class: "avh-hero__info" };
const _hoisted_8 = { class: "avh-hero__num" };
const _hoisted_9 = {
  key: 0,
  class: "avh-librow"
};
const _hoisted_10 = ["href"];
const _hoisted_11 = {
  key: 1,
  class: "avh-dlrow"
};
const _hoisted_12 = {
  key: 2,
  class: "avh-hero__ttl"
};
const _hoisted_13 = { class: "avh-actorchips" };
const _hoisted_14 = ["title", "onClick"];
const _hoisted_15 = { class: "avh-actorchip__body" };
const _hoisted_16 = { class: "avh-actorchip__nm" };
const _hoisted_17 = {
  key: 0,
  class: "avh-actorchip__zh"
};
const _hoisted_18 = {
  key: 1,
  class: "avh-actorchip__alias"
};
const _hoisted_19 = {
  key: 1,
  class: "avh-hint"
};
const _hoisted_20 = { class: "avh-kv" };
const _hoisted_21 = {
  key: 0,
  style: { "color": "rgb(var(--v-theme-success))" }
};
const _hoisted_22 = {
  key: 1,
  class: "avh-hint"
};
const _hoisted_23 = { key: 0 };
const _hoisted_24 = { key: 1 };
const _hoisted_25 = { class: "avh-acts" };
const _hoisted_26 = { class: "avh-secttl" };
const _hoisted_27 = { class: "avh-shots" };
const _hoisted_28 = ["onClick"];
const _hoisted_29 = {
  key: 0,
  class: "avh-shot__noimg"
};
const _hoisted_30 = {
  key: 1,
  class: "avh-hint"
};
const _hoisted_31 = { class: "avh-secttl" };
const _hoisted_32 = { key: 0 };
const _hoisted_33 = { class: "avh-mag__mg" };
const _hoisted_34 = { class: "avh-mag__mn" };
const _hoisted_35 = { class: "avh-mag__mh" };
const _hoisted_36 = {
  key: 0,
  class: "avh-tag avh-tag--pref"
};
const _hoisted_37 = {
  key: 1,
  class: "avh-tag"
};
const _hoisted_38 = {
  key: 0,
  class: "avh-mag__mh avh-mag__mh--link"
};
const _hoisted_39 = ["href"];
const _hoisted_40 = {
  key: 1,
  class: "avh-hint"
};
const _hoisted_41 = { class: "avh-longwrap" };
const _hoisted_42 = {
  key: 0,
  class: "avh-longerr"
};
const _hoisted_43 = {
  key: 0,
  class: "avh-longerr__url"
};
const _hoisted_44 = { class: "avh-longerr__act" };
const _hoisted_45 = ["src", "width", "height"];
const _hoisted_46 = {
  key: 2,
  class: "avh-hint"
};
const _hoisted_47 = {
  key: 3,
  class: "avh-hint"
};
const _hoisted_48 = {
  key: 2,
  class: "avh-hero"
};
const _hoisted_49 = { class: "avh-hero__big" };
const _hoisted_50 = {
  key: 1,
  class: "avh-hint"
};
const _hoisted_51 = { class: "avh-hero__info" };
const _hoisted_52 = { class: "avh-hero__num" };
const _hoisted_53 = { class: "avh-kv" };
const _hoisted_54 = { key: 0 };
const _hoisted_55 = { key: 1 };
const {computed,nextTick,onBeforeUnmount,onMounted,ref,watch} = await importShared('vue');
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "DetailDrawer",
  props: {
    open: { type: Boolean, default: false },
    number: { default: "" },
    id: { default: "" },
    store: {},
    pluginId: { default: "" },
    api: { default: null },
    toast: {}
  },
  emits: ["close", "openActor", "refreshSide"],
  setup(__props, { expose: __expose, emit: __emit }) {
    const props = __props;
    const emit = __emit;
    function onKeydown(event) {
      if (event.key !== "Escape" || !props.open) return;
      if (lightbox.value?.isOpen?.()) return;
      emit("close");
    }
    onMounted(() => document.addEventListener("keydown", onKeydown, true));
    onBeforeUnmount(() => document.removeEventListener("keydown", onKeydown, true));
    const t = hostToast(props.toast);
    const { isRefreshing: isLibraryRefreshing, refreshItem: refreshLibraryItem } = createLibraryRefresher(
      () => props.api,
      t
    );
    const IMG_FALLBACK = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><rect width="100%" height="100%" fill="#1c232d"/><text x="50%" y="50%" fill="#6b7887" font-size="16" text-anchor="middle">图片加载失败</text></svg>'
    );
    let freshNumber = "";
    const bodyEl = ref(null);
    const lightbox = ref(null);
    function scrollHostOf(el) {
      if (!el) return null;
      const root = el.closest(".v-navigation-drawer") || el.closest(".avh-detail");
      let node = el;
      while (node) {
        if (node.scrollHeight - node.clientHeight > 1) return node;
        if (node === root) break;
        node = node.parentElement;
      }
      return el;
    }
    function scrollTopIfFresh() {
      if (freshNumber !== activeNumber.value) return;
      freshNumber = "";
      const el = bodyEl.value;
      if (!el) return;
      el.scrollTop = 0;
      const host = scrollHostOf(el);
      if (host && host !== el) host.scrollTop = 0;
    }
    const activeNumber = computed(() => String(props.number || ""));
    const lastId = ref("");
    const fetching = ref(false);
    const entry = computed(() => activeNumber.value ? cachedDetail(activeNumber.value) : void 0);
    const detail = computed(() => entry.value && entry.value.data || {});
    const movie = computed(() => detail.value.movie || {});
    const actors = computed(() => Array.isArray(detail.value.actors) ? detail.value.actors : []);
    const previews = computed(
      () => Array.isArray(detail.value.previews) ? detail.value.previews : []
    );
    const magnets = computed(() => Array.isArray(detail.value.magnets) ? detail.value.magnets : []);
    const num = computed(() => String(movie.value.number || activeNumber.value || ""));
    const lightboxImages = computed(
      () => [String(movie.value.cover || ""), ...previews.value.map((item) => String(item || ""))].filter(Boolean)
    );
    const detailError = computed(() => String(entry.value && entry.value.error || ""));
    const hasDetail = computed(() => !!entry.value && !entry.value.error);
    function findMovie(number) {
      if (!number) return null;
      for (const item of rankCache.values()) {
        const list = item && Array.isArray(item.data) ? item.data : null;
        if (!list) continue;
        const hit = list.filter((movie2) => movie2 && String(movie2.number || "") === number)[0];
        if (hit) return hit;
      }
      return null;
    }
    const skeletonMovie = computed(() => findMovie(activeNumber.value) || {});
    function findFav(name) {
      const list = props.store.favs.value || [];
      return list.filter((item) => String(item.name || "") === name)[0] || null;
    }
    function displayNames(name, zh) {
      const names = splitActorName(name, zh);
      return { primaryName: names.primary, secondaryName: names.secondary };
    }
    const actorChips = computed(() => {
      if (actors.value.length) {
        return actors.value.map((item) => {
          const name = String(item?.name || "");
          const zh = String(item?.zh || "");
          return {
            name,
            zh,
            avatar: String(item?.avatar || ""),
            alias: aliasOf(name),
            ...displayNames(name, zh)
          };
        });
      }
      const single = String(movie.value.actor || "");
      if (single) {
        return [{
          name: single,
          zh: "",
          avatar: String(movie.value.actor_avatar || ""),
          alias: aliasOf(single),
          ...displayNames(single, "")
        }];
      }
      return [];
    });
    const primaryActor = computed(
      () => String(movie.value.actor || actorChips.value[0]?.name || "")
    );
    const faved = computed(() => primaryActor.value ? !!findFav(primaryActor.value) : false);
    const title = computed(() => `影片详情 · ${activeNumber.value}`);
    function aliasOf(name) {
      const key = String(name || "");
      if (!key) return "";
      return String(props.store?.aliases?.value?.[key] || "");
    }
    const coverSrc = ref("");
    function syncCover() {
      coverSrc.value = String(movie.value.cover || movie.value.thumb || "");
    }
    function onCoverError() {
      const thumb = String(movie.value.thumb || "");
      if (thumb && coverSrc.value !== thumb) {
        coverSrc.value = thumb;
        return;
      }
      if (coverSrc.value !== IMG_FALLBACK) coverSrc.value = IMG_FALLBACK;
    }
    async function fetchDetail() {
      const number = activeNumber.value;
      if (!number || fetching.value) return;
      fetching.value = true;
      try {
        const res = await fetchDetailRaw(number, number === activeNumber.value ? lastId.value : "");
        if (!res.ok) {
          putDetailError(number, res.message || "抓取失败，请稍后重试");
          t.warning("详情抓取失败");
          t.info(res.message || "抓取失败，请稍后重试");
          return;
        }
        putDetail(number, res.data);
      } finally {
        fetching.value = false;
        void nextTick(() => scrollTopIfFresh());
      }
    }
    async function fetchDetailRaw(number, id) {
      const api = props.api;
      if (!api || typeof api.get !== "function") return { ok: false, message: "宿主请求器不可用" };
      const params = { number };
      if (id) params.id = id;
      try {
        const raw = await api.get("plugin/detail", { params });
        const payload = raw && typeof raw === "object" && "data" in raw ? raw.data : raw;
        if (payload && typeof payload === "object" && payload.success === false) {
          return { ok: false, message: String(payload.message || payload.detail || "抓取失败，请稍后重试") };
        }
        return { ok: true, data: payload || {} };
      } catch (err) {
        const status = Number(err?.response?.status || err?.status || 0);
        if (status) return { ok: false, message: `请求失败（HTTP ${status}）` };
        const payload = err?.payload || err?.response?.data;
        const message = String(payload?.message || payload?.detail || err?.message || "");
        return { ok: false, message: message ? `网络请求失败：${message}` : "网络请求失败" };
      }
    }
    function syncCursor(number, id = "") {
      const numValue = String(number || "");
      if (!numValue) return;
      if (activeNumber.value !== numValue) lastId.value = "";
      if (id) lastId.value = String(id);
    }
    function focusFresh() {
      freshNumber = activeNumber.value;
      void nextTick(() => scrollTopIfFresh());
    }
    function magnetUri(hash) {
      return hash ? `magnet:?xt=urn:btih:${hash}` : "";
    }
    const submitted = ref(/* @__PURE__ */ new Set());
    const acquired = computed(() => !!activeNumber.value && submitted.value.has(activeNumber.value));
    function dlKey(hash) {
      return `${activeNumber.value}#${hash}`;
    }
    const dlState = ref({});
    function dlBusy(hash) {
      return (dlState.value[dlKey(hash)] || "idle") !== "idle";
    }
    function dlLabel(hash) {
      const state = dlState.value[dlKey(hash)] || "idle";
      if (state === "busy") return "⏳ 提交中…";
      if (state === "done") return "✅ 已提交";
      return "⬇ 下载";
    }
    async function downloadMagnet(magnet) {
      const hash = String(magnet?.hash || "");
      if (!hash) return;
      const key = dlKey(hash);
      const current = dlState.value[key] || "idle";
      if (current !== "idle") return;
      const name = String(magnet?.name || "");
      dlState.value = { ...dlState.value, [key]: "busy" };
      const res = await props.store.downloadMagnet(hash, name, activeNumber.value);
      if (!res.ok) {
        dlState.value = { ...dlState.value, [key]: "idle" };
        t.warning("下载失败");
        t.info(res.message || "请检查下载器配置");
        return;
      }
      dlState.value = { ...dlState.value, [key]: "done" };
      t.success("已提交下载");
      t.info(res.message || "进度见「下载」页");
      emit("refreshSide");
    }
    const ptSearching = ref(false);
    async function ptSearch() {
      const number = num.value;
      if (!number || ptSearching.value) return;
      ptSearching.value = true;
      try {
        const res = await props.store.acquireMovie(number, {
          actor: String(movie.value.actor || ""),
          thumb: String(movie.value.thumb || "")
        });
        if (!res.ok) {
          pushBottomToast("warning", "下载失败");
          pushBottomToast("info", res.message || "抓取失败，请稍后重试");
          return;
        }
        const payload = res.data || {};
        playBottomToasts(payload.toasts);
        if (payload.outcome === "downloaded") submitted.value = /* @__PURE__ */ new Set([...submitted.value, number]);
        emit("refreshSide");
      } finally {
        ptSearching.value = false;
      }
    }
    const subscribing = ref(false);
    async function subscribeNumber() {
      const number = num.value;
      if (!number || subscribing.value) return;
      subscribing.value = true;
      try {
        t.info(`正在订阅 ${number} 并立刻搜索…`);
        const res = await props.store.subscribeAndSearch(number);
        if (res.kind === "busy") return;
        if (!res.ok) {
          t.warning("订阅失败");
          t.info(res.message || "请稍后重试");
          return;
        }
        if (res.kind === "limited") {
          t.warning("订阅已创建");
          t.info(res.message || `${number} · 这次检查被限流，等下一次订阅检查`);
        } else if (res.kind === "partial") {
          t.warning("订阅已创建");
          t.info(res.message || `${number} · 但这次检查没跑成`);
        } else {
          t.success("订阅已创建并检查完成");
          t.info(number);
        }
        emit("refreshSide");
      } finally {
        subscribing.value = false;
      }
    }
    const favBusy = ref(false);
    async function toggleFav() {
      const actor = primaryActor.value;
      if (!actor || favBusy.value) return;
      favBusy.value = true;
      try {
        if (findFav(actor)) {
          const res2 = await props.store.delFav(actor);
          if (!res2.ok) {
            t.warning("取消收藏失败");
            t.info(res2.message || "请稍后重试");
            return;
          }
          t.warning("已取消收藏");
          t.info(actor);
          emit("refreshSide");
          return;
        }
        const res = await props.store.addFav(
          actor,
          actorChips.value.find((item) => item.name === actor)?.zh || "",
          String(movie.value.actor_avatar || actorChips.value[0] && actorChips.value[0].avatar || "")
        );
        if (!res.ok) {
          t.warning("收藏失败");
          t.info(res.message || "请稍后重试");
          return;
        }
        t.success("已收藏");
        t.info(`${actor} 会出现在「我的演员」里`);
        emit("refreshSide");
      } finally {
        favBusy.value = false;
      }
    }
    function shotStyle(url) {
      const raw = String(url || "");
      if (!raw) return void 0;
      return { "--bg": `url('${cssUrl(raw)}')` };
    }
    function openShot(index) {
      const offset = movie.value.cover ? 1 : 0;
      lightbox.value?.openAt(lightboxImages.value, index + offset);
    }
    function openCover() {
      lightbox.value?.openAt(lightboxImages.value, 0);
    }
    const long = computed(() => longState.get(activeNumber.value) || null);
    const longSrc = ref("");
    const longUseProxy = ref(false);
    const longError = ref(null);
    const longLoading = ref(false);
    let longLoadId = 0;
    const longNaturalW = ref(0);
    const longNaturalH = ref(0);
    function resetLongLoad() {
      longLoadId++;
      longLoading.value = false;
      longError.value = null;
      longSrc.value = "";
      longUseProxy.value = false;
      longNaturalW.value = 0;
      longNaturalH.value = 0;
    }
    function proxySrcOf(raw) {
      const url = String(raw || "");
      if (!url || !props.pluginId) return "";
      return `/api/v1/plugin/${props.pluginId}/img?url=${encodeURIComponent(url)}`;
    }
    const longProxySrc = computed(() => proxySrcOf(String(longSrc.value || long.value?.url || "")));
    const longSrcAttr = computed(() => longUseProxy.value ? longProxySrc.value : longSrc.value);
    const longImgKey = computed(
      () => `${activeNumber.value}|${longUseProxy.value ? "p" : "d"}#${longSrc.value}`
    );
    function paintLong(url, useProxy = false) {
      const raw = String(url || "");
      if (!raw) return;
      const token = ++longLoadId;
      const target = useProxy ? proxySrcOf(raw) : raw;
      longSrc.value = "";
      longUseProxy.value = useProxy;
      longError.value = null;
      longNaturalW.value = 0;
      longNaturalH.value = 0;
      if (!target) {
        longLoading.value = false;
        longFail("长缩略图加载失败：浏览器直连与插件代理都没取到。");
        return;
      }
      longLoading.value = true;
      const probe = new Image();
      probe.decoding = "async";
      probe.referrerPolicy = "no-referrer";
      probe.onload = () => {
        if (token !== longLoadId) return;
        longNaturalW.value = probe.naturalWidth;
        longNaturalH.value = probe.naturalHeight;
        longLoading.value = false;
        longSrc.value = raw;
      };
      probe.onerror = () => {
        if (token !== longLoadId) return;
        if (!useProxy && proxySrcOf(raw)) {
          paintLong(raw, true);
          return;
        }
        longLoading.value = false;
        longFail("长缩略图加载失败：浏览器直连与插件代理都没取到。");
      };
      probe.src = target;
    }
    function longFail(text) {
      longError.value = text;
      longSrc.value = "";
    }
    const longHint = computed(() => {
      if (longError.value) return "";
      if (longLoading.value) return "⏳ 正在加载长缩略图…";
      if (!longSrc.value && long.value && long.value.loading) return "⏳ 正在获取长缩略图…";
      return "";
    });
    const longFetching = computed(() => !longSrc.value && !longError.value && !longLoading.value);
    function onLongError(token) {
      if (token !== longLoadId) return;
      longLoading.value = false;
      if (!longUseProxy.value && longProxySrc.value) {
        longUseProxy.value = true;
        return;
      }
      longFail("长缩略图加载失败：浏览器直连与插件代理都没取到。");
    }
    function currentLongToken() {
      return longLoadId;
    }
    async function loadLong(force = false) {
      const number = activeNumber.value;
      if (!number) return;
      if (force) longState.delete(number);
      const known = String(detail.value.longimage || "");
      if (known) longState.set(number, { url: known });
      const state = longState.get(number);
      if (state && state.url) {
        paintLong(state.url);
        return;
      }
      if (state && state.err) {
        longFail(state.err);
        return;
      }
      longError.value = null;
      longSrc.value = "";
      if (state && state.loading) return;
      longState.set(number, { loading: true });
      const res = await fetchLongUrl(props.api, number, force);
      const url = res.ok ? String(res.url || "") : "";
      if (res.ok) {
        longState.set(number, url ? { url } : { err: "该番号在 projectjav / javfree 里都没找到长图。" });
      } else {
        longState.set(number, { err: `长图地址查询失败：${res.message || "请稍后重试"}` });
      }
      if (url) setLongUrl(number, url);
      if (number === activeNumber.value) {
        if (url) paintLong(url);
        else longFail(String((longState.get(number) || {}).err || "长图地址查询失败"));
      }
    }
    function onLongLoad() {
      longError.value = null;
      longLoading.value = false;
    }
    function openLong() {
      const src = longSrcAttr.value;
      if (src) lightbox.value?.openAt([src], 0);
    }
    watch(
      () => [props.open, activeNumber.value, props.id],
      ([isOpen, number, id]) => {
        if (!isOpen || !number) return;
        syncCursor(number, String(id || ""));
        focusFresh();
        syncCover();
        resetLongLoad();
        if (!entry.value) void fetchDetail();
        else void loadLong(false);
      },
      { immediate: true }
    );
    watch(
      () => [activeNumber.value, movie.value.cover, movie.value.thumb, detail.value.longimage],
      () => {
        if (!props.open || !activeNumber.value) return;
        syncCover();
        void loadLong(false);
      }
    );
    const retrying = ref(false);
    async function retryDetail() {
      const number = activeNumber.value;
      if (!number || retrying.value) return;
      retrying.value = true;
      try {
        dropDetail(number);
        await fetchDetail();
      } finally {
        retrying.value = false;
      }
    }
    const refreshing = ref(false);
    async function refreshDetail() {
      const number = activeNumber.value;
      if (!number || refreshing.value) return;
      refreshing.value = true;
      try {
        const res = await fetchDetailRaw(number, number === activeNumber.value ? lastId.value : "");
        if (!res.ok) {
          t.warning("详情抓取失败");
          t.info(res.message || "抓取失败，请稍后重试");
          return;
        }
        putDetail(number, res.data);
        longState.delete(number);
        if (number === activeNumber.value) {
          resetLongLoad();
          void loadLong(false);
        }
      } finally {
        refreshing.value = false;
        void nextTick(() => scrollTopIfFresh());
      }
    }
    async function reloadDetail() {
      await refreshDetail();
    }
    async function retryLong() {
      await loadLong(true);
    }
    function pickActor(name) {
      const target = String(name || "");
      if (!target) return;
      emit("openActor", target);
    }
    __expose({ syncCursor, focusFresh, reloadDetail, retryDetail });
    return (_ctx, _cache) => {
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_navigation_drawer = _resolveComponent("v-navigation-drawer");
      return _openBlock(), _createBlock(_component_v_navigation_drawer, {
        "model-value": _ctx.open,
        location: "right",
        temporary: "",
        "disable-resize-watcher": "",
        width: 1080,
        class: "avh-detail",
        "onUpdate:modelValue": _cache[3] || (_cache[3] = (value) => {
          if (!value) emit("close");
        })
      }, {
        default: _withCtx(() => [
          _createElementVNode("div", _hoisted_1, [
            _createElementVNode("b", _hoisted_2, _toDisplayString(title.value), 1),
            _cache[6] || (_cache[6] = _createElementVNode("div", { class: "avh-detail__spacer" }, null, -1)),
            activeNumber.value ? (_openBlock(), _createBlock(_component_v_btn, {
              key: 0,
              variant: "outlined",
              size: "small",
              onClick: reloadDetail
            }, {
              default: _withCtx(() => _cache[4] || (_cache[4] = [
                _createTextVNode("↻ 重新抓取")
              ])),
              _: 1
            })) : _createCommentVNode("", true),
            _createVNode(_component_v_btn, {
              variant: "outlined",
              size: "small",
              onClick: _cache[0] || (_cache[0] = ($event) => emit("close"))
            }, {
              default: _withCtx(() => _cache[5] || (_cache[5] = [
                _createTextVNode("关闭")
              ])),
              _: 1
            })
          ]),
          _createElementVNode("div", {
            ref_key: "bodyEl",
            ref: bodyEl,
            class: "avh-detail__body"
          }, [
            hasDetail.value ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
              _createElementVNode("div", _hoisted_3, [
                _createElementVNode("div", _hoisted_4, [
                  coverSrc.value ? (_openBlock(), _createElementBlock("img", {
                    key: 0,
                    src: coverSrc.value,
                    alt: num.value,
                    referrerpolicy: "no-referrer",
                    decoding: "async",
                    onError: onCoverError,
                    onClick: openCover
                  }, null, 40, _hoisted_5)) : (_openBlock(), _createElementBlock("div", _hoisted_6, "后端未返回封面（/img 代理可能不可用）"))
                ]),
                _createElementVNode("div", _hoisted_7, [
                  _createElementVNode("h2", _hoisted_8, _toDisplayString(num.value), 1),
                  movie.value.lib ? (_openBlock(), _createElementBlock("div", _hoisted_9, [
                    _cache[9] || (_cache[9] = _createTextVNode(" ✅ 已在 Emby 库中 ")),
                    _unref(safeUrl)(movie.value.lib.url) ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
                      _cache[7] || (_cache[7] = _createTextVNode(" · ")),
                      _createElementVNode("a", {
                        href: _unref(safeUrl)(movie.value.lib.url),
                        target: "_blank",
                        rel: "noopener"
                      }, "在 Emby 中打开 ↗", 8, _hoisted_10)
                    ], 64)) : _createCommentVNode("", true),
                    movie.value.lib.id ? (_openBlock(), _createBlock(_component_v_btn, {
                      key: 1,
                      variant: "outlined",
                      size: "x-small",
                      class: "ms-auto",
                      loading: _unref(isLibraryRefreshing)(movie.value.lib.id),
                      disabled: _unref(isLibraryRefreshing)(movie.value.lib.id),
                      onClick: _cache[1] || (_cache[1] = ($event) => _unref(refreshLibraryItem)(movie.value.lib.id))
                    }, {
                      default: _withCtx(() => _cache[8] || (_cache[8] = [
                        _createTextVNode("↻ 重刷元数据")
                      ])),
                      _: 1
                    }, 8, ["loading", "disabled"])) : _createCommentVNode("", true)
                  ])) : _createCommentVNode("", true),
                  movie.value.downloaded && !movie.value.lib ? (_openBlock(), _createElementBlock("div", _hoisted_11, _cache[10] || (_cache[10] = [
                    _createTextVNode(" ✔ 已下载 "),
                    _createElementVNode("span", { class: "avh-hint" }, "下载台账里有这个番号（文件可能已不在库）", -1)
                  ]))) : _createCommentVNode("", true),
                  movie.value.title ? (_openBlock(), _createElementBlock("div", _hoisted_12, _toDisplayString(movie.value.title), 1)) : _createCommentVNode("", true),
                  _createElementVNode("div", _hoisted_13, [
                    actorChips.value.length ? (_openBlock(true), _createElementBlock(_Fragment, { key: 0 }, _renderList(actorChips.value, (actor, index) => {
                      return _openBlock(), _createElementBlock("div", {
                        key: `${actor.name}#${index}`,
                        class: "avh-actorchip",
                        title: actor.name,
                        onClick: ($event) => pickActor(actor.name)
                      }, [
                        _createVNode(Thumb, {
                          class: "avh-actorchip__av",
                          variant: "av",
                          src: actor.avatar,
                          alt: actor.name,
                          "plugin-id": _ctx.pluginId
                        }, null, 8, ["src", "alt", "plugin-id"]),
                        _createElementVNode("span", _hoisted_15, [
                          _createElementVNode("span", _hoisted_16, _toDisplayString(actor.primaryName), 1),
                          actor.secondaryName ? (_openBlock(), _createElementBlock("span", _hoisted_17, _toDisplayString(actor.name), 1)) : _createCommentVNode("", true),
                          actor.alias ? (_openBlock(), _createElementBlock("span", _hoisted_18, _toDisplayString(actor.alias), 1)) : _createCommentVNode("", true)
                        ]),
                        _cache[11] || (_cache[11] = _createElementVNode("span", { class: "avh-hint" }, "看全部作品 ›", -1))
                      ], 8, _hoisted_14);
                    }), 128)) : (_openBlock(), _createElementBlock("span", _hoisted_19, "未识别到演员"))
                  ]),
                  _createElementVNode("div", _hoisted_20, [
                    _createElementVNode("span", null, [
                      _cache[12] || (_cache[12] = _createElementVNode("b", null, "发行", -1)),
                      _createTextVNode(" " + _toDisplayString(movie.value.date || "—"), 1)
                    ]),
                    _createElementVNode("span", null, [
                      _cache[13] || (_cache[13] = _createElementVNode("b", null, "时长", -1)),
                      _createTextVNode(" " + _toDisplayString(movie.value.duration || "—") + " 分钟", 1)
                    ]),
                    _createElementVNode("span", null, [
                      _cache[14] || (_cache[14] = _createElementVNode("b", null, "中文字幕", -1)),
                      movie.value.cnsub ? (_openBlock(), _createElementBlock("span", _hoisted_21, "有")) : (_openBlock(), _createElementBlock("span", _hoisted_22, "无"))
                    ]),
                    _createElementVNode("span", null, [
                      _cache[15] || (_cache[15] = _createElementVNode("b", null, "磁力", -1)),
                      _createTextVNode(" " + _toDisplayString(movie.value.magnets || magnets.value.length || 0) + " 个", 1)
                    ]),
                    movie.value.maker ? (_openBlock(), _createElementBlock("span", _hoisted_23, [
                      _cache[16] || (_cache[16] = _createElementVNode("b", null, "片商", -1)),
                      _createTextVNode(" " + _toDisplayString(movie.value.maker), 1)
                    ])) : _createCommentVNode("", true),
                    movie.value.score ? (_openBlock(), _createElementBlock("span", _hoisted_24, [
                      _cache[17] || (_cache[17] = _createElementVNode("b", null, "评分", -1)),
                      _createTextVNode(" " + _toDisplayString(movie.value.score), 1)
                    ])) : _createCommentVNode("", true)
                  ]),
                  _createElementVNode("div", _hoisted_25, [
                    _createVNode(_component_v_btn, {
                      color: "primary",
                      variant: "flat",
                      size: "small",
                      loading: ptSearching.value,
                      onClick: ptSearch
                    }, {
                      default: _withCtx(() => [
                        _createTextVNode(_toDisplayString(acquired.value ? "✅ 已提交" : "⬇ 下载该影片"), 1)
                      ]),
                      _: 1
                    }, 8, ["loading"]),
                    _createVNode(_component_v_btn, {
                      variant: "outlined",
                      size: "small",
                      loading: subscribing.value,
                      onClick: subscribeNumber
                    }, {
                      default: _withCtx(() => _cache[18] || (_cache[18] = [
                        _createTextVNode(" 📌 订阅这个番号 ")
                      ])),
                      _: 1
                    }, 8, ["loading"]),
                    movie.value.actor ? (_openBlock(), _createBlock(_component_v_btn, {
                      key: 0,
                      variant: "outlined",
                      size: "small",
                      loading: favBusy.value,
                      onClick: toggleFav
                    }, {
                      default: _withCtx(() => [
                        _createTextVNode(_toDisplayString(faved.value ? "★ 已收藏" : "☆ 收藏该演员"), 1)
                      ]),
                      _: 1
                    }, 8, ["loading"])) : _createCommentVNode("", true)
                  ])
                ])
              ]),
              _createElementVNode("div", _hoisted_26, "预览图（" + _toDisplayString(previews.value.length) + " 张）", 1),
              _createElementVNode("div", _hoisted_27, [
                previews.value.length ? (_openBlock(true), _createElementBlock(_Fragment, { key: 0 }, _renderList(previews.value, (shot, index) => {
                  return _openBlock(), _createElementBlock("div", {
                    key: `${index}#${String(shot).slice(-24)}`,
                    class: _normalizeClass(["avh-shot", { "avh-shot--blur": !!shot }]),
                    style: _normalizeStyle(shotStyle(shot)),
                    onClick: ($event) => openShot(index)
                  }, [
                    _createVNode(Thumb, {
                      variant: "plain",
                      src: shot,
                      alt: "预览图",
                      "plugin-id": _ctx.pluginId
                    }, null, 8, ["src", "plugin-id"]),
                    !shot ? (_openBlock(), _createElementBlock("div", _hoisted_29, "预览图加载失败")) : _createCommentVNode("", true)
                  ], 14, _hoisted_28);
                }), 128)) : (_openBlock(), _createElementBlock("span", _hoisted_30, "该片没有预览图"))
              ]),
              _createElementVNode("div", _hoisted_31, "磁力链接（" + _toDisplayString(magnets.value.length) + " 条）", 1),
              magnets.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_32, [
                (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(magnets.value, (magnet, index) => {
                  return _openBlock(), _createElementBlock("div", {
                    key: `${magnet.hash}#${index}`,
                    class: "avh-mag"
                  }, [
                    _createElementVNode("div", _hoisted_33, [
                      _createElementVNode("div", _hoisted_34, _toDisplayString(magnet.name || magnet.hash || "未命名"), 1),
                      _createElementVNode("div", _hoisted_35, [
                        _createElementVNode("span", {
                          class: _normalizeClass(["avh-tag", { "avh-tag--on": !!magnet.cnsub }])
                        }, _toDisplayString(magnet.cnsub ? "中字" : "无中字"), 3),
                        magnet.hd ? (_openBlock(), _createElementBlock("span", _hoisted_36, "高清")) : _createCommentVNode("", true),
                        magnet.size ? (_openBlock(), _createElementBlock("span", _hoisted_37, _toDisplayString(magnet.size), 1)) : _createCommentVNode("", true)
                      ]),
                      magnetUri(String(magnet.hash || "")) ? (_openBlock(), _createElementBlock("div", _hoisted_38, [
                        _createElementVNode("a", {
                          href: magnetUri(String(magnet.hash || "")),
                          title: "用系统下载器打开",
                          class: "avh-mag__hash"
                        }, _toDisplayString(magnet.hash), 9, _hoisted_39)
                      ])) : _createCommentVNode("", true)
                    ]),
                    _createVNode(_component_v_btn, {
                      variant: "outlined",
                      size: "small",
                      disabled: dlBusy(String(magnet.hash || "")),
                      onClick: ($event) => downloadMagnet(magnet)
                    }, {
                      default: _withCtx(() => [
                        _createTextVNode(_toDisplayString(dlLabel(String(magnet.hash || ""))), 1)
                      ]),
                      _: 2
                    }, 1032, ["disabled", "onClick"])
                  ]);
                }), 128))
              ])) : (_openBlock(), _createElementBlock("div", _hoisted_40, "没有磁力链接")),
              _createElementVNode("div", _hoisted_41, [
                longError.value ? (_openBlock(), _createElementBlock("div", _hoisted_42, [
                  _createTextVNode(_toDisplayString(longError.value) + " ", 1),
                  longSrc.value ? (_openBlock(), _createElementBlock("div", _hoisted_43, _toDisplayString(longSrcAttr.value || longSrc.value), 1)) : _createCommentVNode("", true),
                  _createElementVNode("div", _hoisted_44, [
                    _createVNode(_component_v_btn, {
                      variant: "outlined",
                      size: "small",
                      onClick: retryLong
                    }, {
                      default: _withCtx(() => _cache[19] || (_cache[19] = [
                        _createTextVNode("重试")
                      ])),
                      _: 1
                    })
                  ])
                ])) : longSrc.value ? (_openBlock(), _createElementBlock("img", {
                  key: longImgKey.value,
                  class: "avh-longimg",
                  src: longSrcAttr.value,
                  width: longNaturalW.value || void 0,
                  height: longNaturalH.value || void 0,
                  alt: "长缩略图",
                  referrerpolicy: "no-referrer",
                  decoding: "async",
                  onLoad: onLongLoad,
                  onError: _cache[2] || (_cache[2] = ($event) => onLongError(currentLongToken())),
                  onClick: openLong
                }, null, 40, _hoisted_45)) : longHint.value ? (_openBlock(), _createElementBlock("div", _hoisted_46, _toDisplayString(longHint.value), 1)) : longFetching.value ? (_openBlock(), _createElementBlock("div", _hoisted_47, "⏳ 正在获取长缩略图…")) : _createCommentVNode("", true)
              ])
            ], 64)) : detailError.value ? (_openBlock(), _createBlock(ErrorState, {
              key: 1,
              message: detailError.value,
              retrying: retrying.value,
              onRetry: retryDetail
            }, null, 8, ["message", "retrying"])) : (_openBlock(), _createElementBlock("div", _hoisted_48, [
              _createElementVNode("div", _hoisted_49, [
                skeletonMovie.value.cover ? (_openBlock(), _createBlock(Thumb, {
                  key: 0,
                  variant: "plain",
                  src: skeletonMovie.value.cover,
                  alt: activeNumber.value,
                  "plugin-id": _ctx.pluginId,
                  lazy: false
                }, null, 8, ["src", "alt", "plugin-id"])) : (_openBlock(), _createElementBlock("div", _hoisted_50, "正在获取封面…"))
              ]),
              _createElementVNode("div", _hoisted_51, [
                _createElementVNode("h2", _hoisted_52, _toDisplayString(activeNumber.value), 1),
                _createElementVNode("div", _hoisted_53, [
                  skeletonMovie.value.date ? (_openBlock(), _createElementBlock("span", _hoisted_54, [
                    _cache[20] || (_cache[20] = _createElementVNode("b", null, "发行", -1)),
                    _createTextVNode(" " + _toDisplayString(skeletonMovie.value.date), 1)
                  ])) : _createCommentVNode("", true),
                  skeletonMovie.value.actor ? (_openBlock(), _createElementBlock("span", _hoisted_55, [
                    _cache[21] || (_cache[21] = _createElementVNode("b", null, "演员", -1)),
                    _createTextVNode(" " + _toDisplayString(skeletonMovie.value.actor), 1)
                  ])) : _createCommentVNode("", true)
                ]),
                _cache[22] || (_cache[22] = _createElementVNode("div", { class: "avh-hint avh-skeleton__tip" }, "⏳ 正在抓取影片详情（预览图与磁力随后填充）…", -1))
              ])
            ])),
            !activeNumber.value ? (_openBlock(), _createBlock(EmptyState, {
              key: 3,
              text: "没有指定番号"
            })) : _createCommentVNode("", true)
          ], 512),
          _createVNode(Lightbox, {
            ref_key: "lightbox",
            ref: lightbox
          }, null, 512)
        ]),
        _: 1
      }, 8, ["model-value"]);
    };
  }
});

const DetailDrawer = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-443c5e1c"]]);

export { DetailDrawer as default };
