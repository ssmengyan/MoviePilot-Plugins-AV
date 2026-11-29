import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { a as POLICY_MAX_PER_DAY, P as POLICY_MIN_INTERVAL_MIN } from './settingsPolicy-DBiOCUov.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {resolveComponent:_resolveComponent,createVNode:_createVNode,createTextVNode:_createTextVNode,withCtx:_withCtx,createElementVNode:_createElementVNode,renderList:_renderList,Fragment:_Fragment,openBlock:_openBlock,createElementBlock:_createElementBlock,toDisplayString:_toDisplayString,unref:_unref,createBlock:_createBlock,createCommentVNode:_createCommentVNode} = await importShared('vue');

const _hoisted_1 = { class: "avh-grid mb-3" };
const _hoisted_2 = { class: "avh-scope" };
const _hoisted_3 = { class: "avh-scope__text text-body-2" };
const _hoisted_4 = { class: "d-flex align-center mb-2" };
const _hoisted_5 = { class: "text-caption text-medium-emphasis" };
const _hoisted_6 = { class: "avh-list" };
const _hoisted_7 = { class: "text-caption text-medium-emphasis" };
const _hoisted_8 = {
  key: 0,
  class: "text-caption text-medium-emphasis pa-2"
};
const {computed,ref} = await importShared('vue');
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "RulePanel",
  props: {
    rule: {},
    policyMinInterval: {},
    siteScopeCount: {},
    siteOptions: { default: () => [] },
    sitesLoaded: { type: Boolean, default: false }
  },
  emits: ["patch"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const RES_OPTIONS = [
      { value: "1080p", label: "1080P 优先" },
      { value: "2160p", label: "4K 优先" },
      { value: "only4k", label: "仅 4K" }
    ];
    const allow4kMatters = computed(() => props.rule.res === "1080p");
    function patch(key, value) {
      emit("patch", { [key]: value });
    }
    function patchNumber(key, raw) {
      const parsed = Number.parseInt(raw, 10);
      patch(key, Number.isFinite(parsed) ? parsed : 0);
    }
    function patchMaxPerDay(raw) {
      const parsed = Number.parseInt(raw, 10);
      if (!Number.isFinite(parsed)) {
        patch("maxPerDay", POLICY_MAX_PER_DAY);
        return;
      }
      patch("maxPerDay", Math.min(Math.max(parsed, 1), POLICY_MAX_PER_DAY));
    }
    const scopeText = computed(() => {
      const names = props.rule.sites || [];
      if (names.length) return names.join("、");
      return props.siteScopeCount > 0 ? `限 ${props.siteScopeCount} 站` : "全部已配置站点";
    });
    const pickOpen = ref(false);
    const pickQuery = ref("");
    const pickDraft = ref([]);
    const filteredOptions = computed(() => {
      const keyword = pickQuery.value.trim().toLowerCase();
      const list = (props.siteOptions || []).filter((item) => item.name);
      if (!keyword) return list;
      return list.filter(
        (item) => `${item.name} ${item.adapter || ""} ${item.adapterLabel || ""}`.toLowerCase().includes(keyword)
      );
    });
    function openPick() {
      pickDraft.value = [...props.rule.sites || []];
      pickQuery.value = "";
      pickOpen.value = true;
    }
    function pickToggle(name) {
      const index = pickDraft.value.indexOf(name);
      if (index >= 0) pickDraft.value.splice(index, 1);
      else pickDraft.value.push(name);
    }
    function pickAll() {
      const names = filteredOptions.value.map((item) => item.name);
      pickDraft.value = Array.from(/* @__PURE__ */ new Set([...pickDraft.value, ...names]));
    }
    function pickNone() {
      const names = new Set(filteredOptions.value.map((item) => item.name));
      pickDraft.value = pickDraft.value.filter((name) => !names.has(name));
    }
    function pickConfirm() {
      const order = new Map((props.siteOptions || []).map((item, index) => [item.name, index]));
      patch("sites", [...pickDraft.value].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)));
      pickOpen.value = false;
    }
    return (_ctx, _cache) => {
      const _component_v_icon = _resolveComponent("v-icon");
      const _component_v_card_title = _resolveComponent("v-card-title");
      const _component_v_card_item = _resolveComponent("v-card-item");
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_btn_toggle = _resolveComponent("v-btn-toggle");
      const _component_v_switch = _resolveComponent("v-switch");
      const _component_v_text_field = _resolveComponent("v-text-field");
      const _component_v_card_text = _resolveComponent("v-card-text");
      const _component_v_card = _resolveComponent("v-card");
      const _component_v_card_subtitle = _resolveComponent("v-card-subtitle");
      const _component_v_spacer = _resolveComponent("v-spacer");
      const _component_v_divider = _resolveComponent("v-divider");
      const _component_v_checkbox = _resolveComponent("v-checkbox");
      const _component_v_card_actions = _resolveComponent("v-card-actions");
      const _component_v_dialog = _resolveComponent("v-dialog");
      return _openBlock(), _createElementBlock(_Fragment, null, [
        _createVNode(_component_v_card, {
          variant: "tonal",
          class: "avh-panel"
        }, {
          default: _withCtx(() => [
            _createVNode(_component_v_card_item, null, {
              prepend: _withCtx(() => [
                _createVNode(_component_v_icon, {
                  icon: "mdi-filter-cog",
                  color: "primary"
                })
              ]),
              default: _withCtx(() => [
                _createVNode(_component_v_card_title, null, {
                  default: _withCtx(() => _cache[12] || (_cache[12] = [
                    _createTextVNode("下载规则")
                  ])),
                  _: 1
                })
              ]),
              _: 1
            }),
            _createVNode(_component_v_card_text, null, {
              default: _withCtx(() => [
                _cache[17] || (_cache[17] = _createElementVNode("div", { class: "text-caption text-medium-emphasis mb-1" }, "分辨率策略", -1)),
                _createVNode(_component_v_btn_toggle, {
                  "model-value": props.rule.res,
                  mandatory: "",
                  density: "comfortable",
                  variant: "outlined",
                  color: "primary",
                  class: "mb-4",
                  "onUpdate:modelValue": _cache[0] || (_cache[0] = (value) => value && patch("res", value))
                }, {
                  default: _withCtx(() => [
                    (_openBlock(), _createElementBlock(_Fragment, null, _renderList(RES_OPTIONS, (option) => {
                      return _createVNode(_component_v_btn, {
                        key: option.value,
                        value: option.value
                      }, {
                        default: _withCtx(() => [
                          _createTextVNode(_toDisplayString(option.label), 1)
                        ]),
                        _: 2
                      }, 1032, ["value"]);
                    }), 64))
                  ]),
                  _: 1
                }, 8, ["model-value"]),
                _createVNode(_component_v_switch, {
                  "model-value": props.rule.mustCnsub,
                  color: "primary",
                  "hide-details": "",
                  inset: "",
                  label: "必须中文字幕",
                  class: "mb-3",
                  "onUpdate:modelValue": _cache[1] || (_cache[1] = (value) => patch("mustCnsub", value === true))
                }, null, 8, ["model-value"]),
                _createVNode(_component_v_switch, {
                  "model-value": props.rule.preferUncensored,
                  color: "primary",
                  "hide-details": "",
                  inset: "",
                  label: "破解 / 无码版优先",
                  class: "mb-1",
                  "onUpdate:modelValue": _cache[2] || (_cache[2] = (value) => patch("preferUncensored", value === true))
                }, null, 8, ["model-value"]),
                _createVNode(_component_v_switch, {
                  "model-value": props.rule.preferAiUncensored,
                  color: "primary",
                  "hide-details": "",
                  inset: "",
                  label: "AI 破解（LTX）优先",
                  class: "mb-3",
                  "onUpdate:modelValue": _cache[3] || (_cache[3] = (value) => patch("preferAiUncensored", value === true))
                }, null, 8, ["model-value"]),
                _createVNode(_component_v_switch, {
                  "model-value": props.rule.allow4k,
                  color: "primary",
                  "hide-details": "",
                  inset: "",
                  disabled: !allow4kMatters.value,
                  label: "允许 4K 择优",
                  class: "mb-3",
                  "onUpdate:modelValue": _cache[4] || (_cache[4] = (value) => patch("allow4k", value === true))
                }, null, 8, ["model-value", "disabled"]),
                _createElementVNode("div", _hoisted_1, [
                  _createVNode(_component_v_text_field, {
                    "model-value": String(props.rule.minSeeders),
                    type: "number",
                    min: "0",
                    label: "做种数下限",
                    hint: "低于此值不下载",
                    "persistent-hint": "",
                    variant: "outlined",
                    density: "comfortable",
                    "onUpdate:modelValue": _cache[5] || (_cache[5] = (value) => patchNumber("minSeeders", String(value ?? "")))
                  }, null, 8, ["model-value"]),
                  _createVNode(_component_v_text_field, {
                    "model-value": String(props.rule.maxPerDay),
                    type: "number",
                    min: "1",
                    max: _unref(POLICY_MAX_PER_DAY),
                    label: "每日检查上限",
                    hint: `最多 ${_unref(POLICY_MAX_PER_DAY)} 次/天`,
                    "persistent-hint": "",
                    variant: "outlined",
                    density: "comfortable",
                    "onUpdate:modelValue": _cache[6] || (_cache[6] = (value) => patchMaxPerDay(String(value ?? "")))
                  }, null, 8, ["model-value", "max", "hint"]),
                  _createVNode(_component_v_text_field, {
                    "model-value": String(props.policyMinInterval || _unref(POLICY_MIN_INTERVAL_MIN)),
                    label: "检查间隔下限（分钟，只读）",
                    variant: "outlined",
                    density: "comfortable",
                    readonly: "",
                    disabled: ""
                  }, null, 8, ["model-value"])
                ]),
                _createVNode(_component_v_switch, {
                  "model-value": props.rule.btFallback,
                  color: "primary",
                  "hide-details": "",
                  inset: "",
                  label: "PT 搜不到时用 BT 兜底",
                  class: "mb-3",
                  "onUpdate:modelValue": _cache[7] || (_cache[7] = (value) => patch("btFallback", value === true))
                }, null, 8, ["model-value"]),
                _cache[18] || (_cache[18] = _createElementVNode("div", { class: "text-caption text-medium-emphasis mb-1" }, "命中之后", -1)),
                _createVNode(_component_v_btn_toggle, {
                  "model-value": props.rule.trigger,
                  mandatory: "",
                  density: "comfortable",
                  variant: "outlined",
                  color: "primary",
                  class: "mb-4",
                  "onUpdate:modelValue": _cache[8] || (_cache[8] = (value) => value && patch("trigger", value))
                }, {
                  default: _withCtx(() => [
                    _createVNode(_component_v_btn, { value: "notify" }, {
                      default: _withCtx(() => _cache[13] || (_cache[13] = [
                        _createTextVNode("仅通知")
                      ])),
                      _: 1
                    }),
                    _createVNode(_component_v_btn, { value: "auto" }, {
                      default: _withCtx(() => _cache[14] || (_cache[14] = [
                        _createTextVNode("自动下载")
                      ])),
                      _: 1
                    })
                  ]),
                  _: 1
                }, 8, ["model-value"]),
                _createElementVNode("div", _hoisted_2, [
                  _cache[16] || (_cache[16] = _createElementVNode("div", { class: "text-caption text-medium-emphasis" }, "搜索范围", -1)),
                  _createElementVNode("div", _hoisted_3, _toDisplayString(scopeText.value), 1),
                  _createVNode(_component_v_btn, {
                    size: "small",
                    variant: "tonal",
                    color: "primary",
                    "prepend-icon": "mdi-checkbox-multiple-marked-outline",
                    onClick: openPick
                  }, {
                    default: _withCtx(() => _cache[15] || (_cache[15] = [
                      _createTextVNode("选择站点")
                    ])),
                    _: 1
                  })
                ])
              ]),
              _: 1
            })
          ]),
          _: 1
        }),
        _createVNode(_component_v_dialog, {
          modelValue: pickOpen.value,
          "onUpdate:modelValue": _cache[11] || (_cache[11] = ($event) => pickOpen.value = $event),
          "max-width": "640",
          scrollable: "",
          attach: "body"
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
                    _cache[19] || (_cache[19] = _createTextVNode(" 选择站点 "))
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_subtitle, null, {
                  default: _withCtx(() => [
                    _createTextVNode("不勾任何站点 = 搜索全部已配置站点（" + _toDisplayString((props.siteOptions || []).length) + " 个）", 1)
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_text, null, {
                  default: _withCtx(() => [
                    _createVNode(_component_v_text_field, {
                      modelValue: pickQuery.value,
                      "onUpdate:modelValue": _cache[9] || (_cache[9] = ($event) => pickQuery.value = $event),
                      label: "按名字筛选",
                      "prepend-inner-icon": "mdi-magnify",
                      variant: "outlined",
                      density: "compact",
                      clearable: "",
                      "hide-details": "",
                      class: "mb-3"
                    }, null, 8, ["modelValue"]),
                    _createElementVNode("div", _hoisted_4, [
                      _createVNode(_component_v_btn, {
                        size: "small",
                        variant: "text",
                        onClick: pickAll
                      }, {
                        default: _withCtx(() => _cache[20] || (_cache[20] = [
                          _createTextVNode("全选（当前筛选）")
                        ])),
                        _: 1
                      }),
                      _createVNode(_component_v_btn, {
                        size: "small",
                        variant: "text",
                        onClick: pickNone
                      }, {
                        default: _withCtx(() => _cache[21] || (_cache[21] = [
                          _createTextVNode("全不选（当前筛选）")
                        ])),
                        _: 1
                      }),
                      _createVNode(_component_v_spacer),
                      _createElementVNode("span", _hoisted_5, "已选 " + _toDisplayString(pickDraft.value.length), 1)
                    ]),
                    _createVNode(_component_v_divider, { class: "mb-1" }),
                    _createElementVNode("div", _hoisted_6, [
                      (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(filteredOptions.value, (item) => {
                        return _openBlock(), _createBlock(_component_v_checkbox, {
                          key: item.name,
                          "model-value": pickDraft.value.includes(item.name),
                          label: item.name,
                          density: "compact",
                          "hide-details": "",
                          color: "primary",
                          "onUpdate:modelValue": () => pickToggle(item.name)
                        }, {
                          append: _withCtx(() => [
                            _createElementVNode("span", _hoisted_7, _toDisplayString(item.adapterLabel || item.adapter || ""), 1)
                          ]),
                          _: 2
                        }, 1032, ["model-value", "label", "onUpdate:modelValue"]);
                      }), 128)),
                      !filteredOptions.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_8, _toDisplayString(props.sitesLoaded ? "没有匹配的站点。" : "站点清单尚未读到。"), 1)) : _createCommentVNode("", true)
                    ])
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_actions, null, {
                  default: _withCtx(() => [
                    _createVNode(_component_v_spacer),
                    _createVNode(_component_v_btn, {
                      variant: "text",
                      onClick: _cache[10] || (_cache[10] = ($event) => pickOpen.value = false)
                    }, {
                      default: _withCtx(() => _cache[22] || (_cache[22] = [
                        _createTextVNode("取消")
                      ])),
                      _: 1
                    }),
                    _createVNode(_component_v_btn, {
                      color: "primary",
                      variant: "flat",
                      onClick: pickConfirm
                    }, {
                      default: _withCtx(() => _cache[23] || (_cache[23] = [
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
        }, 8, ["modelValue"])
      ], 64);
    };
  }
});

const RulePanel = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-b4bf4682"]]);

export { RulePanel as default };
