/**
 * FND-017 的收尾项（ISO-8601 已在批次一修掉，这里锁住其余三处）：
 *
 * 1. `SiteSearchView` 接住 `CandTable` 的 `@timeout`，并改走 store 的 `upsertTask()`
 *    （以前直接写 `store.tasks.value`，绕过序号闸）；
 * 2. `DownloadsView` / `TasksView` 的手动刷新按钮有 `:loading`/`:disabled`，且轮询句柄与
 *    行内看门狗在卸载时都释放；
 * 3. `HistoryView` 的时间判定仍走 `withinGrace()`（不是 `Date.parse(text.replace(/-/g,'/'))`）。
 *
 * 前两条中，"upsertTask 的序号闸"是能跑的行为断言；其余用源码守卫锁结构。
 */

import { describe, expect, it, vi } from 'vitest'
import { parse } from '@vue/compiler-sfc'
import { usePluginStore } from '../src/composables/usePluginStore'
import type { PluginApi } from '../src/composables/usePluginApi'
import siteSearchSrc from '../src/components/views/SiteSearchView.vue?raw'
import downloadsSrc from '../src/components/views/DownloadsView.vue?raw'
import tasksSrc from '../src/components/views/TasksView.vue?raw'
import historySrc from '../src/components/views/HistoryView.vue?raw'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(res => {
    resolve = res
  })
  return { promise, resolve }
}

function sfc(src: string) {
  const descriptor = parse(src).descriptor
  return {
    script: descriptor.scriptSetup?.content || '',
    template: descriptor.template?.content || '',
  }
}

describe('store.upsertTask：写操作要过序号闸', () => {
  it('并进任务后，在飞的旧快照落地不会把它盖回去', async () => {
    const pending = deferred<any>()
    const api: PluginApi = {
      get: vi.fn((url: string) =>
        url === 'plugin/tasks' ? pending.promise : Promise.resolve({ success: true }),
      ) as any,
      post: vi.fn(async () => ({ success: true })) as any,
    }
    const store = usePluginStore(api)

    const reading = store.refreshTasks(true) // 在飞：gate 拿到一张票
    expect(store.upsertTask({ id: 't1', number: 'IPX-001', state: 'await' })).toBe(true)
    expect(store.tasks.value.map(item => item.id)).toEqual(['t1'])

    pending.resolve({ success: true, tasks: [{ id: 't9', number: 'OLD-001', state: 'await' }] })
    await reading
    expect(store.tasks.value.map(item => item.id)).toEqual(['t1']) // 旧快照整份丢弃
  })

  it('同 id 就地替换而不是插两条；非法任务返回 false 且不动列表', () => {
    const api: PluginApi = {
      get: vi.fn(async () => ({ success: true })) as any,
      post: vi.fn(async () => ({ success: true })) as any,
    }
    const store = usePluginStore(api)
    store.upsertTask({ id: 't1', number: 'IPX-001', state: 'await' })
    store.upsertTask({ id: 't1', number: 'IPX-001', state: 'pushed' })
    expect(store.tasks.value).toHaveLength(1)
    expect(store.tasks.value[0]?.state).toBe('pushed')

    expect(store.upsertTask(null)).toBe(false)
    expect(store.upsertTask({ number: 'NO-ID' })).toBe(false)
    expect(store.tasks.value).toHaveLength(1)
  })
})

describe('SiteSearchView：超时提示 + 不绕过 store 门控', () => {
  const { script, template } = sfc(siteSearchSrc)

  it('CandTable 绑定了 @timeout 并给出与任务页一致的提示', () => {
    expect(template).toContain('@timeout="onDownloadTimeout"')
    expect(script).toContain('function onDownloadTimeout(')
    expect(script).toContain('下载提交超时：请刷新任务后重试')
  })

  it('结果并回 tasks 走 upsertTask，不再直接写 store.tasks.value', () => {
    expect(script).toContain('props.store.upsertTask(result)')
    expect(script).not.toContain('props.store.tasks.value =')
  })
})

describe('DownloadsView / TasksView：刷新按钮在飞态与卸载清理', () => {
  const downloads = sfc(downloadsSrc)
  const tasks = sfc(tasksSrc)

  it('下载页刷新按钮有 loading/disabled，卸载时停轮询并 disarmAll', () => {
    expect(downloads.script).toContain('const refreshing = ref(false)')
    expect(downloads.template).toContain(':loading="refreshing"')
    expect(downloads.template).toContain(':disabled="refreshing"')
    expect(downloads.script).toContain('watchdogs.disarmAll()')
    expect(downloads.script).toContain('stopPolling()')
  })

  it('任务页刷新按钮有 loading/disabled，卸载时停轮询', () => {
    expect(tasks.script).toContain('const refreshing = ref(false)')
    expect(tasks.template).toContain(':loading="refreshing"')
    expect(tasks.template).toContain(':disabled="refreshing"')
    expect(tasks.script).toContain('stopPolling()')
    expect(tasks.script).toContain('document.removeEventListener')
  })
})

describe('HistoryView：时间判定仍走 withinGrace（ISO-8601 已在批次一修好）', () => {
  const { script } = sfc(historySrc)

  it('用 withinGrace 判"不在库"，没有回到 replace(/-/g)', () => {
    expect(script).toContain('withinGrace(item.completedAt || item.createdAt)')
    expect(script).not.toContain(".replace(/-/g, '/')")
  })
})
