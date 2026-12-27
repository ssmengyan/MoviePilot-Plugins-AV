import { describe, expect, it, vi } from 'vitest'
import { loadSubtitleOptions, refreshSubtitleScope, validateSubtitleSearchUrl } from '../src/composables/subtitleOptions'
import type { PluginApi } from '../src/composables/usePluginApi'

describe('字幕搜索范围', () => {
  it('手选站点全部失效时不改用其他来源', () => {
    expect(refreshSubtitleScope(['mp:7'], ['subtitlecat'])).toEqual([])
    expect(refreshSubtitleScope([], ['mp:7', 'subtitlecat'])).toEqual([])
  })

  it('保留仍可用的手选站点，仅默认范围跟随新增站点', () => {
    expect(refreshSubtitleScope(['mp:7', 'mp:8'], ['subtitlecat', 'mp:8'])).toEqual(['mp:8'])
    expect(refreshSubtitleScope(null, ['mp:7', 'subtitlecat'])).toBeNull()
  })

  it('站点列表不完整时提示重试', async () => {
    const get = vi.fn().mockResolvedValue({ siteOptions: [] })
    await expect(loadSubtitleOptions({ get, post: vi.fn() })).rejects.toThrow('读取字幕选项失败')
  })
})

describe('validateSubtitleSearchUrl', () => {
  it('submits the original address and returns the server-normalized template', async () => {
    const searchUrl = 'https://字幕.example/搜索/{number}?q={number}'
    const normalized = 'https://xn--p8so3e.example/%E6%90%9C%E7%B4%A2/{number}?q={number}'
    const post = vi.fn().mockResolvedValue({ success: true, data: { searchUrl: normalized } })
    const api: PluginApi = { get: vi.fn(), post }
    expect(await validateSubtitleSearchUrl(api, searchUrl)).toBe(normalized)
    expect(post.mock.calls[0]?.slice(0, 2)).toEqual(['plugin/subtitles/validate-source', { searchUrl }])
  })

  it('preserves the inline validation message from the server', async () => {
    const post = vi.fn().mockResolvedValue({ success: false, message: '域名格式有误。' })
    await expect(validateSubtitleSearchUrl({ get: vi.fn(), post }, 'https://sub..example/?q={number}'))
      .rejects.toThrow('域名格式有误。')
  })
})
