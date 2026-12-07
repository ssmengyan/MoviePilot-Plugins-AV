/**
 * 行内看门狗的句柄与卸载清理（FND-017 后半）。
 *
 * 用户症状（长时间使用后）：下载页每点一次「取消下载 / 换资源 / 不要了 / 移除」都留下一个
 * 3 分钟的 `setTimeout`，请求早回来了也不收；切走栏目（数据台是 `<component :is>` 卸载重建）
 * 定时器仍挂在已销毁的组件上。
 *
 * 这里锁住两件事：
 * 1. `createRowWatchdogs()` 的记账语义：结算即 `disarm`、卸载 `disarmAll`、同 key 不叠加；
 * 2. `DownloadsView` / `TasksView` / `CandTable` 的源码真的调了这些清理
 *    （`.vue` 在 node 环境挂不上，组件侧只能用源码契约钉）。
 */

import { parse } from '@vue/compiler-sfc'
import { describe, expect, it } from 'vitest'
import { createRowWatchdogs, type WatchdogScheduler } from '../src/composables/rowWatchdog'
import candTableSrc from '../src/components/common/CandTable.vue?raw'
import downloadsViewSrc from '../src/components/views/DownloadsView.vue?raw'
import tasksViewSrc from '../src/components/views/TasksView.vue?raw'

/** 假计时器：不真的等 3 分钟，句柄与回调都记账。 */
function fakeScheduler() {
  let seq = 0
  const timers = new Map<number, () => void>()
  const scheduler: WatchdogScheduler = {
    set: (fire) => {
      const id = ++seq
      timers.set(id, fire)
      return id
    },
    clear: (id) => {
      timers.delete(id)
    },
  }
  return {
    scheduler,
    /** 触发一个还挂着的定时器（模拟超时）。 */
    fire(id: number): void {
      const fn = timers.get(id)
      timers.delete(id)
      fn?.()
    },
    ids: (): number[] => [...timers.keys()],
    pending: (): number => timers.size,
  }
}

describe('createRowWatchdogs', () => {
  it('一行一个句柄：触发后自动出表，别的行不受影响', () => {
    const clock = fakeScheduler()
    const fired: string[] = []
    const watchdogs = createRowWatchdogs(180_000, key => fired.push(key), clock.scheduler)

    watchdogs.arm('cancel:q1', () => fired.push('cancel:q1'))
    watchdogs.arm('cancel:q2', () => fired.push('cancel:q2'))
    expect(watchdogs.size()).toBe(2)

    const [first, second] = clock.ids()
    clock.fire(first)
    expect(fired).toEqual(['cancel:q1'])
    expect(watchdogs.size()).toBe(1)
    clock.fire(second)
    expect(fired).toEqual(['cancel:q1', 'cancel:q2'])
    expect(watchdogs.size()).toBe(0)
  })

  it('结算即 disarm：请求早回来，定时器不许再挂到过期', () => {
    const clock = fakeScheduler()
    const fired: string[] = []
    const watchdogs = createRowWatchdogs(180_000, key => fired.push(key), clock.scheduler)

    watchdogs.arm('return:q1', () => fired.push('return:q1'))
    const [id] = clock.ids()
    watchdogs.disarm('return:q1')
    expect(clock.pending()).toBe(0)
    clock.fire(id)                          // 已 clear 的句柄即使被硬触发也不该有副作用
    expect(fired).toEqual([])
    expect(watchdogs.size()).toBe(0)
  })

  it('disarmAll（组件卸载）：一条定时器都不剩', () => {
    const clock = fakeScheduler()
    const fired: string[] = []
    const watchdogs = createRowWatchdogs(180_000, key => fired.push(key), clock.scheduler)
    for (const action of ['cancel', 'return', 'discard', 'drop']) {
      watchdogs.arm(`${action}:q1`, () => fired.push(action))
    }
    expect(clock.pending()).toBe(4)
    watchdogs.disarmAll()
    expect(clock.pending()).toBe(0)
    expect(watchdogs.size()).toBe(0)
    expect(fired).toEqual([])
  })

  it('同一行重复 arm 不叠加（只保留最后一个句柄）', () => {
    const clock = fakeScheduler()
    const watchdogs = createRowWatchdogs(180_000, () => {}, clock.scheduler)
    watchdogs.arm('cancel:q1', () => {})
    watchdogs.arm('cancel:q1', () => {})
    expect(watchdogs.size()).toBe(1)
    expect(clock.pending()).toBe(1)
  })
})

describe('组件侧的清理（源码契约）', () => {
  const downloads = parse(downloadsViewSrc).descriptor.scriptSetup?.content || ''
  const tasks = parse(tasksViewSrc).descriptor.scriptSetup?.content || ''
  const candTable = parse(candTableSrc).descriptor.scriptSetup?.content || ''

  it('DownloadsView：看门狗走统一记账，卸载时 disarmAll', () => {
    expect(downloads).toContain('createRowWatchdogs(WATCHDOG_MS')
    expect(downloads).toContain('watchdogs.disarm(key)')
    expect(downloads).toContain('void run().finally(clear)')
    const unmount = downloads.slice(downloads.indexOf('onBeforeUnmount('))
    expect(unmount).toContain('watchdogs.disarmAll()')
    // 老实现：裸 setTimeout，既没句柄也不清
    expect(downloads).not.toContain('window.setTimeout(clear, WATCHDOG_MS)')
  })

  it('TasksView：没有自己的看门狗，轮询定时器在卸载时停掉', () => {
    // 它的行内看门狗在 CandTable 里（下一节），卸载时由 CandTable 自己收
    expect(tasks).not.toContain('window.setTimeout')
    const unmount = tasks.slice(tasks.indexOf('onBeforeUnmount('))
    expect(unmount).toContain('stopPolling()')
    expect(unmount).toContain("document.removeEventListener('visibilitychange'")
  })

  it('CandTable：卸载时收掉所有看门狗（任务页 / 站点搜索页共用）', () => {
    const unmount = candTable.slice(candTable.indexOf('onBeforeUnmount('))
    expect(unmount).toContain('watchdogs.forEach(timer => window.clearTimeout(timer))')
    expect(unmount).toContain('watchdogs.clear()')
  })
})
