import { describe, expect, it, vi } from 'vitest'
import { DIRTY_GROUPS, SETTINGS_SECTIONS } from '../src/components/settings/panels'
import { useSettingsDraft } from '../src/composables/useSettingsDraft'
import { confirmHostConfigSaved } from '../src/composables/hostConfigSync'
import type { PluginApi, PluginConfig } from '../src/composables/usePluginApi'

function makeApi(overrides: Partial<PluginApi> = {}): PluginApi {
  return {
    get: vi.fn(async (url: string) => {
      if (url === 'plugin/rule') return { success: true, rule: { res: '1080p', minSeeders: 3 } }
      if (url === 'plugin/notices') return { success: true, notices: [] }
      if (url === 'plugin/notify') {
        return {
          success: true,
          conf: {
            notifyPush: true,
            notifyChannels: ['Telegram'],
            notifyKinds: ['sub'],
            notifyCron: '30 9,14,21 * * *',
          },
          channels: [{ name: 'Telegram', label: 'Telegram' }],
          kinds: [{ name: 'sub', label: '订阅命中' }],
          cron: { minute: '30', hour: '9,14,21', day: '*', month: '*', day_of_week: '*' },
        }
      }
      return {}
    }) as any,
    post: vi.fn(async () => ({ success: true })) as any,
    ...overrides,
  }
}

