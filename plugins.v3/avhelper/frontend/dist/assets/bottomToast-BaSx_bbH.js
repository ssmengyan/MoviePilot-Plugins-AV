import { importShared } from './__federation_fn_import-JrT3xvdd.js';

const {ref} = await importShared('vue');

const BOTTOM_TOAST_MS = 4e3;
const BOTTOM_TOAST_STAGGER_MS = 320;
const bottomToasts = ref([]);
let seq = 0;
const timers = /* @__PURE__ */ new Map();
function dismissBottomToast(id) {
  const timer = timers.get(id);
  if (timer !== void 0) {
    window.clearTimeout(timer);
    timers.delete(id);
  }
  bottomToasts.value = bottomToasts.value.filter((item) => item.id !== id);
}
function pushBottomToast(level, text, timeout = BOTTOM_TOAST_MS) {
  const clean = String(text ?? "").trim();
  if (!clean) return 0;
  seq += 1;
  const id = seq;
  bottomToasts.value = [...bottomToasts.value, { id, level, text: clean }].slice(-4);
  if (timeout > 0) {
    timers.set(id, window.setTimeout(() => dismissBottomToast(id), timeout));
  }
  return id;
}
function normalizeLevel(raw) {
  const level = String(raw ?? "info");
  if (level === "success" || level === "warning" || level === "error") return level;
  return "info";
}
function playBottomToasts(raw, timeout = BOTTOM_TOAST_MS) {
  if (!Array.isArray(raw)) return;
  raw.forEach((item, index) => {
    const record = item || {};
    const level = normalizeLevel(record.level);
    const text = String(record.text ?? "");
    if (index === 0) {
      pushBottomToast(level, text, timeout);
      return;
    }
    window.setTimeout(
      () => pushBottomToast(level, text, timeout),
      index * BOTTOM_TOAST_STAGGER_MS
    );
  });
}

export { playBottomToasts as a, bottomToasts as b, dismissBottomToast as d, pushBottomToast as p };
