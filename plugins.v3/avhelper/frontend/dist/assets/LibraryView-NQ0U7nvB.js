import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { n as normKey } from './downloadHistory-CjN2bPbL.js';
import { u as unwrap, e as errorText, h as hostToast } from './usePluginApi-BrvGqySZ.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';
import { r as requestSettingsSection } from './settingsJump-CctRPjh8.js';
import { E as EmptyState } from './EmptyState-Bjwtkp8F.js';
import { E as ErrorState } from './ErrorState-BgZeG7NP.js';
import { N as NumCard } from './NumCard-BJJxiOoH.js';
import { P as PosterGridSkeleton } from './PosterGridSkeleton-BM7SzNbl.js';
import { a as createDetailPrefetcher } from './prefetchDetail-rpwuFf2p.js';
import { c as createLibraryRefresher } from './libraryRefresh-DvEf7hub.js';
import { s as seedFromCard } from './detailSeed-PcdXsAPZ.js';
import { s as sharedViewCache } from './viewCache-J_mr2x5m.js';
import { u as usePagedList } from './usePagedList-Bf5DtHlv.js';

const subtitleBlocks = {
  unauthorized: "目录未授权",
  inaccessible: "请检查挂载和读取权限",
  readonly: "目录不可写",
  number: "无法识别番号",
  unsupported: "不支持此文件或路径",
  symlink: "不支持符号链接",
  streams: "媒体库未返回轨道信息"
};
const subtitleFilters = [
  { value: "all", title: "全部字幕状态" },
  { value: "missing", title: "未发现字幕" },
  { value: "present", title: "有字幕" },
  { value: "tagged", title: "中字标签" },
  { value: "embedded", title: "内封字幕" },
  { value: "external", title: "外挂字幕" },
  { value: "unknown", title: "状态未知" }
];
function subtitleState(source) {
  if (source.subtitles?.length) return "present";
  return source.streamsKnown ? "missing" : "unknown";
}
function subtitleLabel(source) {
  const labels = { embedded: "内封", external: "外挂", tagged: "中字标签" };
  return source.subtitles?.map((key) => labels[key]).join(" · ") || (source.streamsKnown ? "未发现字幕" : "字幕未知");
}
function matchesSubtitles(versions, filter) {
  if (filter === "all") return true;
  if (!versions?.length) return filter === "unknown";
  return versions.some((v) => subtitleState(v) === filter || v.subtitles?.some((type) => type === filter));
}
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

function batchTargets(movies) {
  const seen = /* @__PURE__ */ new Set();
  const targets = [];
  for (const { number, lib } of movies) {
    if (!number || !lib?.id) continue;
    for (const source of lib.versions ?? []) {
      const { itemId, sourceId } = source;
      if (!itemId || !sourceId || !source.canFetch || subtitleState(source) !== "missing") continue;
      const key = JSON.stringify([itemId, sourceId]);
      if (seen.has(key)) continue;
      seen.add(key);
      targets.push({ number, id: lib.id, itemId, sourceId });
    }
  }
  return targets;
}

const {defineComponent:_defineComponent$1} = await importShared('vue');

const {createTextVNode:_createTextVNode$1,resolveComponent:_resolveComponent$1,withCtx:_withCtx$1,createVNode:_createVNode$1,toDisplayString:_toDisplayString$1,Fragment:_Fragment$1,openBlock:_openBlock$1,createElementBlock:_createElementBlock$1,createCommentVNode:_createCommentVNode$1,createElementVNode:_createElementVNode$1,createBlock:_createBlock$1,renderList:_renderList$1} = await importShared('vue');

