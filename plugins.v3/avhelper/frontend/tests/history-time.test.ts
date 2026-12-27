/**
 * 台账时间解析（FND-017 前半）。
 *
 * 用户症状：48 小时内刚下完的片子显示成「不在库（可能已删除）」，用户以为片子丢了。
 * 根因：老实现 `Date.parse(text.replace(/-/g, '/'))` 对后端真正返回的 ISO-8601
 * （`2026-12-07T14:00:00`）会变成 `2026/12/07T14:00:00` → `NaN` → 判成"不在宽限期"。
 *
 * 这里锁住真实返回格式与边界：带时区、不带时区、带毫秒、空串、空格分隔的旧写法。
 */

import { parse } from '@vue/compiler-sfc'
import { describe, expect, it } from 'vitest'
import {
  filterRecords,
  IMPORT_GRACE_H,
  parseTimeMs,
  withinGrace,
} from '../src/composables/downloadHistory'
import historySrc from '../src/components/views/HistoryView.vue?raw'

it('库索引失效的记录仍可查找，但不会混入缺失筛选', () => {
  const stale = { number: 'A-112', libraryUnknown: true }
  const missing = { number: 'B-113' }
  expect(filterRecords([stale, missing], 'A112', false)).toEqual([stale])
  expect(filterRecords([stale, missing], '', true)).toEqual([missing])
})

/** 造一个**不带时区**的本地时间串（与后端 `datetime.now().isoformat()` 同形）。 */
function localIso(ms: number, millis = false): string {
  const date = new Date(ms)
  const pad = (n: number, width = 2) => String(n).padStart(width, '0')
  const base = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    + `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  return millis ? `${base}.${pad(date.getMilliseconds(), 3)}` : base
}

describe('parseTimeMs（ISO-8601 与旧写法）', () => {
  it('后端真实格式（带 T、不带时区）能解析 —— 老实现正是死在这一条', () => {
    const stamp = parseTimeMs('2026-12-07T14:00:00')
    expect(Number.isNaN(stamp)).toBe(false)
    // 不带时区的串按本地时间解析（Date.parse 的规范行为）
    expect(stamp).toBe(new Date(2026, 11, 7, 14, 0, 0).getTime())
    // 老写法（`-` 换 `/`）在同一份输入上得 NaN，这里明确钉住不许回退
    expect(Number.isNaN(Date.parse('2026-12-07T14:00:00'.replace(/-/g, '/')))).toBe(true)
  })

  it('带时区：Z 与 +08:00 都按那个时区换算', () => {
    expect(parseTimeMs('2026-12-07T14:00:00Z')).toBe(Date.UTC(2026, 11, 7, 14, 0, 0))
    expect(parseTimeMs('2026-12-07T14:00:00+08:00')).toBe(Date.UTC(2026, 11, 7, 6, 0, 0))
  })

  it('带毫秒（后端 microsecond 截到毫秒也能认）', () => {
    const stamp = parseTimeMs('2026-12-07T14:00:00.123')
    expect(Number.isNaN(stamp)).toBe(false)
    expect(stamp % 1000).toBe(123)
    expect(stamp).toBe(new Date(2026, 11, 7, 14, 0, 0, 123).getTime())
  })

  it('空格分隔的旧写法照样认（与带 T 的同一时刻）', () => {
    expect(parseTimeMs('2026-12-07 14:00:00')).toBe(parseTimeMs('2026-12-07T14:00:00'))
  })

  it('空串 / null / 垃圾串 → NaN（调用方按"不在宽限期"处理，不谎称待入库）', () => {
    expect(Number.isNaN(parseTimeMs(''))).toBe(true)
    expect(Number.isNaN(parseTimeMs('   '))).toBe(true)
    expect(Number.isNaN(parseTimeMs(null))).toBe(true)
    expect(Number.isNaN(parseTimeMs(undefined))).toBe(true)
    expect(Number.isNaN(parseTimeMs('not-a-date'))).toBe(true)
  })
})

describe('withinGrace（48 小时宽限期）', () => {
  const now = Date.UTC(2026, 11, 7, 12, 0, 0)

  it('刚下完（1 小时前，ISO-8601）在宽限期内', () => {
    expect(withinGrace(localIso(now - 3600_000), now)).toBe(true)
  })

  it('超过 48 小时就不在宽限期', () => {
    expect(withinGrace(localIso(now - (IMPORT_GRACE_H + 1) * 3600_000), now)).toBe(false)
  })

  it('带时区的时间按绝对时刻算（不是按字面时:分）', () => {
    expect(withinGrace('2026-12-07T11:00:00Z', now)).toBe(true)
    expect(withinGrace('2026-12-05T08:00:00Z', now)).toBe(false)
  })

  it('解析不出来 / 空值 → false（宁可说"可能已删"，也不谎称"待入库"）', () => {
    expect(withinGrace('', now)).toBe(false)
    expect(withinGrace(undefined, now)).toBe(false)
    expect(withinGrace('2026/12/07T14:00:00', now)).toBe(false)
  })

  it('默认参数是 48 小时与当前时间', () => {
    expect(IMPORT_GRACE_H).toBe(48)
    expect(withinGrace(localIso(Date.now()))).toBe(true)
    expect(withinGrace(localIso(Date.now() - 50 * 3600_000))).toBe(false)
  })
})

describe('HistoryView 的档位判定（源码契约）', () => {
  const script = parse(historySrc).descriptor.scriptSetup?.content || ''

  it('不再自己把 `-` 换成 `/` 解析，改调 downloadHistory 的 withinGrace()', () => {
    expect(script).not.toContain("replace(/-/g, '/')")
    expect(script).toContain('withinGrace(item.completedAt || item.createdAt)')
    expect(script).toContain("from '../../composables/downloadHistory'")
  })
})
