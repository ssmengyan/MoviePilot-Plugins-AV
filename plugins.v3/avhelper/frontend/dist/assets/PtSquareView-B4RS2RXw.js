const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./PtPickDialog-CQYmrzPQ.js","./__federation_fn_import-JrT3xvdd.js","./ptSquareCache-C6AdOLFA.js","./usePluginApi-BloxvG9w.js","./cacheScope-Clc5Ia5R.js","./filmMemory-bAgBG8op.js","./_plugin-vue_export-helper-pcqpp-6-.js","./PtPickDialog-hSC_uQNo.css"])))=>i.map(i=>d[i]);
import { d as definePluginAsync, _ as __vitePreload } from './asyncComponent-BhG1azQZ.js';
import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { B as BackToTop } from './BackToTop-eioH5Qmq.js';
import { E as EmptyState } from './EmptyState-Bjwtkp8F.js';
import { E as ErrorState } from './ErrorState-BgZeG7NP.js';
import { P as PosterGridSkeleton } from './PosterGridSkeleton-BM7SzNbl.js';
import { T as Thumb } from './Thumb-DdV57qYO.js';
import { q as queueMissingThumbs, f as filledThumbs } from './common-C2AaNZCh.js';
import { p as pushBottomToast } from './bottomToast-C087uttk.js';
import { h as hostToast, u as unwrap, e as errorText } from './usePluginApi-BloxvG9w.js';
import { e as enterWithoutComposition } from './ime-SA9N_lJM.js';
import { a as seenBadge, d as duplicateConfirmMessage } from './filmMemory-bAgBG8op.js';
import { s as seedFromCard } from './detailSeed-PcdXsAPZ.js';
import { u as useHostConfirm } from './useHostDialogs-BAe2sF63.js';
import { f as filterKey, s as squareCache, a as squareSites, b as squareFilter, p as ptDownloadState, r as resetPtSubmitted, c as rememberSquare, m as mergeSquareItems, d as submitPtDownload } from './ptSquareCache-C6AdOLFA.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {renderList:_renderList,Fragment:_Fragment,openBlock:_openBlock,createElementBlock:_createElementBlock,toDisplayString:_toDisplayString,normalizeClass:_normalizeClass,createCommentVNode:_createCommentVNode,unref:_unref,createElementVNode:_createElementVNode,resolveComponent:_resolveComponent,withKeys:_withKeys,createVNode:_createVNode,createTextVNode:_createTextVNode,withCtx:_withCtx,createBlock:_createBlock,withModifiers:_withModifiers} = await importShared('vue');

