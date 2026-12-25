import { describe, expect, it } from 'vitest'
import { formatSubtitleUploadTime } from '../src/composables/subtitleTime'

describe('formatSubtitleUploadTime', () => {
  it('converts UTC timestamps to the current timezone', () => {
    const localMidnight = new Date(2026, 11, 26, 0, 1, 2)
    expect(formatSubtitleUploadTime(localMidnight.toISOString())).toBe('2026-12-26 00:01:02')
  })

  it('converts an explicit offset to the same time as the equivalent UTC timestamp', () => {
    expect(formatSubtitleUploadTime('2026-12-26 06:01:02.123456+08:00'))
      .toBe(formatSubtitleUploadTime('2026-12-25T22:01:02Z'))
  })

  it('preserves the clock time without an offset, including during a DST gap', () => {
    expect(formatSubtitleUploadTime('2026-03-08T02:30:04.123456')).toBe('2026-03-08 02:30:04')
  })

  it('leaves missing and malformed timestamps blank', () => {
    expect(formatSubtitleUploadTime('')).toBe('')
    expect(formatSubtitleUploadTime('invalid')).toBe('')
  })
})
