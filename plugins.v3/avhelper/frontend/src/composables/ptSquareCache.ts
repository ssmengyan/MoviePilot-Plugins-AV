/**
 * PT 广场的模块级共享状态（方案 §4.1）。
 *
 * 为什么放在模块作用域：`Console.vue` 的 `<component :is>` 没有 keep-alive，切到别的栏目
 * 就是卸载视图组件；筛选条件、已加载卡片与「当前番号的 PT 现货」必须跨栏目存活，
 * 否则每次切回来都要重新请求站点（PT 站点有速率限制）。
 *
 * 四块内容：
 * 1. `squareFilter`：筛选状态（站点、分类、四个标签位、库状态、关键词）；
 * 2. `filterKey()`：筛选状态的稳定字符串，作为页面缓存的键，并供单测直接断言；
 * 3. `squareCache`：按筛选键分组的已加载卡片（`items` / `page` / `hasMore` / `cachedAt`）；
 * 4. `squareTable`：番号 → 现货快照（`rememberSquare` / `squareOf`）。详情抽屉据此渲染
 *    「PT 站点现货」区块，不必再次请求站点。
 *
 * 不读取浏览器保存的旧版删除偏好。所有在库资源默认保留。
 */
import { reactive, ref } from 'vue'
import { unwrap, type PluginApi } from './usePluginApi'
import type { DeliveryOverride } from './settingsModel'
import { CACHE_LIMITS, registerCache, scopedKey, setBounded, unscopedKey } from './cacheScope'

/** 站点分类：全部 / 有码 / 无码。 */
export type PtKind = 'all' | 'censored' | 'uncensored'
/** 库状态：全部 / 未入库 / 已入库。 */
/** 库状态筛选：`fresh` = 未看过（在库 / 已下载 / 有影片记忆一律滤掉，影片记忆 §4.2）。 */
export type PtLibFilter = 'all' | 'fresh' | 'unowned' | 'owned'

/** 站点搜索与 PT 广场分别保存筛选状态。 */
export interface PtSquareFilter {
  /** 站点名；空串表示由后端取第一个可用成人区站点。 */
  site: string
  kind: PtKind
  /** 标签位：AI 破解。 */
  ai: boolean
  /** 标签位：中文字幕。 */
  cnsub: boolean
  /** 标签位：4K。 */
  res4k: boolean
  /** 标签位：免费或促销。 */
  free: boolean
  libFilter: PtLibFilter
  /** 站内关键词。 */
  keyword: string
}

/** 站点选项（后端 `sites`）。 */
export interface PtSquareSite {
  name: string
  adapterLabel?: string
}

/** 一条 PT 种子（后端 `PtTorrentOption`，绝不含 `_enclosure`）。 */
export interface PtTorrent {
  change?: string
  /** 服务端票据，提交下载时回传。 */
  token: string
  site?: string
  title?: string
  /** 站点副标题（发布者填写的那一行）。 */
  sub?: string
  spec?: string
  res?: string
  size?: string
  seeders?: number | null
  pubdate?: string
  free?: boolean
  discountLabel?: string
  cnsub?: boolean
  uncensored?: boolean
  aiUncensored?: boolean
  version?: PtVersion
  comparison?: {
    kind: 'none' | 'unknown' | 'same' | 'better' | 'tradeoff'
    label: string
    reasons?: string[]
    gains?: string[]
  }
  score?: number | null
  pass?: boolean
  pageUrl?: string
}

export interface PtVersion {
  crackType: 'ai' | 'original' | 'standard' | 'unknown' | 'conflict'
  subtitle: 'yes' | 'no' | 'unknown' | 'conflict'
  uncensored: boolean
}

/** 库内一个版本（后端 `lib.versions[]`）。 */
export interface PtLibVersion {
  itemId?: string
  version?: PtVersion
  sourceId?: string
  name?: string
  path?: string
  res?: string
  cnsub?: boolean
  aiUncensored?: boolean
  uncensored?: boolean
}

/** 已入库信息（后端 `lib`）。 */
export interface PtLib {
  id?: string
  name?: string
  path?: string
  url?: string
  versionSummary?: string
  versions?: PtLibVersion[]
}

/** 一张番号卡片（后端 `PtSquareCard`）。 */
export interface PtSquareCard {
  key?: string
  number?: string
  title?: string
  cover?: string
  thumb?: string
  actor?: string
  actorFavorited?: boolean
  downloaded?: boolean
  downloading?: boolean
  /** 影片记忆投影（与 `movie().seen` 同一个对象），卡片徽标与选种弹层横幅读它。 */
  seen?: import('./filmMemory').SeenInfo | null
  cnsub?: boolean
  aiUncensored?: boolean
  res4k?: boolean
  free?: boolean
  lib?: PtLib | null
  upgradeHint?: string
  torrents?: PtTorrent[]
}

