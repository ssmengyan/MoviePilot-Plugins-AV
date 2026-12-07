import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { s as seenAt, m as markNoticesSeen } from './noticesSeen-CXMnD16x.js';
import { N as NOTIFY_DEFAULTS, n as normalizeCron, c as cronReady, a as NOTIFY_KIND_FALLBACK, b as NOTIFY_CHANNEL_FALLBACK } from './panels-308ClkY-.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {computed: computed$1,ref: ref$1,watch: watch$1} = await importShared('vue');
function useCronInput(options) {
  const text = ref$1(normalizeCron(options.current()) || NOTIFY_DEFAULTS.notifyCron);
  const editing = ref$1(false);
  const touched = ref$1(false);
  watch$1(
    () => options.current(),
    (value) => {
      if (normalizeCron(text.value) === value) return;
      if (editing.value) return;
      text.value = value;
    }
  );
  const valid = computed$1(() => cronReady(text.value));
  const error = computed$1(
    () => touched.value && Boolean(normalizeCron(text.value)) && !valid.value
  );
  function input(value) {
    touched.value = true;
    text.value = String(value ?? "");
    if (cronReady(text.value)) options.patch(normalizeCron(text.value));
  }
  function focus() {
    editing.value = true;
  }
  function blur() {
    editing.value = false;
    const value = normalizeCron(text.value);
    if (cronReady(value)) {
      text.value = value;
      options.patch(value);
      return;
    }
    if (!value) {
      text.value = normalizeCron(options.current()) || NOTIFY_DEFAULTS.notifyCron;
      return;
    }
    text.value = NOTIFY_DEFAULTS.notifyCron;
    options.patch(NOTIFY_DEFAULTS.notifyCron);
  }
  function apply(value) {
    text.value = normalizeCron(value);
    options.patch(text.value);
  }
  return { text, valid, error, input, focus, blur, apply };
}

const {defineComponent:_defineComponent} = await importShared('vue');

const {resolveComponent:_resolveComponent,createVNode:_createVNode,createTextVNode:_createTextVNode,withCtx:_withCtx,toDisplayString:_toDisplayString,openBlock:_openBlock,createBlock:_createBlock,createCommentVNode:_createCommentVNode,createElementVNode:_createElementVNode,renderList:_renderList,Fragment:_Fragment,createElementBlock:_createElementBlock,unref:_unref} = await importShared('vue');

