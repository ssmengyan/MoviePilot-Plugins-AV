import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { E as EmptyState } from './EmptyState-Bjwtkp8F.js';
import { E as ErrorState } from './ErrorState-BgZeG7NP.js';
import { T as Thumb, c as createImageQueue, P as PREVIEW_CONCURRENCY } from './Thumb-DdV57qYO.js';
import { u as useEscLayer } from './useEscLayer-DCD9d3z2.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';
import { h as hostToast } from './usePluginApi-BrvGqySZ.js';
import { s as splitActorName } from './actorName-Dwo9_xIK.js';
import { c as createLibraryRefresher } from './libraryRefresh-DvEf7hub.js';
import { n as normKey } from './downloadHistory-CjN2bPbL.js';
import { p as pushBottomToast, a as playBottomToasts } from './bottomToast-C087uttk.js';
import { c as cssUrl } from './cssUrl-BPDSSGOV.js';
import { s as safeUrl } from './safeUrl-DQNyFKuT.js';
import { c as cachedDetail, l as longStateOf, p as putDetailError, b as putDetail, e as dropLong, f as putLongState, g as fetchLongUrl, s as setLongUrl, d as dropDetail } from './prefetchDetail-rpwuFf2p.js';
import { r as rankCache } from './discoverCache-Bgl4peF-.js';
import { e as enterWithoutComposition } from './ime-SA9N_lJM.js';
import { s as syncMemoryAcrossCaches } from './memorySync-BOsEXfUc.js';
import { m as mergeSeed } from './detailSeed-PcdXsAPZ.js';
import { a as seenBadge, g as seenTooltip, f as memoryResponse, d as duplicateConfirmMessage } from './filmMemory-bAgBG8op.js';
import { u as useHostConfirm } from './useHostDialogs-BAe2sF63.js';
import { j as squareOf, t as torrent4k, i as comparisonLabel, c as ptDownloadState, h as submitPtDownload } from './ptSquareCache-Br2XFBlq.js';

const LIGHTBOX_SCALE_MIN = 1;
const LIGHTBOX_SCALE_MAX = 8;
const LIGHTBOX_FIT_WIDTH_RATIO = 0.94;
const LIGHTBOX_FIT_HEIGHT_RATIO = 0.92;
const TALL_IMAGE_RATIO = 2.2;
const DOUBLE_CLICK_SCALE = 2.5;
const FIT_WIDTH_VIEWPORT_RATIO = 0.78;
const WHEEL_ZOOM_FACTOR = 1.18;
const SNAP_BACK_SCALE = 1.03;
const DRAG_CLICK_TOLERANCE = 4;
function extent(value) {
  return Number.isFinite(value) && value > 0 ? value : 0;
}
function clampScale(scale) {
  if (!Number.isFinite(scale)) return LIGHTBOX_SCALE_MIN;
  return Math.min(Math.max(scale, LIGHTBOX_SCALE_MIN), LIGHTBOX_SCALE_MAX);
}
function baseDisplaySize(view, natural) {
  const naturalWidth = extent(natural.width);
  const naturalHeight = extent(natural.height);
  if (!naturalWidth || !naturalHeight) return { width: 0, height: 0 };
  const factor = Math.min(
    1,
    extent(view.width) * LIGHTBOX_FIT_WIDTH_RATIO / naturalWidth,
    extent(view.height) * LIGHTBOX_FIT_HEIGHT_RATIO / naturalHeight
  );
  return { width: naturalWidth * factor, height: naturalHeight * factor };
}
function maxPan(scale, view, natural) {
  const base = baseDisplaySize(view, natural);
  const factor = clampScale(scale);
  return {
    x: Math.max(0, (base.width * factor - extent(view.width)) / 2),
    y: Math.max(0, (base.height * factor - extent(view.height)) / 2)
  };
}
function clampPan(scale, panX, panY, view, natural) {
  const limit = maxPan(scale, view, natural);
  return {
    x: clampAxis(panX, limit.x),
    y: clampAxis(panY, limit.y)
  };
}
function clampAxis(value, limit) {
  const parsed = Number.isFinite(value) ? value : 0;
  const clamped = Math.min(Math.max(parsed, -limit), limit);
  return clamped === 0 ? 0 : clamped;
}
function zoomAt(scale, pan, offset, factor, view, natural) {
  const current = clampScale(scale);
  const ratio = Number.isFinite(factor) && factor > 0 ? factor : 1;
  if (current * ratio < SNAP_BACK_SCALE) {
    return { scale: LIGHTBOX_SCALE_MIN, pan: { x: 0, y: 0 } };
  }
  const next = clampScale(current * ratio);
  const ox = Number.isFinite(offset.x) ? offset.x : 0;
  const oy = Number.isFinite(offset.y) ? offset.y : 0;
  const panX = ox - (ox - pan.x) / current * next;
  const panY = oy - (oy - pan.y) / current * next;
  return { scale: next, pan: clampPan(next, panX, panY, view, natural) };
}
function fitWidthScale(natural, viewport) {
  const base = baseDisplaySize(viewport, natural);
  const naturalWidth = extent(natural.width);
  const viewWidth = extent(viewport.width);
  if (!base.width || !naturalWidth || !viewWidth) return LIGHTBOX_SCALE_MIN;
  const target = Math.min(naturalWidth, viewWidth * FIT_WIDTH_VIEWPORT_RATIO);
  return clampScale(target / base.width);
}

const {defineComponent:_defineComponent$1} = await importShared('vue');

const {withModifiers:_withModifiers$1,normalizeStyle:_normalizeStyle$1,createElementVNode:_createElementVNode$1,withKeys:_withKeys$1,toDisplayString:_toDisplayString$1,unref:_unref$1,Fragment:_Fragment$1,openBlock:_openBlock$1,createElementBlock:_createElementBlock$1,createCommentVNode:_createCommentVNode$1,resolveComponent:_resolveComponent$1,withCtx:_withCtx$1,createBlock:_createBlock$1} = await importShared('vue');

const _hoisted_1$1 = ["src"];
const _hoisted_2$1 = { class: "avh-lb__bar" };
const _hoisted_3$1 = ["disabled"];
const _hoisted_4$1 = { class: "avh-lb__count" };
const _hoisted_5$1 = ["onKeydown"];
const {computed: computed$2,nextTick: nextTick$1,watch: watch$2,onBeforeUnmount: onBeforeUnmount$1,onMounted,ref: ref$3} = await importShared('vue');
const _sfc_main$1 = /* @__PURE__ */ _defineComponent$1({
  __name: "Lightbox",
  emits: ["closed", "loaded"],
  setup(__props, { expose: __expose, emit: __emit }) {
    const open = ref$3(false);
    const dialog = ref$3(null);
    let origin = null;
    function focusDialog() {
      if (open.value && !dialog.value?.contains(document.activeElement)) {
        dialog.value?.querySelector(".avh-lb__close")?.focus({ preventScroll: true });
      }
    }
    watch$2(open, (value) => {
      if (value) {
        origin = document.activeElement;
        void nextTick$1(() => requestAnimationFrame(focusDialog));
      } else {
        void nextTick$1(() => {
          if (!open.value && origin?.isConnected) origin.focus({ preventScroll: true });
        });
      }
    }, { flush: "sync" });
    const list = ref$3([]);
    const idx = ref$3(0);
    const failed = ref$3(false);
    const imgEl = ref$3(null);
    const scale = ref$3(1);
    const panX = ref$3(0);
    const panY = ref$3(0);
    const dragging = ref$3(false);
    const isTallImage = ref$3(false);
    const emit = __emit;
    function show(index) {
      idx.value = index;
      failed.value = false;
      isTallImage.value = false;
      resetTransform();
    }
    function openAt(images, index = 0) {
      const items = (images || []).filter(Boolean).map((item) => String(item));
      if (!items.length) return;
      list.value = items;
      let next = Number(index) || 0;
      if (next < 0) next = items.length - 1;
      if (next < 0 || next >= items.length) next = 0;
      show(next);
      open.value = true;
    }
    function step(delta) {
      const total = list.value.length;
      if (!total) return;
      show(((idx.value + delta + total) % total + total) % total);
    }
    function viewSize() {
      if (typeof window === "undefined") return { width: 0, height: 0 };
      return { width: window.innerWidth, height: window.innerHeight };
    }
    function naturalSize() {
      const element = imgEl.value;
      return { width: element?.naturalWidth || 0, height: element?.naturalHeight || 0 };
    }
    function currentPan() {
      return { x: panX.value, y: panY.value };
    }
    function resetTransform() {
      scale.value = 1;
      panX.value = 0;
      panY.value = 0;
      dragging.value = false;
    }
    function applyTransform(next) {
      scale.value = next.scale;
      panX.value = next.pan.x;
      panY.value = next.pan.y;
    }
    function onImgLoad() {
      emit("loaded", list.value[idx.value] || "");
      const element = imgEl.value;
      if (!element || !element.naturalWidth) {
        isTallImage.value = false;
        return;
      }
      isTallImage.value = element.naturalHeight / element.naturalWidth > TALL_IMAGE_RATIO;
    }
    function onWheel(event) {
      if (!event.deltaY) return;
      const view = viewSize();
      const offset = { x: event.clientX - view.width / 2, y: event.clientY - view.height / 2 };
      const factor = event.deltaY < 0 ? WHEEL_ZOOM_FACTOR : 1 / WHEEL_ZOOM_FACTOR;
      applyTransform(zoomAt(scale.value, currentPan(), offset, factor, view, naturalSize()));
    }
    function zoomStep(direction) {
      const factor = direction > 0 ? WHEEL_ZOOM_FACTOR : 1 / WHEEL_ZOOM_FACTOR;
      applyTransform(zoomAt(scale.value, currentPan(), { x: 0, y: 0 }, factor, viewSize(), naturalSize()));
    }
    function fitWidth() {
      const natural = naturalSize();
      const view = viewSize();
      const next = fitWidthScale(natural, view);
      scale.value = next;
      panX.value = 0;
      panY.value = maxPan(next, view, natural).y;
    }
    function onDblclick() {
      if (scale.value !== 1) {
        resetTransform();
        return;
      }
      if (isTallImage.value) {
        fitWidth();
        return;
      }
      scale.value = DOUBLE_CLICK_SCALE;
      panX.value = 0;
      panY.value = 0;
    }
    let dragOrigin = { x: 0, y: 0 };
    let dragBase = { x: 0, y: 0 };
    let dragDistance = 0;
    let ignoreBackdropClick = false;
    function onBackdropPointerDown() {
      ignoreBackdropClick = false;
    }
    function onPointerDown(event) {
      ignoreBackdropClick = false;
      if (event.button !== 0 || scale.value <= 1) return;
      dragging.value = true;
      dragDistance = 0;
      dragOrigin = { x: event.clientX, y: event.clientY };
      dragBase = currentPan();
      const element = event.currentTarget;
      element?.setPointerCapture?.(event.pointerId);
      event.preventDefault();
    }
    function onPointerMove(event) {
      if (!dragging.value) return;
      const dx = event.clientX - dragOrigin.x;
      const dy = event.clientY - dragOrigin.y;
      dragDistance = Math.max(dragDistance, Math.abs(dx) + Math.abs(dy));
      const next = clampPan(scale.value, dragBase.x + dx, dragBase.y + dy, viewSize(), naturalSize());
      panX.value = next.x;
      panY.value = next.y;
    }
    function onPointerUp(event) {
      if (!dragging.value) return;
      dragging.value = false;
      const element = event.currentTarget;
      if (element?.hasPointerCapture?.(event.pointerId)) element.releasePointerCapture(event.pointerId);
      ignoreBackdropClick = dragDistance > DRAG_CLICK_TOLERANCE;
    }
    const imgStyle = computed$2(() => ({
      transform: `translate3d(${panX.value}px, ${panY.value}px, 0) scale(${scale.value})`,
      // 拖拽期间禁用过渡保证跟手；滚轮与按钮缩放时启用 120ms 过渡。
      transition: dragging.value ? "none" : "transform 120ms ease-out",
      cursor: scale.value > 1 ? dragging.value ? "grabbing" : "grab" : "default"
    }));
    const percent = computed$2(() => Math.round(scale.value * 100));
    function close() {
      open.value = false;
      emit("closed");
    }
    function onImgError() {
      failed.value = true;
    }
    function onKeydown(event) {
      if (!open.value) return;
      if (event.key === "Tab" && dialog.value) {
        const nodes = Array.from(dialog.value.querySelectorAll('button:not(:disabled),[tabindex="0"]')).filter((node) => node.getClientRects().length);
        if (!nodes.length) return;
        event.preventDefault();
        event.stopPropagation();
        const current = nodes.indexOf(document.activeElement);
        nodes[(current + (event.shiftKey ? -1 : 1) + nodes.length) % nodes.length]?.focus();
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        step(-1);
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        step(1);
      }
    }
    onMounted(() => document.addEventListener("keydown", onKeydown, true));
    onBeforeUnmount$1(() => document.removeEventListener("keydown", onKeydown, true));
    useEscLayer(() => open.value, () => {
      close();
      return "consume";
    });
    function onBackdrop(event) {
      if (ignoreBackdropClick) {
        ignoreBackdropClick = false;
        return;
      }
      if (event.target === event.currentTarget) close();
    }
    const isOpen = () => open.value;
    __expose({ openAt, step, close, isOpen });
    return (_ctx, _cache) => {
      const _component_v_overlay = _resolveComponent$1("v-overlay");
      return _openBlock$1(), _createBlock$1(_component_v_overlay, {
        modelValue: open.value,
        "onUpdate:modelValue": _cache[8] || (_cache[8] = ($event) => open.value = $event),
        "z-index": 3e3,
        class: "avh-lb-overlay",
        onAfterEnter: focusDialog
      }, {
        default: _withCtx$1(() => [
          open.value ? (_openBlock$1(), _createElementBlock$1("div", {
            key: 0,
            ref_key: "dialog",
            ref: dialog,
            class: "avh-lb",
            role: "dialog",
            "aria-modal": "true",
            "aria-label": "图片灯箱",
            onClick: onBackdrop,
            onWheel: _withModifiers$1(onWheel, ["prevent"]),
            onPointerdown: onBackdropPointerDown
          }, [
            _createElementVNode$1("img", {
              ref_key: "imgEl",
              ref: imgEl,
              class: "avh-lb__img",
              src: list.value[idx.value] || "",
              style: _normalizeStyle$1(imgStyle.value),
              alt: "",
              referrerpolicy: "no-referrer",
              draggable: "false",
              decoding: "async",
              onError: onImgError,
              onLoad: onImgLoad,
              onDblclick: _withModifiers$1(onDblclick, ["stop"]),
              onPointerdown: onPointerDown,
              onPointermove: onPointerMove,
              onPointerup: onPointerUp,
              onPointercancel: onPointerUp
            }, null, 44, _hoisted_1$1),
            _createElementVNode$1("div", {
              class: "avh-lb__nav avh-lb__prev",
              role: "button",
              tabindex: "0",
              "aria-label": "上一张",
              onClick: _cache[0] || (_cache[0] = ($event) => step(-1)),
              onKeydown: [
                _cache[1] || (_cache[1] = _withKeys$1(_withModifiers$1(($event) => step(-1), ["prevent"]), ["enter"])),
                _cache[2] || (_cache[2] = _withKeys$1(_withModifiers$1(($event) => step(-1), ["prevent"]), ["space"]))
              ]
            }, "‹", 32),
            _createElementVNode$1("div", {
              class: "avh-lb__nav avh-lb__next",
              role: "button",
              tabindex: "0",
              "aria-label": "下一张",
              onClick: _cache[3] || (_cache[3] = ($event) => step(1)),
              onKeydown: [
                _cache[4] || (_cache[4] = _withKeys$1(_withModifiers$1(($event) => step(1), ["prevent"]), ["enter"])),
                _cache[5] || (_cache[5] = _withKeys$1(_withModifiers$1(($event) => step(1), ["prevent"]), ["space"]))
              ]
            }, "›", 32),
            _createElementVNode$1("div", _hoisted_2$1, [
              _createElementVNode$1("button", {
                type: "button",
                class: "avh-lb__btn",
                "aria-label": "缩小",
                onClick: _cache[6] || (_cache[6] = ($event) => zoomStep(-1))
              }, "−"),
              _createElementVNode$1("button", {
                type: "button",
                class: "avh-lb__btn avh-lb__pct",
                "aria-label": "复位",
                onClick: resetTransform
              }, _toDisplayString$1(percent.value) + "% ", 1),
              _createElementVNode$1("button", {
                type: "button",
                class: "avh-lb__btn",
                "aria-label": "放大",
                disabled: scale.value >= _unref$1(LIGHTBOX_SCALE_MAX),
                onClick: _cache[7] || (_cache[7] = ($event) => zoomStep(1))
              }, "+", 8, _hoisted_3$1),
              isTallImage.value ? (_openBlock$1(), _createElementBlock$1(_Fragment$1, { key: 0 }, [
                _cache[9] || (_cache[9] = _createElementVNode$1("span", { class: "avh-lb__dot" }, "·", -1)),
                _createElementVNode$1("button", {
                  type: "button",
                  class: "avh-lb__btn",
                  onClick: fitWidth
                }, "适应宽")
              ], 64)) : _createCommentVNode$1("", true),
              _cache[10] || (_cache[10] = _createElementVNode$1("span", { class: "avh-lb__dot" }, "·", -1)),
              _createElementVNode$1("span", _hoisted_4$1, _toDisplayString$1(idx.value + 1) + " / " + _toDisplayString$1(list.value.length) + _toDisplayString$1(failed.value ? "（图片加载失败）" : ""), 1)
            ]),
            _createElementVNode$1("div", {
              class: "avh-lb__close",
              role: "button",
              tabindex: "0",
              "aria-label": "关闭",
              onClick: close,
              onKeydown: [
                _withKeys$1(_withModifiers$1(close, ["prevent"]), ["enter"]),
                _withKeys$1(_withModifiers$1(close, ["prevent"]), ["space"])
              ]
            }, "✕", 40, _hoisted_5$1)
          ], 544)) : _createCommentVNode$1("", true)
        ]),
        _: 1
      }, 8, ["modelValue"]);
    };
  }
});