/** 一页缓存（方案 §4.1：`items` / `page` / `hasMore` / `cachedAt`）。 */
export interface PtSquarePage {
  hiddenCount?: number
  otherKeywords?: string[]
  items: PtSquareCard[]
  page: number
  hasMore: boolean
  cachedAt: string
  /** 本页请求失败的原因（空串 = 正常）。 */
  error: string
  /** 后端实际采用的站点名（`site` 传空时由后端决定）。 */
  site: string
}

/** 番号 → 现货快照（详情抽屉读它）。 */
export interface PtSquareSnapshot {
  number: string
  torrents: PtTorrent[]
  lib: PtLib | null
  versionSummary: string
}

export function newSquareFilter(): PtSquareFilter {
  return {
    site: '', kind: 'all', ai: false, cnsub: false, res4k: false,
    free: false, libFilter: 'all', keyword: '',
  }
}

export const squareFilter = reactive(newSquareFilter())

/** 按规则限定可选站点，优先站点在前。没有可用的已选站点时不扩大范围。 */
export function posterSites(available: string[], allowed: string[], preferred: string[]): string[] {
  const scope = available.filter(name => name && (!allowed.length || allowed.includes(name)))
  return [...new Set([...preferred.filter(name => scope.includes(name)), ...scope])]
}

/** 清除标签和库状态后继续展示同一站点、同一关键词的结果。 */
export function clearSquareFilters(state: PtSquareFilter): void {
  Object.assign(state, newSquareFilter(), { site: state.site, keyword: state.keyword })
}

/** 页面缓存存储（真实键带实例作用域；对外仍按 `filterKey()` 存取，FND-012）。 */
const pageStore = reactive(new Map<string, PtSquarePage>())

/**
 * 页面缓存：键 = `filterKey()`（站点本身也是筛选键的一部分）。
 *
 * 门面与榜单缓存同构：调用方写业务键，存取时自动带插件实例作用域；
 * 超出 `CACHE_LIMITS.square` 时淘汰最旧那一组筛选。
 */
export const squareCache = {
  get(key: string): PtSquarePage | undefined {
    return pageStore.get(scopedKey(key))
  },
  set(key: string, page: PtSquarePage): void {
    setBounded(pageStore, scopedKey(key), page, CACHE_LIMITS.square)
  },
  has(key: string): boolean {
    return pageStore.has(scopedKey(key))
  },
  delete(key: string): void {
    pageStore.delete(scopedKey(key))
  },
  clear(): void {
    pageStore.clear()
  },
  forEach(callback: (page: PtSquarePage, key: string) => void): void {
    pageStore.forEach((page, key) => callback(page, unscopedKey(key)))
  },
  get size(): number {
    return pageStore.size
  },
}

/** 可用成人区站点（后端每次响应都会带，供筛选栏画站点页签）。 */
export const squareSites = ref<PtSquareSite[]>([])

/** 番号 → 现货快照（模块级，详情抽屉与 PT 广场共用；键带实例作用域）。 */
const tableStore = reactive(new Map<string, PtSquareSnapshot>())

/** 现货快照门面：与 `squareCache` 同一套（业务键 = 番号）。 */
export const squareTable = {
  get(number: unknown): PtSquareSnapshot | undefined {
    const key = scopedKey(number)
    return key ? tableStore.get(key) : undefined
  },
  set(number: unknown, snapshot: PtSquareSnapshot): void {
    const key = scopedKey(number)
    if (!key) return
    setBounded(tableStore, key, snapshot, CACHE_LIMITS.squareTable)
  },
  has(number: unknown): boolean {
    const key = scopedKey(number)
    return !!key && tableStore.has(key)
  },
  delete(number: unknown): void {
    const key = scopedKey(number)
    if (key) tableStore.delete(key)
  },
  clear(): void {
    tableStore.clear()
  },
  forEach(callback: (snapshot: PtSquareSnapshot, key: string) => void): void {
    tableStore.forEach((snapshot, key) => callback(snapshot, unscopedKey(key)))
  },
  get size(): number {
    return tableStore.size
  },
}

/** 清空 PT 广场的两份缓存（设置台「清理缓存」走 `clearAllCaches()`，这里在 import 时登记）。 */
export function clearPtSquareCaches(): void {
  pageStore.clear()
  tableStore.clear()
  submitted.clear()
}

registerCache('pt-square', clearPtSquareCaches)

/** 分类归一：认不出的一律按「全部」处理。 */
export function normalizeKind(value: unknown): PtKind {
  const raw = String(value ?? '')
  if (raw === 'censored' || raw === 'uncensored') return raw
  return 'all'
}

/** 库状态归一：认不出的一律按「全部」处理。 */
export function normalizeLibFilter(value: unknown): PtLibFilter {
  const raw = String(value ?? '')
  if (raw === 'unowned' || raw === 'owned' || raw === 'fresh') return raw
  return 'all'
}

