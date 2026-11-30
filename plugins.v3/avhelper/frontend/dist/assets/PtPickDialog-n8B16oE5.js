import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { s as seenBadge } from './filmMemory-DMOsIkm8.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {resolveComponent:_resolveComponent,createVNode:_createVNode,toDisplayString:_toDisplayString,createTextVNode:_createTextVNode,withCtx:_withCtx,createElementVNode:_createElementVNode,openBlock:_openBlock,createElementBlock:_createElementBlock,createCommentVNode:_createCommentVNode,normalizeClass:_normalizeClass,renderList:_renderList,Fragment:_Fragment,createBlock:_createBlock} = await importShared('vue');

const _hoisted_1 = {
  key: 0,
  class: "avh-pick__memory"
};
const _hoisted_2 = { class: "avh-pick__memory-tag" };
const _hoisted_3 = { class: "avh-pick__memory-text" };
const _hoisted_4 = {
  key: 1,
  class: "avh-pick__lib"
};
const _hoisted_5 = { class: "avh-pick__lib-row" };
const _hoisted_6 = { class: "avh-pick__lib-ver" };
const _hoisted_7 = { class: "avh-pills" };
const _hoisted_8 = { class: "avh-pick__main" };
const _hoisted_9 = { class: "avh-pick__sub" };
const _hoisted_10 = { class: "avh-pick__meta" };
const _hoisted_11 = {
  key: 0,
  class: "avh-tag avh-tag--site"
};
const _hoisted_12 = {
  key: 1,
  class: "avh-tag avh-tag--ai"
};
const _hoisted_13 = {
  key: 2,
  class: "avh-tag avh-tag--on"
};
const _hoisted_14 = {
  key: 3,
  class: "avh-tag avh-tag--4k"
};
const _hoisted_15 = {
  key: 4,
  class: "avh-tag avh-tag--free"
};
const _hoisted_16 = {
  key: 5,
  class: "avh-tag"
};
const _hoisted_17 = { class: "avh-pick__hint" };
const _hoisted_18 = {
  key: 2,
  class: "avh-pick__hint"
};
const {computed} = await importShared('vue');
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "PtPickDialog",
  props: {
    modelValue: { type: Boolean, default: false },
    item: {},
    washMode: { default: "merge" },
    rowState: { default: () => ({}) }
  },
  emits: ["update:modelValue", "update:washMode", "submit"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const torrents = computed(() => props.item?.torrents || []);
    const lib = computed(() => props.item?.lib || null);
    const number = computed(() => String(props.item?.number || props.item?.key || ""));
    const memoryBadge = computed(() => seenBadge(props.item || null));
    function close() {
      emit("update:modelValue", false);
    }
    function onToggle(value) {
      emit("update:modelValue", value);
    }
    function pickWash(mode) {
      if (props.washMode === mode) return;
      emit("update:washMode", mode);
    }
    function is4k(torrent) {
      return /2160|4k/i.test(String(torrent.res || ""));
    }
    function seedersOf(torrent) {
      const value = torrent.seeders;
      return value === null || value === void 0 ? "—" : String(value);
    }
    function dateOf(torrent) {
      const match = /(\d{4}-\d{2}-\d{2})/.exec(String(torrent.pubdate || ""));
      return match ? match[1] : "";
    }
    function rowLabel(torrent) {
      const state = props.rowState[String(torrent.token || "")];
      if (state === "busy") return "⏳ 提交中…";
      if (state === "done") return "✅ 已提交";
      return "⬇ 下载此条";
    }
    function rowDisabled(torrent) {
      const state = props.rowState[String(torrent.token || "")];
      return state === "busy" || state === "done";
    }
    function submit(torrent) {
      const token = String(torrent.token || "");
      if (!token || rowDisabled(torrent)) return;
      emit("submit", { token, washMode: props.washMode });
    }
    return (_ctx, _cache) => {
      const _component_v_icon = _resolveComponent("v-icon");
      const _component_v_toolbar_title = _resolveComponent("v-toolbar-title");
      const _component_v_spacer = _resolveComponent("v-spacer");
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_toolbar = _resolveComponent("v-toolbar");
      const _component_v_divider = _resolveComponent("v-divider");
      const _component_v_card_text = _resolveComponent("v-card-text");
      const _component_v_card = _resolveComponent("v-card");
      const _component_v_dialog = _resolveComponent("v-dialog");
      return _openBlock(), _createBlock(_component_v_dialog, {
        "model-value": _ctx.modelValue,
        "max-width": "760",
        scrollable: "",
        "onUpdate:modelValue": onToggle
      }, {
        default: _withCtx(() => [
          _createVNode(_component_v_card, { class: "avh-pick" }, {
            default: _withCtx(() => [
              _createVNode(_component_v_toolbar, {
                density: "comfortable",
                color: "surface",
                class: "avh-pick__bar"
              }, {
                default: _withCtx(() => [
                  _createVNode(_component_v_icon, {
                    icon: "mdi-download-multiple",
                    color: "primary",
                    class: "ms-2"
                  }),
                  _createVNode(_component_v_toolbar_title, { class: "avh-pick__title" }, {
                    default: _withCtx(() => [
                      _createTextVNode(_toDisplayString(number.value) + " · " + _toDisplayString(torrents.value.length) + " 个资源 ", 1)
                    ]),
                    _: 1
                  }),
                  _createVNode(_component_v_spacer),
                  _createVNode(_component_v_btn, {
                    icon: "mdi-close",
                    variant: "text",
                    size: "small",
                    title: "关闭",
                    "aria-label": "关闭",
                    onClick: close
                  })
                ]),
                _: 1
              }),
              _createVNode(_component_v_divider),
              _createVNode(_component_v_card_text, { class: "avh-pick__body" }, {
                default: _withCtx(() => [
                  memoryBadge.value ? (_openBlock(), _createElementBlock("div", _hoisted_1, [
                    _createElementVNode("span", _hoisted_2, _toDisplayString(memoryBadge.value.text), 1),
                    _createElementVNode("span", _hoisted_3, _toDisplayString(memoryBadge.value.tooltip), 1),
                    _cache[2] || (_cache[2] = _createElementVNode("span", { class: "avh-pick__memory-hint" }, "要重温 / 洗版直接选种即可，这里只是提醒", -1))
                  ])) : _createCommentVNode("", true),
                  lib.value ? (_openBlock(), _createElementBlock("div", _hoisted_4, [
                    _createElementVNode("div", _hoisted_5, [
                      _cache[3] || (_cache[3] = _createElementVNode("span", { class: "avh-pick__lib-label" }, "当前库内版本", -1)),
                      _createElementVNode("span", _hoisted_6, _toDisplayString(lib.value.versionSummary || "未记录版本"), 1)
                    ]),
                    _createElementVNode("div", _hoisted_7, [
                      _createElementVNode("button", {
                        type: "button",
                        class: _normalizeClass({ "avh-pills__on": _ctx.washMode === "merge" }),
                        onClick: _cache[0] || (_cache[0] = ($event) => pickWash("merge"))
                      }, "合并保留多版本", 2),
                      _createElementVNode("button", {
                        type: "button",
                        class: _normalizeClass({ "avh-pills__on": _ctx.washMode === "replace" }),
                        onClick: _cache[1] || (_cache[1] = ($event) => pickWash("replace"))
                      }, "下完后删除旧版文件", 2)
                    ])
                  ])) : _createCommentVNode("", true),
                  (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(torrents.value, (torrent) => {
                    return _openBlock(), _createElementBlock("div", {
                      key: torrent.token,
                      class: "avh-pick__row"
                    }, [
                      _createElementVNode("div", _hoisted_8, [
                        _createElementVNode("div", _hoisted_9, _toDisplayString(torrent.sub || torrent.title || "未命名资源"), 1),
                        _createElementVNode("div", _hoisted_10, [
                          torrent.site ? (_openBlock(), _createElementBlock("span", _hoisted_11, _toDisplayString(torrent.site), 1)) : _createCommentVNode("", true),
                          torrent.aiUncensored ? (_openBlock(), _createElementBlock("span", _hoisted_12, "AI破解")) : _createCommentVNode("", true),
                          torrent.cnsub ? (_openBlock(), _createElementBlock("span", _hoisted_13, "中字")) : _createCommentVNode("", true),
                          is4k(torrent) ? (_openBlock(), _createElementBlock("span", _hoisted_14, "4K")) : _createCommentVNode("", true),
                          torrent.free ? (_openBlock(), _createElementBlock("span", _hoisted_15, _toDisplayString(torrent.discountLabel || "FREE"), 1)) : _createCommentVNode("", true),
                          torrent.spec ? (_openBlock(), _createElementBlock("span", _hoisted_16, _toDisplayString(torrent.spec), 1)) : _createCommentVNode("", true),
                          _createElementVNode("span", _hoisted_17, [
                            _createTextVNode(_toDisplayString(torrent.size || "—") + " · ⬆" + _toDisplayString(seedersOf(torrent)), 1),
                            dateOf(torrent) ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
                              _createTextVNode(" · " + _toDisplayString(dateOf(torrent)), 1)
                            ], 64)) : _createCommentVNode("", true)
                          ])
                        ])
                      ]),
                      _createVNode(_component_v_btn, {
                        variant: "outlined",
                        size: "small",
                        class: "avh-pick__act",
                        loading: _ctx.rowState[String(torrent.token || "")] === "busy",
                        disabled: rowDisabled(torrent),
                        onClick: ($event) => submit(torrent)
                      }, {
                        default: _withCtx(() => [
                          _createTextVNode(_toDisplayString(rowLabel(torrent)), 1)
                        ]),
                        _: 2
                      }, 1032, ["loading", "disabled", "onClick"])
                    ]);
                  }), 128)),
                  !torrents.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_18, "该番号没有可用资源")) : _createCommentVNode("", true)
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

const PtPickDialog = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-f180c367"]]);

export { PtPickDialog as default };
