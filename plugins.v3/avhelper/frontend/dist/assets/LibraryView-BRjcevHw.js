import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { E as EmptyState } from './EmptyState-v-gSJQvE.js';
import { E as ErrorState } from './ErrorState-ClfMNbBd.js';
import { N as NumCard } from './NumCard-DBHMAo96.js';
import { P as PosterGridSkeleton } from './PosterGridSkeleton-COfMu03l.js';
import { a as createDetailPrefetcher } from './prefetchDetail-BsylgYkz.js';
import { c as createLibraryRefresher } from './libraryRefresh-BtpMZ6or.js';
import { s as seedFromCard } from './detailSeed-PcdXsAPZ.js';
import { s as sharedViewCache } from './viewCache-J_mr2x5m.js';
import { u as usePagedList } from './usePagedList-Bf5DtHlv.js';
import { h as hostToast, u as unwrap, e as errorText } from './usePluginApi-mpNguEGY.js';
import { n as normKey } from './downloadHistory-Bm1WahWP.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

function matchLibraryItem(item, rawQuery) {
  const text = String(rawQuery ?? "").trim().toLowerCase();
  if (!text) return true;
  if (!item || typeof item !== "object") return false;
  const key = normKey(text);
  if (key && normKey(item.number).includes(key)) return true;
  const actors = Array.isArray(item.actors) ? item.actors : [];
  const haystack = [
    item.number,
    item.title,
    item.actor,
    ...actors.map((actor) => [actor?.name, actor?.zh, actor?.jp].filter(Boolean).join(" "))
  ].map((value) => String(value ?? "").toLowerCase()).join(" ");
  return haystack.includes(text);
}
function filterLibraryItems(items, rawQuery) {
  const list = Array.isArray(items) ? items : [];
  const text = String(rawQuery ?? "").trim();
  if (!text) return list;
  return list.filter((item) => matchLibraryItem(item, text));
}
function libraryErrorState(hasItems, message) {
  const text = String(message ?? "").trim() || "请稍后重试";
  return hasItems ? { error: "", warning: text } : { error: text, warning: "" };
}
const LIBRARY_REFRESH_SETTLE_MS = 1200;
function scheduleAfterRefresh(run, delay = LIBRARY_REFRESH_SETTLE_MS, setTimer = (fire, ms) => globalThis.setTimeout(fire, ms)) {
  return setTimer(run, Math.max(0, Number(delay) || 0));
}

const {defineComponent:_defineComponent} = await importShared('vue');

const {createElementVNode:_createElementVNode,resolveComponent:_resolveComponent,createVNode:_createVNode,createTextVNode:_createTextVNode,withCtx:_withCtx,toDisplayString:_toDisplayString,openBlock:_openBlock,createElementBlock:_createElementBlock,createCommentVNode:_createCommentVNode,createBlock:_createBlock,unref:_unref,renderList:_renderList,Fragment:_Fragment,withModifiers:_withModifiers,createSlots:_createSlots,normalizeClass:_normalizeClass} = await importShared('vue');

