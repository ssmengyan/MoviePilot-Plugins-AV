import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const IMG_RETRY_MAX = 2;
const PREVIEW_CONCURRENCY = 3;
const IMG_RETRY_BASE_MS = [800, 2e3];
const IMG_RETRY_429_BASE_MS = [1e3, 2500];
const IMG_RETRY_AFTER_MAX_MS = 1e4;
const RETRY_JITTER_MS = [400, 800];
const RETRY_AFTER_JITTER_MS = 400;
const PROXY_URL_MARK = "/img?url=";
const PROXY_EMBY_MARK = "/img?emby=";
function isPluginImgUrl(url) {
  return String(url || "").includes(PROXY_URL_MARK);
}
function isEmbyImgUrl(url) {
  return String(url || "").includes(PROXY_EMBY_MARK);
}
function isProxyImgUrl(url) {
  return isPluginImgUrl(url) || isEmbyImgUrl(url);
}
function classifyImgError(status, isProxyUrl = true) {
  if (!isProxyUrl) return "terminal";
  if (status === null) return "retry";
  if (status === 403) return "expired";
  if (status === 429) return "retry";
  if (status >= 500 && status <= 599) return "retry";
  if (status >= 400 && status <= 499) return "terminal";
  return "terminal";
}
function parseRetryAfterMs(header) {
  const text = String(header ?? "").trim();
  if (!text) return 0;
  if (!/^\d+(\.\d+)?$/.test(text)) return 0;
  const seconds = Number(text);
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.round(seconds * 1e3);
}
function retryDelayMs(attempt, retryAfterMs = 0, rand = Math.random) {
  const index = Math.min(Math.max(Math.floor(Number(attempt) || 1) - 1, 0), IMG_RETRY_BASE_MS.length - 1);
  const jitter = () => Math.max(0, Math.round(rand() * RETRY_JITTER_MS[index]));
  if (retryAfterMs > 0) {
    const base = Math.max(retryAfterMs, IMG_RETRY_429_BASE_MS[index]);
    return Math.min(base + Math.max(0, Math.round(rand() * RETRY_AFTER_JITTER_MS)), IMG_RETRY_AFTER_MAX_MS);
  }
  return IMG_RETRY_BASE_MS[index] + jitter();
}
function createImageQueue(concurrency = PREVIEW_CONCURRENCY) {
  const limit = Math.max(1, Math.floor(Number(concurrency) || 0) || PREVIEW_CONCURRENCY);
  const warm = /* @__PURE__ */ new Set();
  const pending = [];
  let gen = 0;
  let running = 0;
  function pump() {
    while (running < limit && pending.length) {
      const next = pending.shift();
      if (next.gen !== gen) continue;
      running += 1;
      next.run();
    }
  }
  return {
    enqueue(run) {
      pending.push({ gen, run });
      pump();
    },
    release() {
      if (running > 0) running -= 1;
      pump();
    },
    markWarm(url) {
      const key = String(url || "");
      if (key) warm.add(key);
    },
    isWarm(url) {
      return warm.has(String(url || ""));
    },
    cancelAll() {
      gen += 1;
      pending.length = 0;
      running = 0;
    },
    stats() {
      return { running, queued: pending.length, concurrency: limit };
    }
  };
}

const {defineComponent:_defineComponent} = await importShared('vue');

const {normalizeClass:_normalizeClass,openBlock:_openBlock,createElementBlock:_createElementBlock,createCommentVNode:_createCommentVNode,toDisplayString:_toDisplayString,createElementVNode:_createElementVNode,withModifiers:_withModifiers} = await importShared('vue');

