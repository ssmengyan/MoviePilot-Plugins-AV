import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { C as CandTable } from './CandTable-oThDTOkb.js';
import { E as EmptyState } from './EmptyState-Bjwtkp8F.js';
import { q as queueMissingThumbs } from './common-C2AaNZCh.js';
import { p as pushBottomToast } from './bottomToast-C087uttk.js';
import { h as hostToast } from './usePluginApi-BrvGqySZ.js';
import { n as normKey } from './downloadHistory-CjN2bPbL.js';
import { s as shouldConfirmDuplicate, d as duplicateConfirmMessage } from './filmMemory-bAgBG8op.js';
import { u as useHostConfirm } from './useHostDialogs-BAe2sF63.js';
import { P as PENDING_TASK_STATE } from './storeTypes-BHZWATPw.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {createElementVNode:_createElementVNode,createTextVNode:_createTextVNode,resolveComponent:_resolveComponent,withCtx:_withCtx,createVNode:_createVNode,toDisplayString:_toDisplayString,renderList:_renderList,Fragment:_Fragment,openBlock:_openBlock,createElementBlock:_createElementBlock,normalizeClass:_normalizeClass,createBlock:_createBlock} = await importShared('vue');

const _hoisted_1 = { class: "avh-tasks" };
const _hoisted_2 = { class: "avh-tasks__toolbar" };
const _hoisted_3 = { class: "avh-tasks__secttl" };
const {computed,onBeforeUnmount,onMounted,ref,watch} = await importShared('vue');
const POLL_MS = 5e3;
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "TasksView",
  props: {
    store: {},
    pluginId: { default: "" },
    api: { default: null },
    toast: {}
  },
  emits: ["refreshSide", "openMovie"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const t = hostToast(props.toast);
    const confirm = useHostConfirm();
    const emit = __emit;
    const tables = ref([]);
    const pending = computed(() => {
      const all = Array.isArray(props.store.tasks.value) ? props.store.tasks.value : [];
      const id = props.store.destination.value.id;
      return all.filter((item) => item.state === PENDING_TASK_STATE).sort((a, b) => Number(b.id === id) - Number(a.id === id));
    });
    function rowKey(task, index) {
      return String(task.id ?? `${task.number || ""}#${index}`);
    }
    const subscribedKeys = computed(() => {
      const out = /* @__PURE__ */ new Set();
      const subs = Array.isArray(props.store.subs.value) ? props.store.subs.value : [];
      for (const sub of subs) {
        if (String(sub.type || "") !== "number") continue;
        const key = normKey(sub.name);
        if (key) out.add(key);
      }
      return out;
    });
    function subscribeStateOf(task) {
      const cands = Array.isArray(task.cands) ? task.cands : [];
      if (cands.some((item) => item.pass !== false)) return "hidden";
      const key = normKey(task.number);
      if (!key) return "hidden";
      return subscribedKeys.value.has(key) ? "done" : "ready";
    }
    function clearRow(taskId, cid) {
      tables.value.forEach((table) => table?.clearRow(taskId, cid));
    }
    function sitePrefix(site) {
      const clean = String(site || "").trim();
      return clean ? `${clean} · ` : "";
    }
    async function refreshTasks() {
      if (refreshing.value) return;
      refreshing.value = true;
      try {
        const inflight = props.store.refreshTasks(false);
        t.info("正在刷新…");
        if (!await inflight) {
          t.warning(`任务读取失败：${props.store.error.value || "请稍后重试"}`);
        }
      } finally {
        refreshing.value = false;
      }
    }
    const refreshing = ref(false);
    async function verifyTask(id) {
      if (!await props.store.refreshTasks(false)) {
        pushBottomToast("warning", "下载队列读取失败，请稍后核对");
        return;
      }
      const row = props.store.queue.value.find((q) => q.taskId === id);
      if (row?.id) props.store.destination.value = { page: "downloads", id: row.id };
      else pushBottomToast("warning", "尚无对应队列记录，请检查下载器。未重新提交。");
    }
    async function onDownload(payload) {
      const target = pending.value.find((item) => String(item.id ?? "") === payload.taskId);
      if (target && shouldConfirmDuplicate(target)) {
        const ok = await confirm({
          type: "warn",
          title: "可能重复下载",
          content: duplicateConfirmMessage(String(target.number || ""), target.seen, target.downloaded) || `「${target.number || ""}」曾下载过。要再下一次吗？`,
          confirmText: "仍要下载",
          cancelText: "先不下"
        });
        if (!ok) {
          clearRow(payload.taskId, payload.cid);
          return;
        }
      }
      const res = await props.store.startDownload(payload.taskId, payload.site, payload.force, payload.cid);
      if (res.kind === "busy") return;
      if (!res.ok) {
        clearRow(payload.taskId, payload.cid);
        pushBottomToast("warning", res.kind === "unknown" ? "结果待核实，请先检查下载器" : `${sitePrefix(payload.site)}下载失败：${res.message || "请稍后重试"}`);
        return;
      }
      delete props.store.unverified.value[payload.taskId];
      pushBottomToast(
        res.data?.receipt === "syncing" ? "warning" : "success",
        res.data?.receipt === "syncing" ? res.message : `已提交下载：${sitePrefix(payload.site)}进度见「下载」页`
      );
      void props.store.refreshTasks(false);
    }
    function onDownloadTimeout(payload) {
      props.store.unverified.value[payload.taskId] = true;
      pushBottomToast("warning", `${sitePrefix(payload.site)}提交超时，请先核对下载状态`);
    }
    async function onCancel(payload) {
      const num = pending.value.filter((item) => String(item.id ?? "") === payload.taskId)[0]?.number || "";
      const res = await props.store.cancelTask(payload.taskId);
      if (res.kind === "busy") return;
      if (!res.ok) {
        t.warning("取消任务失败");
        t.info(res.message || "请稍后重试");
      } else {
        delete props.store.unverified.value[payload.taskId];
        t.warning("已取消任务");
        t.info(`${num ? num + " · " : ""}已从待确认里移除`);
        void props.store.refreshTasks(false);
      }
      tables.value.forEach((table) => table?.clearCanceling(payload.taskId));
    }
    async function onSubscribe(payload) {
      const task = pending.value.filter((item) => String(item.id ?? "") === payload.taskId)[0];
      const number = String(task?.number || "");
      if (!number) {
        t.warning("订阅失败");
        t.info("这条任务缺少番号");
      } else {
        t.info(`正在订阅 ${number} 并立刻搜索…`);
        const res = await props.store.subscribeAndSearch(number, "number", String(task?.actor || ""));
        if (res.kind === "busy") {
          tables.value.forEach((table) => table?.clearSubscribing(payload.taskId));
          return;
        }
        if (!res.ok) {
          t.warning("订阅失败");
          t.info(res.message || "请稍后重试");
        } else if (res.kind === "limited") {
          t.warning("订阅已创建");
          t.info(res.message || `${number} · 这次检查被限流，等下一次订阅检查`);
        } else if (res.kind === "partial") {
          t.warning("订阅已创建");
          t.info(res.message || `${number} · 但这次检查没跑成`);
        } else {
          t.success("订阅已创建并检查完成");
          t.info(`${number} · 有合格资源时会按规则自动下载`);
          void props.store.refreshTasks(true);
          emitRefreshSide();
        }
      }
      tables.value.forEach((table) => table?.clearSubscribing(payload.taskId));
    }
    function emitRefreshSide() {
      emit("refreshSide");
    }
    function onOpenMovie(payload) {
      emit("openMovie", payload);
    }
    watch(
      pending,
      (items) => {
        if (props.api) queueMissingThumbs(props.api, items);
      },
      { immediate: true }
    );
    let timer = null;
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
    function onVisibilityChange() {
      if (document.visibilityState === "visible") startPolling();
      else stopPolling();
    }
    onMounted(() => {
      void props.store.refreshTasks(true);
      if (document.visibilityState === "visible") startPolling();
      document.addEventListener("visibilitychange", onVisibilityChange);
    });
    onBeforeUnmount(() => {
      stopPolling();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    });
    return (_ctx, _cache) => {
      const _component_v_btn = _resolveComponent("v-btn");
      return _openBlock(), _createElementBlock("div", _hoisted_1, [
        _createElementVNode("div", _hoisted_2, [
          _cache[1] || (_cache[1] = _createElementVNode("div", { class: "avh-tasks__spacer" }, null, -1)),
          _createVNode(_component_v_btn, {
            variant: "outlined",
            size: "small",
            loading: refreshing.value,
            disabled: refreshing.value,
            onClick: refreshTasks
          }, {
            default: _withCtx(() => _cache[0] || (_cache[0] = [
              _createTextVNode("↻ 刷新任务")
            ])),
            _: 1
          }, 8, ["loading", "disabled"])
        ]),
        pending.value.length ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
          _createElementVNode("div", _hoisted_3, "待确认（" + _toDisplayString(pending.value.length) + "）", 1),
          (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(pending.value, (task, index) => {
            return _openBlock(), _createBlock(CandTable, {
              key: rowKey(task, index),
              class: _normalizeClass({ "avh-located": task.id && task.id === _ctx.store.destination.value.id }),
              ref_for: true,
              ref_key: "tables",
              ref: tables,
              task,
              uncertain: !!_ctx.store.unverified.value[String(task.id)] || _ctx.store.tasks.value.some((t2) => t2.id === task.id && t2.receipt === "unknown"),
              onVerify: ($event) => verifyTask(String(task.id)),
              "plugin-id": _ctx.pluginId,
              "subscribe-state": subscribeStateOf(task),
              cancelable: "",
              onDownload,
              onTimeout: onDownloadTimeout,
              onCancel,
              onSubscribe,
              onOpenMovie
            }, null, 8, ["class", "task", "uncertain", "onVerify", "plugin-id", "subscribe-state"]);
          }), 128))
        ], 64)) : (_openBlock(), _createBlock(EmptyState, {
          key: 1,
          text: "没有待确认的任务"
        }))
      ]);
    };
  }
});

const TasksView = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-2e27043e"]]);

export { TasksView as default };