const _hoisted_1$1 = {
  key: 0,
  class: "avh-batch"
};
const _hoisted_2$1 = {
  key: 0,
  class: "avh-batch__row"
};
const _hoisted_3$1 = {
  key: 2,
  class: "avh-batch__box"
};
const _hoisted_4$1 = {
  class: "avh-batch__row",
  role: "status"
};
const _hoisted_5$1 = { key: 0 };
const _hoisted_6$1 = { class: "avh-batch__row" };
const _hoisted_7$1 = { key: 1 };
const _hoisted_8$1 = { key: 2 };
const {computed: computed$1,onBeforeUnmount: onBeforeUnmount$1,ref: ref$1,watch: watch$1} = await importShared('vue');
const _sfc_main$1 = /* @__PURE__ */ _defineComponent$1({
  __name: "SubtitleBatchPanel",
  props: {
    api: {},
    movies: {},
    enabled: { type: Boolean },
    filtered: { type: Boolean }
  },
  emits: ["busy", "refresh"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const targets = computed$1(() => batchTargets(props.movies));
    const selection = ref$1([]);
    const dialog = ref$1(false);
    const state = ref$1();
    const pending = ref$1(false);
    const problem = ref$1("");
    const hidden = ref$1(false);
    const active = computed$1(() => ["running", "stopping"].includes(state.value?.status ?? ""));
    const title = computed$1(() => ({
      idle: "",
      running: "正在补字幕",
      stopping: "正在停止",
      stopped: "已停止",
      done: "批量补字幕完成",
      error: "任务中断"
    })[state.value?.status ?? "idle"]);
    let timer;
    let serial = 0;
    async function sync(action) {
      if (!props.api || pending.value) return;
      clearTimeout(timer);
      const request = ++serial;
      pending.value = !!action;
      try {
        const response = action ? await props.api.post("plugin/library/subtitles/batch", action === "start" ? { action, items: selection.value } : { action, job: state.value?.job }) : await props.api.get("plugin/library/subtitles/progress");
        if (request !== serial) return;
        const next = unwrap(response);
        if (!next?.status || response?.success === false) throw new Error(response?.message || "无法获取批量任务进度");
        const wasActive = active.value;
        state.value = next;
        emit("busy", active.value);
        if (wasActive && !active.value) emit("refresh");
        problem.value = "";
        if (action) hidden.value = false;
      } catch (err) {
        if (request === serial) problem.value = errorText(err);
      } finally {
        if (request === serial) {
          pending.value = false;
          if (active.value || action && problem.value) timer = setTimeout(() => void sync(), 3e3);
        }
      }
    }
    function confirmBatch() {
      selection.value = targets.value;
      dialog.value = true;
    }
    function start() {
      dialog.value = false;
      void sync("start");
    }
    watch$1(() => props.api, () => void sync(), { immediate: true });
    onBeforeUnmount$1(() => {
      serial++;
      clearTimeout(timer);
    });
    return (_ctx, _cache) => {
      const _component_v_btn = _resolveComponent$1("v-btn");
      const _component_v_alert = _resolveComponent$1("v-alert");
      const _component_v_spacer = _resolveComponent$1("v-spacer");
      const _component_v_progress_linear = _resolveComponent$1("v-progress-linear");
      const _component_v_card_text = _resolveComponent$1("v-card-text");
      const _component_v_card_actions = _resolveComponent$1("v-card-actions");
      const _component_v_card = _resolveComponent$1("v-card");
      const _component_v_dialog = _resolveComponent$1("v-dialog");
      return targets.value.length || state.value?.job || problem.value ? (_openBlock$1(), _createElementBlock$1("div", _hoisted_1$1, [
        !active.value && targets.value.length && _ctx.enabled ? (_openBlock$1(), _createElementBlock$1("div", _hoisted_2$1, [
          _createVNode$1(_component_v_btn, {
            color: "primary",
            variant: "tonal",
            size: "small",
            "prepend-icon": "mdi-subtitles-outline",
            disabled: pending.value || targets.value.length > 5e3,
            onClick: confirmBatch
          }, {
            default: _withCtx$1(() => _cache[5] || (_cache[5] = [
              _createTextVNode$1("批量补字幕")
            ])),
            _: 1
          }, 8, ["disabled"]),
          _createElementVNode$1("span", null, [
            _createTextVNode$1(_toDisplayString$1(_ctx.filtered ? "当前筛选" : "全部已入库") + " · " + _toDisplayString$1(targets.value.length) + " 个版本可补 ", 1),
            targets.value.length > 5e3 ? (_openBlock$1(), _createElementBlock$1(_Fragment$1, { key: 0 }, [
              _createTextVNode$1("，请筛选至 5000 个以内")
            ], 64)) : _createCommentVNode$1("", true)
          ])
        ])) : _createCommentVNode$1("", true),
        problem.value ? (_openBlock$1(), _createBlock$1(_component_v_alert, {
          key: 1,
          type: "warning",
          density: "compact",
          variant: "tonal"
        }, {
          default: _withCtx$1(() => [
            _createTextVNode$1(_toDisplayString$1(problem.value) + " ", 1),
            _createVNode$1(_component_v_btn, {
              variant: "text",
              size: "small",
              onClick: _cache[0] || (_cache[0] = ($event) => sync())
            }, {
              default: _withCtx$1(() => _cache[6] || (_cache[6] = [
                _createTextVNode$1("刷新进度")
              ])),
              _: 1
            })
          ]),
          _: 1
        })) : _createCommentVNode$1("", true),
        state.value?.job && (!hidden.value || active.value) ? (_openBlock$1(), _createElementBlock$1("div", _hoisted_3$1, [
          _createElementVNode$1("div", _hoisted_4$1, [
            _createElementVNode$1("strong", null, _toDisplayString$1(title.value) + " · " + _toDisplayString$1(state.value.done) + " / " + _toDisplayString$1(state.value.total), 1),
            state.value.current ? (_openBlock$1(), _createElementBlock$1("span", _hoisted_5$1, _toDisplayString$1(state.value.current), 1)) : _createCommentVNode$1("", true),
            _createVNode$1(_component_v_spacer),
            active.value ? (_openBlock$1(), _createBlock$1(_component_v_btn, {
              key: 1,
              variant: "text",
              size: "small",
              color: "warning",
              disabled: pending.value || state.value.status === "stopping",
              onClick: _cache[1] || (_cache[1] = ($event) => sync("stop"))
            }, {
              default: _withCtx$1(() => _cache[7] || (_cache[7] = [
                _createTextVNode$1("停止任务")
              ])),
              _: 1
            }, 8, ["disabled"])) : (_openBlock$1(), _createBlock$1(_component_v_btn, {
              key: 2,
              variant: "text",
              size: "small",
              onClick: _cache[2] || (_cache[2] = ($event) => hidden.value = true)
            }, {
              default: _withCtx$1(() => _cache[8] || (_cache[8] = [
                _createTextVNode$1("收起")
              ])),
              _: 1
            }))
          ]),
          active.value ? (_openBlock$1(), _createBlock$1(_component_v_progress_linear, {
            key: 0,
            color: "primary",
            "model-value": 100 * state.value.done / state.value.total,
            "aria-label": "批量补字幕进度",
            rounded: ""
          }, null, 8, ["model-value"])) : _createCommentVNode$1("", true),
          _createElementVNode$1("div", _hoisted_6$1, [
            _createElementVNode$1("span", null, "已保存 " + _toDisplayString$1(state.value.saved), 1),
            _createElementVNode$1("span", null, "未找到 " + _toDisplayString$1(state.value.missing), 1),
            _createElementVNode$1("span", null, "已跳过 " + _toDisplayString$1(state.value.skipped), 1),
            _createElementVNode$1("span", null, "失败 " + _toDisplayString$1(state.value.failed), 1)
          ]),
          state.value.message ? (_openBlock$1(), _createElementBlock$1("div", _hoisted_7$1, _toDisplayString$1(state.value.message), 1)) : _createCommentVNode$1("", true),
          state.value.issues.length ? (_openBlock$1(), _createElementBlock$1("details", _hoisted_8$1, [
            _createElementVNode$1("summary", null, "未找到或失败的记录（最近 " + _toDisplayString$1(state.value.issues.length) + " 条）", 1),
            (_openBlock$1(true), _createElementBlock$1(_Fragment$1, null, _renderList$1(state.value.issues, (issue, i) => {
              return _openBlock$1(), _createElementBlock$1("div", { key: i }, _toDisplayString$1(issue), 1);
            }), 128))
          ])) : _createCommentVNode$1("", true)
        ])) : _createCommentVNode$1("", true),
        _createVNode$1(_component_v_dialog, {
          modelValue: dialog.value,
          "onUpdate:modelValue": _cache[4] || (_cache[4] = ($event) => dialog.value = $event),
          "max-width": "430"
        }, {
          default: _withCtx$1(() => [
            _createVNode$1(_component_v_card, { title: "批量补字幕" }, {
              default: _withCtx$1(() => [
                _createVNode$1(_component_v_card_text, null, {
                  default: _withCtx$1(() => [
                    _createTextVNode$1(" 将为" + _toDisplayString$1(_ctx.filtered ? "当前筛选结果" : "全部已入库影片") + "中的 ", 1),
                    _createElementVNode$1("strong", null, _toDisplayString$1(selection.value.length), 1),
                    _cache[9] || (_cache[9] = _createTextVNode$1(" 个版本逐个搜索字幕，包括尚未滚动显示的影片。按偏好语言保存到影片目录，已有字幕不会覆盖。 ")),
                    _cache[10] || (_cache[10] = _createElementVNode$1("div", { class: "mt-3" }, "离开页面后任务会继续。可随时停止，重载插件会结束任务。", -1))
                  ]),
                  _: 1
                }),
                _createVNode$1(_component_v_card_actions, null, {
                  default: _withCtx$1(() => [
                    _createVNode$1(_component_v_spacer),
                    _createVNode$1(_component_v_btn, {
                      onClick: _cache[3] || (_cache[3] = ($event) => dialog.value = false)
                    }, {
                      default: _withCtx$1(() => _cache[11] || (_cache[11] = [
                        _createTextVNode$1("取消")
                      ])),
                      _: 1
                    }),
                    _createVNode$1(_component_v_btn, {
                      color: "primary",
                      variant: "flat",
                      disabled: pending.value || active.value || !_ctx.enabled,
                      onClick: start
                    }, {
                      default: _withCtx$1(() => _cache[12] || (_cache[12] = [
                        _createTextVNode$1("开始补字幕")
                      ])),
                      _: 1
                    }, 8, ["disabled"])
                  ]),
                  _: 1
                })
              ]),
              _: 1
            })
          ]),
          _: 1
        }, 8, ["modelValue"])
      ])) : _createCommentVNode$1("", true);
    };
  }
});

