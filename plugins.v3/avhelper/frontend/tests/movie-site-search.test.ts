/**
 * 「从影片详情直达站点搜索」的前端口径（v1.1.0 阶段四，吸收 PR #3）。
 *
 * 钉住两件事：
 * 1. `siteSearchResultKey()`：编号/站点范围/规则关键字段的**归一与复用键**，
 *    改动任一条件都必须得到不同的键（否则会复用错结果）；
 * 2. `usePluginStore().searchKeyword()`：可选的 `{ actor, thumb }` 上下文透传
 *    （详情跳转用它把演员/封面带进 `POST plugin/tasks/search`），且向后兼容
 *    （不传上下文时请求体里不该出现这两个键）。
 */
import { describe, expect, it, vi } from 'vitest'

import { siteSearchResultKey } from '../src/composables/movieSiteSearch'
import { usePluginStore } from '../src/composables/usePluginStore'
import type { PluginApi } from '../src/composables/usePluginApi'

describe('siteSearchResultKey', () => {
  const rule = { res: '1080p', btMode: 'always', preferPtOverBt: true, minSeeders: 3 }

  it('编号去空白转大写：同一番号得到同一个键', () => {
    expect(siteSearchResultKey('ssis-001', ['a'], rule))
     .toBe(siteSearchResultKey(' SSIS-001 ', ['a'], rule))
  })

  it('站点范围排序、去空项：勾选顺序不影响复用', () => {
    const a = siteSearchResultKey('SSIS-001', ['pt', '  ', 'mtorrent', 'a'], rule)
    const b = siteSearchResultKey('SSIS-001', ['a', 'mtorrent', 'pt'], rule)
    expect(a).toBe(b)
  })

  it('站点范围不同则不复用', () => {
    expect(siteSearchResultKey('SSIS-001', ['pt'], rule))
     .not.toBe(siteSearchResultKey('SSIS-001', ['pt', 'bt'], rule))
  })

  it('非数组站点范围退化成空清单，不抛异常', () => {
    expect(siteSearchResultKey('SSIS-001', null as any, rule))
     .toBe(siteSearchResultKey('SSIS-001', undefined as any, rule))
    expect(siteSearchResultKey('SSIS-001', 'pt' as any, rule))
     .toBe(siteSearchResultKey('SSIS-001', [], rule))
  })

  it('规则关键字段变化则不复用（res / btMode / 开关 / 种子数）', () => {
    const base = siteSearchResultKey('SSIS-001', ['pt'], rule)
    const strict = siteSearchResultKey('SSIS-001', ['pt'], { ...rule, versionFilter: 'uncensored' })
    expect(strict).not.toBe(base)
    expect(siteSearchResultKey('SSIS-001', ['pt'], { ...rule, versionFilter: 'ai' })).not.toBe(strict)
    expect(siteSearchResultKey('SSIS-001', ['pt'], { ...rule, res: '720p' })).not.toBe(base)
    expect(siteSearchResultKey('SSIS-001', ['pt'], { ...rule, btMode: 'fallback' })).not.toBe(base)
    expect(siteSearchResultKey('SSIS-001', ['pt'], { ...rule, preferPtOverBt: false })).not.toBe(base)
    expect(siteSearchResultKey('SSIS-001', ['pt'], { ...rule, minSeeders: 4 })).not.toBe(base)
  })

  it('规则缺键 / 非对象都按缺省值归一，键稳定', () => {
    expect(siteSearchResultKey('SSIS-001', ['pt'], null))
     .toBe(siteSearchResultKey('SSIS-001', ['pt'], undefined as any))
    expect(siteSearchResultKey('SSIS-001', ['pt'], null))
     .toBe(siteSearchResultKey('SSIS-001', ['pt'], {}))
  })

  it('布尔值的宽松归一（字符串 true / 数字）不影响键的等价', () => {
    const asBool = siteSearchResultKey('SSIS-001', ['pt'], { mustCnsub: true })
    expect(siteSearchResultKey('SSIS-001', ['pt'], { mustCnsub: 'true' })).toBe(asBool)
    expect(siteSearchResultKey('SSIS-001', ['pt'], { mustCnsub: 1 })).toBe(asBool)
    expect(siteSearchResultKey('SSIS-001', ['pt'], { mustCnsub: '0' })).not.toBe(asBool)
  })
})

/** 造一个只记 `POST` 请求体的宿主请求器。 */
function makeApi(postResult: unknown = { success: true, task: { number: 'SSIS-001', cands: [] } }) {
  const post = vi.fn(async (_path: string, body: unknown) => postResult)
  const api: PluginApi = {
    get: vi.fn(async () => ({ success: true })) as any,
    post: post as any,
  }
  return { api, post }
}

describe('usePluginStore.searchKeyword 的上下文透传', () => {
  it('透传 actor 与 thumb 到请求体', async () => {
    const { api, post } = makeApi()
    const store = usePluginStore(api)

    const res = await store.searchKeyword('SSIS-001', ['pt', 'bt'], { actor: '三上', thumb: 'http://x/t.jpg' })

    expect(post).toHaveBeenCalledTimes(1)
    const [, body] = post.mock.calls[0] as [string, Record<string, unknown>]
    expect(body).toMatchObject({
      keyword: 'SSIS-001',
      sites: ['pt', 'bt'],
      actor: '三上',
      thumb: 'http://x/t.jpg',
    })
    expect(res.ok).toBe(true)
  })

  it('不传上下文时请求体不含 actor / thumb（向后兼容）', async () => {
    const { api, post } = makeApi()
    const store = usePluginStore(api)

    await store.searchKeyword('SSIS-001', ['pt'])

    const [, body] = post.mock.calls[0] as [string, Record<string, unknown>]
    expect(body).toEqual({ keyword: 'SSIS-001', sites: ['pt'] })
  })

  it('空字符串上下文不进请求体（与后端 `payload.get(...) or ""` 同口径）', async () => {
    const { api, post } = makeApi()
    const store = usePluginStore(api)

    await store.searchKeyword('SSIS-001', ['pt'], { actor: '', thumb: '' })

    const [, body] = post.mock.calls[0] as [string, Record<string, unknown>]
    expect(body).toEqual({ keyword: 'SSIS-001', sites: ['pt'] })
  })

  it('不传站点范围时请求体不带 sites 键', async () => {
    const { api, post } = makeApi()
    const store = usePluginStore(api)

    await store.searchKeyword('SSIS-001')

    const [, body] = post.mock.calls[0] as [string, Record<string, unknown>]
    expect(body).toEqual({ keyword: 'SSIS-001' })
  })

  it('空关键词不发请求，直接回错误', async () => {
    const { api, post } = makeApi()
    const store = usePluginStore(api)

    const res = await store.searchKeyword('   ', ['pt'])
    expect(post).not.toHaveBeenCalled()
    expect(res.ok).toBe(false)
    expect(res.message).toContain('关键词')
  })
})
