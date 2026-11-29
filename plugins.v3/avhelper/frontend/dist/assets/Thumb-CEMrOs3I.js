import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {normalizeClass:_normalizeClass,openBlock:_openBlock,createElementBlock:_createElementBlock,toDisplayString:_toDisplayString} = await importShared('vue');

const _hoisted_1 = ["src", "alt", "loading"];
const _hoisted_2 = {
  key: 1,
  class: "avh-thumb__noimg"
};
const {computed,onMounted,ref,watch} = await importShared('vue');

const PROXY_MARK = "/img?url=";
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "Thumb",
  props: {
    src: { default: "" },
    alt: { default: "无图" },
    pluginId: { default: "" },
    variant: { default: "plain" },
    lazy: { type: Boolean, default: true },
    forcePlaceholder: { type: Boolean, default: false }
  },
  emits: ["failed"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const useProxy = ref(false);
    const failed = ref(false);
    const loaded = ref(false);
    const imgEl = ref(null);
    function onLoad() {
      loaded.value = true;
    }
    onMounted(() => {
      const el = imgEl.value;
      if (el && el.complete && el.naturalWidth > 0) loaded.value = true;
    });
    watch(
      () => props.src,
      () => {
        useProxy.value = false;
        failed.value = false;
        loaded.value = false;
      }
    );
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
    const showPlaceholder = computed(
      () => props.forcePlaceholder || !String(props.src || "") || failed.value || !currentSrc.value
    );
    function onError() {
      const raw = String(props.src || "");
      if (!useProxy.value && proxySrc.value && proxySrc.value !== raw) {
        useProxy.value = true;
        return;
      }
      failed.value = true;
      emit("failed", raw);
    }
    return (_ctx, _cache) => {
      return _openBlock(), _createElementBlock("div", {
        class: _normalizeClass(["avh-thumb", `avh-thumb--${_ctx.variant}`])
      }, [
        !showPlaceholder.value ? (_openBlock(), _createElementBlock("img", {
          key: 0,
          ref_key: "imgEl",
          ref: imgEl,
          src: currentSrc.value,
          alt: _ctx.alt,
          class: _normalizeClass({ "avh-thumb__img--loaded": loaded.value }),
          referrerpolicy: "no-referrer",
          loading: _ctx.lazy ? "lazy" : "eager",
          decoding: "async",
          onLoad,
          onError
        }, null, 42, _hoisted_1)) : (_openBlock(), _createElementBlock("div", _hoisted_2, _toDisplayString(_ctx.alt || "无图"), 1))
      ], 2);
    };
  }
});

const Thumb = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-4bcb1dcc"]]);

export { Thumb as T };
