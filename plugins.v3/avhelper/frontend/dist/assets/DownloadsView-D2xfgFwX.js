import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { E as EmptyState } from './EmptyState-Bjwtkp8F.js';
import { T as Thumb } from './Thumb-DdV57qYO.js';
import { E as ErrorState } from './ErrorState-BgZeG7NP.js';
import { u as unwrap, b as apiMessage, h as hostToast, e as errorText } from './usePluginApi-BrvGqySZ.js';
import { u as useHostConfirm } from './useHostDialogs-BAe2sF63.js';
import { s as seedFromCard } from './detailSeed-PcdXsAPZ.js';
import { e as enterWithoutComposition } from './ime-SA9N_lJM.js';
import { s as sharedViewCache } from './viewCache-J_mr2x5m.js';
import { H as HISTORY_DOWNLOADS_CACHE_KEY, a as HISTORY_MEMORY_CACHE_KEY } from './memorySync-BOsEXfUc.js';
import { u as usePagedList } from './usePagedList-Bf5DtHlv.js';
import { s as safeUrl } from './safeUrl-DQNyFKuT.js';
import { f as filterRecords, i as inLibrary, d as displayNumber, s as sizeLabel, c as completedText, w as withinGrace, p as parseDownloadList, r as recordKey, n as normKey } from './downloadHistory-CjN2bPbL.js';
import { m as memoryMatches, b as memoryQueryHit, c as memoryStatusText, e as memoryStatusTone, f as memoryResponse, p as parseMemoryList } from './filmMemory-bAgBG8op.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';
import { q as queueMissingThumbs, f as filledThumbs } from './common-C2AaNZCh.js';
import { p as pushBottomToast } from './bottomToast-C087uttk.js';

class ApiBusinessError extends Error {
  /** 原始回执（`errorText()` 从它的 `message` / `data.message` 取文案）。 */
  payload;
  constructor(message, payload = null) {
    super(message);
    this.name = "ApiBusinessError";
    this.payload = payload;
  }
}
function businessFailure(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { failed: false, message: "" };
  }
  const record = value;
  if (record.success === false) return { failed: true, message: apiMessage(record) };
  return { failed: false, message: "" };
}
function unwrapResult(response) {
  const outer = businessFailure(response);
  if (outer.failed) {
    throw new ApiBusinessError(outer.message || "操作失败（后端未给原因）", response);
  }
  const payload = unwrap(response);
  const inner = businessFailure(payload);
  if (inner.failed) {
    throw new ApiBusinessError(inner.message || "操作失败（后端未给原因）", payload);
  }
  return payload;
}
async function runListRequest(request, options) {
  const parsed = options.parse(unwrapResult(await request()));
  options.apply(parsed);
  if (options.after) options.after();
  if (options.cache) {
    if (options.refresh) options.cache.invalidate();
    options.cache.set({ items: parsed.items, counts: parsed.counts });
  }
  return parsed;
}

const {defineComponent:_defineComponent$1} = await importShared('vue');

const {renderList:_renderList$1,Fragment:_Fragment$1,openBlock:_openBlock$1,createElementBlock:_createElementBlock$1,toDisplayString:_toDisplayString$1,normalizeClass:_normalizeClass$1,createElementVNode:_createElementVNode$1,resolveComponent:_resolveComponent$1,createVNode:_createVNode$1,createTextVNode:_createTextVNode$1,withCtx:_withCtx$1,createCommentVNode:_createCommentVNode$1,createBlock:_createBlock$1,unref:_unref,withModifiers:_withModifiers$1,withKeys:_withKeys$1} = await importShared('vue');

