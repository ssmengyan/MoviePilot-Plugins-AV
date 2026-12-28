import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import PtSquareView from './PtSquareView-4C188q0G.js';
import { p as posterSites } from './ptSquareCache-Br2XFBlq.js';
import { C as CandTable } from './CandTable-oThDTOkb.js';
import { E as EmptyState } from './EmptyState-Bjwtkp8F.js';
import { E as ErrorState } from './ErrorState-BgZeG7NP.js';
import { a as queueThumb } from './common-C2AaNZCh.js';
import { p as pushBottomToast } from './bottomToast-C087uttk.js';
import { h as hostToast } from './usePluginApi-BrvGqySZ.js';
import { r as requestSettingsSection } from './settingsJump-CctRPjh8.js';
import { n as nowStr } from './storeTypes-BHZWATPw.js';
import { e as enterWithoutComposition } from './ime-SA9N_lJM.js';
import { s as shouldConfirmDuplicate, d as duplicateConfirmMessage } from './filmMemory-bAgBG8op.js';
import { u as useHostConfirm } from './useHostDialogs-BAe2sF63.js';
import { s as siteSearchResultKey } from './movieSiteSearch-DnlSHcPG.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {normalizeClass:_normalizeClass,createElementVNode:_createElementVNode,createTextVNode:_createTextVNode,resolveComponent:_resolveComponent,withCtx:_withCtx,createVNode:_createVNode,vShow:_vShow,withDirectives:_withDirectives,withKeys:_withKeys,toDisplayString:_toDisplayString,openBlock:_openBlock,createElementBlock:_createElementBlock,createCommentVNode:_createCommentVNode,withModifiers:_withModifiers,createBlock:_createBlock} = await importShared('vue');

