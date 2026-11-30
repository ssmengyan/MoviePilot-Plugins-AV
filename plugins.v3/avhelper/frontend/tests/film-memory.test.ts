/**
 * 影片记忆的前端统一口径（`src/composables/filmMemory.ts`，设计 §6.2）。
 *
 * 覆盖 `seenBadge` / `seenTooltip` / `isSeenOrOwned` / `duplicateConfirmMessage` / `shouldConfirmDuplicate`
 * 以及老载荷兼容（只有 `downloaded: true` 没有 `seen`）、`/memory` 回执解析与筛选项。
 * 文案与取值照抄 `docs/AVHelper-影片记忆与防重下设计.md` §5.1，改一句都要同步改设计文档。
 */
import { describe, expect, it } from 'vitest'

import {
  duplicateConfirmMessage,
  isSeenOrOwned,
  memoryMatches,
  memoryQueryHit,
  memoryResponse,
  memoryStatusText,
  memoryStatusTone,
  parseMemoryList,
  seenBadge,
  seenTooltip,
  shouldConfirmDuplicate,
  type MemoryRecord,
  type SeenInfo,
} from '../src/composables/filmMemory'
import { normKey } from '../src/composables/downloadHistory'

const SEEN: Record<string, SeenInfo> = {
  discarded: { status: 'discarded', date: '2026-10-11', note: '剧情一般', sources: ['manual'] },
  downloaded: { status: 'downloaded', date: '2026-10-11', version: '1080P · 中字', sources: ['plugin'] },
  emby_deleted: { status: 'emby_deleted', date: '2026-10-12', version: '4K', sources: ['emby'] },
  seen: { status: 'seen', date: '', sources: ['manual'] },
}

describe('seenBadge', () => {
  it('在库的片子永远不画（看「已入库」就够了）', () => {
    expect(seenBadge({ lib: { id: '1' }, seen: SEEN.discarded, downloaded: true })).toBeNull()
  })

  it('四种状态各给各自的文案与语义色，悬停详情由 seenTooltip 给', () => {
    expect(seenBadge({ seen: SEEN.discarded })).toEqual({
      text: '⊘不收藏',
      tone: 'discarded',
      tooltip: '2026-10-11 已标为不收藏 · 备注：剧情一般',
    })
    expect(seenBadge({ seen: SEEN.downloaded })).toMatchObject({ text: '✔曾下载', tone: 'downloaded' })
    expect(seenBadge({ seen: SEEN.emby_deleted })).toMatchObject({ text: '↺曾入库', tone: 'emby_deleted' })
    expect(seenBadge({ seen: SEEN.seen })).toMatchObject({ text: '✔已看过', tone: 'seen' })
  })

  it('正在下载优先于一切记忆（"还在下"比"下过"更该被看见）', () => {
    expect(seenBadge({ downloading: true, seen: SEEN.downloaded })).toMatchObject({
      text: '⏬下载中',
      tone: 'downloading',
    })
  })

  it('老载荷兼容：没有 seen、只有 downloaded:true → ✔曾下载；只有 downloading → ⏬下载中', () => {
    expect(seenBadge({ downloaded: true })).toMatchObject({ text: '✔曾下载', tone: 'downloaded' })
    expect(seenBadge({ downloading: true })).toMatchObject({ text: '⏬下载中', tone: 'downloading' })
    expect(seenBadge({ downloaded: false })).toBeNull()
    expect(seenBadge(null)).toBeNull()
    expect(seenBadge({})).toBeNull()
  })

  it('非法 status 当没有处理', () => {
    expect(seenBadge({ seen: { status: 'bogus' as any } })).toBeNull()
  })
})

describe('seenTooltip', () => {
  it('日期 + 状态 + 版本 + 备注用「 · 」连起来', () => {
    expect(seenTooltip(SEEN.downloaded)).toBe('2026-10-11 曾下载（未入库） · 1080P · 中字')
    expect(seenTooltip(SEEN.discarded)).toBe('2026-10-11 已标为不收藏 · 备注：剧情一般')
    expect(seenTooltip({ status: 'emby_deleted', date: '2026-10-12', version: '4K · AI破解', note: '画质糊' }))
      .toBe('2026-10-12 曾入库，现已从库里删除 · 4K · AI破解 · 备注：画质糊')
  })

  it('没有日期就省掉开头；什么都没有只剩状态', () => {
    expect(seenTooltip(SEEN.seen)).toBe('已看过')
    expect(seenTooltip(null)).toBe('')
    expect(seenTooltip({ status: 'nope' as any })).toBe('')
  })
})

