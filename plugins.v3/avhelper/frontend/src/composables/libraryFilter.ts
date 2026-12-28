/**
 * 「已入库的番号」列表的本地搜索与后台刷新口径（FND-016）。
 *
 * 两件事以前各有缺陷：
 * 1. **搜索只看 `number` / `title` / `actor` 单串**：卡片展示用的演员名来自 `actors[]`
 *    （读侧统一投影，`name` 已是中文名），而 `actor` 常为空 —— 搜中文演员名搜不到已入库的片。
 *    番号也没做 `normKey` 归一：搜 `ipzz961` 找不到 `IPZZ-961`。
 * 2. **后台刷新失败直接把整面墙换成 `ErrorState`**：违背"失败不清空已有列表"（网络抖一下
 *    就把用户正在看的库墙打成错误页）。有旧数据时只挂一条非破坏提示。
 *
 * 两个纯函数放在这里，`tests/library-filter.test.ts` 直接覆盖边界。
 */
import { normKey } from './downloadHistory'

/** 卡片里参与搜索的演员字段（`actors[]` 优先，老载荷的 `actor` 兜底）。 */
export interface LibrarySearchItem {
  number?: string
  title?: string
  actor?: string
  actors?: Array<{ name?: string; jp?: string; zh?: string }>
}

export interface SubtitleVersion {
  itemId: string
  sourceId: string
  path: string
  res?: string
  streamsKnown?: boolean
  canFetch?: boolean
  fetchBlock?: string
  subtitles?: ('embedded' | 'external' | 'tagged')[]
}

export const subtitleBlocks: Record<string, string> = {
  unauthorized: '目录未授权',
  inaccessible: '请检查挂载和读取权限',
  readonly: '目录不可写',
  number: '无法识别番号',
  unsupported: '不支持此文件或路径',
  symlink: '不支持符号链接',
  streams: '媒体库未返回轨道信息',
}

export const subtitleFilters = [
  { value: 'all', title: '全部字幕状态' },
  { value: 'missing', title: '未发现字幕' },
  { value: 'present', title: '有字幕' },
  { value: 'tagged', title: '中字标签' },
  { value: 'embedded', title: '内封字幕' },
  { value: 'external', title: '外挂字幕' },
  { value: 'unknown', title: '状态未知' },
] as const
export type SubtitleFilter = typeof subtitleFilters[number]['value']

export function subtitleState(source: SubtitleVersion) {
  if (source.subtitles?.length) return 'present'
  return source.streamsKnown ? 'missing' : 'unknown'
}

export function subtitleLabel(source: SubtitleVersion): string {
  const labels = { embedded: '内封', external: '外挂', tagged: '中字标签' }
  return source.subtitles?.map(key => labels[key]).join(' · ') ||
    (source.streamsKnown ? '未发现字幕' : '字幕未知')
}

export function matchesSubtitles(versions: SubtitleVersion[] | undefined, filter: SubtitleFilter) {
  if (filter === 'all') return true
  if (!versions?.length) return filter === 'unknown'
  return versions.some(v => subtitleState(v) === filter || v.subtitles?.some(type => type === filter))
}

/** 一条卡片是否命中搜索词（番号走 `normKey`，标题/演员走原文小写包含）。 */
export function matchLibraryItem(item: LibrarySearchItem, rawQuery: unknown): boolean {
  const text = String(rawQuery ?? '').trim().toLowerCase()
  if (!text) return true
  if (!item || typeof item !== 'object') return false

  const key = normKey(text)
  if (key && normKey(item.number).includes(key)) return true

  const actors = Array.isArray(item.actors) ? item.actors : []
  const haystack = [
    item.number,
    item.title,
    item.actor,
    ...actors.map(actor => [actor?.name, actor?.zh, actor?.jp].filter(Boolean).join(' ')),
  ]
    .map(value => String(value ?? '').toLowerCase())
    .join(' ')
  return haystack.includes(text)
}

/** 过滤整份列表（顺序不变；空搜索词原样返回）。 */
export function filterLibraryItems<T extends LibrarySearchItem>(
  items: T[] | null | undefined,
  rawQuery: unknown,
): T[] {
  const list = Array.isArray(items) ? items : []
  const text = String(rawQuery ?? '').trim()
  if (!text) return list
  return list.filter(item => matchLibraryItem(item, text))
}

/** 读库失败时的两种落点：有旧数据只提示，没有旧数据才进错误态。 */
export interface LibraryErrorState {
  error: string
  warning: string
}

/**
 * 失败 → 页面该显示什么。
 *
 * :param hasItems: 当前是否已经有画出来的卡片
 * :param message: 后端/网络给的原因
 */
export function libraryErrorState(hasItems: boolean, message: unknown): LibraryErrorState {
  const text = String(message ?? '').trim() || '请稍后重试'
  return hasItems ? { error: '', warning: text } : { error: text, warning: '' }
}

/**
 * 「重刷元数据」之后等 Emby 异步扫描的窗口（毫秒）。
 *
 * Emby 收到重刷请求只是**入队**，元数据与图片要过一会儿才换新；立刻重读拿回来的还是旧值，
 * 还会把旧快照写进切栏缓存。等一个短窗口再读，用户点完按钮看到的是"稍后自动刷新"。
 */
export const LIBRARY_REFRESH_SETTLE_MS = 1200

/** 延迟执行（单测注入假计时器）。 */
export function scheduleAfterRefresh(
  run: () => void,
  delay: number = LIBRARY_REFRESH_SETTLE_MS,
  setTimer: (fire: () => void, ms: number) => number = (fire, ms) =>
    (globalThis.setTimeout as unknown as (fn: () => void, ms: number) => number)(fire, ms),
): number {
  return setTimer(run, Math.max(0, Number(delay) || 0))
}