const Lightbox = /* @__PURE__ */ _export_sfc(_sfc_main$1, [["__scopeId", "data-v-f00fd741"]]);

const {computed: computed$1,onScopeDispose,ref: ref$2,watch: watch$1} = await importShared('vue');
const preview = /^https:\/\/jdforrepam\.com\/api\/v1\/movies\/ttm3u8\/preview\/[0-9]+\/[0-9]+\/[0-9]{3,4}p\.m3u8(?:\?sign=[A-Za-z0-9._~+=-]{1,1024})?$/;
const timeoutMessage = "预告片获取超时，请稍后重试";
const messages = /* @__PURE__ */ new Set([
  timeoutMessage,
  "当前为官网模式，暂不支持获取预告片",
  "番号或影片 ID 无效",
  "请求过频，请稍后重试",
  "预告片抓取失败，请稍后重试",
  "影片信息不匹配，请刷新详情",
  "暂无预告片",
  "预告片链接校验未通过",
  "预告片抓取超时，请稍后重试"
]);
function useDetailContent(movie, number, open, request) {
  const expanded = ref$2(false);
  watch$1([number, open], () => {
    expanded.value = false;
  }, { flush: "sync" });
  const tags = computed$1(() => {
    const raw = movie.value.content_tags;
    return Array.isArray(raw) ? raw.filter((t) => typeof t === "string" && !!t.trim()) : [];
  });
  const siteLink = computed$1(() => {
    const raw = movie.value.javdb_url;
    if (typeof raw !== "string" || safeUrl(raw) !== raw || !/^https:\/\/javdb\.com\/v\/[A-Za-z0-9]+$/.test(raw)) return null;
    return { href: raw, target: "_blank", rel: "noopener noreferrer" };
  });
  const visibleTags = computed$1(() => expanded.value ? tags.value : tags.value.slice(0, 4));
  const toggle = computed$1(() => tags.value.length > 4 ? {
    type: "button",
    "aria-expanded": expanded.value,
    onClick: () => {
      expanded.value = !expanded.value;
    }
  } : null);
  const toggleLabel = computed$1(() => expanded.value ? "收起" : "+" + (tags.value.length - 4) + " 展开");
  const hasTrailer = computed$1(() => movie.value.web_detail !== true && movie.value.has_trailer === true);
  const busy = ref$2(false);
  const failure = ref$2("");
  const fallback = computed$1(() => movie.value.web_detail === true || failure.value ? siteLink.value : null);
  let pending = null;
  let generation = 0;
  function reset() {
    generation++;
    pending?.close();
    pending = null;
    busy.value = false;
    failure.value = "";
  }
  watch$1([number, open], reset, { flush: "sync" });
  onScopeDispose(reset, true);
  async function play() {
    if (!open() || !hasTrailer.value || busy.value || !request) return;
    let timer;
    const token = ++generation;
    busy.value = true;
    failure.value = "";
    try {
      const tab = window.open("about:blank", "_blank");
      if (!tab) {
        failure.value = "浏览器已拦截新窗口，请允许弹窗后重试";
        return;
      }
      pending = tab;
      tab.opener = null;
      const params = { number: number.value };
      if (typeof movie.value.id === "string" && /^[A-Za-z0-9]{1,64}$/.test(movie.value.id)) params.id = movie.value.id;
      const timeout = new Promise((resolve) => {
        timer = setTimeout(() => resolve({ success: false, message: timeoutMessage }), 2e4);
      });
      const raw = await Promise.race([request(params), timeout]);
      if (token !== generation) return;
      const data = raw?.data ?? raw;
      if (data?.success !== true) {
        failure.value = messages.has(data?.message) ? data.message : "预告片抓取失败，请稍后重试";
      } else if (typeof data.url !== "string" || safeUrl(data.url) !== data.url || !preview.test(data.url)) {
        failure.value = "预告片链接校验未通过";
      } else if (tab.closed) {
        failure.value = "预告片窗口已关闭";
      } else {
        tab.location.replace(data.url);
        pending = null;
      }
    } catch {
      if (token === generation) failure.value = "无法打开预告片，请稍后重试";
    } finally {
      clearTimeout(timer);
      if (token === generation) {
        pending?.close();
        pending = null;
        busy.value = false;
      }
    }
  }
  return { visibleTags, siteLink, toggle, toggleLabel, hasTrailer, busy, failure, fallback, play };
}

const defaultSchedule = (fire) => {
  if (typeof queueMicrotask === "function") queueMicrotask(fire);
  else void Promise.resolve().then(fire);
};
function createLongProbeGate(schedule = defaultSchedule) {
  let current = "";
  function clearWhenDone(number) {
    schedule(() => {
      if (current === number) current = "";
    });
  }
  return {
    enter(number) {
      const key = String(number || "");
      if (!key) return false;
      if (current === key) return false;
      current = key;
      clearWhenDone(key);
      return true;
    },
    reset() {
      current = "";
    }
  };
}

const {ref: ref$1} = await importShared('vue');
function memoryKeyOf(number) {
  return normKey(number) || String(number ?? "").trim();
}
function createMemoryOverride() {
  const values = ref$1({});
  function keyOf(number) {
    return memoryKeyOf(number);
  }
  function has(number) {
    const key = keyOf(number);
    return !!key && Object.prototype.hasOwnProperty.call(values.value, key);
  }
  return {
    values,
    keyOf,
    has,
    get(number) {
      const key = keyOf(number);
      if (!key || !Object.prototype.hasOwnProperty.call(values.value, key)) return void 0;
      return values.value[key];
    },
    isForgotten(number) {
      return has(number) && values.value[keyOf(number)] === null;
    },
    apply(number, seen) {
      const key = keyOf(number);
      if (!key) return;
      values.value = { ...values.value, [key]: seen };
    }
  };
}

const {defineComponent:_defineComponent} = await importShared('vue');

const {resolveComponent:_resolveComponent,createVNode:_createVNode,createElementVNode:_createElementVNode,openBlock:_openBlock,createElementBlock:_createElementBlock,createCommentVNode:_createCommentVNode,toDisplayString:_toDisplayString,createBlock:_createBlock,createTextVNode:_createTextVNode,withCtx:_withCtx,withModifiers:_withModifiers,withKeys:_withKeys,unref:_unref,Fragment:_Fragment,normalizeClass:_normalizeClass,renderList:_renderList,normalizeProps:_normalizeProps,mergeProps:_mergeProps,normalizeStyle:_normalizeStyle} = await importShared('vue');

