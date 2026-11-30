/**
 * 影片记忆（看过 / 曾拥有 / 不收藏）的前端统一口径（`docs/AVHelper-影片记忆与防重下设计.md` §5.1）。
 *
 * 后端 `projection.seen_info()` 把「这个番号经历过没有、以哪种方式」收成一个 `seen` 对象，随
 * `movie.seen` / 任务行 `seen` / PT 广场卡片 `seen` 下发。**所有**徽标文案、悬停提示、隐藏开关与
 * 下单前软确认文案都从这里取，各视图不许自己拼 —— 一处改口径，全入口同时生效。
 *
 * 纯函数、零依赖，Vitest 直接 import 即可（`tests/film-memory.test.ts`）。
 */

/** `seen.status` 的取值集（照抄后端 `projection.seen_info()`）。 */
export type SeenStatus = 'discarded' | 'downloaded' | 'emby_deleted' | 'seen'

/** 后端 `seen` 投影对象。 */
export interface SeenInfo {
  status: SeenStatus
  /** `YYYY-MM-DD`（取值顺序见后端：deleted_at / completed_at / last_seen_at / first_seen_at）。 */
  date?: string
  /** 上次版本画像摘要（`1080P · 中字`），没有就空串。 */
  version?: string
  /** 用户备注，没有就空串。 */
  note?: string
  /** 来源集合（`plugin` / `emby` / `manual`）。 */
  sources?: string[]
}

/** `GET /memory` 的一条记忆（字段名冻结，见 API 契约 `/memory`）。 */
export interface MemoryRecord {
  key: string
  number: string
  title: string
  actor: string
  actors?: Array<{ name?: string; jp?: string; zh?: string; avatar?: string }>
  thumb: string
  /** `seen` | `discarded`（这是表里的 `status`，**不是**投影的 `seen.status`）。 */
  status: string
  sources: string[]
  lastVersion: string
  note: string
  firstSeenAt: string
  lastSeenAt: string
  deletedAt: string
  lib?: { id?: string; name?: string; path?: string; url?: string; versionSummary?: string } | null
  seen?: SeenInfo | null
}

/** `GET /memory` 的计数概况。 */
export interface MemoryCounts {
  total: number
  inLibrary: number
  deleted: number
  discarded: number
}

/** `GET /memory` / `DELETE /memory` 的回执。 */
export interface MemoryListPayload {
  items: MemoryRecord[]
  counts: MemoryCounts | null
}

/**
 * 任何带状态位的影片对象（榜单卡片 / 搜索结果 / 作品史行 / 任务行 / PT 卡片都满足）。
 * 只读 `lib` / `downloaded` / `downloading` / `seen` 四个字段，调用方直接传 movie。
 */
export interface SeenLikeMovie {
  lib?: unknown
  downloaded?: boolean
  downloading?: boolean
  seen?: SeenInfo | null
}

/** 徽标语义色：各视图把它映射到自己的样式类（`avh-badge--*` / `avh-tag--*` / `v-chip color`）。 */
export type SeenTone = 'discarded' | 'downloaded' | 'emby_deleted' | 'seen' | 'downloading'

export interface SeenBadge {
  text: string
  tone: SeenTone
  tooltip: string
}

/** 各状态的短标签（徽标 / 表格状态列共用）。 */
const SEEN_LABEL: Record<SeenStatus, string> = {
  discarded: '⊘不收藏',
  downloaded: '✔曾下载',
  emby_deleted: '↺曾入库',
  seen: '✔已看过',
}

/** 各状态的完整说法（提示语 / 确认框里用）。 */
const SEEN_PHRASE: Record<SeenStatus, string> = {
  discarded: '已标为不收藏',
  downloaded: '曾下载（未入库）',
  emby_deleted: '曾入库，现已从库里删除',
  seen: '已看过',
}

/**
 * 徽标：**只在 `!movie.lib` 时有**（在库的片子看「✔已入库」就够了，两颗都画是同一件事说两遍）。
 *
 * 顺序：`downloading`（"正在下"比"下过"更该被看见）→ `seen.status` → 老载荷 `downloaded: true`。
 * 兼容老载荷：没有 `seen` 但 `downloaded: true` → `✔曾下载`；`downloading` → `⏬下载中`。
 */
