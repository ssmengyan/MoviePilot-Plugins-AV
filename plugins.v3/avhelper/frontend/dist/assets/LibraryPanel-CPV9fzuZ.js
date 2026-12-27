import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { l as libraryFilterTerms, s as str, i as toggleLibraryFilter } from './settingsModel-BUB-XNSq.js';
import { h as hostToast, u as unwrap, e as errorText } from './usePluginApi-BrvGqySZ.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {resolveComponent:_resolveComponent,createVNode:_createVNode,createTextVNode:_createTextVNode,withCtx:_withCtx,toDisplayString:_toDisplayString,openBlock:_openBlock,createBlock:_createBlock,createCommentVNode:_createCommentVNode,createElementVNode:_createElementVNode,renderList:_renderList,Fragment:_Fragment,createElementBlock:_createElementBlock,unref:_unref,normalizeClass:_normalizeClass} = await importShared('vue');

const _hoisted_1 = { class: "avh-grid" };
const _hoisted_2 = { class: "avh-filter" };
const _hoisted_3 = {
  key: 1,
  role: "status",
  class: "text-warning"
};
const _hoisted_4 = {
  key: 2,
  class: "text-caption text-warning mt-2"
};
const _hoisted_5 = {
  key: 3,
  class: "avh-libs mt-3"
};
const _hoisted_6 = { class: "avh-libs__head text-caption text-medium-emphasis" };
const _hoisted_7 = { class: "avh-libs__list" };
const _hoisted_8 = ["onClick"];
const _hoisted_9 = { class: "avh-lib__name" };
const _hoisted_10 = { class: "avh-lib__meta" };
const _hoisted_11 = {
  key: 4,
  class: "text-caption text-medium-emphasis mt-3"
};
const {computed,ref} = await importShared('vue');
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "LibraryPanel",
  props: {
    connectionChanged: { type: Boolean },
    config: {},
    validation: {},
    api: {},
    toast: {}
  },
  emits: ["patch"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const t = hostToast(props.toast ?? null);
    const showKey = ref(false);
    const probing = ref(false);
    const probeError = ref("");
    const libraries = ref([]);
    const probedType = ref("");
    const probedAt = ref(false);
    const TYPE_ITEMS = [
      { value: "auto", label: "自动识别（复用 MP）" },
      { value: "emby", label: "Emby" },
      { value: "jellyfin", label: "Jellyfin" }
    ];
    const hostLabel = computed(() => {
      const kind = props.config.media_server_type;
      if (kind === "jellyfin") return "Jellyfin 地址";
      if (kind === "emby") return "Emby 地址";
      return "媒体服务器地址";
    });
    const keyLabel = computed(() => {
      const kind = props.config.media_server_type;
      if (kind === "jellyfin") return "Jellyfin API 密钥";
      if (kind === "emby") return "Emby API 密钥";
      return "媒体服务器 API 密钥";
    });
    const filterTerms = computed(() => libraryFilterTerms(props.config.media_library_filter));
    function patch(key, value) {
      emit("patch", { [key]: value });
    }
    function mode() {
      const host = (props.config.emby_host || "").trim();
      const key = (props.config.emby_apikey || "").trim();
      if (!host && !key) return "reuse";
      if (host && key) return "own";
      return "half";
    }
    function isPicked(row) {
      const terms = filterTerms.value;
      const ident = str(row.id).trim();
      const name = str(row.name).trim();
      if (!terms.length) return row.selected === true;
      return terms.some((term) => term === ident || term === name);
    }
    function toggle(row) {
      const term = str(row.id).trim() || str(row.name).trim();
      if (!term) return;
      patch("media_library_filter", toggleLibraryFilter(props.config.media_library_filter, term));
    }
    function locationText(row) {
      const list = Array.isArray(row.locations) ? row.locations.filter(Boolean) : [];
      if (!list.length) return "—";
      return list.length > 1 ? `${list[0]} +${list.length - 1}` : list[0];
    }
    async function probe() {
      if (props.connectionChanged) return;
      if (probing.value) return;
      const client = props.api;
      if (!client || typeof client.post !== "function") {
        t.warning("宿主请求器不可用");
        return;
      }
      probing.value = true;
      probeError.value = "";
      try {
        const body = {
          server_type: props.config.media_server_type,
          host: str(props.config.emby_host).trim(),
          library_filter: str(props.config.media_library_filter).trim()
        };
        const res = await client.post("plugin/media-libraries", body);
        const payload = unwrap(res) || {};
        if (payload.success === false) {
          libraries.value = [];
          probedAt.value = false;
          probeError.value = str(payload.message) || "读取媒体库失败";
          t.warning(probeError.value);
          return;
        }
        libraries.value = Array.isArray(payload.libraries) ? payload.libraries : [];
        probedType.value = str(payload.serverType);
        probedAt.value = true;
        if (!libraries.value.length) {
          t.warning(str(payload.message) || "没有读到媒体库");
          return;
        }
        t.info(`读到 ${libraries.value.length} 个媒体库`);
      } catch (err) {
        libraries.value = [];
        probedAt.value = false;
        probeError.value = errorText(err);
        t.warning(`读取媒体库失败：${probeError.value}`);
      } finally {
        probing.value = false;
      }
    }
    return (_ctx, _cache) => {
      const _component_v_icon = _resolveComponent("v-icon");
      const _component_v_card_title = _resolveComponent("v-card-title");
      const _component_v_card_subtitle = _resolveComponent("v-card-subtitle");
      const _component_v_card_item = _resolveComponent("v-card-item");
      const _component_v_alert = _resolveComponent("v-alert");
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_btn_toggle = _resolveComponent("v-btn-toggle");
      const _component_v_text_field = _resolveComponent("v-text-field");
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
                icon: "mdi-server",
                color: "primary"
              })
            ]),
            default: _withCtx(() => [
              _createVNode(_component_v_card_title, null, {
                default: _withCtx(() => _cache[5] || (_cache[5] = [
                  _createTextVNode("媒体库")
                ])),
                _: 1
              }),
              _createVNode(_component_v_card_subtitle, { class: "text-caption" }, {
                default: _withCtx(() => _cache[6] || (_cache[6] = [
                  _createTextVNode(" 支持 Emby 与 Jellyfin；留空则复用 MoviePilot 已启用的媒体服务器。 ")
                ])),
                _: 1
              })
            ]),
            _: 1
          }),
          _createVNode(_component_v_card_text, null, {
            default: _withCtx(() => [
              mode() === "half" ? (_openBlock(), _createBlock(_component_v_alert, {
                key: 0,
                type: "warning",
                variant: "tonal",
                density: "compact",
                class: "text-caption mb-4"
              }, {
                default: _withCtx(() => [
                  _createTextVNode(_toDisplayString(props.validation || "媒体服务器地址与 API 密钥需要一起填写，只填一项会继续使用 MoviePilot 的媒体服务器。"), 1)
                ]),
                _: 1
              })) : _createCommentVNode("", true),
              _cache[9] || (_cache[9] = _createElementVNode("div", { class: "text-caption text-medium-emphasis mb-1" }, "服务器类型", -1)),
              _createVNode(_component_v_btn_toggle, {
                "model-value": props.config.media_server_type,
                mandatory: "",
                density: "comfortable",
                variant: "outlined",
                color: "primary",
                class: "mb-4",
                "onUpdate:modelValue": _cache[0] || (_cache[0] = (value) => value && patch("media_server_type", value))
              }, {
                default: _withCtx(() => [
                  (_openBlock(), _createElementBlock(_Fragment, null, _renderList(TYPE_ITEMS, (item) => {
                    return _createVNode(_component_v_btn, {
                      key: item.value,
                      value: item.value
                    }, {
                      default: _withCtx(() => [
                        _createTextVNode(_toDisplayString(item.label), 1)
                      ]),
                      _: 2
                    }, 1032, ["value"]);
                  }), 64))
                ]),
                _: 1
              }, 8, ["model-value"]),
              _createElementVNode("div", _hoisted_1, [
                _createVNode(_component_v_text_field, {
                  "model-value": props.config.emby_host,
                  label: hostLabel.value,
                  placeholder: "留空自动复用 MoviePilot 已启用的媒体服务器",
                  variant: "outlined",
                  density: "comfortable",
                  clearable: "",
                  class: "mb-4",
                  "onUpdate:modelValue": _cache[1] || (_cache[1] = (value) => patch("emby_host", value ?? ""))
                }, null, 8, ["model-value", "label"]),
                _createVNode(_component_v_text_field, {
                  "model-value": props.config.emby_apikey,
                  type: showKey.value ? "text" : "password",
                  label: keyLabel.value,
                  placeholder: "留空自动复用 MoviePilot 已启用的媒体服务器",
                  variant: "outlined",
                  density: "comfortable",
                  clearable: "",
                  "append-inner-icon": showKey.value ? "mdi-eye-off" : "mdi-eye",
                  "onClick:appendInner": _cache[2] || (_cache[2] = ($event) => showKey.value = !showKey.value),
                  "onUpdate:modelValue": _cache[3] || (_cache[3] = (value) => patch("emby_apikey", value ?? ""))
                }, null, 8, ["model-value", "type", "label", "append-inner-icon"])
              ]),
              _cache[10] || (_cache[10] = _createElementVNode("div", { class: "text-caption text-medium-emphasis mb-1" }, "目标媒体库筛选", -1)),
              _createElementVNode("div", _hoisted_2, [
                _createVNode(_component_v_text_field, {
                  "model-value": props.config.media_library_filter,
                  placeholder: "留空自动识别专用库；可填库名、库 ID 或路径前缀（逗号分隔）",
                  hint: "填了就只索引命中的库；一个都不命中时不会退回全部电影库",
                  "persistent-hint": "",
                  variant: "outlined",
                  density: "comfortable",
                  clearable: "",
                  "onUpdate:modelValue": _cache[4] || (_cache[4] = (value) => patch("media_library_filter", value ?? ""))
                }, null, 8, ["model-value"]),
                _createVNode(_component_v_btn, {
                  variant: "tonal",
                  color: "primary",
                  "prepend-icon": "mdi-magnify-scan",
                  loading: probing.value,
                  disabled: _ctx.connectionChanged,
                  onClick: probe
                }, {
                  default: _withCtx(() => _cache[7] || (_cache[7] = [
                    _createTextVNode("读取媒体库")
                  ])),
                  _: 1
                }, 8, ["loading", "disabled"])
              ]),
              _cache[11] || (_cache[11] = _createElementVNode("div", { class: "text-caption text-medium-emphasis mt-1" }, [
                _createTextVNode(" 读取用的是 "),
                _createElementVNode("strong", null, "已保存"),
                _createTextVNode(" 的地址与密钥；改了地址或密钥请先点「保存修改」。 ")
              ], -1)),
              _ctx.connectionChanged ? (_openBlock(), _createElementBlock("div", _hoisted_3, "连接信息已修改，请先保存，再读取媒体库。")) : _createCommentVNode("", true),
              probeError.value ? (_openBlock(), _createElementBlock("div", _hoisted_4, _toDisplayString(probeError.value), 1)) : _createCommentVNode("", true),
              libraries.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_5, [
                _createElementVNode("div", _hoisted_6, [
                  _createTextVNode(" 检测到 " + _toDisplayString(libraries.value.length) + " 个库", 1),
                  probedType.value ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
                    _createTextVNode("（" + _toDisplayString(probedType.value) + "）", 1)
                  ], 64)) : _createCommentVNode("", true),
                  _cache[8] || (_cache[8] = _createTextVNode("，点一下切换是否索引 "))
                ]),
                _createElementVNode("div", _hoisted_7, [
                  (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(libraries.value, (row, index) => {
                    return _openBlock(), _createElementBlock("button", {
                      key: _unref(str)(row.id) || String(index),
                      type: "button",
                      class: _normalizeClass(["avh-lib", { "avh-lib--on": isPicked(row) }]),
                      onClick: ($event) => toggle(row)
                    }, [
                      _createElementVNode("span", _hoisted_9, _toDisplayString(_unref(str)(row.name) || "(未命名库)"), 1),
                      _createElementVNode("span", _hoisted_10, _toDisplayString(locationText(row)), 1)
                    ], 10, _hoisted_8);
                  }), 128))
                ])
              ])) : probedAt.value ? (_openBlock(), _createElementBlock("div", _hoisted_11, " 没有读到媒体库：请检查地址、密钥与类型。 ")) : _createCommentVNode("", true)
            ]),
            _: 1
          })
        ]),
        _: 1
      });
    };
  }
});

const LibraryPanel = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-5a7c3605"]]);

export { LibraryPanel as default };