describe('isSeenOrOwned', () => {
  it('在库 / 曾下载 / 正在下 / 有记忆 任一为真即算', () => {
    expect(isSeenOrOwned({ lib: {} })).toBe(true)
    expect(isSeenOrOwned({ downloaded: true })).toBe(true)
    expect(isSeenOrOwned({ downloading: true })).toBe(true)
    expect(isSeenOrOwned({ seen: SEEN.seen })).toBe(true)
    expect(isSeenOrOwned({ seen: null })).toBe(false)
    expect(isSeenOrOwned({})).toBe(false)
    expect(isSeenOrOwned(null)).toBe(false)
  })
})

describe('shouldConfirmDuplicate', () => {
  it('!lib && (downloaded || seen) 才弹软确认', () => {
    expect(shouldConfirmDuplicate({ downloaded: true })).toBe(true)
    expect(shouldConfirmDuplicate({ seen: SEEN.seen })).toBe(true)
    expect(shouldConfirmDuplicate({})).toBe(false)
    expect(shouldConfirmDuplicate(null)).toBe(false)
  })

  it('在库（lib 对象或 states.library=in_library）一律不弹 —— 洗版不受阻', () => {
    expect(shouldConfirmDuplicate({ lib: { id: '1' }, downloaded: true })).toBe(false)
    expect(shouldConfirmDuplicate({ states: { library: 'in_library' }, downloaded: true, seen: SEEN.downloaded })).toBe(false)
  })
})

describe('duplicateConfirmMessage', () => {
  it('有 seen 时列出日期、版本与备注，并说明洗版不受影响', () => {
    const text = duplicateConfirmMessage('IPZZ-961', SEEN.downloaded, true)
    expect(text).toContain('「IPZZ-961」')
    expect(text).toContain('2026-10-11 曾下载（未入库） · 1080P · 中字')
    expect(text).toContain('要再下一次吗')
  })

  it('老载荷：没有 seen 只有 downloaded → 退回一句曾下载过', () => {
    const text = duplicateConfirmMessage('IPZZ-961', null, true)
    expect(text).toContain('曾下载过')
    expect(text).toContain('「IPZZ-961」')
  })

  it('两者都没有返回空串（调用方据此不弹框）', () => {
    expect(duplicateConfirmMessage('IPZZ-961', null, false)).toBe('')
    expect(duplicateConfirmMessage('IPZZ-961', undefined, undefined)).toBe('')
  })
})