const _hoisted_1 = ["src", "alt", "loading"];
const _hoisted_2 = {
  key: 1,
  class: "avh-thumb__noimg"
};
const _hoisted_3 = {
  key: 2,
  class: "avh-thumb__noimg avh-thumb__noimg--failed"
};
const _hoisted_4 = { class: "avh-thumb__note" };
const {computed,nextTick,onBeforeUnmount,onMounted,ref,watch} = await importShared('vue');
const PROXY_MARK = "/img?url=";
const PROBE_TIMEOUT_MS = 12e3;
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "Thumb",
  props: {
    src: { default: "" },
    alt: { default: "无图" },
    pluginId: { default: "" },
    variant: { default: "plain" },
    lazy: { type: Boolean, default: true },
    forcePlaceholder: { type: Boolean, default: false },
    retryMax: { default: IMG_RETRY_MAX },
    retryable: { type: Boolean, default: false },
    retryNonce: { default: 0 },
    defer: { type: Boolean, default: false }
  },
  emits: ["failed", "loaded", "state"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const useProxy = ref(false);
    const status = ref(props.defer ? "queued" : "loading");
    const imgKey = ref(0);
    const attempt = ref(0);
    const imgEl = ref(null);
    let retryTimer;
    let probeAbort = null;
    let unmounted = false;
    function setStatus(next) {
      if (status.value === next) return;
      status.value = next;
      emit("state", next);
    }
    function alreadyLoaded() {
      return status.value === "loaded";
    }
    function clearRetryTimer() {
      if (retryTimer !== void 0) {
        window.clearTimeout(retryTimer);
        retryTimer = void 0;
      }
    }
    const proxySrc = computed(() => {
      const raw = String(props.src || "");
      if (!raw) return "";
      if (raw.includes(PROXY_MARK)) return raw;
      if (!props.pluginId) return "";
      return `/api/v1/plugin/${props.pluginId}/img?url=${encodeURIComponent(raw)}`;
    });
    const currentSrc = computed(() => {
      const raw = String(props.src || "");
      if (!raw) return "";
      if (!useProxy.value) return raw;
      return proxySrc.value;
    });
    const noImage = computed(
      () => props.forcePlaceholder || !String(props.src || "") || !currentSrc.value
    );
    const isTerminal = computed(() => status.value === "failed" || status.value === "expired");
    const showImg = computed(() => !noImage.value && !props.defer && !isTerminal.value);
    function checkComplete() {
      void nextTick(() => {
        const el = imgEl.value;
        if (el && el.complete && el.naturalWidth > 0) settleLoaded();
      });
    }
    function onLoad() {
      settleLoaded();
    }
    function settleLoaded() {
      clearRetryTimer();
      attempt.value = 0;
      if (status.value === "loaded") return;
      setStatus("loaded");
      emit("loaded", String(props.src || ""));
    }
    function settleFailed() {
      clearRetryTimer();
      if (status.value === "failed") return;
      setStatus("failed");
      emit("failed", String(props.src || ""));
    }
    function settleExpired() {
      clearRetryTimer();
      if (status.value === "expired") return;
      setStatus("expired");
      emit("failed", String(props.src || ""));
    }
    function remount() {
      imgKey.value += 1;
      setStatus("loading");
    }
    async function probeProxy(url) {
      probeAbort?.abort();
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      probeAbort = controller;
      const timer = controller ? window.setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS) : void 0;
      try {
        const response = await fetch(url, {
          cache: "no-store",
          credentials: "same-origin",
          signal: controller?.signal
        });
        const retryAfterMs = parseRetryAfterMs(response.headers.get("Retry-After"));
        if (response.ok) {
          await response.arrayBuffer().catch(() => void 0);
          return { action: "retry", retryAfterMs: 0 };
        }
        return { action: classifyImgError(response.status, true), retryAfterMs };
      } catch {
        return { action: "retry", retryAfterMs: 0 };
      } finally {
        if (timer !== void 0) window.clearTimeout(timer);
        if (probeAbort === controller) probeAbort = null;
      }
    }
    function scheduleRetry(delayMs) {
      clearRetryTimer();
      setStatus("retrying");
      retryTimer = window.setTimeout(() => {
        retryTimer = void 0;
        if (unmounted) return;
        remount();
      }, Math.max(0, delayMs));
    }
    async function onError() {
      if (unmounted || alreadyLoaded()) return;
      clearRetryTimer();
      const raw = String(props.src || "");
      if (!useProxy.value && proxySrc.value && proxySrc.value !== raw) {
        useProxy.value = true;
        remount();
        return;
      }
      const address = proxySrc.value || raw;
      if (!isProxyImgUrl(address)) {
        settleFailed();
        return;
      }
      const verdict = await probeProxy(address);
      if (unmounted || alreadyLoaded()) return;
      if (verdict.action === "expired") {
        settleExpired();
        return;
      }
      if (verdict.action === "terminal") {
        settleFailed();
        return;
      }
      if (attempt.value >= Math.max(0, Number(props.retryMax) || 0)) {
        settleFailed();
        return;
      }
      attempt.value += 1;
      scheduleRetry(retryDelayMs(attempt.value, verdict.retryAfterMs));
    }
    function manualRetry() {
      clearRetryTimer();
      probeAbort?.abort();
      attempt.value = 0;
      useProxy.value = isProxyImgUrl(String(props.src || ""));
      status.value = props.defer ? "queued" : "loading";
      imgKey.value += 1;
      emit("state", status.value);
    }
    function reset() {
      clearRetryTimer();
      probeAbort?.abort();
      attempt.value = 0;
      useProxy.value = false;
      imgKey.value += 1;
      status.value = props.defer ? "queued" : "loading";
      emit("state", status.value);
      checkComplete();
    }
    onMounted(checkComplete);
    watch(() => props.src, reset);
    watch(
      () => props.defer,
      (deferred) => {
        if (!deferred && status.value === "queued") setStatus("loading");
        if (!deferred) checkComplete();
      }
    );
    watch(
      () => props.retryNonce,
      () => {
        if (status.value === "loaded" || !String(props.src || "")) return;
        manualRetry();
      }
    );
    onBeforeUnmount(() => {
      unmounted = true;
      clearRetryTimer();
      probeAbort?.abort();
    });
    return (_ctx, _cache) => {
      return _openBlock(), _createElementBlock("div", {
        class: _normalizeClass(["avh-thumb", [`avh-thumb--${_ctx.variant}`, `avh-thumb--${status.value}`]])
      }, [
        showImg.value ? (_openBlock(), _createElementBlock("img", {
          key: imgKey.value,
          ref_key: "imgEl",
          ref: imgEl,
          src: currentSrc.value,
          alt: _ctx.alt,
          class: _normalizeClass({ "avh-thumb__img--loaded": status.value === "loaded" }),
          referrerpolicy: "no-referrer",
          loading: _ctx.lazy ? "lazy" : "eager",
          decoding: "async",
          onLoad,
          onError
        }, null, 42, _hoisted_1)) : noImage.value || isTerminal.value && !_ctx.retryable ? (_openBlock(), _createElementBlock("div", _hoisted_2, _toDisplayString(_ctx.alt || "无图"), 1)) : isTerminal.value ? (_openBlock(), _createElementBlock("div", _hoisted_3, [
          _createElementVNode("span", _hoisted_4, _toDisplayString(status.value === "expired" ? "链接已过期" : "加载失败"), 1),
          _createElementVNode("button", {
            type: "button",
            class: "avh-thumb__retry",
            onClick: _withModifiers(manualRetry, ["stop"])
          }, "↻ 重试")
        ])) : _createCommentVNode("", true)
      ], 2);
    };
  }
});

const Thumb = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-0cfdb651"]]);

export { PREVIEW_CONCURRENCY as P, Thumb as T, createImageQueue as c };
