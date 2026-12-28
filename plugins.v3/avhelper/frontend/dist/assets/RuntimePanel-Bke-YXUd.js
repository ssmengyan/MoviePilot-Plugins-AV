import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { k as toCacheGb, m as formatBytes, C as CACHE_MAX_GB_FALLBACK, n as CACHE_MAX_GB_MIN, o as formatCheckTime, I as IMG_RATE_FALLBACK, p as IMG_CONCURRENCY_FALLBACK } from './settingsModel-Co03dH0l.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {resolveComponent:_resolveComponent,createVNode:_createVNode,createTextVNode:_createTextVNode,withCtx:_withCtx,createElementVNode:_createElementVNode,toDisplayString:_toDisplayString,unref:_unref,openBlock:_openBlock,createBlock:_createBlock,createCommentVNode:_createCommentVNode} = await importShared('vue');

const _hoisted_1 = { class: "avh-cache" };
const _hoisted_2 = { class: "text-h6" };
const _hoisted_3 = { class: "text-caption text-medium-emphasis" };
const _hoisted_4 = { class: "avh-cache-actions" };
const _hoisted_5 = { class: "text-body-2 font-weight-medium" };
const _hoisted_6 = { class: "text-body-2" };
const _hoisted_7 = { class: "text-body-2" };
const _hoisted_8 = { class: "text-body-2" };
const {computed} = await importShared('vue');
const DASH = "—";
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "RuntimePanel",
  props: {
    config: {},
    cacheText: {},
    cacheBytes: {},
    check: {},
    cleaning: { type: Boolean },
    loading: { type: Boolean }
  },
  emits: ["clean", "refresh", "patch"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const cacheLabel = computed(() => props.cacheText ? props.cacheText : DASH);
    const limitGb = computed(() => toCacheGb(props.config.cache_max_gb));
    const usageLabel = computed(() => {
      const limitText = `${limitGb.value} GB`;
      const bytes = props.cacheBytes;
      if (bytes === null || bytes === void 0 || !Number.isFinite(bytes)) {
        return `上限 ${limitText}`;
      }
      const percent = limitGb.value > 0 ? Math.round(bytes / (limitGb.value * 1024 ** 3) * 100) : 0;
      return `已用 ${props.cacheText || formatBytes(bytes)} / 上限 ${limitText}（${percent}%）`;
    });
    const limitHint = computed(() => {
      const raw = String(props.config.cache_max_gb ?? "").trim();
      const normalized = toCacheGb(raw);
      const base = `超出上限按最旧自动清理（默认 ${CACHE_MAX_GB_FALLBACK} GB）`;
      if (!raw || Number.parseFloat(raw) === normalized) return base;
      return `${base} 当前输入按 ${normalized} GB 生效（下限 ${CACHE_MAX_GB_MIN} GB）。`;
    });
    const todayLabel = computed(() => {
      const info = props.check;
      if (!info || info.checkedToday === void 0) return DASH;
      const limit = info.maxPerDay === void 0 ? DASH : info.maxPerDay;
      return `${info.checkedToday} / ${limit}`;
    });
    const lastCheckLabel = computed(() => formatCheckTime(props.check?.lastCheck, "last"));
    const nextCheckLabel = computed(() => formatCheckTime(props.check?.nextAt, "next"));
    const intervalLabel = computed(() => {
      const minutes = props.check?.minIntervalMin;
      return minutes === void 0 ? DASH : `${minutes} 分钟`;
    });
    const blockedLabel = computed(() => {
      const info = props.check;
      if (!info) return "";
      if (info.allowed === false) return info.reason || "当前不可执行检查（受限流约束）";
      return "";
    });
    return (_ctx, _cache) => {
      const _component_v_icon = _resolveComponent("v-icon");
      const _component_v_card_title = _resolveComponent("v-card-title");
      const _component_v_card_item = _resolveComponent("v-card-item");
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_text_field = _resolveComponent("v-text-field");
      const _component_v_col = _resolveComponent("v-col");
      const _component_v_row = _resolveComponent("v-row");
      const _component_v_divider = _resolveComponent("v-divider");
      const _component_v_list_item_title = _resolveComponent("v-list-item-title");
      const _component_v_list_item = _resolveComponent("v-list-item");
      const _component_v_list = _resolveComponent("v-list");
      const _component_v_alert = _resolveComponent("v-alert");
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
                icon: "mdi-database-cog",
                color: "primary"
              })
            ]),
            default: _withCtx(() => [
              _createVNode(_component_v_card_title, null, {
                default: _withCtx(() => _cache[5] || (_cache[5] = [
                  _createTextVNode("运行与缓存")
                ])),
                _: 1
              })
            ]),
            _: 1
          }),
          _createVNode(_component_v_card_text, null, {
            default: _withCtx(() => [
              _createElementVNode("div", _hoisted_1, [
                _createElementVNode("div", null, [
                  _cache[6] || (_cache[6] = _createElementVNode("div", { class: "text-caption text-medium-emphasis" }, "缓存占用", -1)),
                  _createElementVNode("div", _hoisted_2, _toDisplayString(cacheLabel.value), 1),
                  _createElementVNode("div", _hoisted_3, _toDisplayString(usageLabel.value), 1)
                ]),
                _createElementVNode("div", _hoisted_4, [
                  _createVNode(_component_v_btn, {
                    color: "warning",
                    variant: "tonal",
                    "prepend-icon": "mdi-broom",
                    loading: props.cleaning,
                    onClick: _cache[0] || (_cache[0] = ($event) => emit("clean"))
                  }, {
                    default: _withCtx(() => _cache[7] || (_cache[7] = [
                      _createTextVNode("清理缓存")
                    ])),
                    _: 1
                  }, 8, ["loading"]),
                  _createVNode(_component_v_btn, {
                    variant: "text",
                    "prepend-icon": "mdi-refresh",
                    loading: props.loading,
                    class: "mt-2",
                    onClick: _cache[1] || (_cache[1] = ($event) => emit("refresh"))
                  }, {
                    default: _withCtx(() => _cache[8] || (_cache[8] = [
                      _createTextVNode("刷新")
                    ])),
                    _: 1
                  }, 8, ["loading"])
                ])
              ]),
              _createVNode(_component_v_text_field, {
                class: "mt-4",
                "model-value": props.config.cache_max_gb,
                label: "缓存上限（GB）",
                placeholder: "留空 = 1",
                type: "number",
                min: "0.1",
                step: "0.5",
                suffix: "GB",
                hint: limitHint.value,
                "persistent-hint": "",
                variant: "outlined",
                density: "comfortable",
                clearable: "",
                "onUpdate:modelValue": _cache[2] || (_cache[2] = (value) => emit("patch", { cache_max_gb: value ?? "" }))
              }, null, 8, ["model-value", "hint"]),
              _createVNode(_component_v_row, {
                dense: "",
                class: "mt-2"
              }, {
                default: _withCtx(() => [
                  _createVNode(_component_v_col, {
                    cols: "12",
                    sm: "6"
                  }, {
                    default: _withCtx(() => [
                      _createVNode(_component_v_text_field, {
                        "model-value": props.config.img_rate_limit,
                        label: "图片代理限速（次/秒）",
                        placeholder: "留空 = 20",
                        type: "number",
                        min: "1",
                        max: "200",
                        step: "1",
                        hint: `每 IP 一个令牌桶，突发额度 = 速率 × 6 秒（默认 ${_unref(IMG_RATE_FALLBACK)} → 120 张）`,
                        "persistent-hint": "",
                        variant: "outlined",
                        density: "comfortable",
                        clearable: "",
                        "onUpdate:modelValue": _cache[3] || (_cache[3] = (value) => emit("patch", { img_rate_limit: value ?? "" }))
                      }, null, 8, ["model-value", "hint"])
                    ]),
                    _: 1
                  }),
                  _createVNode(_component_v_col, {
                    cols: "12",
                    sm: "6"
                  }, {
                    default: _withCtx(() => [
                      _createVNode(_component_v_text_field, {
                        "model-value": props.config.img_concurrency,
                        label: "同时回源上限",
                        placeholder: "留空 = 8",
                        type: "number",
                        min: "1",
                        max: "32",
                        step: "1",
                        hint: `全局同时回源张数（默认 ${_unref(IMG_CONCURRENCY_FALLBACK)}）；超限直接回 429，不排队等`,
                        "persistent-hint": "",
                        variant: "outlined",
                        density: "comfortable",
                        clearable: "",
                        "onUpdate:modelValue": _cache[4] || (_cache[4] = (value) => emit("patch", { img_concurrency: value ?? "" }))
                      }, null, 8, ["model-value", "hint"])
                    ]),
                    _: 1
                  })
                ]),
                _: 1
              }),
              _createVNode(_component_v_divider, { class: "my-4" }),
              _cache[14] || (_cache[14] = _createElementVNode("div", { class: "text-subtitle-2 mb-2" }, "订阅检查配额", -1)),
              _createVNode(_component_v_list, {
                density: "compact",
                class: "pa-0"
              }, {
                default: _withCtx(() => [
                  _createVNode(_component_v_list_item, { class: "px-0" }, {
                    append: _withCtx(() => [
                      _createElementVNode("span", _hoisted_5, _toDisplayString(todayLabel.value), 1)
                    ]),
                    default: _withCtx(() => [
                      _createVNode(_component_v_list_item_title, { class: "text-body-2" }, {
                        default: _withCtx(() => _cache[9] || (_cache[9] = [
                          _createTextVNode("今天已检查")
                        ])),
                        _: 1
                      })
                    ]),
                    _: 1
                  }),
                  _createVNode(_component_v_list_item, { class: "px-0" }, {
                    append: _withCtx(() => [
                      _createElementVNode("span", _hoisted_6, _toDisplayString(lastCheckLabel.value), 1)
                    ]),
                    default: _withCtx(() => [
                      _createVNode(_component_v_list_item_title, { class: "text-body-2" }, {
                        default: _withCtx(() => _cache[10] || (_cache[10] = [
                          _createTextVNode("上次检查")
                        ])),
                        _: 1
                      })
                    ]),
                    _: 1
                  }),
                  _createVNode(_component_v_list_item, { class: "px-0" }, {
                    append: _withCtx(() => [
                      _createElementVNode("span", _hoisted_7, _toDisplayString(nextCheckLabel.value), 1)
                    ]),
                    default: _withCtx(() => [
                      _createVNode(_component_v_list_item_title, { class: "text-body-2" }, {
                        default: _withCtx(() => _cache[11] || (_cache[11] = [
                          _createTextVNode("最早可手动检查")
                        ])),
                        _: 1
                      })
                    ]),
                    _: 1
                  }),
                  _createVNode(_component_v_list_item, { class: "px-0" }, {
                    append: _withCtx(() => [
                      _createTextVNode(_toDisplayString(props.check?.scheduled || "未知"), 1)
                    ]),
                    default: _withCtx(() => [
                      _createVNode(_component_v_list_item_title, { class: "text-body-2" }, {
                        default: _withCtx(() => _cache[12] || (_cache[12] = [
                          _createTextVNode("计划触发")
                        ])),
                        _: 1
                      })
                    ]),
                    _: 1
                  }),
                  _createVNode(_component_v_list_item, { class: "px-0" }, {
                    append: _withCtx(() => [
                      _createElementVNode("span", _hoisted_8, _toDisplayString(intervalLabel.value), 1)
                    ]),
                    default: _withCtx(() => [
                      _createVNode(_component_v_list_item_title, { class: "text-body-2" }, {
                        default: _withCtx(() => _cache[13] || (_cache[13] = [
                          _createTextVNode("间隔下限")
                        ])),
                        _: 1
                      })
                    ]),
                    _: 1
                  })
                ]),
                _: 1
              }),
              blockedLabel.value ? (_openBlock(), _createBlock(_component_v_alert, {
                key: 0,
                type: "warning",
                variant: "tonal",
                density: "compact",
                class: "text-caption mt-2"
              }, {
                default: _withCtx(() => [
                  _createTextVNode(_toDisplayString(blockedLabel.value), 1)
                ]),
                _: 1
              })) : _createCommentVNode("", true)
            ]),
            _: 1
          })
        ]),
        _: 1
      });
    };
  }
});

const RuntimePanel = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-6b26a96b"]]);

export { RuntimePanel as default };
