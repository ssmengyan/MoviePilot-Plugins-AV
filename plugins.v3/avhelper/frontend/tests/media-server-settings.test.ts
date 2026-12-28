/**
 * 媒体服务器设置（Emby / Jellyfin）的前端口径（v1.1.0 阶段二）。
 *
 * 钉住三件事：
 * 1. `toMediaServerType()` 只认 `emby` / `jellyfin`，其余一律回落 `auto`（与后端同口径）；
 * 2. 库筛选串的词条拆分 / 拼接 / 芯片切换与后端 `library_filter_terms()` 用同一套分隔符；
 * 3. `HostConfigDraft` 的两个新字段在**归一、脏检查、hydrate、保存载荷**四处都不能漏。
 */
import { describe, expect, it, vi } from 'vitest'

import {
  embyHalfFilled,
  libraryFilterTerms,
  sameHost,
  subtitleRoot, validSubtitleRoot,
  toLibraryFilter,
  toMediaServerType,
  toggleLibraryFilter,
  type HostConfigDraft,
} from '../src/composables/settingsModel'
import { useSettingsDraft } from '../src/composables/useSettingsDraft'
import type { PluginApi } from '../src/composables/usePluginApi'

function makeApi(overrides: Partial<PluginApi> = {}): PluginApi {
  return {
    get: vi.fn(async () => ({ success: true })) as any,
    post: vi.fn(async () => ({ success: true })) as any,
    ...overrides,
  }
}

function draftOf(overrides: Partial<HostConfigDraft> = {}): HostConfigDraft {
  return {
    enabled: true,
    proxy: '',
    javdb_bin: '',
    data_root: '',
    emby_host: '',
    emby_apikey: '',
    media_server_type: 'auto',
    media_library_filter: '',
    cache_max_gb: '1',
    img_rate_limit: '20',
    img_concurrency: '8',
    subtitle_mp_sites: [],
    subtitle_external_sources: [{ type: 'subtitlecat', enabled: true }],
    subtitle_auto: true,
    subtitle_roots: [],
    subtitle_languages: ['zh-CN', 'zh-TW'],
    ...overrides,
  }
}

describe('toMediaServerType', () => {
  it('只认 emby / jellyfin（大小写与空白不敏感）', () => {
    expect(toMediaServerType('emby')).toBe('emby')
    expect(toMediaServerType(' Emby ')).toBe('emby')
    expect(toMediaServerType('JELLYFIN')).toBe('jellyfin')
  })

  it('其余一律回 auto（存量配置不带该字段时不能被改成别的）', () => {
    for (const value of [undefined, null, '', 'auto', 'plex', 42, {}]) {
      expect(toMediaServerType(value)).toBe('auto')
    }
  })
})

describe('库筛选串的词条口径', () => {
  it('支持逗号 / 顿号 / 分号 / 换行分隔', () => {
    expect(libraryFilterTerms('自建库,普通电影')).toEqual(['自建库', '普通电影'])
    expect(libraryFilterTerms('自建库、普通电影')).toEqual(['自建库', '普通电影'])
    expect(libraryFilterTerms('自建库;普通电影；电视剧')).toEqual(['自建库', '普通电影', '电视剧'])
    expect(libraryFilterTerms(' 自建库 \n 普通电影 ')).toEqual(['自建库', '普通电影'])
  })

  it('空串 / 只有分隔符时是空表', () => {
    expect(libraryFilterTerms('')).toEqual([])
    expect(libraryFilterTerms(' , ; 、')).toEqual([])
    expect(libraryFilterTerms(undefined)).toEqual([])
  })

  it('拼回去时去重且使用全角逗号', () => {
    expect(toLibraryFilter(['自建库', ' ', '自建库', '普通电影'])).toBe('自建库，普通电影')
  })

  it('芯片切换：不在表里就加、在表里就删，其余词条保留', () => {
    expect(toggleLibraryFilter('', 'lib-1')).toBe('lib-1')
    expect(toggleLibraryFilter('lib-1', 'lib-2')).toBe('lib-1，lib-2')
    expect(toggleLibraryFilter('lib-1，lib-2', 'lib-1')).toBe('lib-2')
    expect(toggleLibraryFilter('lib-1', '  ')).toBe('lib-1')
  })
})

