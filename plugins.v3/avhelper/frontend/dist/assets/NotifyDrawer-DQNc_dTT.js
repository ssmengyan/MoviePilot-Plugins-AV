import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { E as EmptyState } from './EmptyState-Bjwtkp8F.js';
import { T as Thumb } from './Thumb-DdV57qYO.js';
import { u as useEscLayer } from './useEscLayer-DCD9d3z2.js';
import { u as useHostConfirm } from './useHostDialogs-BAe2sF63.js';
import { m as markNoticesSeen } from './noticesSeen-CXMnD16x.js';
import { s as shortTime } from './storeTypes-BHZWATPw.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {createElementVNode:_createElementVNode,createTextVNode:_createTextVNode,resolveComponent:_resolveComponent,withCtx:_withCtx,createVNode:_createVNode,renderList:_renderList,Fragment:_Fragment,openBlock:_openBlock,createElementBlock:_createElementBlock,toDisplayString:_toDisplayString,createCommentVNode:_createCommentVNode,createBlock:_createBlock,normalizeClass:_normalizeClass} = await importShared('vue');

const _hoisted_1 = { class: "avh-notify__head" };
const _hoisted_2 = { class: "avh-notify__bub" };
const _hoisted_3 = { class: "avh-notify__h" };
const _hoisted_4 = {
  key: 0,
  class: "avh-notify__ttl"
};
const _hoisted_5 = { class: "avh-notify__b" };
const _hoisted_6 = {
  key: 2,
  class: "avh-notify__meta"
};
const _hoisted_7 = { class: "avh-notify__f" };
const {computed,nextTick,ref,watch} = await importShared('vue');
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "NotifyDrawer",
  props: {
    open: { type: Boolean, default: false },
    notices: { default: () => [] },
    pluginId: { default: "" },
    clearing: { type: Boolean, default: false }
  },
  emits: ["locate", "close", "clear"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const confirm = useHostConfirm();
    const bodyEl = ref(null);
    function kindOf(item) {
      if (item.kind === "ok") return "ok";
      if (item.kind === "warn") return "warn";
      return "";
    }
    function headText(item) {
      return `MoviePilot · ${item.type || "系统消息"}`;
    }
    const confirming = ref(false);
    async function askClear() {
      if (props.clearing || confirming.value) return;
      confirming.value = true;
      try {
        const ok = await confirm({
          type: "warn",
          title: "清空通知",
          content: `将清空全部 ${props.notices.length} 条通知，且无法恢复。确认继续？`,
          confirmText: "清空",
          cancelText: "取消"
        });
        if (!ok) return;
        emit("clear");
      } finally {
        confirming.value = false;
      }
    }
    useEscLayer(() => props.open, () => {
      if (confirming.value) return "pass";
      emit("close");
      return "consume";
    });
    watch(
      () => props.open,
      (value) => {
        if (!value) return;
        markNoticesSeen(props.notices);
        void nextTick(() => {
          if (bodyEl.value) bodyEl.value.scrollTop = 0;
        });
      },
      { immediate: true }
    );
    watch(
      () => props.notices,
      (list) => {
        if (props.open) markNoticesSeen(list);
      }
    );
    function action(target = "") {
      if (target === "settings:general") return "修复登录";
      if (/^tasks:[\w.-]+$/.test(target)) return "查看任务";
      if (/^downloads:[\w.-]+$/.test(target)) return "查看下载";
      return "";
    }
    const rows = computed(
      () => (props.notices || []).map((item, index) => ({
        key: `${item.time || ""}#${index}`,
        item,
        kind: kindOf(item),
        head: headText(item),
        time: shortTime(item.time)
      }))
    );
    return (_ctx, _cache) => {
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_navigation_drawer = _resolveComponent("v-navigation-drawer");
      return _openBlock(), _createBlock(_component_v_navigation_drawer, {
        "model-value": _ctx.open,
        location: "right",
        absolute: "",
        temporary: "",
        "disable-resize-watcher": "",
        width: 470,
        class: "avh-notify",
        "onUpdate:modelValue": _cache[1] || (_cache[1] = (value) => {
          if (!value) emit("close");
        })
      }, {
        default: _withCtx(() => [
          _createElementVNode("div", _hoisted_1, [
            _cache[4] || (_cache[4] = _createElementVNode("b", { class: "avh-notify__title" }, "🔔 通知", -1)),
            _cache[5] || (_cache[5] = _createElementVNode("div", { class: "avh-notify__spacer" }, null, -1)),
            _createVNode(_component_v_btn, {
              variant: "outlined",
              size: "small",
              disabled: !rows.value.length,
              loading: _ctx.clearing,
              onClick: askClear
            }, {
              default: _withCtx(() => _cache[2] || (_cache[2] = [
                _createTextVNode("清空")
              ])),
              _: 1
            }, 8, ["disabled", "loading"]),
            _createVNode(_component_v_btn, {
              variant: "outlined",
              size: "small",
              onClick: _cache[0] || (_cache[0] = ($event) => emit("close"))
            }, {
              default: _withCtx(() => _cache[3] || (_cache[3] = [
                _createTextVNode("关闭")
              ])),
              _: 1
            })
          ]),
          _createElementVNode("div", {
            ref_key: "bodyEl",
            ref: bodyEl,
            class: "avh-notify__body"
          }, [
            rows.value.length ? (_openBlock(true), _createElementBlock(_Fragment, { key: 0 }, _renderList(rows.value, (row) => {
              return _openBlock(), _createElementBlock("div", {
                key: row.key,
                class: _normalizeClass(["avh-notify__msg", row.kind ? `avh-notify__msg--${row.kind}` : ""])
              }, [
                _cache[6] || (_cache[6] = _createElementVNode("div", { class: "avh-notify__ico" }, "🤖", -1)),
                _createElementVNode("div", _hoisted_2, [
                  _createElementVNode("div", _hoisted_3, _toDisplayString(row.head), 1),
                  row.item.title ? (_openBlock(), _createElementBlock("div", _hoisted_4, _toDisplayString(row.item.title), 1)) : _createCommentVNode("", true),
                  _createElementVNode("div", _hoisted_5, _toDisplayString(row.item.body || ""), 1),
                  action(row.item.target) ? (_openBlock(), _createBlock(_component_v_btn, {
                    key: 1,
                    variant: "tonal",
                    size: "small",
                    color: "primary",
                    class: "my-2",
                    onClick: ($event) => emit("locate", row.item.target || "")
                  }, {
                    default: _withCtx(() => [
                      _createTextVNode(_toDisplayString(action(row.item.target)), 1)
                    ]),
                    _: 2
                  }, 1032, ["onClick"])) : _createCommentVNode("", true),
                  row.item.meta ? (_openBlock(), _createElementBlock("div", _hoisted_6, _toDisplayString(row.item.meta), 1)) : _createCommentVNode("", true),
                  row.item.image ? (_openBlock(), _createBlock(Thumb, {
                    key: 3,
                    class: "avh-notify__img",
                    variant: "plain",
                    src: row.item.image,
                    alt: "主图加载失败",
                    "plugin-id": _ctx.pluginId,
                    lazy: false
                  }, null, 8, ["src", "plugin-id"])) : _createCommentVNode("", true),
                  _createElementVNode("div", _hoisted_7, _toDisplayString(row.time), 1)
                ])
              ], 2);
            }), 128)) : (_openBlock(), _createBlock(EmptyState, {
              key: 1,
              text: "暂无通知"
            }))
          ], 512)
        ]),
        _: 1
      }, 8, ["model-value"]);
    };
  }
});

const NotifyDrawer = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-6884826a"]]);

export { NotifyDrawer as default };
