import { importShared } from './__federation_fn_import-JrT3xvdd.js';

const {ref} = await importShared('vue');

const BOTTOM_TOAST_MS = 4e3;
const BOTTOM_TOAST_MAX = 4;
const BOTTOM_TOAST_STAGGER_MS = 320;
const bottomToasts = ref([]);
let seq = 0;
const timers = /* @__PURE__ */ new Map();
const staggerTimers = /* @__PURE__ */ new Set();
function clearTimerOf(id) {
  const timer = timers.get(id);
  if (timer === void 0) return;
  globalThis.clearTimeout(timer);
  timers.delete(id);
}
function dismissBottomToast(id) {
  clearTimerOf(id);
  bottomToasts.value = bottomToasts.value.filter((item) => item.id !== id);
}
function clearBottomToasts() {
  timers.forEach((timer) => globalThis.clearTimeout(timer));
  timers.clear();
  staggerTimers.forEach((timer) => globalThis.clearTimeout(timer));
  staggerTimers.clear();
  bottomToasts.value = [];
}
function pushBottomToast(level, text, timeout = BOTTOM_TOAST_MS) {
  const clean = String(text ?? "").trim();
  if (!clean) return 0;
  seq += 1;
  const id = seq;
  const next = [...bottomToasts.value, { id, level, text: clean }];
  next.slice(0, Math.max(0, next.length - BOTTOM_TOAST_MAX)).forEach((item) => clearTimerOf(item.id));
  bottomToasts.value = next.slice(-BOTTOM_TOAST_MAX);
  if (timeout > 0) {
    timers.set(id, globalThis.setTimeout(() => dismissBottomToast(id), timeout));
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
    const stagger = globalThis.setTimeout(() => {
      staggerTimers.delete(stagger);
      pushBottomToast(level, text, timeout);
    }, index * BOTTOM_TOAST_STAGGER_MS);
    staggerTimers.add(stagger);
  });
}

export { playBottomToasts as a, bottomToasts as b, clearBottomToasts as c, dismissBottomToast as d, pushBottomToast as p };