const SubtitleBatchPanel = /* @__PURE__ */ _export_sfc(_sfc_main$1, [["__scopeId", "data-v-19437a2e"]]);

const {defineComponent:_defineComponent} = await importShared('vue');

const {unref:_unref,resolveComponent:_resolveComponent,createVNode:_createVNode,createElementVNode:_createElementVNode,createTextVNode:_createTextVNode,withCtx:_withCtx,toDisplayString:_toDisplayString,openBlock:_openBlock,createElementBlock:_createElementBlock,createCommentVNode:_createCommentVNode,createBlock:_createBlock,renderList:_renderList,Fragment:_Fragment,withModifiers:_withModifiers,createSlots:_createSlots,normalizeClass:_normalizeClass} = await importShared('vue');

const _hoisted_1 = { class: "avh-library" };
const _hoisted_2 = { class: "avh-library__toolbar" };
const _hoisted_3 = {
  key: 0,
  class: "avh-library__stats"
};
const _hoisted_4 = { class: "avh-library__hint" };
const _hoisted_5 = { class: "avh-library__grid" };
const _hoisted_6 = ["title"];
const _hoisted_7 = {
  key: 1,
  class: "avh-library__hint"
};
const _hoisted_8 = { class: "avh-library__hint" };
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
  emits: ["openMovie", "switch"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const t = hostToast(props.toast);
    const { isRefreshing, refreshItem } = createLibraryRefresher(() => props.api, t);
    const items = ref([]);
    const subtitleFilter = ref("all");
    const fetching = ref(/* @__PURE__ */ new Set());
    const batchActive = ref(false);
    function sourceKey(source) {
      return JSON.stringify([source.itemId, source.sourceId]);
    }
    async function fetchSubtitle(movie, source) {
      const key = sourceKey(source);
      if (!props.api || !source.canFetch || fetching.value.has(key)) return;
      fetching.value.add(key);
      try {
        const response = await props.api.post("plugin/library/subtitles", {
          number: movie.number,
          id: movie.lib?.id,
          itemId: source.itemId,
          sourceId: source.sourceId
        }, { timeout: 18e4 });
        if (!response?.success) throw new Error(response?.message || "字幕未保存，请刷新查看");
        viewCache.invalidate();
        source.subtitles = ["external"];
        source.canFetch = false;
        t.success(movie.number + " · " + response.message);
        await load();
      } catch (err) {
        t.warning(movie.number + " · " + errorText(err));
      } finally {
        fetching.value.delete(key);
      }
    }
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
    const rows = computed(() => filterLibraryItems(items.value, query.value).filter((movie) => matchesSubtitles(movie.lib?.versions, subtitleFilter.value)));
    const filtered = computed(() => subtitleFilter.value !== "all" || !!String(query.value || "").trim());
    const unauthorized = computed(() => rows.value.reduce((total2, movie) => total2 + (movie.lib?.versions?.filter((v) => v.fetchBlock === "unauthorized").length || 0), 0));
    function openLibrarySettings() {
      requestSettingsSection("library");
      emit("switch");
    }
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
      const _component_v_select = _resolveComponent("v-select");
      const _component_v_text_field = _resolveComponent("v-text-field");
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_chip = _resolveComponent("v-chip");
      const _component_v_alert = _resolveComponent("v-alert");
      return _openBlock(), _createElementBlock("div", _hoisted_1, [
        _createElementVNode("div", _hoisted_2, [
          _createVNode(_component_v_select, {
            modelValue: subtitleFilter.value,
            "onUpdate:modelValue": _cache[0] || (_cache[0] = ($event) => subtitleFilter.value = $event),
            items: _unref(subtitleFilters),
            class: "avh-library__filter",
            "aria-label": "按字幕状态筛选",
            density: "compact",
            variant: "outlined",
            "hide-details": ""
          }, null, 8, ["modelValue", "items"]),
          _cache[6] || (_cache[6] = _createElementVNode("div", { class: "avh-library__spacer" }, null, -1)),
          _createVNode(_component_v_text_field, {
            modelValue: query.value,
            "onUpdate:modelValue": _cache[1] || (_cache[1] = ($event) => query.value = $event),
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
            default: _withCtx(() => _cache[5] || (_cache[5] = [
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
            default: _withCtx(() => _cache[7] || (_cache[7] = [
              _createTextVNode("已入库")
            ])),
            _: 1
          }),
          _createElementVNode("span", _hoisted_4, _toDisplayString(summary.value), 1),
          _cache[8] || (_cache[8] = _createElementVNode("span", { class: "avh-library__hint" }, "中字标签来自文件名或下载记录，可能是硬字幕", -1))
        ])) : _createCommentVNode("", true),
        unauthorized.value && !loading.value && !warning.value && !error.value ? (_openBlock(), _createBlock(_component_v_alert, {
          key: 1,
          type: "warning",
          variant: "tonal",
          density: "compact",
          class: "mb-3"
        }, {
          default: _withCtx(() => [
            _createTextVNode(" 有 " + _toDisplayString(unauthorized.value) + " 个版本的目录未获补字幕授权。 ", 1),
            _createVNode(_component_v_btn, {
              size: "small",
              variant: "text",
              onClick: openLibrarySettings
            }, {
              default: _withCtx(() => _cache[9] || (_cache[9] = [
                _createTextVNode("前往媒体库设置")
              ])),
              _: 1
            })
          ]),
          _: 1
        })) : _createCommentVNode("", true),
        _createVNode(SubtitleBatchPanel, {
          api: props.api,
          movies: rows.value,
          filtered: filtered.value,
          enabled: !warning.value && !loading.value && !error.value && !fetching.value.size && ["all", "missing"].includes(subtitleFilter.value),
          onBusy: _cache[2] || (_cache[2] = ($event) => batchActive.value = $event),
          onRefresh: refreshNow
        }, null, 8, ["api", "movies", "filtered", "enabled"]),
        warning.value && !error.value ? (_openBlock(), _createBlock(_component_v_alert, {
          key: 2,
          type: "warning",
          variant: "tonal",
          density: "compact",
          class: "avh-library__warn",
          closable: "",
          "onClick:close": _cache[3] || (_cache[3] = ($event) => warning.value = "")
        }, {
          default: _withCtx(() => [
            _createTextVNode("这次刷新失败：" + _toDisplayString(warning.value) + "（列表仍是上一次的结果）", 1)
          ]),
          _: 1
        })) : _createCommentVNode("", true),
        error.value ? (_openBlock(), _createBlock(ErrorState, {
          key: 3,
          message: `已入库列表读取失败：${error.value}`,
          retrying: loading.value,
          onRetry: _cache[4] || (_cache[4] = ($event) => load(false, false))
        }, null, 8, ["message", "retrying"])) : loading.value && !items.value.length ? (_openBlock(), _createBlock(PosterGridSkeleton, {
          key: 4,
          count: 12
        })) : !libraryReady.value && !items.value.length ? (_openBlock(), _createBlock(EmptyState, {
          key: 5,
          text: "没有连上 Emby 媒体库",
          hint: "插件默认复用 MoviePilot「设置 → 媒体服务器」里已启用的 Emby；也可以在「设置 → 媒体库」里单独填 host 与 api_key"
        })) : !items.value.length ? (_openBlock(), _createBlock(EmptyState, {
          key: 6,
          text: "媒体库里还没有片子<br>下载并整理入库后，这里会按入库时间列出全部番号"
        })) : filtered.value && !rows.value.length ? (_openBlock(), _createBlock(EmptyState, {
          key: 7,
          text: "没有匹配的番号",
          hint: "试试清空搜索词或切换字幕筛选"
        })) : (_openBlock(), _createElementBlock(_Fragment, { key: 8 }, [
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
                ]), 1032, ["movie", "plugin-id", "version-badge", "onSelect", "onHover"]),
                (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(movie.lib?.versions, (source, i) => {
                  return _openBlock(), _createElementBlock("div", {
                    key: sourceKey(source),
                    class: "avh-library__subtitle",
                    title: source.path.split(/[\\/]/).pop()
                  }, [
                    _createElementVNode("span", {
                      class: _normalizeClass({ "avh-library__found": _unref(subtitleState)(source) === "present" })
                    }, [
                      (movie.lib?.versions?.length || 0) > 1 ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
                        _createTextVNode(_toDisplayString(i + 1) + " · " + _toDisplayString(source.res), 1)
                      ], 64)) : _createCommentVNode("", true),
                      _createTextVNode(" " + _toDisplayString(_unref(subtitleLabel)(source)), 1)
                    ], 2),
                    source.canFetch ? (_openBlock(), _createBlock(_component_v_btn, {
                      key: 0,
                      size: "small",
                      color: "primary",
                      variant: "flat",
                      "aria-label": movie.number + " 版本 " + (i + 1) + " 搜索并保存字幕",
                      disabled: batchActive.value,
                      loading: fetching.value.has(sourceKey(source)),
                      onClick: ($event) => fetchSubtitle(movie, source)
                    }, {
                      default: _withCtx(() => _cache[10] || (_cache[10] = [
                        _createTextVNode("补字幕")
                      ])),
                      _: 2
                    }, 1032, ["aria-label", "disabled", "loading", "onClick"])) : _unref(subtitleState)(source) !== "present" ? (_openBlock(), _createElementBlock("span", _hoisted_7, _toDisplayString(_unref(subtitleBlocks)[source.fetchBlock || ""] || "请核对路径或番号"), 1)) : _createCommentVNode("", true)
                  ], 8, _hoisted_6);
                }), 128))
              ], 2);
            }), 128))
          ]),
          _createElementVNode("div", {
            ref_key: "sentinel",
            ref: sentinel,
            class: "avh-library__more"
          }, [
            _createElementVNode("span", _hoisted_8, _toDisplayString(pagedHint.value), 1)
          ], 512)
        ], 64))
      ]);
    };
  }
});

const LibraryView = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-1066a605"]]);

export { LibraryView as default };
