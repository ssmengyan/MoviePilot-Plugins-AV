/**
 * FND-018：`api` 现取、Toast 定时器与 Teleport、头像预加载分页、补图失败可重试。
 *
 * 四组都能跑：
 * 1. `usePluginStore` / `useRuntimeInfo` 传入**取值函数**时，props 换对象后请求打到新对象；
 * 2. `bottomToast` 的自动收起与错峰定时器都能一次清空，被挤出屏幕的那条不再留定时器；
 * 3. `ActorsView` 的头像预热只覆盖已渲染的那一批（源码守卫：不再 `favs.value.forEach`）；
 * 4. `common.ts` 补图失败后冷却到期可以重试（假时钟）。
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePluginStore } from '../src/composables/usePluginStore'
import { useRuntimeInfo } from '../src/composables/useRuntimeInfo'
import type { PluginApi } from '../src/composables/usePluginApi'
import {
  BOTTOM_TOAST_MAX,
  __bottomToastTimerCount,
  BOTTOM_TOAST_STAGGER_MS,
  bottomToasts,
  clearBottomToasts,
  dismissBottomToast,
  playBottomToasts,
  pushBottomToast,
} from '../src/composables/bottomToast'
import {
  THUMB_RETRY_COOLDOWN_MS,
  filledThumbs,
  queueMissingThumbs,
  queueThumb,
  resetThumbFill,
} from '../src/components/common/common'
import actorsViewSrc from '../src/components/views/ActorsView.vue?raw'
import bottomToastSrc from '../src/components/common/BottomToast.vue?raw'
import consoleSrc from '../src/components/Console.vue?raw'
import { parse } from '@vue/compiler-sfc'

/** 一个记下每次调用路径的请求器。 */
function recordingApi(name: string): PluginApi & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    get: (async (url: string) => {
      calls.push(`${name}:get:${url}`)
      if (url === 'plugin/bootstrap') return { success: true, tasks: [] }
      return { success: true, tasks: [] }
    }) as any,
    post: (async (url: string) => {
      calls.push(`${name}:post:${url}`)
      return { success: true }
    }) as any,
  }
}

describe('api 取值函数：props 换对象后请求打到新实例', () => {
  it('usePluginStore 每次请求现取（不再在 setup 顶部一次求值）', async () => {
    const first = recordingApi('first')
    const second = recordingApi('second')
    let current: PluginApi = first
    const store = usePluginStore(() => current)

    await store.refreshTasks(true)
    expect(first.calls).toContain('first:get:plugin/tasks')

    current = second
    await store.refreshTasks(true)
    expect(first.calls.filter(call => call.includes('plugin/tasks'))).toHaveLength(1)
    expect(second.calls).toContain('second:get:plugin/tasks')
  })

  it('useRuntimeInfo 的轮询同样现取；宿主没传 api 时走失败兜底而不是抛 TypeError', async () => {
    const first = recordingApi('first')
    const second = recordingApi('second')
    let current: PluginApi = first
    const runtime = useRuntimeInfo(() => current)

    await runtime.refresh(false)
    expect(first.calls).toContain('first:get:plugin/bootstrap')

    current = second
    await runtime.refresh(false)
    expect(second.calls).toContain('second:get:plugin/bootstrap')

    const broken = useRuntimeInfo(() => null as unknown as PluginApi)
    await broken.refresh(false)
    expect(broken.error.value).toContain('宿主 api 不可用')
  })
})