describe('HostConfigDraft 的两个新字段', () => {
  it('补字幕目录单独提交、去重，清空后恢复默认配置', async () => {
    const onSaveHost = vi.fn()
    const draft = useSettingsDraft({ api: makeApi(), onSaveHost,
      initialConfig: { subtitle_roots: ['/Media/av/', '/media/av'] } })
    expect(draft.hostConfig.subtitle_roots).toEqual(['/media/av'])
    draft.hostConfig.subtitle_roots.push('/data/av 2')
    expect(draft.hostDirty.value).toBe(true)
    expect(await draft.save()).toBe(true)
    expect(onSaveHost.mock.calls[0]![0].subtitle_roots).toEqual(['/media/av', '/data/av 2'])
    draft.hostConfig.subtitle_roots = []
    expect(await draft.save()).toBe(true)
    expect(onSaveHost.mock.calls[1]![0].subtitle_roots).toEqual([])
    expect(draft.hostDirty.value).toBe(false)
  })

  it('拒绝过宽或无效路径，保留目录中的标点和空格', () => {
    for (const path of ['/', '//', 'relative', '/app/av', '/media/../data', '/config', '/data/./av']) {
      expect(validSubtitleRoot(subtitleRoot(path))).toBe(false)
    }
    expect(subtitleRoot(' /Media//a,b & c/ ')).toBe('/media/a,b & c')
  })

  it('sameHost 会把协议类型与库筛选都算进脏检查', () => {
    const base = draftOf()
    expect(sameHost(base, draftOf())).toBe(true)
    expect(sameHost(draftOf({ media_server_type: 'jellyfin' }), base)).toBe(false)
    expect(sameHost(draftOf({ media_library_filter: '自建库' }), base)).toBe(false)
  })

  it('initialConfig 归一：类型认不出回 auto，筛选串去首尾空白', () => {
    const draft = useSettingsDraft({
      api: makeApi(),
      initialConfig: {
        enabled: true,
        media_server_type: ' JELLYFIN ',
        media_library_filter: '  自建库  ',
      } as any,
      onSaveHost: vi.fn(),
    })
    expect(draft.hostConfig.media_server_type).toBe('jellyfin')
    expect(draft.hostConfig.media_library_filter).toBe('自建库')
    expect(draft.hostDirty.value).toBe(false)
  })

  it('hydrateHost 采纳宿主配置里的两个字段，且能正确判定脏', () => {
    const draft = useSettingsDraft({ api: makeApi(), onSaveHost: vi.fn() })
    expect(draft.hostConfig.media_server_type).toBe('auto')
    expect(draft.hostConfig.media_library_filter).toBe('')

    draft.hydrateHost({
      enabled: true,
      media_server_type: 'emby',
      media_library_filter: '普通电影',
    } as any)
    expect(draft.hostConfig.media_server_type).toBe('emby')
    expect(draft.hostConfig.media_library_filter).toBe('普通电影')
    expect(draft.hostDirty.value).toBe(false)

    draft.hostConfig.media_library_filter = '自建库'
    expect(draft.hostDirty.value).toBe(true)
  })

  it('save() 提交的宿主配置里带上这两个字段', async () => {
    const onSaveHost = vi.fn()
    const draft = useSettingsDraft({
      api: makeApi(),
      initialConfig: { enabled: true, media_server_type: 'auto' } as any,
      onSaveHost,
    })
    draft.hostConfig.media_server_type = 'jellyfin'
    draft.hostConfig.media_library_filter = ' 自建库 ，普通电影 '

    expect(await draft.save()).toBe(true)
    expect(onSaveHost).toHaveBeenCalledTimes(1)
    const saved = onSaveHost.mock.calls[0]![0] as HostConfigDraft
    expect(saved.media_server_type).toBe('jellyfin')
    expect(saved.media_library_filter).toBe('自建库 ，普通电影')
    expect(draft.hostDirty.value).toBe(false)
  })

  it('半填提示改为媒体服务器口径', () => {
    expect(embyHalfFilled(draftOf({ emby_host: 'http://jellyfin.example.test:8096' })))
      .toContain('媒体服务器地址与 API 密钥要一起填')
    expect(embyHalfFilled(draftOf())).toBe('')
  })
})

/**
 * M-4 方案 c：`/img` 的两个闸门参数是**新增的宿主配置字段** —— 和媒体服务器那两个字段一样，
 * 归一、脏检查、hydrate、保存载荷四处漏一处，用户就会"改了不生效"或"一保存把默认值覆盖成空"。
 */
describe('/img 闸门参数（img_rate_limit / img_concurrency）', () => {
  it('sameHost 会把两个限流字段算进脏检查', () => {
    const base = draftOf()
    expect(sameHost(base, draftOf())).toBe(true)
    expect(sameHost(draftOf({ img_rate_limit: '50' }), base)).toBe(false)
    expect(sameHost(draftOf({ img_concurrency: '4' }), base)).toBe(false)
  })

  it('initialConfig 归一：空/乱码回落默认值', () => {
    const draft = useSettingsDraft({
      api: makeApi(),
      initialConfig: { enabled: true, img_rate_limit: '', img_concurrency: '9999' } as any,
      onSaveHost: vi.fn(),
    })
    expect(draft.hostConfig.img_rate_limit).toBe('20')
    expect(draft.hostConfig.img_concurrency).toBe('32')
    expect(draft.hostDirty.value).toBe(false)
  })

  it('hydrateHost 采纳两个字段，且能正确判定脏', () => {
    const draft = useSettingsDraft({ api: makeApi(), onSaveHost: vi.fn() })
    expect(draft.hostConfig.img_rate_limit).toBe('20')
    draft.hydrateHost({ enabled: true, img_rate_limit: '40', img_concurrency: '16' } as any)
    expect(draft.hostConfig.img_rate_limit).toBe('40')
    expect(draft.hostConfig.img_concurrency).toBe('16')
    expect(draft.hostDirty.value).toBe(false)

    draft.hostConfig.img_concurrency = '4'
    expect(draft.hostDirty.value).toBe(true)
  })

  it('save() 提交保存的是"真正生效的那个数"，不是空串', async () => {
    const onSaveHost = vi.fn()
    const draft = useSettingsDraft({
      api: makeApi(),
      initialConfig: { enabled: true } as any,
      onSaveHost,
    })
    draft.hostConfig.img_rate_limit = '  '
    draft.hostConfig.img_concurrency = '0'

    expect(await draft.save()).toBe(true)
    const saved = onSaveHost.mock.calls[0]![0] as HostConfigDraft
    expect(saved.img_rate_limit).toBe('20')
    expect(saved.img_concurrency).toBe('8')
    expect(draft.hostDirty.value).toBe(false)
  })
})