const _hoisted_1 = { class: "avh-detail__head" };
const _hoisted_2 = { class: "avh-detail__title" };
const _hoisted_3 = { class: "avh-hero__big" };
const _hoisted_4 = ["src", "alt", "onKeydown"];
const _hoisted_5 = {
  key: 1,
  class: "avh-hint"
};
const _hoisted_6 = { class: "avh-hero__info" };
const _hoisted_7 = { class: "avh-hero__num" };
const _hoisted_8 = {
  key: 0,
  class: "avh-librow"
};
const _hoisted_9 = ["title"];
const _hoisted_10 = ["href"];
const _hoisted_11 = { class: "avh-dlrow__tag" };
const _hoisted_12 = {
  key: 0,
  class: "avh-dlrow__text"
};
const _hoisted_13 = {
  key: 2,
  class: "avh-hero__ttl"
};
const _hoisted_14 = { class: "avh-actorchips" };
const _hoisted_15 = ["title", "aria-label", "onClick", "onKeydown"];
const _hoisted_16 = { class: "avh-actorchip__body" };
const _hoisted_17 = { class: "avh-actorchip__nm" };
const _hoisted_18 = {
  key: 0,
  class: "avh-actorchip__zh"
};
const _hoisted_19 = {
  key: 1,
  class: "avh-actorchip__alias"
};
const _hoisted_20 = {
  key: 1,
  class: "avh-hint"
};
const _hoisted_21 = { class: "avh-kv" };
const _hoisted_22 = {
  key: 0,
  style: { "color": "rgb(var(--v-theme-success))" }
};
const _hoisted_23 = {
  key: 1,
  class: "avh-hint"
};
const _hoisted_24 = { key: 0 };
const _hoisted_25 = { key: 1 };
const _hoisted_26 = {
  key: 3,
  class: "avh-content"
};
const _hoisted_27 = {
  key: 0,
  class: "avh-content__label"
};
const _hoisted_28 = ["disabled", "aria-busy"];
const _hoisted_29 = {
  key: 3,
  role: "status"
};
const _hoisted_30 = { class: "avh-acts" };
const _hoisted_31 = { class: "avh-secttl" };
const _hoisted_32 = { class: "avh-shots" };
const _hoisted_33 = ["aria-label", "onClick", "onKeydown"];
const _hoisted_34 = {
  key: 1,
  class: "avh-hint"
};
const _hoisted_35 = { class: "avh-secttl avh-secttl--row" };
const _hoisted_36 = {
  key: 0,
  class: "avh-hint"
};
const _hoisted_37 = { class: "avh-spot" };
const _hoisted_38 = { class: "avh-spot__main" };
const _hoisted_39 = { class: "avh-spot__sub" };
const _hoisted_40 = { class: "avh-spot__meta" };
const _hoisted_41 = {
  key: 0,
  class: "avh-tag avh-tag--pref"
};
const _hoisted_42 = {
  key: 1,
  class: "avh-tag"
};
const _hoisted_43 = {
  key: 2,
  class: "avh-tag avh-tag--ai"
};
const _hoisted_44 = {
  key: 3,
  class: "avh-tag avh-tag--on"
};
const _hoisted_45 = {
  key: 4,
  class: "avh-tag avh-tag--4k"
};
const _hoisted_46 = ["title"];
const _hoisted_47 = {
  key: 6,
  class: "avh-tag avh-tag--free"
};
const _hoisted_48 = { class: "avh-hint" };
const _hoisted_49 = { class: "avh-secttl avh-secttl--row" };
const _hoisted_50 = { class: "avh-pills" };
const _hoisted_51 = ["onClick"];
const _hoisted_52 = { class: "avh-pills" };
const _hoisted_53 = ["onClick"];
const _hoisted_54 = { key: 1 };
const _hoisted_55 = { class: "avh-mag__mg" };
const _hoisted_56 = { class: "avh-mag__mn" };
const _hoisted_57 = { class: "avh-mag__mh" };
const _hoisted_58 = {
  key: 0,
  class: "avh-tag avh-tag--pref"
};
const _hoisted_59 = {
  key: 1,
  class: "avh-tag"
};
const _hoisted_60 = {
  key: 0,
  class: "avh-mag__mh avh-mag__mh--link"
};
const _hoisted_61 = ["href"];
const _hoisted_62 = { class: "avh-mag__acts" };
const _hoisted_63 = {
  key: 0,
  class: "avh-hint"
};
const _hoisted_64 = {
  key: 2,
  class: "avh-hint"
};
const _hoisted_65 = { class: "avh-longwrap" };
const _hoisted_66 = {
  key: 0,
  class: "avh-longerr"
};
const _hoisted_67 = {
  key: 0,
  class: "avh-longerr__url"
};
const _hoisted_68 = { class: "avh-longerr__act" };
const _hoisted_69 = ["src", "width", "height", "onKeydown"];
const _hoisted_70 = {
  key: 2,
  class: "avh-hint"
};
const _hoisted_71 = {
  key: 3,
  class: "avh-hint"
};
const _hoisted_72 = {
  key: 2,
  class: "avh-hero"
};
const _hoisted_73 = { class: "avh-hero__big" };
const _hoisted_74 = {
  key: 1,
  class: "avh-hint"
};
const _hoisted_75 = { class: "avh-hero__info" };
const _hoisted_76 = { class: "avh-hero__num" };
const _hoisted_77 = {
  key: 0,
  class: "avh-hero__ttl avh-hero__ttl--seed"
};
const _hoisted_78 = { class: "avh-kv" };
const _hoisted_79 = { key: 0 };
const _hoisted_80 = { key: 1 };
const {computed,nextTick,onBeforeUnmount,ref,watch} = await importShared('vue');
const COPY_HINT_MS = 1600;
const MAGNET_FILTER_MIN = 3;
const MEMORY_ENDPOINT = "plugin/memory";
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "DetailDrawer",
  props: {
    open: { type: Boolean, default: false },
    number: { default: "" },
    id: { default: "" },
    seedMovie: { default: null },
    store: {},
    pluginId: { default: "" },
    api: { default: null },
    toast: {},
    showTab: { type: Boolean, default: false }
  },
  emits: ["close", "dismiss", "dock", "openActor", "refreshSide", "siteSearch", "subtitleSearch"],
  setup(__props, { expose: __expose, emit: __emit }) {
    const props = __props;
    const emit = __emit;
    useEscLayer(() => props.open, () => {
      if (lightbox.value?.isOpen?.() || memoryDialog.value) return "consume";
      emit("dismiss");
      return "consume";
    });
    const t = hostToast(props.toast);
    const confirm = useHostConfirm();
    const { isRefreshing: isLibraryRefreshing, refreshItem: refreshLibraryItem } = createLibraryRefresher(
      () => props.api,
      t
    );
    const IMG_FALLBACK = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><rect width="100%" height="100%" fill="#1c232d"/><text x="50%" y="50%" fill="#6b7887" font-size="16" text-anchor="middle">图片加载失败</text></svg>'
    );
    let freshNumber = "";
    const bodyEl = ref(null);
    const lightbox = ref(null);
    function scrollHostOf(el) {
      if (!el) return null;
      const root = el.closest(".v-navigation-drawer") || el.closest(".avh-detail");
      let node = el;
      while (node) {
        if (node.scrollHeight - node.clientHeight > 1) return node;
        if (node === root) break;
        node = node.parentElement;
      }
      return el;
    }
    function scrollTopIfFresh() {
      if (freshNumber !== activeNumber.value) return;
      freshNumber = "";
      const el = bodyEl.value;
      if (!el) return;
      el.scrollTop = 0;
      const host = scrollHostOf(el);
      if (host && host !== el) host.scrollTop = 0;
    }
    const activeNumber = computed(() => String(props.number || ""));
    let lastNumber = "";
    const lastId = ref("");
    const fetchingNumbers = /* @__PURE__ */ new Set();
    const entry = computed(() => activeNumber.value ? cachedDetail(activeNumber.value) : void 0);
    const detail = computed(() => entry.value && entry.value.data || {});
    const movie = computed(() => detail.value.movie || {});
    const {
      visibleTags,
      toggle: tagToggle,
      toggleLabel,
      hasTrailer,
      busy: trailerBusy,
      failure: trailerFailure,
      fallback,
      play: playTrailer
    } = useDetailContent(
      movie,
      activeNumber,
      () => props.open,
      async (params) => props.api?.get("plugin/detail/trailer", { params })
    );
    const actors = computed(() => Array.isArray(detail.value.actors) ? detail.value.actors : []);
    const previews = computed(
      () => Array.isArray(detail.value.previews) ? detail.value.previews : []
    );
    const magnets = computed(() => Array.isArray(detail.value.magnets) ? detail.value.magnets : []);
    const num = computed(() => String(movie.value.number || activeNumber.value || ""));
    const lightboxImages = computed(
      () => [String(movie.value.cover || ""), ...previews.value.map((item) => String(item || ""))].filter(Boolean)
    );
    const detailError = computed(() => String(entry.value && entry.value.error || ""));
    const hasDetail = computed(() => !!entry.value && !entry.value.error);
    function findMovie(number) {
      if (!number) return null;
      for (const item of rankCache.values()) {
        const list = item && Array.isArray(item.data) ? item.data : null;
        if (!list) continue;
        const hit = list.filter((movie2) => movie2 && String(movie2.number || "") === number)[0];
        if (hit) return hit;
      }
      return null;
    }
    const skeletonMovie = computed(() => {
      const fromRank = findMovie(activeNumber.value) || {};
      const seed = props.seedMovie;
      if (!seed || typeof seed !== "object") return fromRank;
      return mergeSeed(fromRank, { ...seed, number: String(seed.number || activeNumber.value) });
    });
    const skeletonCover = computed(() => {
      const row = skeletonMovie.value;
      return String(row.cover || row.thumb || "");
    });
    const skeletonActor = computed(() => {
      const row = skeletonMovie.value;
      const direct = String(row.actor || "").trim();
      if (direct) return direct;
      const list = Array.isArray(row.actors) ? row.actors : [];
      const first = list[0] || {};
      return String(first.name || first.zh || first.jp || "").trim();
    });
    function findFav(name) {
      const list = props.store.favs.value || [];
      return list.filter((item) => String(item.name || "") === name)[0] || null;
    }
    function displayNames(name, zh) {
      const names = splitActorName(name, zh);
      return { primaryName: names.primary, secondaryName: names.secondary };
    }
    const actorChips = computed(() => {
      if (actors.value.length) {
        return actors.value.map((item) => {
          const name = String(item?.name || "");
          const zh = String(item?.zh || "");
          return {
            name,
            zh,
            avatar: String(item?.avatar || ""),
            alias: aliasOf(name),
            ...displayNames(name, zh)
          };
        });
      }
      const single = String(movie.value.actor || "");
      if (single) {
        return [{
          name: single,
          zh: "",
          avatar: String(movie.value.actor_avatar || ""),
          alias: aliasOf(single),
          ...displayNames(single, "")
        }];
      }
      return [];
    });
    const primaryActor = computed(
      () => String(movie.value.actor || actorChips.value[0]?.name || "")
    );
    const faved = computed(() => primaryActor.value ? !!findFav(primaryActor.value) : false);
    function aliasOf(name) {
      const key = String(name || "");
      if (!key) return "";
      return String(props.store?.aliases?.value?.[key] || "");
    }
    const coverSrc = ref("");
    function syncCover() {
      coverSrc.value = String(movie.value.cover || movie.value.thumb || "");
    }
    function heroStyle() {
      const raw = String(coverSrc.value || "");
      if (!raw) return void 0;
      return { "--avh-hero-bg": `url('${cssUrl(raw)}')` };
    }
    function onCoverError() {
      const thumb = String(movie.value.thumb || "");
      if (thumb && coverSrc.value !== thumb) {
        coverSrc.value = thumb;
        return;
      }
      if (coverSrc.value !== IMG_FALLBACK) coverSrc.value = IMG_FALLBACK;
    }
    async function fetchDetail(force = false) {
      const number = activeNumber.value;
      const key = number.trim().toUpperCase();
      if (!key || fetchingNumbers.has(key)) return;
      fetchingNumbers.add(key);
      const prior = cachedDetail(number);
      const targetId = lastNumber.trim().toUpperCase() === key ? lastId.value : "";
      try {
        const res = await fetchDetailRaw(number, targetId, force);
        if (!force && cachedDetail(number) !== prior) return;
        if (!res.ok) {
          putDetailError(number, res.message || "抓取失败，请稍后重试");
          t.warning("详情抓取失败");
          t.info(res.message || "抓取失败，请稍后重试");
          return;
        }
        putDetail(number, res.data);
      } finally {
        fetchingNumbers.delete(key);
        void nextTick(() => scrollTopIfFresh());
      }
    }
    async function fetchDetailRaw(number, id, force = false) {
      const api = props.api;
      if (!api || typeof api.get !== "function") return { ok: false, message: "宿主请求器不可用" };
      const params = { number };
      if (id) params.id = id;
      if (force) params.force = "1";
      try {
        const raw = await api.get("plugin/detail", { params });
        const payload = raw && typeof raw === "object" && "data" in raw ? raw.data : raw;
        if (payload && typeof payload === "object" && payload.success === false) {
          return { ok: false, message: String(payload.message || payload.detail || "抓取失败，请稍后重试") };
        }
        return { ok: true, data: payload || {} };
      } catch (err) {
        const status = Number(err?.response?.status || err?.status || 0);
        if (status) return { ok: false, message: `请求失败（HTTP ${status}）` };
        const payload = err?.payload || err?.response?.data;
        const message = String(payload?.message || payload?.detail || err?.message || "");
        return { ok: false, message: message ? `网络请求失败：${message}` : "网络请求失败" };
      }
    }
    function syncCursor(number, id = "") {
      const numValue = String(number || "").trim();
      if (!numValue) return;
      if (lastNumber.trim().toUpperCase() !== numValue.toUpperCase()) {
        lastId.value = "";
        lastNumber = numValue;
      }
      if (id) lastId.value = String(id);
    }
    function focusFresh() {
      freshNumber = activeNumber.value;
      void nextTick(() => scrollTopIfFresh());
    }
    function magnetUri(hash) {
      return hash ? `magnet:?xt=urn:btih:${hash}` : "";
    }
    const receipts = ref({});
    const downloadStep = computed(() => {
      const key = normKey(num.value);
      const record = receipts.value[key];
      const matches = props.store.tasks.value.filter((t2) => key && normKey(t2.number) === key);
      const wait = matches.find((t2) => t2.state === "await" && t2.id === record?.id) || matches.find((t2) => t2.state === "await");
      const queue = props.store.queue.value.filter((q) => key && normKey(q.number) === key && !["failed", "canceled", "done"].includes(q.state || ""));
      const row = queue.find((q) => q.id && q.id === record?.queueId) || queue.find((q) => q.taskId && q.taskId === record?.id) || (!record?.queueId ? queue[0] : void 0);
      const check = { label: "核对下载状态", page: "verify", id: "" };
      if (wait?.receipt === "unknown" || wait?.id && props.store.unverified.value[wait.id]) {
        return { ...check, id: String(wait.id) };
      }
      if (row?.id) return { label: "查看下载进度", page: "downloads", id: row.id };
      if (wait?.id) return { label: wait.cands?.length ? "继续选种" : "查看待确认任务", page: "tasks", id: String(wait.id) };
      if (record?.status === "unknown" || record?.status === "syncing") return check;
      if (record?.status === "queued") return { label: "查看下载历史", page: "history", id: key };
      return { label: props.store.rule.value.trigger === "auto" ? "按规则下载" : "搜索并选种", page: "", id: "" };
    });
    async function followDownload() {
      const { page, id } = downloadStep.value;
      if (!page) return ptSearch();
      if (page !== "verify") {
        props.store.destination.value = { page, id };
        return;
      }
      const key = normKey(num.value);
      ptSearching.value = true;
      try {
        const ok = await props.store.refreshTasks(false);
        if (!ok || key !== normKey(num.value)) {
          if (!ok) pushBottomToast("warning", "队列读取失败，请稍后再核对");
          return;
        }
        const result = downloadStep.value;
        if (result.page === "verify") {
          pushBottomToast("warning", "尚未确认结果，请核对下载器。此次没有重新提交。");
          if (id) props.store.destination.value = { page: "tasks", id };
        } else if (result.page) props.store.destination.value = { page: result.page, id: result.id };
      } finally {
        ptSearching.value = false;
      }
    }
    function dlKey(hash) {
      return `${activeNumber.value}#${hash}`;
    }
    const dlState = ref({});
    function dlBusy(hash) {
      return (dlState.value[dlKey(hash)] || "idle") !== "idle";
    }
    function dlLabel(hash) {
      const state = dlState.value[dlKey(hash)] || "idle";
      if (state === "busy") return "⏳ 提交中…";
      if (state === "done") return "✅ 已提交";
      return "⬇ 下载";
    }
    const copied = ref(/* @__PURE__ */ new Set());
    const copyTimers = /* @__PURE__ */ new Map();
    onBeforeUnmount(() => {
      copyTimers.forEach((timer) => window.clearTimeout(timer));
      copyTimers.clear();
    });
    function markCopied(key) {
      copied.value = /* @__PURE__ */ new Set([...copied.value, key]);
      const prev = copyTimers.get(key);
      if (prev) window.clearTimeout(prev);
      copyTimers.set(key, window.setTimeout(() => {
        copyTimers.delete(key);
        const next = new Set(copied.value);
        next.delete(key);
        copied.value = next;
      }, COPY_HINT_MS));
    }
    async function writeClipboard(text) {
      const value = String(text || "");
      if (!value) return false;
      const clipboard = typeof navigator === "undefined" ? null : navigator.clipboard;
      if (clipboard && typeof clipboard.writeText === "function") {
        try {
          await clipboard.writeText(value);
          return true;
        } catch {
        }
      }
      if (typeof document === "undefined") return false;
      const area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.top = "0";
      area.style.left = "-9999px";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      area.setSelectionRange(0, value.length);
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
      document.body.removeChild(area);
      return ok;
    }
    function numberCopyKey(number) {
      return `num:${number}`;
    }
    const numberCopied = computed(() => !!num.value && copied.value.has(numberCopyKey(num.value)));
    async function copyNumber() {
      const value = num.value;
      if (!value) return;
      const ok = await writeClipboard(value);
      if (!ok) {
        t.warning("复制失败");
        t.info("请手动选中番号后复制");
        return;
      }
      markCopied(numberCopyKey(value));
      t.info(`已复制番号 ${value}`);
    }
    function magnetFullUri(magnet) {
      const hash = String(magnet?.hash || "");
      if (!hash) return "";
      const base = `magnet:?xt=urn:btih:${hash}`;
      const name = String(magnet?.name || "");
      return name ? `${base}&dn=${encodeURIComponent(name)}` : base;
    }
    function magnetCopyLabel(hash) {
      return copied.value.has(dlKey(hash)) ? "✓ 已复制" : "复制";
    }
    async function copyMagnet(magnet) {
      const hash = String(magnet?.hash || "");
      const link = magnetFullUri(magnet);
      if (!hash || !link) return;
      const ok = await writeClipboard(link);
      if (!ok) {
        t.warning("复制失败");
        t.info("请手动复制磁力地址");
        return;
      }
      markCopied(dlKey(hash));
      t.info("已复制磁力链接");
    }
    const MAGNET_FILTERS = [
      { key: "all", label: "全部" },
      { key: "cnsub", label: "只看中字" },
      { key: "hd", label: "只看高清" }
    ];
    const MAGNET_SORTS = [
      { key: "default", label: "默认排序" },
      { key: "size", label: "文件大小降序" }
    ];
    const magnetFilter = ref("all");
    const magnetSort = ref("default");
    function magnetBytes(magnet) {
      const raw = String(magnet?.size || "").trim();
      if (!raw) return -1;
      const hit = raw.match(/([\d.]+)\s*(TB|GB|MB|KB|B)\b/i);
      if (!hit) return -1;
      const value = Number(hit[1]);
      if (!Number.isFinite(value)) return -1;
      const unit = hit[2].toUpperCase();
      const scale = {
        B: 1,
        KB: 1024,
        MB: 1024 ** 2,
        GB: 1024 ** 3,
        TB: 1024 ** 4
      };
      return value * (scale[unit] || 1);
    }
    const magnetFilterable = computed(() => magnets.value.length > MAGNET_FILTER_MIN);
    const visibleMagnets = computed(() => {
      const list = magnets.value.slice();
      if (!magnetFilterable.value) return list;
      const filter = magnetFilter.value;
      const filtered = filter === "all" ? list : list.filter((item) => filter === "cnsub" ? !!item?.cnsub : !!item?.hd);
      if (magnetSort.value === "size") {
        return filtered.sort((left, right) => magnetBytes(right) - magnetBytes(left));
      }
      return filtered;
    });
    function magnetBest(magnet) {
      return !!magnet?.cnsub && !!magnet?.hd;
    }
    async function downloadMagnet(magnet) {
      const hash = String(magnet?.hash || "");
      if (!hash) return;
      const key = dlKey(hash);
      const current = dlState.value[key] || "idle";
      if (current !== "idle") return;
      if (!await guardDuplicateDownload()) return;
      if (key !== dlKey(hash) || dlBusy(hash)) return;
      const name = String(magnet?.name || "");
      dlState.value = { ...dlState.value, [key]: "busy" };
      const res = await props.store.downloadMagnet(hash, name, activeNumber.value);
      if (!res.ok) {
        dlState.value = { ...dlState.value, [key]: "idle" };
        t.warning(res.message || "请检查下载器配置");
        return;
      }
      dlState.value = { ...dlState.value, [key]: "done" };
      t.success(res.message || "已提交下载");
      emit("refreshSide");
    }
    const spot = computed(() => {
      const number = num.value;
      if (!number) return null;
      return squareOf(number) || squareOf(number.replace(/[-\s]/g, ""));
    });
    const spotTorrents = computed(() => spot.value?.torrents || []);
    const spotLib = computed(() => movie.value.lib || spot.value?.lib || null);
    const libVersion = computed(() => {
      const direct = String(movie.value.lib?.versionSummary || "");
      if (direct) return direct;
      return String(spot.value?.versionSummary || "");
    });
    const libServerName = computed(
      () => String(movie.value.lib?.url || "").includes("/details?id=") ? "Jellyfin" : "Emby"
    );
    function spotLabel(token) {
      const state = ptDownloadState(token);
      if (state === "busy") return "提交中";
      if (state === "done") return "✓ 已提交";
      return "下载此版本";
    }
    function spotSeeders(torrent) {
      const value = torrent.seeders;
      return value === null || value === void 0 ? "—" : String(value);
    }
    async function downloadSpot(torrent) {
      const token = String(torrent?.token || "");
      const number = activeNumber.value;
      if (!token || ptDownloadState(token)) return;
      if (!await guardDuplicateDownload()) return;
      if (activeNumber.value !== number || ptDownloadState(token)) return;
      const mode = spotLib.value ? "merge" : "";
      const res = await submitPtDownload(props.api, token, mode);
      pushBottomToast(res.ok ? "success" : "warning", `${number} · ${res.message}`);
      if (res.ok) emit("refreshSide");
    }
    const memoryOverride = createMemoryOverride();
    const seenKey = computed(() => memoryOverride.keyOf(num.value || activeNumber.value));
    const currentSeen = computed(() => {
      if (!seenKey.value) return movie.value.seen;
      const overridden = memoryOverride.get(seenKey.value);
      if (overridden !== void 0) return overridden;
      return movie.value.seen;
    });
    const memoryForgotten = computed(() => !!seenKey.value && memoryOverride.isForgotten(seenKey.value));
    const memoryBadge = computed(() => seenBadge({
      lib: movie.value.lib,
      downloaded: memoryForgotten.value ? false : !!movie.value.downloaded,
      downloading: !!movie.value.downloading,
      seen: memoryForgotten.value ? null : currentSeen.value
    }));
    const memoryText = computed(() => seenTooltip(memoryForgotten.value ? null : currentSeen.value) || (memoryBadge.value?.tooltip ?? ""));
    const markedDiscarded = computed(() => !memoryForgotten.value && currentSeen.value?.status === "discarded");
    const memoryBusy = ref(false);
    const memoryDialog = ref(false);
    useEscLayer(() => memoryDialog.value, () => {
      memoryDialog.value = false;
      return "consume";
    });
    const memoryNote = ref("");
    function openMemoryDialog() {
      if (!num.value) return;
      memoryNote.value = String(!memoryForgotten.value && currentSeen.value?.note || "");
      memoryDialog.value = true;
    }
    function currentMemoryStatus() {
      if (memoryForgotten.value) return "seen";
      return currentSeen.value?.status === "discarded" ? "discarded" : "seen";
    }
    async function saveMemoryNote() {
      await submitMemory(currentMemoryStatus());
    }
    function onMemoryNoteEnter(event) {
      enterWithoutComposition(event, () => void saveMemoryNote());
    }
    async function submitMemory(status) {
      const number = num.value;
      const api = props.api;
      if (!number || memoryBusy.value || !api || typeof api.post !== "function") return;
      memoryBusy.value = true;
      try {
        const res = memoryResponse(await api.post(MEMORY_ENDPOINT, {
          number,
          status,
          note: memoryNote.value,
          title: String(movie.value.title || ""),
          actor: String(movie.value.actor || ""),
          thumb: String(movie.value.thumb || "")
        }));
        if (res.success === false) {
          pushBottomToast("warning", "标记失败");
          pushBottomToast("info", String(res.message || "请稍后重试"));
          return;
        }
        const seen = res.seen || null;
        memoryOverride.apply(number, seen);
        syncDetailMemory(number, seen);
        memoryDialog.value = false;
        pushBottomToast("success", String(res.message || (status === "discarded" ? "已标记为不收藏" : "已标记为看过")));
        emit("refreshSide");
      } catch (err) {
        pushBottomToast("warning", "标记失败");
        pushBottomToast("info", String(err?.message || "请稍后重试"));
      } finally {
        memoryBusy.value = false;
      }
    }
    function syncDetailMemory(number, seen) {
      syncMemoryAcrossCaches(number, seen, props.pluginId);
    }
    async function forgetMemory() {
      const number = num.value;
      const api = props.api;
      if (!number || memoryBusy.value || !api || typeof api.delete !== "function") return;
      const ok = await confirm({
        type: "warn",
        title: "忘掉记录",
        content: `将忘掉「${number}」的影片记忆（看过 / 曾入库 / 不收藏的记录），并同步从下载历史里移除它的记录；不动已下载的文件与 Emby 里的条目。之后这个番号再出现时会重新显得"没经历过"。确认继续？`,
        confirmText: "忘掉记录",
        cancelText: "先留着"
      });
      if (!ok) return;
      memoryBusy.value = true;
      try {
        const res = memoryResponse(await api.delete(MEMORY_ENDPOINT, {
          params: { key: number, clear_download: 1 }
        }));
        if (res.success === false) {
          pushBottomToast("warning", "操作失败");
          pushBottomToast("info", String(res.message || "请稍后重试"));
          return;
        }
        memoryOverride.apply(number, null);
        syncDetailMemory(number, null);
        memoryDialog.value = false;
        pushBottomToast("success", String(res.message || "已忘掉记录"));
        emit("refreshSide");
      } catch (err) {
        pushBottomToast("warning", "操作失败");
        pushBottomToast("info", String(err?.message || "请稍后重试"));
      } finally {
        memoryBusy.value = false;
      }
    }
    async function guardDuplicateDownload() {
      if (!memoryBadge.value || movie.value.lib) return true;
      const message = duplicateConfirmMessage(
        num.value,
        memoryForgotten.value ? null : currentSeen.value,
        memoryForgotten.value ? false : !!movie.value.downloaded
      );
      return await confirm({
        type: "warn",
        title: "可能重复下载",
        content: message || `「${num.value}」曾下载过（文件可能已删除）。要再下一次吗？`,
        confirmText: "仍要下载",
        cancelText: "先不下"
      });
    }
    const ptSearching = ref(false);
    async function ptSearch() {
      const number = num.value;
      if (!number || ptSearching.value) return;
      if (!await guardDuplicateDownload()) return;
      if (ptSearching.value || num.value !== number) return;
      ptSearching.value = true;
      try {
        const res = await props.store.acquireMovie(number, {
          actor: String(movie.value.actor || ""),
          thumb: String(movie.value.thumb || "")
        });
        if (!res.ok) {
          if (res.kind === "unknown") receipts.value[normKey(number)] = { status: "unknown" };
          pushBottomToast("warning", res.kind === "unknown" ? "未收到回执，请先核对下载状态" : res.message || "抓取失败，请稍后重试");
          return;
        }
        const payload = res.data || {};
        playBottomToasts(payload.toasts);
        receipts.value[normKey(number)] = {
          status: payload.receipt || (payload.outcome === "downloaded" ? "queued" : "pending"),
          id: payload.task?.id,
          queueId: payload.queueId
        };
        emit("refreshSide");
      } finally {
        ptSearching.value = false;
      }
    }
    const subscribing = ref(false);
    async function subscribeNumber() {
      const number = num.value;
      if (!number || subscribing.value) return;
      subscribing.value = true;
      try {
        t.info(`正在订阅 ${number} 并立刻搜索…`);
        const res = await props.store.subscribeAndSearch(number);
        if (res.kind === "busy") return;
        if (!res.ok) {
          t.warning("订阅失败");
          t.info(res.message || "请稍后重试");
          return;
        }
        if (res.kind === "limited") {
          t.warning("订阅已创建");
          t.info(res.message || `${number} · 这次检查被限流，等下一次订阅检查`);
        } else if (res.kind === "partial") {
          t.warning("订阅已创建");
          t.info(res.message || `${number} · 但这次检查没跑成`);
        } else {
          t.success("订阅已创建并检查完成");
          t.info(number);
        }
        emit("refreshSide");
      } finally {
        subscribing.value = false;
      }
    }
    const favBusy = ref(false);
    async function toggleFav() {
      const actor = primaryActor.value;
      if (!actor || favBusy.value) return;
      favBusy.value = true;
      try {
        if (findFav(actor)) {
          const res2 = await props.store.delFav(actor);
          if (!res2.ok) {
            t.warning("取消收藏失败");
            t.info(res2.message || "请稍后重试");
            return;
          }
          t.warning("已取消收藏");
          t.info(actor);
          emit("refreshSide");
          return;
        }
        const res = await props.store.addFav(
          actor,
          actorChips.value.find((item) => item.name === actor)?.zh || "",
          String(movie.value.actor_avatar || actorChips.value[0] && actorChips.value[0].avatar || "")
        );
        if (!res.ok) {
          t.warning("收藏失败");
          t.info(res.message || "请稍后重试");
          return;
        }
        t.success("已收藏");
        t.info(`${actor} 会出现在「我的演员」里`);
        emit("refreshSide");
      } finally {
        favBusy.value = false;
      }
    }
    const shotQueue = createImageQueue(PREVIEW_CONCURRENCY);
    const shotAllowed = ref([]);
    const shotNonce = ref([]);
    let shotReleased = /* @__PURE__ */ new Set();
    function scheduleShots() {
      shotQueue.cancelAll();
      shotReleased = /* @__PURE__ */ new Set();
      const list = previews.value.map((item) => String(item || ""));
      shotAllowed.value = list.map(() => false);
      shotNonce.value = list.map((_, index) => shotNonce.value[index] || 0);
      list.forEach((raw, index) => {
        if (raw && shotQueue.isWarm(raw)) {
          shotAllowed.value[index] = true;
          return;
        }
        shotQueue.enqueue(() => {
          if (index < shotAllowed.value.length) shotAllowed.value[index] = true;
        });
      });
    }
    function releaseShot(index) {
      if (shotReleased.has(index)) return;
      shotReleased.add(index);
      shotQueue.release();
    }
    function onShotLoaded(index) {
      const raw = String(previews.value[index] || "");
      if (raw) shotQueue.markWarm(raw);
      releaseShot(index);
    }
    function onShotFailed(index) {
      releaseShot(index);
    }
    function onLightboxLoaded(src) {
      const raw = String(src || "");
      if (!raw) return;
      shotQueue.markWarm(raw);
      const index = previews.value.findIndex((item) => String(item || "") === raw);
      if (index < 0) return;
      const next = shotNonce.value.slice();
      next[index] = (next[index] || 0) + 1;
      shotNonce.value = next;
    }
    watch(previews, () => scheduleShots(), { immediate: true });
    watch(
      () => props.open,
      (isOpen) => {
        if (!isOpen) shotQueue.cancelAll();
      }
    );
    onBeforeUnmount(() => shotQueue.cancelAll());
    function openShot(index) {
      const offset = movie.value.cover ? 1 : 0;
      lightbox.value?.openAt(lightboxImages.value, index + offset);
    }
    function openCover() {
      lightbox.value?.openAt(lightboxImages.value, 0);
    }
    const long = computed(() => longStateOf(activeNumber.value));
    const longSrc = ref("");
    const longUseProxy = ref(false);
    const longError = ref(null);
    const longLoading = ref(false);
    let longLoadId = 0;
    const longNaturalW = ref(0);
    const longNaturalH = ref(0);
    const longProbe = createLongProbeGate();
    const longFailedUrl = ref("");
    function resetLongLoad() {
      longLoadId++;
      longLoading.value = false;
      longError.value = null;
      longSrc.value = "";
      longUseProxy.value = false;
      longNaturalW.value = 0;
      longNaturalH.value = 0;
      longFailedUrl.value = "";
      longProbe.reset();
    }
    function proxySrcOf(raw) {
      const url = String(raw || "");
      if (!url || !props.pluginId) return "";
      return `/api/v1/plugin/${props.pluginId}/img?url=${encodeURIComponent(url)}`;
    }
    const longProxySrc = computed(() => proxySrcOf(String(longSrc.value || long.value?.url || "")));
    const longSrcAttr = computed(() => longUseProxy.value ? longProxySrc.value : longSrc.value);
    const longImgKey = computed(
      () => `${activeNumber.value}|${longUseProxy.value ? "p" : "d"}#${longSrc.value}`
    );
    function paintLong(url, useProxy = false) {
      const raw = String(url || "");
      if (!raw) return;
      const token = ++longLoadId;
      const target = useProxy ? proxySrcOf(raw) : raw;
      longFailedUrl.value = raw;
      longSrc.value = "";
      longUseProxy.value = useProxy;
      longError.value = null;
      longNaturalW.value = 0;
      longNaturalH.value = 0;
      if (!target) {
        longLoading.value = false;
        longFail("长缩略图加载失败：浏览器直连与插件代理都没取到。");
        return;
      }
      longLoading.value = true;
      const probe = new Image();
      probe.decoding = "async";
      probe.referrerPolicy = "no-referrer";
      probe.onload = () => {
        if (token !== longLoadId) return;
        longNaturalW.value = probe.naturalWidth;
        longNaturalH.value = probe.naturalHeight;
        longLoading.value = false;
        longFailedUrl.value = "";
        longSrc.value = raw;
      };
      probe.onerror = () => {
        if (token !== longLoadId) return;
        if (!useProxy && proxySrcOf(raw)) {
          paintLong(raw, true);
          return;
        }
        longLoading.value = false;
        longFail("长缩略图加载失败：浏览器直连与插件代理都没取到。");
      };
      probe.src = target;
    }
    function longFail(text) {
      longError.value = text;
      if (!longFailedUrl.value) longFailedUrl.value = String(longSrc.value || long.value?.url || "");
      longSrc.value = "";
    }
    const longHint = computed(() => {
      if (longError.value) return "";
      if (longLoading.value) return "⏳ 正在加载长缩略图…";
      if (!longSrc.value && long.value && long.value.loading) return "⏳ 正在获取长缩略图…";
      return "";
    });
    const longFetching = computed(() => !longSrc.value && !longError.value && !longLoading.value);
    function onLongError(token) {
      if (token !== longLoadId) return;
      longLoading.value = false;
      if (!longUseProxy.value && longProxySrc.value) {
        longUseProxy.value = true;
        return;
      }
      longFail("长缩略图加载失败：浏览器直连与插件代理都没取到。");
    }
    function currentLongToken() {
      return longLoadId;
    }
    async function loadLong(force = false) {
      const number = activeNumber.value;
      if (!number) return;
      if (force) longProbe.reset();
      else if (!longProbe.enter(number)) return;
      if (force) dropLong(number);
      const known = String(detail.value.longimage || "");
      if (known) putLongState(number, { url: known });
      const state = longStateOf(number);
      if (state && state.url) {
        paintLong(state.url);
        return;
      }
      if (state && state.err) {
        longFail(state.err);
        return;
      }
      longError.value = null;
      longSrc.value = "";
      longFailedUrl.value = "";
      if (state && state.loading) return;
      putLongState(number, { loading: true });
      const res = await fetchLongUrl(props.api, number, force);
      const url = res.ok ? String(res.url || "") : "";
      if (res.ok) {
        putLongState(number, url ? { url } : { err: "该番号在 projectjav / javfree 里都没找到长图。" });
      } else {
        putLongState(number, { err: `长图地址查询失败：${res.message || "请稍后重试"}` });
      }
      if (url) setLongUrl(number, url);
      if (number === activeNumber.value) {
        if (url) paintLong(url);
        else longFail(String((longStateOf(number) || {}).err || "长图地址查询失败"));
      }
    }
    function onLongLoad() {
      longError.value = null;
      longLoading.value = false;
    }
    function openLong() {
      const src = longSrcAttr.value;
      if (src) lightbox.value?.openAt([src], 0);
    }
    watch(
      () => [props.open, activeNumber.value, props.id],
      ([isOpen, number, id]) => {
        if (!isOpen || !number) return;
        syncCursor(number, String(id || ""));
        focusFresh();
        syncCover();
        magnetFilter.value = "all";
        magnetSort.value = "default";
        resetLongLoad();
        if (!entry.value) void fetchDetail();
        else void loadLong(false);
      },
      { immediate: true }
    );
    watch(
      () => [activeNumber.value, movie.value.cover, movie.value.thumb, detail.value.longimage],
      () => {
        if (!props.open || !activeNumber.value) return;
        syncCover();
        void loadLong(false);
      }
    );
    const retrying = ref(false);
    async function retryDetail() {
      const number = activeNumber.value;
      if (!number || retrying.value) return;
      retrying.value = true;
      try {
        dropDetail(number);
        await fetchDetail(true);
      } finally {
        retrying.value = false;
      }
    }
    const refreshing = ref(false);
    async function refreshDetail() {
      const number = activeNumber.value;
      if (!number || refreshing.value) return;
      refreshing.value = true;
      try {
        const targetId = lastNumber.trim().toUpperCase() === number.trim().toUpperCase() ? lastId.value : "";
        const res = await fetchDetailRaw(number, targetId, true);
        if (!res.ok) {
          t.warning("详情抓取失败");
          t.info(res.message || "抓取失败，请稍后重试");
          return;
        }
        putDetail(number, res.data);
        dropLong(number);
        if (number === activeNumber.value) {
          resetLongLoad();
          void loadLong(false);
        }
      } finally {
        refreshing.value = false;
        void nextTick(() => scrollTopIfFresh());
      }
    }
    function searchSites() {
      const number = activeNumber.value;
      if (!number) return;
      emit("siteSearch", {
        number,
        actor: String(movie.value.actor || ""),
        thumb: String(movie.value.thumb || "")
      });
    }
    function dockTab() {
      emit("dock");
    }
    async function reloadDetail() {
      await refreshDetail();
    }
    async function retryLong() {
      await loadLong(true);
    }
    function pickActor(name) {
      const target = String(name || "");
      if (!target) return;
      emit("openActor", target);
    }
    __expose({ syncCursor, focusFresh, reloadDetail, retryDetail });
    return (_ctx, _cache) => {
      const _component_v_icon = _resolveComponent("v-icon");
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_card_title = _resolveComponent("v-card-title");
      const _component_v_text_field = _resolveComponent("v-text-field");
      const _component_v_card_text = _resolveComponent("v-card-text");
      const _component_v_spacer = _resolveComponent("v-spacer");
      const _component_v_card_actions = _resolveComponent("v-card-actions");
      const _component_v_card = _resolveComponent("v-card");
      const _component_v_dialog = _resolveComponent("v-dialog");
      const _component_v_navigation_drawer = _resolveComponent("v-navigation-drawer");
      return _openBlock(), _createBlock(_component_v_navigation_drawer, {
        "model-value": _ctx.open,
        location: "right",
        absolute: "",
        temporary: "",
        "disable-resize-watcher": "",
        width: 1080,
        class: "avh-detail",
        "onUpdate:modelValue": _cache[10] || (_cache[10] = (value) => {
          if (!value) emit("dismiss");
        })
      }, {
        default: _withCtx(() => [
          props.showTab && props.open && activeNumber.value ? (_openBlock(), _createElementBlock("button", {
            key: 0,
            type: "button",
            class: "avh-detail-tab",
            title: "收起到右边缘（可随时重新展开）",
            "aria-label": "收起到右边缘（可随时重新展开）",
            "aria-expanded": "true",
            onClick: dockTab
          }, [
            _createVNode(_component_v_icon, {
              icon: "mdi-chevron-right",
              size: "16",
              class: "avh-detail-tab__icon"
            }),
            _cache[11] || (_cache[11] = _createElementVNode("span", { class: "avh-detail-tab__text" }, "收起", -1))
          ])) : _createCommentVNode("", true),
          _createElementVNode("div", _hoisted_1, [
            _cache[13] || (_cache[13] = _createElementVNode("span", { class: "avh-detail__kicker" }, "影片详情", -1)),
            _createElementVNode("b", _hoisted_2, _toDisplayString(num.value || activeNumber.value), 1),
            num.value || activeNumber.value ? (_openBlock(), _createBlock(_component_v_btn, {
              key: 0,
              class: "avh-detail__copy",
              icon: numberCopied.value ? "mdi-check" : "mdi-content-copy",
              color: numberCopied.value ? "success" : void 0,
              variant: "text",
              size: "x-small",
              density: "comfortable",
              title: "复制番号",
              "aria-label": "复制番号",
              onClick: copyNumber
            }, null, 8, ["icon", "color"])) : _createCommentVNode("", true),
            _cache[14] || (_cache[14] = _createElementVNode("div", { class: "avh-detail__spacer" }, null, -1)),
            activeNumber.value ? (_openBlock(), _createBlock(_component_v_btn, {
              key: 1,
              variant: "outlined",
              size: "small",
              "prepend-icon": "mdi-magnify",
              class: "avh-detail__search",
              title: "带着这个编号去站点搜索",
              "aria-label": "站点搜索",
              onClick: searchSites
            }, {
              default: _withCtx(() => _cache[12] || (_cache[12] = [
                _createTextVNode("站点搜索")
              ])),
              _: 1
            })) : _createCommentVNode("", true),
            activeNumber.value ? (_openBlock(), _createBlock(_component_v_btn, {
              key: 2,
              icon: "mdi-subtitles-outline",
              variant: "text",
              size: "small",
              title: "搜索这个番号的字幕",
              "aria-label": "字幕搜索",
              onClick: _cache[0] || (_cache[0] = ($event) => emit("subtitleSearch", { number: activeNumber.value, thumb: coverSrc.value }))
            })) : _createCommentVNode("", true),
            activeNumber.value ? (_openBlock(), _createBlock(_component_v_btn, {
              key: 3,
              icon: "mdi-refresh",
              variant: "text",
              size: "small",
              loading: refreshing.value,
              disabled: refreshing.value,
              title: "重新抓取详情",
              "aria-label": "重新抓取详情",
              onClick: reloadDetail
            }, null, 8, ["loading", "disabled"])) : _createCommentVNode("", true),
            _createVNode(_component_v_btn, {
              icon: "mdi-close",
              variant: "text",
              size: "small",
              title: "关闭",
              "aria-label": "关闭",
              onClick: _cache[1] || (_cache[1] = ($event) => emit("close"))
            })
          ]),
          _createElementVNode("div", {
            ref_key: "bodyEl",
            ref: bodyEl,
            class: "avh-detail__body"
          }, [
            hasDetail.value ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
              _createElementVNode("div", {
                class: "avh-hero",
                style: _normalizeStyle(heroStyle())
              }, [
                _createElementVNode("div", _hoisted_3, [
                  coverSrc.value ? (_openBlock(), _createElementBlock("img", {
                    key: 0,
                    src: coverSrc.value,
                    alt: num.value,
                    referrerpolicy: "no-referrer",
                    decoding: "async",
                    role: "button",
                    tabindex: "0",
                    "aria-label": "查看封面大图",
                    onError: onCoverError,
                    onClick: openCover,
                    onKeydown: [
                      _withKeys(_withModifiers(openCover, ["prevent"]), ["enter"]),
                      _withKeys(_withModifiers(openCover, ["prevent"]), ["space"])
                    ]
                  }, null, 40, _hoisted_4)) : (_openBlock(), _createElementBlock("div", _hoisted_5, "暂无封面"))
                ]),
                _createElementVNode("div", _hoisted_6, [
                  _createElementVNode("h2", _hoisted_7, _toDisplayString(num.value), 1),
                  movie.value.lib ? (_openBlock(), _createElementBlock("div", _hoisted_8, [
                    _createTextVNode(" ✅ 已在 " + _toDisplayString(libServerName.value) + " 库中 ", 1),
                    libVersion.value ? (_openBlock(), _createElementBlock("span", {
                      key: 0,
                      class: "avh-librow__ver",
                      title: `库内版本：${libVersion.value}`
                    }, "已存：" + _toDisplayString(libVersion.value), 9, _hoisted_9)) : _createCommentVNode("", true),
                    _unref(safeUrl)(movie.value.lib.url) ? (_openBlock(), _createElementBlock(_Fragment, { key: 1 }, [
                      _cache[15] || (_cache[15] = _createTextVNode(" · ")),
                      _createElementVNode("a", {
                        href: _unref(safeUrl)(movie.value.lib.url),
                        target: "_blank",
                        rel: "noopener"
                      }, "在 " + _toDisplayString(libServerName.value) + " 中打开 ↗", 9, _hoisted_10)
                    ], 64)) : _createCommentVNode("", true),
                    movie.value.lib.id ? (_openBlock(), _createBlock(_component_v_btn, {
                      key: 2,
                      variant: "outlined",
                      size: "x-small",
                      class: "ms-auto",
                      loading: _unref(isLibraryRefreshing)(movie.value.lib.id),
                      disabled: _unref(isLibraryRefreshing)(movie.value.lib.id),
                      onClick: _cache[2] || (_cache[2] = ($event) => _unref(refreshLibraryItem)(movie.value.lib.id))
                    }, {
                      default: _withCtx(() => _cache[16] || (_cache[16] = [
                        _createTextVNode("↻ 重刷元数据")
                      ])),
                      _: 1
                    }, 8, ["loading", "disabled"])) : _createCommentVNode("", true)
                  ])) : _createCommentVNode("", true),
                  memoryBadge.value ? (_openBlock(), _createElementBlock("div", {
                    key: 1,
                    class: _normalizeClass(["avh-dlrow", `avh-dlrow--${memoryBadge.value.tone}`])
                  }, [
                    _createElementVNode("span", _hoisted_11, _toDisplayString(memoryBadge.value.text), 1),
                    memoryText.value ? (_openBlock(), _createElementBlock("span", _hoisted_12, _toDisplayString(memoryText.value), 1)) : _createCommentVNode("", true),
                    _createVNode(_component_v_btn, {
                      variant: "text",
                      size: "x-small",
                      class: "ms-auto avh-dlrow__forget",
                      loading: memoryBusy.value,
                      disabled: memoryBusy.value,
                      title: "忘掉这部片的记录（并从下载历史移除）",
                      onClick: forgetMemory
                    }, {
                      default: _withCtx(() => _cache[17] || (_cache[17] = [
                        _createTextVNode("忘掉记录")
                      ])),
                      _: 1
                    }, 8, ["loading", "disabled"])
                  ], 2)) : _createCommentVNode("", true),
                  movie.value.title ? (_openBlock(), _createElementBlock("div", _hoisted_13, _toDisplayString(movie.value.title), 1)) : _createCommentVNode("", true),
                  _createElementVNode("div", _hoisted_14, [
                    actorChips.value.length ? (_openBlock(true), _createElementBlock(_Fragment, { key: 0 }, _renderList(actorChips.value, (actor, index) => {
                      return _openBlock(), _createElementBlock("div", {
                        key: `${actor.name}#${index}`,
                        class: "avh-actorchip",
                        title: actor.name,
                        role: "button",
                        tabindex: "0",
                        "aria-label": `查看 ${actor.name} 的作品史`,
                        onClick: ($event) => pickActor(actor.name),
                        onKeydown: [
                          _withKeys(_withModifiers(($event) => pickActor(actor.name), ["prevent"]), ["enter"]),
                          _withKeys(_withModifiers(($event) => pickActor(actor.name), ["prevent"]), ["space"])
                        ]
                      }, [
                        _createVNode(Thumb, {
                          class: "avh-actorchip__av",
                          variant: "av",
                          src: actor.avatar,
                          alt: actor.name,
                          "plugin-id": _ctx.pluginId
                        }, null, 8, ["src", "alt", "plugin-id"]),
                        _createElementVNode("span", _hoisted_16, [
                          _createElementVNode("span", _hoisted_17, _toDisplayString(actor.primaryName), 1),
                          actor.secondaryName ? (_openBlock(), _createElementBlock("span", _hoisted_18, _toDisplayString(actor.name), 1)) : _createCommentVNode("", true),
                          actor.alias ? (_openBlock(), _createElementBlock("span", _hoisted_19, _toDisplayString(actor.alias), 1)) : _createCommentVNode("", true)
                        ]),
                        _cache[18] || (_cache[18] = _createElementVNode("span", {
                          class: "avh-actorchip__more",
                          role: "img",
                          "aria-label": "查看该演员的全部作品",
                          title: "查看该演员的全部作品"
                        }, "›", -1))
                      ], 40, _hoisted_15);
                    }), 128)) : (_openBlock(), _createElementBlock("span", _hoisted_20, "未识别到演员"))
                  ]),
                  _createElementVNode("div", _hoisted_21, [
                    _createElementVNode("span", null, [
                      _cache[19] || (_cache[19] = _createElementVNode("b", null, "发行", -1)),
                      _createTextVNode(" " + _toDisplayString(movie.value.date || "—"), 1)
                    ]),
                    _createElementVNode("span", null, [
                      _cache[20] || (_cache[20] = _createElementVNode("b", null, "时长", -1)),
                      _createTextVNode(" " + _toDisplayString(movie.value.duration || "—") + " 分钟", 1)
                    ]),
                    _createElementVNode("span", null, [
                      _cache[21] || (_cache[21] = _createElementVNode("b", null, "中文字幕", -1)),
                      movie.value.cnsub ? (_openBlock(), _createElementBlock("span", _hoisted_22, "有")) : (_openBlock(), _createElementBlock("span", _hoisted_23, "无"))
                    ]),
                    _createElementVNode("span", null, [
                      _cache[22] || (_cache[22] = _createElementVNode("b", null, "磁力", -1)),
                      _createTextVNode(" " + _toDisplayString(movie.value.magnets || magnets.value.length || 0) + " 个", 1)
                    ]),
                    movie.value.maker ? (_openBlock(), _createElementBlock("span", _hoisted_24, [
                      _cache[23] || (_cache[23] = _createElementVNode("b", null, "片商", -1)),
                      _createTextVNode(" " + _toDisplayString(movie.value.maker), 1)
                    ])) : _createCommentVNode("", true),
                    movie.value.score ? (_openBlock(), _createElementBlock("span", _hoisted_25, [
                      _cache[24] || (_cache[24] = _createElementVNode("b", null, "评分", -1)),
                      _createTextVNode(" " + _toDisplayString(movie.value.score), 1)
                    ])) : _createCommentVNode("", true)
                  ]),
                  _unref(visibleTags).length || _unref(hasTrailer) || _unref(fallback) ? (_openBlock(), _createElementBlock("div", _hoisted_26, [
                    _unref(visibleTags).length ? (_openBlock(), _createElementBlock("span", _hoisted_27, "分类")) : _createCommentVNode("", true),
                    (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(_unref(visibleTags), (tag) => {
                      return _openBlock(), _createElementBlock("span", {
                        key: tag,
                        class: "avh-content__tag"
                      }, _toDisplayString(tag), 1);
                    }), 128)),
                    _unref(tagToggle) ? (_openBlock(), _createElementBlock("button", _normalizeProps(_mergeProps({ key: 1 }, _unref(tagToggle))), _toDisplayString(_unref(toggleLabel)), 17)) : _createCommentVNode("", true),
                    _unref(hasTrailer) ? (_openBlock(), _createElementBlock("button", {
                      key: 2,
                      class: "avh-content__play",
                      type: "button",
                      disabled: _unref(trailerBusy),
                      "aria-busy": _unref(trailerBusy),
                      onClick: _cache[3] || (_cache[3] = //@ts-ignore
                      (...args) => _unref(playTrailer) && _unref(playTrailer)(...args))
                    }, _toDisplayString(_unref(trailerBusy) ? "正在获取…" : "▷ 预告片 ↗"), 9, _hoisted_28)) : _createCommentVNode("", true),
                    _unref(trailerFailure) ? (_openBlock(), _createElementBlock("span", _hoisted_29, _toDisplayString(_unref(trailerFailure)), 1)) : _createCommentVNode("", true),
                    _unref(fallback) ? (_openBlock(), _createElementBlock("a", _normalizeProps(_mergeProps({ key: 4 }, _unref(fallback))), "前往 JavDB ↗", 16)) : _createCommentVNode("", true)
                  ])) : _createCommentVNode("", true),
                  _createElementVNode("div", _hoisted_30, [
                    _createVNode(_component_v_btn, {
                      color: "primary",
                      variant: "flat",
                      size: "small",
                      loading: ptSearching.value,
                      onClick: followDownload
                    }, {
                      default: _withCtx(() => [
                        _createTextVNode(_toDisplayString(downloadStep.value.label), 1)
                      ]),
                      _: 1
                    }, 8, ["loading"]),
                    _createVNode(_component_v_btn, {
                      variant: "outlined",
                      size: "small",
                      loading: subscribing.value,
                      onClick: subscribeNumber
                    }, {
                      default: _withCtx(() => _cache[25] || (_cache[25] = [
                        _createTextVNode(" 📌 订阅这个番号 ")
                      ])),
                      _: 1
                    }, 8, ["loading"]),
                    _createVNode(_component_v_btn, {
                      variant: "outlined",
                      size: "small",
                      color: markedDiscarded.value ? "error" : void 0,
                      loading: memoryBusy.value,
                      disabled: memoryBusy.value || !num.value,
                      title: markedDiscarded.value ? "已标记为不收藏：点开可改回已看过或忘掉记录" : "标记为已看过 / 不收藏，可附一句备注",
                      onClick: openMemoryDialog
                    }, {
                      default: _withCtx(() => [
                        _createTextVNode(_toDisplayString(markedDiscarded.value ? "✓ 已标不收藏" : "标记已看/不收藏"), 1)
                      ]),
                      _: 1
                    }, 8, ["color", "loading", "disabled", "title"]),
                    primaryActor.value ? (_openBlock(), _createBlock(_component_v_btn, {
                      key: 0,
                      variant: "outlined",
                      size: "small",
                      loading: favBusy.value,
                      onClick: toggleFav
                    }, {
                      default: _withCtx(() => [
                        _createTextVNode(_toDisplayString(faved.value ? "★ 已收藏" : "☆ 收藏该演员"), 1)
                      ]),
                      _: 1
                    }, 8, ["loading"])) : _createCommentVNode("", true)
                  ])
                ])
              ], 4),
              _createElementVNode("div", _hoisted_31, "预览图（" + _toDisplayString(previews.value.length) + " 张）", 1),
              _createElementVNode("div", _hoisted_32, [
                previews.value.length ? (_openBlock(true), _createElementBlock(_Fragment, { key: 0 }, _renderList(previews.value, (shot, index) => {
                  return _openBlock(), _createElementBlock("div", {
                    key: `${index}#${String(shot).slice(-24)}`,
                    class: "avh-shot",
                    role: "button",
                    tabindex: "0",
                    "aria-label": `查看第 ${index + 1} 张预览图`,
                    onClick: ($event) => openShot(index),
                    onKeydown: [
                      _withKeys(_withModifiers(($event) => openShot(index), ["self", "prevent"]), ["enter"]),
                      _withKeys(_withModifiers(($event) => openShot(index), ["self", "prevent"]), ["space"])
                    ]
                  }, [
                    _createVNode(Thumb, {
                      variant: "plain",
                      src: shot,
                      alt: "预览图",
                      "plugin-id": _ctx.pluginId,
                      lazy: false,
                      defer: !shotAllowed.value[index],
                      "retry-nonce": shotNonce.value[index] || 0,
                      retryable: "",
                      onLoaded: ($event) => onShotLoaded(index),
                      onFailed: ($event) => onShotFailed(index)
                    }, null, 8, ["src", "plugin-id", "defer", "retry-nonce", "onLoaded", "onFailed"])
                  ], 40, _hoisted_33);
                }), 128)) : (_openBlock(), _createElementBlock("span", _hoisted_34, "该片没有预览图"))
              ]),
              spotTorrents.value.length ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
                _createElementVNode("div", _hoisted_35, [
                  _createElementVNode("span", null, "PT 站点现货（" + _toDisplayString(spotTorrents.value.length) + " 条）", 1),
                  spotLib.value ? (_openBlock(), _createElementBlock("span", _hoisted_36, "保留已有版本")) : _createCommentVNode("", true)
                ]),
                _createElementVNode("div", _hoisted_37, [
                  (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(spotTorrents.value, (torrent) => {
                    return _openBlock(), _createElementBlock("div", {
                      key: torrent.token,
                      class: "avh-spot__row"
                    }, [
                      _createElementVNode("div", _hoisted_38, [
                        _createElementVNode("div", _hoisted_39, _toDisplayString(torrent.sub || torrent.title || "未命名资源"), 1),
                        _createElementVNode("div", _hoisted_40, [
                          torrent.site ? (_openBlock(), _createElementBlock("span", _hoisted_41, _toDisplayString(torrent.site), 1)) : _createCommentVNode("", true),
                          torrent.spec ? (_openBlock(), _createElementBlock("span", _hoisted_42, _toDisplayString(torrent.spec), 1)) : _createCommentVNode("", true),
                          torrent.aiUncensored ? (_openBlock(), _createElementBlock("span", _hoisted_43, "AI破解")) : _createCommentVNode("", true),
                          torrent.cnsub ? (_openBlock(), _createElementBlock("span", _hoisted_44, "中字")) : _createCommentVNode("", true),
                          _unref(torrent4k)(torrent) ? (_openBlock(), _createElementBlock("span", _hoisted_45, "4K")) : _createCommentVNode("", true),
                          spotLib.value ? (_openBlock(), _createElementBlock("span", {
                            key: 5,
                            class: "avh-tag",
                            title: torrent.comparison?.reasons?.join(" · ")
                          }, _toDisplayString(_unref(comparisonLabel)(torrent)), 9, _hoisted_46)) : _createCommentVNode("", true),
                          torrent.free ? (_openBlock(), _createElementBlock("span", _hoisted_47, _toDisplayString(torrent.discountLabel || "FREE"), 1)) : _createCommentVNode("", true),
                          _createElementVNode("span", _hoisted_48, _toDisplayString(torrent.size || "—") + " · 做种 " + _toDisplayString(spotSeeders(torrent)), 1)
                        ])
                      ]),
                      _createVNode(_component_v_btn, {
                        variant: "outlined",
                        size: "small",
                        loading: _unref(ptDownloadState)(torrent.token) === "busy",
                        disabled: !torrent.token || !!_unref(ptDownloadState)(torrent.token),
                        onClick: ($event) => downloadSpot(torrent)
                      }, {
                        default: _withCtx(() => [
                          _createTextVNode(_toDisplayString(spotLabel(torrent.token)), 1)
                        ]),
                        _: 2
                      }, 1032, ["loading", "disabled", "onClick"])
                    ]);
                  }), 128))
                ])
              ], 64)) : _createCommentVNode("", true),
              _createElementVNode("div", _hoisted_49, [
                _createElementVNode("span", null, "磁力链接（" + _toDisplayString(magnets.value.length) + " 条）", 1),
                magnetFilterable.value ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
                  _createElementVNode("div", _hoisted_50, [
                    (_openBlock(), _createElementBlock(_Fragment, null, _renderList(MAGNET_FILTERS, (item) => {
                      return _createElementVNode("button", {
                        key: item.key,
                        class: _normalizeClass({ "avh-pills__on": magnetFilter.value === item.key }),
                        onClick: ($event) => magnetFilter.value = item.key
                      }, _toDisplayString(item.label), 11, _hoisted_51);
                    }), 64))
                  ]),
                  _createElementVNode("div", _hoisted_52, [
                    (_openBlock(), _createElementBlock(_Fragment, null, _renderList(MAGNET_SORTS, (item) => {
                      return _createElementVNode("button", {
                        key: item.key,
                        class: _normalizeClass({ "avh-pills__on": magnetSort.value === item.key }),
                        onClick: ($event) => magnetSort.value = item.key
                      }, _toDisplayString(item.label), 11, _hoisted_53);
                    }), 64))
                  ])
                ], 64)) : _createCommentVNode("", true)
              ]),
              magnets.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_54, [
                (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(visibleMagnets.value, (magnet, index) => {
                  return _openBlock(), _createElementBlock("div", {
                    key: `${magnet.hash}#${index}`,
                    class: _normalizeClass(["avh-mag", { "avh-mag--best": magnetBest(magnet) }])
                  }, [
                    _createElementVNode("div", _hoisted_55, [
                      _createElementVNode("div", _hoisted_56, _toDisplayString(magnet.name || magnet.hash || "未命名"), 1),
                      _createElementVNode("div", _hoisted_57, [
                        _createElementVNode("span", {
                          class: _normalizeClass(["avh-tag", { "avh-tag--on": !!magnet.cnsub }])
                        }, _toDisplayString(magnet.cnsub ? "中字" : "无中字"), 3),
                        magnet.hd ? (_openBlock(), _createElementBlock("span", _hoisted_58, "高清")) : _createCommentVNode("", true),
                        magnet.size ? (_openBlock(), _createElementBlock("span", _hoisted_59, _toDisplayString(magnet.size), 1)) : _createCommentVNode("", true)
                      ]),
                      magnetUri(String(magnet.hash || "")) ? (_openBlock(), _createElementBlock("div", _hoisted_60, [
                        _createElementVNode("a", {
                          href: magnetUri(String(magnet.hash || "")),
                          title: "用系统下载器打开",
                          class: "avh-mag__hash"
                        }, _toDisplayString(magnet.hash), 9, _hoisted_61)
                      ])) : _createCommentVNode("", true)
                    ]),
                    _createElementVNode("div", _hoisted_62, [
                      _createVNode(_component_v_btn, {
                        variant: "outlined",
                        size: "small",
                        disabled: dlBusy(String(magnet.hash || "")),
                        onClick: ($event) => downloadMagnet(magnet)
                      }, {
                        default: _withCtx(() => [
                          _createTextVNode(_toDisplayString(dlLabel(String(magnet.hash || ""))), 1)
                        ]),
                        _: 2
                      }, 1032, ["disabled", "onClick"]),
                      _createVNode(_component_v_btn, {
                        variant: "text",
                        size: "small",
                        disabled: !magnet.hash,
                        title: "复制完整磁力链接",
                        onClick: ($event) => copyMagnet(magnet)
                      }, {
                        default: _withCtx(() => [
                          _createTextVNode(_toDisplayString(magnetCopyLabel(String(magnet.hash || ""))), 1)
                        ]),
                        _: 2
                      }, 1032, ["disabled", "onClick"])
                    ])
                  ], 2);
                }), 128)),
                !visibleMagnets.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_63, "当前筛选条件没有匹配的磁力")) : _createCommentVNode("", true)
              ])) : (_openBlock(), _createElementBlock("div", _hoisted_64, "没有磁力链接")),
              _createElementVNode("div", _hoisted_65, [
                longError.value ? (_openBlock(), _createElementBlock("div", _hoisted_66, [
                  _createTextVNode(_toDisplayString(longError.value) + " ", 1),
                  longFailedUrl.value ? (_openBlock(), _createElementBlock("div", _hoisted_67, _toDisplayString(longFailedUrl.value), 1)) : _createCommentVNode("", true),
                  _createElementVNode("div", _hoisted_68, [
                    _createVNode(_component_v_btn, {
                      variant: "outlined",
                      size: "small",
                      onClick: retryLong
                    }, {
                      default: _withCtx(() => _cache[26] || (_cache[26] = [
                        _createTextVNode("重试")
                      ])),
                      _: 1
                    })
                  ])
                ])) : longSrc.value ? (_openBlock(), _createElementBlock("img", {
                  key: longImgKey.value,
                  class: "avh-longimg",
                  src: longSrcAttr.value,
                  width: longNaturalW.value || void 0,
                  height: longNaturalH.value || void 0,
                  alt: "长缩略图",
                  referrerpolicy: "no-referrer",
                  decoding: "async",
                  role: "button",
                  tabindex: "0",
                  "aria-label": "查看长缩略图大图",
                  onLoad: onLongLoad,
                  onError: _cache[4] || (_cache[4] = ($event) => onLongError(currentLongToken())),
                  onClick: openLong,
                  onKeydown: [
                    _withKeys(_withModifiers(openLong, ["prevent"]), ["enter"]),
                    _withKeys(_withModifiers(openLong, ["prevent"]), ["space"])
                  ]
                }, null, 40, _hoisted_69)) : longHint.value ? (_openBlock(), _createElementBlock("div", _hoisted_70, _toDisplayString(longHint.value), 1)) : longFetching.value ? (_openBlock(), _createElementBlock("div", _hoisted_71, "⏳ 正在获取长缩略图…")) : _createCommentVNode("", true)
              ])
            ], 64)) : detailError.value ? (_openBlock(), _createBlock(ErrorState, {
              key: 1,
              message: detailError.value,
              retrying: retrying.value,
              onRetry: retryDetail
            }, null, 8, ["message", "retrying"])) : (_openBlock(), _createElementBlock("div", _hoisted_72, [
              _createElementVNode("div", _hoisted_73, [
                skeletonCover.value ? (_openBlock(), _createBlock(Thumb, {
                  key: 0,
                  variant: "plain",
                  src: skeletonCover.value,
                  alt: activeNumber.value,
                  "plugin-id": _ctx.pluginId,
                  lazy: false
                }, null, 8, ["src", "alt", "plugin-id"])) : (_openBlock(), _createElementBlock("div", _hoisted_74, "正在获取封面…"))
              ]),
              _createElementVNode("div", _hoisted_75, [
                _createElementVNode("h2", _hoisted_76, _toDisplayString(activeNumber.value), 1),
                skeletonMovie.value.title ? (_openBlock(), _createElementBlock("div", _hoisted_77, _toDisplayString(skeletonMovie.value.title), 1)) : _createCommentVNode("", true),
                _createElementVNode("div", _hoisted_78, [
                  skeletonMovie.value.date ? (_openBlock(), _createElementBlock("span", _hoisted_79, [
                    _cache[27] || (_cache[27] = _createElementVNode("b", null, "发行", -1)),
                    _createTextVNode(" " + _toDisplayString(skeletonMovie.value.date), 1)
                  ])) : _createCommentVNode("", true),
                  skeletonActor.value ? (_openBlock(), _createElementBlock("span", _hoisted_80, [
                    _cache[28] || (_cache[28] = _createElementVNode("b", null, "演员", -1)),
                    _createTextVNode(" " + _toDisplayString(skeletonActor.value), 1)
                  ])) : _createCommentVNode("", true)
                ]),
                _cache[29] || (_cache[29] = _createElementVNode("div", { class: "avh-hint avh-skeleton__tip" }, "⏳ 正在抓取影片详情（预览图与磁力随后填充）…", -1))
              ])
            ])),
            !activeNumber.value ? (_openBlock(), _createBlock(EmptyState, {
              key: 3,
              text: "没有指定番号"
            })) : _createCommentVNode("", true)
          ], 512),
          _createVNode(Lightbox, {
            ref_key: "lightbox",
            ref: lightbox,
            onLoaded: onLightboxLoaded
          }, null, 512),
          _createVNode(_component_v_dialog, {
            modelValue: memoryDialog.value,
            "onUpdate:modelValue": _cache[9] || (_cache[9] = ($event) => memoryDialog.value = $event),
            class: "avh-dialog",
            "max-width": "440",
            attach: "body"
          }, {
            default: _withCtx(() => [
              _createVNode(_component_v_card, { class: "avh-mem" }, {
                default: _withCtx(() => [
                  _createVNode(_component_v_card_title, { class: "avh-mem__title" }, {
                    default: _withCtx(() => [
                      _createVNode(_component_v_icon, {
                        icon: "mdi-bookmark-minus-outline",
                        size: "20",
                        class: "me-2"
                      }),
                      _createTextVNode(" " + _toDisplayString(num.value) + " · 影片记忆 ", 1)
                    ]),
                    _: 1
                  }),
                  _createVNode(_component_v_card_text, { class: "avh-mem__body" }, {
                    default: _withCtx(() => [
                      _cache[30] || (_cache[30] = _createElementVNode("div", { class: "avh-mem__hint" }, " 标记后，这个番号再出现在榜单 / 搜索 / PT 广场时会带「⊘不收藏」徽标，订阅自动下载也不会再下单； 「隐藏已看/在库」开关会把它藏起来。备注可留空。 ", -1)),
                      _createVNode(_component_v_text_field, {
                        modelValue: memoryNote.value,
                        "onUpdate:modelValue": _cache[5] || (_cache[5] = ($event) => memoryNote.value = $event),
                        label: "备注（可选，如：剧情一般 / 画质糊）",
                        variant: "outlined",
                        density: "compact",
                        "hide-details": "",
                        maxlength: "200",
                        counter: "",
                        "single-line": "",
                        class: "avh-mem__note",
                        onKeydown: _withKeys(onMemoryNoteEnter, ["enter"])
                      }, null, 8, ["modelValue"])
                    ]),
                    _: 1
                  }),
                  _createVNode(_component_v_card_actions, { class: "avh-mem__acts" }, {
                    default: _withCtx(() => [
                      memoryBadge.value ? (_openBlock(), _createBlock(_component_v_btn, {
                        key: 0,
                        variant: "text",
                        size: "small",
                        color: "error",
                        loading: memoryBusy.value,
                        disabled: memoryBusy.value,
                        onClick: forgetMemory
                      }, {
                        default: _withCtx(() => _cache[31] || (_cache[31] = [
                          _createTextVNode("忘掉记录")
                        ])),
                        _: 1
                      }, 8, ["loading", "disabled"])) : _createCommentVNode("", true),
                      _createVNode(_component_v_spacer),
                      _createVNode(_component_v_btn, {
                        variant: "text",
                        size: "small",
                        onClick: _cache[6] || (_cache[6] = ($event) => memoryDialog.value = false)
                      }, {
                        default: _withCtx(() => _cache[32] || (_cache[32] = [
                          _createTextVNode("取消")
                        ])),
                        _: 1
                      }),
                      markedDiscarded.value ? (_openBlock(), _createBlock(_component_v_btn, {
                        key: 1,
                        variant: "outlined",
                        size: "small",
                        loading: memoryBusy.value,
                        disabled: memoryBusy.value,
                        onClick: _cache[7] || (_cache[7] = ($event) => submitMemory("seen"))
                      }, {
                        default: _withCtx(() => _cache[33] || (_cache[33] = [
                          _createTextVNode("✔ 改回已看过")
                        ])),
                        _: 1
                      }, 8, ["loading", "disabled"])) : (_openBlock(), _createBlock(_component_v_btn, {
                        key: 2,
                        color: "primary",
                        variant: "flat",
                        size: "small",
                        loading: memoryBusy.value,
                        disabled: memoryBusy.value,
                        onClick: _cache[8] || (_cache[8] = ($event) => submitMemory("discarded"))
                      }, {
                        default: _withCtx(() => _cache[34] || (_cache[34] = [
                          _createTextVNode("⊘ 标记不收藏")
                        ])),
                        _: 1
                      }, 8, ["loading", "disabled"]))
                    ]),
                    _: 1
                  })
                ]),
                _: 1
              })
            ]),
            _: 1
          }, 8, ["modelValue"])
        ]),
        _: 1
      }, 8, ["model-value"]);
    };
  }
});

const DetailDrawer = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-0748461d"]]);

export { DetailDrawer as default };
