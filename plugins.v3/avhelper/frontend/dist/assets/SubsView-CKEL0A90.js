import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import RulePanel from './RulePanel-PutQ99xv.js';
import { h as hostToast, u as unwrap, e as errorText } from './usePluginApi-BrvGqySZ.js';
import { E as EmptyState } from './EmptyState-Bjwtkp8F.js';
import { u as useHostConfirm } from './useHostDialogs-BAe2sF63.js';
import { r as requestSettingsSection } from './settingsJump-CctRPjh8.js';
import { q as toRuleState, r as versionOptions, u as versionChoice } from './settingsModel-Co03dH0l.js';
import { s as shortTime } from './storeTypes-BHZWATPw.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {createElementVNode:_createElementVNode,createTextVNode:_createTextVNode,resolveComponent:_resolveComponent,withCtx:_withCtx,createVNode:_createVNode,toDisplayString:_toDisplayString,openBlock:_openBlock,createBlock:_createBlock,createCommentVNode:_createCommentVNode,renderList:_renderList,Fragment:_Fragment,createElementBlock:_createElementBlock,normalizeClass:_normalizeClass,withModifiers:_withModifiers,withKeys:_withKeys} = await importShared('vue');

const _hoisted_1 = { class: "avh-subs" };
const _hoisted_2 = { class: "avh-subs__toolbar" };
const _hoisted_3 = { class: "avh-subs__rulecard" };
const _hoisted_4 = { class: "avh-subs__rulehd" };
const _hoisted_5 = { class: "avh-subs__hint mb-2" };
const _hoisted_6 = { class: "avh-subs__rulegrid" };
const _hoisted_7 = { class: "avh-subs__rulelabel" };
const _hoisted_8 = { key: 1 };
const _hoisted_9 = { class: "avh-sub__hd" };
const _hoisted_10 = { class: "avh-sub__main" };
const _hoisted_11 = ["title", "role", "tabindex", "aria-label", "onClick", "onKeydown"];
const _hoisted_12 = { class: "avh-subs__hint avh-sub__rule" };
const _hoisted_13 = { class: "avh-subs__hint avh-sub__stat" };
const _hoisted_14 = { class: "avh-sub__right" };
const _hoisted_15 = {
  class: "avh-impact",
  "aria-live": "polite"
};
const _hoisted_16 = { key: 0 };
const _hoisted_17 = { key: 1 };
const _hoisted_18 = { key: 2 };
const {computed,ref,watch,onBeforeUnmount} = await importShared('vue');
const ALL = "__all__";
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "SubsView",
  props: {
    store: {},
    pluginId: { default: "" },
    api: { default: null },
    toast: {}
  },
  emits: ["switch", "refreshSide", "openActor", "openMovie"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const t = hostToast(props.toast);
    const confirm = useHostConfirm();
    const checking = ref("");
    const subs = computed(
      () => Array.isArray(props.store.subs.value) ? props.store.subs.value : []
    );
    const hasSubs = computed(() => subs.value.length > 0);
    function ruleSummary(raw) {
      const r = toRuleState(raw);
      return (r.res === "only4k" ? "仅 4K" : r.res === "2160p" ? "4K 优先" : "1080P 优先") + (r.versionFilter !== "any" ? " · " + versionOptions[r.versionFilter] : "") + (r.preferAiUncensored && r.versionFilter !== "ai" ? " · AI 破解优先" : "") + (r.preferPtOverBt ? " · PT 优先" : "") + (r.mustCnsub ? " · 必须中字" : "") + (r.preferUncensored ? " · 破解优先" : "") + (r.allow4k ? " · 4K 择优" : "") + ` · 做种≥${r.minSeeders || 0}` + (r.btMode === "always" ? " · 同查外部 BT" : r.btFallback ? " · BT 兜底" : " · 仅 PT") + ` · ${r.trigger === "auto" ? "命中自动下载" : "命中仅通知"}` + ((r.sites || []).length ? ` · 限 ${(r.sites || []).length} 站` : "");
    }
    function subRule(sub) {
      return toRuleState(sub.rule);
    }
    function lastText(sub) {
      const raw = String(sub.last || "");
      return raw ? shortTime(raw) : "—";
    }
    function hitsText(sub) {
      return Number(sub.result?.matches) || 0;
    }
    function typeIcon(sub) {
      return sub.type === "actor" ? "mdi-account" : "mdi-movie-open";
    }
    function rowKey(sub, index) {
      return String(sub.id ?? `${sub.type || ""}:${sub.name || ""}#${index}`);
    }
    function labelOf(sub) {
      return String(sub.name || sub.id || "");
    }
    function openTarget(sub) {
      const name = String(sub.name || "");
      if (!name) return;
      if (sub.type === "actor") {
        emit("openActor", name);
        return;
      }
      if (sub.type === "number") emit("openMovie", { number: name, id: "" });
    }
    const RES_LABELS = {
      "1080p": "1080P 优先",
      "2160p": "4K 优先",
      only4k: "仅 4K"
    };
    const resText = computed(() => {
      const value = String(props.store.rule.value.res || "1080p");
      return RES_LABELS[value] || value;
    });
    const ruleRows = computed(() => {
      const r = toRuleState(props.store.rule.value);
      return [
        { label: "必须中文字幕", text: r.mustCnsub ? "开" : "关", on: !!r.mustCnsub },
        { label: "版本策略", text: versionOptions[versionChoice(r)], on: versionChoice(r) !== "any" },
        ...r.versionFilter === "ai" ? [] : [{ label: "AI 破解（LTX）优先", text: r.preferAiUncensored ? "开" : "关", on: !!r.preferAiUncensored }],
        { label: "允许 4K 择优", text: r.allow4k ? "开" : "关", on: !!r.allow4k },
        { label: "做种数下限", text: `${r.minSeeders || 0} 个`, on: false },
        { label: "PT 搜不到时允许 BT 磁力兜底", text: r.btFallback ? "开" : "关", on: !!r.btFallback },
        {
          label: "命中后自动下载",
          text: r.trigger === "auto" ? "自动下载" : "仅通知",
          on: r.trigger === "auto"
        },
        { label: "每日检查上限", text: `${r.maxPerDay || 6} 次`, on: false },
        {
          label: "搜索站点范围",
          text: (r.sites || []).length ? `限 ${(r.sites || []).length} 站` : "全部站点",
          on: false
        }
      ];
    });
    const checkBusy = computed(() => checking.value !== "");
    async function runCheck(target) {
      if (checkBusy.value) return;
      const all = target === ALL;
      checking.value = target;
      t.info(all ? "正在检查全部订阅…" : `正在检查 ${target}`);
      try {
        const res = await props.store.runCheck(all ? "" : target);
        if (!res.ok) {
          t.warning(`检查失败：${res.message || "请稍后重试"}`);
          return;
        }
        if (res.kind === "limited") {
          t.warning(res.message || "距上次检查不足间隔，已跳过");
        } else {
          t.success("检查完成");
          t.info(res.message || "检查完成");
        }
        emit("refreshSide");
      } finally {
        checking.value = "";
      }
    }
    async function onUnsubscribe(sub) {
      const id = String(sub.id ?? "");
      if (!id) {
        t.warning("取消失败");
        t.info("这条订阅缺少 id，无法删除");
        return;
      }
      const name = labelOf(sub);
      const ok = await confirm({
        type: "warn",
        title: "取消订阅",
        content: `将取消订阅「${name}」，之后的订阅检查不再包含它。此操作不可恢复，需要时得重新订阅。确认继续？`,
        confirmText: "取消订阅",
        cancelText: "先留着"
      });
      if (!ok) return;
      const res = await props.store.unsubscribe(id);
      if (!res.ok) {
        t.warning(res.message || "取消订阅失败，请稍后重试");
        return;
      }
      t.warning("已取消订阅");
      t.info(`id=${id}${name && name !== id ? ` · ${name}` : ""}`);
      emit("refreshSide");
    }
    const editing = ref(null);
    const localRule = ref(toRuleState(null));
    const savingOne = ref(false);
    const preview = ref(null);
    const previewError = ref("");
    let revision = 0;
    let timer;
    function editRule(sub) {
      localRule.value = toRuleState(sub.rule);
      editing.value = sub;
    }
    async function submitRule(action) {
      const sub = editing.value;
      if (!sub || !props.api?.post || savingOne.value) return;
      const ticket = ++revision;
      if (action === "update") savingOne.value = true;
      try {
        const raw = await props.api.post("plugin/subs", { action, id: sub.id, rule: { ...localRule.value } });
        const result = unwrap(raw);
        if (ticket !== revision || !editing.value) return;
        if (!result?.success) throw Error(result?.message || "未收到有效回执");
        if (action === "preview") preview.value = result;
        else {
          props.store.gate.invalidate();
          props.store.subs.value = result.subs;
          editing.value = null;
          t.success("已保存这条订阅的规则");
          emit("refreshSide");
        }
      } catch (err) {
        if (ticket !== revision) return;
        if (action === "preview") previewError.value = errorText(err);
        else t.error(errorText(err));
      } finally {
        if (action === "update") savingOne.value = false;
      }
    }
    watch([editing, localRule], () => {
      revision++;
      clearTimeout(timer);
      preview.value = null;
      previewError.value = "";
      if (editing.value) timer = setTimeout(() => void submitRule("preview"), 260);
    }, { deep: true });
    onBeforeUnmount(() => {
      clearTimeout(timer);
      revision++;
    });
    function goRuleSettings() {
      requestSettingsSection("rule");
      emit("switch");
    }
    return (_ctx, _cache) => {
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_alert = _resolveComponent("v-alert");
      const _component_v_icon = _resolveComponent("v-icon");
      const _component_v_card_title = _resolveComponent("v-card-title");
      const _component_v_card_text = _resolveComponent("v-card-text");
      const _component_v_spacer = _resolveComponent("v-spacer");
      const _component_v_card_actions = _resolveComponent("v-card-actions");
      const _component_v_card = _resolveComponent("v-card");
      const _component_v_dialog = _resolveComponent("v-dialog");
      return _openBlock(), _createElementBlock("div", _hoisted_1, [
        _createElementVNode("div", _hoisted_2, [
          _cache[6] || (_cache[6] = _createElementVNode("div", { class: "avh-subs__spacer" }, null, -1)),
          _createVNode(_component_v_btn, {
            variant: "outlined",
            size: "small",
            "prepend-icon": "mdi-lightning-bolt",
            loading: checking.value === ALL,
            disabled: checkBusy.value || !hasSubs.value,
            onClick: _cache[0] || (_cache[0] = ($event) => runCheck(ALL))
          }, {
            default: _withCtx(() => _cache[5] || (_cache[5] = [
              _createTextVNode("检查一次")
            ])),
            _: 1
          }, 8, ["loading", "disabled"])
        ]),
        _ctx.store.checkSummary.value?.text ? (_openBlock(), _createBlock(_component_v_alert, {
          key: 0,
          variant: "tonal",
          density: "compact",
          class: "mb-3",
          role: "status"
        }, {
          default: _withCtx(() => [
            _createElementVNode("b", null, "最近一轮 · " + _toDisplayString(_ctx.store.checkSummary.value.at), 1),
            _createElementVNode("div", null, _toDisplayString(_ctx.store.checkSummary.value.text), 1)
          ]),
          _: 1
        })) : _createCommentVNode("", true),
        _createElementVNode("details", _hoisted_3, [
          _cache[9] || (_cache[9] = _createElementVNode("summary", null, "默认规则 · 手动搜索与新建订阅", -1)),
          _createElementVNode("div", _hoisted_4, [
            _cache[8] || (_cache[8] = _createElementVNode("div", { class: "avh-subs__ruletitle" }, "已有订阅保留各自的规则", -1)),
            _createVNode(_component_v_btn, {
              variant: "tonal",
              color: "primary",
              size: "small",
              "prepend-icon": "mdi-cog-outline",
              onClick: goRuleSettings
            }, {
              default: _withCtx(() => _cache[7] || (_cache[7] = [
                _createTextVNode("编辑默认规则")
              ])),
              _: 1
            })
          ]),
          _createElementVNode("div", _hoisted_5, "分辨率策略：" + _toDisplayString(resText.value), 1),
          _createElementVNode("div", _hoisted_6, [
            (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(ruleRows.value, (row) => {
              return _openBlock(), _createElementBlock("div", {
                key: row.label,
                class: "avh-subs__ruleitem"
              }, [
                _createElementVNode("span", _hoisted_7, _toDisplayString(row.label), 1),
                _createElementVNode("span", {
                  class: _normalizeClass(["avh-subs__rulevalue", { "avh-subs__rulevalue--on": row.on }])
                }, _toDisplayString(row.text), 3)
              ]);
            }), 128))
          ])
        ]),
        hasSubs.value ? (_openBlock(), _createElementBlock("div", _hoisted_8, [
          (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(subs.value, (sub, index) => {
            return _openBlock(), _createElementBlock("div", {
              key: rowKey(sub, index),
              class: "avh-sub"
            }, [
              _createElementVNode("div", _hoisted_9, [
                _createVNode(_component_v_icon, {
                  icon: typeIcon(sub),
                  size: "20",
                  class: "avh-sub__icon"
                }, null, 8, ["icon"]),
                _createElementVNode("div", _hoisted_10, [
                  _createElementVNode("div", {
                    class: _normalizeClass(["avh-sub__name", { "avh-sub__name--link": sub.type === "actor" || sub.type === "number" }]),
                    title: sub.type === "actor" ? "打开演员作品史" : sub.type === "number" ? "打开影片详情" : "",
                    role: sub.type === "actor" || sub.type === "number" ? "button" : void 0,
                    tabindex: sub.type === "actor" || sub.type === "number" ? 0 : void 0,
                    "aria-label": sub.type === "actor" ? `打开 ${sub.name} 的作品史` : sub.type === "number" ? `打开 ${sub.name} 的影片详情` : void 0,
                    onClick: ($event) => openTarget(sub),
                    onKeydown: [
                      _withKeys(_withModifiers(($event) => openTarget(sub), ["prevent"]), ["enter"]),
                      _withKeys(_withModifiers(($event) => openTarget(sub), ["prevent"]), ["space"])
                    ]
                  }, _toDisplayString(sub.name), 43, _hoisted_11),
                  _createElementVNode("div", _hoisted_12, _toDisplayString(ruleSummary(subRule(sub))), 1),
                  _createElementVNode("div", _hoisted_13, [
                    sub.result?.status ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
                      _createElementVNode("b", {
                        class: _normalizeClass({ "text-warning": sub.result.status !== "completed" })
                      }, _toDisplayString(sub.result.detail), 3),
                      _createTextVNode(" · 检查 " + _toDisplayString(sub.result.checks) + " 次 · 命中 " + _toDisplayString(hitsText(sub)) + " 次 ", 1)
                    ], 64)) : sub.hits ? (_openBlock(), _createElementBlock(_Fragment, { key: 1 }, [
                      _createTextVNode("旧版累计 " + _toDisplayString(sub.hits) + " 次（含未命中）", 1)
                    ], 64)) : _createCommentVNode("", true),
                    _createTextVNode(" " + _toDisplayString(sub.last ? " 上次检查 " + lastText(sub) : " 尚未检查"), 1)
                  ])
                ]),
                _createElementVNode("div", _hoisted_14, [
                  _createVNode(_component_v_btn, {
                    size: "small",
                    variant: "tonal",
                    color: "primary",
                    onClick: _withModifiers(($event) => editRule(sub), ["stop"])
                  }, {
                    default: _withCtx(() => _cache[10] || (_cache[10] = [
                      _createTextVNode("仅修改此订阅")
                    ])),
                    _: 2
                  }, 1032, ["onClick"]),
                  _createVNode(_component_v_btn, {
                    variant: "outlined",
                    size: "small",
                    loading: checking.value === String(sub.name || ""),
                    disabled: checkBusy.value,
                    onClick: _withModifiers(($event) => runCheck(String(sub.name || "")), ["stop"])
                  }, {
                    default: _withCtx(() => _cache[11] || (_cache[11] = [
                      _createTextVNode("检查")
                    ])),
                    _: 2
                  }, 1032, ["loading", "disabled", "onClick"]),
                  _createVNode(_component_v_btn, {
                    variant: "outlined",
                    color: "error",
                    size: "small",
                    disabled: checkBusy.value,
                    onClick: _withModifiers(($event) => onUnsubscribe(sub), ["stop"])
                  }, {
                    default: _withCtx(() => _cache[12] || (_cache[12] = [
                      _createTextVNode("取消")
                    ])),
                    _: 2
                  }, 1032, ["disabled", "onClick"])
                ])
              ])
            ]);
          }), 128))
        ])) : (_openBlock(), _createBlock(EmptyState, {
          key: 2,
          text: "还没有订阅"
        })),
        _createVNode(_component_v_dialog, {
          "model-value": !!editing.value,
          "max-width": "760",
          scrollable: "",
          persistent: savingOne.value,
          "onUpdate:modelValue": _cache[4] || (_cache[4] = (value) => {
            if (!value && !savingOne.value) editing.value = null;
          })
        }, {
          default: _withCtx(() => [
            editing.value ? (_openBlock(), _createBlock(_component_v_card, { key: 0 }, {
              default: _withCtx(() => [
                _createVNode(_component_v_card_title, null, {
                  default: _withCtx(() => [
                    _createTextVNode("仅修改此订阅 · " + _toDisplayString(editing.value.name), 1)
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_text, null, {
                  default: _withCtx(() => [
                    _createVNode(RulePanel, {
                      rule: localRule.value,
                      "policy-min-interval": 240,
                      "site-scope-count": localRule.value.sites.length,
                      "site-options": _ctx.store.sites.value,
                      "sites-loaded": true,
                      "downloader-options": _ctx.store.downloaders.value,
                      onPatch: _cache[1] || (_cache[1] = (patch) => Object.assign(localRule.value, patch))
                    }, null, 8, ["rule", "site-scope-count", "site-options", "downloader-options"])
                  ]),
                  _: 1
                }),
                _createElementVNode("div", _hoisted_15, [
                  previewError.value ? (_openBlock(), _createElementBlock("div", _hoisted_16, "预览失败 · " + _toDisplayString(previewError.value), 1)) : !preview.value ? (_openBlock(), _createElementBlock("div", _hoisted_17, "正在用已有候选试算…")) : !preview.value.total ? (_openBlock(), _createElementBlock("div", _hoisted_18, "暂无历史候选可供比较。保存后从下次检查起生效。")) : (_openBlock(), _createElementBlock(_Fragment, { key: 3 }, [
                    _createElementVNode("strong", null, "已有 " + _toDisplayString(preview.value.total) + " 条候选 · 合格 " + _toDisplayString(preview.value.before.passed) + " → " + _toDisplayString(preview.value.after.passed), 1),
                    (_openBlock(), _createElementBlock(_Fragment, null, _renderList(["before", "after"], (phase) => {
                      return _createElementVNode("div", { key: phase }, [
                        _createTextVNode(_toDisplayString(phase === "before" ? "修改前" : "修改后") + " · " + _toDisplayString(preview.value[phase].pick || "无推荐") + " ", 1),
                        (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(preview.value[phase].reasons, (count, why) => {
                          return _openBlock(), _createElementBlock("span", { key: why }, " · " + _toDisplayString(why) + " × " + _toDisplayString(count), 1);
                        }), 128))
                      ]);
                    }), 64)),
                    _cache[13] || (_cache[13] = _createElementVNode("small", null, "仅重算已有候选，不会搜索或提交下载。", -1))
                  ], 64))
                ]),
                _createVNode(_component_v_card_actions, null, {
                  default: _withCtx(() => [
                    _createVNode(_component_v_spacer),
                    _createVNode(_component_v_btn, {
                      disabled: savingOne.value,
                      onClick: _cache[2] || (_cache[2] = ($event) => editing.value = null)
                    }, {
                      default: _withCtx(() => _cache[14] || (_cache[14] = [
                        _createTextVNode("取消")
                      ])),
                      _: 1
                    }, 8, ["disabled"]),
                    _createVNode(_component_v_btn, {
                      color: "primary",
                      variant: "flat",
                      loading: savingOne.value,
                      onClick: _cache[3] || (_cache[3] = ($event) => submitRule("update"))
                    }, {
                      default: _withCtx(() => _cache[15] || (_cache[15] = [
                        _createTextVNode("保存此订阅")
                      ])),
                      _: 1
                    }, 8, ["loading"])
                  ]),
                  _: 1
                })
              ]),
              _: 1
            })) : _createCommentVNode("", true)
          ]),
          _: 1
        }, 8, ["model-value", "persistent"])
      ]);
    };
  }
});

const SubsView = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-f7c6525d"]]);

export { SubsView as default };
