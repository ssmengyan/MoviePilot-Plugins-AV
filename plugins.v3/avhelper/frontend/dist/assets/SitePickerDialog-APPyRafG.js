import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {resolveComponent:_resolveComponent,createVNode:_createVNode,createTextVNode:_createTextVNode,withCtx:_withCtx,toDisplayString:_toDisplayString,createElementVNode:_createElementVNode,renderList:_renderList,Fragment:_Fragment,openBlock:_openBlock,createElementBlock:_createElementBlock,createCommentVNode:_createCommentVNode,createBlock:_createBlock} = await importShared('vue');

const _hoisted_1 = { class: "d-flex flex-wrap align-center mb-2" };
const _hoisted_2 = { class: "text-caption text-medium-emphasis" };
const _hoisted_3 = { class: "avh-picker-option" };
const _hoisted_4 = {
  key: 0,
  class: "text-caption text-medium-emphasis"
};
const _hoisted_5 = {
  key: 0,
  class: "text-caption text-medium-emphasis pa-2"
};
const {computed,ref,watch} = await importShared('vue');

const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "SitePickerDialog",
  props: {
    modelValue: { type: Boolean },
    options: {},
    selected: {},
    hint: {}
  },
  emits: ["update:modelValue", "confirm"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const query = ref("");
    const draft = ref([]);
    const filtered = computed(() => {
      const keyword = (query.value ?? "").trim().toLowerCase();
      return props.options.filter(
        (site) => `${site.name} ${site.description ?? ""} ${site.searchText ?? ""}`.toLowerCase().includes(keyword)
      );
    });
    watch(() => props.modelValue, (open) => {
      if (open) {
        query.value = "";
        draft.value = [...props.selected];
      }
    });
    function selectVisible() {
      draft.value = [.../* @__PURE__ */ new Set([...draft.value, ...filtered.value.map((site) => site.id)])];
    }
    function clearVisible() {
      const ids = new Set(filtered.value.map((site) => site.id));
      draft.value = draft.value.filter((id) => !ids.has(id));
    }
    function confirm() {
      const order = new Map(props.options.map((site, index) => [site.id, index]));
      emit("confirm", [...draft.value].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)));
      emit("update:modelValue", false);
    }
    return (_ctx, _cache) => {
      const _component_v_icon = _resolveComponent("v-icon");
      const _component_v_card_title = _resolveComponent("v-card-title");
      const _component_v_card_subtitle = _resolveComponent("v-card-subtitle");
      const _component_v_text_field = _resolveComponent("v-text-field");
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_spacer = _resolveComponent("v-spacer");
      const _component_v_divider = _resolveComponent("v-divider");
      const _component_v_checkbox = _resolveComponent("v-checkbox");
      const _component_v_card_text = _resolveComponent("v-card-text");
      const _component_v_card_actions = _resolveComponent("v-card-actions");
      const _component_v_card = _resolveComponent("v-card");
      const _component_v_dialog = _resolveComponent("v-dialog");
      return _openBlock(), _createBlock(_component_v_dialog, {
        "model-value": _ctx.modelValue,
        "max-width": "640",
        scrollable: "",
        attach: "body",
        class: "avh-dialog",
        transition: "avh-dialog",
        "onUpdate:modelValue": _cache[3] || (_cache[3] = ($event) => emit("update:modelValue", $event))
      }, {
        default: _withCtx(() => [
          _createVNode(_component_v_card, null, {
            default: _withCtx(() => [
              _createVNode(_component_v_card_title, { class: "d-flex align-center" }, {
                default: _withCtx(() => [
                  _createVNode(_component_v_icon, {
                    icon: "mdi-checkbox-multiple-marked-outline",
                    color: "primary",
                    class: "me-2"
                  }),
                  _cache[4] || (_cache[4] = _createTextVNode(" 选择站点 "))
                ]),
                _: 1
              }),
              _createVNode(_component_v_card_subtitle, { class: "text-wrap mb-3" }, {
                default: _withCtx(() => [
                  _createTextVNode(_toDisplayString(_ctx.hint), 1)
                ]),
                _: 1
              }),
              _createVNode(_component_v_card_text, null, {
                default: _withCtx(() => [
                  _createVNode(_component_v_text_field, {
                    modelValue: query.value,
                    "onUpdate:modelValue": _cache[0] || (_cache[0] = ($event) => query.value = $event),
                    label: "按名字筛选",
                    "mobile-layout": false,
                    "prepend-inner-icon": "mdi-magnify",
                    variant: "outlined",
                    density: "compact",
                    clearable: "",
                    "hide-details": "",
                    class: "mb-3"
                  }, null, 8, ["modelValue"]),
                  _createElementVNode("div", _hoisted_1, [
                    _createVNode(_component_v_btn, {
                      size: "small",
                      color: "primary",
                      variant: "text",
                      onClick: selectVisible
                    }, {
                      default: _withCtx(() => _cache[5] || (_cache[5] = [
                        _createTextVNode("全选当前")
                      ])),
                      _: 1
                    }),
                    _createVNode(_component_v_btn, {
                      size: "small",
                      variant: "text",
                      onClick: clearVisible
                    }, {
                      default: _withCtx(() => _cache[6] || (_cache[6] = [
                        _createTextVNode("清空当前")
                      ])),
                      _: 1
                    }),
                    _createVNode(_component_v_spacer),
                    _createElementVNode("span", _hoisted_2, "已选 " + _toDisplayString(draft.value.length), 1)
                  ]),
                  _createVNode(_component_v_divider, { class: "mb-1" }),
                  (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(filtered.value, (site) => {
                    return _openBlock(), _createBlock(_component_v_checkbox, {
                      key: site.id,
                      modelValue: draft.value,
                      "onUpdate:modelValue": _cache[1] || (_cache[1] = ($event) => draft.value = $event),
                      value: site.id,
                      density: "compact",
                      "hide-details": "",
                      color: "primary"
                    }, {
                      label: _withCtx(() => [
                        _createElementVNode("span", _hoisted_3, [
                          _createTextVNode(_toDisplayString(site.name) + " ", 1),
                          site.description ? (_openBlock(), _createElementBlock("span", _hoisted_4, _toDisplayString(site.description), 1)) : _createCommentVNode("", true)
                        ])
                      ]),
                      _: 2
                    }, 1032, ["modelValue", "value"]);
                  }), 128)),
                  !filtered.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_5, "没有匹配的站点。")) : _createCommentVNode("", true)
                ]),
                _: 1
              }),
              _createVNode(_component_v_card_actions, null, {
                default: _withCtx(() => [
                  _createVNode(_component_v_spacer),
                  _createVNode(_component_v_btn, {
                    variant: "text",
                    onClick: _cache[2] || (_cache[2] = ($event) => emit("update:modelValue", false))
                  }, {
                    default: _withCtx(() => _cache[7] || (_cache[7] = [
                      _createTextVNode("取消")
                    ])),
                    _: 1
                  }),
                  _createVNode(_component_v_btn, {
                    color: "primary",
                    variant: "flat",
                    onClick: confirm
                  }, {
                    default: _withCtx(() => _cache[8] || (_cache[8] = [
                      _createTextVNode("确定")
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
      }, 8, ["model-value"]);
    };
  }
});

const SitePickerDialog = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-53b2f82b"]]);

export { SitePickerDialog as S };