describe('settings panels & unified dirty state', () => {
  it('宿主失败保留连接草稿，重试不重写规则', async () => {
    const api = makeApi()
    const host = vi.fn().mockRejectedValueOnce(new Error('断开')).mockResolvedValueOnce(undefined)
    const draft = useSettingsDraft({ api, initialConfig: { enabled:true }, onSaveHost: host })
    await draft.load()
    draft.rule.value!.minSeeders = 9
    draft.hostConfig.emby_host = 'https://example.org'
    draft.hostConfig.emby_apikey = 'fixture'
    expect(await draft.save()).toBe(false)
    expect(draft.receipts).toEqual({ rule:'已保存', host:'保存失败' })
    expect(draft.connectionChanged.value).toBe(true)
    expect(await draft.save()).toBe(true)
    expect(host).toHaveBeenCalledTimes(2)
    expect(api.post).toHaveBeenCalledTimes(1)
    expect(draft.connectionChanged.value).toBe(false)
  })
  it('SETTINGS_SECTIONS 与 DIRTY_GROUPS 包含字幕设置，无 scrape/actor 残留', () => {
    expect(SETTINGS_SECTIONS.map(item => item.key)).toEqual([
      'general',
      'sites',
      'subtitles',
      'rule',
      'notify',
      'library',
      'runtime',
      'about',
    ])
    expect(Object.keys(DIRTY_GROUPS).sort()).toEqual([
      'about',
      'general',
      'library',
      'notify',
      'rule',
      'runtime',
      'sites',
      'subtitles',
    ])
    expect(DIRTY_GROUPS.notify).toBe('notify')
    expect(DIRTY_GROUPS.subtitles).toBe('host')
  })

  it('迁移旧字幕站点设置并保存 PT 站点、外部来源和多选语言', async () => {
    const onSaveHost = vi.fn()
    const draft = useSettingsDraft({
      api: makeApi(),
      initialConfig: { enabled: true, subtitle_sites: [] },
      onSaveHost,
    })
    await draft.load()
    expect(draft.hostConfig.subtitle_external_sources).toEqual([{ type: 'subtitlecat', enabled: false }])
    expect(draft.hostConfig.subtitle_mp_sites).toEqual([])
    expect(draft.hostConfig.subtitle_languages).toEqual(['zh-CN', 'zh-TW'])
    expect(draft.hostConfig.subtitle_auto).toBe(true)
    draft.hostConfig.subtitle_auto = false
    expect(draft.sectionDirty('subtitles')).toBe(true)
    draft.hostConfig.subtitle_mp_sites = ['mp:42']
    draft.hostConfig.subtitle_external_sources = []
    draft.hostConfig.subtitle_languages = ['ja', 'en']
    expect(draft.sectionDirty('subtitles')).toBe(true)
    expect(await draft.save()).toBe(true)
    expect(onSaveHost).toHaveBeenCalledWith(expect.objectContaining({
      subtitle_auto: false, subtitle_mp_sites: ['mp:42'], subtitle_external_sources: [], subtitle_languages: ['ja', 'en'],
    }))
    expect(draft.sectionDirty('subtitles')).toBe(false)
  })

  it.each([
    [0, { enabled: false }],
    [1, { name: '新名称' }],
    [1, { searchUrl: 'https://subs.example/new?q={number}' }],
    [1, { fields: 'title=data.name' }],
    [1, { type: 'json-456' }],
  ] as const)('只修改字幕源 %s 的单个字段也会保存并重新读到', async (index, patch) => {
    const initialConfig = {
      enabled: true,
      subtitle_external_sources: [
        { type: 'subtitlecat', enabled: true },
        { type: 'json-123', enabled: true, name: '自定义', searchUrl: 'https://subs.example/?q={number}', fields: '' },
      ],
    }
    let stored: PluginConfig | undefined
    const onSaveHost = vi.fn((payload: PluginConfig) => { stored = payload })
    const draft = useSettingsDraft({ api: makeApi(), initialConfig, onSaveHost })
    await draft.load()
    expect(draft.sectionDirty('subtitles')).toBe(false)
    Object.assign(draft.hostConfig.subtitle_external_sources[index]!, patch)
    expect(draft.sectionDirty('subtitles')).toBe(true)
    expect(await draft.save()).toBe(true)
    expect(onSaveHost).toHaveBeenCalledTimes(1)
    expect(draft.sectionDirty('subtitles')).toBe(false)

    const reopened = useSettingsDraft({ api: makeApi(), initialConfig: stored, onSaveHost: vi.fn() })
    await reopened.load()
    expect(reopened.hostConfig.subtitle_external_sources[index]).toEqual({
      ...initialConfig.subtitle_external_sources[index], ...patch,
    })
    expect(reopened.sectionDirty('subtitles')).toBe(false)
  })

  it('notify 草稿纳入统一 dirty 与 sectionDirty，回退修改后自动消除脏标记', async () => {
    const api = makeApi()
    const draft = useSettingsDraft({
      api,
      initialConfig: { enabled: true, proxy: '', cache_max_gb: '1' },
      onSaveHost: vi.fn(),
    })

    await draft.load()
    await draft.loadNotify()
    expect(draft.notifyLoaded.value).toBe(true)
    expect(draft.notifyMeta.value?.cronText).toBe('30 9,14,21 * * *')
    expect(draft.dirty.value).toBe(false)
    expect(draft.sectionDirty('notify')).toBe(false)

    draft.patchNotify({ notifyPush: false })
    expect(draft.notifyDirty.value).toBe(true)
    expect(draft.dirty.value).toBe(true)
    expect(draft.sectionDirty('notify')).toBe(true)
    expect(draft.sectionDirty('rule')).toBe(false)
    expect(draft.sectionDirty('general')).toBe(false)
    expect(draft.saveButtonLabel.value).toBe('保存修改 ● 未保存')

    // 改回原值应自动清除脏标记
    draft.patchNotify({ notifyPush: true })
    expect(draft.notifyDirty.value).toBe(false)
    expect(draft.dirty.value).toBe(false)
  })

  it('save() 合并提交 rule + notify 到 POST plugin/rule，并在 host 未改动时不调用 onSaveHost', async () => {
    const post = vi.fn(async () => ({ success: true })) as any
    const onSaveHost = vi.fn()
    const draft = useSettingsDraft({
      api: makeApi({ post }),
      initialConfig: { enabled: true, proxy: '', cache_max_gb: '1' },
      onSaveHost,
    })

    await draft.load()
    await draft.loadNotify()
    draft.rule.value = { ...draft.rule.value!, minSeeders: 8 }
    draft.patchNotify({ notifyChannels: ['Telegram', '微信'], notifyCron: '0 */6 * * *' })

    const ok = await draft.save()
    expect(ok).toBe(true)
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith('plugin/rule', {
      rule: expect.objectContaining({
        minSeeders: 8,
        notifyChannels: ['Telegram', '微信'],
        notifyCron: '0 */6 * * *',
      }),
    })
    expect(onSaveHost).not.toHaveBeenCalled()
    expect(draft.dirty.value).toBe(false)
    expect(draft.notifyDirty.value).toBe(false)
  })

  it('save() 第 1 步失败时不提交宿主配置且保留全部脏标记', async () => {
    const post = vi.fn(async () => ({ success: false, message: '规则非法' })) as any
    const onSaveHost = vi.fn()
    const draft = useSettingsDraft({
      api: makeApi({ post }),
      initialConfig: { enabled: true, proxy: '', cache_max_gb: '1' },
      onSaveHost,
    })

    await draft.load()
    await draft.loadNotify()
    draft.patchNotify({ notifyPush: false })
    draft.hostConfig.proxy = 'http://127.0.0.1:7890'

    const ok = await draft.save()
    expect(ok).toBe(false)
    expect(onSaveHost).not.toHaveBeenCalled()
    expect(draft.notifyDirty.value).toBe(true)
    expect(draft.hostDirty.value).toBe(true)
    expect(draft.dirty.value).toBe(true)
  })

  it('save() 在第 1 步成功后继续执行 onSaveHost；reset() 一并丢弃 notify 补丁', async () => {
    const post = vi.fn(async () => ({ success: true })) as any
    const onSaveHost = vi.fn()
    const draft = useSettingsDraft({
      api: makeApi({ post }),
      initialConfig: { enabled: true, proxy: '', cache_max_gb: '1' },
      onSaveHost,
    })

    await draft.load()
    await draft.loadNotify()
    draft.patchNotify({ notifyPush: false })
    draft.hostConfig.proxy = ' http://127.0.0.1:7890 '

    expect(await draft.save()).toBe(true)
    expect(post).toHaveBeenCalledTimes(1)
    expect(onSaveHost).toHaveBeenCalledTimes(1)
    expect(onSaveHost).toHaveBeenCalledWith(expect.objectContaining({ proxy: 'http://127.0.0.1:7890' }))
    expect(draft.dirty.value).toBe(false)

    draft.patchNotify({ notifyKinds: ['download'] })
    expect(draft.dirty.value).toBe(true)
    draft.reset()
    expect(draft.dirty.value).toBe(false)
    expect(draft.notifyView.value.notifyKinds).toEqual(['sub'])
  })

  it('testChannel() 触发 POST plugin/notify/test 并刷新通知列表', async () => {
    const post = vi.fn(async () => ({ success: true, message: '已发送' })) as any
    const api = makeApi({ post })
    const draft = useSettingsDraft({ api, onSaveHost: vi.fn() })

    await draft.testChannel('Telegram')
    expect(post).toHaveBeenCalledWith('plugin/notify/test', { channel: 'Telegram' })
    expect(api.get).toHaveBeenCalledWith('plugin/notices')
  })
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function toastSpy() {
  return { success: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn() }
}

describe('FND-005 草稿机：冻结快照 / 轮询并发 / 首次失败重试', () => {
  it('宿主配置保存等待期间继续编辑：新改动不会被标记成「已保存」', async () => {
    const hostSave = deferred<void>()
    const onSaveHost = vi.fn(() => hostSave.promise)
    const toast = toastSpy()
    const draft = useSettingsDraft({
      api: makeApi(),
      initialConfig: { enabled: true, proxy: '', cache_max_gb: '1' },
      toast,
      onSaveHost,
    })
    await draft.load()

    draft.hostConfig.proxy = 'http://a'
    const saving = draft.save()
    await Promise.resolve()
    expect(onSaveHost).toHaveBeenCalledTimes(1)
    expect(onSaveHost).toHaveBeenCalledWith(expect.objectContaining({ proxy: 'http://a' }))

    // 保存还在飞：用户继续编辑
    draft.hostConfig.proxy = 'http://b'
    hostSave.resolve(undefined)
    expect(await saving).toBe(true)

    expect(draft.hostConfig.proxy).toBe('http://b')
    expect(draft.hostDirty.value).toBe(true)
    expect(draft.dirty.value).toBe(true)
    expect(toast.success).toHaveBeenCalledWith('已保存（保存期间的新改动尚未提交）')

    // 再存一次：提交的是保存期间编辑的新值，存干净之后才回到「已保存」
    onSaveHost.mockImplementationOnce(async () => {})
    expect(await draft.save()).toBe(true)
    expect(onSaveHost).toHaveBeenLastCalledWith(expect.objectContaining({ proxy: 'http://b' }))
    expect(draft.dirty.value).toBe(false)
    expect(toast.success).toHaveBeenLastCalledWith('已保存')
  })

  it('通知保存等待期间的第二次编辑保留为脏，且再存时只提交那个键', async () => {
    const first = deferred<any>()
    const post = vi.fn(() => first.promise) as any
    const draft = useSettingsDraft({
      api: makeApi({ post }),
      initialConfig: { enabled: true, proxy: '', cache_max_gb: '1' },
      onSaveHost: vi.fn(),
    })
    await draft.load()
    await draft.loadNotify()

    draft.patchNotify({ notifyCron: '0 */6 * * *' })
    const saving = draft.save()
    await Promise.resolve()
    // 保存在飞时又改了一次 cron
    draft.patchNotify({ notifyCron: '0 */2 * * *' })

    first.resolve({
      success: true,
      rule: {
        res: '1080p',
        minSeeders: 3,
        notifyPush: true,
        notifyChannels: ['Telegram'],
        notifyKinds: ['sub'],
        notifyCron: '0 */6 * * *',
      },
    })
    expect(await saving).toBe(true)
    expect(draft.notifyView.value.notifyCron).toBe('0 */2 * * *')
    expect(draft.notifyDirty.value).toBe(true)

    // 第二次保存只带「还是脏」的那个键，不会把已保存的整份通知设置再写一遍
    post.mockResolvedValueOnce({
      success: true,
      rule: {
        res: '1080p',
        minSeeders: 3,
        notifyPush: true,
        notifyChannels: ['Telegram'],
        notifyKinds: ['sub'],
        notifyCron: '0 */2 * * *',
      },
    })
    expect(await draft.save()).toBe(true)
    expect((post.mock.calls[1]![1] as any).rule).toEqual({ notifyCron: '0 */2 * * *' })
    expect(draft.notifyDirty.value).toBe(false)
  })

  it('规则保存按冻结快照提交：保存期间的编辑保持未保存', async () => {
    const first = deferred<any>()
    const post = vi.fn(() => first.promise) as any
    const draft = useSettingsDraft({
      api: makeApi({ post }),
      initialConfig: { enabled: true, proxy: '', cache_max_gb: '1' },
      onSaveHost: vi.fn(),
    })
    await draft.load()

    draft.rule.value = { ...draft.rule.value!, minSeeders: 8 }
    const saving = draft.save()
    await Promise.resolve()
    expect((post.mock.calls[0]![1] as any).rule.minSeeders).toBe(8)

    draft.rule.value = { ...draft.rule.value!, minSeeders: 11 }
    first.resolve({ success: true, rule: { res: '1080p', minSeeders: 8 } })
    expect(await saving).toBe(true)

    expect(draft.rule.value!.minSeeders).toBe(11)
    expect(draft.ruleDirty.value).toBe(true)
  })

  it('轮询与重读不覆写已脏字段（applyBootstrap / loadRule）', async () => {
    const draft = useSettingsDraft({
      api: makeApi(),
      initialConfig: { enabled: true, proxy: '', cache_max_gb: '1' },
      onSaveHost: vi.fn(),
    })
    await draft.load()
    draft.rule.value = { ...draft.rule.value!, minSeeders: 9 }

    draft.applyBootstrap({ defaultRule: { res: '2160p', minSeeders: 1 } })
    expect(draft.rule.value!.minSeeders).toBe(9)

    // 重读（重开设置窗 / 失败重试）：只更新基准，不动草稿
    await draft.load()
    expect(draft.rule.value!.minSeeders).toBe(9)
    expect(draft.ruleDirty.value).toBe(true)

    // 宿主配置：还没读到真实值、用户已改过 proxy → `/bootstrap.enabled` 不许挪基准
    const draft2 = useSettingsDraft({ api: makeApi(), onSaveHost: vi.fn() })
    draft2.hostConfig.proxy = 'http://user'
    draft2.applyBootstrap({ enabled: true })
    expect(draft2.hostConfig.enabled).toBe(false)
    expect(draft2.hostDirty.value).toBe(true)

    // 没脏的时候仍按老行为把 `/bootstrap.enabled` 显示出来（只显示，不算加载过）
    const draft3 = useSettingsDraft({ api: makeApi(), onSaveHost: vi.fn() })
    draft3.applyBootstrap({ enabled: true })
    expect(draft3.hostConfig.enabled).toBe(true)
    expect(draft3.hostDirty.value).toBe(false)
    expect(draft3.hostLoaded.value).toBe(false)
  })

  it('首次加载失败：loaded 不置位、错误可读、重试成功后草稿被权威值覆盖', async () => {
    let ruleCalls = 0
    const get = vi.fn(async (url: string) => {
      if (url === 'plugin/rule') {
        ruleCalls += 1
        if (ruleCalls === 1) throw new Error('网络断了')
        return { success: true, rule: { res: '1080p', minSeeders: 3 } }
      }
      if (url === 'plugin/notices') return { success: true, notices: [] }
      return {}
    }) as any
    const draft = useSettingsDraft({ api: makeApi({ get }), onSaveHost: vi.fn() })

    expect(await draft.load()).toBe(false)
    expect(draft.loaded.value).toBe(false)
    expect(draft.error.value).toContain('网络断了')
    expect(draft.rule.value).not.toBeNull()      // 回落兜底，界面照画

    expect(await draft.load()).toBe(true)        // 「重试」
    expect(draft.loaded.value).toBe(true)
    expect(draft.error.value).toBe('')
    expect(draft.rule.value!.minSeeders).toBe(3)
    expect(draft.ruleDirty.value).toBe(false)
  })
})

describe('confirmHostConfigSaved（./Config 保存后的读回对账）', () => {
  it('宿主晚一拍落库也算成功（归一后逐字段比较）', async () => {
    const sleep = vi.fn(async () => {})
    const read = vi.fn()
      .mockResolvedValueOnce({ enabled: true, proxy: '', cache_max_gb: '1' })
      .mockResolvedValueOnce({ enabled: true, proxy: 'http://x', cache_max_gb: 2 })
    const ok = await confirmHostConfigSaved({
      submitted: { enabled: true, proxy: 'http://x', cache_max_gb: '2' },
      read,
      sleep,
    })
    expect(ok).toBe(true)
    expect(read).toHaveBeenCalledTimes(2)
    expect(sleep).toHaveBeenCalledTimes(1)
  })

  it('宿主始终没落库 → 判定失败（调用方要如实报失败）', async () => {
    const read = vi.fn(async () => ({ enabled: true, proxy: '', cache_max_gb: '1' }))
    const ok = await confirmHostConfigSaved({
      submitted: { enabled: true, proxy: 'http://x', cache_max_gb: '1' },
      read,
      attempts: 3,
      sleep: async () => {},
    })
    expect(ok).toBe(false)
    expect(read).toHaveBeenCalledTimes(3)
  })

  it('读接口抛错按「没确认」处理，不把异常抛给保存流程', async () => {
    const read = vi.fn(async () => { throw new Error('403') })
    await expect(confirmHostConfigSaved({ submitted: { enabled: true }, read, attempts: 2, sleep: async () => {} }))
      .resolves.toBe(false)
  })
})