const _hoisted_1 = { class: "avh-pt" };
const _hoisted_2 = { class: "avh-pt__toolbar" };
const _hoisted_3 = {
  key: 0,
  class: "avh-tabs"
};
const _hoisted_4 = ["aria-pressed", "title", "onClick"];
const _hoisted_5 = { class: "avh-tabs" };
const _hoisted_6 = ["aria-pressed", "onClick"];
const _hoisted_7 = { class: "avh-pt__pills" };
const _hoisted_8 = ["aria-pressed", "onClick"];
const _hoisted_9 = { class: "avh-tabs" };
const _hoisted_10 = ["aria-pressed", "onClick"];
const _hoisted_11 = {
  key: 1,
  class: "avh-pt__hint"
};
const _hoisted_12 = { class: "avh-pt__grid" };
const _hoisted_13 = ["title", "aria-label", "onClick", "onKeydown"];
const _hoisted_14 = { class: "avh-pt__cover" };
const _hoisted_15 = { class: "avh-pt__badges" };
const _hoisted_16 = { class: "avh-pt__badge-group" };
const _hoisted_17 = {
  key: 0,
  class: "avh-pt__badge avh-pt__badge--cn"
};
const _hoisted_18 = {
  key: 1,
  class: "avh-pt__badge avh-pt__badge--ai"
};
const _hoisted_19 = {
  key: 2,
  class: "avh-pt__badge avh-pt__badge--4k"
};
const _hoisted_20 = {
  key: 3,
  class: "avh-pt__badge avh-pt__badge--star"
};
const _hoisted_21 = { class: "avh-pt__badge-group avh-pt__badge-group--state" };
const _hoisted_22 = ["title"];
const _hoisted_23 = {
  key: 2,
  class: "avh-pt__badge avh-pt__badge--count"
};
const _hoisted_24 = { class: "avh-pt__meta" };
const _hoisted_25 = { class: "avh-pt__row avh-pt__row--num" };
const _hoisted_26 = { class: "avh-pt__num" };
const _hoisted_27 = ["title"];
const _hoisted_28 = { class: "avh-pt__row" };
const _hoisted_29 = { class: "avh-pt__spec" };
const _hoisted_30 = { class: "avh-pt__more" };
const _hoisted_31 = {
  key: 1,
  class: "avh-pt__hint"
};
const {computed,ref,watch} = await importShared('vue');
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "PtSquareView",
  props: {
    store: {},
    pluginId: { default: "" },
    api: { default: null },
    toast: {}
  },
  emits: ["openMovie", "refreshSide"],
  setup(__props, { emit: __emit }) {
    const PtPickDialog = definePluginAsync(() => __vitePreload(() => import('./PtPickDialog-CQYmrzPQ.js'),true?__vite__mapDeps([0,1,2,3,4,5,6,7]):void 0,import.meta.url));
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
    const key = computed(() => filterKey(squareFilter));
    const entry = computed(() => squareCache.get(key.value) || null);
    const cards = computed(() => entry.value?.items || []);
    const error = computed(() => String(entry.value?.error || ""));
    const hasMore = computed(() => !!entry.value?.hasMore);
    const sites = computed(() => squareSites.value);
    const activeSite = computed(() => squareFilter.site || String(entry.value?.site || ""));
    const keywordDraft = ref(String(squareFilter.keyword || ""));
    const busy = ref(false);
    const loadingMore = ref(false);
    function pickSite(name) {
      squareFilter.site = String(name || "");
    }
    function pickKind(value) {
      squareFilter.kind = value;
    }
    function pickLibFilter(value) {
      squareFilter.libFilter = value;
    }
    function tagOn(tag) {
      return !!squareFilter[tag];
    }
    function toggleTag(tag) {
      squareFilter[tag] = !squareFilter[tag];
    }
    function applyKeyword() {
      const next = String(keywordDraft.value || "").trim();
      if (next === squareFilter.keyword) {
        void reload();
        return;
      }
      squareFilter.keyword = next;
    }
    function onKeywordEnter(event) {
      enterWithoutComposition(event, applyKeyword);
    }
    function clearKeyword() {
      keywordDraft.value = "";
      if (!squareFilter.keyword) return;
      squareFilter.keyword = "";
    }
    let seq = 0;
    function buildParams(page, fresh) {
      const params = { page };
      if (squareFilter.site) params.site = squareFilter.site;
      if (squareFilter.kind !== "all") params.kind = squareFilter.kind;
      if (squareFilter.ai) params.ai = 1;
      if (squareFilter.cnsub) params.cnsub = 1;
      if (squareFilter.res4k) params.res4k = 1;
      if (squareFilter.free) params.free = 1;
      if (squareFilter.libFilter !== "all") params.libFilter = squareFilter.libFilter;
      if (squareFilter.keyword) params.keyword = squareFilter.keyword;
      if (fresh) params.fresh = 1;
      return params;
    }
    async function fetchPage(page, fresh, append) {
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
      if (append) loadingMore.value = true;
      else busy.value = true;
      try {
        const raw = await client.get("plugin/pt-square", { params: buildParams(page, fresh) });
        if (token !== seq) return;
        const payload = unwrap(raw) || {};
        if (payload.success === false) {
          throw new Error(String(payload.message || "PT 广场读取失败"));
        }
        const items = Array.isArray(payload.items) ? payload.items : [];
        if (Array.isArray(payload.sites)) squareSites.value = payload.sites;
        const resolved = String(payload.site || "");
        if (resolved && resolved !== squareFilter.site) squareFilter.site = resolved;
        const targetKey = key.value;
        const previous = squareCache.get(targetKey);
        const merged = mergeSquareItems(append ? previous?.items : [], items);
        squareCache.set(targetKey, {
          items: merged,
          page: Number(payload.page || page) || page,
          hasMore: !!payload.hasMore,
          cachedAt: String(payload.cachedAt || ""),
          error: "",
          site: resolved
        });
        if (fresh) t.success("列表已更新");
      } catch (err) {
        if (token !== seq) return;
        const message = errorText(err);
        if (append) {
          pushBottomToast("warning", "加载下一页失败");
          pushBottomToast("info", message);
          return;
        }
        const previous = squareCache.get(key.value);
        const kept = !!previous?.items.length;
        if (fresh || !kept) {
          pushBottomToast("warning", "PT 广场读取失败");
          pushBottomToast("info", message);
        }
        squareCache.set(key.value, {
          items: previous?.items || [],
          page: previous?.page || 0,
          hasMore: previous?.hasMore || false,
          cachedAt: previous?.cachedAt || "",
          error: kept ? "" : message,
          site: previous?.site || ""
        });
      } finally {
        if (token === seq) {
          busy.value = false;
          loadingMore.value = false;
        }
      }
    }
    function ensure() {
      if (entry.value) return;
      void fetchPage(1, false, false);
    }
    async function reload() {
      if (busy.value) return;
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
      return card.lib ? "查看版本" : "下载";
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
      if (card.lib || (card.torrents || []).length >= 2) {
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
    function openPick(card) {
      pickCard.value = card;
      pickOpen.value = true;
    }
    function onPickSubmit(payload) {
      const card = pickCard.value;
      if (!card || !card.torrents?.some((row) => row.token === payload.token)) return;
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
      emit("openMovie", { number, id: "", seed: seedFromCard(card) });
    }
    watch(key, () => ensure(), { immediate: true });
    watch(cards, (list) => {
      const client = props.api;
      if (!client) return;
      queueMissingThumbs(
        client,
        list.map((card) => ({ number: numberOf(card), thumb: String(card.cover || card.thumb || "") }))
      );
    }, { immediate: true });
    return (_ctx, _cache) => {
      const _component_v_text_field = _resolveComponent("v-text-field");
      const _component_v_btn = _resolveComponent("v-btn");
      return _openBlock(), _createElementBlock("div", _hoisted_1, [
        _createElementVNode("div", _hoisted_2, [
          sites.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_3, [
            (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(sites.value, (site) => {
              return _openBlock(), _createElementBlock("button", {
                key: site.name,
                type: "button",
                class: _normalizeClass({ "avh-tabs__on": site.name === activeSite.value }),
                "aria-pressed": site.name === activeSite.value,
                title: site.adapterLabel || site.name,
                onClick: ($event) => pickSite(site.name)
              }, _toDisplayString(site.name), 11, _hoisted_4);
            }), 128))
          ])) : _createCommentVNode("", true),
          _createElementVNode("div", _hoisted_5, [
            (_openBlock(), _createElementBlock(_Fragment, null, _renderList(KIND_TABS, (item) => {
              return _createElementVNode("button", {
                key: item.key,
                type: "button",
                class: _normalizeClass({ "avh-tabs__on": item.key === _unref(squareFilter).kind }),
                "aria-pressed": item.key === _unref(squareFilter).kind,
                onClick: ($event) => pickKind(item.key)
              }, _toDisplayString(item.name), 11, _hoisted_6);
            }), 64))
          ]),
          _createElementVNode("div", _hoisted_7, [
            (_openBlock(), _createElementBlock(_Fragment, null, _renderList(TAG_PILLS, (item) => {
              return _createElementVNode("button", {
                key: item.key,
                type: "button",
                class: _normalizeClass({ "avh-pt__pill--on": tagOn(item.key) }),
                "aria-pressed": tagOn(item.key),
                onClick: ($event) => toggleTag(item.key)
              }, _toDisplayString(item.label), 11, _hoisted_8);
            }), 64))
          ]),
          _createElementVNode("div", _hoisted_9, [
            (_openBlock(), _createElementBlock(_Fragment, null, _renderList(LIB_TABS, (item) => {
              return _createElementVNode("button", {
                key: item.key,
                type: "button",
                class: _normalizeClass({ "avh-tabs__on": item.key === _unref(squareFilter).libFilter }),
                "aria-pressed": item.key === _unref(squareFilter).libFilter,
                onClick: ($event) => pickLibFilter(item.key)
              }, _toDisplayString(item.name), 11, _hoisted_10);
            }), 64))
          ]),
          _cache[3] || (_cache[3] = _createElementVNode("div", { class: "avh-pt__spacer" }, null, -1)),
          _createVNode(_component_v_text_field, {
            modelValue: keywordDraft.value,
            "onUpdate:modelValue": _cache[0] || (_cache[0] = ($event) => keywordDraft.value = $event),
            class: "avh-pt__q",
            density: "compact",
            variant: "outlined",
            "hide-details": "",
            "single-line": "",
            clearable: "",
            autocomplete: "off",
            "prepend-inner-icon": "mdi-magnify",
            placeholder: "关键词",
            "aria-label": "按站内关键词检索",
            onKeydown: _withKeys(onKeywordEnter, ["enter"]),
            "onClick:clear": clearKeyword
          }, null, 8, ["modelValue"]),
          cards.value.length ? (_openBlock(), _createElementBlock("span", _hoisted_11, _toDisplayString(cards.value.length) + " 部", 1)) : _createCommentVNode("", true),
          _createVNode(_component_v_btn, {
            variant: "outlined",
            size: "small",
            loading: busy.value,
            onClick: reload
          }, {
            default: _withCtx(() => _cache[2] || (_cache[2] = [
              _createTextVNode("↻ 刷新")
            ])),
            _: 1
          }, 8, ["loading"])
        ]),
        error.value ? (_openBlock(), _createBlock(ErrorState, {
          key: 0,
          message: `PT 广场读取失败：${error.value}`,
          retrying: busy.value,
          onRetry: reload
        }, null, 8, ["message", "retrying"])) : !entry.value ? (_openBlock(), _createBlock(PosterGridSkeleton, {
          key: 1,
          count: 12
        })) : !cards.value.length ? (_openBlock(), _createBlock(EmptyState, {
          key: 2,
          text: "该站点暂无资源",
          hint: "可切换分类、标签或站点后重试"
        })) : (_openBlock(), _createElementBlock(_Fragment, { key: 3 }, [
          _createElementVNode("div", _hoisted_12, [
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
                _createElementVNode("div", _hoisted_14, [
                  _createVNode(Thumb, {
                    variant: "thumb",
                    src: coverOf(card),
                    alt: numberOf(card),
                    "plugin-id": _ctx.pluginId
                  }, null, 8, ["src", "alt", "plugin-id"]),
                  _createElementVNode("div", _hoisted_15, [
                    _createElementVNode("div", _hoisted_16, [
                      card.cnsub ? (_openBlock(), _createElementBlock("span", _hoisted_17, "中字")) : _createCommentVNode("", true),
                      card.aiUncensored ? (_openBlock(), _createElementBlock("span", _hoisted_18, "AI破解")) : _createCommentVNode("", true),
                      card.res4k ? (_openBlock(), _createElementBlock("span", _hoisted_19, "4K")) : _createCommentVNode("", true),
                      actorFavorited(card) ? (_openBlock(), _createElementBlock("span", _hoisted_20, "⭐")) : _createCommentVNode("", true)
                    ]),
                    _createElementVNode("div", _hoisted_21, [
                      card.lib ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
                        _cache[4] || (_cache[4] = _createElementVNode("span", { class: "avh-pt__badge avh-pt__badge--lib" }, "✔已入库", -1)),
                        upgradeOf(card) ? (_openBlock(), _createElementBlock("span", {
                          key: 0,
                          class: _normalizeClass(["avh-pt__badge", { "avh-pt__badge--up": leadTorrent(card)?.comparison?.kind === "better" }])
                        }, _toDisplayString(upgradeOf(card)), 3)) : _createCommentVNode("", true)
                      ], 64)) : (_openBlock(), _createElementBlock(_Fragment, { key: 1 }, [
                        stateBadgeOf(card) ? (_openBlock(), _createElementBlock("span", {
                          key: 0,
                          class: _normalizeClass(["avh-pt__badge", stateBadgeClass(stateBadgeOf(card)?.tone || "")]),
                          title: stateBadgeOf(card)?.tooltip || ""
                        }, _toDisplayString(stateBadgeOf(card)?.text || ""), 11, _hoisted_22)) : _createCommentVNode("", true)
                      ], 64)),
                      (card.torrents || []).length > 1 ? (_openBlock(), _createElementBlock("span", _hoisted_23, _toDisplayString((card.torrents || []).length) + " 个资源 ", 1)) : _createCommentVNode("", true)
                    ])
                  ])
                ]),
                _createElementVNode("div", _hoisted_24, [
                  _createElementVNode("div", _hoisted_25, [
                    _createElementVNode("b", _hoisted_26, _toDisplayString(numberOf(card)), 1),
                    discountOf(card) ? (_openBlock(), _createElementBlock("span", {
                      key: 0,
                      class: _normalizeClass(["avh-pt__discount", discountClassOf(card)])
                    }, _toDisplayString(discountOf(card)), 3)) : _createCommentVNode("", true)
                  ]),
                  _createElementVNode("div", {
                    class: "avh-pt__sub",
                    title: subOf(card)
                  }, _toDisplayString(subOf(card)), 9, _hoisted_27),
                  _createElementVNode("div", _hoisted_28, [
                    _createElementVNode("span", _hoisted_29, [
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
              ], 40, _hoisted_13);
            }), 128))
          ]),
          _createElementVNode("div", _hoisted_30, [
            hasMore.value ? (_openBlock(), _createBlock(_component_v_btn, {
              key: 0,
              variant: "outlined",
              size: "small",
              loading: loadingMore.value,
              disabled: loadingMore.value,
              onClick: loadMore
            }, {
              default: _withCtx(() => _cache[5] || (_cache[5] = [
                _createTextVNode("加载下一页")
              ])),
              _: 1
            }, 8, ["loading", "disabled"])) : (_openBlock(), _createElementBlock("span", _hoisted_31, "已全部加载（" + _toDisplayString(cards.value.length) + " 部）", 1))
          ])
        ], 64)),
        pickOpen.value ? (_openBlock(), _createBlock(_unref(PtPickDialog), {
          key: 4,
          modelValue: pickOpen.value,
          "onUpdate:modelValue": _cache[1] || (_cache[1] = ($event) => pickOpen.value = $event),
          item: pickCard.value,
          "row-state": pickRowState.value,
          "downloader-options": downloaderOptions.value,
          "default-delivery": defaultDelivery.value,
          onSubmit: onPickSubmit
        }, null, 8, ["modelValue", "item", "row-state", "downloader-options", "default-delivery"])) : _createCommentVNode("", true),
        _createVNode(BackToTop)
      ]);
    };
  }
});

const PtSquareView = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-92f8500d"]]);

export { PtSquareView as default };
