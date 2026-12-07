/**
 * FND-003：`/bootstrap` 轮询也要过 `LatestGate`，写操作发起时作废在飞的读取。
 *
 * 复刻的是壳（`Console.vue`）的做法：`useRuntimeInfo(api, store.gate)` + `watch(bootstrap) → store.hydrate`。
 * 断言的是用户能看到的结果：在飞的旧快照落地时，**store 仍是写后的状态**（刚收藏的演员不消失、
 * 刚退订的订阅不回来），而写操作之后**新发起**的轮询照样能更新界面（闸门不是永久关闭）。
 */
import { describe, expect, it, vi } from 'vitest'
import { nextTick, watch } from 'vue'

import { usePluginStore, type PluginStore } from '../src/composables/usePluginStore'
import { useRuntimeInfo } from '../src/composables/useRuntimeInfo'
import type { PluginApi } from '../src/composables/usePluginApi'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** 所有写端点都成功的最小请求器（各动作的载荷形状按后端回执给）。 */
function writeApi(): PluginApi {
  return {
    get: vi.fn(async () => ({ success: true })) as any,
    post: vi.fn(async (url: string) => {
      if (url === 'plugin/favs') return { success: true, message: '已收藏' }
      if (url === 'plugin/subs') return { success: true, subs: [{ id: 7, name: 'SSIS-001' }], message: '已订阅' }
      if (url === 'plugin/check') return { success: true, message: '检查完成' }
      if (url === 'plugin/aliases') return { success: true, aliases: { 演员: '备注' } }
      if (url === 'plugin/tasks/acquire') return { success: true, task: { id: 't9', number: 'SSIS-001', state: 'pushed' } }
      if (url === 'plugin/rule') return { success: true, rule: { res: '1080p' } }
      return { success: true }
    }) as any,
    delete: vi.fn(async (url: string) => {
      if (url === 'plugin/favs') return { success: true, message: '已取消收藏' }
      if (url === 'plugin/subs') return { success: true, message: '已取消订阅' }
      if (url === 'plugin/notices') return { success: true, notices: [] }
      return { success: true }
    }) as any,
  }
}

/** 壳的接线：轮询结果一变就 hydrate（`Console.vue` 的那段 watch）。 */
function wireShell(store: PluginStore, runtime: ReturnType<typeof useRuntimeInfo>) {
  const hydrated: unknown[] = []
  watch(
    runtime.data,
    (payload) => {
      if (!payload) return
      hydrated.push(payload)
      void store.hydrate(payload)
    },
    { immediate: true },
  )
  return hydrated
}

describe('FND-003：写操作之后，迟到的 /bootstrap 不得回滚 store', () => {
  it('延迟轮询在飞时收藏演员：旧快照落地后 store 仍是写后状态', async () => {
    const boot = deferred<any>()
    const base = writeApi()
    const api: PluginApi = {
      get: vi.fn((url: string) =>
        url === 'plugin/bootstrap' ? boot.promise : Promise.resolve({ success: true }),
      ) as any,
      post: base.post,
      delete: base.delete,
    }
    const store = usePluginStore(api)
    await store.hydrate({ favs: [], subs: [{ id: 1, name: 'OLD-001' }] })

    const runtime = useRuntimeInfo(api, store.gate)
    const hydrated = wireShell(store, runtime)

    // 轮询在飞 → 用户收藏了一个演员（写操作）
    const polling = runtime.refresh(false)
    await store.addFav('新演员')
    expect(store.favs.value.map(item => item.name)).toEqual(['新演员'])

    // 旧快照（写之前的服务端状态）现在才回来：整份丢弃
    boot.resolve({
      success: true,
      data: { rev: 'r0', favs: [], subs: [{ id: 1, name: 'OLD-001' }], tasks: [], queue: [] },
    })
    await polling
    await nextTick()

    expect(hydrated).toHaveLength(0)
    expect(runtime.data.value).toBeNull()
    expect(store.favs.value.map(item => item.name)).toEqual(['新演员'])
  })

  it('写操作之后新发起的轮询仍能落地（闸门不会永久关闭）', async () => {
    const boot = deferred<any>()
    const base = writeApi()
    let round = 0
    const api: PluginApi = {
      get: vi.fn((url: string) => {
        if (url !== 'plugin/bootstrap') return Promise.resolve({ success: true })
        round += 1
        if (round === 1) return boot.promise
        return Promise.resolve({
          success: true,
          data: { rev: 'r2', favs: [{ name: '新演员' }, { name: '另一个演员' }], subs: [], tasks: [], queue: [] },
        })
      }) as any,
      post: base.post,
      delete: base.delete,
    }
    const store = usePluginStore(api)
    await store.hydrate({ favs: [] })

    const runtime = useRuntimeInfo(api, store.gate)
    wireShell(store, runtime)

    const polling = runtime.refresh(false)
    await store.addFav('新演员')
    boot.resolve({ success: true, data: { rev: 'r0', favs: [] } })
    await polling
    expect(runtime.data.value).toBeNull()

    // 动作之后**新发起**的那一次：票据最新，正常落地并 hydrate
    await runtime.refresh(false)
    await nextTick()
    expect(runtime.data.value).toEqual(expect.objectContaining({ rev: 'r2' }))
    expect(store.favs.value.map(item => item.name)).toEqual(['新演员', '另一个演员'])
  })
})

describe('FND-003：全部写操作发起前作废在飞票据', () => {
  const cases: Array<[string, (store: PluginStore) => Promise<unknown>]> = [
    ['subscribeAndSearch', store => store.subscribeAndSearch('SSIS-001')],
    ['unsubscribe', store => store.unsubscribe(7)],
    ['addFav', store => store.addFav('演员')],
    ['delFav', store => store.delFav('演员')],
    ['setAlias', store => store.setAlias('演员', '备注')],
    ['subscribeNumber', store => store.subscribeNumber('SSIS-001')],
    ['acquireMovie', store => store.acquireMovie('SSIS-001')],
    ['saveRule', store => store.saveRule({ res: '1080p' } as any)],
    ['clearNotices', store => store.clearNotices()],
  ]

  for (const [name, run] of cases) {
    it(`${name} 让在飞票据过期，但之后的新票据仍有效`, async () => {
      const store = usePluginStore(writeApi())
      const inflight = store.gate.start()
      await run(store)
      expect(store.gate.accept(inflight)).toBe(false)
      const fresh = store.gate.start()
      expect(store.gate.accept(fresh)).toBe(true)
    })
  }
})