const _hoisted_1$1 = { class: "avh-history__toolbar" };
const _hoisted_2$1 = { class: "avh-history__scopes" };
const _hoisted_3$1 = ["title", "onClick"];
const _hoisted_4$1 = {
  key: 0,
  class: "avh-history__filters"
};
const _hoisted_5$1 = ["aria-pressed", "onClick"];
const _hoisted_6$1 = {
  key: 1,
  class: "avh-history__stats"
};
const _hoisted_7$1 = { class: "avh-history__hint" };
const _hoisted_8$1 = {
  key: 2,
  class: "avh-history__tablewrap",
  "aria-busy": "true"
};
const _hoisted_9$1 = { class: "avh-history__table" };
const _hoisted_10$1 = {
  key: 4,
  class: "avh-history__tablewrap"
};
const _hoisted_11$1 = { class: "avh-history__table" };
const _hoisted_12$1 = ["data-ledger-id"];
const _hoisted_13$1 = { class: "avh-history__pic" };
const _hoisted_14$1 = ["aria-label", "onClick", "onKeydown"];
const _hoisted_15$1 = ["title"];
const _hoisted_16$1 = ["title"];
const _hoisted_17$1 = ["title"];
const _hoisted_18$1 = ["title"];
const _hoisted_19$1 = ["href"];
const _hoisted_20$1 = { class: "avh-history__act" };
const _hoisted_21$1 = { class: "avh-history__hint" };
const _hoisted_22$1 = {
  key: 0,
  class: "avh-history__stats"
};
const _hoisted_23$1 = { class: "avh-history__hint" };
const _hoisted_24$1 = {
  key: 1,
  class: "avh-history__tablewrap",
  "aria-busy": "true"
};
const _hoisted_25$1 = { class: "avh-history__table avh-history__table--memory" };
const _hoisted_26$1 = {
  key: 3,
  class: "avh-history__tablewrap"
};
const _hoisted_27$1 = { class: "avh-history__table avh-history__table--memory" };
const _hoisted_28$1 = ["data-ledger-id"];
const _hoisted_29$1 = { class: "avh-history__pic" };
const _hoisted_30$1 = ["aria-label", "onClick", "onKeydown"];
const _hoisted_31$1 = ["href"];
const _hoisted_32$1 = ["title"];
const _hoisted_33$1 = ["title"];
const _hoisted_34$1 = ["title"];
const _hoisted_35$1 = ["title"];
const _hoisted_36 = ["title"];
const _hoisted_37 = ["title"];
const _hoisted_38 = { class: "avh-history__act avh-history__act--mem" };
const _hoisted_39 = { class: "avh-history__hint" };
const {computed: computed$1,nextTick,onMounted: onMounted$1,ref: ref$1,watch: watch$1} = await importShared('vue');
const ENDPOINT = "plugin/downloads";
const SKELETON_ROWS = 6;
const HISTORY_PAGE_SIZE = 60;
const MEMORY_ENDPOINT = "plugin/memory";
const _sfc_main$1 = /* @__PURE__ */ _defineComponent$1({
  __name: "HistoryView",
  props: {
    api: { default: null },
    pluginId: { default: "" },
    toast: {}
  },
  emits: ["openMovie"],
  setup(__props, { expose: __expose, emit: __emit }) {
    const props = __props;
    const t = hostToast(props.toast);
    const confirm = useHostConfirm();
    const emit = __emit;
    const items = ref$1([]);
    const serverCounts = ref$1(null);
    const loading = ref$1(false);
    const error = ref$1("");
    const loaded = ref$1(false);
    const query = ref$1("");
    const onlyMissing = ref$1(false);
    const deletingKey = ref$1("");
    const downloadsCache = sharedViewCache(
      HISTORY_DOWNLOADS_CACHE_KEY,
      void 0,
      props.pluginId
    );
    const memoryCache = sharedViewCache(
      HISTORY_MEMORY_CACHE_KEY,
      void 0,
      props.pluginId
    );
    const rows = computed$1(
      () => filterRecords(items.value, query.value, onlyMissing.value)
    );
    const filtered = computed$1(() => !!String(query.value || "").trim() || onlyMissing.value);
    const {
      rows: pagedRows,
      shown: shownRows,
      total: pagedTotal,
      hasMore,
      sentinel
    } = usePagedList(rows, { pageSize: HISTORY_PAGE_SIZE });
    const pagedHint = computed$1(() => hasMore.value ? `已显示 ${shownRows.value} / ${pagedTotal.value} 条 · 继续下滑自动加载` : `已全部加载（${pagedTotal.value} 条）`);
    const counts = computed$1(() => {
      const given = serverCounts.value;
      const local = {
        total: items.value.length,
        inLibrary: items.value.filter((item) => inLibrary(item)).length,
        missing: items.value.filter((item) => !inLibrary(item)).length
      };
      if (!given) return local;
      return {
        total: typeof given.total === "number" ? given.total : local.total,
        inLibrary: typeof given.inLibrary === "number" ? given.inLibrary : local.inLibrary,
        missing: typeof given.missing === "number" ? given.missing : local.missing
      };
    });
    function libTier(item) {
      if (item.libraryUnknown) return "unknown";
      if (inLibrary(item)) return "in";
      return withinGrace(item.completedAt || item.createdAt) ? "pending" : "gone";
    }
    function libraryText(item) {
      const tier = libTier(item);
      if (tier === "unknown") return item.lib ? "上次在库 · 待核实" : "库状态待核实";
      if (tier === "in") return "在库";
      return tier === "pending" ? "待入库" : "不在库（可能已删除）";
    }
    function libColor(item) {
      const tier = libTier(item);
      return tier === "in" ? "success" : tier === "pending" ? "warning" : void 0;
    }
    function libHint(item) {
      const tier = libTier(item);
      if (tier === "unknown") return item.libraryCheckedAt ? "上次成功核对 " + item.libraryCheckedAt : "媒体库未连接或暂不可用";
      if (tier === "in") return String(item.lib?.path || "");
      if (tier === "pending") {
        return "刚下载完成，等待 Emby / MetaTube 扫描入库（超过 48 小时未入库将归为不在库）";
      }
      return "Emby 库里没有这个番号，文件可能已经删了";
    }
    const tiers = computed$1(() => {
      const out = { in: 0, pending: 0, gone: 0, unknown: 0 };
      for (const item of items.value) out[libTier(item)] += 1;
      return out;
    });
    const summary = computed$1(
      () => `共 ${counts.value.total} 条 · 在库 ${tiers.value.in} · 待入库 ${tiers.value.pending} · 不在库 ${tiers.value.gone}`
    );
    function actorText(item) {
      const list = item.actors;
      if (Array.isArray(list)) {
        const names = list.map((row) => String((row || {}).name || (row || {}).zh || "").trim()).filter(Boolean);
        if (names.length) return names.join(" / ");
      }
      return String(item.actor || "");
    }
    function applyDownloads(parsed) {
      if (parsed.items.some((i) => i.libraryUnknown)) onlyMissing.value = false;
      items.value = parsed.items;
      serverCounts.value = parsed.counts;
      loaded.value = true;
    }
    function applyMemoryParsed(parsed) {
      memoryItems.value = parsed.items;
      memoryServerCounts.value = parsed.counts;
      memoryLoaded.value = true;
    }
    async function load(notify = false) {
      if (loading.value) return;
      loading.value = true;
      error.value = "";
      if (notify) t.info("正在刷新下载历史…");
      try {
        const client = props.api;
        if (!client || typeof client.get !== "function") throw new Error("宿主 api 不可用");
        await runListRequest(() => client.get(ENDPOINT, notify ? { params: { fresh: 1 } } : void 0), {
          parse: parseDownloadList,
          apply: applyDownloads,
          cache: downloadsCache
        });
      } catch (err) {
        const message = errorText(err);
        if (items.value.length) {
          t.warning(`下载历史刷新失败：${message}`);
        } else {
          error.value = message;
          if (notify) t.warning(`下载历史读取失败：${message}`);
        }
      } finally {
        loading.value = false;
      }
    }
    __expose({ rememberRow, resumeRow, reload: async () => {
      if (scope.value === "memory") await loadMemory(false);
      else await load(false);
      resumeRow();
    } });
    async function removeRecord(item) {
      const key = recordKey(item, 0);
      if (!key || deletingKey.value) return;
      const label = displayNumber(item) || key;
      const ok = await confirm({
        type: "warn",
        title: "移除记录",
        content: `将从下载历史里移除「${label}」这条记录（只删台账记录，不动已下载的文件与 Emby 里的条目）。移除后这个番号再出现在榜单/搜索里时会重新显得"没下载过"。确认继续？`,
        confirmText: "移除记录",
        cancelText: "先留着"
      });
      if (!ok) return;
      const client = props.api;
      if (!client || typeof client.delete !== "function") {
        t.warning("移除记录失败");
        t.info("宿主请求器不支持 DELETE，无法执行该操作");
        return;
      }
      deletingKey.value = key;
      try {
        await runListRequest(() => client.delete(ENDPOINT, { params: { key } }), {
          parse: parseDownloadList,
          apply: applyDownloads,
          cache: downloadsCache,
          refresh: true
        });
        t.success("已移除记录");
        t.info(label);
      } catch (err) {
        t.warning(`移除记录失败：${errorText(err)}`);
      } finally {
        deletingKey.value = "";
      }
    }
    function rowKey(item, index) {
      return recordKey(item, index);
    }
    function openMovie(item) {
      const number = String(displayNumber(item) || "");
      if (!number) return;
      emit("openMovie", { number, id: "", seed: seedFromCard(item) });
    }
    function openMemoryMovie(row) {
      const number = String(row.number || row.key || "").trim();
      if (!number) return;
      emit("openMovie", { number, id: "", seed: seedFromCard(row) });
    }
    function isDeleting(item, index) {
      return !!deletingKey.value && deletingKey.value === rowKey(item, index);
    }
    const skeletonRows = Array.from({ length: SKELETON_ROWS }, (_, index) => index);
    const SCOPES = [
      { key: "downloads", name: "本插件下载", hint: "只看本插件下载过的番号（下载台账）" },
      { key: "memory", name: "全部记忆足迹", hint: "看过 / 曾入库 / 不收藏的全在这里，包括不是插件下载、后来从 Emby 删掉的" }
    ];
    const scope = ref$1("downloads");
    const memoryItems = ref$1([]);
    const memoryServerCounts = ref$1(null);
    const memoryLoaded = ref$1(false);
    const memoryLoading = ref$1(false);
    const memoryError = ref$1("");
    const memoryQuery = ref$1("");
    const memoryFilter = ref$1("all");
    const MEMORY_FILTERS = [
      { key: "all", name: "全部" },
      { key: "discarded", name: "已标不收藏" },
      { key: "deleted", name: "曾入库已删" },
      { key: "downloaded", name: "曾下载" },
      { key: "inLibrary", name: "仍在库" }
    ];
    const memoryRows = computed$1(
      () => memoryItems.value.filter(
        (row) => memoryMatches(row, memoryFilter.value) && memoryQueryHit(row, memoryQuery.value, normKey)
      )
    );
    const memoryFiltered = computed$1(() => !!String(memoryQuery.value || "").trim() || memoryFilter.value !== "all");
    const {
      rows: memoryPagedRows,
      shown: memoryShown,
      total: memoryTotal,
      hasMore: memoryHasMore,
      sentinel: memorySentinel
    } = usePagedList(memoryRows, { pageSize: HISTORY_PAGE_SIZE });
    const memoryPagedHint = computed$1(() => memoryHasMore.value ? `已显示 ${memoryShown.value} / ${memoryTotal.value} 条 · 继续下滑自动加载` : `已全部加载（${memoryTotal.value} 条）`);
    const memoryCounts = computed$1(() => {
      const given = memoryServerCounts.value;
      const items2 = memoryItems.value;
      const local = {
        total: items2.length,
        inLibrary: items2.filter((row) => !!row.lib).length,
        deleted: items2.filter((row) => !!row.deletedAt).length,
        discarded: items2.filter((row) => row.status === "discarded").length
      };
      if (!given) return local;
      return {
        total: typeof given.total === "number" ? given.total : local.total,
        inLibrary: typeof given.inLibrary === "number" ? given.inLibrary : local.inLibrary,
        deleted: typeof given.deleted === "number" ? given.deleted : local.deleted,
        discarded: typeof given.discarded === "number" ? given.discarded : local.discarded
      };
    });
    const memorySummary = computed$1(
      () => `共 ${memoryCounts.value.total} 条 · 不收藏 ${memoryCounts.value.discarded} · 曾入库已删 ${memoryCounts.value.deleted} · 仍在库 ${memoryCounts.value.inLibrary}`
    );
    const memoryBusyKey = ref$1("");
    const noteDialog = ref$1(false);
    const noteTarget = ref$1(null);
    const noteDraft = ref$1("");
    async function runMemoryRequest(request, options = {}) {
      await runListRequest(request, {
        parse: parseMemoryList,
        apply: applyMemoryParsed,
        cache: memoryCache,
        refresh: !!options.refresh,
        after: options.after
      });
    }
    async function loadMemory(notify = false) {
      if (memoryLoading.value) return;
      memoryLoading.value = true;
      memoryError.value = "";
      if (notify) t.info("正在刷新记忆足迹…");
      try {
        const client = props.api;
        if (!client || typeof client.get !== "function") throw new Error("宿主 api 不可用");
        await runMemoryRequest(() => client.get(MEMORY_ENDPOINT));
      } catch (err) {
        const message = errorText(err);
        if (memoryItems.value.length) {
          t.warning(`记忆足迹刷新失败：${message}`);
        } else {
          memoryError.value = message;
          if (notify) t.warning(`记忆足迹读取失败：${message}`);
        }
      } finally {
        memoryLoading.value = false;
      }
    }
    const panel = ref$1(null);
    const positions = /* @__PURE__ */ new Map();
    function rememberRow() {
      const el = panel.value?.closest(".avh-content");
      if (!el || !panel.value?.offsetHeight) return;
      const top = el.getBoundingClientRect().top;
      const row = Array.from(panel.value.querySelectorAll("[data-ledger-id]")).find((item) => item.getBoundingClientRect().bottom > top && item.offsetHeight);
      positions.set(scope.value, { id: row?.dataset.ledgerId, offset: row ? row.getBoundingClientRect().top - top : 0, top: el.scrollTop });
    }
    function resumeRow() {
      const pos = positions.get(scope.value);
      const el = panel.value?.closest(".avh-content");
      if (!pos || !el) return;
      const inMemory = scope.value === "memory";
      const all = inMemory ? memoryRows.value : rows.value;
      const shown = inMemory ? memoryShown : shownRows;
      const index = all.findIndex((item) => (item.key || item.number) === pos.id);
      if (index >= shown.value) shown.value = Math.min(all.length, index + HISTORY_PAGE_SIZE);
      void nextTick(() => requestAnimationFrame(() => {
        if (!panel.value?.offsetHeight) return;
        const anchor = Array.from(panel.value.querySelectorAll("[data-ledger-id]")).find((item) => item.dataset.ledgerId === pos.id && item.offsetHeight);
        el.scrollTop = anchor ? el.scrollTop + anchor.getBoundingClientRect().top - el.getBoundingClientRect().top - pos.offset : pos.top;
      }));
    }
    watch$1([query, onlyMissing], () => positions.delete("downloads"));
    watch$1([memoryQuery, memoryFilter], () => positions.delete("memory"));
    function pickScope(next) {
      if (scope.value === next) return;
      rememberRow();
      scope.value = next;
      void nextTick(resumeRow);
      if (next !== "memory") return;
      if (!restoreMemoryCache() || !memoryCache.isFresh()) void loadMemory(false);
    }
    function memoryActorText(row) {
      const names = (row.actors || []).map((a) => String((a || {}).name || (a || {}).zh || "").trim()).filter(Boolean);
      return names.length ? names.join(" / ") : String(row.actor || "");
    }
    function memoryTimeText(row) {
      return String(row.lastSeenAt || row.firstSeenAt || "").trim() || "—";
    }
    function memoryChipColor(row) {
      return memoryStatusTone(row);
    }
    function memoryChipHint(row) {
      const parts = [];
      if (row.lastSeenAt) parts.push(`最近记录 ${row.lastSeenAt}`);
      if (row.firstSeenAt) parts.push(`首次记录 ${row.firstSeenAt}`);
      if (row.deletedAt) parts.push(`从 Emby 消失 ${row.deletedAt}`);
      if (row.sources?.length) parts.push(`来源 ${row.sources.join(" / ")}`);
      const tip = row.seen ? `${row.seen.date || ""} ${row.seen.status || ""}`.trim() : "";
      if (tip) parts.push(tip);
      return parts.join(" · ");
    }
    function openNote(row) {
      noteTarget.value = row;
      noteDraft.value = String(row.note || "");
      noteDialog.value = true;
    }
    async function saveMemory(row, status, withNote = false) {
      const key = String(row.key || row.number || "");
      const client = props.api;
      if (!key || memoryBusyKey.value) return;
      if (!client || typeof client.post !== "function") {
        t.warning("标记失败");
        t.info("宿主请求器不支持 POST，无法执行该操作");
        return;
      }
      memoryBusyKey.value = key;
      try {
        const res = memoryResponse(await client.post(MEMORY_ENDPOINT, {
          number: row.number || key,
          status,
          note: withNote ? noteDraft.value : row.note,
          title: row.title,
          actor: row.actor,
          thumb: row.thumb
        }));
        if (res.success === false) {
          t.warning(`标记失败：${String(res.message || "请稍后重试")}`);
          return;
        }
        const parsed = parseMemoryList(res);
        applyMemoryParsed(parsed);
        memoryCache.invalidate();
        memoryCache.set({ items: parsed.items, counts: parsed.counts });
        noteDialog.value = false;
        t.success(String(res.message || (status === "discarded" ? "已标记为不收藏" : "已改回已看过")));
        if (withNote) t.info(displayNumber(row) || key);
      } catch (err) {
        t.warning(`标记失败：${errorText(err)}`);
      } finally {
        memoryBusyKey.value = "";
      }
    }
    async function saveNoteOnly() {
      const row = noteTarget.value;
      if (!row) return;
      const status = String(row.status || "") === "discarded" ? "discarded" : "seen";
      await saveMemory(row, status, true);
    }
    function onNoteEnter(event) {
      enterWithoutComposition(event, () => void saveNoteOnly());
    }
    async function forgetMemory(row) {
      const key = String(row.key || row.number || "");
      const client = props.api;
      if (!key || memoryBusyKey.value) return;
      const label = displayNumber(row) || key;
      const ok = await confirm({
        type: "warn",
        title: "忘掉记录",
        content: `将忘掉「${label}」的影片记忆，并同步从下载历史里移除它的记录（不动已下载的文件与 Emby 里的条目）。之后这个番号再出现时会重新显得"没经历过"。确认继续？`,
        confirmText: "忘掉记录",
        cancelText: "先留着"
      });
      if (!ok) return;
      if (!client || typeof client.delete !== "function") {
        t.warning("操作失败");
        t.info("宿主请求器不支持 DELETE，无法执行该操作");
        return;
      }
      memoryBusyKey.value = key;
      try {
        await runMemoryRequest(
          () => client.delete(MEMORY_ENDPOINT, { params: { key, clear_download: 1 } }),
          { refresh: true, after: () => downloadsCache.invalidate() }
        );
        noteDialog.value = false;
        t.success("已忘掉记录");
        t.info(label);
      } catch (err) {
        t.warning(`操作失败：${errorText(err)}`);
      } finally {
        memoryBusyKey.value = "";
      }
    }
    function memoryBusy(row) {
      return !!memoryBusyKey.value && memoryBusyKey.value === String(row.key || row.number || "");
    }
    function restoreDownloadsCache() {
      const snapshot = downloadsCache.get();
      if (!snapshot) return false;
      items.value = snapshot.items;
      serverCounts.value = snapshot.counts;
      loaded.value = true;
      return true;
    }
    function restoreMemoryCache() {
      const snapshot = memoryCache.get();
      if (!snapshot) return false;
      memoryItems.value = snapshot.items;
      memoryServerCounts.value = snapshot.counts;
      memoryLoaded.value = true;
      return true;
    }
    function refreshDownloads() {
      downloadsCache.invalidate();
      void load(true);
    }
    function refreshMemory() {
      memoryCache.invalidate();
      void loadMemory(true);
    }
    onMounted$1(() => {
      if (!restoreDownloadsCache() || !downloadsCache.isFresh()) void load(false);
      restoreMemoryCache();
    });
    return (_ctx, _cache) => {
      const _component_v_text_field = _resolveComponent$1("v-text-field");
      const _component_v_switch = _resolveComponent$1("v-switch");
      const _component_v_btn = _resolveComponent$1("v-btn");
      const _component_v_alert = _resolveComponent$1("v-alert");
      const _component_v_chip = _resolveComponent$1("v-chip");
      const _component_v_icon = _resolveComponent$1("v-icon");
      const _component_v_card_title = _resolveComponent$1("v-card-title");
      const _component_v_card_text = _resolveComponent$1("v-card-text");
      const _component_v_spacer = _resolveComponent$1("v-spacer");
      const _component_v_card_actions = _resolveComponent$1("v-card-actions");
      const _component_v_card = _resolveComponent$1("v-card");
      const _component_v_dialog = _resolveComponent$1("v-dialog");
      return _openBlock$1(), _createElementBlock$1("div", {
        ref_key: "panel",
        ref: panel,
        class: "avh-history"
      }, [
        _createElementVNode$1("div", _hoisted_1$1, [
          _createElementVNode$1("div", _hoisted_2$1, [
            (_openBlock$1(), _createElementBlock$1(_Fragment$1, null, _renderList$1(SCOPES, (item) => {
              return _createElementVNode$1("button", {
                key: item.key,
                type: "button",
                class: _normalizeClass$1({ "avh-history__scope--on": scope.value === item.key }),
                title: item.hint,
                onClick: ($event) => pickScope(item.key)
              }, _toDisplayString$1(item.name), 11, _hoisted_3$1);
            }), 64))
          ]),
          scope.value === "downloads" ? (_openBlock$1(), _createElementBlock$1(_Fragment$1, { key: 0 }, [
            _cache[12] || (_cache[12] = _createElementVNode$1("div", { class: "avh-history__spacer" }, null, -1)),
            _createVNode$1(_component_v_text_field, {
              modelValue: query.value,
              "onUpdate:modelValue": _cache[0] || (_cache[0] = ($event) => query.value = $event),
              class: "avh-history__q",
              density: "compact",
              variant: "outlined",
              "hide-details": "",
              clearable: "",
              "single-line": "",
              "prepend-inner-icon": "mdi-magnify",
              placeholder: "番号 / 标题 / 演员",
              "aria-label": "按番号、标题或演员过滤下载历史"
            }, null, 8, ["modelValue"]),
            _createVNode$1(_component_v_switch, {
              modelValue: onlyMissing.value,
              "onUpdate:modelValue": _cache[1] || (_cache[1] = ($event) => onlyMissing.value = $event),
              disabled: !!tiers.value.unknown,
              class: "avh-history__switch",
              color: "primary",
              density: "compact",
              "hide-details": "",
              label: "只看未入库"
            }, null, 8, ["modelValue", "disabled"]),
            _createVNode$1(_component_v_btn, {
              variant: "outlined",
              size: "small",
              loading: loading.value,
              onClick: refreshDownloads
            }, {
              default: _withCtx$1(() => _cache[11] || (_cache[11] = [
                _createTextVNode$1("↻ 刷新")
              ])),
              _: 1
            }, 8, ["loading"])
          ], 64)) : (_openBlock$1(), _createElementBlock$1(_Fragment$1, { key: 1 }, [
            _cache[14] || (_cache[14] = _createElementVNode$1("div", { class: "avh-history__spacer" }, null, -1)),
            _createVNode$1(_component_v_text_field, {
              modelValue: memoryQuery.value,
              "onUpdate:modelValue": _cache[2] || (_cache[2] = ($event) => memoryQuery.value = $event),
              class: "avh-history__q avh-history__q--wide",
              density: "compact",
              variant: "outlined",
              "hide-details": "",
              clearable: "",
              "single-line": "",
              "prepend-inner-icon": "mdi-magnify",
              placeholder: "番号 / 标题 / 演员 / 备注",
              "aria-label": "按番号、标题、演员或备注过滤记忆足迹"
            }, null, 8, ["modelValue"]),
            _createVNode$1(_component_v_btn, {
              variant: "outlined",
              size: "small",
              loading: memoryLoading.value,
              onClick: refreshMemory
            }, {
              default: _withCtx$1(() => _cache[13] || (_cache[13] = [
                _createTextVNode$1("↻ 刷新")
              ])),
              _: 1
            }, 8, ["loading"])
          ], 64))
        ]),
        scope.value === "memory" ? (_openBlock$1(), _createElementBlock$1("div", _hoisted_4$1, [
          (_openBlock$1(), _createElementBlock$1(_Fragment$1, null, _renderList$1(MEMORY_FILTERS, (item) => {
            return _createElementVNode$1("button", {
              key: item.key,
              type: "button",
              class: _normalizeClass$1(["avh-history__filter", { "avh-history__filter--on": memoryFilter.value === item.key }]),
              "aria-pressed": memoryFilter.value === item.key,
              onClick: ($event) => memoryFilter.value = item.key
            }, _toDisplayString$1(item.name), 11, _hoisted_5$1);
          }), 64))
        ])) : _createCommentVNode$1("", true),
        scope.value === "downloads" ? (_openBlock$1(), _createElementBlock$1(_Fragment$1, { key: 1 }, [
          tiers.value.unknown ? (_openBlock$1(), _createBlock$1(_component_v_alert, {
            key: 0,
            density: "compact",
            type: "warning",
            variant: "tonal",
            class: "mb-2"
          }, {
            default: _withCtx$1(() => [
              _createTextVNode$1(" 库状态待核实 " + _toDisplayString$1(tiers.value.unknown) + " 条，未计入缺失。 " + _toDisplayString$1(items.value[0]?.libraryCheckedAt ? "上次成功核对 " + items.value[0].libraryCheckedAt : "请检查媒体库连接。") + " ", 1),
              _createVNode$1(_component_v_btn, {
                variant: "text",
                size: "small",
                loading: loading.value,
                onClick: refreshDownloads
              }, {
                default: _withCtx$1(() => _cache[15] || (_cache[15] = [
                  _createTextVNode$1("重新核对")
                ])),
                _: 1
              }, 8, ["loading"])
            ]),
            _: 1
          })) : _createCommentVNode$1("", true),
          !error.value && !tiers.value.unknown && (loaded.value || items.value.length) ? (_openBlock$1(), _createElementBlock$1("div", _hoisted_6$1, [
            _createVNode$1(_component_v_chip, {
              size: "x-small",
              variant: "flat",
              color: "success",
              label: ""
            }, {
              default: _withCtx$1(() => [
                _createTextVNode$1("在库 " + _toDisplayString$1(tiers.value.in), 1)
              ]),
              _: 1
            }),
            tiers.value.pending ? (_openBlock$1(), _createBlock$1(_component_v_chip, {
              key: 0,
              size: "x-small",
              variant: "flat",
              color: "warning",
              label: "",
              title: "刚下载完成，等待 Emby / MetaTube 扫描入库（超过 48 小时未入库将归为不在库）"
            }, {
              default: _withCtx$1(() => [
                _createTextVNode$1("待入库 " + _toDisplayString$1(tiers.value.pending), 1)
              ]),
              _: 1
            })) : _createCommentVNode$1("", true),
            _createVNode$1(_component_v_chip, {
              size: "x-small",
              variant: "outlined",
              label: ""
            }, {
              default: _withCtx$1(() => [
                _createTextVNode$1("不在库 " + _toDisplayString$1(tiers.value.gone), 1)
              ]),
              _: 1
            }),
            _createElementVNode$1("span", _hoisted_7$1, _toDisplayString$1(summary.value), 1)
          ])) : _createCommentVNode$1("", true),
          loading.value && !items.value.length ? (_openBlock$1(), _createElementBlock$1("div", _hoisted_8$1, [
            _cache[19] || (_cache[19] = _createElementVNode$1("div", { class: "avh-history__loading" }, "正在读取下载历史…", -1)),
            _createElementVNode$1("table", _hoisted_9$1, [
              _cache[17] || (_cache[17] = _createElementVNode$1("colgroup", null, [
                _createElementVNode$1("col", { class: "avh-history__col-pic" }),
                _createElementVNode$1("col", { class: "avh-history__col-no" }),
                _createElementVNode$1("col"),
                _createElementVNode$1("col", { class: "avh-history__col-actor" }),
                _createElementVNode$1("col", { class: "avh-history__col-size" }),
                _createElementVNode$1("col", { class: "avh-history__col-time" }),
                _createElementVNode$1("col", { class: "avh-history__col-lib" }),
                _createElementVNode$1("col", { class: "avh-history__col-act" })
              ], -1)),
              _cache[18] || (_cache[18] = _createElementVNode$1("thead", null, [
                _createElementVNode$1("tr", null, [
                  _createElementVNode$1("th", null, "封面"),
                  _createElementVNode$1("th", null, "番号"),
                  _createElementVNode$1("th", null, "标题"),
                  _createElementVNode$1("th", null, "演员"),
                  _createElementVNode$1("th", null, "大小"),
                  _createElementVNode$1("th", null, "完成时间"),
                  _createElementVNode$1("th", null, "库状态"),
                  _createElementVNode$1("th", { class: "avh-history__act" }, "操作")
                ])
              ], -1)),
              _createElementVNode$1("tbody", null, [
                (_openBlock$1(true), _createElementBlock$1(_Fragment$1, null, _renderList$1(_unref(skeletonRows), (row) => {
                  return _openBlock$1(), _createElementBlock$1("tr", {
                    key: `sk-${row}`
                  }, _cache[16] || (_cache[16] = [
                    _createElementVNode$1("td", null, [
                      _createElementVNode$1("div", { class: "avh-history__sk avh-history__sk--pic" })
                    ], -1),
                    _createElementVNode$1("td", null, [
                      _createElementVNode$1("div", { class: "avh-history__sk" })
                    ], -1),
                    _createElementVNode$1("td", null, [
                      _createElementVNode$1("div", { class: "avh-history__sk" })
                    ], -1),
                    _createElementVNode$1("td", null, [
                      _createElementVNode$1("div", { class: "avh-history__sk" })
                    ], -1),
                    _createElementVNode$1("td", null, [
                      _createElementVNode$1("div", { class: "avh-history__sk" })
                    ], -1),
                    _createElementVNode$1("td", null, [
                      _createElementVNode$1("div", { class: "avh-history__sk" })
                    ], -1),
                    _createElementVNode$1("td", null, [
                      _createElementVNode$1("div", { class: "avh-history__sk" })
                    ], -1),
                    _createElementVNode$1("td", null, [
                      _createElementVNode$1("div", { class: "avh-history__sk" })
                    ], -1)
                  ]));
                }), 128))
              ])
            ])
          ])) : error.value ? (_openBlock$1(), _createBlock$1(ErrorState, {
            key: 3,
            message: `下载历史读取失败：${error.value}`,
            retrying: loading.value,
            onRetry: _cache[3] || (_cache[3] = ($event) => load(false))
          }, null, 8, ["message", "retrying"])) : _unref(pagedRows).length ? (_openBlock$1(), _createElementBlock$1("div", _hoisted_10$1, [
            _createElementVNode$1("table", _hoisted_11$1, [
              _cache[21] || (_cache[21] = _createElementVNode$1("colgroup", null, [
                _createElementVNode$1("col", { class: "avh-history__col-pic" }),
                _createElementVNode$1("col", { class: "avh-history__col-no" }),
                _createElementVNode$1("col"),
                _createElementVNode$1("col", { class: "avh-history__col-actor" }),
                _createElementVNode$1("col", { class: "avh-history__col-size" }),
                _createElementVNode$1("col", { class: "avh-history__col-time" }),
                _createElementVNode$1("col", { class: "avh-history__col-lib" }),
                _createElementVNode$1("col", { class: "avh-history__col-act" })
              ], -1)),
              _cache[22] || (_cache[22] = _createElementVNode$1("thead", null, [
                _createElementVNode$1("tr", null, [
                  _createElementVNode$1("th", null, "封面"),
                  _createElementVNode$1("th", null, "番号"),
                  _createElementVNode$1("th", null, "标题"),
                  _createElementVNode$1("th", null, "演员"),
                  _createElementVNode$1("th", null, "大小"),
                  _createElementVNode$1("th", null, "完成时间"),
                  _createElementVNode$1("th", null, "库状态"),
                  _createElementVNode$1("th", { class: "avh-history__act" }, "操作")
                ])
              ], -1)),
              _createElementVNode$1("tbody", null, [
                (_openBlock$1(true), _createElementBlock$1(_Fragment$1, null, _renderList$1(_unref(pagedRows), (item, index) => {
                  return _openBlock$1(), _createElementBlock$1("tr", {
                    key: rowKey(item, index),
                    "data-ledger-id": item.key || item.number
                  }, [
                    _createElementVNode$1("td", _hoisted_13$1, [
                      _createVNode$1(Thumb, {
                        class: "avh-history__thumb avh-history__open",
                        variant: "tposter",
                        src: String(item.thumb || ""),
                        alt: "无图",
                        "plugin-id": _ctx.pluginId,
                        title: "打开影片详情",
                        onClick: ($event) => openMovie(item)
                      }, null, 8, ["src", "plugin-id", "onClick"])
                    ]),
                    _createElementVNode$1("td", {
                      class: "avh-history__no avh-history__open",
                      title: "打开影片详情",
                      role: "button",
                      tabindex: "0",
                      "aria-label": `打开 ${_unref(displayNumber)(item)} 详情`,
                      onClick: ($event) => openMovie(item),
                      onKeydown: [
                        _withKeys$1(_withModifiers$1(($event) => openMovie(item), ["prevent"]), ["enter"]),
                        _withKeys$1(_withModifiers$1(($event) => openMovie(item), ["prevent"]), ["space"])
                      ]
                    }, _toDisplayString$1(_unref(displayNumber)(item)), 41, _hoisted_14$1),
                    _createElementVNode$1("td", {
                      class: "avh-history__title",
                      title: String(item.title || "")
                    }, _toDisplayString$1(String(item.title || "") || "—"), 9, _hoisted_15$1),
                    _createElementVNode$1("td", {
                      title: actorText(item)
                    }, _toDisplayString$1(actorText(item) || "—"), 9, _hoisted_16$1),
                    _createElementVNode$1("td", null, _toDisplayString$1(_unref(sizeLabel)(item)), 1),
                    _createElementVNode$1("td", {
                      title: String(item.completedAt || item.createdAt || "")
                    }, _toDisplayString$1(_unref(completedText)(item)), 9, _hoisted_17$1),
                    _createElementVNode$1("td", {
                      title: libHint(item)
                    }, [
                      _createVNode$1(_component_v_chip, {
                        size: "x-small",
                        label: "",
                        variant: libTier(item) === "gone" ? "outlined" : "flat",
                        color: libColor(item),
                        class: "avh-history__lib"
                      }, {
                        default: _withCtx$1(() => [
                          _createTextVNode$1(_toDisplayString$1(libraryText(item)), 1)
                        ]),
                        _: 2
                      }, 1032, ["variant", "color"]),
                      _unref(safeUrl)(item.lib?.url) ? (_openBlock$1(), _createElementBlock$1("a", {
                        key: 0,
                        class: "avh-history__embylink",
                        href: _unref(safeUrl)(item.lib?.url),
                        target: "_blank",
                        rel: "noopener"
                      }, "打开 ↗", 8, _hoisted_19$1)) : _createCommentVNode$1("", true)
                    ], 8, _hoisted_18$1),
                    _createElementVNode$1("td", _hoisted_20$1, [
                      _createVNode$1(_component_v_btn, {
                        variant: "outlined",
                        size: "small",
                        loading: isDeleting(item, index),
                        onClick: _withModifiers$1(($event) => removeRecord(item), ["stop"])
                      }, {
                        default: _withCtx$1(() => _cache[20] || (_cache[20] = [
                          _createTextVNode$1("移除记录")
                        ])),
                        _: 2
                      }, 1032, ["loading", "onClick"])
                    ])
                  ], 8, _hoisted_12$1);
                }), 128))
              ])
            ]),
            _unref(pagedRows).length ? (_openBlock$1(), _createElementBlock$1("div", {
              key: 0,
              ref_key: "sentinel",
              ref: sentinel,
              class: "avh-history__more"
            }, [
              _createElementVNode$1("span", _hoisted_21$1, _toDisplayString$1(pagedHint.value), 1)
            ], 512)) : _createCommentVNode$1("", true)
          ])) : filtered.value && loaded.value ? (_openBlock$1(), _createBlock$1(EmptyState, {
            key: 5,
            text: "没有匹配的下载记录",
            hint: "试试清空搜索词，或关掉「只看未入库」"
          })) : (_openBlock$1(), _createBlock$1(EmptyState, {
            key: 6,
            text: "还没有下载记录<br>插件下载过的番号会自动登记在这里，删掉文件也不会消失"
          }))
        ], 64)) : (_openBlock$1(), _createElementBlock$1(_Fragment$1, { key: 2 }, [
          !memoryError.value && (memoryLoaded.value || memoryItems.value.length) ? (_openBlock$1(), _createElementBlock$1("div", _hoisted_22$1, [
            memoryCounts.value.discarded ? (_openBlock$1(), _createBlock$1(_component_v_chip, {
              key: 0,
              size: "x-small",
              variant: "flat",
              color: "error",
              label: ""
            }, {
              default: _withCtx$1(() => [
                _createTextVNode$1("不收藏 " + _toDisplayString$1(memoryCounts.value.discarded), 1)
              ]),
              _: 1
            })) : _createCommentVNode$1("", true),
            memoryCounts.value.deleted ? (_openBlock$1(), _createBlock$1(_component_v_chip, {
              key: 1,
              size: "x-small",
              variant: "flat",
              color: "secondary",
              label: ""
            }, {
              default: _withCtx$1(() => [
                _createTextVNode$1("曾入库已删 " + _toDisplayString$1(memoryCounts.value.deleted), 1)
              ]),
              _: 1
            })) : _createCommentVNode$1("", true),
            memoryCounts.value.inLibrary ? (_openBlock$1(), _createBlock$1(_component_v_chip, {
              key: 2,
              size: "x-small",
              variant: "flat",
              color: "success",
              label: ""
            }, {
              default: _withCtx$1(() => [
                _createTextVNode$1("仍在库 " + _toDisplayString$1(memoryCounts.value.inLibrary), 1)
              ]),
              _: 1
            })) : _createCommentVNode$1("", true),
            _createElementVNode$1("span", _hoisted_23$1, _toDisplayString$1(memorySummary.value), 1)
          ])) : _createCommentVNode$1("", true),
          memoryLoading.value && !memoryItems.value.length ? (_openBlock$1(), _createElementBlock$1("div", _hoisted_24$1, [
            _cache[26] || (_cache[26] = _createElementVNode$1("div", { class: "avh-history__loading" }, "正在读取记忆足迹…", -1)),
            _createElementVNode$1("table", _hoisted_25$1, [
              _cache[24] || (_cache[24] = _createElementVNode$1("colgroup", null, [
                _createElementVNode$1("col", { class: "avh-history__col-pic" }),
                _createElementVNode$1("col", { class: "avh-history__col-no" }),
                _createElementVNode$1("col"),
                _createElementVNode$1("col", { class: "avh-history__col-actor" }),
                _createElementVNode$1("col", { class: "avh-history__col-ver" }),
                _createElementVNode$1("col", { class: "avh-history__col-time" }),
                _createElementVNode$1("col", { class: "avh-history__col-lib" }),
                _createElementVNode$1("col", { class: "avh-history__col-memact" })
              ], -1)),
              _cache[25] || (_cache[25] = _createElementVNode$1("thead", null, [
                _createElementVNode$1("tr", null, [
                  _createElementVNode$1("th", null, "封面"),
                  _createElementVNode$1("th", null, "番号"),
                  _createElementVNode$1("th", null, "标题与备注"),
                  _createElementVNode$1("th", null, "演员"),
                  _createElementVNode$1("th", null, "上次版本"),
                  _createElementVNode$1("th", null, "记录时间"),
                  _createElementVNode$1("th", null, "状态"),
                  _createElementVNode$1("th", { class: "avh-history__act" }, "操作")
                ])
              ], -1)),
              _createElementVNode$1("tbody", null, [
                (_openBlock$1(true), _createElementBlock$1(_Fragment$1, null, _renderList$1(_unref(skeletonRows), (row) => {
                  return _openBlock$1(), _createElementBlock$1("tr", {
                    key: `msk-${row}`
                  }, _cache[23] || (_cache[23] = [
                    _createElementVNode$1("td", null, [
                      _createElementVNode$1("div", { class: "avh-history__sk avh-history__sk--pic" })
                    ], -1),
                    _createElementVNode$1("td", null, [
                      _createElementVNode$1("div", { class: "avh-history__sk" })
                    ], -1),
                    _createElementVNode$1("td", null, [
                      _createElementVNode$1("div", { class: "avh-history__sk" })
                    ], -1),
                    _createElementVNode$1("td", null, [
                      _createElementVNode$1("div", { class: "avh-history__sk" })
                    ], -1),
                    _createElementVNode$1("td", null, [
                      _createElementVNode$1("div", { class: "avh-history__sk" })
                    ], -1),
                    _createElementVNode$1("td", null, [
                      _createElementVNode$1("div", { class: "avh-history__sk" })
                    ], -1),
                    _createElementVNode$1("td", null, [
                      _createElementVNode$1("div", { class: "avh-history__sk" })
                    ], -1),
                    _createElementVNode$1("td", null, [
                      _createElementVNode$1("div", { class: "avh-history__sk" })
                    ], -1)
                  ]));
                }), 128))
              ])
            ])
          ])) : memoryError.value ? (_openBlock$1(), _createBlock$1(ErrorState, {
            key: 2,
            message: `记忆足迹读取失败：${memoryError.value}`,
            retrying: memoryLoading.value,
            onRetry: _cache[4] || (_cache[4] = ($event) => loadMemory(false))
          }, null, 8, ["message", "retrying"])) : _unref(memoryPagedRows).length ? (_openBlock$1(), _createElementBlock$1("div", _hoisted_26$1, [
            _createElementVNode$1("table", _hoisted_27$1, [
              _cache[29] || (_cache[29] = _createElementVNode$1("colgroup", null, [
                _createElementVNode$1("col", { class: "avh-history__col-pic" }),
                _createElementVNode$1("col", { class: "avh-history__col-no" }),
                _createElementVNode$1("col"),
                _createElementVNode$1("col", { class: "avh-history__col-actor" }),
                _createElementVNode$1("col", { class: "avh-history__col-ver" }),
                _createElementVNode$1("col", { class: "avh-history__col-time" }),
                _createElementVNode$1("col", { class: "avh-history__col-lib" }),
                _createElementVNode$1("col", { class: "avh-history__col-memact" })
              ], -1)),
              _cache[30] || (_cache[30] = _createElementVNode$1("thead", null, [
                _createElementVNode$1("tr", null, [
                  _createElementVNode$1("th", null, "封面"),
                  _createElementVNode$1("th", null, "番号"),
                  _createElementVNode$1("th", null, "标题与备注"),
                  _createElementVNode$1("th", null, "演员"),
                  _createElementVNode$1("th", null, "上次版本"),
                  _createElementVNode$1("th", null, "记录时间"),
                  _createElementVNode$1("th", null, "状态"),
                  _createElementVNode$1("th", { class: "avh-history__act" }, "操作")
                ])
              ], -1)),
              _createElementVNode$1("tbody", null, [
                (_openBlock$1(true), _createElementBlock$1(_Fragment$1, null, _renderList$1(_unref(memoryPagedRows), (row) => {
                  return _openBlock$1(), _createElementBlock$1("tr", {
                    key: String(row.key || row.number),
                    "data-ledger-id": row.key || row.number
                  }, [
                    _createElementVNode$1("td", _hoisted_29$1, [
                      _createVNode$1(Thumb, {
                        class: "avh-history__thumb avh-history__open",
                        variant: "tposter",
                        src: String(row.thumb || ""),
                        alt: "无图",
                        "plugin-id": _ctx.pluginId,
                        title: "打开影片详情",
                        onClick: ($event) => openMemoryMovie(row)
                      }, null, 8, ["src", "plugin-id", "onClick"])
                    ]),
                    _createElementVNode$1("td", {
                      class: "avh-history__no avh-history__open",
                      title: "打开影片详情",
                      role: "button",
                      tabindex: "0",
                      "aria-label": `打开 ${row.number || row.key} 详情`,
                      onClick: ($event) => openMemoryMovie(row),
                      onKeydown: [
                        _withKeys$1(_withModifiers$1(($event) => openMemoryMovie(row), ["self", "prevent"]), ["enter"]),
                        _withKeys$1(_withModifiers$1(($event) => openMemoryMovie(row), ["self", "prevent"]), ["space"])
                      ]
                    }, [
                      _createTextVNode$1(_toDisplayString$1(row.number || row.key) + " ", 1),
                      _unref(safeUrl)(row.lib?.url) ? (_openBlock$1(), _createElementBlock$1("a", {
                        key: 0,
                        class: "avh-history__embylink",
                        href: _unref(safeUrl)(row.lib?.url),
                        target: "_blank",
                        rel: "noopener",
                        onClick: _cache[5] || (_cache[5] = _withModifiers$1(() => {
                        }, ["stop"]))
                      }, "Emby ↗", 8, _hoisted_31$1)) : _createCommentVNode$1("", true)
                    ], 40, _hoisted_30$1),
                    _createElementVNode$1("td", {
                      class: "avh-history__title",
                      title: String(row.title || "")
                    }, [
                      _createTextVNode$1(_toDisplayString$1(String(row.title || "") || "—") + " ", 1),
                      row.note ? (_openBlock$1(), _createElementBlock$1("div", {
                        key: 0,
                        class: "avh-history__note",
                        title: `备注：${row.note}`
                      }, "备注：" + _toDisplayString$1(row.note), 9, _hoisted_33$1)) : _createCommentVNode$1("", true)
                    ], 8, _hoisted_32$1),
                    _createElementVNode$1("td", {
                      title: memoryActorText(row)
                    }, _toDisplayString$1(memoryActorText(row) || "—"), 9, _hoisted_34$1),
                    _createElementVNode$1("td", {
                      title: String(row.lastVersion || "")
                    }, _toDisplayString$1(row.lastVersion || "—"), 9, _hoisted_35$1),
                    _createElementVNode$1("td", {
                      title: String(row.lastSeenAt || row.firstSeenAt || "")
                    }, _toDisplayString$1(memoryTimeText(row)), 9, _hoisted_36),
                    _createElementVNode$1("td", {
                      title: memoryChipHint(row)
                    }, [
                      _createVNode$1(_component_v_chip, {
                        size: "x-small",
                        label: "",
                        variant: row.seen?.status || row.deletedAt || row.status === "discarded" ? "flat" : "outlined",
                        color: memoryChipColor(row),
                        class: "avh-history__lib"
                      }, {
                        default: _withCtx$1(() => [
                          _createTextVNode$1(_toDisplayString$1(_unref(memoryStatusText)(row)), 1)
                        ]),
                        _: 2
                      }, 1032, ["variant", "color"])
                    ], 8, _hoisted_37),
                    _createElementVNode$1("td", _hoisted_38, [
                      _createVNode$1(_component_v_btn, {
                        variant: "outlined",
                        size: "small",
                        color: row.status === "discarded" ? void 0 : "error",
                        loading: memoryBusy(row),
                        disabled: memoryBusy(row),
                        onClick: _withModifiers$1(($event) => saveMemory(row, row.status === "discarded" ? "seen" : "discarded"), ["stop"])
                      }, {
                        default: _withCtx$1(() => [
                          _createTextVNode$1(_toDisplayString$1(row.status === "discarded" ? "✓ 改回已看" : "⊘ 不收藏"), 1)
                        ]),
                        _: 2
                      }, 1032, ["color", "loading", "disabled", "onClick"]),
                      _createVNode$1(_component_v_btn, {
                        variant: "text",
                        size: "small",
                        title: "改备注",
                        onClick: _withModifiers$1(($event) => openNote(row), ["stop"])
                      }, {
                        default: _withCtx$1(() => _cache[27] || (_cache[27] = [
                          _createTextVNode$1("✎ 备注")
                        ])),
                        _: 2
                      }, 1032, ["onClick"]),
                      _createVNode$1(_component_v_btn, {
                        variant: "text",
                        size: "small",
                        class: "avh-history__forget",
                        loading: memoryBusy(row),
                        disabled: memoryBusy(row),
                        onClick: _withModifiers$1(($event) => forgetMemory(row), ["stop"])
                      }, {
                        default: _withCtx$1(() => _cache[28] || (_cache[28] = [
                          _createTextVNode$1("忘掉记录")
                        ])),
                        _: 2
                      }, 1032, ["loading", "disabled", "onClick"])
                    ])
                  ], 8, _hoisted_28$1);
                }), 128))
              ])
            ]),
            _createElementVNode$1("div", {
              ref_key: "memorySentinel",
              ref: memorySentinel,
              class: "avh-history__more"
            }, [
              _createElementVNode$1("span", _hoisted_39, _toDisplayString$1(memoryPagedHint.value), 1)
            ], 512)
          ])) : memoryFiltered.value && memoryLoaded.value ? (_openBlock$1(), _createBlock$1(EmptyState, {
            key: 4,
            text: "没有匹配的记忆记录",
            hint: "试试清空搜索词，或把状态筛选切回「全部」"
          })) : (_openBlock$1(), _createBlock$1(EmptyState, {
            key: 5,
            text: "还没有任何记忆足迹<br>在 Emby 里出现过的、本插件下载过的、手动标记过的番号，都会自动留在这里"
          }))
        ], 64)),
        _createVNode$1(_component_v_dialog, {
          modelValue: noteDialog.value,
          "onUpdate:modelValue": _cache[10] || (_cache[10] = ($event) => noteDialog.value = $event),
          "max-width": "440",
          attach: "body"
        }, {
          default: _withCtx$1(() => [
            _createVNode$1(_component_v_card, { class: "avh-memnote" }, {
              default: _withCtx$1(() => [
                _createVNode$1(_component_v_card_title, { class: "avh-memnote__title" }, {
                  default: _withCtx$1(() => [
                    _createVNode$1(_component_v_icon, {
                      icon: "mdi-bookmark-minus-outline",
                      size: "20",
                      class: "me-2"
                    }),
                    _createTextVNode$1(" " + _toDisplayString$1(noteTarget.value ? noteTarget.value.number || noteTarget.value.key : "") + " · 备注 ", 1)
                  ]),
                  _: 1
                }),
                _createVNode$1(_component_v_card_text, { class: "avh-memnote__body" }, {
                  default: _withCtx$1(() => [
                    _cache[31] || (_cache[31] = _createElementVNode$1("div", { class: "avh-memnote__hint" }, "备注可留空；下面两颗按钮都会把备注一起存下。", -1)),
                    _createVNode$1(_component_v_text_field, {
                      modelValue: noteDraft.value,
                      "onUpdate:modelValue": _cache[6] || (_cache[6] = ($event) => noteDraft.value = $event),
                      label: "备注（如：剧情一般 / 画质糊）",
                      variant: "outlined",
                      density: "compact",
                      "hide-details": "",
                      maxlength: "200",
                      counter: "",
                      "single-line": "",
                      onKeydown: _withKeys$1(onNoteEnter, ["enter"])
                    }, null, 8, ["modelValue"])
                  ]),
                  _: 1
                }),
                _createVNode$1(_component_v_card_actions, { class: "avh-memnote__acts" }, {
                  default: _withCtx$1(() => [
                    _createVNode$1(_component_v_spacer),
                    _createVNode$1(_component_v_btn, {
                      variant: "text",
                      size: "small",
                      onClick: _cache[7] || (_cache[7] = ($event) => noteDialog.value = false)
                    }, {
                      default: _withCtx$1(() => _cache[32] || (_cache[32] = [
                        _createTextVNode$1("取消")
                      ])),
                      _: 1
                    }),
                    _createVNode$1(_component_v_btn, {
                      variant: "outlined",
                      size: "small",
                      onClick: _cache[8] || (_cache[8] = ($event) => noteTarget.value && saveMemory(noteTarget.value, "seen", true))
                    }, {
                      default: _withCtx$1(() => _cache[33] || (_cache[33] = [
                        _createTextVNode$1("✔ 已看过 + 存备注")
                      ])),
                      _: 1
                    }),
                    _createVNode$1(_component_v_btn, {
                      color: "error",
                      variant: "flat",
                      size: "small",
                      onClick: _cache[9] || (_cache[9] = ($event) => noteTarget.value && saveMemory(noteTarget.value, "discarded", true))
                    }, {
                      default: _withCtx$1(() => _cache[34] || (_cache[34] = [
                        _createTextVNode$1("⊘ 不收藏 + 存备注")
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
        }, 8, ["modelValue"])
      ], 512);
    };
  }
});

const HistoryView = /* @__PURE__ */ _export_sfc(_sfc_main$1, [["__scopeId", "data-v-12dcde2a"]]);

const defaultScheduler = {
  set: (fire, ms) => globalThis.setTimeout(fire, ms),
  clear: (id) => globalThis.clearTimeout(id)
};
function createRowWatchdogs(timeoutMs, fire, scheduler = defaultScheduler) {
  const timers = /* @__PURE__ */ new Map();
  function disarm(key) {
    const timer = timers.get(key);
    if (timer === void 0) return;
    scheduler.clear(timer);
    timers.delete(key);
  }
  return {
    arm(key, run) {
      disarm(key);
      const id = scheduler.set(() => {
        timers.delete(key);
        run();
      }, timeoutMs);
      timers.set(key, id);
    },
    disarm,
    disarmAll() {
      timers.forEach((id) => scheduler.clear(id));
      timers.clear();
    },
    size() {
      return timers.size;
    }
  };
}

const {defineComponent:_defineComponent} = await importShared('vue');

const {renderList:_renderList,Fragment:_Fragment,openBlock:_openBlock,createElementBlock:_createElementBlock,toDisplayString:_toDisplayString,createTextVNode:_createTextVNode,createCommentVNode:_createCommentVNode,normalizeClass:_normalizeClass,createElementVNode:_createElementVNode,resolveComponent:_resolveComponent,withCtx:_withCtx,createBlock:_createBlock,createVNode:_createVNode,withModifiers:_withModifiers,withKeys:_withKeys,normalizeStyle:_normalizeStyle,vShow:_vShow,withDirectives:_withDirectives} = await importShared('vue');

const _hoisted_1 = { class: "avh-downloads" };
const _hoisted_2 = { class: "avh-downloads__toolbar" };
const _hoisted_3 = { class: "avh-tabs" };
const _hoisted_4 = ["aria-pressed", "onClick"];
const _hoisted_5 = {
  key: 0,
  class: "avh-vbadge"
};
const _hoisted_6 = { class: "avh-q__hd" };
const _hoisted_7 = { class: "avh-q__main" };
const _hoisted_8 = ["aria-label", "onClick", "onKeydown"];
const _hoisted_9 = {
  key: 0,
  class: "avh-q__ttl"
};
const _hoisted_10 = { class: "avh-q__hint avh-q__meta" };
const _hoisted_11 = { class: "avh-q__hint avh-q__path" };
const _hoisted_12 = { class: "avh-q__right" };
const _hoisted_13 = { class: "avh-q__no" };
const _hoisted_14 = {
  key: 0,
  class: "avh-q__hint"
};
const _hoisted_15 = {
  key: 1,
  class: "avh-q__hint"
};
const _hoisted_16 = { class: "avh-bar" };
const _hoisted_17 = {
  key: 1,
  class: "avh-downloads__hint"
};
const _hoisted_18 = {
  key: 2,
  class: "avh-downloads__secttl"
};
const _hoisted_19 = {
  key: 0,
  class: "avh-vbadge"
};
const _hoisted_20 = { class: "avh-q__hd" };
const _hoisted_21 = { class: "avh-q__main" };
const _hoisted_22 = ["aria-label", "onClick", "onKeydown"];
const _hoisted_23 = {
  key: 0,
  class: "avh-q__ttl"
};
const _hoisted_24 = { class: "avh-q__hint avh-q__meta" };
const _hoisted_25 = ["title"];
const _hoisted_26 = { class: "avh-q__right" };
const _hoisted_27 = { class: "avh-downloads__secttl" };
const _hoisted_28 = {
  key: 0,
  class: "avh-vbadge"
};
const _hoisted_29 = { class: "avh-q__hd" };
const _hoisted_30 = { class: "avh-q__main" };
const _hoisted_31 = ["aria-label", "onClick", "onKeydown"];
const _hoisted_32 = {
  key: 0,
  class: "avh-q__ttl"
};
const _hoisted_33 = { class: "avh-q__hint avh-q__meta" };
const _hoisted_34 = ["title"];
const _hoisted_35 = { class: "avh-q__exits" };
const {computed,onBeforeUnmount,onMounted,ref,watch} = await importShared('vue');
const WATCHDOG_MS = 18e4;
const POLL_MS = 5e3;
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "DownloadsView",
  props: {
    visible: { type: Boolean },
    store: {},
    pluginId: { default: "" },
    api: { default: null },
    toast: {}
  },
  emits: ["openMovie"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const t = hostToast(props.toast);
    const emit = __emit;
    const confirm = useHostConfirm();
    const pending = ref({});
    function pendingKey(action, item) {
      return `${action}:${String(item.id || item.hash || item.number || "")}`;
    }
    function isPending(action, item) {
      return !!pending.value[pendingKey(action, item)];
    }
    function clearPending(key) {
      if (!pending.value[key]) return;
      const next = { ...pending.value };
      delete next[key];
      pending.value = next;
    }
    const watchdogs = createRowWatchdogs(WATCHDOG_MS);
    function withRowPending(action, item, run) {
      const key = pendingKey(action, item);
      if (pending.value[key]) return;
      pending.value = { ...pending.value, [key]: true };
      const clear = () => {
        watchdogs.disarm(key);
        clearPending(key);
      };
      watchdogs.arm(key, clear);
      void run().finally(clear);
    }
    function isCanceled(item) {
      return item.state === "canceled";
    }
    const TABS = [
      { key: "active", name: "下载中" },
      { key: "history", name: "下载历史" }
    ];
    const tab = ref("active");
    const historyMounted = ref(false);
    const historyRef = ref(null);
    function pickTab(key) {
      const switching = key === "history" && tab.value === "active";
      if (tab.value === "history" && key !== tab.value) historyRef.value?.rememberRow();
      const mounted = historyMounted.value;
      tab.value = key;
      if (key !== "history") return;
      historyMounted.value = true;
      if (switching && mounted) void historyRef.value?.reload();
    }
    const rows = computed(
      () => Array.isArray(props.store.queue.value) ? props.store.queue.value : []
    );
    function isDone(item) {
      return item.state === "done";
    }
    function isFailed(item) {
      return item.state === "failed";
    }
    watch(props.store.destination, (target) => {
      if (target.page === "downloads") tab.value = "active";
      if (target.page === "history") pickTab("history");
    }, { immediate: true });
    const activeRows = computed(
      () => rows.value.filter((item) => !isDone(item) && !isFailed(item) && !isCanceled(item)).sort((a, b) => Number(b.id === props.store.destination.value.id) - Number(a.id === props.store.destination.value.id))
    );
    const canceledRows = computed(
      () => rows.value.filter((item) => isCanceled(item))
    );
    const failedRows = computed(() => rows.value.filter((item) => isFailed(item)));
    function failReasonOf(item) {
      return String(item.failed_reason || item.failedReason || "").trim() || "原因未知";
    }
    function speedOf(item) {
      const row = item;
      const speed = String(row.speed || "").trim();
      const eta = String(row.eta || "").trim();
      const parts = [];
      if (speed && speed !== "0 B") parts.push(/\/s$/i.test(speed) ? speed : `${speed}/s`);
      if (eta) parts.push(`剩余 ${eta}`);
      return parts.join(" · ");
    }
    function hasBadge(item) {
      return !!versionBadgeOf(item);
    }
    function versionBadgeOf(item) {
      const row = item;
      const direct = String(row.badge ?? "").trim();
      const labels = [];
      const push = (value) => {
        const label = String(value ?? "").trim();
        if (label && !labels.includes(label)) labels.push(label);
      };
      if (!direct) {
        const tags = row.version_tags ?? row.versionTags;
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
    function progressOf(item) {
      return Math.max(0, Math.min(100, Number(item.progress) || 0));
    }
    function metaOf(item) {
      return [item.site, item.spec, item.size].filter(Boolean).join(" · ") || "—";
    }
    function pathOf(item) {
      return String(item.savePath || "") + (item.added ? ` · ${item.added}` : "");
    }
    function rowKey(item, index) {
      return String(item.hash || item.id || `${item.number || ""}#${index}`);
    }
    function thumbOf(item) {
      return String(item.thumb || filledThumbs.value[String(item.number || "")] || "");
    }
    function labelOf(item) {
      return String(item.number || item.title || item.site || "这条下载");
    }
    function openMovie(item) {
      const number = String(item.number || "");
      if (!number) return;
      emit("openMovie", { number, id: "", seed: seedFromCard(item) });
    }
    function onOpenMovie(payload) {
      emit("openMovie", payload);
    }
    async function cancelDownload(item) {
      const label = labelOf(item);
      const ok = await confirm({
        type: "warn",
        title: "取消下载",
        content: `将从下载器删除「${label}」的下载任务，并删除已下载的部分文件。条目会留在原位，之后可以「换资源」重新挑一个，或者「不要了」彻底取消。`,
        confirmText: "取消下载",
        cancelText: "先留着"
      });
      if (!ok) return;
      withRowPending("cancel", item, async () => {
        const res = await props.store.cancelDownload(String(item.id || ""));
        if (res.ok) {
          pushBottomToast("success", res.message || `已取消 ${label}`);
          return true;
        }
        pushBottomToast("warning", `取消失败：${res.message || "请稍后重试"}`);
        return false;
      });
    }
    async function returnDownload(item) {
      const label = labelOf(item);
      withRowPending("return", item, async () => {
        const res = await props.store.returnDownload(String(item.id || ""));
        if (res.ok) {
          if (res.data?.taskId) props.store.destination.value = { page: "tasks", id: res.data.taskId };
          else if (res.data?.searchNumber) props.store.destination.value = { page: "sitesearch", id: res.data.searchNumber };
          pushBottomToast("success", res.message || `已把 ${label} 放回任务列表`);
          return true;
        }
        pushBottomToast("warning", `操作失败：${res.message || "请稍后重试"}`);
        return false;
      });
    }
    async function discardDownload(item) {
      const label = labelOf(item);
      const ok = await confirm({
        type: "warn",
        title: "不要了",
        content: `「${label}」会从下载列表移除，下载历史里也不再保留这条记录。如果它有番号订阅，会一并取消，以后不会再自动下载。`,
        confirmText: "不要了",
        cancelText: "先留着"
      });
      if (!ok) return;
      withRowPending("discard", item, async () => {
        const res = await props.store.discardDownload(String(item.id || ""), true);
        if (res.ok) {
          pushBottomToast("success", res.message || `已彻底取消 ${label}`);
          return true;
        }
        pushBottomToast("warning", `取消失败：${res.message || "请稍后重试"}`);
        return false;
      });
    }
    async function dropCanceledRow(item) {
      if (isFailed(item) && !await confirm({
        type: "warn",
        title: "仅移出列表",
        content: "移除这行失败记录，保留下载器任务、文件、历史与订阅。",
        confirmText: "移出列表",
        cancelText: "保留"
      })) return;
      withRowPending("drop", item, async () => {
        const res = await props.store.dropDownloadRow(String(item.id || ""));
        if (res.ok) return true;
        pushBottomToast("warning", `移除失败：${res.message || "请稍后重试"}`);
        return false;
      });
    }
    async function refreshQueue() {
      if (refreshing.value) return;
      refreshing.value = true;
      try {
        const inflight = props.store.refreshTasks(false);
        t.info("正在刷新进度…");
        if (!await inflight) {
          t.warning(`任务读取失败：${props.store.error.value || "请稍后重试"}`);
        }
      } finally {
        refreshing.value = false;
      }
    }
    const refreshing = ref(false);
    watch(
      rows,
      (items) => {
        if (props.api) queueMissingThumbs(props.api, items);
      },
      { immediate: true }
    );
    let timer = null;
    function shouldPoll() {
      return props.visible !== false && tab.value === "active" && document.visibilityState === "visible";
    }
    function startPolling() {
      if (timer !== null) return;
      timer = window.setInterval(() => {
        void props.store.refreshTasks(true);
      }, POLL_MS);
    }
    function stopPolling() {
      if (timer === null) return;
      window.clearInterval(timer);
      timer = null;
    }
    function syncPolling() {
      if (shouldPoll()) startPolling();
      else stopPolling();
    }
    function onVisibilityChange() {
      syncPolling();
    }
    watch(() => props.visible, (visible) => {
      syncPolling();
      if (visible && tab.value === "active") void props.store.refreshTasks(true);
      if (tab.value === "history") {
        if (visible) historyRef.value?.resumeRow();
        else historyRef.value?.rememberRow();
      }
    });
    watch(tab, (key) => {
      if (key === "active") void props.store.refreshTasks(true);
      syncPolling();
    });
    onMounted(() => {
      syncPolling();
      document.addEventListener("visibilitychange", onVisibilityChange);
    });
    onBeforeUnmount(() => {
      stopPolling();
      watchdogs.disarmAll();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    });
    return (_ctx, _cache) => {
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_chip = _resolveComponent("v-chip");
      return _openBlock(), _createElementBlock("div", _hoisted_1, [
        _createElementVNode("div", _hoisted_2, [
          _createElementVNode("div", _hoisted_3, [
            (_openBlock(), _createElementBlock(_Fragment, null, _renderList(TABS, (item) => {
              return _createElementVNode("button", {
                key: item.key,
                class: _normalizeClass({ "avh-tabs__on": item.key === tab.value }),
                "aria-pressed": item.key === tab.value,
                onClick: ($event) => pickTab(item.key)
              }, [
                _createTextVNode(_toDisplayString(item.name), 1),
                item.key === "active" ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
                  _createTextVNode("（" + _toDisplayString(activeRows.value.length) + "）", 1)
                ], 64)) : _createCommentVNode("", true)
              ], 10, _hoisted_4);
            }), 64))
          ]),
          _cache[1] || (_cache[1] = _createElementVNode("div", { class: "avh-downloads__spacer" }, null, -1)),
          tab.value === "active" ? (_openBlock(), _createBlock(_component_v_btn, {
            key: 0,
            variant: "outlined",
            size: "small",
            loading: refreshing.value,
            disabled: refreshing.value,
            onClick: refreshQueue
          }, {
            default: _withCtx(() => _cache[0] || (_cache[0] = [
              _createTextVNode("↻ 刷新进度")
            ])),
            _: 1
          }, 8, ["loading", "disabled"])) : _createCommentVNode("", true)
        ]),
        tab.value === "active" ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
          rows.value.length ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
            activeRows.value.length ? (_openBlock(true), _createElementBlock(_Fragment, { key: 0 }, _renderList(activeRows.value, (item, index) => {
              return _openBlock(), _createElementBlock("div", {
                key: rowKey(item, index),
                class: _normalizeClass(["avh-q", { "avh-q--vtag": hasBadge(item), "avh-located": item.id && item.id === _ctx.store.destination.value.id }])
              }, [
                hasBadge(item) ? (_openBlock(), _createElementBlock("span", _hoisted_5, _toDisplayString(versionBadgeOf(item)), 1)) : _createCommentVNode("", true),
                _createElementVNode("div", _hoisted_6, [
                  _createVNode(Thumb, {
                    class: "avh-q__poster avh-q__open",
                    variant: "tposter",
                    src: thumbOf(item),
                    alt: "无图",
                    "plugin-id": _ctx.pluginId,
                    title: "打开影片详情",
                    onClick: ($event) => openMovie(item)
                  }, null, 8, ["src", "plugin-id", "onClick"]),
                  _createElementVNode("div", _hoisted_7, [
                    _createElementVNode("div", {
                      class: "avh-q__no avh-q__open",
                      title: "打开影片详情",
                      role: "button",
                      tabindex: "0",
                      "aria-label": `打开 ${item.number || "影片"} 详情`,
                      onClick: ($event) => openMovie(item),
                      onKeydown: [
                        _withKeys(_withModifiers(($event) => openMovie(item), ["prevent"]), ["enter"]),
                        _withKeys(_withModifiers(($event) => openMovie(item), ["prevent"]), ["space"])
                      ]
                    }, _toDisplayString(item.number || ""), 41, _hoisted_8),
                    item.title ? (_openBlock(), _createElementBlock("div", _hoisted_9, _toDisplayString(item.title), 1)) : _createCommentVNode("", true),
                    _createElementVNode("div", _hoisted_10, _toDisplayString(metaOf(item)), 1),
                    _createElementVNode("div", _hoisted_11, _toDisplayString(pathOf(item)), 1)
                  ]),
                  _createElementVNode("div", _hoisted_12, [
                    _createElementVNode("div", _hoisted_13, _toDisplayString(progressOf(item)) + "%", 1),
                    speedOf(item) ? (_openBlock(), _createElementBlock("div", _hoisted_14, _toDisplayString(speedOf(item)), 1)) : (_openBlock(), _createElementBlock("div", _hoisted_15, "下载中…")),
                    _createVNode(_component_v_btn, {
                      class: "avh-q__act",
                      variant: "text",
                      size: "x-small",
                      color: "error",
                      loading: isPending("cancel", item),
                      onClick: _withModifiers(($event) => cancelDownload(item), ["stop"])
                    }, {
                      default: _withCtx(() => _cache[2] || (_cache[2] = [
                        _createTextVNode("取消下载")
                      ])),
                      _: 2
                    }, 1032, ["loading", "onClick"])
                  ])
                ]),
                _createElementVNode("div", _hoisted_16, [
                  _createElementVNode("i", {
                    style: _normalizeStyle({ width: `${progressOf(item)}%` })
                  }, null, 4)
                ])
              ], 2);
            }), 128)) : (_openBlock(), _createElementBlock("div", _hoisted_17, "没有下载中的任务")),
            failedRows.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_18, [
              _createElementVNode("span", null, "下载失败（" + _toDisplayString(failedRows.value.length) + "）", 1)
            ])) : _createCommentVNode("", true),
            failedRows.value.length ? (_openBlock(true), _createElementBlock(_Fragment, { key: 3 }, _renderList(failedRows.value, (item, index) => {
              return _openBlock(), _createElementBlock("div", {
                key: rowKey(item, index),
                class: _normalizeClass(["avh-q avh-q--failed", { "avh-q--vtag": hasBadge(item) }])
              }, [
                hasBadge(item) ? (_openBlock(), _createElementBlock("span", _hoisted_19, _toDisplayString(versionBadgeOf(item)), 1)) : _createCommentVNode("", true),
                _createElementVNode("div", _hoisted_20, [
                  _createVNode(Thumb, {
                    class: "avh-q__poster avh-q__open",
                    variant: "tposter",
                    src: thumbOf(item),
                    alt: "无图",
                    "plugin-id": _ctx.pluginId,
                    title: "打开影片详情",
                    onClick: ($event) => openMovie(item)
                  }, null, 8, ["src", "plugin-id", "onClick"]),
                  _createElementVNode("div", _hoisted_21, [
                    _createElementVNode("div", {
                      class: "avh-q__no avh-q__open",
                      title: "打开影片详情",
                      role: "button",
                      tabindex: "0",
                      "aria-label": `打开 ${item.number || "影片"} 详情`,
                      onClick: ($event) => openMovie(item),
                      onKeydown: [
                        _withKeys(_withModifiers(($event) => openMovie(item), ["prevent"]), ["enter"]),
                        _withKeys(_withModifiers(($event) => openMovie(item), ["prevent"]), ["space"])
                      ]
                    }, [
                      _createTextVNode(_toDisplayString(item.number || "") + " ", 1),
                      _createVNode(_component_v_chip, {
                        size: "x-small",
                        color: "error",
                        variant: "tonal",
                        class: "ms-1"
                      }, {
                        default: _withCtx(() => _cache[3] || (_cache[3] = [
                          _createTextVNode("下载失败")
                        ])),
                        _: 1
                      })
                    ], 40, _hoisted_22),
                    item.title ? (_openBlock(), _createElementBlock("div", _hoisted_23, _toDisplayString(item.title), 1)) : _createCommentVNode("", true),
                    _createElementVNode("div", _hoisted_24, _toDisplayString(metaOf(item)), 1),
                    _createElementVNode("div", {
                      class: "avh-q__hint avh-q__path",
                      title: failReasonOf(item)
                    }, " 失败原因：" + _toDisplayString(failReasonOf(item)), 9, _hoisted_25)
                  ]),
                  _createElementVNode("div", _hoisted_26, [
                    _createVNode(_component_v_btn, {
                      variant: "tonal",
                      size: "x-small",
                      loading: isPending("return", item),
                      onClick: _withModifiers(($event) => returnDownload(item), ["stop"])
                    }, {
                      default: _withCtx(() => _cache[4] || (_cache[4] = [
                        _createTextVNode("重选资源")
                      ])),
                      _: 2
                    }, 1032, ["loading", "onClick"]),
                    _createVNode(_component_v_btn, {
                      variant: "text",
                      size: "x-small",
                      loading: isPending("drop", item),
                      onClick: _withModifiers(($event) => dropCanceledRow(item), ["stop"])
                    }, {
                      default: _withCtx(() => _cache[5] || (_cache[5] = [
                        _createTextVNode("仅移出列表")
                      ])),
                      _: 2
                    }, 1032, ["loading", "onClick"])
                  ])
                ])
              ], 2);
            }), 128)) : _createCommentVNode("", true),
            canceledRows.value.length ? (_openBlock(), _createElementBlock(_Fragment, { key: 4 }, [
              _createElementVNode("div", _hoisted_27, [
                _createElementVNode("span", null, "已取消（" + _toDisplayString(canceledRows.value.length) + "）", 1)
              ]),
              (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(canceledRows.value, (item, index) => {
                return _openBlock(), _createElementBlock("div", {
                  key: rowKey(item, index),
                  class: _normalizeClass(["avh-q avh-q--canceled", { "avh-q--vtag": hasBadge(item) }])
                }, [
                  hasBadge(item) ? (_openBlock(), _createElementBlock("span", _hoisted_28, _toDisplayString(versionBadgeOf(item)), 1)) : _createCommentVNode("", true),
                  _createElementVNode("div", _hoisted_29, [
                    _createVNode(Thumb, {
                      class: "avh-q__poster avh-q__open",
                      variant: "tposter",
                      src: thumbOf(item),
                      alt: "无图",
                      "plugin-id": _ctx.pluginId,
                      title: "打开影片详情",
                      onClick: ($event) => openMovie(item)
                    }, null, 8, ["src", "plugin-id", "onClick"]),
                    _createElementVNode("div", _hoisted_30, [
                      _createElementVNode("div", {
                        class: "avh-q__no avh-q__open",
                        title: "打开影片详情",
                        role: "button",
                        tabindex: "0",
                        "aria-label": `打开 ${item.number || "影片"} 详情`,
                        onClick: ($event) => openMovie(item),
                        onKeydown: [
                          _withKeys(_withModifiers(($event) => openMovie(item), ["prevent"]), ["enter"]),
                          _withKeys(_withModifiers(($event) => openMovie(item), ["prevent"]), ["space"])
                        ]
                      }, [
                        _createTextVNode(_toDisplayString(item.number || "") + " ", 1),
                        _createVNode(_component_v_chip, {
                          size: "x-small",
                          variant: "tonal",
                          class: "ms-1"
                        }, {
                          default: _withCtx(() => _cache[6] || (_cache[6] = [
                            _createTextVNode("已取消")
                          ])),
                          _: 1
                        })
                      ], 40, _hoisted_31),
                      item.title ? (_openBlock(), _createElementBlock("div", _hoisted_32, _toDisplayString(item.title), 1)) : _createCommentVNode("", true),
                      _createElementVNode("div", _hoisted_33, _toDisplayString(metaOf(item)), 1),
                      _createElementVNode("div", {
                        class: "avh-q__hint avh-q__path",
                        title: String(item.canceled_detail || "")
                      }, _toDisplayString(item.canceled_detail || pathOf(item)), 9, _hoisted_34)
                    ])
                  ]),
                  _createElementVNode("div", _hoisted_35, [
                    _createVNode(_component_v_btn, {
                      variant: "tonal",
                      size: "small",
                      loading: isPending("return", item),
                      onClick: _withModifiers(($event) => returnDownload(item), ["stop"])
                    }, {
                      default: _withCtx(() => _cache[7] || (_cache[7] = [
                        _createTextVNode("换资源")
                      ])),
                      _: 2
                    }, 1032, ["loading", "onClick"]),
                    _createVNode(_component_v_btn, {
                      variant: "text",
                      size: "small",
                      color: "error",
                      loading: isPending("discard", item),
                      onClick: _withModifiers(($event) => discardDownload(item), ["stop"])
                    }, {
                      default: _withCtx(() => _cache[8] || (_cache[8] = [
                        _createTextVNode("不要了")
                      ])),
                      _: 2
                    }, 1032, ["loading", "onClick"]),
                    _createVNode(_component_v_btn, {
                      variant: "text",
                      size: "small",
                      loading: isPending("drop", item),
                      onClick: _withModifiers(($event) => dropCanceledRow(item), ["stop"])
                    }, {
                      default: _withCtx(() => _cache[9] || (_cache[9] = [
                        _createTextVNode("移除")
                      ])),
                      _: 2
                    }, 1032, ["loading", "onClick"])
                  ])
                ], 2);
              }), 128))
            ], 64)) : _createCommentVNode("", true)
          ], 64)) : (_openBlock(), _createBlock(EmptyState, {
            key: 1,
            text: "暂无进行中的下载"
          }))
        ], 64)) : _createCommentVNode("", true),
        historyMounted.value ? _withDirectives((_openBlock(), _createBlock(HistoryView, {
          key: 1,
          ref_key: "historyRef",
          ref: historyRef,
          api: props.api,
          "plugin-id": props.pluginId,
          toast: props.toast,
          onOpenMovie
        }, null, 8, ["api", "plugin-id", "toast"])), [
          [_vShow, tab.value === "history"]
        ]) : _createCommentVNode("", true)
      ]);
    };
  }
});

const DownloadsView = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-c4f0fc57"]]);

export { DownloadsView as default };
