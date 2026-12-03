/**
 * 加载性能（阶段五 05）的前端门禁：切栏秒开缓存与受控并发分页。
 *
 * 两份被测件都是纯逻辑（不挂载组件、不真发请求）：
 * 1. `viewCache.ts`：命中秒开、TTL 过期判定、主动 `invalidate()`；
 * 2. `concurrentPages.ts`：并发窗口 ≤ 3（实测最大在飞数）、乱序返回仍按页码顺序合并、
 *    遇 `hasMore=false` 立即停发后续页、用户取消立即刹车、报错优雅中止。
 */

import { describe, expect, it, vi } from 'vitest'
import { createViewCache, sharedViewCache, __resetSharedViewCaches } from '../src/composables/viewCache'
import {
  fetchPagesConcurrently,
  type PageResult,
} from '../src/composables/concurrentPages'

// ---------------------------------------------------------------------------
// A. viewCache
// ---------------------------------------------------------------------------

describe('viewCache（切栏 SWR 快照）', () => {
  it('没有快照时 get() 为 null、isFresh() 为假', () => {
    const cache = createViewCache<string[]>(30_000)
    expect(cache.get()).toBeNull()
    expect(cache.isFresh()).toBe(false)
    expect(cache.stamp()).toBe(0)
  })

  it('写入后命中即秒开（get 立刻拿到同一份数据）', () => {
    let clock = 1000
    const cache = createViewCache<number[]>(30_000, () => clock)
    cache.set([1, 2, 3])
    expect(cache.get()).toEqual([1, 2, 3])
    expect(cache.isFresh()).toBe(true)
    clock += 29_999
    expect(cache.isFresh()).toBe(true)
    expect(cache.get()).toEqual([1, 2, 3])
  })

  it('TTL 到期后 isFresh() 为假，但 get() 仍给旧快照（这就是 stale 的那一半）', () => {
    let clock = 0
    const cache = createViewCache<string[]>(1000, () => clock)
    cache.set(['a'])
    clock = 1000
    expect(cache.isFresh()).toBe(false)
    expect(cache.get()).toEqual(['a'])
  })

  it('invalidate() 之后快照与时间戳一起清掉（删除记录后绝不展示陈旧行）', () => {
    let clock = 0
    const cache = createViewCache<string[]>(30_000, () => clock)
    cache.set(['stale'])
    cache.invalidate()
    expect(cache.get()).toBeNull()
    expect(cache.isFresh()).toBe(false)
    expect(cache.stamp()).toBe(0)
    // 再写一次照常工作（同一实例可反复失效/重建）
    clock = 5000
    cache.set(['fresh'])
    expect(cache.get()).toEqual(['fresh'])
    expect(cache.stamp()).toBe(5000)
  })

  it('ttl 传 0 时永远算过期（只当"有快照就先用"的兜底）', () => {
    const cache = createViewCache<number[]>(0, () => 10)
    cache.set([1])
    expect(cache.isFresh()).toBe(false)
    expect(cache.get()).toEqual([1])
  })

  it('两份缓存互不干扰（不同视图各存一份）', () => {
    const left = createViewCache<string[]>()
    const right = createViewCache<string[]>()
    left.set(['L'])
    expect(right.get()).toBeNull()
    right.set(['R'])
    left.invalidate()
    expect(right.get()).toEqual(['R'])
  })

  it('sharedViewCache 同名返回同一个实例（切栏重挂后快照还在）', () => {
    __resetSharedViewCaches()
    const first = sharedViewCache<string[]>('unit.same')
    first.set(['kept'])
    // 模拟切栏重挂：视图重新执行 setup，再拿一次同名缓存
    const second = sharedViewCache<string[]>('unit.same')
    expect(second).toBe(first)
    expect(second.get()).toEqual(['kept'])
    expect(second.isFresh()).toBe(true)
    // 不同名字互不干扰
    const other = sharedViewCache<string[]>('unit.other')
    expect(other.get()).toBeNull()
    __resetSharedViewCaches()
  })
})

// ---------------------------------------------------------------------------
// B. fetchPagesConcurrently
// ---------------------------------------------------------------------------