const _hoisted_1 = { class: "avh-library" };
const _hoisted_2 = { class: "avh-library__toolbar" };
const _hoisted_3 = {
  key: 0,
  class: "avh-library__stats"
};
const _hoisted_4 = { class: "avh-library__hint" };
const _hoisted_5 = { class: "avh-library__grid" };
const _hoisted_6 = { class: "avh-library__hint" };
const {computed,onBeforeUnmount,ref,watch} = await importShared('vue');
const ENDPOINT = "plugin/library";
const LIBRARY_PAGE_SIZE = 60;
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "LibraryView",
  props: {
    pluginId: { default: "" },
    api: { default: null },
    toast: {}
  },
  emits: ["openMovie"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const t = hostToast(props.toast);
    const { isRefreshing, refreshItem } = createLibraryRefresher(() => props.api, t);
    const items = ref([]);
    const total = ref(0);
    const libraryReady = ref(true);
    const loading = ref(false);
    const error = ref("");
    const warning = ref("");
    const loaded = ref(false);
    const query = ref("");
    const viewCache = sharedViewCache(
      "library",
      void 0,
      props.pluginId
    );
    const rows = computed(() => filterLibraryItems(items.value, query.value));
    const filtered = computed(() => !!String(query.value || "").trim());
    const {
      rows: pagedRows,
      shown: shownRows,
      total: pagedTotal,
      hasMore,
      sentinel
    } = usePagedList(rows, { pageSize: LIBRARY_PAGE_SIZE });
    const pagedHint = computed(() => hasMore.value ? `已显示 ${shownRows.value} / ${pagedTotal.value} 部 · 继续下滑自动加载` : `已全部加载（${pagedTotal.value} 部）`);
    const summary = computed(() => {
      const all = total.value || items.value.length;
      return filtered.value ? `共 ${all} 部 · 筛出 ${rows.value.length} 部` : `共 ${all} 部`;
    });
    const prefetcher = createDetailPrefetcher(() => props.api);
    async function load(fresh = false, notify = false) {
      if (loading.value) return;
      loading.value = true;
      error.value = "";
      warning.value = "";
      if (notify) t.info("正在读取媒体库…");
      try {
        const client = props.api;
        if (!client || typeof client.get !== "function") throw new Error("宿主 api 不可用");
        const response = await client.get(ENDPOINT, { params: fresh ? { fresh: 1 } : {} });
        const payload = unwrap(response);
        if (payload && typeof payload === "object" && payload.success === false) {
          throw new Error(String(payload.message || "已入库列表读取失败"));
        }
        const list = Array.isArray(payload?.items) ? payload.items : [];
        items.value = list;
        total.value = Number(payload?.total || list.length) || list.length;
        libraryReady.value = payload?.libraryReady === void 0 ? true : !!payload.libraryReady;
        loaded.value = true;
        viewCache.set({
          items: items.value,
          total: total.value,
          libraryReady: libraryReady.value
        });
        if (notify) t.success(`共 ${total.value} 部`);
      } catch (err) {
        const decided = libraryErrorState(items.value.length > 0, errorText(err));
        error.value = decided.error;
        warning.value = decided.warning;
        if (notify) t.warning(`已入库列表读取失败：${decided.error || decided.warning}`);
      } finally {
        loading.value = false;
      }
    }
    function openCard(movie) {
      emit("openMovie", {
        number: String(movie.number || ""),
        id: String(movie.id || ""),
        seed: seedFromCard(movie)
      });
    }
    function hoverCard(movie) {
      prefetcher.enqueue(movie.number, movie.id);
    }
    async function refreshCard(itemId) {
      const ok = await refreshItem(itemId);
      if (!ok) return;
      viewCache.invalidate();
      scheduleAfterRefresh(() => void load(false, false));
    }
    function cardKey(movie, index) {
      return `${movie.number || ""}#${index}`;
    }
    function versionBadgeOf(movie) {
      const row = movie;
      const direct = String(row.badge ?? "").trim();
      const labels = [];
      const push = (value) => {
        const label = String(value ?? "").trim();
        if (label && !labels.includes(label)) labels.push(label);
      };
      if (!direct) {
        const tags = row.version_tags;
        if (Array.isArray(tags)) tags.forEach(push);
        else if (tags && typeof tags === "object") {
          const dict = tags;
          if (dict.is_zh_sub) push("中字");
          if (dict.is_uncensored_leak) push("流出");
          const resolution = String(dict.resolution ?? "").trim();
          if (resolution) push(/2160|4k/i.test(resolution) ? "4K" : resolution.toUpperCase());
          if (dict.is_iso) push("ISO");
          if (dict.is_vr) push("VR");
          if (dict.part_no) push(String(dict.part_no));
          if (dict.edition) push(String(dict.edition));
        }
      }
      const merged = [direct, labels.join("/")].filter(Boolean).join(" ");
      const count = Number(row.version_count ?? row.versions ?? 0);
      if (count > 1) return merged ? `${merged} ${count}版本` : `${count}版本`;
      return merged;
    }
    watch(rows, (list) => prefetcher.enqueueMany(list), { immediate: true });
    onBeforeUnmount(() => {
      prefetcher.flush();
    });
    function restoreFromCache() {
      const snapshot = viewCache.get();
      if (!snapshot) return false;
      items.value = snapshot.items;
      total.value = snapshot.total;
      libraryReady.value = snapshot.libraryReady;
      loaded.value = true;
      return true;
    }
    function refreshNow() {
      viewCache.invalidate();
      void load(true, true);
    }
    if (restoreFromCache() && viewCache.isFresh()) ; else {
      void load(false, false);
    }
    return (_ctx, _cache) => {
      const _component_v_text_field = _resolveComponent("v-text-field");
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_chip = _resolveComponent("v-chip");
      const _component_v_alert = _resolveComponent("v-alert");
      return _openBlock(), _createElementBlock("div", _hoisted_1, [
        _createElementVNode("div", _hoisted_2, [
          _cache[4] || (_cache[4] = _createElementVNode("div", { class: "avh-library__spacer" }, null, -1)),
          _createVNode(_component_v_text_field, {
            modelValue: query.value,
            "onUpdate:modelValue": _cache[0] || (_cache[0] = ($event) => query.value = $event),
            class: "avh-library__q",
            density: "compact",
            variant: "outlined",
            "hide-details": "",
            clearable: "",
            "single-line": "",
            "prepend-inner-icon": "mdi-magnify",
            placeholder: "番号 / 片名 / 演员",
            "aria-label": "按番号、片名或演员过滤已入库的番号"
          }, null, 8, ["modelValue"]),
          _createVNode(_component_v_btn, {
            variant: "outlined",
            size: "small",
            loading: loading.value,
            onClick: refreshNow
          }, {
            default: _withCtx(() => _cache[3] || (_cache[3] = [
              _createTextVNode("↻ 刷新")
            ])),
            _: 1
          }, 8, ["loading"])
        ]),
        !error.value && (loaded.value || items.value.length) ? (_openBlock(), _createElementBlock("div", _hoisted_3, [
          _createVNode(_component_v_chip, {
            size: "x-small",
            variant: "flat",
            color: "success",
            label: ""
          }, {
            default: _withCtx(() => _cache[5] || (_cache[5] = [
              _createTextVNode("已入库")
            ])),
            _: 1
          }),
          _createElementVNode("span", _hoisted_4, _toDisplayString(summary.value), 1)
        ])) : _createCommentVNode("", true),
        warning.value && !error.value ? (_openBlock(), _createBlock(_component_v_alert, {
          key: 1,
          type: "warning",
          variant: "tonal",
          density: "compact",
          class: "avh-library__warn",
          closable: "",
          "onClick:close": _cache[1] || (_cache[1] = ($event) => warning.value = "")
        }, {
          default: _withCtx(() => [
            _createTextVNode("这次刷新失败：" + _toDisplayString(warning.value) + "（列表仍是上一次的结果）", 1)
          ]),
          _: 1
        })) : _createCommentVNode("", true),
        error.value ? (_openBlock(), _createBlock(ErrorState, {
          key: 2,
          message: `已入库列表读取失败：${error.value}`,
          retrying: loading.value,
          onRetry: _cache[2] || (_cache[2] = ($event) => load(false, false))
        }, null, 8, ["message", "retrying"])) : loading.value && !items.value.length ? (_openBlock(), _createBlock(PosterGridSkeleton, {
          key: 3,
          count: 12
        })) : !libraryReady.value && !items.value.length ? (_openBlock(), _createBlock(EmptyState, {
          key: 4,
          text: "没有连上 Emby 媒体库",
          hint: "插件默认复用 MoviePilot「设置 → 媒体服务器」里已启用的 Emby；也可以在「设置 → 媒体库」里单独填 host 与 api_key"
        })) : !items.value.length ? (_openBlock(), _createBlock(EmptyState, {
          key: 5,
          text: "媒体库里还没有片子<br>下载并整理入库后，这里会按入库时间列出全部番号"
        })) : filtered.value && !rows.value.length ? (_openBlock(), _createBlock(EmptyState, {
          key: 6,
          text: "没有匹配的番号",
          hint: "试试清空搜索词，或者换个番号 / 演员名"
        })) : (_openBlock(), _createElementBlock(_Fragment, { key: 7 }, [
          _createElementVNode("div", _hoisted_5, [
            (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(_unref(pagedRows), (movie, index) => {
              return _openBlock(), _createElementBlock("div", {
                key: cardKey(movie, index),
                class: _normalizeClass(["avh-library__cell", { "avh-library__cell--busy": !!movie.lib?.id && _unref(isRefreshing)(movie.lib?.id) }])
              }, [
                _createVNode(NumCard, {
                  movie,
                  "plugin-id": _ctx.pluginId,
                  mode: "library",
                  "version-badge": versionBadgeOf(movie),
                  onSelect: ($event) => openCard(movie),
                  onHover: ($event) => hoverCard(movie)
                }, _createSlots({ _: 2 }, [
                  movie.lib?.id ? {
                    name: "overlay",
                    fn: _withCtx(() => [
                      _createVNode(_component_v_btn, {
                        class: "avh-library__refresh",
                        icon: "mdi-refresh",
                        size: "small",
                        variant: "text",
                        density: "comfortable",
                        loading: _unref(isRefreshing)(movie.lib?.id),
                        disabled: _unref(isRefreshing)(movie.lib?.id),
                        title: "通知 Emby 重刷元数据",
                        "aria-label": "通知 Emby 重刷元数据",
                        onClick: _withModifiers(($event) => refreshCard(movie.lib?.id || ""), ["stop"])
                      }, null, 8, ["loading", "disabled", "onClick"])
                    ]),
                    key: "0"
                  } : void 0
                ]), 1032, ["movie", "plugin-id", "version-badge", "onSelect", "onHover"])
              ], 2);
            }), 128))
          ]),
          _createElementVNode("div", {
            ref_key: "sentinel",
            ref: sentinel,
            class: "avh-library__more"
          }, [
            _createElementVNode("span", _hoisted_6, _toDisplayString(pagedHint.value), 1)
          ], 512)
        ], 64))
      ]);
    };
  }
});

const LibraryView = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-3090db3c"]]);

export { LibraryView as default };
