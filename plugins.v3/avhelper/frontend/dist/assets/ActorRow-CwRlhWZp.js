import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { a as accessibleLabel } from './a11y-e1dxR9Vy.js';
import { s as splitActorName } from './actorName-Dwo9_xIK.js';
import { T as Thumb } from './Thumb-CEMrOs3I.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {openBlock:_openBlock,createElementBlock:_createElementBlock,createCommentVNode:_createCommentVNode,createVNode:_createVNode,toDisplayString:_toDisplayString,createElementVNode:_createElementVNode,normalizeClass:_normalizeClass,withModifiers:_withModifiers,withKeys:_withKeys} = await importShared('vue');

const _hoisted_1 = ["title", "aria-label", "aria-disabled", "onKeydown"];
const _hoisted_2 = {
  key: 0,
  class: "avh-actor__star"
};
const _hoisted_3 = {
  key: 1,
  class: "avh-actor__sub"
};
const _hoisted_4 = { class: "avh-actor__nm" };
const _hoisted_5 = { class: "avh-actor__zh" };
const _hoisted_6 = {
  key: 2,
  class: "avh-actor__alias"
};
const _hoisted_7 = {
  key: 3,
  class: "avh-actor__tag"
};
const {computed} = await importShared('vue');
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "ActorRow",
  props: {
    name: {},
    zh: { default: "" },
    alias: { default: "" },
    avatar: { default: "" },
    pluginId: { default: "" },
    favorited: { type: Boolean, default: false },
    subscribed: { type: Boolean, default: false },
    picker: { type: Boolean, default: false },
    adding: { type: Boolean, default: false }
  },
  emits: ["select", "add"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const names = computed(() => splitActorName(props.name, props.zh));
    const actorLabel = computed(
      () => accessibleLabel(props.picker ? "收藏演员" : "查看演员作品", names.value.primary)
    );
    function onSelect() {
      if (props.picker && props.favorited) return;
      if (props.picker) {
        emit("add", props.name);
        return;
      }
      emit("select", props.name);
    }
    return (_ctx, _cache) => {
      return _openBlock(), _createElementBlock("div", {
        class: _normalizeClass(["avh-actor", { "avh-actor--picker": _ctx.picker, "avh-actor--faved": _ctx.picker && _ctx.favorited }]),
        title: _ctx.name,
        role: "button",
        tabindex: "0",
        "aria-label": actorLabel.value,
        "aria-disabled": _ctx.picker && _ctx.favorited ? "true" : void 0,
        onClick: onSelect,
        onKeydown: [
          _withKeys(_withModifiers(onSelect, ["prevent"]), ["enter"]),
          _withKeys(_withModifiers(onSelect, ["prevent"]), ["space"])
        ]
      }, [
        !_ctx.picker && _ctx.favorited ? (_openBlock(), _createElementBlock("div", _hoisted_2, "⭐")) : _createCommentVNode("", true),
        !_ctx.picker && _ctx.subscribed ? (_openBlock(), _createElementBlock("div", _hoisted_3, "已订阅")) : _createCommentVNode("", true),
        _createVNode(Thumb, {
          class: "avh-actor__av",
          variant: "av",
          src: _ctx.avatar,
          alt: _ctx.name,
          "plugin-id": _ctx.pluginId
        }, null, 8, ["src", "alt", "plugin-id"]),
        _createElementVNode("div", _hoisted_4, _toDisplayString(names.value.primary), 1),
        _createElementVNode("div", _hoisted_5, _toDisplayString(names.value.secondary), 1),
        _ctx.alias ? (_openBlock(), _createElementBlock("div", _hoisted_6, _toDisplayString(_ctx.alias), 1)) : _createCommentVNode("", true),
        _ctx.picker ? (_openBlock(), _createElementBlock("div", _hoisted_7, [
          _createElementVNode("span", {
            class: _normalizeClass(["avh-tag", _ctx.favorited ? "avh-tag--on" : ""])
          }, _toDisplayString(_ctx.favorited ? "✓ 已收藏" : "➕ 收藏"), 3)
        ])) : _createCommentVNode("", true)
      ], 42, _hoisted_1);
    };
  }
});

const ActorRow = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-80f2c6f6"]]);

export { ActorRow as A };
