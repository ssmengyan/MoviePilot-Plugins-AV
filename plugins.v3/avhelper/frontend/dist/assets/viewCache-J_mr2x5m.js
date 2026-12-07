import { s as scopedKey, a as setBounded, C as CACHE_LIMITS, r as registerCache } from './cacheScope-Clc5Ia5R.js';

const VIEW_CACHE_TTL = 3e4;
const REGISTRY = /* @__PURE__ */ new Map();
function sharedViewCache(key, ttlMs = VIEW_CACHE_TTL, pluginId = "") {
  const name = scopedKey(key, pluginId);
  const existing = REGISTRY.get(name);
  if (existing) return existing;
  const created = createViewCache(ttlMs);
  setBounded(REGISTRY, name, created, CACHE_LIMITS.views);
  return created;
}
function clearSharedViewCaches() {
  REGISTRY.forEach((cache) => cache.invalidate());
  REGISTRY.clear();
}
registerCache("views", clearSharedViewCaches);
function createViewCache(ttlMs = VIEW_CACHE_TTL, now = Date.now) {
  let snapshot = null;
  let at = 0;
  const ttl = Number.isFinite(ttlMs) ? Math.max(0, Number(ttlMs)) : VIEW_CACHE_TTL;
  return {
    get() {
      return snapshot;
    },
    isFresh() {
      if (snapshot === null) return false;
      return now() - at < ttl;
    },
    stamp() {
      return snapshot === null ? 0 : at;
    },
    set(data) {
      snapshot = data;
      at = now();
    },
    invalidate() {
      snapshot = null;
      at = 0;
    }
  };
}

export { sharedViewCache as s };