const _hoisted_1 = { class: "avh-notify" };
const _hoisted_2 = { class: "avh-row mb-2" };
const _hoisted_3 = { class: "avh-channels" };
const _hoisted_4 = { class: "avh-row mb-2" };
const _hoisted_5 = { class: "text-caption text-medium-emphasis mb-0" };
const _hoisted_6 = { class: "avh-counts mb-3" };
const {computed,ref,watch} = await importShared('vue');
const CRON_HELP = "5 段：分 时 日 月 周（标准 cron，支持 * 5 9-17 1-5, 逗号与 */n）";
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "NotifyPanel",
  props: {
    settings: { default: () => ({ ...NOTIFY_DEFAULTS }) },
    channels: { default: () => NOTIFY_CHANNEL_FALLBACK },
    kinds: { default: () => NOTIFY_KIND_FALLBACK },
    cronText: { default: "" },
    loadError: { default: "" },
    notices: { default: () => [] },
    loading: { type: Boolean, default: false },
    clearing: { type: Boolean, default: false }
  },
  emits: ["patch", "test-channel", "clear", "reload"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const view = computed(() => props.settings || { ...NOTIFY_DEFAULTS });
    function patch(patchValue) {
      emit("patch", patchValue);
    }
    function channelOn(name) {
      return (view.value.notifyChannels || []).includes(name);
    }
    function toggleChannel(name, on) {
      const current = (view.value.notifyChannels || []).filter((item) => item !== name);
      const next = on ? [...current, name] : current;
      const order = props.channels.map((item) => item.name);
      next.sort((a, b) => order.indexOf(a) - order.indexOf(b));
      patch({ notifyChannels: next });
    }
    function selectAllChannels() {
      patch({ notifyChannels: props.channels.map((item) => item.name) });
    }
    function clearChannels() {
      patch({ notifyChannels: [] });
    }
    const testing = ref("");
    function testChannel(name) {
      if (testing.value) return;
      testing.value = name;
      emit("test-channel", name);
      window.setTimeout(() => {
        if (testing.value === name) testing.value = "";
      }, 3e3);
    }
    function kindOn(name) {
      const kinds = view.value.notifyKinds || [];
      return kinds.includes("*") || kinds.includes(name);
    }
    function toggleKind(name, on) {
      const current = (view.value.notifyKinds || []).filter((item) => item !== name && item !== "*");
      patch({ notifyKinds: on ? [...current, name] : current });
    }
    const cron = useCronInput({
      current: () => view.value.notifyCron,
      patch: (value) => patch({ notifyCron: value })
    });
    const cronText = cron.text;
    const cronError = cron.error;
    function onCronInput(value) {
      cron.input(value);
    }
    function resetCron() {
      cron.apply(NOTIFY_DEFAULTS.notifyCron);
    }
    const CRON_PRESETS = [
      { label: "每天 3 次（默认）", value: "30 9,14,21 * * *" },
      { label: "每天 09:30", value: "30 9 * * *" },
      { label: "每 6 小时", value: "0 */6 * * *" },
      { label: "每 2 小时", value: "0 */2 * * *" },
      { label: "每天 03:00", value: "0 3 * * *" }
    ];
    const total = computed(() => (props.notices || []).length);
    const unread = computed(
      () => (props.notices || []).filter((item) => String(item.time || "") > seenAt.value).length
    );
    watch(
      () => props.notices,
      () => markNoticesSeen(props.notices || []),
      { immediate: true }
    );
    const groupedChannels = computed(() => props.channels);
    return (_ctx, _cache) => {
      const _component_v_icon = _resolveComponent("v-icon");
      const _component_v_card_title = _resolveComponent("v-card-title");
      const _component_v_card_subtitle = _resolveComponent("v-card-subtitle");
      const _component_v_card_item = _resolveComponent("v-card-item");
      const _component_v_alert = _resolveComponent("v-alert");
      const _component_v_switch = _resolveComponent("v-switch");
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_checkbox = _resolveComponent("v-checkbox");
      const _component_v_card_text = _resolveComponent("v-card-text");
      const _component_v_card = _resolveComponent("v-card");
      const _component_v_text_field = _resolveComponent("v-text-field");
      const _component_v_spacer = _resolveComponent("v-spacer");
      const _component_v_chip = _resolveComponent("v-chip");
      const _component_v_list_item_title = _resolveComponent("v-list-item-title");
      const _component_v_list_item_subtitle = _resolveComponent("v-list-item-subtitle");
      const _component_v_list_item = _resolveComponent("v-list-item");
      const _component_v_list = _resolveComponent("v-list");
      const _component_v_card_actions = _resolveComponent("v-card-actions");
      return _openBlock(), _createElementBlock("div", _hoisted_1, [
        _createVNode(_component_v_card, {
          variant: "tonal",
          class: "avh-panel"
        }, {
          default: _withCtx(() => [
            _createVNode(_component_v_card_item, null, {
              prepend: _withCtx(() => [
                _createVNode(_component_v_icon, {
                  icon: "mdi-bell",
                  color: "primary"
                })
              ]),
              default: _withCtx(() => [
                _createVNode(_component_v_card_title, null, {
                  default: _withCtx(() => _cache[4] || (_cache[4] = [
                    _createTextVNode("推送渠道")
                  ])),
                  _: 1
                }),
                _createVNode(_component_v_card_subtitle, null, {
                  default: _withCtx(() => _cache[5] || (_cache[5] = [
                    _createTextVNode("发给哪几个渠道 · 走 MoviePilot 原生通知")
                  ])),
                  _: 1
                })
              ]),
              _: 1
            }),
            _createVNode(_component_v_card_text, null, {
              default: _withCtx(() => [
                props.loadError ? (_openBlock(), _createBlock(_component_v_alert, {
                  key: 0,
                  type: "warning",
                  variant: "tonal",
                  density: "compact",
                  class: "text-caption mb-2"
                }, {
                  default: _withCtx(() => [
                    _createTextVNode("通知设置读取失败（下面显示的是默认值）：" + _toDisplayString(props.loadError), 1)
                  ]),
                  _: 1
                })) : _createCommentVNode("", true),
                _createVNode(_component_v_switch, {
                  "model-value": view.value.notifyPush,
                  color: "primary",
                  "hide-details": "",
                  inset: "",
                  label: "启用外部渠道推送",
                  class: "mb-2",
                  "onUpdate:modelValue": _cache[0] || (_cache[0] = (value) => patch({ notifyPush: value === true }))
                }, null, 8, ["model-value"]),
                _createElementVNode("div", _hoisted_2, [
                  _cache[8] || (_cache[8] = _createElementVNode("span", { class: "text-caption text-medium-emphasis" }, "渠道", -1)),
                  _createVNode(_component_v_btn, {
                    variant: "text",
                    size: "x-small",
                    "prepend-icon": "mdi-check-all",
                    onClick: selectAllChannels
                  }, {
                    default: _withCtx(() => _cache[6] || (_cache[6] = [
                      _createTextVNode("全选")
                    ])),
                    _: 1
                  }),
                  _createVNode(_component_v_btn, {
                    variant: "text",
                    size: "x-small",
                    "prepend-icon": "mdi-close-circle-outline",
                    onClick: clearChannels
                  }, {
                    default: _withCtx(() => _cache[7] || (_cache[7] = [
                      _createTextVNode("不指定")
                    ])),
                    _: 1
                  }),
                  _cache[9] || (_cache[9] = _createElementVNode("span", { class: "text-caption text-medium-emphasis" }, " 勾了 = 只发这几个；一个都不勾 = 发给你在 MoviePilot「设置 → 通知」里配过的全部渠道 ", -1))
                ]),
                _createElementVNode("div", _hoisted_3, [
                  (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(groupedChannels.value, (item) => {
                    return _openBlock(), _createElementBlock("div", {
                      key: item.name,
                      class: "avh-channel"
                    }, [
                      _createVNode(_component_v_checkbox, {
                        "model-value": channelOn(item.name),
                        color: "primary",
                        density: "compact",
                        "hide-details": "",
                        label: item.label,
                        class: "avh-channel__box",
                        "onUpdate:modelValue": (value) => toggleChannel(item.name, value === true)
                      }, null, 8, ["model-value", "label", "onUpdate:modelValue"]),
                      _createVNode(_component_v_btn, {
                        variant: "text",
                        size: "x-small",
                        loading: testing.value === item.name,
                        title: "给这个渠道发一条测试消息（只发它一个）",
                        onClick: ($event) => testChannel(item.name)
                      }, {
                        default: _withCtx(() => _cache[10] || (_cache[10] = [
                          _createTextVNode("测试")
                        ])),
                        _: 2
                      }, 1032, ["loading", "onClick"])
                    ]);
                  }), 128))
                ])
              ]),
              _: 1
            })
          ]),
          _: 1
        }),
        _createVNode(_component_v_card, {
          variant: "tonal",
          class: "avh-panel"
        }, {
          default: _withCtx(() => [
            _createVNode(_component_v_card_item, null, {
              prepend: _withCtx(() => [
                _createVNode(_component_v_icon, {
                  icon: "mdi-filter-variant",
                  color: "primary"
                })
              ]),
              default: _withCtx(() => [
                _createVNode(_component_v_card_title, null, {
                  default: _withCtx(() => _cache[11] || (_cache[11] = [
                    _createTextVNode("推哪些通知")
                  ])),
                  _: 1
                }),
                _createVNode(_component_v_card_subtitle, null, {
                  default: _withCtx(() => _cache[12] || (_cache[12] = [
                    _createTextVNode("分类过滤")
                  ])),
                  _: 1
                })
              ]),
              _: 1
            }),
            _createVNode(_component_v_card_text, null, {
              default: _withCtx(() => [
                (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(props.kinds, (item) => {
                  return _openBlock(), _createBlock(_component_v_switch, {
                    key: item.name,
                    "model-value": kindOn(item.name),
                    color: "primary",
                    "hide-details": "",
                    inset: "",
                    label: item.label,
                    class: "mb-1",
                    "onUpdate:modelValue": (value) => toggleKind(item.name, value === true)
                  }, null, 8, ["model-value", "label", "onUpdate:modelValue"]);
                }), 128)),
                _cache[13] || (_cache[13] = _createElementVNode("p", { class: "text-caption text-medium-emphasis mb-0" }, " 一个都不勾 = 业务通知全推（与勾满一样）；「检查被限流」「检查完成」这类界面提示永远不推送到渠道。 ", -1))
              ]),
              _: 1
            })
          ]),
          _: 1
        }),
        _createVNode(_component_v_card, {
          variant: "tonal",
          class: "avh-panel"
        }, {
          default: _withCtx(() => [
            _createVNode(_component_v_card_item, null, {
              prepend: _withCtx(() => [
                _createVNode(_component_v_icon, {
                  icon: "mdi-clock-outline",
                  color: "primary"
                })
              ]),
              default: _withCtx(() => [
                _createVNode(_component_v_card_title, null, {
                  default: _withCtx(() => _cache[14] || (_cache[14] = [
                    _createTextVNode("时间频率（CRON）")
                  ])),
                  _: 1
                }),
                _createVNode(_component_v_card_subtitle, null, {
                  default: _withCtx(() => [
                    _createTextVNode("订阅检查什么时候跑 · 默认值 " + _toDisplayString(_unref(NOTIFY_DEFAULTS).notifyCron), 1)
                  ]),
                  _: 1
                })
              ]),
              _: 1
            }),
            _createVNode(_component_v_card_text, null, {
              default: _withCtx(() => [
                _createVNode(_component_v_text_field, {
                  "model-value": _unref(cronText),
                  label: "订阅检查时间表",
                  hint: CRON_HELP,
                  "persistent-hint": "",
                  variant: "outlined",
                  density: "comfortable",
                  clearable: "",
                  class: "mb-2",
                  error: _unref(cronError),
                  "error-messages": _unref(cronError) ? ["需要 5 段：分 时 日 月 周（例：30 9,14,21 * * *）"] : [],
                  onFocus: _unref(cron).focus,
                  onBlur: _unref(cron).blur,
                  "onUpdate:modelValue": _cache[1] || (_cache[1] = (value) => onCronInput(String(value ?? "")))
                }, null, 8, ["model-value", "error", "error-messages", "onFocus", "onBlur"]),
                _createElementVNode("div", _hoisted_4, [
                  (_openBlock(), _createElementBlock(_Fragment, null, _renderList(CRON_PRESETS, (item) => {
                    return _createVNode(_component_v_btn, {
                      key: item.value,
                      variant: "outlined",
                      size: "x-small",
                      onClick: ($event) => _unref(cron).apply(item.value)
                    }, {
                      default: _withCtx(() => [
                        _createTextVNode(_toDisplayString(item.label), 1)
                      ]),
                      _: 2
                    }, 1032, ["onClick"]);
                  }), 64)),
                  _createVNode(_component_v_spacer),
                  _createVNode(_component_v_btn, {
                    variant: "text",
                    size: "x-small",
                    "prepend-icon": "mdi-restore",
                    onClick: resetCron
                  }, {
                    default: _withCtx(() => _cache[15] || (_cache[15] = [
                      _createTextVNode("恢复默认")
                    ])),
                    _: 1
                  })
                ]),
                _createElementVNode("p", _hoisted_5, [
                  _cache[18] || (_cache[18] = _createTextVNode(" 默认 ")),
                  _createElementVNode("code", null, _toDisplayString(_unref(NOTIFY_DEFAULTS).notifyCron), 1),
                  _cache[19] || (_cache[19] = _createTextVNode(" = 每天 09:30 / 14:30 / 21:30。 ")),
                  props.cronText ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
                    _cache[16] || (_cache[16] = _createTextVNode(" 实际生效：")),
                    _createElementVNode("code", null, _toDisplayString(props.cronText), 1),
                    _cache[17] || (_cache[17] = _createTextVNode("。 "))
                  ], 64)) : _createCommentVNode("", true),
                  _cache[20] || (_cache[20] = _createTextVNode(" 写错的值保存时会被夹回默认值；")),
                  _cache[21] || (_cache[21] = _createElementVNode("b", null, "改完要重载插件", -1)),
                  _cache[22] || (_cache[22] = _createTextVNode("宿主才会按新时间表调度。 "))
                ])
              ]),
              _: 1
            })
          ]),
          _: 1
        }),
        _createVNode(_component_v_card, {
          variant: "tonal",
          class: "avh-panel"
        }, {
          default: _withCtx(() => [
            _createVNode(_component_v_card_item, null, {
              prepend: _withCtx(() => [
                _createVNode(_component_v_icon, {
                  icon: "mdi-inbox",
                  color: "primary"
                })
              ]),
              default: _withCtx(() => [
                _createVNode(_component_v_card_title, null, {
                  default: _withCtx(() => _cache[23] || (_cache[23] = [
                    _createTextVNode("收件箱")
                  ])),
                  _: 1
                }),
                _createVNode(_component_v_card_subtitle, null, {
                  default: _withCtx(() => _cache[24] || (_cache[24] = [
                    _createTextVNode("插件自己的通知列表（不发渠道的那几条也只在这里）")
                  ])),
                  _: 1
                })
              ]),
              _: 1
            }),
            _createVNode(_component_v_card_text, null, {
              default: _withCtx(() => [
                _createElementVNode("div", _hoisted_6, [
                  _createVNode(_component_v_chip, {
                    color: "primary",
                    variant: "tonal",
                    size: "small"
                  }, {
                    default: _withCtx(() => [
                      _createTextVNode(" 未读 " + _toDisplayString(unread.value) + " / 共 " + _toDisplayString(total.value), 1)
                    ]),
                    _: 1
                  }),
                  _unref(seenAt) ? (_openBlock(), _createBlock(_component_v_chip, {
                    key: 0,
                    variant: "text",
                    size: "small",
                    class: "text-caption"
                  }, {
                    default: _withCtx(() => [
                      _createTextVNode(" 已读到 " + _toDisplayString(_unref(seenAt)), 1)
                    ]),
                    _: 1
                  })) : _createCommentVNode("", true)
                ]),
                total.value ? (_openBlock(), _createBlock(_component_v_list, {
                  key: 0,
                  density: "compact",
                  class: "avh-notices mb-2"
                }, {
                  default: _withCtx(() => [
                    (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(props.notices.slice(0, 20), (item, index) => {
                      return _openBlock(), _createBlock(_component_v_list_item, { key: index }, {
                        prepend: _withCtx(() => [
                          _createVNode(_component_v_icon, {
                            icon: item.kind === "ok" ? "mdi-check-circle-outline" : item.kind === "warn" ? "mdi-alert-outline" : "mdi-robot-outline",
                            color: item.kind === "ok" ? "success" : item.kind === "warn" ? "warning" : "primary",
                            size: "small"
                          }, null, 8, ["icon", "color"])
                        ]),
                        default: _withCtx(() => [
                          _createVNode(_component_v_list_item_title, { class: "text-body-2" }, {
                            default: _withCtx(() => [
                              _createTextVNode(_toDisplayString(item.title || item.body || "（无标题）"), 1)
                            ]),
                            _: 2
                          }, 1024),
                          _createVNode(_component_v_list_item_subtitle, { class: "text-caption" }, {
                            default: _withCtx(() => [
                              _createTextVNode(_toDisplayString(item.type || "系统消息") + " · " + _toDisplayString(item.time || "—"), 1)
                            ]),
                            _: 2
                          }, 1024)
                        ]),
                        _: 2
                      }, 1024);
                    }), 128)),
                    total.value > 20 ? (_openBlock(), _createBlock(_component_v_list_item, { key: 0 }, {
                      default: _withCtx(() => [
                        _createVNode(_component_v_list_item_title, { class: "text-caption text-medium-emphasis" }, {
                          default: _withCtx(() => [
                            _createTextVNode(" 只显示最近 20 条，其余 " + _toDisplayString(total.value - 20) + " 条在数据台的铃铛里。 ", 1)
                          ]),
                          _: 1
                        })
                      ]),
                      _: 1
                    })) : _createCommentVNode("", true)
                  ]),
                  _: 1
                })) : (_openBlock(), _createBlock(_component_v_alert, {
                  key: 1,
                  type: "info",
                  variant: "tonal",
                  density: "compact",
                  class: "text-caption mb-0"
                }, {
                  default: _withCtx(() => _cache[25] || (_cache[25] = [
                    _createTextVNode(" 暂无通知。 ")
                  ])),
                  _: 1
                })),
                _cache[26] || (_cache[26] = _createElementVNode("p", { class: "text-caption text-medium-emphasis mb-0 mt-2" }, " 打开本栏即算已读；这里的「未读」与数据台顶栏铃铛上的角标是同一个位点。 ", -1))
              ]),
              _: 1
            }),
            _createVNode(_component_v_card_actions, null, {
              default: _withCtx(() => [
                _createVNode(_component_v_btn, {
                  variant: "text",
                  "prepend-icon": "mdi-refresh",
                  loading: props.loading,
                  onClick: _cache[2] || (_cache[2] = ($event) => emit("reload"))
                }, {
                  default: _withCtx(() => _cache[27] || (_cache[27] = [
                    _createTextVNode("刷新")
                  ])),
                  _: 1
                }, 8, ["loading"]),
                _createVNode(_component_v_spacer),
                _createVNode(_component_v_btn, {
                  color: "error",
                  variant: "tonal",
                  "prepend-icon": "mdi-bell-off-outline",
                  disabled: !total.value,
                  loading: props.clearing,
                  onClick: _cache[3] || (_cache[3] = ($event) => emit("clear"))
                }, {
                  default: _withCtx(() => _cache[28] || (_cache[28] = [
                    _createTextVNode("清空通知")
                  ])),
                  _: 1
                }, 8, ["disabled", "loading"])
              ]),
              _: 1
            })
          ]),
          _: 1
        })
      ]);
    };
  }
});

const NotifyPanel = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-6462f6b6"]]);

export { NotifyPanel as default };
