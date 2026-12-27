/**
 * 发现榜单的**模块级**状态：榜单缓存 / 后台详情预热（老实现 `ui/views/discover.js` 的
 * `PRE` / `prefetchDetail` / `pumpPrefetch` / `prefetchCards`，以及
 * `ui/core/state.js` 里全局 `CACHE` 的 `rank:<period>:<kind>` 那一半）。
 *
 * 为什么这些必须放模块作用域（`<script setup>` 里的顶层变量会随组件卸载丢掉，
 * 而 `Console.vue` 的 `<component :is>` 没有 keep-alive，切栏目就是卸载）：
 * - 榜单缓存在，切走再回「发现榜单」不重抓榜单（javdb 有站点限流，这条是纪律不是优化）；
 * - 详情缓存在（见 `detailCache.ts`），后台预热的结果才留得住 —— 详情抽屉（S6-7）直接读它；
 * - `period` / `kind` 在，切走再回来还停在你上次看的那一档（老 `S.period` / `S.kind` 是全局的）。
 *
 * **S6-7 拆出来的原因**：详情抽屉的骨架 `skeletonHtml(number)` 要照老 `findMovie(number)`
 * 遍历「所有列表缓存」找那张卡片，它得读这份 `rankCache`；让抽屉反向 import 视图模块
 * 会在 `views/DiscoverView.vue ↔ detail/DetailDrawer.vue` 之间绕一圈，所以榜单缓存
 * 与详情缓存一样，各自落在一个 composable 里，两边都从那儿取。
 */
import { reactive, ref } from 'vue'
import type { PluginApi } from './usePluginApi'
import { PREFETCH_N, createDetailPrefetcher } from './prefetchDetail'
import { cachedDetail, dropDetail } from './detailCache'
import { CACHE_LIMITS, registerCache, scopedKey, setBounded, unscopedKey } from './cacheScope'

/**
 * 每屏后台预热前几张：老 `PREFETCH_N = 6`（调大 = 点开更快、后台开销更多）。
 *
 * 真身搬到 `composables/prefetchDetail.ts` 了（详情抢跑的队列纪律现在由「发现榜单」与
 * 「演员作品史」**共用**）；从这里转出一手，是为了让视图只认一个模块。
 */
export { PREFETCH_N } from './prefetchDetail'

/** 榜单里的一部片（后端 `_movie()`；与 `common/NumCard.vue` 的 `CardMovie` 同 shape）。 */
export interface RankMovie {
  number?: string
  title?: string
  thumb?: string
  date?: string
  /** 分钟数（后端是 int，0/空表示没解析到）。 */
  duration?: number | string
  cnsub?: boolean
  uncensored?: boolean
  /** 磁力条数。 */
  magnets?: number
  actor?: string
  detailAt?: number
  /** javdb 内部 id（打开详情时回传，能省一次「番号 → id」往返）。 */
  id?: string
  /** 已入库（Emby 命中）时是对象。 */
  lib?: { id?: string; name?: string; path?: string; url?: string } | null
  /**
   * 该番号在下载台账里已完成下载（后端 `_movie()` 的 `downloaded`，契约 §5.2）。
   * 与 `lib` 区分：台账记录不因文件被删而消失，所以会出现"下载过、库里却没有"的片子。
   */
  downloaded?: boolean
  /** 此刻正在下载（后端 `_movie()` 的 `downloading`）。 */
  downloading?: boolean
  /** 影片记忆投影（后端 `_movie()` 的 `seen`，没经历过就没有）。 */
  seen?: import('./filmMemory').SeenInfo | null
}

/**
 * 榜单缓存条目：老 `put('rank:'+period+':'+kind, {data}|{error})` 的同形状。
 * **错误条目没有 `data`**（老实现同样只塞 `{error}`）：工具条的「n 部」就是靠这个不显示。
 */
export interface RankEntry {
  error: string
  data?: RankMovie[]
  recheckAt?: number
  stale?: boolean
}

/** 榜单仍可直接显示。首次后台补全期间短轮询，完成后只偶尔检查本地快照。 */
export function acceptRank(key: string, data: RankMovie[], stale: boolean): void {
  const previous = new Map(rankCache.get(key)?.data?.map(m => [m.number, m]))
  for (const movie of data) {
    const old = previous.get(movie.number)
    const detail = cachedDetail(movie.number)
    if (!detail || !movie.detailAt) continue
    if (detail.error || (old?.detailAt && movie.detailAt > old.detailAt)
      || (movie.actor && !detail.data?.movie?.actor) || (old?.id && old.id !== movie.id)) {
      dropDetail(movie.number)
    }
  }
  const pending = data.some(m => m.detailAt === 0)
  rankCache.set(key, { error: '', data, stale, recheckAt: Date.now() + (pending ? 15000 : 300000) })
}

/**
 * 榜单缓存：键 `rank:<period>:<kind>`，跨栏目切换存活（老 `CACHE`）。
 *
 * 实际存储键额外带插件实例作用域（`<实例id>\u0000rank:<period>:<kind>`，FND-012）：
 * 下面这层门面保持原来的调用形状（`get/set/has/delete/forEach`），调用方一字不改，
 * 拿到的却已经是本实例的那一条。`forEach` 回传的是**去作用域**的业务键，
 * 详情抽屉据遍历同号卡片时不必知道键的组成。
 */
