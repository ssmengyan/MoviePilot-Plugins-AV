import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { T as Thumb } from './Thumb-DdV57qYO.js';
import { f as filledThumbs, s as scoreLevel } from './common-C2AaNZCh.js';
import { s as safeUrl } from './safeUrl-DQNyFKuT.js';
import { a as seenBadge } from './filmMemory-bAgBG8op.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

function candidateKey(cand, index) {
  const explicit = String(cand?.cid ?? "").trim();
  return explicit || `c${index}`;
}
function rowLockKey(taskId, cid) {
  return `${String(taskId ?? "")}|${String(cid ?? "")}`;
}
function candDownloadPayload(taskId, cand, index, force = false) {
  return {
    taskId: String(taskId ?? ""),
    site: String(cand?.site ?? ""),
    force: !!force,
    cid: candidateKey(cand, index)
  };
}

const {defineComponent:_defineComponent} = await importShared('vue');

const {createVNode:_createVNode,toDisplayString:_toDisplayString,withModifiers:_withModifiers,withKeys:_withKeys,createElementVNode:_createElementVNode,createTextVNode:_createTextVNode,resolveComponent:_resolveComponent,withCtx:_withCtx,openBlock:_openBlock,createElementBlock:_createElementBlock,createCommentVNode:_createCommentVNode,Fragment:_Fragment,createBlock:_createBlock,renderList:_renderList,normalizeClass:_normalizeClass,unref:_unref} = await importShared('vue');

