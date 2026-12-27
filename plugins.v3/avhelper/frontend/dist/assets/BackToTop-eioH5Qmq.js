import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { s as scrollBehavior } from './a11y-e1dxR9Vy.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

function findScroller(start) {
  let el = start;
  while (el && el !== document.body && el !== document.documentElement) {
    const overflowY = window.getComputedStyle(el).overflowY;
    if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") return el;
    el = el.parentElement;
  }
  return null;
}
function activeScrollTarget(scroller) {
  const winTop = window.scrollY || document.documentElement.scrollTop || 0;
  const inner = scroller;
  if (inner && inner.scrollHeight - inner.clientHeight > 1) {
    if (inner.scrollTop > 0 || winTop <= 0) return { el: inner, top: inner.scrollTop };
  }
  return { el: window, top: winTop };
}
const saved = /* @__PURE__ */ new Map();
function saveSectionScroll(key, start) {
  const name = String(key || "");
  if (!name) return;
  const { top } = activeScrollTarget(findScroller(start));
  if (top > 0) saved.set(name, top);
  else saved.delete(name);
}
let pendingRaf = 0;
let restoreToken = 0;
function cancelSectionScrollRestore() {
  restoreToken += 1;
  if (pendingRaf) {
    window.cancelAnimationFrame(pendingRaf);
    pendingRaf = 0;
  }
}
function writeScrollTop(start, top) {
  const { el } = activeScrollTarget(findScroller(start));
  if (el === window) window.scrollTo(0, top);
  else el.scrollTop = top;
  return el === window ? window.scrollY : el.scrollTop;
}
function restoreSectionScroll(key, start, frames = 4) {
  const name = String(key || "");
  cancelSectionScrollRestore();
  const token = restoreToken;
  const target = Math.max(0, saved.get(name) || 0);
  const apply = (left) => {
    if (token !== restoreToken) return;
    const now = writeScrollTop(start, target);
    if (Math.abs(now - target) > 2 && left > 1) {
      pendingRaf = window.requestAnimationFrame(() => {
        pendingRaf = 0;
        apply(left - 1);
      });
    }
  };
  if (target <= 0) {
    apply(1);
    return;
  }
  pendingRaf = window.requestAnimationFrame(() => {
    pendingRaf = 0;
    apply(frames);
  });
}

const {defineComponent:_defineComponent} = await importShared('vue');

const {createElementVNode:_createElementVNode,normalizeClass:_normalizeClass,normalizeStyle:_normalizeStyle,openBlock:_openBlock,createElementBlock:_createElementBlock} = await importShared('vue');

const {nextTick,onBeforeUnmount,onMounted,ref} = await importShared('vue');
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "BackToTop",
  props: {
    threshold: { default: 260 },
    offset: { default: 18 }
  },
  setup(__props) {
    const props = __props;
    const hostEl = ref(null);
    const show = ref(false);
    let scroller = null;
    let frame = 0;
    function active() {
      return activeScrollTarget(scroller);
    }
    function measure() {
      show.value = active().top > props.threshold;
    }
    function onScroll() {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    }
    function onResize() {
      detach();
      attach();
    }
    function detach() {
      if (scroller) scroller.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
    }
    function attach() {
      detach();
      scroller = findScroller(hostEl.value ? hostEl.value.parentElement : null);
      if (scroller) scroller.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", onResize, { passive: true });
      measure();
    }
    function toTop() {
      active().el.scrollTo({ top: 0, behavior: scrollBehavior() });
    }
    onMounted(() => {
      attach();
      void nextTick(measure);
    });
    onBeforeUnmount(() => {
      detach();
      if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
      }
    });
    return (_ctx, _cache) => {
      return _openBlock(), _createElementBlock("div", {
        ref_key: "hostEl",
        ref: hostEl,
        class: _normalizeClass(["avh-top", { "avh-top--on": show.value }]),
        style: _normalizeStyle({ "--avh-top-bottom": `${_ctx.offset}px` })
      }, [
        _createElementVNode("button", {
          type: "button",
          class: "avh-top__btn",
          title: "回到顶部",
          "aria-label": "回到顶部",
          onClick: toTop
        }, _cache[0] || (_cache[0] = [
          _createElementVNode("span", {
            class: "avh-top__ico",
            "aria-hidden": "true"
          }, [
            _createElementVNode("svg", {
              viewBox: "0 0 24 24",
              width: "17",
              height: "17"
            }, [
              _createElementVNode("path", {
                fill: "currentColor",
                d: "M12 4.4 4.6 11.8l1.5 1.5 4.9-4.9V19.6h2V8.4l4.9 4.9 1.5-1.5z"
              })
            ])
          ], -1),
          _createElementVNode("span", { class: "avh-top__txt" }, "回到顶部", -1)
        ]))
      ], 6);
    };
  }
});

const BackToTop = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-398d748f"]]);

export { BackToTop as B, restoreSectionScroll as r, saveSectionScroll as s };
