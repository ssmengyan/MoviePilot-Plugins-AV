/**
 * 响应信封解包与「失败不清表」（FND-004）。
 *
 * 用户症状：后端回 HTTP 200 + `{success:false, message}`（缺 key、记录不存在…）时，
 * 界面把空数组当成列表 → 整张表被清空、空表写进切栏快照，还弹一句绿色的「已移除记录」；
 * 「忘掉记录」明明同步删了下载台账，切回「本插件下载」还看得见那条记录。
 *
 * 被测的是生产代码：`envelopeRequest.runListRequest()`（`HistoryView` 四条路径都走它）。
 */

import { parse } from '@vue/compiler-sfc'
import { describe, expect, it, vi } from 'vitest'
import { ApiBusinessError, runListRequest, unwrapResult } from '../src/composables/envelopeRequest'
import { parseDownloadList, type DownloadRecord } from '../src/composables/downloadHistory'
import { parseMemoryList } from '../src/composables/filmMemory'
import { errorText } from '../src/composables/usePluginApi'
import { createViewCache } from '../src/composables/viewCache'
import historySrc from '../src/components/views/HistoryView.vue?raw'

/** 台账两行（"表格里已经有内容"）。 */
const ROWS: DownloadRecord[] = [
  { key: 'IPZZ961', number: 'IPZZ-961', title: '第一行' },
  { key: 'SNIS896', number: 'SNIS-896', title: '第二行' },
]

/** 截一个顶层 `function xxx(` / `async function xxx(` 的函数体（到列 0 的 `}` 为止）。 */
function fnBody(src: string, name: string): string {
  const start = src.indexOf(name)
  expect(start, `源码里没找到 ${name}`).toBeGreaterThan(-1)
  const end = src.indexOf('\n}', start)
  return src.slice(start, end + 2)
}

describe('unwrapResult（信封解包）', () => {
  it('success:false 抛 ApiBusinessError，消息就是后端那句', () => {
    expect(() => unwrapResult({ success: false, message: '缺少 key' }))
      .toThrowError(ApiBusinessError)
    try {
      unwrapResult({ success: false, message: '缺少 key' })
    } catch (err: any) {
      expect(err.message).toBe('缺少 key')
      // `errorText()` 是视图显示文案的唯一入口：后端那句必须原样露出来
      expect(errorText(err)).toBe('缺少 key')
    }
  })

  it('套了宿主信封的内层业务失败也认（success:true + data.success:false）', () => {
    expect(() => unwrapResult({ success: true, data: { success: false, message: '记忆里没有 X' } }))
      .toThrowError(/记忆里没有 X/)
  })

  it('成功回执与裸数据原样返回（不改变既有解析口径）', () => {
    expect(unwrapResult({ success: true, items: ROWS })).toEqual({ success: true, items: ROWS })
    expect(unwrapResult({ items: ROWS })).toEqual({ items: ROWS })
    expect(unwrapResult({ success: true, data: { items: ROWS } })).toEqual({ items: ROWS })
  })
})

describe('runListRequest：失败保留旧表、不写快照', () => {
  it('HTTP 200 + success:false：表格不变、快照不变、只得到一句 warning 文案', async () => {
    const state = { items: ROWS.slice(), counts: { total: 2 } as Record<string, number> | null }
    const cache = createViewCache<{ items: DownloadRecord[]; counts: any }>(30_000)
    cache.set({ items: ROWS.slice(), counts: { total: 2 } })
    const before = cache.get()
    const apply = vi.fn((parsed: { items: DownloadRecord[]; counts: any }) => {
      state.items = parsed.items
      state.counts = parsed.counts
    })
    // 视图的写法：`try { await runListRequest(...) } catch { t.warning(...) }`
    const warnings: string[] = []
    let ok = true
    try {
      await runListRequest(
        () => Promise.resolve({ success: false, message: '缺少 key' }),
        { parse: parseDownloadList, apply, cache },
      )
    } catch (err) {
      ok = false
      warnings.push(errorText(err))
    }

    expect(ok).toBe(false)
    expect(apply).not.toHaveBeenCalled()
    expect(state.items).toHaveLength(2)            // ★ 旧表保留
    expect(state.counts).toEqual({ total: 2 })     // ★ 旧计数保留
    expect(cache.get()).toBe(before)               // ★ 快照没被空表覆盖
    expect(warnings).toEqual(['缺少 key'])         // ★ 提示走 warning，且是后端原文
  })

  it('成功才落定：状态与快照一起换成新列表', async () => {
    const state = { items: ROWS.slice(), counts: null as Record<string, number> | null }
    const cache = createViewCache<{ items: DownloadRecord[]; counts: any }>(30_000)
    await runListRequest(
      () => Promise.resolve({ success: true, items: [ROWS[0]], counts: { total: 1 } }),
      {
        parse: parseDownloadList,
        apply: parsed => {
          state.items = parsed.items
          state.counts = parsed.counts
        },
        cache,
        refresh: true,
      },
    )
    expect(state.items).toEqual([ROWS[0]])
    expect(state.counts).toEqual({ total: 1 })
    expect(cache.get()).toEqual({ items: [ROWS[0]], counts: { total: 1 } })
  })

  it('「忘掉记录」成功后下载台账快照必须失效（四个快照里最容易漏的那个）', async () => {
    const downloadsCache = createViewCache<{ items: DownloadRecord[]; counts: any }>(30_000)
    downloadsCache.set({ items: ROWS.slice(), counts: { total: 2 } })
    const memoryItems: any[] = [{ key: 'IPZZ961' }]

    await runListRequest(
      () => Promise.resolve({ success: true, items: [], counts: {}, message: '已忘掉记录' }),
      {
        parse: parseMemoryList,
        apply: parsed => {
          memoryItems.splice(0, memoryItems.length, ...parsed.items)
        },
        cache: null,
        // 与 `HistoryView.forgetMemory()` 同一个写法
        after: () => downloadsCache.invalidate(),
      },
    )
    expect(downloadsCache.get()).toBeNull()
    expect(downloadsCache.isFresh()).toBe(false)
    expect(memoryItems).toEqual([])
  })

  it('失败时 after 不跑（不许把下载台账快照也误清）', async () => {
    const downloadsCache = createViewCache<{ items: DownloadRecord[] }>(30_000)
    downloadsCache.set({ items: ROWS.slice() })
    const after = vi.fn(() => downloadsCache.invalidate())
    const cache = createViewCache<{ items: any[]; counts: any }>(30_000)

    await expect(runListRequest(
      () => Promise.resolve({ success: false, message: '记忆里没有 X 这条记录' }),
      { parse: parseMemoryList, apply: () => {}, cache, refresh: true, after },
    )).rejects.toBeInstanceOf(ApiBusinessError)

    expect(after).not.toHaveBeenCalled()
    expect(downloadsCache.get()).not.toBeNull()
    expect(cache.get()).toBeNull()                 // 记忆快照也没被写
  })
})

