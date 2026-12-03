const VIEW_CACHE_TTL = 3e4;
const REGISTRY = /* @__PURE__ */ new Map();
function sharedViewCache(key, ttlMs = VIEW_CACHE_TTL) {
  const existing = REGISTRY.get(key);
  if (existing) return existing;
  const created = createViewCache(ttlMs);
  REGISTRY.set(key, created);
  return created;
}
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