describe('bottomToast：定时器不泄漏', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    clearBottomToasts()
  })
  afterEach(() => {
    clearBottomToasts()
    vi.useRealTimers()
  })

  it('超过上限被挤出屏幕的那条，其自动收起定时器同时清掉', () => {
    for (let i = 0; i < BOTTOM_TOAST_MAX + 2; i += 1) pushBottomToast('info', `第 ${i} 条`)
    expect(bottomToasts.value).toHaveLength(BOTTOM_TOAST_MAX)
    expect(__bottomToastTimerCount()).toBe(BOTTOM_TOAST_MAX) // 不是 MAX + 2

    vi.advanceTimersByTime(10_000)
    expect(bottomToasts.value).toHaveLength(0)
    expect(__bottomToastTimerCount()).toBe(0)
  })

  it('playBottomToasts 的错峰定时器可被一次性取消（组件卸载后不会往壳里塞提示）', () => {
    playBottomToasts([{ level: 'warning', text: 'A' }, { level: 'info', text: 'B' }])
    expect(bottomToasts.value).toHaveLength(1)
    expect(__bottomToastTimerCount()).toBe(2) // 第 1 条的自动收起 + 第 2 条的错峰

    clearBottomToasts()
    expect(__bottomToastTimerCount()).toBe(0)
    vi.advanceTimersByTime(BOTTOM_TOAST_STAGGER_MS * 4)
    expect(bottomToasts.value).toHaveLength(0)
  })

  it('手动收起只清自己那一份定时器', () => {
    const keep = pushBottomToast('success', '留着')
    const remove = pushBottomToast('info', '收起')
    expect(__bottomToastTimerCount()).toBe(2)
    dismissBottomToast(remove)
    expect(__bottomToastTimerCount()).toBe(1)
    expect(bottomToasts.value.map(item => item.id)).toEqual([keep])
  })

  it('Toast 层 Teleport 到 body，且在卸载时清定时器', () => {
    const descriptor = parse(bottomToastSrc).descriptor
    const template = descriptor.template?.content || ''
    expect(template).toContain('<Teleport to="body">')
    expect(descriptor.scriptSetup?.content || '').toContain('onBeforeUnmount(clearBottomToasts)')
  })
})

describe('ActorsView 头像预热：只预热已渲染的那一批', () => {
  it('watch 源与执行都用 pagedRows，不再全量 favs', () => {
    const script = parse(actorsViewSrc).descriptor.scriptSetup?.content || ''
    expect(script).toContain('pagedRows.value.map(item => favAvatar(item))')
    expect(script).toContain('pagedRows.value.forEach(item => warmImage(favAvatar(item)))')
    expect(script).not.toContain('favs.value.forEach(item => warmImage')
  })
})

describe('补图失败：冷却到期后可以再试', () => {
  beforeEach(() => {
    resetThumbFill()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-07T10:00:00'))
  })
  afterEach(() => {
    resetThumbFill()
    vi.useRealTimers()
  })

  it('第一次失败后冷却期内不重试；到期后重试成功并回填封面', async () => {
    const get = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ success: true, movie: { thumb: 'https://img.test/ipx-001.jpg' } })
    const api: PluginApi = { get: get as any, post: vi.fn() as any }

    queueThumb(api, 'IPX-001')
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(1))
    // 冷却期内：再排一次不应发请求
    queueThumb(api, 'IPX-001')
    await Promise.resolve()
    expect(get).toHaveBeenCalledTimes(1)

    vi.setSystemTime(new Date(Date.now() + THUMB_RETRY_COOLDOWN_MS))
    queueThumb(api, 'IPX-001')
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(2))
    expect(filledThumbs.value['IPX-001']).toBe('https://img.test/ipx-001.jpg')
  })

  it('queueMissingThumbs 跳过已补过的，前 3 个名额留给真正缺图的', async () => {
    const get = vi.fn(async () => ({ success: true, movie: {} }))
    const api: PluginApi = { get: get as any, post: vi.fn() as any }

    queueThumb(api, 'DONE-001') // 先占掉一个"补过"名额
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(1))

    queueMissingThumbs(api, [
      { number: 'DONE-001' },
      { number: 'MISS-1' },
      { number: 'MISS-2' },
      { number: 'MISS-3' },
    ])
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(4))
    const urls = get.mock.calls.map(call => (call as any[])[1]?.params?.number)
    expect(urls).toEqual(['DONE-001', 'MISS-1', 'MISS-2', 'MISS-3'])
  })
})

describe('源码守卫：Console 传取值函数', () => {
  it('三个 composable 都拿到 currentApi 函数（不是一次求值结果）', () => {
    expect(consoleSrc).toContain('usePluginStore(currentApi)')
    expect(consoleSrc).toContain('useRuntimeInfo(currentApi, store.gate)')
    expect(consoleSrc).toContain('api: currentApi,')
  })
})