const _hoisted_1 = { class: "avh-sitesearch" };
const _hoisted_2 = { class: "avh-sitesearch__modes" };
const _hoisted_3 = {
  class: "avh-tabs",
  role: "group",
  "aria-label": "搜索方式"
};
const _hoisted_4 = ["aria-pressed"];
const _hoisted_5 = ["aria-pressed"];
const _hoisted_6 = { class: "avh-sitesearch__toolbar" };
const _hoisted_7 = {
  key: 0,
  class: "avh-sitesearch__hint"
};
const _hoisted_8 = { class: "avh-sitesearch__range" };
const _hoisted_9 = ["title", "onKeydown"];
const {computed,nextTick,ref,watch} = await importShared('vue');
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "SiteSearchView",
  props: {
    store: {},
    pluginId: { default: "" },
    api: { default: null },
    toast: {},
    searchRequest: { default: null }
  },
  emits: ["switch", "refreshSide", "openMovie", "searchConsumed", "searchStarted"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const t = hostToast(props.toast);
    const posters = ref(true);
    const posterView = ref(null);
    const candTableRef = ref(null);
    const confirm = useHostConfirm();
    const keyword = ref("");
    const searching = ref(false);
    const searchedAt = ref("");
    const task = ref(null);
    const errorText = ref("");
    const retrying = ref(false);
    const resultKey = ref("");
    const movieContext = ref(null);
    let consumedRequest = null;
    function contextOf(target) {
      const ctx = movieContext.value;
      if (!ctx) return {};
      if (String(ctx.number).trim().toUpperCase() !== String(target).trim().toUpperCase()) return {};
      return { actor: ctx.actor, thumb: ctx.thumb };
    }
    const siteNames = computed(
      () => props.store.sites.value.map((item) => String(item?.name || "")).filter(Boolean)
    );
    const searchSites = computed(() => {
      const rule = props.store.rule.value;
      return posterSites(siteNames.value, rule.sites || [], rule.prefSites || []);
    });
    const picked = computed(() => {
      const names = siteNames.value;
      return (props.store.rule.value.sites || []).map(String).filter((name) => names.indexOf(name) >= 0);
    });
    function labelOf(name) {
      const hit = props.store.sites.value.filter((item) => item.name === name)[0];
      return String(hit?.adapterLabel || "");
    }
    const scopeText = computed(() => {
      if (!picked.value.length) return "全部站点";
      return picked.value.map((name) => {
        const label = labelOf(name);
        return label ? `${name}（${label}）` : name;
      }).join("、");
    });
    const cands = computed(() => Array.isArray(task.value?.cands) ? task.value?.cands || [] : []);
    const hasResult = computed(() => !!task.value && cands.value.length > 0);
    const emptyReason = computed(
      () => String(task.value?.reason || "").trim() || "没有找到候选资源，可重新搜索或调整搜索范围"
    );
    const searchLabel = computed(() => {
      if (searching.value) return "搜索中…";
      return task.value ? "重新搜索" : "搜索站点";
    });
    watch(task, async () => {
      candTableRef.value?.clearAllPending();
      await nextTick();
      candTableRef.value?.clearAllPending();
    });
    function clearPending() {
      candTableRef.value?.clearAllPending();
      void nextTick(() => candTableRef.value?.clearAllPending());
    }
    function onSearchEnter(event) {
      enterWithoutComposition(event, () => void doSearch(true));
    }
    async function doSearch(force = false) {
      const kw = keyword.value.trim();
      if (!kw) {
        t.warning("请先输入番号");
        return;
      }
      if (force && (!/\d/.test(kw) || /[\u3040-\u30ff\u3400-\u9fff]/.test(kw))) {
        posters.value = true;
        posterView.value?.searchFor(kw);
        return;
      }
      if (searching.value) return;
      emit("searchStarted", kw);
      const sites = picked.value.slice();
      const nextKey = siteSearchResultKey(kw, sites, props.store.rule.value);
      if (!force && task.value && !errorText.value && resultKey.value && resultKey.value === nextKey) {
        return;
      }
      searching.value = true;
      errorText.value = "";
      task.value = null;
      searchedAt.value = "";
      resultKey.value = "";
      try {
        const res = await props.store.searchKeyword(kw, sites, contextOf(kw));
        if (!res.ok) {
          errorText.value = res.message || "请稍后重试";
          t.warning(res.message || "搜索失败，请稍后重试");
          return;
        }
        const result = res.data || null;
        task.value = result;
        resultKey.value = nextKey;
        searchedAt.value = nowStr();
        if (result) props.store.upsertTask(result);
        const count = Array.isArray(result?.cands) ? (result?.cands || []).length : 0;
        if (count) {
          t.success(`搜到 ${count} 个候选`);
          t.info(`${kw} · 选一个点「下载」`);
        } else {
          t.warning("没有候选");
          t.info(result && result.reason || "换个关键词或站点再试");
        }
        if (result?.number && props.api) queueThumb(props.api, result.number);
        void props.store.refreshTasks(false);
        emit("refreshSide");
      } catch (err) {
        errorText.value = errorTextOf(err);
        t.warning(`搜索失败：${errorText.value}`);
      } finally {
        searching.value = false;
        clearPending();
      }
    }
    function errorTextOf(err) {
      const payload = err?.payload;
      const message = String(payload?.message || err?.message || err || "").trim();
      return message || "请稍后重试";
    }
    function consumeRequest() {
      const request = props.searchRequest;
      if (!request || searching.value) return;
      if (request === consumedRequest) return;
      const target = String(request.number || "").trim();
      if (!target) return;
      consumedRequest = request;
      emit("searchConsumed", request);
      posters.value = false;
      keyword.value = target;
      movieContext.value = {
        number: target,
        actor: String(request.actor || ""),
        thumb: String(request.thumb || "")
      };
      if (request.prefillOnly) {
        task.value = null;
        errorText.value = searchedAt.value = resultKey.value = "";
        return;
      }
      void doSearch(false);
    }
    watch(
      [() => props.searchRequest, searching],
      () => {
        if (searching.value) return;
        consumeRequest();
      },
      { immediate: true, flush: "post" }
    );
    async function retry() {
      retrying.value = true;
      try {
        await doSearch(true);
      } finally {
        retrying.value = false;
      }
    }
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
      const target = task.value;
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
      const site = String(payload.site || "").trim();
      clearRow(payload.taskId, payload.cid);
      if (!res.ok) {
        pushBottomToast("warning", res.kind === "unknown" ? "结果待核实，请先检查下载器" : `${site ? site + " · " : ""}下载失败：${res.message || "请稍后重试"}`);
        return;
      }
      if (task.value?.id === payload.taskId) task.value = { ...task.value, state: "pushed" };
      delete props.store.unverified.value[payload.taskId];
      pushBottomToast(
        res.data?.receipt === "syncing" ? "warning" : "success",
        res.data?.receipt === "syncing" ? res.message : `已提交下载：${site ? site + " · " : ""}进度见「下载」页`
      );
      void props.store.refreshTasks(false);
    }
    function clearRow(taskId, cid) {
      candTableRef.value?.clearRow(taskId, cid);
    }
    function onDownloadTimeout(payload) {
      const site = String(payload?.site || "").trim();
      props.store.unverified.value[payload.taskId] = true;
      pushBottomToast("warning", `${site ? site + " · " : ""}提交超时，请先核对下载状态`);
    }
    function onOpenMovie(payload) {
      emit("openMovie", payload);
    }
    function changeScope() {
      requestSettingsSection("sites");
      emit("switch");
    }
    function onScopeClick() {
      changeScope();
    }
    return (_ctx, _cache) => {
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_text_field = _resolveComponent("v-text-field");
      const _component_v_progress_linear = _resolveComponent("v-progress-linear");
      return _openBlock(), _createElementBlock("div", _hoisted_1, [
        _createElementVNode("div", _hoisted_2, [
          _createElementVNode("div", _hoisted_3, [
            _createElementVNode("button", {
              type: "button",
              class: _normalizeClass({ "avh-tabs__on": posters.value }),
              "aria-pressed": posters.value,
              onClick: _cache[0] || (_cache[0] = ($event) => posters.value = true)
            }, "海报搜索", 10, _hoisted_4),
            _createElementVNode("button", {
              type: "button",
              class: _normalizeClass({ "avh-tabs__on": !posters.value }),
              "aria-pressed": !posters.value,
              onClick: _cache[1] || (_cache[1] = ($event) => posters.value = false)
            }, "单片选种", 10, _hoisted_5)
          ]),
          _createVNode(_component_v_btn, {
            variant: "text",
            size: "small",
            "prepend-icon": "mdi-cog-outline",
            onClick: changeScope
          }, {
            default: _withCtx(() => _cache[7] || (_cache[7] = [
              _createTextVNode("改范围")
            ])),
            _: 1
          })
        ]),
        _withDirectives(_createVNode(PtSquareView, {
          ref_key: "posterView",
          ref: posterView,
          store: _ctx.store,
          api: _ctx.api,
          toast: _ctx.toast,
          "plugin-id": _ctx.pluginId,
          "search-sites": searchSites.value,
          onOpenMovie,
          onSearchStarted: _cache[2] || (_cache[2] = ($event) => emit("searchStarted", $event)),
          onRefreshSide: _cache[3] || (_cache[3] = ($event) => emit("refreshSide"))
        }, null, 8, ["store", "api", "toast", "plugin-id", "search-sites"]), [
          [_vShow, posters.value]
        ]),
        _withDirectives(_createElementVNode("div", null, [
          _createElementVNode("div", _hoisted_6, [
            _createVNode(_component_v_text_field, {
              modelValue: keyword.value,
              "onUpdate:modelValue": _cache[4] || (_cache[4] = ($event) => keyword.value = $event),
              class: "avh-sitesearch__input",
              placeholder: "输入番号，如 MIDV-946",
              "aria-label": "单片选种番号",
              autocomplete: "off",
              density: "compact",
              variant: "outlined",
              "hide-details": "",
              disabled: searching.value,
              onKeydown: _withKeys(onSearchEnter, ["enter"])
            }, null, 8, ["modelValue", "disabled"]),
            _createVNode(_component_v_btn, {
              color: "primary",
              variant: "flat",
              loading: searching.value,
              disabled: searching.value,
              "prepend-icon": "mdi-magnify",
              onClick: _cache[5] || (_cache[5] = ($event) => doSearch(true))
            }, {
              default: _withCtx(() => [
                _createTextVNode(_toDisplayString(searchLabel.value), 1)
              ]),
              _: 1
            }, 8, ["loading", "disabled"]),
            _cache[8] || (_cache[8] = _createElementVNode("div", { class: "avh-sitesearch__spacer" }, null, -1)),
            searchedAt.value ? (_openBlock(), _createElementBlock("span", _hoisted_7, "上次搜索 " + _toDisplayString(searchedAt.value), 1)) : _createCommentVNode("", true)
          ]),
          _createElementVNode("div", _hoisted_8, [
            _cache[9] || (_cache[9] = _createElementVNode("div", { class: "avh-sitesearch__label" }, "搜索范围", -1)),
            _createElementVNode("div", {
              class: "avh-sitesearch__scope",
              title: scopeText.value,
              role: "button",
              tabindex: "0",
              "aria-label": "修改站点搜索范围",
              onClick: onScopeClick,
              onKeydown: [
                _withKeys(_withModifiers(onScopeClick, ["prevent"]), ["enter"]),
                _withKeys(_withModifiers(onScopeClick, ["prevent"]), ["space"])
              ]
            }, _toDisplayString(scopeText.value), 41, _hoisted_9)
          ]),
          searching.value ? (_openBlock(), _createBlock(_component_v_progress_linear, {
            key: 0,
            indeterminate: "",
            color: "primary",
            class: "mb-4"
          })) : _createCommentVNode("", true),
          errorText.value ? (_openBlock(), _createBlock(ErrorState, {
            key: 1,
            message: `站点搜索失败：${errorText.value}`,
            retrying: retrying.value,
            onRetry: retry
          }, null, 8, ["message", "retrying"])) : hasResult.value && task.value ? (_openBlock(), _createBlock(CandTable, {
            key: 2,
            ref_key: "candTableRef",
            ref: candTableRef,
            task: task.value,
            uncertain: !!_ctx.store.unverified.value[String(task.value.id)] || _ctx.store.tasks.value.some((t2) => t2.id === task.value?.id && t2.receipt === "unknown"),
            onVerify: _cache[6] || (_cache[6] = ($event) => verifyTask(String(task.value.id))),
            "plugin-id": _ctx.pluginId,
            onDownload,
            onTimeout: onDownloadTimeout,
            onOpenMovie
          }, null, 8, ["task", "uncertain", "plugin-id"])) : !searching.value && task.value ? (_openBlock(), _createBlock(EmptyState, {
            key: 3,
            text: emptyReason.value
          }, null, 8, ["text"])) : !searching.value ? (_openBlock(), _createBlock(EmptyState, {
            key: 4,
            text: "输入番号后按规则搜索候选版本",
            hint: "搜索演员或片名请使用「海报搜索」"
          })) : _createCommentVNode("", true)
        ], 512), [
          [_vShow, !posters.value]
        ])
      ]);
    };
  }
});

const SiteSearchView = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-336f4ce0"]]);

export { SiteSearchView as default };
