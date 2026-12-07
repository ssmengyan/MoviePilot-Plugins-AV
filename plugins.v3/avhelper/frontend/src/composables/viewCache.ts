/**
 * 视图级短 TTL 缓存（Stale-While-Revalidate）：让「切走再切回」的列表 0ms 出内容。
 *
 * 为什么需要它：数据台是 `<component :is>` 切栏（**没有 keep-alive**），切走就是卸载组件，
 * `<script setup>` 里的 `items` 跟着丢；切回来时列表清空、先画整页骨架、再等一次
 * `GET plugin/...` —— 用户看到的是"每次切栏都闪一下"。
 *
 * 而"列表数据本身在几十秒内不会变"（库索引 5 分钟缓存、下载台账只在自己删/插件写入时变），
 * 所以这里给一层**模块级**快照：挂载时命中就直接画，过期了也先画旧快照再后台静默刷新
 * （真正的秒开）；用户点「刷新」/删记录/改记忆时调 `invalidate()` 强刷，
 * **绝不让陈旧数据冒充最新结果**。
 *
 * 只做三件事，故意保持极简（便于单测、也不替调用方猜业务）：
 * - `get()`：拿快照（没有就 `null`，**过期也照给** —— 那是 SWR 的"stale"）；
 * - `isFresh()`：快照是否还在 TTL 内（决定要不要后台刷新）；
 * - `set()` / `invalidate()`：写快照 / 丢掉快照。
 *
 * 不做请求、不碰 Vue 响应式、不自动刷新：这些是调用方（视图）的职责，
 * 本模块只管"这份数据有多旧"。
 */

import { CACHE_LIMITS, registerCache, scopedKey, setBounded } from './cacheScope'

/** 默认 TTL：30 秒（切栏来回的典型间隔；再长就有"看到旧数据"的风险）。 */
export const VIEW_CACHE_TTL = 30_000

export interface ViewCache<T> {
  /** 当前快照；`null` = 从没写过或被 `invalidate()` 清掉。**过期也照给**。 */
  get(): T | null
  /** 快照是否存在且还在 TTL 内。 */
  isFresh(): boolean
  /** 快照的写入时间戳（毫秒）；没有快照时是 0。 */
  stamp(): number
  /** 写一份新快照（同时刷新时间戳）。 */
  set(data: T): void
  /** 丢掉快照（手动刷新 / 删除 / 改记忆后调，确保下一次读不会拿到陈旧数据）。 */
  invalidate(): void
}

/** 共享缓存登记表（`sharedViewCache` 专用；单测可用 `__resetSharedViewCaches()` 清空）。 */
const REGISTRY = new Map<string, ViewCache<any>>()

/**
 * 造一份**跨卸载共享**的视图缓存，并按插件实例隔离（FND-012）。
 *
 * 为什么不能直接在 `<script setup>` 顶层写 `createViewCache()`：那段代码**每个组件实例**
 * 都跑一次，切栏重挂就得到一份全新（空的）缓存 —— 白忙。视图必须拿**模块级**的那一份，
 * 所以这里用一个进程级登记表按名字复用（同一个名字 + 同一个实例 id 永远是同一个实例）。
 *
 * 为什么要 `pluginId`：分身场景下同一个联邦产物会被两个插件实例各挂一份，只按栏目名
 * 复用会让两个实例共用同一份快照（A 实例的库列表出现在 B 实例里）。以前只能靠"同时只开
 * 一个弹窗"兜着，现在键里带上实例 id 就不必依赖那个前提。
 *
 * 容量：登记表也有上限（`CACHE_LIMITS.views`），分身实例多、或栏目改名留下的旧键
 * 会按最旧淘汰，不会随会话无限增长。
 */
export function sharedViewCache<T>(
  key: string,
  ttlMs: number = VIEW_CACHE_TTL,
  pluginId: string = '',
): ViewCache<T> {
  const name = scopedKey(key, pluginId)
  const existing = REGISTRY.get(name)
  if (existing) return existing as ViewCache<T>
  const created = createViewCache<T>(ttlMs)
  setBounded(REGISTRY, name, created, CACHE_LIMITS.views)
  return created
}

/** 清空共享登记表（设置台「清理缓存」与单测共用；返回前把每个快照也丢掉）。 */
export function clearSharedViewCaches(): void {
  REGISTRY.forEach(cache => cache.invalidate())
  REGISTRY.clear()
}

// 清缓存清干净（FND-012）：设置台那颗按钮走 `clearAllCaches()`，这里在 import 时登记。
registerCache('views', clearSharedViewCaches)

/** 清空共享登记表（单测用；生产代码走 `clearSharedViewCaches()`）。 */
export function __resetSharedViewCaches(): void {
  clearSharedViewCaches()
}

/**
 * 造一份视图缓存。
 *
 * :param ttlMs: 新鲜期（毫秒）；传 `0` 表示永远算过期（只当"有快照就先用"的兜底）。
 * :param now: 取时间的函数，单测可注入假时钟。
 */
export function createViewCache<T>(ttlMs: number = VIEW_CACHE_TTL, now: () => number = Date.now): ViewCache<T> {
  let snapshot: T | null = null
  let at = 0
  const ttl = Number.isFinite(ttlMs) ? Math.max(0, Number(ttlMs)) : VIEW_CACHE_TTL

  return {
    get(): T | null {
      return snapshot
    },
    isFresh(): boolean {
      if (snapshot === null) return false
      return now() - at < ttl
    },
    stamp(): number {
      return snapshot === null ? 0 : at
    },
    set(data: T): void {
      snapshot = data
      at = now()
    },
    invalidate(): void {
      snapshot = null
      at = 0
    },
  }
}
