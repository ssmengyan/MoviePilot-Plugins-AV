const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./PtPickDialog-BqgUFefR.js","./__federation_fn_import-JrT3xvdd.js","./ptSquareCache-Br2XFBlq.js","./usePluginApi-BrvGqySZ.js","./cacheScope-Clc5Ia5R.js","./filmMemory-bAgBG8op.js","./_plugin-vue_export-helper-pcqpp-6-.js","./PtPickDialog-BXqyOBUL.css"])))=>i.map(i=>d[i]);
import { d as definePluginAsync, _ as __vitePreload } from './asyncComponent-BhG1azQZ.js';
import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { B as BackToTop } from './BackToTop-eioH5Qmq.js';
import { E as EmptyState } from './EmptyState-Bjwtkp8F.js';
import { E as ErrorState } from './ErrorState-BgZeG7NP.js';
import { P as PosterGridSkeleton } from './PosterGridSkeleton-BM7SzNbl.js';
import { T as Thumb } from './Thumb-DdV57qYO.js';
import { f as filledThumbs, q as queueMissingThumbs } from './common-C2AaNZCh.js';
import { p as pushBottomToast } from './bottomToast-C087uttk.js';
import { h as hostToast, u as unwrap, e as errorText } from './usePluginApi-BrvGqySZ.js';
import { e as enterWithoutComposition } from './ime-SA9N_lJM.js';
import { a as seenBadge, d as duplicateConfirmMessage } from './filmMemory-bAgBG8op.js';
import { s as seedFromCard } from './detailSeed-PcdXsAPZ.js';
import { u as useHostConfirm } from './useHostDialogs-BAe2sF63.js';
import { n as newSquareFilter, a as squareFilter, f as filterKey, s as squareCache, b as squareSites, c as ptDownloadState, d as clearSquareFilters, r as resetPtSubmitted, e as compareRefresh, g as rememberSquare, m as mergeSquareItems, h as submitPtDownload } from './ptSquareCache-Br2XFBlq.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {unref:_unref,resolveComponent:_resolveComponent,createVNode:_createVNode,withKeys:_withKeys,toDisplayString:_toDisplayString,createTextVNode:_createTextVNode,withCtx:_withCtx,openBlock:_openBlock,createElementBlock:_createElementBlock,createCommentVNode:_createCommentVNode,renderList:_renderList,Fragment:_Fragment,normalizeClass:_normalizeClass,createElementVNode:_createElementVNode,createBlock:_createBlock,withModifiers:_withModifiers} = await importShared('vue');