describe('HistoryView 四条路径都走统一解包（源码契约）', () => {
  const script = parse(historySrc).descriptor.scriptSetup?.content || ''

  it('load / removeRecord / loadMemory / forgetMemory 复用同一套请求', () => {
    const load = fnBody(script, 'async function load(')
    const remove = fnBody(script, 'async function removeRecord(')
    const loadMemory = fnBody(script, 'async function loadMemory(')
    const forget = fnBody(script, 'async function forgetMemory(')

    expect(load).toContain('runListRequest(() => client.get(ENDPOINT, notify ? { params: { fresh: 1 } } : undefined)')
    expect(remove).toContain('runListRequest(() => client.delete!(ENDPOINT')
    expect(loadMemory).toContain('runMemoryRequest(() => client.get(MEMORY_ENDPOINT))')
    expect(forget).toContain('runMemoryRequest(')
    // 老实现：直接读列表 → 空数组覆盖表格
    expect(script).not.toContain('readList(response)')
    expect(script).not.toContain('unwrap<any>')
  })

  it('成功落定只在 apply* 里（失败时一行都不写）', () => {
    const applyDownloads = fnBody(script, 'function applyDownloads(')
    expect(applyDownloads).toContain('items.value = parsed.items')
    expect(applyDownloads).toContain('serverCounts.value = parsed.counts')
    expect(applyDownloads).toContain('loaded.value = true')
    // 两处赋值都必须出现在函数体内（而不是散落在 try 块里）
    expect(fnBody(script, 'async function load(')).not.toContain('items.value = parsed.items')
    expect(fnBody(script, 'async function removeRecord(')).not.toContain('items.value = parsed.items')
  })

  it('forgetMemory 成功后同时失效下载台账快照', () => {
    const forget = fnBody(script, 'async function forgetMemory(')
    expect(forget).toContain('after: () => downloadsCache.invalidate()')
    expect(forget).toContain('refresh: true')
    // 老实现只失效记忆档
    expect(forget).not.toContain('memoryCache.invalidate()\n    applyMemoryList')
  })

  it('读失败时：有旧表就不换错误页，一行都没有才落进 ErrorState', () => {
    const load = fnBody(script, 'async function load(')
    expect(load).toContain('if (items.value.length)')
    expect(load).toContain('t.warning(`下载历史刷新失败：${message}`)')
    // `error.value = message` 只在 else 分支里（保留旧表时不许把整页换成错误态）
    expect(load.indexOf('error.value = message')).toBeGreaterThan(load.indexOf('} else {'))

    const loadMemory = fnBody(script, 'async function loadMemory(')
    expect(loadMemory).toContain('if (memoryItems.value.length)')
    expect(loadMemory.indexOf('memoryError.value = message'))
      .toBeGreaterThan(loadMemory.indexOf('} else {'))
  })

  it('记忆档的落定也收在一处（GET / DELETE 共用）', () => {
    const runner = fnBody(script, 'async function runMemoryRequest(')
    expect(runner).toContain('parseMemoryList')
    expect(runner).toContain('apply: applyMemoryParsed')
    expect(runner).toContain('cache: memoryCache')
    expect(fnBody(script, 'async function loadMemory(')).not.toContain('memoryItems.value =')
  })
})
