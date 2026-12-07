/**
 * 模块级缓存的**作用域**与**统一登记表**（FND-012）。
 *
 * 三件事：
 * 1. `pluginId` 隔离：数据台是插件详情弹窗，分身场景下同一个前端产物会被两个实例
 *    各挂一份；以前所有缓存都只按「番号 / 筛选键 / 栏目名」存取，两个实例互相串台。
 *    现在每个缓存键都过一层 `scopedKey()`（`<实例id>\u0000<业务键>`），互不可见。
 * 2. 容量上限：模块级 `Map` 只增不减，长会话里翻几百个番号就永远留在内存里。
 *    `setBounded()` 在写入时按**插入顺序**淘汰最旧的一条（`Map` 天然保序）。
 * 3. 清缓存清干净：设置台「清理缓存」以前只清 `detailCache` 与 `longState`，
 *    榜单 / PT 广场 / 历史 / 记忆 / 已入库 / 补图缓存全都留着，用户看到"清了还在"。
 *    各缓存模块在 import 时 `registerCache(name, clear)`，`clearAllCaches()` 一次全清。
 *
 * 作用域的两种用法：
 * - **显式传 `pluginId`**（切栏 SWR 快照 `sharedViewCache`、演员页缓存 `actorsCache`）：
 *   这两个是"每个实例一份、按实例区分才有意义"的缓存，调用方本来就拿得到 `props.pluginId`；
 * - **当前挂载实例**（详情 / 长图 / 榜单 / PT 广场）：这些缓存被模块级预热器与多个弹层
 *   共用（函数签名里只有番号），统一由 `Console.vue` 在挂载与 `pluginId` 变化时
 *   `setCacheScope()` 写入。同一页面同时挂着两个不同实例属于非典型用法，此时以
 *   **最后挂载**的那个为准 —— 键仍然是分开的，只是"当前是谁"只有一个。
 */

/** 各缓存的容量上限（条）。挑的都是"远大于真实一次会话会碰到的量、又不会无限涨"。 */
export const CACHE_LIMITS = {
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
  scopes: 8,
} as const

/** 作用域分隔符：业务键里不会出现 NUL，拼起来不会误判前缀。 */
const SEP = '\u0000'

/** 默认作用域（宿主没传 pluginId 时）。 */
const DEFAULT_SCOPE = 'default'

let activeScope = DEFAULT_SCOPE

/** `pluginId` → 可用的作用域名（空值归一到 `default`）。 */
export function normalizeCacheScope(pluginId: unknown): string {
  const raw = String(pluginId ?? '').trim()
  return raw || DEFAULT_SCOPE
}

/** 设置「当前挂载实例」的作用域（`Console.vue` 挂载与 `pluginId` 变化时调用）。 */
export function setCacheScope(pluginId: unknown): void {
  activeScope = normalizeCacheScope(pluginId)
}

/** 当前作用域（`:param` 省略时 `scopedKey` 用它）。 */
export function cacheScope(): string {
  return activeScope
}

/**
 * 拼一个带作用域的缓存键。
 *
 * :param key: 业务键（番号 / 筛选键 / 栏目名）
 * :param pluginId: 显式作用域；不传就用当前挂载实例
 */
export function scopedKey(key: unknown, pluginId?: unknown): string {
  const part = String(key ?? '')
  if (!part) return ''
  const scope = pluginId === undefined ? cacheScope() : normalizeCacheScope(pluginId)
  return `${scope}${SEP}${part}`
}

/** 拆掉作用域前缀（遍历缓存时把业务键交回调用方）。 */
export function unscopedKey(key: unknown): string {
  const text = String(key ?? '')
  const index = text.indexOf(SEP)
  return index < 0 ? text : text.slice(index + SEP.length)
}

/**
 * 有上限的写入：同一键覆盖后算"最新"，超出上限时从最旧的一条开始淘汰。
 *
 * :param map: 目标 Map（可以是 `reactive(new Map())`）
 * :param key: 键
 * :param value: 值
 * :param limit: 上限（非法值按 1 处理）
 */
export function setBounded<K, V>(map: Map<K, V>, key: K, value: V, limit: number): void {
  // 先删再写：Map 保插入顺序，覆盖写不会把键挪到末尾，这里显式挪一次才算"最近使用"
  map.delete(key)
  map.set(key, value)
  const max = Number.isFinite(limit) ? Math.max(1, Math.floor(Number(limit))) : 1
  while (map.size > max) {
    const oldest = map.keys().next()
    if (oldest.done) break
    map.delete(oldest.value)
  }
}

/** 缓存名 → 清理函数。 */
const registry = new Map<string, () => void>()

/**
 * 登记一份可清理的缓存（各缓存模块在文件顶层调用一次）。
 *
 * :param name: 缓存名（同名重复登记以最后一次为准，便于单测重置）
 * :param clear: 清空该缓存的函数（必须**同步且彻底**：清空后下一次读必须拿不到旧数据）
 */
export function registerCache(name: string, clear: () => void): void {
  registry.set(String(name || ''), clear)
}

/** 已登记的缓存名（单测与排查用）。 */
export function registeredCacheNames(): string[] {
  return [...registry.keys()]
}

/** 清空全部已登记缓存（设置台「清理缓存」的唯一入口）。 */
export function clearAllCaches(): void {
  registry.forEach(clear => {
    try {
      clear()
    } catch {
      /* 某一份缓存清失败不该拦住其它缓存 */
    }
  })
}

/** 清掉登记表本身（单测用；生产代码不调）。 */
export function __resetCacheRegistry(): void {
  registry.clear()
}
