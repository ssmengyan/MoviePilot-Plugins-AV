import { describe, expect, it } from 'vitest'
import { batchTargets, type BatchMovie } from '../src/composables/subtitleBatch'

const source = { itemId: '42', sourceId: 'A', path: '/example/test.mp4', streamsKnown: true, canFetch: true }

describe('批量补字幕', () => {
  it('只发可补版本的标识，排除重复、已有、未知或不可写版本', () => {
    const row: BatchMovie = { number: 'ABC-123', lib: { id: '42', versions: [
      source, { ...source, sourceId: 'B', subtitles: ['embedded'] },
      { ...source, sourceId: 'C', subtitles: ['tagged'] },
      { ...source, sourceId: 'D', streamsKnown: false },
      { ...source, sourceId: 'E', canFetch: false },
      { ...source, sourceId: 'F', subtitles: ['external'] },
    ] } }
    expect(batchTargets([row, row, {}])).toEqual([{ number: 'ABC-123', id: '42', itemId: '42', sourceId: 'A' }])
  })

  it('完整处理筛选结果，包括首屏 60 条之外的影片', () => {
    const rows = Array.from({ length: 140 }, (_, i) => ({
      number: 'ABC-' + i, lib: { id: String(i), versions: [{ ...source, itemId: String(i) }] },
    }))
    expect(batchTargets(rows)).toHaveLength(140)
    expect(batchTargets(rows.slice(70))).toHaveLength(70)
  })
})
