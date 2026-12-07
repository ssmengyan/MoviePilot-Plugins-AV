/**
 * 「我的演员」页的**模块级**缓存（FND-012）。
 *
 * 为什么单独成文件：`ActorsView.vue` 里那两个 `const pageCache = reactive(new Map())` /
 * `const rankCache = { ... }` 虽然写在 `<script setup>` 顶层、注释也写着"放模块级"，但
 * `<script setup>` 的全部顶层代码都会被编译进 `setup()` —— **每个组件实例各跑一次**。
 * 数据台是 `<component :is>` 切栏（没有 keep-alive），切走即卸载，于是"来回看同一个演员
 * 不重抓"这条纪律从来没有生效过：每次回来都是空缓存、重新起一次 javdb 子进程。
 *
 * 这里把两份缓存搬到真正的模块作用域，并按插件实例隔离：
 * - `actorPageCache(pluginId)`：`page:actor:<name>` 页缓存（演员作品史，服务端分页）；
 * - `actorRankCache(pluginId)`：演员榜 `CACHE['actors']`（挑选弹窗用）。
 *
 * 两份都有容量上限（`setBounded`），长会话里翻几十个演员不会把内存一直撑大。
 */
import { reactive } from 'vue'
import type { FavActor } from './storeTypes'
import {
  CACHE_LIMITS,
  normalizeCacheScope,
  registerCache,
  setBounded,
} from './cacheScope'

/** 缓存条目：老 `put(key, {data})` / `put(key, {error})` 的同形状。 */
export interface Cached<T> {
  error: string
  data: T
}

/** 演员榜缓存条目（`data` 为 `null` = 还没成功抓过）。 */
export interface ActorRankEntry {
  error: string
  data: FavActor[] | null
}

/** 一个插件实例的两份缓存。 */
interface ScopeState {
  page: Map<string, Cached<any>>
  rank: ActorRankEntry
}

/** 实例 id → 两份缓存。用 `reactive(Map)` 是为了让 `pageCache` 晚到的写入能触发重绘。 */
const scopes = reactive(new Map<string, ScopeState>())

/** 取（或惰性建）某个实例的缓存组；实例数量本身也有上限。 */
function stateOf(pluginId: unknown): ScopeState {
  const scope = normalizeCacheScope(pluginId)
  const hit = scopes.get(scope)
  if (hit) return hit
  const created: ScopeState = {
    page: reactive(new Map<string, Cached<any>>()),
    // `reactive` 与 `page` 同一理由：`scopes` 是 `reactive(Map)`，取值时会对深层对象再包一层代理；
    // 创建时就包好才能保证每次 `actorRankCache()` 拿到的是**同一个**引用（组件卸载重挂也认它）。
    rank: reactive<ActorRankEntry>({ error: '', data: null }),
  }
  setBounded(scopes, scope, created, CACHE_LIMITS.scopes)
  return created
}

/**
 * 演员作品史页缓存（老 `CACHE['page:actor:'+name]`）。
 *
 * 返回的 Map 就是该实例的那一份：组件卸载/重挂后拿到同一个对象，数据还在。
 */
export function actorPageCache<T = any>(pluginId: unknown = ''): Map<string, Cached<T>> {
  return stateOf(pluginId).page as Map<string, Cached<T>>
}

/** 写一页（带容量上限：超了淘汰最旧的一页）。 */
export function putActorPage<T>(pluginId: unknown, key: string, entry: Cached<T>): void {
  const name = String(key || '')
  if (!name) return
  setBounded(actorPageCache<T>(pluginId), name, entry, CACHE_LIMITS.actorPages)
}

/** 演员榜缓存（老 `CACHE['actors']`）。同一实例永远是同一个对象，可以就地改字段。 */
export function actorRankCache(pluginId: unknown = ''): ActorRankEntry {
  return stateOf(pluginId).rank
}

/** 清空全部实例的演员缓存（设置台「清理缓存」走 `clearAllCaches()`，这里在 import 时登记）。 */
export function clearActorsCaches(): void {
  scopes.clear()
}

registerCache('actors', clearActorsCaches)
