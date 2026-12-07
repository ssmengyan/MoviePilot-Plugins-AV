import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { s as str } from './settingsModel-B1OP95K8.js';
import { b as btLoadError, l as loadBtSources, a as btLoading, r as rows, c as btDirty, d as addBtSource, e as removeBtSource, m as moveBtSource, p as patchBtSource, f as btSourceIssues, g as btIssuesText, h as btSourcesPayload, i as applyBtSources } from './btSourcesDraft-BnJ5Tk-M.js';
import { h as hostToast, u as unwrap, e as errorText } from './usePluginApi-BloxvG9w.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {resolveComponent:_resolveComponent,createVNode:_createVNode,createTextVNode:_createTextVNode,withCtx:_withCtx,createElementVNode:_createElementVNode,toDisplayString:_toDisplayString,openBlock:_openBlock,createBlock:_createBlock,createCommentVNode:_createCommentVNode,unref:_unref,createElementBlock:_createElementBlock,renderList:_renderList,Fragment:_Fragment,normalizeClass:_normalizeClass} = await importShared('vue');

const _hoisted_1 = { class: "avh-row" };
const _hoisted_2 = { class: "avh-row-main" };
const _hoisted_3 = { class: "avh-scope text-body-1" };
const _hoisted_4 = { class: "avh-scope text-body-2" };
const _hoisted_5 = { class: "avh-row-actions" };
const _hoisted_6 = {
  key: 0,
  class: "text-caption text-medium-emphasis mb-2"
};
const _hoisted_7 = { class: "avh-bt__head" };
const _hoisted_8 = { class: "avh-bt__fields" };
const _hoisted_9 = {
  key: 0,
  class: "text-caption avh-bt__result"
};
const _hoisted_10 = {
  key: 1,
  class: "text-caption text-medium-emphasis mb-2"
};
const _hoisted_11 = {
  key: 2,
  class: "text-caption text-warning mb-2"
};
const _hoisted_12 = { class: "avh-bt__actions" };
const _hoisted_13 = { class: "d-flex align-center mb-2" };
const _hoisted_14 = { class: "text-caption text-medium-emphasis" };
const _hoisted_15 = { class: "avh-list" };
const _hoisted_16 = { class: "text-caption text-medium-emphasis" };
const _hoisted_17 = {
  key: 0,
  class: "text-caption text-medium-emphasis pa-2"
};
const _hoisted_18 = { class: "text-caption text-medium-emphasis mb-1" };
const _hoisted_19 = { class: "text-caption text-medium-emphasis avh-idx" };
const _hoisted_20 = { class: "avh-chips" };
const _hoisted_21 = {
  key: 0,
  class: "text-caption text-medium-emphasis"
};
const {computed,onMounted,ref} = await importShared('vue');
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "SitesPanel",
  props: {
    sites: {},
    prefSites: {},
    options: {},
    loaded: { type: Boolean },
    api: {},
    toast: {}
  },
  emits: ["update:sites", "update:prefSites"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const scopeText = computed(
      () => props.sites.length ? props.sites.join("、") : "全部站点"
    );
    const prefText = computed(
      () => props.prefSites.length ? props.prefSites.join(" › ") : "未设置（按站点清单顺序）"
    );
    const t = hostToast(props.toast ?? null);
    const btSources = rows;
    const btSaving = ref(false);
    const btSaveError = ref("");
    const btIssues = ref([]);
    const btTesting = ref({});
    const btTest = ref({});
    const PROTOCOL_ITEMS = [
      { value: "json", title: "JSON API" },
      { value: "torznab", title: "Torznab" }
    ];
    const btError = computed(() => btSaveError.value || btLoadError.value);
    const btIssueMap = computed(() => {
      const map = {};
      for (const issue of btIssues.value) map[issue.uid] = issue;
      return map;
    });
    function nameError(uid) {
      return btIssueMap.value[uid]?.name || "";
    }
    function urlError(uid) {
      return btIssueMap.value[uid]?.url || "";
    }
    function dropIssue(uid) {
      if (!btIssues.value.some((issue) => issue.uid === uid)) return;
      btIssues.value = btIssues.value.filter((issue) => issue.uid !== uid);
    }
    function addBtSource$1() {
      btSaveError.value = "";
      addBtSource();
    }
    function removeBtSource$1(uid) {
      removeBtSource(uid);
      dropIssue(uid);
      const testing = { ...btTesting.value };
      delete testing[uid];
      btTesting.value = testing;
      const result = { ...btTest.value };
      delete result[uid];
      btTest.value = result;
    }
    function moveBtSource$1(uid, delta) {
      moveBtSource(uid, delta);
    }
    function patchBtSource$1(uid, patch) {
      patchBtSource(uid, patch);
      dropIssue(uid);
    }
    async function testBtSource(uid) {
      const client = props.api;
      const row = btSources.value.find((item) => item.uid === uid);
      if (!row || !client || typeof client.post !== "function") return;
      const { uid: _uid, ...source } = row;
      btTesting.value = { ...btTesting.value, [uid]: true };
      try {
        const payload = unwrap(
          await client.post("plugin/bt-sources/test", { source })
        ) || {};
        if (payload.ok) {
          btTest.value = {
            ...btTest.value,
            [uid]: { ok: true, text: `连通正常 · ${str(payload.count)} 条 · ${str(payload.elapsedMs)} ms` }
          };
        } else {
          btTest.value = {
            ...btTest.value,
            [uid]: { ok: false, text: str(payload.message) || "测试失败" }
          };
        }
      } catch (err) {
        btTest.value = { ...btTest.value, [uid]: { ok: false, text: errorText(err) } };
      } finally {
        const next = { ...btTesting.value };
        delete next[uid];
        btTesting.value = next;
      }
    }
    async function saveBtSources() {
      const client = props.api;
      if (!client || typeof client.post !== "function") {
        t.warning("宿主请求器不可用");
        return;
      }
      const issues = btSourceIssues();
      btIssues.value = issues;
      if (issues.length) {
        btSaveError.value = btIssuesText(issues);
        t.warning(btSaveError.value);
        return;
      }
      btSaving.value = true;
      btSaveError.value = "";
      try {
        const payload = unwrap(
          await client.post("plugin/bt-sources", { sources: btSourcesPayload() })
        ) || {};
        if (payload.success === false) {
          btSaveError.value = str(payload.message) || "保存失败";
          t.warning(btSaveError.value);
          return;
        }
        applyBtSources(payload.sources);
        btIssues.value = [];
        btTesting.value = {};
        btTest.value = {};
        t.success(str(payload.message) || "外部源已保存");
      } catch (err) {
        btSaveError.value = errorText(err);
        t.warning(`保存失败：${btSaveError.value}`);
      } finally {
        btSaving.value = false;
      }
    }
    onMounted(() => {
      void loadBtSources(props.api);
    });
    const pickOpen = ref(false);
    const pickQuery = ref("");
    const pickDraft = ref([]);
    const filteredOptions = computed(() => {
      const keyword = pickQuery.value.trim().toLowerCase();
      const list = props.options.filter((item) => item.name);
      if (!keyword) return list;
      return list.filter(
        (item) => `${item.name} ${item.adapter || ""} ${item.adapterLabel || ""}`.toLowerCase().includes(keyword)
      );
    });
    function openPick() {
      pickDraft.value = [...props.sites];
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
      const order = new Map(props.options.map((item, index) => [item.name, index]));
      emit("update:sites", [...pickDraft.value].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)));
      pickOpen.value = false;
    }
    const prefOpen = ref(false);
    const prefDraft = ref([]);
    const prefCandidates = computed(
      () => props.options.filter((item) => item.name && !prefDraft.value.includes(item.name))
    );
    function openPref() {
      prefDraft.value = [...props.prefSites];
      prefOpen.value = true;
    }
    function prefAdd(name) {
      if (!prefDraft.value.includes(name)) prefDraft.value.push(name);
    }
    function prefRemove(index) {
      prefDraft.value.splice(index, 1);
    }
    function prefMove(index, delta) {
      const target = index + delta;
      if (target < 0 || target >= prefDraft.value.length) return;
      const next = [...prefDraft.value];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      prefDraft.value = next;
    }
    function prefConfirm() {
      emit("update:prefSites", [...prefDraft.value]);
      prefOpen.value = false;
    }
    return (_ctx, _cache) => {
      const _component_v_icon = _resolveComponent("v-icon");
      const _component_v_card_title = _resolveComponent("v-card-title");
      const _component_v_card_item = _resolveComponent("v-card-item");
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_alert = _resolveComponent("v-alert");
      const _component_v_card_text = _resolveComponent("v-card-text");
      const _component_v_card = _resolveComponent("v-card");
      const _component_v_card_subtitle = _resolveComponent("v-card-subtitle");
      const _component_v_switch = _resolveComponent("v-switch");
      const _component_v_text_field = _resolveComponent("v-text-field");
      const _component_v_select = _resolveComponent("v-select");
      const _component_v_spacer = _resolveComponent("v-spacer");
      const _component_v_divider = _resolveComponent("v-divider");
      const _component_v_checkbox = _resolveComponent("v-checkbox");
      const _component_v_card_actions = _resolveComponent("v-card-actions");
      const _component_v_dialog = _resolveComponent("v-dialog");
      const _component_v_list_item_title = _resolveComponent("v-list-item-title");
      const _component_v_list_item = _resolveComponent("v-list-item");
      const _component_v_list = _resolveComponent("v-list");
      const _component_v_chip = _resolveComponent("v-chip");
      return _openBlock(), _createElementBlock(_Fragment, null, [
        _createVNode(_component_v_card, {
          variant: "tonal",
          class: "avh-panel"
        }, {
          default: _withCtx(() => [
            _createVNode(_component_v_card_item, null, {
              prepend: _withCtx(() => [
                _createVNode(_component_v_icon, {
                  icon: "mdi-web",
                  color: "primary"
                })
              ]),
              default: _withCtx(() => [
                _createVNode(_component_v_card_title, null, {
                  default: _withCtx(() => _cache[5] || (_cache[5] = [
                    _createTextVNode("搜索站点")
                  ])),
                  _: 1
                })
              ]),
              _: 1
            }),
            _createVNode(_component_v_card_text, null, {
              default: _withCtx(() => [
                _createElementVNode("div", _hoisted_1, [
                  _createElementVNode("div", _hoisted_2, [
                    _cache[6] || (_cache[6] = _createElementVNode("div", { class: "text-caption text-medium-emphasis mb-1" }, "当前搜索范围", -1)),
                    _createElementVNode("div", _hoisted_3, _toDisplayString(scopeText.value), 1),
                    _cache[7] || (_cache[7] = _createElementVNode("div", { class: "text-caption text-medium-emphasis mt-3 mb-1" }, "优先站点", -1)),
                    _createElementVNode("div", _hoisted_4, _toDisplayString(prefText.value), 1)
                  ]),
                  _createElementVNode("div", _hoisted_5, [
                    _createVNode(_component_v_btn, {
                      color: "primary",
                      variant: "tonal",
                      "prepend-icon": "mdi-checkbox-multiple-marked-outline",
                      class: "mb-2",
                      onClick: openPick
                    }, {
                      default: _withCtx(() => _cache[8] || (_cache[8] = [
                        _createTextVNode("选择站点")
                      ])),
                      _: 1
                    }),
                    _createVNode(_component_v_btn, {
                      color: "primary",
                      variant: "tonal",
                      "prepend-icon": "mdi-sort",
                      onClick: openPref
                    }, {
                      default: _withCtx(() => _cache[9] || (_cache[9] = [
                        _createTextVNode("优先站点")
                      ])),
                      _: 1
                    })
                  ])
                ]),
                _ctx.loaded && !_ctx.options.length ? (_openBlock(), _createBlock(_component_v_alert, {
                  key: 0,
                  type: "warning",
                  variant: "tonal",
                  density: "compact",
                  class: "mt-3 text-caption"
                }, {
                  default: _withCtx(() => _cache[10] || (_cache[10] = [
                    _createTextVNode("没有读到任何站点（MoviePilot 站点目录为空或读取失败），下面两个按钮打开也没有内容可选。")
                  ])),
                  _: 1
                })) : _createCommentVNode("", true)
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
                  icon: "mdi-radar",
                  color: "primary"
                })
              ]),
              default: _withCtx(() => [
                _createVNode(_component_v_card_title, null, {
                  default: _withCtx(() => _cache[11] || (_cache[11] = [
                    _createTextVNode("外部 BT / 资源库接口")
                  ])),
                  _: 1
                }),
                _createVNode(_component_v_card_subtitle, { class: "text-caption" }, {
                  default: _withCtx(() => _cache[12] || (_cache[12] = [
                    _createTextVNode(" 支持 JSON API 与 Torznab（Jackett / Prowlarr 等）；本组配置单独保存。 ")
                  ])),
                  _: 1
                })
              ]),
              _: 1
            }),
            _createVNode(_component_v_card_text, null, {
              default: _withCtx(() => [
                _unref(btLoading) ? (_openBlock(), _createElementBlock("div", _hoisted_6, "正在读取…")) : _createCommentVNode("", true),
                (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(_unref(btSources), (row, index) => {
                  return _openBlock(), _createElementBlock("div", {
                    key: row.uid,
                    class: "avh-bt"
                  }, [
                    _createElementVNode("div", _hoisted_7, [
                      _createVNode(_component_v_switch, {
                        "model-value": row.enabled,
                        color: "primary",
                        density: "compact",
                        "hide-details": "",
                        inset: "",
                        class: "avh-bt__switch",
                        "onUpdate:modelValue": (value) => patchBtSource$1(row.uid, { enabled: value === true })
                      }, null, 8, ["model-value", "onUpdate:modelValue"]),
                      _createVNode(_component_v_text_field, {
                        "model-value": row.name,
                        label: "名称",
                        placeholder: "如 Jackett",
                        variant: "outlined",
                        density: "compact",
                        error: !!nameError(row.uid),
                        "error-messages": nameError(row.uid) ? [nameError(row.uid)] : [],
                        class: "avh-bt__name",
                        "onUpdate:modelValue": (value) => patchBtSource$1(row.uid, { name: value ?? "" })
                      }, null, 8, ["model-value", "error", "error-messages", "onUpdate:modelValue"]),
                      _createVNode(_component_v_select, {
                        "model-value": row.protocol,
                        items: PROTOCOL_ITEMS,
                        label: "协议",
                        variant: "outlined",
                        density: "compact",
                        "hide-details": "",
                        class: "avh-bt__proto",
                        "onUpdate:modelValue": (value) => patchBtSource$1(row.uid, { protocol: value || "json" })
                      }, null, 8, ["model-value", "onUpdate:modelValue"]),
                      _createVNode(_component_v_text_field, {
                        "model-value": String(row.priority),
                        type: "number",
                        min: "1",
                        label: "优先级",
                        variant: "outlined",
                        density: "compact",
                        "hide-details": "",
                        class: "avh-bt__prio",
                        "onUpdate:modelValue": (value) => patchBtSource$1(row.uid, { priority: Number(value) || index + 1 })
                      }, null, 8, ["model-value", "onUpdate:modelValue"]),
                      _createVNode(_component_v_btn, {
                        icon: "mdi-arrow-up",
                        size: "small",
                        variant: "text",
                        title: "上移",
                        "aria-label": "上移",
                        disabled: index === 0,
                        onClick: ($event) => moveBtSource$1(row.uid, -1)
                      }, null, 8, ["disabled", "onClick"]),
                      _createVNode(_component_v_btn, {
                        icon: "mdi-arrow-down",
                        size: "small",
                        variant: "text",
                        title: "下移",
                        "aria-label": "下移",
                        disabled: index === _unref(btSources).length - 1,
                        onClick: ($event) => moveBtSource$1(row.uid, 1)
                      }, null, 8, ["disabled", "onClick"]),
                      _createVNode(_component_v_btn, {
                        size: "small",
                        variant: "tonal",
                        "prepend-icon": "mdi-lan-connect",
                        loading: !!btTesting.value[row.uid],
                        onClick: ($event) => testBtSource(row.uid)
                      }, {
                        default: _withCtx(() => _cache[13] || (_cache[13] = [
                          _createTextVNode("测试连通")
                        ])),
                        _: 2
                      }, 1032, ["loading", "onClick"]),
                      _createVNode(_component_v_btn, {
                        icon: "mdi-delete",
                        size: "small",
                        variant: "text",
                        title: "删除",
                        "aria-label": "删除",
                        onClick: ($event) => removeBtSource$1(row.uid)
                      }, null, 8, ["onClick"])
                    ]),
                    _createElementVNode("div", _hoisted_8, [
                      _createVNode(_component_v_text_field, {
                        "model-value": row.url,
                        label: "接口地址",
                        placeholder: "https://bt-api.example.test/search 或 Torznab 地址",
                        variant: "outlined",
                        density: "compact",
                        error: !!urlError(row.uid),
                        "error-messages": urlError(row.uid) ? [urlError(row.uid)] : [],
                        "onUpdate:modelValue": (value) => patchBtSource$1(row.uid, { url: value ?? "" })
                      }, null, 8, ["model-value", "error", "error-messages", "onUpdate:modelValue"]),
                      _createVNode(_component_v_text_field, {
                        "model-value": row.apikey,
                        type: "password",
                        label: "API Key（可选）",
                        placeholder: "只随请求头发送，不进日志",
                        variant: "outlined",
                        density: "compact",
                        "hide-details": "",
                        "onUpdate:modelValue": (value) => patchBtSource$1(row.uid, { apikey: value ?? "" })
                      }, null, 8, ["model-value", "onUpdate:modelValue"])
                    ]),
                    btTest.value[row.uid] ? (_openBlock(), _createElementBlock("div", _hoisted_9, [
                      _createElementVNode("span", {
                        class: _normalizeClass(btTest.value[row.uid].ok ? "text-success" : "text-warning")
                      }, _toDisplayString(btTest.value[row.uid].text), 3)
                    ])) : _createCommentVNode("", true)
                  ]);
                }), 128)),
                !_unref(btSources).length && !_unref(btLoading) ? (_openBlock(), _createElementBlock("div", _hoisted_10, " 还没有配置外部源。未配置时搜种行为与以前完全一致（不会发出任何外部请求）。 ")) : _createCommentVNode("", true),
                btError.value ? (_openBlock(), _createElementBlock("div", _hoisted_11, _toDisplayString(btError.value), 1)) : _createCommentVNode("", true),
                _createElementVNode("div", _hoisted_12, [
                  _createVNode(_component_v_btn, {
                    variant: "tonal",
                    "prepend-icon": "mdi-plus",
                    onClick: addBtSource$1
                  }, {
                    default: _withCtx(() => _cache[14] || (_cache[14] = [
                      _createTextVNode("添加源")
                    ])),
                    _: 1
                  }),
                  _createVNode(_component_v_spacer),
                  _createVNode(_component_v_btn, {
                    color: "primary",
                    variant: "flat",
                    "prepend-icon": "mdi-content-save",
                    loading: btSaving.value,
                    disabled: !_unref(btDirty),
                    onClick: saveBtSources
                  }, {
                    default: _withCtx(() => _cache[15] || (_cache[15] = [
                      _createTextVNode("保存外部源")
                    ])),
                    _: 1
                  }, 8, ["loading", "disabled"])
                ])
              ]),
              _: 1
            })
          ]),
          _: 1
        }),
        _createVNode(_component_v_dialog, {
          modelValue: pickOpen.value,
          "onUpdate:modelValue": _cache[2] || (_cache[2] = ($event) => pickOpen.value = $event),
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
                    _cache[16] || (_cache[16] = _createTextVNode(" 选择站点 "))
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_subtitle, null, {
                  default: _withCtx(() => [
                    _createTextVNode("不勾任何站点 = 搜索全部已配置站点（" + _toDisplayString(props.options.length) + " 个）", 1)
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_text, null, {
                  default: _withCtx(() => [
                    _createVNode(_component_v_text_field, {
                      modelValue: pickQuery.value,
                      "onUpdate:modelValue": _cache[0] || (_cache[0] = ($event) => pickQuery.value = $event),
                      label: "按名字筛选",
                      "prepend-inner-icon": "mdi-magnify",
                      variant: "outlined",
                      density: "compact",
                      clearable: "",
                      "hide-details": "",
                      class: "mb-3"
                    }, null, 8, ["modelValue"]),
                    _createElementVNode("div", _hoisted_13, [
                      _createVNode(_component_v_btn, {
                        size: "small",
                        variant: "text",
                        onClick: pickAll
                      }, {
                        default: _withCtx(() => _cache[17] || (_cache[17] = [
                          _createTextVNode("全选（当前筛选）")
                        ])),
                        _: 1
                      }),
                      _createVNode(_component_v_btn, {
                        size: "small",
                        variant: "text",
                        onClick: pickNone
                      }, {
                        default: _withCtx(() => _cache[18] || (_cache[18] = [
                          _createTextVNode("全不选（当前筛选）")
                        ])),
                        _: 1
                      }),
                      _createVNode(_component_v_spacer),
                      _createElementVNode("span", _hoisted_14, "已选 " + _toDisplayString(pickDraft.value.length), 1)
                    ]),
                    _createVNode(_component_v_divider, { class: "mb-1" }),
                    _createElementVNode("div", _hoisted_15, [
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
                            _createElementVNode("span", _hoisted_16, _toDisplayString(item.adapterLabel || item.adapter || ""), 1)
                          ]),
                          _: 2
                        }, 1032, ["model-value", "label", "onUpdate:modelValue"]);
                      }), 128)),
                      !filteredOptions.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_17, " 没有匹配的站点。 ")) : _createCommentVNode("", true)
                    ])
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_actions, null, {
                  default: _withCtx(() => [
                    _createVNode(_component_v_spacer),
                    _createVNode(_component_v_btn, {
                      variant: "text",
                      onClick: _cache[1] || (_cache[1] = ($event) => pickOpen.value = false)
                    }, {
                      default: _withCtx(() => _cache[19] || (_cache[19] = [
                        _createTextVNode("取消")
                      ])),
                      _: 1
                    }),
                    _createVNode(_component_v_btn, {
                      color: "primary",
                      variant: "flat",
                      onClick: pickConfirm
                    }, {
                      default: _withCtx(() => _cache[20] || (_cache[20] = [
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
        }, 8, ["modelValue"]),
        _createVNode(_component_v_dialog, {
          modelValue: prefOpen.value,
          "onUpdate:modelValue": _cache[4] || (_cache[4] = ($event) => prefOpen.value = $event),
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
                      icon: "mdi-sort",
                      color: "primary",
                      class: "me-2"
                    }),
                    _cache[21] || (_cache[21] = _createTextVNode(" 优先站点 "))
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_subtitle, null, {
                  default: _withCtx(() => _cache[22] || (_cache[22] = [
                    _createTextVNode("先搜这些站，命中即停 —— 顺序就是搜索顺序")
                  ])),
                  _: 1
                }),
                _createVNode(_component_v_card_text, null, {
                  default: _withCtx(() => [
                    _createElementVNode("div", _hoisted_18, "优先顺序（" + _toDisplayString(prefDraft.value.length) + "）", 1),
                    _createVNode(_component_v_list, {
                      density: "compact",
                      class: "avh-list mb-3"
                    }, {
                      default: _withCtx(() => [
                        (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(prefDraft.value, (name, index) => {
                          return _openBlock(), _createBlock(_component_v_list_item, {
                            key: `${name}:${index}`
                          }, {
                            prepend: _withCtx(() => [
                              _createElementVNode("span", _hoisted_19, _toDisplayString(index + 1), 1)
                            ]),
                            append: _withCtx(() => [
                              _createVNode(_component_v_btn, {
                                icon: "mdi-arrow-up",
                                size: "x-small",
                                variant: "text",
                                disabled: index === 0,
                                onClick: ($event) => prefMove(index, -1)
                              }, null, 8, ["disabled", "onClick"]),
                              _createVNode(_component_v_btn, {
                                icon: "mdi-arrow-down",
                                size: "x-small",
                                variant: "text",
                                disabled: index === prefDraft.value.length - 1,
                                onClick: ($event) => prefMove(index, 1)
                              }, null, 8, ["disabled", "onClick"]),
                              _createVNode(_component_v_btn, {
                                icon: "mdi-close",
                                size: "x-small",
                                variant: "text",
                                onClick: ($event) => prefRemove(index)
                              }, null, 8, ["onClick"])
                            ]),
                            default: _withCtx(() => [
                              _createVNode(_component_v_list_item_title, null, {
                                default: _withCtx(() => [
                                  _createTextVNode(_toDisplayString(name), 1)
                                ]),
                                _: 2
                              }, 1024)
                            ]),
                            _: 2
                          }, 1024);
                        }), 128)),
                        !prefDraft.value.length ? (_openBlock(), _createBlock(_component_v_list_item, { key: 0 }, {
                          default: _withCtx(() => [
                            _createVNode(_component_v_list_item_title, { class: "text-caption text-medium-emphasis" }, {
                              default: _withCtx(() => _cache[23] || (_cache[23] = [
                                _createTextVNode(" 还没有优先站点：按下面的候选加进来。 ")
                              ])),
                              _: 1
                            })
                          ]),
                          _: 1
                        })) : _createCommentVNode("", true)
                      ]),
                      _: 1
                    }),
                    _createVNode(_component_v_divider, { class: "mb-2" }),
                    _cache[24] || (_cache[24] = _createElementVNode("div", { class: "text-caption text-medium-emphasis mb-1" }, "候选站点（点击加入优先顺序）", -1)),
                    _createElementVNode("div", _hoisted_20, [
                      (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(prefCandidates.value, (item) => {
                        return _openBlock(), _createBlock(_component_v_chip, {
                          key: item.name,
                          size: "small",
                          variant: "tonal",
                          "prepend-icon": "mdi-plus",
                          onClick: ($event) => prefAdd(item.name)
                        }, {
                          default: _withCtx(() => [
                            _createTextVNode(_toDisplayString(item.name), 1)
                          ]),
                          _: 2
                        }, 1032, ["onClick"]);
                      }), 128)),
                      !prefCandidates.value.length ? (_openBlock(), _createElementBlock("span", _hoisted_21, " 全部站点都已在优先列表里。 ")) : _createCommentVNode("", true)
                    ])
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_actions, null, {
                  default: _withCtx(() => [
                    _createVNode(_component_v_spacer),
                    _createVNode(_component_v_btn, {
                      variant: "text",
                      onClick: _cache[3] || (_cache[3] = ($event) => prefOpen.value = false)
                    }, {
                      default: _withCtx(() => _cache[25] || (_cache[25] = [
                        _createTextVNode("取消")
                      ])),
                      _: 1
                    }),
                    _createVNode(_component_v_btn, {
                      color: "primary",
                      variant: "flat",
                      onClick: prefConfirm
                    }, {
                      default: _withCtx(() => _cache[26] || (_cache[26] = [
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

const SitesPanel = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-18aef1d8"]]);

export { SitesPanel as default };
