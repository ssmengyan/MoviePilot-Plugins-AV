import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {resolveComponent:_resolveComponent,createVNode:_createVNode,createTextVNode:_createTextVNode,withCtx:_withCtx,toDisplayString:_toDisplayString,createElementVNode:_createElementVNode,openBlock:_openBlock,createBlock:_createBlock,createCommentVNode:_createCommentVNode,createElementBlock:_createElementBlock} = await importShared('vue');

const _hoisted_1 = { class: "text-body-2 font-weight-medium" };
const _hoisted_2 = { class: "text-body-2 font-weight-medium" };
const _hoisted_3 = { class: "text-body-2" };
const _hoisted_4 = { class: "text-body-2" };
const _hoisted_5 = {
  key: 0,
  class: "text-caption text-medium-emphasis"
};
const _hoisted_6 = { class: "text-body-2" };
const _hoisted_7 = {
  key: 0,
  class: "text-caption text-medium-emphasis"
};
const _hoisted_8 = { class: "text-caption text-medium-emphasis mb-2" };
const {computed} = await importShared('vue');

const DASH = "—";
const DEFAULT_DATA_ROOT = "/config/plugins/AVHelper";
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "AboutPanel",
  props: {
    version: {},
    pluginId: {},
    sourcePluginId: {},
    config: { default: null }
  },
  setup(__props) {
    const props = __props;
    const dataRoot = computed(() => {
      const text = String(props.config?.data_root || "").trim();
      return { value: text || DEFAULT_DATA_ROOT, fallback: !text };
    });
    const javdbBin = computed(() => {
      const text = String(props.config?.javdb_bin || "").trim();
      return { value: text || `${dataRoot.value.value}/bin/javdb`, fallback: !text };
    });
    return (_ctx, _cache) => {
      const _component_v_icon = _resolveComponent("v-icon");
      const _component_v_card_title = _resolveComponent("v-card-title");
      const _component_v_card_subtitle = _resolveComponent("v-card-subtitle");
      const _component_v_card_item = _resolveComponent("v-card-item");
      const _component_v_list_item_title = _resolveComponent("v-list-item-title");
      const _component_v_list_item = _resolveComponent("v-list-item");
      const _component_v_list = _resolveComponent("v-list");
      const _component_v_divider = _resolveComponent("v-divider");
      const _component_v_card_text = _resolveComponent("v-card-text");
      const _component_v_card = _resolveComponent("v-card");
      return _openBlock(), _createBlock(_component_v_card, {
        variant: "tonal",
        class: "avh-panel"
      }, {
        default: _withCtx(() => [
          _createVNode(_component_v_card_item, null, {
            prepend: _withCtx(() => [
              _createVNode(_component_v_icon, {
                icon: "mdi-information-outline",
                color: "primary"
              })
            ]),
            default: _withCtx(() => [
              _createVNode(_component_v_card_title, null, {
                default: _withCtx(() => _cache[0] || (_cache[0] = [
                  _createTextVNode("关于")
                ])),
                _: 1
              }),
              _createVNode(_component_v_card_subtitle, null, {
                default: _withCtx(() => _cache[1] || (_cache[1] = [
                  _createTextVNode("AVHelper · Vue 联邦渲染模式")
                ])),
                _: 1
              })
            ]),
            _: 1
          }),
          _createVNode(_component_v_card_text, null, {
            default: _withCtx(() => [
              _createVNode(_component_v_list, {
                density: "compact",
                class: "pa-0"
              }, {
                default: _withCtx(() => [
                  _createVNode(_component_v_list_item, { class: "px-0" }, {
                    append: _withCtx(() => [
                      _createElementVNode("span", _hoisted_1, _toDisplayString(props.version || DASH), 1)
                    ]),
                    default: _withCtx(() => [
                      _createVNode(_component_v_list_item_title, { class: "text-body-2" }, {
                        default: _withCtx(() => _cache[2] || (_cache[2] = [
                          _createTextVNode("版本号")
                        ])),
                        _: 1
                      })
                    ]),
                    _: 1
                  }),
                  _createVNode(_component_v_list_item, { class: "px-0" }, {
                    append: _withCtx(() => [
                      _createElementVNode("span", _hoisted_2, _toDisplayString(props.pluginId || DASH), 1)
                    ]),
                    default: _withCtx(() => [
                      _createVNode(_component_v_list_item_title, { class: "text-body-2" }, {
                        default: _withCtx(() => _cache[3] || (_cache[3] = [
                          _createTextVNode("插件 ID")
                        ])),
                        _: 1
                      })
                    ]),
                    _: 1
                  }),
                  props.sourcePluginId ? (_openBlock(), _createBlock(_component_v_list_item, {
                    key: 0,
                    class: "px-0"
                  }, {
                    append: _withCtx(() => [
                      _createElementVNode("span", _hoisted_3, _toDisplayString(props.sourcePluginId), 1)
                    ]),
                    default: _withCtx(() => [
                      _createVNode(_component_v_list_item_title, { class: "text-body-2" }, {
                        default: _withCtx(() => _cache[4] || (_cache[4] = [
                          _createTextVNode("源插件 ID（分身）")
                        ])),
                        _: 1
                      })
                    ]),
                    _: 1
                  })) : _createCommentVNode("", true),
                  _createVNode(_component_v_list_item, { class: "px-0" }, {
                    append: _withCtx(() => [
                      _createElementVNode("span", _hoisted_4, [
                        _createElementVNode("code", null, _toDisplayString(dataRoot.value.value), 1),
                        dataRoot.value.fallback ? (_openBlock(), _createElementBlock("span", _hoisted_5, "（默认）")) : _createCommentVNode("", true)
                      ])
                    ]),
                    default: _withCtx(() => [
                      _createVNode(_component_v_list_item_title, { class: "text-body-2" }, {
                        default: _withCtx(() => _cache[5] || (_cache[5] = [
                          _createTextVNode("数据根")
                        ])),
                        _: 1
                      })
                    ]),
                    _: 1
                  }),
                  _createVNode(_component_v_list_item, { class: "px-0" }, {
                    append: _withCtx(() => [
                      _createElementVNode("span", _hoisted_6, [
                        _createElementVNode("code", null, _toDisplayString(javdbBin.value.value), 1),
                        javdbBin.value.fallback ? (_openBlock(), _createElementBlock("span", _hoisted_7, "（自动下载 / 自动查找）")) : _createCommentVNode("", true)
                      ])
                    ]),
                    default: _withCtx(() => [
                      _createVNode(_component_v_list_item_title, { class: "text-body-2" }, {
                        default: _withCtx(() => _cache[6] || (_cache[6] = [
                          _createTextVNode("javdb 二进制")
                        ])),
                        _: 1
                      })
                    ]),
                    _: 1
                  })
                ]),
                _: 1
              }),
              _createVNode(_component_v_divider, { class: "my-3" }),
              _createElementVNode("p", _hoisted_8, [
                _cache[7] || (_cache[7] = _createTextVNode(" 数据根里 SQLite 落在 ")),
                _createElementVNode("code", null, _toDisplayString(dataRoot.value.value) + "/meta/avhelper.db", 1),
                _cache[8] || (_cache[8] = _createTextVNode("， 图片与 JSON 缓存同根。 "))
              ]),
              _cache[9] || (_cache[9] = _createElementVNode("p", { class: "text-caption text-medium-emphasis mb-0" }, [
                _createTextVNode(" 版本号来自 "),
                _createElementVNode("code", null, "plugin/page/<id>"),
                _createTextVNode(" 的 "),
                _createElementVNode("code", null, "plugin_version"),
                _createTextVNode("，取不到显示 "),
                _createElementVNode("code", null, "—"),
                _createTextVNode("。 ")
              ], -1))
            ]),
            _: 1
          })
        ]),
        _: 1
      });
    };
  }
});

const AboutPanel = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-fe2ef71e"]]);

export { AboutPanel as default };