const _hoisted_1 = { class: "avh-cand" };
const _hoisted_2 = { class: "avh-cand__head" };
const _hoisted_3 = ["aria-label", "onKeydown"];
const _hoisted_4 = { class: "avh-cand__hint avh-cand__origin" };
const _hoisted_5 = {
  key: 0,
  class: "avh-cand__hint"
};
const _hoisted_6 = {
  key: 1,
  class: "avh-cand__hint"
};
const _hoisted_7 = { class: "avh-cand__hint" };
const _hoisted_8 = {
  key: 0,
  class: "avh-receipt",
  role: "status"
};
const _hoisted_9 = {
  key: 1,
  class: "avh-receipt",
  role: "status"
};
const _hoisted_10 = { class: "avh-mobile-list" };
const _hoisted_11 = {
  key: 0,
  class: "avh-receipt"
};
const _hoisted_12 = {
  key: 0,
  class: "avh-tag"
};
const _hoisted_13 = {
  key: 1,
  class: "avh-choice__pick"
};
const _hoisted_14 = { class: "avh-choice__size" };
const _hoisted_15 = { class: "avh-choice__facts" };
const _hoisted_16 = { key: 0 };
const _hoisted_17 = {
  key: 0,
  class: "avh-choice__reason"
};
const _hoisted_18 = { class: "avh-choice__actions" };
const _hoisted_19 = { key: 0 };
const _hoisted_20 = ["href"];
const _hoisted_21 = { class: "avh-cand__table" };
const _hoisted_22 = { key: 0 };
const _hoisted_23 = {
  key: 0,
  class: "avh-tag"
};
const _hoisted_24 = {
  key: 1,
  class: "avh-tag avh-tag--ext",
  title: "来自外部 BT / 资源库接口"
};
const _hoisted_25 = { class: "avh-cand__marks" };
const _hoisted_26 = {
  key: 1,
  class: "avh-cand__hint"
};
const _hoisted_27 = ["title"];
const _hoisted_28 = ["title"];
const _hoisted_29 = { class: "avh-cand__act" };
const _hoisted_30 = ["href"];
const _hoisted_31 = { colspan: "7" };
const _hoisted_32 = { class: "avh-cand__meta" };
const _hoisted_33 = ["title"];
const _hoisted_34 = {
  key: 0,
  class: "avh-cand__date"
};
const _hoisted_35 = { key: 0 };
const _hoisted_36 = {
  colspan: "7",
  class: "avh-cand__hint avh-cand__empty"
};
const {computed,onBeforeUnmount,ref} = await importShared('vue');
const WATCHDOG_MS = 18e4;
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "CandTable",
  props: {
    task: {},
    pluginId: { default: "" },
    cancelable: { type: Boolean, default: false },
    uncertain: { type: Boolean },
    subscribeState: { default: "hidden" }
  },
  emits: ["verify", "download", "timeout", "cancel", "subscribe", "openMovie"],
  setup(__props, { expose: __expose, emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const pending = ref({});
    const cands = computed(() => Array.isArray(props.task.cands) ? props.task.cands : []);
    const passedCount = computed(() => cands.value.filter((item) => item.pass !== false).length);
    const taskId = computed(() => String(props.task.id ?? ""));
    function openMovie() {
      const number = String(props.task?.number || "");
      if (!number) return;
      emit("openMovie", { number, id: "" });
    }
    const rows = computed(() => {
      const pt = [];
      const bt = [];
      cands.value.forEach((cand, index) => {
        const row = { kind: "cand", key: candidateKey(cand, index), index, cand };
        if (cand.src === "BT") bt.push(row);
        else pt.push(row);
      });
      const out = pt.slice();
      if (bt.length) {
        if (!pt.some((row) => isPass(row.cand))) {
          out.push({ kind: "btnote", key: "bt-note", index: -1, cand: {} });
        }
        out.push(...bt);
      }
      return out;
    });
    function isExternal(cand) {
      return cand.sourceType === "external_bt";
    }
    const origin = computed(() => {
      const actor = props.task.actor ? String(props.task.actor) : "";
      if (props.task.source === "sub") return `来自订阅${actor ? `：${actor}` : ""}`;
      return `手动搜索${actor ? ` · 演员：${actor}` : ""}`;
    });
    function isPass(cand) {
      return cand.pass !== false;
    }
    function marks(cand) {
      const out = [];
      if (cand.cnsub) out.push({ text: "中字", cls: "avh-tag--on" });
      if (cand.aiUncensored) out.push({ text: "AI破解", cls: "avh-tag--ai" });
      else if (cand.uncensored) out.push({ text: "破解", cls: "avh-tag--uc" });
      if (cand.free) out.push({ text: "免费", cls: "avh-tag--free" });
      if (cand.pref) out.push({ text: "优先站", cls: "avh-tag--pref" });
      return out;
    }
    function rowClass(cand) {
      return [
        cand.picked ? "best" : "",
        isPass(cand) ? "" : "dead",
        cand.src === "BT" ? "bt" : "",
        subText(cand) ? "has-sub" : ""
      ].filter(Boolean);
    }
    function titleOf(cand) {
      return String(cand.title || "").trim();
    }
    function subText(cand) {
      return String(cand.sub || "").trim() || titleOf(cand);
    }
    function dateText(cand) {
      const match = /(\d{4}-\d{2}-\d{2})/.exec(String(cand.pubdate || ""));
      return match ? match[1] : "";
    }
    function metaTip(cand) {
      const parts = [subText(cand)];
      const title = titleOf(cand);
      if (title && title !== subText(cand)) parts.push(title);
      const date = dateText(cand);
      if (date) parts.push(date);
      return parts.filter(Boolean).join("\n");
    }
    function postUrl(cand) {
      return safeUrl(cand._page_url);
    }
    function seedersText(cand) {
      if (cand.src === "BT") return "未知";
      return String(cand.seeders === null || cand.seeders === void 0 ? "—" : cand.seeders);
    }
    function scoreText(cand) {
      if (!isPass(cand)) return "淘汰";
      return String(cand.score === null || cand.score === void 0 ? "—" : cand.score);
    }
    function lockKey(cand, index) {
      return rowLockKey(taskId.value, candidateKey(cand, index));
    }
    const watchdogs = /* @__PURE__ */ new Map();
    function disarmWatchdog(key) {
      const timer = watchdogs.get(key);
      if (timer === void 0) return;
      window.clearTimeout(timer);
      watchdogs.delete(key);
    }
    function armWatchdog(key, payload) {
      disarmWatchdog(key);
      watchdogs.set(
        key,
        window.setTimeout(() => {
          watchdogs.delete(key);
          if (!pending.value[key]) return;
          const next = { ...pending.value };
          delete next[key];
          pending.value = next;
          emit("timeout", payload);
        }, WATCHDOG_MS)
      );
    }
    const verifying = computed(() => props.uncertain || props.task.receipt === "unknown");
    function rejection(cand) {
      const reasons = (cand.breakdown || "").split(" · ").filter((part) => part.includes("✗"));
      return reasons.map((part) => part.replace("✗", "").trim()).join("、") || "未通过当前规则";
    }
    function onDownload(cand, index) {
      if (verifying.value || props.task.state === "pushed") return;
      const key = lockKey(cand, index);
      if (pending.value[key]) return;
      pending.value = { ...pending.value, [key]: true };
      const payload = candDownloadPayload(taskId.value, cand, index, !isPass(cand));
      armWatchdog(key, { taskId: payload.taskId, site: payload.site, cid: payload.cid });
      emit("download", payload);
    }
    const canceling = ref(false);
    function onCancel() {
      if (verifying.value && !window.confirm("已手动核对下载器？关闭这条待确认任务不会取消下载器中的下载。")) return;
      if (canceling.value || !taskId.value) return;
      canceling.value = true;
      emit("cancel", { taskId: taskId.value });
    }
    function clearCanceling(id) {
      if (id !== void 0 && String(id) !== taskId.value) return;
      canceling.value = false;
    }
    const pendingMark = computed(() => {
      const kind = String(props.task.pending || "");
      if (kind === "pt-only") {
        return { text: "PT/BT 待确认", color: "info", hint: "PT 没搜到，BT 兜底已关闭" };
      }
      if (kind === "none") {
        return { text: "所有源均未找到", color: "warning", hint: "PT 与 BT 都没有可用资源" };
      }
      return null;
    });
    const stateMark = computed(() => {
      const task = props.task || {};
      const states = task.states && typeof task.states === "object" ? task.states : {};
      const inLib = String(states.library || "") === "in_library";
      if (inLib) {
        return { text: "在库", color: "primary", hint: "这个番号此刻在 Emby 库里（洗版请照常选种）" };
      }
      const badge = seenBadge({
        lib: null,
        downloaded: !!task.downloaded,
        downloading: !!task.downloading || String(states.download || "") === "downloading",
        seen: task.seen
      });
      if (!badge) return null;
      const color = badge.tone === "discarded" ? "error" : badge.tone === "downloading" ? "warning" : badge.tone === "seen" ? "default" : "info";
      return { text: badge.text, color, hint: badge.tooltip };
    });
    const subscribing = ref(false);
    function onSubscribe() {
      if (subscribing.value || !taskId.value) return;
      subscribing.value = true;
      emit("subscribe", { taskId: taskId.value });
    }
    function clearSubscribing(id) {
      if (id !== void 0 && String(id) !== taskId.value) return;
      subscribing.value = false;
    }
    function clearRow(id, cid) {
      const key = rowLockKey(String(id ?? ""), String(cid ?? ""));
      disarmWatchdog(key);
      if (!pending.value[key]) return;
      const next = { ...pending.value };
      delete next[key];
      pending.value = next;
    }
    function clearAllPending() {
      watchdogs.forEach((timer) => window.clearTimeout(timer));
      watchdogs.clear();
      pending.value = {};
    }
    __expose({ clearRow, clearAllPending, clearCanceling, clearSubscribing });
    onBeforeUnmount(() => {
      watchdogs.forEach((timer) => window.clearTimeout(timer));
      watchdogs.clear();
    });
    const poster = computed(() => {
      const own = String(props.task?.thumb || "");
      if (own) return own;
      return String(filledThumbs.value[String(props.task?.number || "")] || "");
    });
    return (_ctx, _cache) => {
      const _component_v_chip = _resolveComponent("v-chip");
      const _component_v_btn = _resolveComponent("v-btn");
      return _openBlock(), _createElementBlock("div", _hoisted_1, [
        _createElementVNode("div", _hoisted_2, [
          _createVNode(Thumb, {
            class: "avh-cand__poster avh-cand__open",
            variant: "tposter",
            src: poster.value,
            alt: "无图",
            "plugin-id": _ctx.pluginId,
            title: "打开影片详情",
            onClick: openMovie
          }, null, 8, ["src", "plugin-id"]),
          _createElementVNode("div", null, [
            _createElementVNode("div", {
              class: "avh-cand__no avh-cand__open",
              title: "打开影片详情",
              role: "button",
              tabindex: "0",
              "aria-label": `打开 ${_ctx.task.number || "影片"} 详情`,
              onClick: openMovie,
              onKeydown: [
                _withKeys(_withModifiers(openMovie, ["prevent"]), ["enter"]),
                _withKeys(_withModifiers(openMovie, ["prevent"]), ["space"])
              ]
            }, _toDisplayString(_ctx.task.number || ""), 41, _hoisted_3),
            _createElementVNode("div", _hoisted_4, _toDisplayString(origin.value) + " · 搜到 " + _toDisplayString(cands.value.length) + " · 合格 " + _toDisplayString(passedCount.value), 1)
          ]),
          _cache[1] || (_cache[1] = _createElementVNode("div", { class: "avh-cand__spacer" }, null, -1)),
          stateMark.value ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
            _createVNode(_component_v_chip, {
              class: "avh-cand__mark",
              color: stateMark.value.color,
              variant: "tonal",
              size: "small",
              label: "",
              title: stateMark.value.hint
            }, {
              default: _withCtx(() => [
                _createTextVNode(_toDisplayString(stateMark.value.text), 1)
              ]),
              _: 1
            }, 8, ["color", "title"]),
            stateMark.value.hint ? (_openBlock(), _createElementBlock("span", _hoisted_5, _toDisplayString(stateMark.value.hint), 1)) : _createCommentVNode("", true)
          ], 64)) : _createCommentVNode("", true),
          _ctx.task.auto && _ctx.task.source === "sub" ? (_openBlock(), _createElementBlock("span", _hoisted_6, " 订阅为自动下载，但无候选合格 ")) : _createCommentVNode("", true),
          pendingMark.value ? (_openBlock(), _createElementBlock(_Fragment, { key: 2 }, [
            _createVNode(_component_v_chip, {
              class: "avh-cand__mark",
              color: pendingMark.value.color,
              variant: "tonal",
              size: "small",
              label: ""
            }, {
              default: _withCtx(() => [
                _createTextVNode(_toDisplayString(pendingMark.value.text), 1)
              ]),
              _: 1
            }, 8, ["color"]),
            _createElementVNode("span", _hoisted_7, _toDisplayString(pendingMark.value.hint), 1)
          ], 64)) : _createCommentVNode("", true),
          _ctx.subscribeState !== "hidden" ? (_openBlock(), _createBlock(_component_v_btn, {
            key: 3,
            class: "avh-cand__subscribe",
            variant: "outlined",
            size: "small",
            disabled: _ctx.subscribeState === "done",
            loading: subscribing.value,
            title: "等这部片有资源时自动下载（订阅检查会盯它）",
            onClick: _withModifiers(onSubscribe, ["stop"])
          }, {
            default: _withCtx(() => [
              _createTextVNode(_toDisplayString(_ctx.subscribeState === "done" ? "已订阅" : "📌 订阅该影片"), 1)
            ]),
            _: 1
          }, 8, ["disabled", "loading"])) : _createCommentVNode("", true),
          _ctx.cancelable ? (_openBlock(), _createBlock(_component_v_btn, {
            key: 4,
            class: "avh-cand__cancel",
            variant: "outlined",
            size: "small",
            color: "error",
            loading: canceling.value,
            title: "不再等这部片：从待确认里移除（想找回就重新搜一次）",
            onClick: _withModifiers(onCancel, ["stop"])
          }, {
            default: _withCtx(() => [
              _createTextVNode(_toDisplayString(verifying.value ? "结束核对" : "取消任务"), 1)
            ]),
            _: 1
          }, 8, ["loading"])) : _createCommentVNode("", true)
        ]),
        verifying.value ? (_openBlock(), _createElementBlock("div", _hoisted_8, [
          _cache[3] || (_cache[3] = _createTextVNode(" 回执待核实，请先检查下载器。核对时只刷新进度。 ")),
          _createVNode(_component_v_btn, {
            color: "primary",
            variant: "tonal",
            onClick: _cache[0] || (_cache[0] = ($event) => emit("verify"))
          }, {
            default: _withCtx(() => _cache[2] || (_cache[2] = [
              _createTextVNode("核对下载状态")
            ])),
            _: 1
          })
        ])) : _ctx.task.state === "pushed" ? (_openBlock(), _createElementBlock("div", _hoisted_9, "已提交下载，可在「下载」查看进度")) : (_openBlock(), _createElementBlock("div", {
          key: 2,
          class: _normalizeClass(["avh-cand__scroll", { "has-choices": cands.value.length }])
        }, [
          _createElementVNode("div", _hoisted_10, [
            (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(rows.value, (row) => {
              return _openBlock(), _createElementBlock(_Fragment, {
                key: row.key
              }, [
                row.kind === "btnote" ? (_openBlock(), _createElementBlock("div", _hoisted_11, "PT 没有合格候选，以下为 BT 磁力兜底")) : (_openBlock(), _createElementBlock("article", {
                  key: 1,
                  class: _normalizeClass(["avh-choice", rowClass(row.cand)])
                }, [
                  _createElementVNode("header", null, [
                    _createElementVNode("strong", null, _toDisplayString(row.cand.site || row.cand.src || "未知站点"), 1),
                    row.cand.src === "BT" ? (_openBlock(), _createElementBlock("span", _hoisted_12, _toDisplayString(isExternal(row.cand) ? "外部 BT" : "BT"), 1)) : _createCommentVNode("", true),
                    row.cand.picked && isPass(row.cand) ? (_openBlock(), _createElementBlock("span", _hoisted_13, "规则推荐")) : _createCommentVNode("", true),
                    _createElementVNode("span", _hoisted_14, _toDisplayString(row.cand.size || "大小未知"), 1)
                  ]),
                  _createElementVNode("div", _hoisted_15, [
                    _createElementVNode("span", null, "做种 " + _toDisplayString(seedersText(row.cand)), 1),
                    row.cand.spec ? (_openBlock(), _createElementBlock("span", _hoisted_16, _toDisplayString(row.cand.spec), 1)) : _createCommentVNode("", true),
                    (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(marks(row.cand), (mark) => {
                      return _openBlock(), _createElementBlock("span", {
                        key: mark.text,
                        class: _normalizeClass(["avh-tag", mark.cls])
                      }, _toDisplayString(mark.text), 3);
                    }), 128))
                  ]),
                  !isPass(row.cand) ? (_openBlock(), _createElementBlock("div", _hoisted_17, _toDisplayString(rejection(row.cand)), 1)) : _createCommentVNode("", true),
                  _createElementVNode("div", _hoisted_18, [
                    _createElementVNode("details", null, [
                      _cache[4] || (_cache[4] = _createElementVNode("summary", null, "规则依据", -1)),
                      _createElementVNode("div", null, "匹配分 " + _toDisplayString(scoreText(row.cand)) + " · " + _toDisplayString(row.cand.breakdown || "暂无明细"), 1),
                      _createElementVNode("div", null, _toDisplayString(subText(row.cand)), 1),
                      row.cand.title && row.cand.title !== subText(row.cand) ? (_openBlock(), _createElementBlock("div", _hoisted_19, _toDisplayString(row.cand.title), 1)) : _createCommentVNode("", true),
                      _createElementVNode("div", null, _toDisplayString(dateText(row.cand)), 1)
                    ]),
                    postUrl(row.cand) ? (_openBlock(), _createElementBlock("a", {
                      key: 0,
                      href: postUrl(row.cand),
                      target: "_blank",
                      rel: "noopener noreferrer"
                    }, "原帖", 8, _hoisted_20)) : _createCommentVNode("", true),
                    _createVNode(_component_v_btn, {
                      variant: isPass(row.cand) ? "flat" : "outlined",
                      color: isPass(row.cand) ? "primary" : "warning",
                      loading: !!pending.value[lockKey(row.cand, row.index)],
                      onClick: _withModifiers(($event) => onDownload(row.cand, row.index), ["stop"])
                    }, {
                      default: _withCtx(() => [
                        _createTextVNode(_toDisplayString(isPass(row.cand) ? "下载此版" : "仍要下载"), 1)
                      ]),
                      _: 2
                    }, 1032, ["variant", "color", "loading", "onClick"])
                  ])
                ], 2))
              ], 64);
            }), 128))
          ]),
          _createElementVNode("table", _hoisted_21, [
            _cache[9] || (_cache[9] = _createElementVNode("colgroup", null, [
              _createElementVNode("col", { class: "avh-cand__col-site" }),
              _createElementVNode("col", { class: "avh-cand__col-mark" }),
              _createElementVNode("col", { class: "avh-cand__col-spec" }),
              _createElementVNode("col", { class: "avh-cand__col-size" }),
              _createElementVNode("col", { class: "avh-cand__col-seed" }),
              _createElementVNode("col", { class: "avh-cand__col-score" }),
              _createElementVNode("col", { class: "avh-cand__col-act" })
            ], -1)),
            _cache[10] || (_cache[10] = _createElementVNode("thead", null, [
              _createElementVNode("tr", null, [
                _createElementVNode("th", null, "站点"),
                _createElementVNode("th", null, "标记"),
                _createElementVNode("th", null, "规格"),
                _createElementVNode("th", null, "大小"),
                _createElementVNode("th", null, "做种"),
                _createElementVNode("th", null, "匹配分"),
                _createElementVNode("th", { class: "avh-cand__act" }, "操作")
              ])
            ], -1)),
            _createElementVNode("tbody", null, [
              (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(rows.value, (row) => {
                return _openBlock(), _createElementBlock(_Fragment, {
                  key: row.key
                }, [
                  row.kind === "btnote" ? (_openBlock(), _createElementBlock("tr", _hoisted_22, _cache[5] || (_cache[5] = [
                    _createElementVNode("td", {
                      colspan: "7",
                      class: "avh-cand__hint avh-cand__btnote"
                    }, " — PT 没有合格候选，以下为 BT 磁力兜底 — ", -1)
                  ]))) : (_openBlock(), _createElementBlock(_Fragment, { key: 1 }, [
                    _createElementVNode("tr", {
                      class: _normalizeClass(rowClass(row.cand))
                    }, [
                      _createElementVNode("td", null, [
                        row.cand.src === "BT" ? (_openBlock(), _createElementBlock("span", _hoisted_23, "BT")) : _createCommentVNode("", true),
                        isExternal(row.cand) ? (_openBlock(), _createElementBlock("span", _hoisted_24, "外部源")) : _createCommentVNode("", true),
                        _createTextVNode(" " + _toDisplayString(row.cand.site || ""), 1)
                      ]),
                      _createElementVNode("td", _hoisted_25, [
                        marks(row.cand).length ? (_openBlock(true), _createElementBlock(_Fragment, { key: 0 }, _renderList(marks(row.cand), (mark) => {
                          return _openBlock(), _createElementBlock("span", {
                            key: mark.text,
                            class: _normalizeClass(["avh-tag", mark.cls])
                          }, _toDisplayString(mark.text), 3);
                        }), 128)) : (_openBlock(), _createElementBlock("span", _hoisted_26, "—"))
                      ]),
                      _createElementVNode("td", {
                        class: "avh-cand__spec",
                        title: row.cand.spec || ""
                      }, _toDisplayString(row.cand.spec || ""), 9, _hoisted_27),
                      _createElementVNode("td", null, _toDisplayString(row.cand.size || ""), 1),
                      _createElementVNode("td", null, _toDisplayString(seedersText(row.cand)), 1),
                      _createElementVNode("td", {
                        title: row.cand.breakdown || ""
                      }, [
                        _createElementVNode("span", {
                          class: _normalizeClass(["avh-score", `avh-score--${_unref(scoreLevel)(row.cand.score, isPass(row.cand))}`])
                        }, _toDisplayString(scoreText(row.cand)), 3)
                      ], 8, _hoisted_28),
                      _createElementVNode("td", _hoisted_29, [
                        postUrl(row.cand) ? (_openBlock(), _createElementBlock("a", {
                          key: 0,
                          class: "avh-cand__post",
                          href: postUrl(row.cand),
                          target: "_blank",
                          rel: "noopener noreferrer",
                          title: "打开发布页：发布者、简介、截图等"
                        }, "原帖", 8, _hoisted_30)) : _createCommentVNode("", true),
                        isPass(row.cand) ? (_openBlock(), _createBlock(_component_v_btn, {
                          key: 1,
                          class: "avh-cand__dl",
                          variant: "outlined",
                          size: "small",
                          loading: !!pending.value[lockKey(row.cand, row.index)],
                          onClick: _withModifiers(($event) => onDownload(row.cand, row.index), ["stop"])
                        }, {
                          default: _withCtx(() => _cache[6] || (_cache[6] = [
                            _createTextVNode("下载")
                          ])),
                          _: 2
                        }, 1032, ["loading", "onClick"])) : (_openBlock(), _createBlock(_component_v_btn, {
                          key: 2,
                          class: "avh-cand__dl",
                          variant: "outlined",
                          size: "small",
                          title: row.cand.breakdown || "",
                          loading: !!pending.value[lockKey(row.cand, row.index)],
                          onClick: _withModifiers(($event) => onDownload(row.cand, row.index), ["stop"])
                        }, {
                          default: _withCtx(() => _cache[7] || (_cache[7] = [
                            _createTextVNode("仍要下载")
                          ])),
                          _: 2
                        }, 1032, ["title", "loading", "onClick"]))
                      ])
                    ], 2),
                    subText(row.cand) ? (_openBlock(), _createElementBlock("tr", {
                      key: 0,
                      class: _normalizeClass(["avh-cand__sub", ...rowClass(row.cand)])
                    }, [
                      _createElementVNode("td", _hoisted_31, [
                        _createElementVNode("div", _hoisted_32, [
                          _createElementVNode("span", {
                            class: "avh-cand__ttl",
                            title: metaTip(row.cand)
                          }, _toDisplayString(subText(row.cand)), 9, _hoisted_33),
                          dateText(row.cand) ? (_openBlock(), _createElementBlock("span", _hoisted_34, _toDisplayString(dateText(row.cand)), 1)) : _createCommentVNode("", true)
                        ])
                      ])
                    ], 2)) : _createCommentVNode("", true)
                  ], 64))
                ], 64);
              }), 128)),
              !cands.value.length ? (_openBlock(), _createElementBlock("tr", _hoisted_35, [
                _createElementVNode("td", _hoisted_36, [
                  _cache[8] || (_cache[8] = _createElementVNode("span", null, "没有搜到任何候选", -1)),
                  _ctx.subscribeState !== "hidden" ? (_openBlock(), _createBlock(_component_v_btn, {
                    key: 0,
                    class: "avh-cand__subscribe avh-cand__subscribe--empty",
                    variant: "tonal",
                    color: "primary",
                    size: "small",
                    disabled: _ctx.subscribeState === "done" || !taskId.value,
                    loading: subscribing.value,
                    title: _ctx.subscribeState === "done" ? "这个番号已经订阅过了，订阅检查会继续盯它" : "建一条番号订阅，下一次订阅检查自动搜它，搜到合格资源按规则自动下载",
                    onClick: _withModifiers(onSubscribe, ["stop"])
                  }, {
                    default: _withCtx(() => [
                      _createTextVNode(_toDisplayString(_ctx.subscribeState === "done" ? "✓ 已订阅该影片" : "📌 转到订阅并自动搜索"), 1)
                    ]),
                    _: 1
                  }, 8, ["disabled", "loading", "title"])) : _createCommentVNode("", true)
                ])
              ])) : _createCommentVNode("", true)
            ])
          ])
        ], 2))
      ]);
    };
  }
});

const CandTable = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-70e90a37"]]);

export { CandTable as C };
