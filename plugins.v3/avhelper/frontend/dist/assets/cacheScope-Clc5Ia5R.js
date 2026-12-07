const CACHE_LIMITS = {
  /** 单个实例的演员作品史页缓存（每个演员一页，翻页键另算）。 */
  actorPages: 60,
  /** 详情缓存（番号条数）。 */
  detail: 600,
  /** 长图解析状态（与详情同量级）。 */
  long: 600,
  /** 榜单缓存（周期 × 分类 × 实例，正常最多几十条）。 */
  rank: 24,
  /** PT 广场按筛选键分组的页面缓存。 */
  square: 24,
  /** PT 广场「番号 → 现货」快照。 */
  squareTable: 800,
  /** 切栏 SWR 快照（栏目总数 × 实例）。 */
  views: 32,
  /** 实例缓存登记表本身（防止分身无限注册）。 */
  scopes: 8
};
const SEP = "\0";
const DEFAULT_SCOPE = "default";
let activeScope = DEFAULT_SCOPE;
function normalizeCacheScope(pluginId) {
  const raw = String(pluginId ?? "").trim();
  return raw || DEFAULT_SCOPE;
}
function setCacheScope(pluginId) {
  activeScope = normalizeCacheScope(pluginId);
}
function cacheScope() {
  return activeScope;
}
function scopedKey(key, pluginId) {
  const part = String(key ?? "");
  if (!part) return "";
  const scope = pluginId === void 0 ? cacheScope() : normalizeCacheScope(pluginId);
  return `${scope}${SEP}${part}`;
}
function unscopedKey(key) {
  const text = String(key ?? "");
  const index = text.indexOf(SEP);
  return index < 0 ? text : text.slice(index + SEP.length);
}
function setBounded(map, key, value, limit) {
  map.delete(key);
  map.set(key, value);
  const max = Number.isFinite(limit) ? Math.max(1, Math.floor(Number(limit))) : 1;
  while (map.size > max) {
    const oldest = map.keys().next();
    if (oldest.done) break;
    map.delete(oldest.value);
  }
}
const registry = /* @__PURE__ */ new Map();
function registerCache(name, clear) {
  registry.set(String(name || ""), clear);
}
function clearAllCaches() {
  registry.forEach((clear) => {
    try {
      clear();
    } catch {
    }
  });
}

export { CACHE_LIMITS as C, setBounded as a, setCacheScope as b, clearAllCaches as c, normalizeCacheScope as n, registerCache as r, scopedKey as s, unscopedKey as u };