/** 布尔标签位的键值写法：真为 `1`、假为 `0`。 */
function flagOf(value: unknown): '1' | '0' {
  return value ? '1' : '0'
}

/**
 * 筛选状态的稳定字符串（方案 §4.1）。
 *
 * 键顺序固定为「站点 → 分类 → AI破解 → 中字 → 4K → 免费 → 库状态 → 关键词」，
 * 与调用方书写属性的先后无关；分类与库状态先归一，因此 `undefined` / 非法值
 * 不会生成第二个键。关键词做 URI 编码，避免正文里的 `|` 让相邻字段错位。
 */
export function filterKey(state: Partial<PtSquareFilter> | null | undefined): string {
  const value = state || {}
  return [
    String(value.site ?? '').trim(),
    normalizeKind(value.kind),
    flagOf(value.ai),
    flagOf(value.cnsub),
    flagOf(value.res4k),
    flagOf(value.free),
    normalizeLibFilter(value.libFilter),
    encodeURIComponent(String(value.keyword ?? '').trim()),
  ].join('|')
}

export function torrent4k(row?: PtTorrent): boolean {
  return /^(2160p|4k|uhd)$/i.test(String(row?.res || '').trim())
}

/** 已在库时只接受当前资源的比较结果，旧版卡片的聚合提示缺少依据。 */
export function comparisonLabel(row?: PtTorrent): string {
  return row?.comparison?.label || '版本待核实'
}

function withLead(card: PtSquareCard): PtSquareCard {
  const first = card.torrents?.[0]
  return {
    ...card,
    cnsub: !!first?.cnsub,
    aiUncensored: !!first?.aiUncensored,
    res4k: torrent4k(first),
    free: !!first?.free,
    upgradeHint: card.lib ? comparisonLabel(first) : '',
  }
}

/** 卡片身份：`key` 优先，没有才用番号（后端两个字段都有，取第一个非空）。 */
function cardKeyOf(card: PtSquareCard): string {
  return String(card?.key || card?.number || '').trim()
}

/** 合并同一番号的两批种子：按 `token` 去重，保留首次出现的顺序。 */
export function compareRefresh(previous: PtTorrent[], next: PtTorrent[]) {
  const promo = (row: PtTorrent) => row.discountLabel || (row.free ? '免费' : '普通')
  return next.map(row => {
    const old = previous.find(item => item.token === row.token && item.site === row.site)
    const changes: string[] = []
    if (!old) changes.push('新增资源')
    else {
      if (old.size !== row.size) changes.push('大小 ' + (old.size || '未知') + ' → ' + (row.size || '未知'))
      if (promo(old) !== promo(row) || old.free !== row.free) changes.push('促销 ' + promo(old) + ' → ' + promo(row))
      if (old.spec !== row.spec) changes.push('规格变化')
    }
    return { ...row, change: changes.join(' · ') }
  })
}

export function mergeTorrents(
  current: PtTorrent[] | null | undefined,
  incoming: PtTorrent[] | null | undefined,
): PtTorrent[] {
  const out: PtTorrent[] = []
  const seen = new Set<string>()
  for (const list of [current, incoming]) {
    for (const torrent of list || []) {
      const token = String(torrent?.token || '')
      if (!token || seen.has(token)) continue
      seen.add(token)
      out.push(torrent)
    }
  }
  return out
}

/**
 * 翻页合并（方案 §4.1：同番号的新种子并入已有卡片，不出现两张同番号卡片）。
 *
 * 已有卡片上的封面与库信息优先保留：下一页的同番号条目可能缺少这些字段，
 * 直接覆盖会让已经画出来的封面退回占位。
 */
export function mergeSquareItems(
  current: PtSquareCard[] | null | undefined,
  incoming: PtSquareCard[] | null | undefined,
): PtSquareCard[] {
  const out: PtSquareCard[] = (current || []).slice()
  const index = new Map<string, number>()
  out.forEach((card, position) => index.set(cardKeyOf(card), position))
  for (const card of incoming || []) {
    const key = cardKeyOf(card)
    const position = index.get(key)
    if (position === undefined) {
      index.set(key, out.length)
      out.push(withLead(card))
      continue
    }
    const previous = out[position]!
    const changed = previous.lib?.id !== card.lib?.id ||
      previous.lib?.versionSummary !== card.lib?.versionSummary
    const kept = changed ? previous.torrents?.map(row => ({ ...row, comparison: undefined })) : previous.torrents
    out[position] = withLead({
      ...previous,
      ...card,
      title: previous.title || card.title,
      key: previous.key || card.key,
      number: previous.number || card.number,
      cover: card.cover || previous.cover,
      thumb: card.thumb || previous.thumb,
      lib: card.lib || previous.lib,
      torrents: mergeTorrents(kept, card.torrents),
    })
  }
  return out
}

