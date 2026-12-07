/**
 * FND-014：`SearchDialog` 的请求序号保护。
 *
 * 直接对着 `createSearchSession()` 跑受控请求（弹窗本身只做渲染）：
 * 慢查询 A 与快查询 B 乱序返回时，最终结果必须是 B；关闭弹窗（`reset()`）之后
 * 迟到的响应一个字都不许写回来。
 */

import { describe, expect, it, vi } from 'vitest'
import { createSearchSession, normalizeSearchPayload } from '../src/composables/searchSession'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('normalizeSearchPayload', () => {
  it('信封与裸数据都认；过滤非对象行与没有名字的演员', () => {
    const payload = normalizeSearchPayload({
      success: true,
      data: {
        movies: [{ number: 'IPX-001' }, null, 'x'],
        actors: [{ name: '河北彩花', zh: '河北彩花', avatar: 'a' }, { zh: '没有名字' }, { name: '' }],
      },
    })
    expect(payload.movies).toHaveLength(1)
    expect(payload.actors).toEqual([{ name: '河北彩花', zh: '河北彩花', avatar: 'a' }])
  })

  it('业务失败抛出后端那句 message（调用方原样展示）', () => {
    expect(() => normalizeSearchPayload({ success: false, message: '站点限流，请稍后再试' }))
      .toThrowError('站点限流，请稍后再试')
    expect(() => normalizeSearchPayload({ success: false })).toThrowError('搜索失败，请稍后重试')
  })
})

describe('createSearchSession：只认最后一次查询', () => {
  it('慢 A 晚于快 B 返回：结果、关键词、loading 都以 B 为准', async () => {
    const pending: Record<string, ReturnType<typeof deferred<any>>> = {
      A: deferred<any>(),
      B: deferred<any>(),
    }
    const load = vi.fn((keyword: string) => pending[keyword]!.promise)
    const session = createSearchSession({ load })

    const runA = session.run('A')
    expect(session.loading.value).toBe(true)
    const runB = session.run('B')

    pending.B!.resolve({ success: true, movies: [{ number: 'B-001' }], actors: [{ name: 'B 演员' }] })
    await runB
    expect(session.movies.value.map(m => m.number)).toEqual(['B-001'])
    expect(session.actors.value.map(a => a.name)).toEqual(['B 演员'])
    expect(session.keyword.value).toBe('B')
    expect(session.loading.value).toBe(false)

    // A 迟到了：整份丢弃，不能覆盖 B 的结果，也不能把 loading 再拨回 true/false
    pending.A!.resolve({ success: true, movies: [{ number: 'A-001' }], actors: [] })
    await runA
    expect(session.movies.value.map(m => m.number)).toEqual(['B-001'])
    expect(session.keyword.value).toBe('B')
    expect(session.loading.value).toBe(false)
  })

  it('迟到的旧查询报错也不能把新结果打成错误态', async () => {
    const pending: Record<string, ReturnType<typeof deferred<any>>> = {
      A: deferred<any>(),
      B: deferred<any>(),
    }
    const session = createSearchSession({ load: keyword => pending[keyword]!.promise })

    const runA = session.run('A')
    const runB = session.run('B')
    pending.B!.resolve({ success: true, movies: [{ number: 'B-001' }], actors: [] })
    await runB

    pending.A!.reject(new Error('A 超时'))
    await runA
    expect(session.error.value).toBe('')
    expect(session.movies.value.map(m => m.number)).toEqual(['B-001'])
  })

  it('关闭弹窗（reset）作废在飞查询：迟到的结果不会把清空的结果填回来', async () => {
    const slow = deferred<any>()
    const session = createSearchSession({ load: () => slow.promise })
    const running = session.run('IPX-001')
    expect(session.loading.value).toBe(true)

    session.reset()
    expect(session.loading.value).toBe(false)
    expect(session.searched.value).toBe(false)

    slow.resolve({ success: true, movies: [{ number: 'IPX-001' }], actors: [] })
    await running
    expect(session.movies.value).toEqual([])
    expect(session.searched.value).toBe(false)
    expect(session.loading.value).toBe(false)
  })

  it('业务失败进 error 且不改写已有结果；空关键词是空操作', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce({ success: true, movies: [{ number: 'IPX-001' }], actors: [] })
      .mockResolvedValueOnce({ success: false, message: '站点限流' })
    const session = createSearchSession({ load })

    await session.run('IPX-001')
    expect(session.searched.value).toBe(true)
    await session.run('IPX-002')
    expect(session.error.value).toBe('站点限流')
    expect(session.movies.value.map(m => m.number)).toEqual(['IPX-001'])

    await session.run('   ')
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('传输异常交给 describeError（默认取 message）', async () => {
    const session = createSearchSession({
      load: () => Promise.reject({ response: { status: 502 } }),
      describeError: err => `请求失败（HTTP ${(err as any).response.status}）`,
    })
    await session.run('IPX-001')
    expect(session.error.value).toBe('请求失败（HTTP 502）')
    expect(session.loading.value).toBe(false)
  })
})