export function seenBadge(movie: SeenLikeMovie | null | undefined): SeenBadge | null {
  if (!movie || movie.lib) return null
  if (movie.downloading) {
    return { text: '⏬下载中', tone: 'downloading', tooltip: '这个番号正在下载' }
  }
  const seen = movie.seen
  const status = seen && typeof seen === 'object' ? String(seen.status || '') : ''
  if (status in SEEN_LABEL) {
    return {
      text: SEEN_LABEL[status as SeenStatus],
      tone: status as SeenStatus,
      tooltip: seenTooltip(seen),
    }
  }
  if (movie.downloaded) {
    return { text: SEEN_LABEL.downloaded, tone: 'downloaded', tooltip: '这个番号曾下载过（未入库）' }
  }
  return null
}

/**
 * 完整提示语：`2026-10-11 曾下载 · 1080P · 中字 · 备注：剧情一般`；什么都没有返回空串。
 *
 * 没有日期时省掉开头；版本与备注只在非空时追加（用 ` · ` 连接）。
 */
export function seenTooltip(seen: SeenInfo | null | undefined): string {
  if (!seen || typeof seen !== 'object') return ''
  const status = String(seen.status || '') as SeenStatus
  if (!(status in SEEN_PHRASE)) return ''
  const parts: string[] = []
  const date = String(seen.date || '').trim()
  parts.push(date ? `${date} ${SEEN_PHRASE[status]}` : SEEN_PHRASE[status])
  const version = String(seen.version || '').trim()
  if (version) parts.push(version)
  const note = String(seen.note || '').trim()
  if (note) parts.push(`备注：${note}`)
  return parts.join(' · ')
}

/** 记忆表「状态」列的文案：先看用户标记，再看是否在库，最后才按投影的 `seen.status` 分档。 */
export function memoryStatusText(row: MemoryRecord): string {
  if (!row) return ''
  // ① 用户标了「不收藏」最优先（表字段或投影任一命中）—— 哪怕此刻还在库里也要说出来
  if (row.status === 'discarded' || row.seen?.status === 'discarded') return SEEN_LABEL.discarded
  // ② 此刻在 Emby 库里
  if (row.lib) return '✔在库'
  // ③ 不在库：按投影分档；没有投影时按表字段兜底
  const status = row.seen?.status
  if (status && status in SEEN_LABEL) return SEEN_LABEL[status]
  if (row.deletedAt) return SEEN_LABEL.emby_deleted
  return SEEN_LABEL.seen
}

/** 记忆表「状态」标签的语义色（与 `memoryStatusText` 同一套优先级）：error / success / secondary / info / 默认。 */
export function memoryStatusTone(row: MemoryRecord): 'error' | 'success' | 'secondary' | 'info' | undefined {
  if (!row) return undefined
  if (row.status === 'discarded' || row.seen?.status === 'discarded') return 'error'
  if (row.lib) return 'success'
  const status = row.seen?.status
  if (status === 'emby_deleted' || (!status && row.deletedAt)) return 'secondary'
  if (status === 'downloaded') return 'info'
  return undefined
}

/**
 * `/memory` 三条接口的回执拆包（POST / DELETE 读 `success` / `seen` / `message`，GET 读 `items` / `counts`）。
 *
 * 宿主 axios 可能把整份回执再套一层 `{ data: {...} }`：契约回执本身带 `seen` / `items`，所以按
 * 「有 `data` 且自身没有 `seen`/`items`」判壳再拆；不满足就原样返回。非对象一律给 `{}`。
 * 不拆的后果是把 `seen` 读成 `undefined` 并写成 `null` 墓碑 —— 详情抽屉当场显示成"已忘掉"。
 */
export function memoryResponse(raw: unknown): Record<string, any> {
  const obj = raw as Record<string, any> | null | undefined
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {}
  if ('data' in obj && !('seen' in obj) && !('items' in obj)) {
    const inner = obj.data
    return inner && typeof inner === 'object' && !Array.isArray(inner) ? inner : {}
  }
  return obj
}

/**
 * 是否「已看过或在库」：供「隐藏已看/在库」开关与「未看过」筛选复用。
 * 在库 / 曾下载 / 正在下 / 有影片记忆，任一为真即算。
 */
export function isSeenOrOwned(movie: SeenLikeMovie | null | undefined): boolean {
  if (!movie) return false
  if (movie.lib) return true
  if (movie.downloaded || movie.downloading) return true
  const seen = movie.seen
  return !!(seen && typeof seen === 'object' && String((seen as SeenInfo).status || ''))
}

/**
 * 下单前要不要弹软确认（影片记忆 §5.3）：`!lib && (downloaded || seen)`。
 * 任务行没有 `lib` 对象，用 `states.library === 'in_library'` 代替（`fill_posters` 在库时也会把
 * `downloaded` 置真，所以必须先排除在库）。只在库 / 没经历过的番号不弹 —— 洗版不受阻。
 */
