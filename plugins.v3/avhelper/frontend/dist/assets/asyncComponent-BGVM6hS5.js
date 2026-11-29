import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';
import { E as ErrorState } from './ErrorState-ClfMNbBd.js';

const scriptRel = 'modulepreload';const assetsURL = function(dep, importerUrl) { return new URL(dep, importerUrl).href };const seen = {};const __vitePreload = function preload(baseModule, deps, importerUrl) {
  let promise = Promise.resolve();
  if (true && deps && deps.length > 0) {
    const links = document.getElementsByTagName("link");
    const cspNonceMeta = document.querySelector(
      "meta[property=csp-nonce]"
    );
    const cspNonce = cspNonceMeta?.nonce || cspNonceMeta?.getAttribute("nonce");
    promise = Promise.allSettled(
      deps.map((dep) => {
        dep = assetsURL(dep, importerUrl);
        if (dep in seen) return;
        seen[dep] = true;
        const isCss = dep.endsWith(".css");
        const cssSelector = isCss ? '[rel="stylesheet"]' : "";
        const isBaseRelative = !!importerUrl;
        if (isBaseRelative) {
          for (let i = links.length - 1; i >= 0; i--) {
            const link2 = links[i];
            if (link2.href === dep && (!isCss || link2.rel === "stylesheet")) {
              return;
            }
          }
        } else if (document.querySelector(`link[href="${dep}"]${cssSelector}`)) {
          return;
        }
        const link = document.createElement("link");
        link.rel = isCss ? "stylesheet" : scriptRel;
        if (!isCss) {
          link.as = "script";
        }
        link.crossOrigin = "";
        link.href = dep;
        if (cspNonce) {
          link.setAttribute("nonce", cspNonce);
        }
        document.head.appendChild(link);
        if (isCss) {
          return new Promise((res, rej) => {
            link.addEventListener("load", res);
            link.addEventListener(
              "error",
              () => rej(new Error(`Unable to preload CSS for ${dep}`))
            );
          });
        }
      })
    );
  }
  function handlePreloadError(err) {
    const e = new Event("vite:preloadError", {
      cancelable: true
    });
    e.payload = err;
    window.dispatchEvent(e);
    if (!e.defaultPrevented) {
      throw err;
    }
  }
  return promise.then((res) => {
    for (const item of res || []) {
      if (item.status !== "rejected") continue;
      handlePreloadError(item.reason);
    }
    return baseModule().catch(handlePreloadError);
  });
};

const {defineComponent:_defineComponent$1} = await importShared('vue');

const {resolveComponent:_resolveComponent,createVNode:_createVNode,toDisplayString:_toDisplayString,createElementVNode:_createElementVNode,openBlock:_openBlock$1,createElementBlock:_createElementBlock} = await importShared('vue');

const _hoisted_1 = {
  class: "avh-async-loading",
  role: "status",
  "aria-live": "polite"
};
const _hoisted_2 = { class: "avh-async-loading__text" };
const _sfc_main$1 = /* @__PURE__ */ _defineComponent$1({
  __name: "AsyncLoading",
  props: {
    text: { default: "正在加载…" }
  },
  setup(__props) {
    return (_ctx, _cache) => {
      const _component_v_progress_circular = _resolveComponent("v-progress-circular");
      return _openBlock$1(), _createElementBlock("div", _hoisted_1, [
        _createVNode(_component_v_progress_circular, {
          indeterminate: "",
          size: "24",
          color: "primary"
        }),
        _createElementVNode("span", _hoisted_2, _toDisplayString(_ctx.text), 1)
      ]);
    };
  }
});

const AsyncLoading = /* @__PURE__ */ _export_sfc(_sfc_main$1, [["__scopeId", "data-v-7345a4ed"]]);

const ASYNC_RETRY_KEY = Symbol("avh-async-retry");

const {defineComponent:_defineComponent} = await importShared('vue');

const {unref:_unref,openBlock:_openBlock,createBlock:_createBlock} = await importShared('vue');

const {inject} = await importShared('vue');
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "AsyncLoadError",
  props: {
    error: {}
  },
  setup(__props) {
    const retry = inject(ASYNC_RETRY_KEY, () => {
    });
    return (_ctx, _cache) => {
      return _openBlock(), _createBlock(ErrorState, {
        message: "组件模块加载失败（可能插件刚完成更新），请点击重试或刷新页面",
        "retry-text": "重试",
        onRetry: _unref(retry)
      }, null, 8, ["onRetry"]);
    };
  }
});

const {computed,defineAsyncComponent,defineComponent,h,provide,ref} = await importShared('vue');
function definePluginAsync(loader) {
  return defineComponent({
    name: "AvhAsyncBoundary",
    // 属性由下面显式转发给内层组件；开着自动继承会把同一批属性应用两次。
    inheritAttrs: false,
    setup(_, { attrs }) {
      const attempt = ref(0);
      provide(ASYNC_RETRY_KEY, () => {
        attempt.value += 1;
      });
      const inner = computed(() => defineAsyncComponent({
        loader,
        delay: 150,
        timeout: 3e4,
        loadingComponent: AsyncLoading,
        errorComponent: _sfc_main,
        onError(_error, retry, fail, attempts) {
          if (attempts <= 3) retry();
          else fail();
        }
      }));
      return () => h(inner.value, { ...attrs, key: attempt.value });
    }
  });
}

export { __vitePreload as _, definePluginAsync as d };
