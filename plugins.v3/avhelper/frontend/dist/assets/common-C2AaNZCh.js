import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { r as registerCache } from './cacheScope-Clc5Ia5R.js';

const {ref} = await importShared('vue');
function scoreLevel(score, pass) {
  if (!pass) return "lo";
  const value = Number(score);
  if (value >= 80) return "hi";
  if (value >= 55) return "mid";
  return "lo";
}
const FILL_LIMIT = 3;
const fillQueue = [];
const fillTried = /* @__PURE__ */ new Set();
const fillCooldown = /* @__PURE__ */ new Map();
const THUMB_RETRY_COOLDOWN_MS = 3e4;
let fillBusy = false;
function canFill(num) {
  if (!num || fillTried.has(num)) return false;
  const until = fillCooldown.get(num) || 0;
  return until <= Date.now();
}
const filledThumbs = ref({});
function queueThumb(api, number) {
  const num = String(number ?? "");
  if (!canFill(num)) return;
  fillTried.add(num);
  fillQueue.push(num);
  void pumpThumbFill(api);
}
function queueMissingThumbs(api, items) {
  (items || []).filter((item) => item && item.number && !item.thumb).map((item) => String(item.number)).filter(canFill).slice(0, FILL_LIMIT).forEach((num) => queueThumb(api, num));
}
async function pumpThumbFill(api) {
  if (fillBusy) return;
  const num = fillQueue.shift();
  if (!num) return;
  fillBusy = true;
  try {
    const raw = await api.get("plugin/detail", { params: { number: num } });
    const payload = raw && typeof raw === "object" && "success" in raw ? raw.data ?? raw : raw;
    const thumb = payload?.movie?.thumb;
    if (typeof thumb === "string" && thumb) {
      filledThumbs.value = { ...filledThumbs.value, [num]: thumb };
    }
  } catch {
    fillTried.delete(num);
    fillCooldown.set(num, Date.now() + THUMB_RETRY_COOLDOWN_MS);
  } finally {
    fillBusy = false;
    void pumpThumbFill(api);
  }
}
function resetThumbFill() {
  fillQueue.length = 0;
  fillTried.clear();
  fillCooldown.clear();
  filledThumbs.value = {};
}
registerCache("thumbs", resetThumbFill);

export { queueThumb as a, filledThumbs as f, queueMissingThumbs as q, scoreLevel as s };
