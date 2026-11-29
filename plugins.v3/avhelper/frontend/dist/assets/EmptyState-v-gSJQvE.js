import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {renderList:_renderList,Fragment:_Fragment,openBlock:_openBlock,createElementBlock:_createElementBlock,toDisplayString:_toDisplayString,createCommentVNode:_createCommentVNode,renderSlot:_renderSlot} = await importShared('vue');

const _hoisted_1 = { class: "avh-empty" };
const _hoisted_2 = {
  key: 0,
  class: "avh-empty__text"
};
const _hoisted_3 = {
  key: 1,
  class: "avh-empty__hint"
};
const _hoisted_4 = {
  key: 2,
  class: "avh-empty__slot"
};
const {computed} = await importShared('vue');

const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "EmptyState",
  props: {
    text: { default: "" },
    hint: { default: "" }
  },
  setup(__props) {
    const props = __props;
    const lines = computed(
      () => String(props.text || "").split(/<br\s*\/?>/i).map((line) => line.trim()).filter((line) => line !== "")
    );
    return (_ctx, _cache) => {
      return _openBlock(), _createElementBlock("div", _hoisted_1, [
        lines.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_2, [
          (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(lines.value, (line, index) => {
            return _openBlock(), _createElementBlock("div", { key: index }, _toDisplayString(line), 1);
          }), 128))
        ])) : _createCommentVNode("", true),
        _ctx.hint ? (_openBlock(), _createElementBlock("div", _hoisted_3, _toDisplayString(_ctx.hint), 1)) : _createCommentVNode("", true),
        _ctx.$slots.default ? (_openBlock(), _createElementBlock("div", _hoisted_4, [
          _renderSlot(_ctx.$slots, "default", {}, void 0, true)
        ])) : _createCommentVNode("", true)
      ]);
    };
  }
});

const EmptyState = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-3b10bce4"]]);

export { EmptyState as E };