/** 造一页数据：`page` 页给 `n` 条。 */
function pageOf(page: number, n: number, hasMore = true): PageResult<{ id: string; number: string }> {
  return {
    items: Array.from({ length: n }, (_, i) => ({ id: `${page}-${i}`, number: `N${page}${i}` })),
    hasMore,
  }
}

/** 手动控制的 Promise。 */
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: any) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('fetchPagesConcurrently（受控并发翻页）', () => {
  it('并发窗口严格 ≤ 3，且默认从第 1 页顺序合并', async () => {
    let inflight = 0
    let peak = 0
    const fetchPage = vi.fn(async (page: number) => {
      inflight += 1
      peak = Math.max(peak, inflight)
      await new Promise(resolve => setTimeout(resolve, 5))
      inflight -= 1
      return pageOf(page, 2, page < 6)
    })

    const result = await fetchPagesConcurrently(fetchPage, { maxPages: 20 })
    expect(peak).toBeLessThanOrEqual(3)
    expect(peak).toBe(3)                       // 窗口真的用满了（不是退化成串行）
    expect(result.exhausted).toBe(true)
    expect(result.capped).toBe(false)
    expect(result.stopped).toBe(false)
    expect(result.error).toBe('')
    // 顺序严格：第 1 页的两条在最前，站点说没有之后就不再合并新页
    expect(result.items.slice(0, 2).map(x => x.id)).toEqual(['1-0', '1-1'])
    expect(result.items).toHaveLength(result.pages * 2)
    expect(result.pages).toBeGreaterThanOrEqual(6)
  })

  it('乱序返回仍按页码顺序合并，onProgress 逐页推进且始终是连续前缀', async () => {
    const gates = new Map<number, ReturnType<typeof deferred<PageResult<{ id: string; number: string }>>>>()
    for (const page of [1, 2, 3]) gates.set(page, deferred())
    const fetchPage = vi.fn((page: number) => {
      if (!gates.has(page)) gates.set(page, deferred())
      return gates.get(page)!.promise
    })

    const progress: Array<{ page: number; last: string; len: number }> = []
    const task = fetchPagesConcurrently(fetchPage, {
      maxPages: 3,
      onProgress: (items, page) => {
        progress.push({ page, last: items[items.length - 1]?.id || '', len: items.length })
      },
    })

    // 先让第 3 页回来（乱序），再让第 2 页，最后第 1 页
    await Promise.resolve()
    gates.get(3)!.resolve(pageOf(3, 1, false))
    await Promise.resolve()
    await Promise.resolve()
    expect(progress).toEqual([])               // 第 1 页还没回来：一页都不许画

    gates.get(2)!.resolve(pageOf(2, 1, false))
    await Promise.resolve()
    await Promise.resolve()
    expect(progress).toEqual([])               // 仍然缺第 1 页

    gates.get(1)!.resolve(pageOf(1, 1, false))
    const result = await task

    // 一次补齐三页，且顺序是 1 → 2 → 3（不是返回顺序 3 → 2 → 1）
    expect(progress.map(x => x.page)).toEqual([1, 2, 3])
    // 每回调一次就多一页（边抓边显示），且新并进去的那一页总是排在最后
    expect(progress.map(x => x.last)).toEqual(['1-0', '2-0', '3-0'])
    expect(progress.map(x => x.len)).toEqual([1, 2, 3])
    expect(result.items.map(x => x.id)).toEqual(['1-0', '2-0', '3-0'])
  })

  it('遇 hasMore=false 立即停发后续页', async () => {
    const fetchPage = vi.fn(async (page: number) => pageOf(page, 1, page < 2))
    const result = await fetchPagesConcurrently(fetchPage, { maxPages: 20, concurrency: 1 })
    expect(fetchPage).toHaveBeenCalledTimes(2)   // 第 3 页不该被发出去
    expect(result.pages).toBe(2)
    expect(result.exhausted).toBe(true)
    expect(result.items).toHaveLength(2)
  })

  it('站点说没有时，最多只多派发一个窗口内的页', async () => {
    // 并发窗口 3 → 第 1 页说「没有下一页」时，2/3 页已经在飞，收尾后不再发第 4 页
    const fetchPage = vi.fn(async (page: number) => pageOf(page, 1, page < 1))
    const result = await fetchPagesConcurrently(fetchPage, { maxPages: 20 })
    expect(fetchPage.mock.calls.length).toBeLessThanOrEqual(3)
    expect(result.exhausted).toBe(true)
  })

  it('空页视为到底（站点偏移越界时回空页）', async () => {
    const fetchPage = vi.fn(async (page: number) => (page === 2 ? { items: [], hasMore: true } : pageOf(page, 2, true)))
    const result = await fetchPagesConcurrently(fetchPage, { maxPages: 20, concurrency: 1 })
    expect(result.exhausted).toBe(true)
    expect(result.items).toHaveLength(2)
  })

  it('用户取消立即刹车：不再派发新页，已回来的照常合并', async () => {
    let stop = false
    let dispatched = 0
    const fetchPage = vi.fn(async (page: number) => {
      dispatched += 1
      await new Promise(resolve => setTimeout(resolve, 2))
      return pageOf(page, 1, true)
    })
    const task = fetchPagesConcurrently(fetchPage, {
      maxPages: 20,
      concurrency: 1,
      shouldStop: () => stop,
    })
    // 第 1 页一回来就按停止
    await new Promise(resolve => setTimeout(resolve, 5))
    stop = true
    const result = await task
    expect(result.stopped).toBe(true)
    expect(result.capped).toBe(false)
    expect(dispatched).toBeLessThan(20)
    expect(result.items.length).toBe(dispatched)
  })

  it('报错优雅中止：返回已拿到的部分 + 一句原因，不抛异常', async () => {
    const fetchPage = vi.fn(async (page: number) => {
      if (page === 3) throw new Error('站点超时')
      return pageOf(page, 1, true)
    })
    const result = await fetchPagesConcurrently(fetchPage, { maxPages: 20, concurrency: 1 })
    expect(result.error).toBe('站点超时')
    expect(result.stopped).toBe(false)
    expect(result.exhausted).toBe(false)
    expect(result.pages).toBe(2)
    expect(result.items).toHaveLength(2)
  })

  it('接口回 {ok:false} 同样算失败（与抛异常同一条收尾路径）', async () => {
    const fetchPage = vi.fn(async (page: number) =>
      page === 2 ? { ok: false as const, message: '接口返回失败' } : pageOf(page, 1, true),
    )
    const result = await fetchPagesConcurrently(fetchPage, { maxPages: 20, concurrency: 1 })
    expect(result.error).toBe('接口返回失败')
    expect(result.items).toHaveLength(1)
  })

  it('触到 maxPages 上限停下（capped=true，不谎称到底）', async () => {
    const fetchPage = vi.fn(async (page: number) => pageOf(page, 1, true))
    const result = await fetchPagesConcurrently(fetchPage, { maxPages: 4, concurrency: 2 })
    expect(fetchPage).toHaveBeenCalledTimes(4)
    expect(result.pages).toBe(4)
    expect(result.capped).toBe(true)
    expect(result.exhausted).toBe(false)
  })

  it('断点续拉：从 startPage 开始，页码连续', async () => {
    const pages: number[] = []
    const fetchPage = vi.fn(async (page: number) => {
      pages.push(page)
      return pageOf(page, 1, page < 8)
    })
    const result = await fetchPagesConcurrently(fetchPage, { startPage: 6, maxPages: 5, concurrency: 1 })
    expect(pages).toEqual([6, 7, 8])
    expect(result.exhausted).toBe(true)
  })

  it('同一次拉取里按 id|number 去重（翻页期间新增作品会让整体位移）', async () => {
    const fetchPage = vi.fn(async (page: number) =>
      page === 1
        ? { items: [{ id: 'a', number: 'A' }, { id: 'b', number: 'B' }], hasMore: true }
        : { items: [{ id: 'b', number: 'B' }, { id: 'c', number: 'C' }], hasMore: false },
    )
    const result = await fetchPagesConcurrently(fetchPage, { maxPages: 5, concurrency: 1 })
    expect(result.items.map(x => x.id)).toEqual(['a', 'b', 'c'])
  })
})