const rankStore = reactive(new Map<string, RankEntry>())

export interface RankCacheLike {
  get(key: string): RankEntry | undefined
  set(key: string, entry: RankEntry): void
  has(key: string): boolean
  delete(key: string): void
  clear(): void
  forEach(callback: (entry: RankEntry, key: string) => void): void
  values(): RankEntry[]
  readonly size: number
}

export const rankCache: RankCacheLike = {
  get(key: string): RankEntry | undefined {
    return rankStore.get(scopedKey(key))
  },
  set(key: string, entry: RankEntry): void {
    setBounded(rankStore, scopedKey(key), entry, CACHE_LIMITS.rank)
  },
  has(key: string): boolean {
    return rankStore.has(scopedKey(key))
  },
  delete(key: string): void {
    rankStore.delete(scopedKey(key))
  },
  clear(): void {
    rankStore.clear()
  },
  forEach(callback: (entry: RankEntry, key: string) => void): void {
    rankStore.forEach((entry, key) => callback(entry, unscopedKey(key)))
  },
  values(): RankEntry[] {
    return [...rankStore.values()]
  },
  get size(): number {
    return rankStore.size
  },
}

/** 清空榜单缓存（设置台「清理缓存」走 `clearAllCaches()`，这里在 import 时登记）。 */
export function clearRankCache(): void {
  rankStore.clear()
}

registerCache('rank', clearRankCache)

/** 登录前被拒绝的榜单需要重新加载，旧请求返回时也不能覆盖新账号的结果。 */
export const rankRevision = ref(0)

export function resetRanksAfterLogin(): void {
  const prefix = scopedKey('rank:')
  for (const key of rankStore.keys()) {
    if (key.startsWith(prefix)) rankStore.delete(key)
  }
  rankRevision.value++
}

/**
 * 当前榜单周期：老 `S.period`（默认 `week`，全局存活，切栏目回来不变）。
 * `<script setup>` 的模板绑定只能在 setup 里声明，所以视图里再取一个计算属性。
 */
export const periodState = ref('week')

/** 当前榜单分类：老 `S.kind`（默认 `censored`）。 */
export const kindState = ref('censored')

/**
 * 详情缓存与它的写入口（真身在 `composables/detailCache.ts`）。
 * 转出一手是为了让「发现榜单」这一个模块就能拿到它需要的全部缓存，
 * 不必在两个 composable 之间来回 import（抽屉那边直接 import `detailCache.ts`）。
 */
export { cachedDetail, detailCache, putDetail } from './detailCache'

/** `unwrap`（信封/裸数据两形状兼容）转出一手：视图那边从同一个模块取，少一处 import。 */
export { unwrap } from './usePluginApi'

/**
 * 详情抢跑的队列（老 `PRE = {queue:[], busy:false}`）。
 *
 * **真身在 `composables/prefetchDetail.ts`**：`S6-7` 之后「演员作品史」也要同一套纪律
 * （串行 1 条 / 限量 `PREFETCH_N` / 命中缓存跳过 / 换演员即在途作废），所以抽成
 * `createDetailPrefetcher()`；发现榜单这份仍然是**模块级单例** —— 老 `PRE` 也是全局的，
 * 切栏目、组件卸载都不该把它清掉（那些在途结果照样能进 `detailCache`，抽屉直接受益）。
 */
const rankPrefetcher = createDetailPrefetcher(() => hostApi)

/**
 * 发现榜单当前用的宿主请求器。
 *
 * `prefetchDetail.ts` 是模块级的、拿不到 Vue 的 props（与老实现里模块级的 `apiGet` 同构），
 * 所以这里只记"最近一次传进来的那个"：`prefetchDetail(api, …)` / `prefetchCards(api, …)`
 * 每次都会更新它，语义与老实现一致（同一场会话里只有一套宿主请求器）。
 */
let hostApi: PluginApi | null = null

/**
 * 排一张卡片的详情进预热队列（老 `prefetchDetail(num, id)`）。
 *
 * 四条纪律（前三条与老实现逐条一致，第四条是演员页带出来的）：
 * 1. 命中 `detailCache` 直接跳过（切周期/切分类来回看不重复抓）；
 * 2. 已在队列里不重复排队；
 * 3. 只是**排队**，真正抓取由 `pumpPrefetch` 串行执行；
 * 4. 别的视图（演员作品史）正在抓同一个番号时也不重复发。
 */
export function prefetchDetail(api: PluginApi | null, number: unknown, id?: unknown): void {
  if (!api || typeof api.get !== 'function') return
  hostApi = api
  rankPrefetcher.enqueue(number, id)
}

/**
 * 渲染后预热前 n 张（老 `prefetchCards(root, n)`：连点带滑也只取靠前的 n 张）。
 * 老实现是从 DOM 里取 `.card`，这里直接取同一个数组——列表顺序就是卡片顺序。
 */
export function prefetchCards(
  api: PluginApi | null,
  movies: RankMovie[] | null | undefined,
  n: number = PREFETCH_N,
): void {
  if (!api || typeof api.get !== 'function') return
  hostApi = api
  rankPrefetcher.enqueueMany(movies, n)
}
