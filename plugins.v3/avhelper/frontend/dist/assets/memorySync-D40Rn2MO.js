import { c as cachedDetail } from './prefetchDetail-DW8O6dPH.js';
import { r as rankCache } from './discoverCache-mytJEKlS.js';
import { s as squareCache } from './ptSquareCache-DQbMnkYe.js';
import { s as sharedViewCache } from './viewCache-J_mr2x5m.js';
import { n as normKey } from './downloadHistory-Bm1WahWP.js';

const HISTORY_DOWNLOADS_CACHE_KEY = "history.downloads";
const HISTORY_MEMORY_CACHE_KEY = "history.memory";
function sameNumber(left, right) {
  const a = normKey(left);
  const b = normKey(right);
  return !!a && a === b;
}
function applySeen(target, seen) {
  if (seen) target.seen = seen;
  else {
    delete target.seen;
    target.downloaded = false;
  }
}
function syncMemoryAcrossCaches(number, seen, pluginId = "") {
  const key = String(number ?? "").trim();
  if (!key) return;
  const entry = cachedDetail(key);
  const movie = entry && entry.data ? entry.data.movie : null;
  if (movie && typeof movie === "object") applySeen(movie, seen);
  rankCache.forEach((item) => {
    const list = item && Array.isArray(item.data) ? item.data : [];
    list.forEach((card) => {
      if (card && typeof card === "object" && sameNumber(card.number, key)) {
        applySeen(card, seen);
      }
    });
  });
  squareCache.forEach((page) => {
    const list = page && Array.isArray(page.items) ? page.items : [];
    list.forEach((card) => {
      if (card && typeof card === "object") {
        const target = card.number || card.key;
        if (sameNumber(target, key)) applySeen(card, seen);
      }
    });
  });
  sharedViewCache(HISTORY_DOWNLOADS_CACHE_KEY, void 0, pluginId).invalidate();
  sharedViewCache(HISTORY_MEMORY_CACHE_KEY, void 0, pluginId).invalidate();
}

export { HISTORY_DOWNLOADS_CACHE_KEY as H, HISTORY_MEMORY_CACHE_KEY as a, syncMemoryAcrossCaches as s };