describe('/memory 回执解析与筛选', () => {
  const row = (patch: Partial<MemoryRecord>): MemoryRecord => ({
    key: 'IPZZ961',
    number: 'IPZZ-961',
    title: '某片',
    actor: '河北彩花',
    actors: [{ name: '河北彩花' }],
    thumb: '',
    status: 'seen',
    sources: ['plugin'],
    lastVersion: '1080P',
    note: '',
    firstSeenAt: '2026-10-01 00:00:00',
    lastSeenAt: '2026-10-11 09:00:00',
    deletedAt: '',
    lib: null,
    seen: null,
    ...patch,
  })

  it('契约写法 / 套 data / 裸数组都认；计数缺项补 0', () => {
    const items = [row({})]
    expect(parseMemoryList({ success: true, items, counts: { total: 1, inLibrary: 0, deleted: 0, discarded: 0 } }))
      .toEqual({ items, counts: { total: 1, inLibrary: 0, deleted: 0, discarded: 0 } })
    expect(parseMemoryList({ data: { items, counts: { total: 1 } } }).counts)
      .toEqual({ total: 1, inLibrary: 0, deleted: 0, discarded: 0 })
    expect(parseMemoryList(items).items).toEqual(items)
    expect(parseMemoryList({}).items).toEqual([])
    expect(parseMemoryList(null).counts).toBeNull()
  })

  it('状态筛选项按投影 seen.status 判，没有投影时按表字段兜底', () => {
    expect(memoryMatches(row({ seen: SEEN.discarded }), 'discarded')).toBe(true)
    expect(memoryMatches(row({ seen: SEEN.discarded }), 'downloaded')).toBe(false)
    expect(memoryMatches(row({ seen: SEEN.emby_deleted }), 'deleted')).toBe(true)
    expect(memoryMatches(row({ seen: SEEN.downloaded }), 'downloaded')).toBe(true)
    expect(memoryMatches(row({ status: 'discarded' }), 'discarded')).toBe(true)
    expect(memoryMatches(row({ deletedAt: '2026-10-12 00:00:00' }), 'deleted')).toBe(true)
    expect(memoryMatches(row({ lib: { id: '1' } }), 'inLibrary')).toBe(true)
    expect(memoryMatches(row({}), 'inLibrary')).toBe(false)
    expect(memoryMatches(row({}), 'all')).toBe(true)
  })

  it('memoryStatusText：不收藏 > 在库 > 投影分档，没有投影时按表字段兜底', () => {
    expect(memoryStatusText(row({ seen: SEEN.downloaded }))).toBe('✔曾下载')
    expect(memoryStatusText(row({ seen: SEEN.seen }))).toBe('✔已看过')
    expect(memoryStatusText(row({ lib: { id: '1' } }))).toBe('✔在库')
    expect(memoryStatusText(row({ deletedAt: '2026-10-12 00:00:00' }))).toBe('↺曾入库')
    expect(memoryStatusText(row({ status: 'discarded' }))).toBe('⊘不收藏')
    expect(memoryStatusText(row({}))).toBe('✔已看过')
    // 在库但用户标了不收藏：标记优先于在库（表字段与投影任一命中即可）
    expect(memoryStatusText(row({ lib: { id: '1' }, status: 'discarded' }))).toBe('⊘不收藏')
    expect(memoryStatusText(row({ lib: { id: '1' }, seen: SEEN.discarded }))).toBe('⊘不收藏')
    // 在库且只是"看过"：说在库，不说已看过
    expect(memoryStatusText(row({ lib: { id: '1' }, seen: SEEN.seen }))).toBe('✔在库')
  })

  it('memoryStatusTone 与文案同一套优先级', () => {
    expect(memoryStatusTone(row({ lib: { id: '1' }, status: 'discarded' }))).toBe('error')
    expect(memoryStatusTone(row({ lib: { id: '1' } }))).toBe('success')
    expect(memoryStatusTone(row({ seen: SEEN.emby_deleted }))).toBe('secondary')
    expect(memoryStatusTone(row({ deletedAt: '2026-10-12 00:00:00' }))).toBe('secondary')
    expect(memoryStatusTone(row({ seen: SEEN.downloaded }))).toBe('info')
    expect(memoryStatusTone(row({ seen: SEEN.seen }))).toBeUndefined()
  })

  it('memoryResponse：Axios {data} 壳要拆，契约回执（自带 seen/items）不拆，非对象给 {}', () => {
    const receipt = { success: true, seen: SEEN.downloaded, item: { key: 'IPZZ961' }, items: [], counts: {} }
    expect(memoryResponse({ data: receipt })).toEqual(receipt)
    expect(memoryResponse(receipt)).toBe(receipt)
    expect(memoryResponse({ data: { success: false, message: 'x' } })).toEqual({ success: false, message: 'x' })
    expect(memoryResponse({ data: null })).toEqual({})
    expect(memoryResponse(null)).toEqual({})
    expect(memoryResponse('nope')).toEqual({})
    expect(memoryResponse([1, 2])).toEqual({})
  })

  it('parseMemoryList 也认 {data:{items}} 壳', () => {
    const items = [row({})]
    expect(parseMemoryList({ data: { items, counts: { total: 1 } } }).items).toEqual(items)
  })

  it('本地搜索：番号归一后 / 标题 / 演员 / 备注任一命中', () => {
    const item = row({ note: '剧情一般' })
    expect(memoryQueryHit(item, 'ipzz961', normKey)).toBe(true)
    expect(memoryQueryHit(item, 'ipzz-961', normKey)).toBe(true)
    expect(memoryQueryHit(item, '某片', normKey)).toBe(true)
    expect(memoryQueryHit(item, '河北彩花', normKey)).toBe(true)
    expect(memoryQueryHit(item, '剧情', normKey)).toBe(true)
    expect(memoryQueryHit(item, '不存在', normKey)).toBe(false)
    expect(memoryQueryHit(item, '', normKey)).toBe(true)
  })
})
