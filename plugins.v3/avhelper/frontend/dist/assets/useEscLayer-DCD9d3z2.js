import { importShared } from './__federation_fn_import-JrT3xvdd.js';

function isEscape(event) {
  return event.key === "Escape" || event.key === "Esc";
}
function createEscStack() {
  const layers = [];
  return {
    push(handler) {
      layers.push(handler);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        const index = layers.lastIndexOf(handler);
        if (index >= 0) layers.splice(index, 1);
      };
    },
    handle(event) {
      if (!isEscape(event)) return false;
      const top = layers[layers.length - 1];
      if (!top) return false;
      return top(event) !== "pass";
    },
    size: () => layers.length,
    clear() {
      layers.length = 0;
    }
  };
}
function dispatchEsc(stack, event) {
  if (!isEscape(event)) return false;
  const consumed = stack.handle(event);
  if (consumed) {
    event.preventDefault?.();
    event.stopImmediatePropagation?.();
  }
  return consumed;
}
const escStack = createEscStack();
let bound = false;
function onDocumentKeydown(event) {
  if (barriers > 0) return;
  dispatchEsc(escStack, event);
}
function bindDocument() {
  if (bound || typeof document === "undefined") return;
  bound = true;
  document.addEventListener("keydown", onDocumentKeydown, true);
}
function unbindDocument() {
  if (!bound || typeof document === "undefined") return;
  bound = false;
  document.removeEventListener("keydown", onDocumentKeydown, true);
}
function pushEscLayer(handler) {
  const release = escStack.push(handler);
  bindDocument();
  return () => {
    release();
    if (escStack.size() === 0) unbindDocument();
  };
}
let barriers = 0;
function pushEscBarrier() {
  barriers += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    barriers = Math.max(0, barriers - 1);
    if (barriers === 0 && escStack.size() === 0) unbindDocument();
  };
}

const {onScopeDispose,watch} = await importShared('vue');
function useEscLayer(active, handler) {
  let release = null;
  const stop = watch(
    active,
    (open) => {
      if (open) {
        if (!release) release = pushEscLayer(handler);
        return;
      }
      if (release) {
        release();
        release = null;
      }
    },
    // 同步：同一拍里「关一个、开一个」时顺序必须是确定的（后打开的在栈顶）。
    { immediate: true, flush: "sync" }
  );
  onScopeDispose(() => {
    stop();
    if (release) release();
    release = null;
  });
}
function useEscBarrier(active) {
  let release = null;
  const stop = watch(
    active,
    (on) => {
      if (on) {
        if (!release) release = pushEscBarrier();
        return;
      }
      if (release) {
        release();
        release = null;
      }
    },
    { immediate: true, flush: "sync" }
  );
  onScopeDispose(() => {
    stop();
    if (release) release();
    release = null;
  });
}

export { useEscBarrier as a, useEscLayer as u };
