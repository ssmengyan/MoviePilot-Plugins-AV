import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {renderList:_renderList,Fragment:_Fragment,openBlock:_openBlock,createElementBlock:_createElementBlock,createElementVNode:_createElementVNode,normalizeStyle:_normalizeStyle} = await importShared('vue');

const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "PosterGridSkeleton",
  props: {
    count: { default: 12 },
    minWidth: { default: 172 }
  },
  setup(__props) {
    const props = __props;
    return (_ctx, _cache) => {
      return _openBlock(), _createElementBlock("div", {
        class: "avh-poster-skeleton",
        style: _normalizeStyle({ gridTemplateColumns: `repeat(auto-fill, minmax(${props.minWidth}px, 1fr))` }),
        role: "status",
        "aria-live": "polite",
        "aria-label": "正在加载海报"
      }, [
        (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(props.count, (index) => {
          return _openBlock(), _createElementBlock("div", {
            key: index,
            class: "avh-poster-skeleton__card"
          }, _cache[0] || (_cache[0] = [
            _createElementVNode("div", { class: "avh-poster-skeleton__cover" }, null, -1),
            _createElementVNode("div", { class: "avh-poster-skeleton__meta" }, [
              _createElementVNode("div", { class: "avh-poster-skeleton__line avh-poster-skeleton__line--title" }),
              _createElementVNode("div", { class: "avh-poster-skeleton__line" })
            ], -1)
          ]));
        }), 128))
      ], 4);
    };
  }
});

const PosterGridSkeleton = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-8c644873"]]);

export { PosterGridSkeleton as P };
