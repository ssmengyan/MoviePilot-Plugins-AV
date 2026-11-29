import { describe, expect, it, vi } from 'vitest'
import { DIRTY_GROUPS, SETTINGS_SECTIONS } from '../src/components/settings/panels'
import { useSettingsDraft } from '../src/composables/useSettingsDraft'
import type { PluginApi } from '../src/composables/usePluginApi'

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
  it('SETTINGS_SECTIONS 与 DIRTY_GROUPS 收口为 7 栏，无 scrape/actor 残留', () => {
    expect(SETTINGS_SECTIONS.map(item => item.key)).toEqual([
      'general',
      'sites',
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
    ])
    expect(DIRTY_GROUPS.notify).toBe('notify')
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