/**
 * 登记一个番号的现货快照（方案 §4.1：点卡片打开详情时写入）。
 *
 * `versionSummary` 允许只由 `lib` 提供：详情抽屉既要能读 `movie.lib.versionSummary`，
 * 也要能读这份快照，两处口径必须一致。
 */
export function rememberSquare(
  number: unknown,
  snapshot:
    | {
        torrents?: PtTorrent[] | null
        lib?: PtLib | null
        versionSummary?: unknown
      }
    | null
    | undefined,
): void {
  const key = String(number ?? '').trim()
  if (!key) return
  const lib = snapshot?.lib || null
  squareTable.set(key, {
    number: key,
    torrents: Array.isArray(snapshot?.torrents) ? snapshot!.torrents! : [],
    lib,
    versionSummary: String(snapshot?.versionSummary ?? lib?.versionSummary ?? ''),
  })
}

/** 读取一个番号的现货快照；未登记时返回 `null`。 */
export function squareOf(number: unknown): PtSquareSnapshot | null {
  const key = String(number ?? '').trim()
  if (!key) return null
  return squareTable.get(key) || null
}

// 同一资源在卡片、选种弹窗和详情里共用提交状态，刷新只清已完成的记录。
const submitting = reactive(new Set<string>())
const submitted = reactive(new Map<string, true>())

export function ptDownloadState(token?: string): 'busy' | 'done' | undefined {
  const key = scopedKey(token)
  if (submitting.has(key)) return 'busy'
  if (submitted.has(key)) return 'done'
}

export function resetPtSubmitted(): void {
  for (const key of submitted.keys()) {
    if (key === scopedKey(unscopedKey(key))) submitted.delete(key)
  }
}

/** 一次直下提交的归一结果。 */
export interface PtDownloadResult {
  ok: boolean
  message: string
  data: Record<string, any>
}

/**
 * 单次投递覆盖的载荷归一：只收非空字符串（空串 = 这一次跟随已存规则，不发出去）。
 */
function deliveryPayload(delivery: DeliveryOverride | null | undefined): DeliveryOverride {
  const out: DeliveryOverride = {}
  if (!delivery || typeof delivery !== 'object') return out
  const keys = ['downloader', 'savePath', 'category'] as const
  for (const key of keys) {
    const value = delivery[key]
    if (typeof value === 'string' && value.trim()) out[key] = value.trim()
  }
  return out
}

/**
 * 提交一条 PT 现货下载（`POST plugin/pt-square/download`）。
 *
 * 三个调用方（PT 广场的卡片按钮、选种弹层、详情抽屉的现货行）共用这一处：
 * 票据、洗版方式与失败文案只有一种写法，不会各自漂移。
 * 后端成功时回 `{success, ok, message, hash, downloader, number, site, spec}`，
 * 失败时回 `{success: false, ok: false, message}`（票据过期提示刷新列表）。
 */
export async function submitPtDownload(
  api: PluginApi | null | undefined,
  token: string,
  washMode: 'merge' | '' = '',
  delivery: DeliveryOverride | null | undefined = null,
): Promise<PtDownloadResult> {
  const ticket = String(token || '').trim()
  if (!ticket) return { ok: false, message: '资源票据为空，请刷新列表后重试', data: {} }
  const client = api
  if (!client || typeof client.post !== 'function') {
    return { ok: false, message: '宿主请求器不可用', data: {} }
  }
  const key = scopedKey(ticket)
  if (submitting.has(key) || submitted.has(key)) {
    return { ok: false, message: submitting.has(key) ? '正在提交，请稍候' : '该资源已提交', data: {} }
  }
  const uncertain = '未收到明确回执，请先核对下载器，避免重复提交'
  submitting.add(key)
  try {
    const raw: any = await client.post('plugin/pt-square/download', {
      token: ticket,
      washMode: washMode ? 'merge' : '',
      ...deliveryPayload(delivery),
    })
    const payload = unwrap(raw)
    const data: Record<string, any> = payload && typeof payload === 'object' ? payload : {}
    if (raw?.success === false || raw?.ok === false || data.success === false || data.ok === false) {
      return { ok: false, message: String(raw?.message || data.message || '提交失败，请刷新列表后重试'), data }
    }
    if (data.success !== true && data.ok !== true) return { ok: false, message: uncertain, data }
    setBounded(submitted, key, true, CACHE_LIMITS.squareTable)
    return { ok: true, message: String(data.message || '已提交下载'), data }
  } catch (err: any) {
    const failure = err?.payload ?? err?.response?.data
    const rejected = failure?.success === false || failure?.ok === false
    return { ok: false, message: rejected && failure.message ? String(failure.message) : uncertain, data: failure || {} }
  } finally {
    submitting.delete(key)
  }
}