const _hoisted_1 = {
  key: 0,
  class: "avh-pt__query"
};
const _hoisted_2 = {
  key: 0,
  class: "avh-tabs"
};
const _hoisted_3 = ["aria-pressed", "title", "onClick"];
const _hoisted_4 = {
  class: "avh-tabs",
  role: "group",
  "aria-label": "影片分类"
};
const _hoisted_5 = ["aria-pressed", "onClick"];
const _hoisted_6 = { class: "avh-pt__pills" };
const _hoisted_7 = ["aria-pressed", "onClick"];
const _hoisted_8 = {
  class: "avh-tabs avh-pt__library",
  role: "group",
  "aria-label": "入库状态"
};
const _hoisted_9 = ["aria-pressed", "onClick"];
const _hoisted_10 = {
  key: 3,
  class: "avh-pt__spacer"
};
const _hoisted_11 = {
  key: 5,
  class: "avh-pt__hint"
};
const _hoisted_12 = { key: 0 };
const _hoisted_13 = {
  key: 1,
  class: "avh-pt__summary",
  "aria-live": "polite"
};
const _hoisted_14 = ["title"];
const _hoisted_15 = { key: 0 };
const _hoisted_16 = { key: 1 };
const _hoisted_17 = { key: 0 };
const _hoisted_18 = {
  key: 3,
  class: "avh-pt__names"
};
const _hoisted_19 = ["onClick"];
const _hoisted_20 = {
  key: 5,
  class: "text-center"
};
const _hoisted_21 = ["title", "aria-label", "onClick", "onKeydown"];
const _hoisted_22 = ["data-missing"];
const _hoisted_23 = { class: "avh-pt__badges" };
const _hoisted_24 = { class: "avh-pt__badge-group" };
const _hoisted_25 = {
  key: 0,
  class: "avh-pt__badge avh-pt__badge--cn"
};
const _hoisted_26 = {
  key: 1,
  class: "avh-pt__badge avh-pt__badge--ai"
};
const _hoisted_27 = {
  key: 2,
  class: "avh-pt__badge avh-pt__badge--4k"
};
const _hoisted_28 = {
  key: 3,
  class: "avh-pt__badge avh-pt__badge--star"
};
const _hoisted_29 = { class: "avh-pt__badge-group avh-pt__badge-group--state" };
const _hoisted_30 = ["title"];
const _hoisted_31 = {
  key: 2,
  class: "avh-pt__badge avh-pt__badge--count"
};
const _hoisted_32 = { class: "avh-pt__meta" };
const _hoisted_33 = { class: "avh-pt__row avh-pt__row--num" };
const _hoisted_34 = { class: "avh-pt__num" };
const _hoisted_35 = ["title"];
const _hoisted_36 = { class: "avh-pt__row" };
const _hoisted_37 = { class: "avh-pt__spec" };
const _hoisted_38 = {
  key: 7,
  class: "avh-pt__more"
};
const _hoisted_39 = {
  key: 1,
  class: "avh-pt__hint"
};
const {computed,onBeforeUnmount,reactive,ref,watch} = await importShared('vue');
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "PtSquareView",
  props: {
    store: {},
    pluginId: { default: "" },
    api: { default: null },
    toast: {},
    searchSites: {}
  },
  emits: ["openMovie", "refreshSide", "searchStarted"],
  setup(__props, { expose: __expose, emit: __emit }) {
    const PtPickDialog = definePluginAsync(() => __vitePreload(() => import('./PtPickDialog-BqgUFefR.js'),true?__vite__mapDeps([0,1,2,3,4,5,6,7]):void 0,import.meta.url));
    const props = __props;
    const emit = __emit;
    const t = hostToast(props.toast);
    const downloaderOptions = computed(() => props.store?.downloaders?.value || []);
    const defaultDelivery = computed(() => {
      const rule = props.store?.rule?.value || {};
      return {
        downloader: String(rule.downloader || "").trim(),
        savePath: String(rule.savePath || "").trim(),
        category: String(rule.category || "").trim()
      };
    });
    const KIND_TABS = [
      { key: "all", name: "全部" },
      { key: "censored", name: "有码" },
      { key: "uncensored", name: "无码" }
    ];
    const LIB_TABS = [
      { key: "all", name: "全部" },
      { key: "fresh", name: "未看过" },
      { key: "unowned", name: "未入库" },
      { key: "owned", name: "已入库" }
    ];
    const confirm = useHostConfirm();
    function stateBadgeOf(card) {
      return seenBadge(card);
    }
    function stateBadgeClass(tone) {
      if (tone === "downloading") return "avh-pt__badge--dlg";
      if (tone === "downloaded") return "avh-pt__badge--dl";
      if (tone === "discarded") return "avh-pt__badge--disc";
      if (tone === "emby_deleted") return "avh-pt__badge--del";
      return "avh-pt__badge--seen";
    }
    const TAG_PILLS = [
      { key: "ai", label: "AI破解" },
      { key: "cnsub", label: "中字" },
      { key: "res4k", label: "4K" },
      { key: "free", label: "免费/促销" }
    ];
    const searchMode = props.searchSites !== void 0;
    const squareFilter$1 = searchMode ? reactive(newSquareFilter()) : squareFilter;
    watch(() => props.searchSites, (names) => {
      if (!names || names.includes(squareFilter$1.site)) return;
      squareFilter$1.site = names[0] || "";
    }, { immediate: true });
    const waitingForSearch = computed(() => searchMode && (!squareFilter$1.keyword || !squareFilter$1.site));
    const key = computed(() => filterKey(squareFilter$1));
    const entry = computed(() => waitingForSearch.value ? null : squareCache.get(key.value) || null);
    const cards = computed(() => entry.value?.items || []);
    const error = computed(() => String(entry.value?.error || ""));
    const hasMore = computed(() => !!entry.value?.hasMore);
    const sites = computed(() => squareSites.value);
    const activeSite = computed(() => squareFilter$1.site || String(entry.value?.site || ""));
    const keywordDraft = ref(squareFilter$1.keyword);
    const draft = computed(() => (keywordDraft.value || "").trim());
    const changed = computed(() => draft.value !== squareFilter$1.keyword);
    watch(draft, (value) => {
      if (searchMode && !value) squareFilter$1.keyword = "";
    });
    const busy = ref(false);
    const loadingMore = ref(false);
    const more = ref(false);
    const extraCount = computed(() => TAG_PILLS.filter((item) => tagOn(item.key)).length + Number(squareFilter$1.libFilter !== "all"));
    const foldedCount = computed(() => extraCount.value - Number(searchMode && squareFilter$1.ai));
    const filtered = computed(() => !!extraCount.value || squareFilter$1.kind !== "all");
    function resetFilters() {
      clearSquareFilters(squareFilter$1);
    }
    function pickSite(name) {
      squareFilter$1.site = String(name || "");
    }
    function pickKind(value) {
      squareFilter$1.kind = value;
    }
    function pickLibFilter(value) {
      squareFilter$1.libFilter = value;
    }
    function tagOn(tag) {
      return !!squareFilter$1[tag];
    }
    function toggleTag(tag) {
      squareFilter$1[tag] = !squareFilter$1[tag];
    }
    function applyKeyword() {
      if (!draft.value) {
        clearKeyword();
        return;
      }
      if (searchMode && !squareFilter$1.site) return;
      if (searchMode) emit("searchStarted", draft.value);
      if (!changed.value) {
        void reload();
        return;
      }
      squareFilter$1.keyword = draft.value;
    }
    function searchFor(keyword) {
      keywordDraft.value = keyword;
      applyKeyword();
    }
    __expose({ searchFor });
    function onKeywordEnter(event) {
      enterWithoutComposition(event, applyKeyword);
    }
    function clearKeyword() {
      keywordDraft.value = "";
      if (!squareFilter$1.keyword) return;
      squareFilter$1.keyword = "";
    }
    let seq = 0;
    function buildParams(page, fresh) {
      const params = { page };
      if (squareFilter$1.site) params.site = squareFilter$1.site;
      if (squareFilter$1.kind !== "all") params.kind = squareFilter$1.kind;
      if (squareFilter$1.ai) params.ai = 1;
      if (squareFilter$1.cnsub) params.cnsub = 1;
      if (squareFilter$1.res4k) params.res4k = 1;
      if (squareFilter$1.free) params.free = 1;
      if (squareFilter$1.libFilter !== "all") params.libFilter = squareFilter$1.libFilter;
      if (squareFilter$1.keyword) params.keyword = squareFilter$1.keyword;
      if (fresh) params.fresh = 1;
      return params;
    }
    async function fetchPage(page, fresh, append) {
      if (waitingForSearch.value) return;
      const client = props.api;
      if (!client || typeof client.get !== "function") {
        squareCache.set(key.value, {
          items: [],
          page: 0,
          hasMore: false,
          cachedAt: "",
          error: "宿主请求器不可用",
          site: ""
        });
        return;
      }
      const token = ++seq;
      const requestedKey = key.value;
      if (append) loadingMore.value = true;
      else busy.value = true;
      try {
        const raw = await client.get("plugin/pt-square", { params: buildParams(page, fresh) });
        if (token !== seq || key.value !== requestedKey) return;
        const payload = unwrap(raw) || {};
        if (raw?.success === false || payload.success === false || !Array.isArray(payload.items)) {
          throw new Error(String(raw?.message || payload.message || "未取得站点结果"));
        }
        const items = payload.items;
        if (!searchMode && Array.isArray(payload.sites)) squareSites.value = payload.sites;
        const resolved = String(payload.site || "");
        if (squareFilter$1.site && resolved !== squareFilter$1.site) throw new Error("站点已变更，请重新选择");
        if (resolved && !squareFilter$1.site) squareFilter$1.site = resolved;
        const targetKey = key.value;
        const previous = squareCache.get(targetKey);
        const merged = mergeSquareItems(append ? previous?.items : [], items);
        squareCache.set(targetKey, {
          items: merged,
          otherKeywords: Array.isArray(payload.otherKeywords) ? payload.otherKeywords : [],
          hiddenCount: Number(payload.hiddenCount || 0) + (append ? previous?.hiddenCount || 0 : 0),
          page: Number(payload.page || page) || page,
          hasMore: !!payload.hasMore,
          cachedAt: String(payload.cachedAt || ""),
          error: "",
          site: resolved
        });
        if (fresh) t.success("列表已更新");
      } catch (err) {
        if (token !== seq || key.value !== requestedKey) return;
        const message = errorText(err);
        if (append) {
          pushBottomToast("warning", "加载下一页失败");
          pushBottomToast("info", message);
          return;
        }
        const previous = squareCache.get(key.value);
        const kept = !!previous?.items.length;
        if (fresh || !kept) {
          pushBottomToast("warning", searchMode ? "站点搜索失败" : "PT 广场读取失败");
          pushBottomToast("info", message);
        }
        if (!kept) squareCache.set(key.value, {
          items: [],
          page: 0,
          hasMore: false,
          cachedAt: "",
          error: message,
          site: squareFilter$1.site
        });
      } finally {
        if (token === seq) {
          busy.value = false;
          loadingMore.value = false;
        }
      }
    }
    function ensure() {
      seq++;
      busy.value = loadingMore.value = false;
      if (waitingForSearch.value || entry.value && !entry.value.error) return;
      void fetchPage(1, false, false);
    }
    async function reload() {
      if (busy.value || loadingMore.value || waitingForSearch.value) return;
      resetPtSubmitted();
      await fetchPage(1, true, false);
    }
    async function loadMore() {
      if (busy.value || loadingMore.value) return;
      const next = Number(entry.value?.page || 0) + 1;
      await fetchPage(next, false, true);
    }
    function numberOf(card) {
      return String(card.number || card.key || "");
    }
    function leadTorrent(card) {
      return (card.torrents || [])[0] || null;
    }
    function coverOf(card) {
      return String(card.cover || card.thumb || filledThumbs.value[numberOf(card)] || "");
    }
    function actorFavorited(card) {
      if (card.actorFavorited) return true;
      const actor = String(card.actor || "");
      if (!actor) return false;
      return (props.store?.favs?.value || []).some((item) => item.name === actor);
    }
    function upgradeOf(card) {
      const hint = String(card.upgradeHint || "");
      if (!card.lib || !hint) return "";
      return hint === "已有同规版" ? "已存同规" : hint;
    }
    function discountOf(card) {
      return String(leadTorrent(card)?.discountLabel || "");
    }
    function discountClassOf(card) {
      return discountOf(card).toUpperCase() === "FREE" ? "avh-pt__discount--free" : "avh-pt__discount--cut";
    }
    function subOf(card) {
      const torrent = leadTorrent(card);
      return String(torrent?.sub || torrent?.title || card.title || "");
    }
    function sizeOf(card) {
      return String(leadTorrent(card)?.size || "—");
    }
    function seedersOf(card) {
      const value = leadTorrent(card)?.seeders;
      return value === null || value === void 0 ? "—" : String(value);
    }
    function buttonLabel(card) {
      const rows = card.torrents || [];
      if (!rows.length) return "暂无资源";
      if (rows.length > 1) {
        const count = rows.filter((row) => ptDownloadState(row.token) === "done").length;
        return count ? `已选 ${count}/${rows.length}` : `选种 (${rows.length})`;
      }
      const state = ptDownloadState(rows[0].token);
      if (state === "done") return "✓ 已提交";
      if (state === "busy") return "提交中";
      return card.lib ? "查看版本" : rows[0].change ? "重新选择" : "下载";
    }
    function buttonDisabled(card) {
      const rows = card.torrents || [];
      return !rows.length || rows.length === 1 && (!rows[0].token || !!ptDownloadState(rows[0].token));
    }
    async function submitResource(number, token, mode, delivery) {
      if (!token || ptDownloadState(token)) return;
      const res = await submitPtDownload(props.api, token, mode, delivery);
      pushBottomToast(res.ok ? "success" : "warning", `${number} · ${res.message}`);
      if (res.ok) emit("refreshSide");
      else if (res.data.expired || /票据.*过期/.test(res.message)) {
        const original = cards.value.find((item) => item.torrents?.some((row) => row.token === token));
        if (original && (!pickOpen.value || pickCard.value === original)) {
          openPick(original);
          blocked.value = true;
          changeNote.value = "票据已过期，请更新此组资源后重新选择。";
        }
      }
    }
    async function downloadDirect(card) {
      const number = numberOf(card);
      const torrent = leadTorrent(card);
      if (!number || !torrent || buttonDisabled(card)) return;
      if (!card.lib && (card.downloaded || card.seen?.status)) {
        const ok = await confirm({
          type: "warn",
          title: "可能重复下载",
          content: duplicateConfirmMessage(number, card.seen, card.downloaded) || `「${number}」曾下载过。要再下一次吗？`,
          confirmText: "仍要下载",
          cancelText: "先不下"
        });
        if (!ok) return;
      }
      await submitResource(number, torrent.token, "");
    }
    function onDownload(card) {
      if (buttonDisabled(card)) return;
      if (card.lib || card.torrents?.some((row) => row.change) || (card.torrents || []).length >= 2) {
        openPick(card);
        return;
      }
      void downloadDirect(card);
    }
    const pickOpen = ref(false);
    const pickCard = ref(null);
    const pickRowState = computed(() => {
      const states = {};
      for (const row of pickCard.value?.torrents || []) {
        const state = ptDownloadState(row.token);
        if (state) states[row.token] = state;
      }
      return states;
    });
    const groupBusy = ref(false);
    const changeNote = ref("");
    const blocked = ref(false);
    let groupRevision = 0;
    async function refreshGroup() {
      const original = pickCard.value;
      const page = entry.value;
      const site = activeSite.value;
      const filter = key.value;
      if (!props.api || groupBusy.value || !original || !page || !site) return;
      const ticket = ++groupRevision;
      const number = numberOf(original);
      const prev = original.torrents || [];
      groupBusy.value = true;
      try {
        const raw = await props.api.get("plugin/pt-square", {
          params: { ...buildParams(1, true), site, keyword: number }
        });
        if (ticket !== groupRevision || !pickOpen.value || key.value !== filter || page !== entry.value) return;
        const response = unwrap(raw);
        if (response?.success === false || response?.site !== site) throw Error("无法核实原站点，请稍后重试");
        const group = (response.items || []).find((row) => numberOf(row) === number);
        const fresh = (group?.torrents || []).filter((row) => row.site === site && row.token);
        if (!fresh.length) {
          blocked.value = true;
          changeNote.value = "原站点未返回这一组，请关闭面板后选择其他资源。";
          return;
        }
        const torrents = compareRefresh(prev, fresh);
        const gone = prev.filter((row) => !torrents.some((next) => next.token === row.token)).length;
        const updated = { ...original, ...group, torrents };
        squareCache.set(filter, { ...page, items: page.items.map((item) => numberOf(item) === number ? updated : item) });
        pickCard.value = updated;
        blocked.value = false;
        changeNote.value = (gone ? gone + " 条原资源未找到。" : "") + "已更新 " + torrents.length + " 条，请重新选择。";
        rememberSquare(number, { torrents, lib: updated.lib || null, versionSummary: updated.lib?.versionSummary || "" });
      } catch (err) {
        if (ticket === groupRevision) changeNote.value = "更新失败，已保留原列表。" + errorText(err);
      } finally {
        if (ticket === groupRevision) groupBusy.value = false;
      }
    }
    function openPick(card) {
      groupRevision++;
      groupBusy.value = blocked.value = false;
      changeNote.value = "";
      pickCard.value = card;
      pickOpen.value = true;
    }
    function onPickSubmit(payload) {
      const card = pickCard.value;
      if (blocked.value || groupBusy.value || !card || !card.torrents?.some((row) => row.token === payload.token)) return;
      void submitResource(numberOf(card), payload.token, card.lib ? "merge" : "", payload.delivery);
    }
    function openCard(card) {
      const number = numberOf(card);
      if (!number) return;
      const snapshot = {
        torrents: card.torrents || [],
        lib: card.lib || null,
        versionSummary: card.lib?.versionSummary || ""
      };
      rememberSquare(number, snapshot);
      const compact = number.replace(/[-\s]/g, "");
      if (compact && compact !== number) rememberSquare(compact, snapshot);
      emit("openMovie", { number, id: "", seed: seedFromCard({ ...card, cover: coverOf(card) }) });
    }
    watch(key, () => ensure(), { immediate: true });
    onBeforeUnmount(() => {
      seq++;
      groupRevision++;
    });
    const grid = ref(null);
    const visibleMissing = /* @__PURE__ */ new Set();
    function fillVisible() {
      if (!props.api || !visibleMissing.size) return;
      queueMissingThumbs(props.api, Array.from(visibleMissing, (number) => ({ number })));
    }
    watch(filledThumbs, fillVisible);
    watch([grid, cards], ([element, list], _, cleanup) => {
      const client = props.api;
      if (!element || !client) return;
      if (typeof IntersectionObserver === "undefined") {
        queueMissingThumbs(client, list.map((card) => ({ number: numberOf(card), thumb: coverOf(card) })));
        return;
      }
      const observer = new IntersectionObserver((entries) => {
        for (const entry2 of entries) {
          const number = entry2.target.getAttribute("data-missing");
          if (!number) continue;
          if (entry2.isIntersecting) visibleMissing.add(number);
          else visibleMissing.delete(number);
        }
        fillVisible();
      });
      element.querySelectorAll("[data-missing]").forEach((node) => observer.observe(node));
      cleanup(() => {
        observer.disconnect();
        visibleMissing.clear();
      });
    }, { flush: "post" });
    return (_ctx, _cache) => {
      const _component_v_select = _resolveComponent("v-select");
      const _component_v_text_field = _resolveComponent("v-text-field");
      const _component_v_btn = _resolveComponent("v-btn");
      return _openBlock(), _createElementBlock("div", {
        class: _normalizeClass(["avh-pt", { "avh-pt--search": searchMode }])
      }, [
        searchMode ? (_openBlock(), _createElementBlock("div", _hoisted_1, [
          _createVNode(_component_v_select, {
            modelValue: _unref(squareFilter$1).site,
            "onUpdate:modelValue": _cache[0] || (_cache[0] = ($event) => _unref(squareFilter$1).site = $event),
            class: "avh-pt__select",
            items: _ctx.searchSites,
            disabled: !_ctx.searchSites?.length,
            "aria-label": "搜索站点",
            placeholder: "未配置站点",
            density: "compact",
            variant: "outlined",
            "hide-details": ""
          }, null, 8, ["modelValue", "items", "disabled"]),
          _createVNode(_component_v_text_field, {
            modelValue: keywordDraft.value,
            "onUpdate:modelValue": _cache[1] || (_cache[1] = ($event) => keywordDraft.value = $event),
            class: "avh-pt__q",
            density: "compact",
            variant: "outlined",
            "hide-details": "",
            "single-line": "",
            clearable: "",
            autocomplete: "off",
            placeholder: "演员名、番号或关键词",
            "aria-label": "演员名、番号或关键词",
            onKeydown: _withKeys(onKeywordEnter, ["enter"]),
            "onClick:clear": clearKeyword
          }, null, 8, ["modelValue"]),
          _createVNode(_component_v_btn, {
            color: "primary",
            variant: "flat",
            "prepend-icon": changed.value || !draft.value ? "mdi-magnify" : "mdi-refresh",
            loading: busy.value && !changed.value,
            disabled: !draft.value || !_unref(squareFilter$1).site || !changed.value && loadingMore.value,
            onClick: applyKeyword
          }, {
            default: _withCtx(() => [
              _createTextVNode(_toDisplayString(changed.value || !draft.value ? "搜索" : "刷新"), 1)
            ]),
            _: 1
          }, 8, ["prepend-icon", "loading", "disabled"])
        ])) : _createCommentVNode("", true),
        _createElementVNode("div", {
          class: _normalizeClass(["avh-pt__toolbar", { "avh-pt__toolbar--folded": !more.value }])
        }, [
          !searchMode && sites.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_2, [
            (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(sites.value, (site) => {
              return _openBlock(), _createElementBlock("button", {
                key: site.name,
                type: "button",
                class: _normalizeClass({ "avh-tabs__on": site.name === activeSite.value }),
                "aria-pressed": site.name === activeSite.value,
                title: site.adapterLabel || site.name,
                onClick: ($event) => pickSite(site.name)
              }, _toDisplayString(site.name), 11, _hoisted_3);
            }), 128))
          ])) : _createCommentVNode("", true),
          _createElementVNode("div", _hoisted_4, [
            (_openBlock(), _createElementBlock(_Fragment, null, _renderList(KIND_TABS, (item) => {
              return _createElementVNode("button", {
                key: item.key,
                type: "button",
                class: _normalizeClass({ "avh-tabs__on": item.key === _unref(squareFilter$1).kind }),
                "aria-pressed": item.key === _unref(squareFilter$1).kind,
                onClick: ($event) => pickKind(item.key)
              }, _toDisplayString(item.name), 11, _hoisted_5);
            }), 64))
          ]),
          _createVNode(_component_v_btn, {
            class: "avh-pt__expand",
            variant: "tonal",
            size: "small",
            "aria-expanded": more.value,
            onClick: _cache[2] || (_cache[2] = ($event) => more.value = !more.value)
          }, {
            default: _withCtx(() => [
              _createTextVNode(_toDisplayString(more.value ? "收起" : "更多") + _toDisplayString(searchMode ? "" : "筛选") + _toDisplayString(foldedCount.value ? " · " + foldedCount.value : ""), 1)
            ]),
            _: 1
          }, 8, ["aria-expanded"]),
          searchMode || more.value ? (_openBlock(), _createElementBlock(_Fragment, { key: 1 }, [
            _createElementVNode("div", _hoisted_6, [
              (_openBlock(), _createElementBlock(_Fragment, null, _renderList(TAG_PILLS, (item) => {
                return _createElementVNode("button", {
                  key: item.key,
                  type: "button",
                  class: _normalizeClass({ "avh-pt__pill--on": tagOn(item.key), "avh-pt__ai": item.key === "ai" }),
                  "aria-pressed": tagOn(item.key),
                  onClick: ($event) => toggleTag(item.key)
                }, _toDisplayString(item.label), 11, _hoisted_7);
              }), 64))
            ]),
            _createElementVNode("div", _hoisted_8, [
              (_openBlock(), _createElementBlock(_Fragment, null, _renderList(LIB_TABS, (item) => {
                return _createElementVNode("button", {
                  key: item.key,
                  type: "button",
                  class: _normalizeClass({ "avh-tabs__on": item.key === _unref(squareFilter$1).libFilter }),
                  "aria-pressed": item.key === _unref(squareFilter$1).libFilter,
                  onClick: ($event) => pickLibFilter(item.key)
                }, _toDisplayString(item.name), 11, _hoisted_9);
              }), 64))
            ])
          ], 64)) : _createCommentVNode("", true),
          filtered.value ? (_openBlock(), _createElementBlock("button", {
            key: 2,
            class: "avh-pt__reset text-primary text-caption",
            type: "button",
            onClick: resetFilters
          }, "清除筛选")) : _createCommentVNode("", true),
          !searchMode ? (_openBlock(), _createElementBlock("div", _hoisted_10)) : _createCommentVNode("", true),
          !searchMode ? (_openBlock(), _createBlock(_component_v_text_field, {
            key: 4,
            modelValue: keywordDraft.value,
            "onUpdate:modelValue": _cache[3] || (_cache[3] = ($event) => keywordDraft.value = $event),
            class: "avh-pt__q",
            density: "compact",
            variant: "outlined",
            "hide-details": "",
            "single-line": "",
            clearable: "",
            autocomplete: "off",
            "prepend-inner-icon": "mdi-magnify",
            placeholder: "演员名、番号或关键词",
            "aria-label": "按演员名、番号或关键词检索",
            onKeydown: _withKeys(onKeywordEnter, ["enter"]),
            "onClick:clear": clearKeyword
          }, null, 8, ["modelValue"])) : _createCommentVNode("", true),
          !searchMode && !_unref(squareFilter$1).keyword && cards.value.length ? (_openBlock(), _createElementBlock("span", _hoisted_11, [
            _createTextVNode(_toDisplayString(cards.value.length) + " 部", 1),
            entry.value?.hiddenCount ? (_openBlock(), _createElementBlock("span", _hoisted_12, " · 已隐藏 " + _toDisplayString(entry.value.hiddenCount) + " 部", 1)) : _createCommentVNode("", true)
          ])) : _createCommentVNode("", true),
          !searchMode ? (_openBlock(), _createBlock(_component_v_btn, {
            key: 6,
            variant: "outlined",
            size: "small",
            loading: busy.value && !changed.value,
            onClick: _cache[4] || (_cache[4] = ($event) => changed.value ? applyKeyword() : reload())
          }, {
            default: _withCtx(() => [
              _createTextVNode(_toDisplayString(changed.value ? "搜索" : "↻ 刷新"), 1)
            ]),
            _: 1
          }, 8, ["loading"])) : _createCommentVNode("", true)
        ], 2),
        !waitingForSearch.value && _unref(squareFilter$1).keyword ? (_openBlock(), _createElementBlock("div", _hoisted_13, [
          _createElementVNode("span", {
            class: "avh-pt__term",
            title: _unref(squareFilter$1).keyword
          }, "「" + _toDisplayString(_unref(squareFilter$1).keyword) + "」", 9, _hoisted_14),
          busy.value && !entry.value ? (_openBlock(), _createElementBlock("span", _hoisted_15, "正在搜索…")) : entry.value && !error.value ? (_openBlock(), _createElementBlock("span", _hoisted_16, [
            _createTextVNode(_toDisplayString(cards.value.length) + " 部", 1),
            entry.value.hiddenCount ? (_openBlock(), _createElementBlock("span", _hoisted_17, " · 已隐藏 " + _toDisplayString(entry.value.hiddenCount) + " 部", 1)) : _createCommentVNode("", true)
          ])) : _createCommentVNode("", true),
          searchMode && filtered.value && !more.value && cards.value.length ? (_openBlock(), _createElementBlock("button", {
            key: 2,
            type: "button",
            class: "avh-pt__mobile-reset text-primary",
            onClick: resetFilters
          }, "清除筛选")) : _createCommentVNode("", true),
          entry.value?.otherKeywords?.length ? (_openBlock(), _createElementBlock("div", _hoisted_18, [
            _cache[6] || (_cache[6] = _createElementVNode("span", null, "换名搜索", -1)),
            (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(entry.value.otherKeywords, (name) => {
              return _openBlock(), _createElementBlock("button", {
                key: name,
                type: "button",
                class: "text-primary",
                onClick: ($event) => searchFor(name)
              }, _toDisplayString(name), 9, _hoisted_19);
            }), 128))
          ])) : _createCommentVNode("", true)
        ])) : _createCommentVNode("", true),
        waitingForSearch.value ? (_openBlock(), _createBlock(EmptyState, {
          key: 2,
          text: _unref(squareFilter$1).site ? "输入演员名、番号或关键词搜索站点" : "没有可用的搜索站点",
          hint: _unref(squareFilter$1).site ? "同一番号的多个版本会合并在一张海报中" : "请在「改范围」中检查站点设置"
        }, null, 8, ["text", "hint"])) : error.value ? (_openBlock(), _createBlock(ErrorState, {
          key: 3,
          message: error.value,
          retrying: busy.value,
          onRetry: reload
        }, null, 8, ["message", "retrying"])) : !entry.value ? (_openBlock(), _createBlock(PosterGridSkeleton, {
          key: 4,
          count: 12
        })) : !cards.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_20, [
          _createVNode(EmptyState, {
            text: hasMore.value ? "当前页没有符合条件的影片" : filtered.value ? "当前筛选下暂无资源" : "未找到可识别番号的影片",
            hint: hasMore.value ? "可继续查看下一页" : _unref(squareFilter$1).keyword ? "尝试其他姓名写法、关键词或站点" : "试试其他站点或分类"
          }, null, 8, ["text", "hint"]),
          filtered.value ? (_openBlock(), _createBlock(_component_v_btn, {
            key: 0,
            color: "primary",
            variant: "tonal",
            onClick: resetFilters
          }, {
            default: _withCtx(() => _cache[7] || (_cache[7] = [
              _createTextVNode("重置筛选条件")
            ])),
            _: 1
          })) : _createCommentVNode("", true)
        ])) : (_openBlock(), _createElementBlock("div", {
          key: 6,
          ref_key: "grid",
          ref: grid,
          class: "avh-pt__grid"
        }, [
          (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(cards.value, (card) => {
            return _openBlock(), _createElementBlock("div", {
              key: numberOf(card),
              class: "avh-pt__card",
              title: subOf(card),
              role: "button",
              tabindex: "0",
              "aria-label": `打开 ${numberOf(card)} 详情`,
              onClick: ($event) => openCard(card),
              onKeydown: [
                _withKeys(_withModifiers(($event) => openCard(card), ["self", "prevent"]), ["enter"]),
                _withKeys(_withModifiers(($event) => openCard(card), ["self", "prevent"]), ["space"])
              ]
            }, [
              _createElementVNode("div", {
                class: "avh-pt__cover",
                "data-missing": card.cover || card.thumb ? void 0 : numberOf(card)
              }, [
                _createVNode(Thumb, {
                  variant: "thumb",
                  src: coverOf(card),
                  alt: numberOf(card),
                  "plugin-id": _ctx.pluginId
                }, null, 8, ["src", "alt", "plugin-id"]),
                _createElementVNode("div", _hoisted_23, [
                  _createElementVNode("div", _hoisted_24, [
                    card.cnsub ? (_openBlock(), _createElementBlock("span", _hoisted_25, "中字")) : _createCommentVNode("", true),
                    card.aiUncensored ? (_openBlock(), _createElementBlock("span", _hoisted_26, "AI破解")) : _createCommentVNode("", true),
                    card.res4k ? (_openBlock(), _createElementBlock("span", _hoisted_27, "4K")) : _createCommentVNode("", true),
                    actorFavorited(card) ? (_openBlock(), _createElementBlock("span", _hoisted_28, "⭐")) : _createCommentVNode("", true)
                  ]),
                  _createElementVNode("div", _hoisted_29, [
                    card.lib ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
                      _cache[8] || (_cache[8] = _createElementVNode("span", { class: "avh-pt__badge avh-pt__badge--lib" }, "✔已入库", -1)),
                      upgradeOf(card) ? (_openBlock(), _createElementBlock("span", {
                        key: 0,
                        class: _normalizeClass(["avh-pt__badge", { "avh-pt__badge--up": leadTorrent(card)?.comparison?.kind === "better" }])
                      }, _toDisplayString(upgradeOf(card)), 3)) : _createCommentVNode("", true)
                    ], 64)) : (_openBlock(), _createElementBlock(_Fragment, { key: 1 }, [
                      stateBadgeOf(card) ? (_openBlock(), _createElementBlock("span", {
                        key: 0,
                        class: _normalizeClass(["avh-pt__badge", stateBadgeClass(stateBadgeOf(card)?.tone || "")]),
                        title: stateBadgeOf(card)?.tooltip || ""
                      }, _toDisplayString(stateBadgeOf(card)?.text || ""), 11, _hoisted_30)) : _createCommentVNode("", true)
                    ], 64)),
                    (card.torrents || []).length > 1 ? (_openBlock(), _createElementBlock("span", _hoisted_31, _toDisplayString((card.torrents || []).length) + " 个资源 ", 1)) : _createCommentVNode("", true)
                  ])
                ])
              ], 8, _hoisted_22),
              _createElementVNode("div", _hoisted_32, [
                _createElementVNode("div", _hoisted_33, [
                  _createElementVNode("b", _hoisted_34, _toDisplayString(numberOf(card)), 1),
                  discountOf(card) ? (_openBlock(), _createElementBlock("span", {
                    key: 0,
                    class: _normalizeClass(["avh-pt__discount", discountClassOf(card)])
                  }, _toDisplayString(discountOf(card)), 3)) : _createCommentVNode("", true)
                ]),
                _createElementVNode("div", {
                  class: "avh-pt__sub",
                  title: subOf(card)
                }, _toDisplayString(subOf(card)), 9, _hoisted_35),
                _createElementVNode("div", _hoisted_36, [
                  _createElementVNode("span", _hoisted_37, [
                    _createTextVNode(_toDisplayString(sizeOf(card)) + " ", 1),
                    _createElementVNode("span", {
                      class: _normalizeClass({ "text-warning": leadTorrent(card)?.seeders === 0 })
                    }, "做种 " + _toDisplayString(seedersOf(card)), 3)
                  ]),
                  _createVNode(_component_v_btn, {
                    class: "avh-pt__dl",
                    variant: "flat",
                    color: "primary",
                    size: "x-small",
                    loading: card.torrents?.length === 1 && _unref(ptDownloadState)(leadTorrent(card)?.token) === "busy",
                    disabled: buttonDisabled(card),
                    onClick: _withModifiers(($event) => onDownload(card), ["stop"])
                  }, {
                    default: _withCtx(() => [
                      _createTextVNode(_toDisplayString(buttonLabel(card)), 1)
                    ]),
                    _: 2
                  }, 1032, ["loading", "disabled", "onClick"])
                ])
              ])
            ], 40, _hoisted_21);
          }), 128))
        ], 512)),
        !error.value && (hasMore.value || cards.value.length) ? (_openBlock(), _createElementBlock("div", _hoisted_38, [
          hasMore.value ? (_openBlock(), _createBlock(_component_v_btn, {
            key: 0,
            variant: "outlined",
            size: "small",
            loading: loadingMore.value,
            disabled: busy.value || loadingMore.value,
            onClick: loadMore
          }, {
            default: _withCtx(() => _cache[9] || (_cache[9] = [
              _createTextVNode("加载下一页")
            ])),
            _: 1
          }, 8, ["loading", "disabled"])) : (_openBlock(), _createElementBlock("span", _hoisted_39, "已全部加载（" + _toDisplayString(cards.value.length) + " 部）", 1))
        ])) : _createCommentVNode("", true),
        pickOpen.value ? (_openBlock(), _createBlock(_unref(PtPickDialog), {
          key: 8,
          modelValue: pickOpen.value,
          "onUpdate:modelValue": _cache[5] || (_cache[5] = ($event) => pickOpen.value = $event),
          item: pickCard.value,
          "row-state": pickRowState.value,
          "downloader-options": downloaderOptions.value,
          "default-delivery": defaultDelivery.value,
          refreshing: groupBusy.value,
          blocked: blocked.value,
          "refresh-note": changeNote.value,
          onRefresh: refreshGroup,
          onSubmit: onPickSubmit
        }, null, 8, ["modelValue", "item", "row-state", "downloader-options", "default-delivery", "refreshing", "blocked", "refresh-note"])) : _createCommentVNode("", true),
        _createVNode(BackToTop)
      ], 2);
    };
  }
});

const PtSquareView = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-417e64ba"]]);

export { PtSquareView as default };
