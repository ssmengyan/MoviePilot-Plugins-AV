import { importShared } from './__federation_fn_import-JrT3xvdd.js';

const {computed,nextTick,onBeforeUnmount,onMounted,ref,toValue,watch} = await importShared('vue');

const PAGE_SIZE = 60;
const NEAR_BOTTOM = 200;
function usePagedList(source, options = {}) {
  const pageSize = Math.max(1, Math.floor(Number(options.pageSize) || PAGE_SIZE));
  const gapValue = Number(options.gap);
  const gap = Number.isFinite(gapValue) && gapValue > 0 ? gapValue : NEAR_BOTTOM;
  const all = computed(() => {
    const value = toValue(source);
    return Array.isArray(value) ? value : [];
  });
  const shown = ref(pageSize);
  const total = computed(() => all.value.length);
  const rows = computed(() => all.value.slice(0, shown.value));
  const hasMore = computed(() => shown.value < total.value);
  function loadMore() {
    if (!hasMore.value) return false;
    shown.value = Math.min(total.value, shown.value + pageSize);
    return true;
  }
  function loadAll() {
    shown.value = total.value;
  }
  function reset() {
    shown.value = pageSize;
  }
  watch(all, () => reset());
  const sentinel = ref(null);
  let scroller = null;
  let frame = 0;
  function findScroller(start) {
    let el = start;
    while (el && el !== document.body && el !== document.documentElement) {
      const overflowY = window.getComputedStyle(el).overflowY;
      if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") return el;
      el = el.parentElement;
    }
    return null;
  }
  function activeScroller() {
    const winTop = window.scrollY || document.documentElement.scrollTop || 0;
    const inner = scroller;
    if (inner && inner.scrollHeight - inner.clientHeight > 1) {
      if (inner.scrollTop > 0 || winTop <= 0) return inner;
    }
    return null;
  }
  function gapToBottom() {
    const el = sentinel.value;
    if (!el) return Number.POSITIVE_INFINITY;
    const rect = el.getBoundingClientRect();
    if (!rect.height && !rect.width) return Number.POSITIVE_INFINITY;
    const inner = activeScroller();
    const visibleBottom = inner ? Math.min(inner.getBoundingClientRect().bottom, window.innerHeight) : window.innerHeight;
    return rect.bottom - visibleBottom;
  }
  function pump() {
    if (!hasMore.value) return;
    if (gapToBottom() > gap) return;
    if (!loadMore()) return;
    void nextTick(pump);
  }
  function onScroll() {
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      pump();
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
    scroller = findScroller(sentinel.value ? sentinel.value.parentElement : null);
    if (scroller) scroller.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    void nextTick(pump);
  }
  watch(sentinel, () => attach(), { flush: "post" });
  onMounted(() => {
    if (sentinel.value) attach();
  });
  onBeforeUnmount(() => {
    detach();
    if (frame) {
      window.cancelAnimationFrame(frame);
      frame = 0;
    }
  });
  return {
    rows,
    shown,
    total,
    hasMore,
    pageSize,
    loadMore,
    loadAll,
    reset,
    sentinel
  };
}

export { usePagedList as u };
