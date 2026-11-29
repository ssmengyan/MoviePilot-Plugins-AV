import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POLL_ACTIVE_MS, POLL_IDLE_MS, useRuntimeInfo } from '../src/composables/useRuntimeInfo'
import { usePluginStore } from '../src/composables/usePluginStore'
import type { PluginApi } from '../src/composables/usePluginApi'

function makeDocumentMock() {
  let hidden = false
  const listeners = new Map<string, Set<() => void>>()
  return {
    get hidden() {
      return hidden
    },
    setHidden(next: boolean) {
      hidden = next
    },
    addEventListener(type: string, fn: () => void) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type)!.add(fn)
    },
    removeEventListener(type: string, fn: () => void) {
      listeners.get(type)?.delete(fn)
    },
    emit(type: string) {
      listeners.get(type)?.forEach(fn => fn())
    },
  }
}

describe('useRuntimeInfo 自适应轮询与 rev/unchanged 跳过', () => {
  const originalDocument = globalThis.document

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    if (originalDocument === undefined) {
      delete (globalThis as any).document
    } else {
      Object.defineProperty(globalThis, 'document', { value: originalDocument, configurable: true })
    }
  })

  it('首轮拉取带回 rev，后续轮询携带 ?rev= 且 unchanged:true 时不覆盖 data', async () => {
    const initialPayload = {
      rev: 'abc123def456',
      enabled: true,
      subs: [{ id: 1, name: 'SSIS-001' }],
      tasks: [],
      queue: [],
      favs: [],
      notices: [],
    }
    const get = vi
      .fn()
      .mockResolvedValueOnce({ success: true, data: initialPayload })
      .mockResolvedValueOnce({ success: true, unchanged: true, rev: 'abc123def456' })
      .mockResolvedValueOnce({ success: true, data: { ...initialPayload, rev: 'next99999999' } })

    const api: PluginApi = { get, post: vi.fn() }
    const runtime = useRuntimeInfo(api)

    await runtime.refresh(false)
    expect(get).toHaveBeenNthCalledWith(1, 'plugin/bootstrap', undefined)
    const firstRef = runtime.data.value
    expect(runtime.rev.value).toBe('abc123def456')

    // 第二轮带 ?rev=，返回 unchanged:true 时引用保持不变（不触发 watch 重渲染）
    await runtime.refresh(false)
    expect(get).toHaveBeenNthCalledWith(2, 'plugin/bootstrap', { params: { rev: 'abc123def456' } })
    expect(runtime.data.value).toBe(firstRef)

    // 手动 fresh=1 不带 rev，强制覆盖 data 并更新 rev
    await runtime.refresh(true)
    expect(get).toHaveBeenNthCalledWith(3, 'plugin/bootstrap', { params: { fresh: 1 } })
    expect(runtime.rev.value).toBe('next99999999')
    expect(runtime.data.value).not.toBe(firstRef)
  })

  it('downloading === 0 时按 60s 轮询，downloading > 0 时自动切到 15s（排除 done/failed/canceled）', async () => {
    const doc = makeDocumentMock()
    Object.defineProperty(globalThis, 'document', { value: doc, configurable: true })

    const get = vi
      .fn()
      // 第 1 次：只有 canceled / failed，有效 downloading === 0 → 应排 60s
      .mockResolvedValueOnce({
        rev: 'r1',
        queue: [{ id: 1, state: 'canceled' }, { id: 2, state: 'failed' }],
        tasks: [],
        subs: [],
      })
      // 第 2 次：存在正在下载的条目 → 应切到 15s
      .mockResolvedValueOnce({
        rev: 'r2',
        queue: [{ id: 3, state: 'down' }],
        tasks: [],
        subs: [],
      })
      // 第 3 次
      .mockResolvedValue({ success: true, unchanged: true, rev: 'r2' })

    const runtime = useRuntimeInfo({ get, post: vi.fn() })
    runtime.start()
    await Promise.resolve()
    await Promise.resolve()
    expect(get).toHaveBeenCalledTimes(1)
    expect(runtime.overview.value.downloading).toBe(0)

    // 15s 时不触发（空闲降频 60s）
    await vi.advanceTimersByTimeAsync(POLL_ACTIVE_MS)
    expect(get).toHaveBeenCalledTimes(1)

    // 到 60s 时触发第 2 次
    await vi.advanceTimersByTimeAsync(POLL_IDLE_MS - POLL_ACTIVE_MS)
    expect(get).toHaveBeenCalledTimes(2)
    expect(runtime.overview.value.downloading).toBe(1)

    // 有在途下载时切到 15s
    await vi.advanceTimersByTimeAsync(POLL_ACTIVE_MS)
    expect(get).toHaveBeenCalledTimes(3)

    runtime.stop()
    await vi.advanceTimersByTimeAsync(POLL_IDLE_MS)
    expect(get).toHaveBeenCalledTimes(3)
  })

  it('页面隐藏不轮询，恢复可见时立即补刷一次', async () => {
    const doc = makeDocumentMock()
    Object.defineProperty(globalThis, 'document', { value: doc, configurable: true })

    const get = vi.fn().mockResolvedValue({ rev: 'r1', queue: [], tasks: [], subs: [] })
    const runtime = useRuntimeInfo({ get, post: vi.fn() })

    runtime.start()
    await Promise.resolve()
    await Promise.resolve()
    expect(get).toHaveBeenCalledTimes(1)

    doc.setHidden(true)
    await vi.advanceTimersByTimeAsync(POLL_IDLE_MS * 2)
    expect(get).toHaveBeenCalledTimes(1)

    doc.setHidden(false)
    doc.emit('visibilitychange')
    await Promise.resolve()
    await Promise.resolve()
    expect(get).toHaveBeenCalledTimes(2)

    runtime.stop()
  })
})

describe('usePluginStore hydrate unchanged 处理', () => {
  it('hydrate 遇到 unchanged:true 直接返回 true 且保留现有列表状态', async () => {
    const store = usePluginStore({ get: vi.fn(), post: vi.fn() })
    const ok1 = await store.hydrate({
      rev: 'r1',
      enabled: true,
      sites: [{ name: '馒头' }],
      subs: [{ id: 10, name: 'IPZZ-961' }],
      tasks: [{ id: 20, number: 'IPZZ-961', state: 'await' }],
      queue: [{ id: 30, number: 'IPZZ-961', state: 'down' }],
    })
    expect(ok1).toBe(true)
    expect(store.subs.value).toHaveLength(1)
    expect(store.awaitTasks.value).toBe(1)
    expect(store.downloading.value).toBe(1)

    const ok2 = await store.hydrate({ success: true, unchanged: true, rev: 'r1' })
    expect(ok2).toBe(true)
    expect(store.subs.value).toHaveLength(1)
    expect(store.awaitTasks.value).toBe(1)
    expect(store.downloading.value).toBe(1)
  })
})