export function shouldConfirmDuplicate(
  movie: (SeenLikeMovie & { states?: Record<string, string> | null }) | null | undefined,
): boolean {
  if (!movie) return false
  if (movie.lib || String((movie.states || {}).library || '') === 'in_library') return false
  return !!movie.downloaded || !!movie.seen?.status
}

/**
 * 下单前软确认文案（明确列出上次日期、版本与备注）。
 *
 * 老载荷没有 `seen` 时退回一句「曾下载过（文件可能已删除）」；两者都没有返回空串
 * （调用方据此不弹框 —— 这种情况本就不该走到这里）。
 */
export function duplicateConfirmMessage(number: string, seen: SeenInfo | null | undefined, downloaded?: boolean): string {
  const head = `「${String(number || '').trim()}」`
  const detail = seenTooltip(seen)
  const lines: string[] = []
  if (detail) {
    lines.push(`${head}${detail.startsWith(SEEN_PHRASE.discarded) ? '' : ' '}${detail}`)
  } else if (downloaded) {
    lines.push(`${head} 曾下载过（文件可能已删除，所以此刻不在库里）`)
  } else {
    return ''
  }
  lines.push('要再下一次吗？洗版 / 重温不受影响，确认后照常提交下载。')
  return lines.join('\n')
}

/** 从任意响应里取出 `/memory` 的 `items` / `counts`（三种形态都认，与 `parseDownloadList` 同一条容错链）。 */
export function parseMemoryList(response: unknown): MemoryListPayload {
  if (Array.isArray(response)) return { items: response as MemoryRecord[], counts: null }
  const raw = memoryResponse(response) as Record<string, any> | null | undefined
  let items = Array.isArray(raw) ? (raw as MemoryRecord[]) : null
  let counts: MemoryCounts | null = null
  const countOf = (value: unknown): MemoryCounts | null => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    const src = value as Record<string, unknown>
    const keys: Array<keyof MemoryCounts> = ['total', 'inLibrary', 'deleted', 'discarded']
    if (!keys.some(k => typeof src[k] === 'number')) return null
    const out: MemoryCounts = { total: 0, inLibrary: 0, deleted: 0, discarded: 0 }
    keys.forEach(k => {
      if (typeof src[k] === 'number') out[k] = src[k] as number
    })
    return out
  }
  counts = countOf(raw?.counts)
  if (!items) items = Array.isArray(raw?.items) ? raw.items : null
  if (!items) items = Array.isArray(raw?.data) ? raw.data : null
  if (!items) items = Array.isArray(raw?.data?.items) ? raw.data.items : null
  if (!counts) counts = countOf(raw?.data?.counts)
  return { items: items || [], counts }
}

/** 记忆表的筛选项（胶囊）。 */
export type MemoryFilter = 'all' | 'discarded' | 'deleted' | 'downloaded' | 'inLibrary'

/** 一条记忆属于哪个筛选项（`all` 恒真；`inLibrary` 只看 `lib`；其余按投影 `seen.status` 优先，没有投影时按表字段兜底）。 */
export function memoryMatches(row: MemoryRecord, filter: MemoryFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'inLibrary') return !!row?.lib
  const status = row?.seen?.status || ''
  if (status) {
    if (filter === 'discarded') return status === 'discarded'
    if (filter === 'deleted') return status === 'emby_deleted'
    if (filter === 'downloaded') return status === 'downloaded'
    return false
  }
  if (filter === 'discarded') return row?.status === 'discarded'
  if (filter === 'deleted') return !!row?.deletedAt
  if (filter === 'downloaded') return (row?.sources || []).includes('plugin') && !row?.deletedAt
  return false
}

/** 本地搜索：番号（归一后）/ 标题 / 演员 / 备注任一命中。`normKey` 由调用方传入（复用 `downloadHistory.normKey`）。 */
export function memoryQueryHit(
  row: MemoryRecord,
  text: string,
  normKey: (value: unknown) => string,
): boolean {
  const needle = String(text || '').trim().toLowerCase()
  if (!needle) return true
  const key = normKey(needle)
  const number = normKey(row?.number || row?.key)
  const hay = [
    row?.title || '',
    row?.actor || '',
    row?.note || '',
    ...(row?.actors || []).map(a => String((a || {}).name || (a || {}).zh || '')),
  ].join('\n').toLowerCase()
  return (!!key && number.includes(key)) || hay.includes(needle)
}
