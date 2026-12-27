import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearSquareFilters,
  filterKey,
  mergeSquareItems,
  newSquareFilter,
  posterSites,
  rememberSquare,
  ptDownloadState,
  resetPtSubmitted,
  submitPtDownload,
  squareOf,
  type PtSquareCard,
  type PtTorrent,
} from '../src/composables/ptSquareCache'

/** 造一条最小种子：只填测试关心的字段，其余给空值。 */
function torrent(token: string): PtTorrent {
  return {
    token,
    site: '馒头',
    title: `标题-${token}`,
    sub: '',
    spec: '',
    res: '',
    size: '',
    seeders: 0,
    pubdate: '',
    free: false,
    discountLabel: '',
    cnsub: false,
    uncensored: false,
    aiUncensored: false,
    score: 0,
    pass: true,
    pageUrl: '',
  }
}

/** 造一张最小卡片。 */
function card(number: string, tokens: string[]): PtSquareCard {
  return {
    key: number,
    number,
    title: '',
    cover: '',
    thumb: '',
    actor: '',
    actorFavorited: false,
    downloaded: false,
    downloading: false,
    cnsub: false,
    aiUncensored: false,
    res4k: false,
    free: false,
    lib: null,
    upgradeHint: '',
    torrents: tokens.map(token => torrent(token)),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('站点搜索海报墙', () => {
  it('遵守搜索范围和优先顺序，不自动启用范围外的站点', () => {
    const sites = ['A', 'B', 'C']
    expect(posterSites(sites, ['A', 'B'], ['C', 'B', 'B'])).toEqual(['B', 'A'])
    expect(posterSites(sites, [], ['C'])).toEqual(['C', 'A', 'B'])
    expect(posterSites(sites, ['失效站点'], ['A'])).toEqual([])
  })

  it('清除筛选保留演员与站点，广场与站点搜索的选项独立', () => {
    const browse = newSquareFilter()
    const search = newSquareFilter()
    search.keyword = '山野'
    search.site = '站点 A'
    search.kind = 'uncensored'
    search.ai = search.cnsub = search.res4k = search.free = true
    search.libFilter = 'fresh'
    clearSquareFilters(search)
    expect(filterKey(search)).toBe('站点 A|all|0|0|0|0|all|%E5%B1%B1%E9%87%8E')
    expect(filterKey(browse)).toBe('|all|0|0|0|0|all|')
  })
})

describe('filterKey：筛选键的顺序与稳定性', () => {
  it('键顺序固定为「站点 → 分类 → AI破解 → 中字 → 4K → 免费 → 库状态 → 关键词」', () => {
    const key = filterKey({
      site: '馒头',
      kind: 'censored',
      ai: true,
      cnsub: false,
      res4k: true,
      free: false,
      libFilter: 'unowned',
      keyword: '三上',
    })
    expect(key).toBe('馒头|censored|1|0|1|0|unowned|%E4%B8%89%E4%B8%8A')
  })

  it('同一组筛选换书写顺序得到同一个键', () => {
    const first = filterKey({
      site: '馒头',
      kind: 'uncensored',
      ai: false,
      cnsub: true,
      res4k: false,
      free: true,
      libFilter: 'owned',
      keyword: 'SNIS',
    })
    const second = filterKey({
      keyword: 'SNIS',
      libFilter: 'owned',
      free: true,
      res4k: false,
      cnsub: true,
      ai: false,
      kind: 'uncensored',
      site: '馒头',
    })
    expect(second).toBe(first)
    expect(first).toBe('馒头|uncensored|0|1|0|1|owned|SNIS')
  })

  it('任一筛选位不同则键不同', () => {
    const base = {
      site: '馒头',
      kind: 'all',
      ai: false,
      cnsub: false,
      res4k: false,
      free: false,
      libFilter: 'all',
      keyword: '',
    } as const
    const keys = [
      filterKey({ ...base, site: 'Rousi' }),
      filterKey({ ...base, kind: 'censored' }),
      filterKey({ ...base, ai: true }),
      filterKey({ ...base, cnsub: true }),
      filterKey({ ...base, res4k: true }),
      filterKey({ ...base, free: true }),
      filterKey({ ...base, libFilter: 'unowned' }),
      filterKey({ ...base, keyword: '三上' }),
    ]
    expect(new Set([filterKey(base), ...keys]).size).toBe(keys.length + 1)
  })

  it('分类与库状态的非法值、站点与关键词的首尾空白都归一', () => {
    expect(
      filterKey({
        site: ' 馒头 ',
        kind: 'unsupported' as any,
        libFilter: 'unknown' as any,
        keyword: ' SNIS ',
      }),
    ).toBe('馒头|all|0|0|0|0|all|SNIS')
    expect(filterKey(null)).toBe('|all|0|0|0|0|all|')
  })
})

describe('PT 直下保留已有版本', () => {
  it('同一票据跨入口只提交一次，刷新保留在途状态，其他版本独立', async () => {
    const api = { get: vi.fn(), post: vi.fn().mockResolvedValue({ success: true, data: { ok: true } }) }
    const first = submitPtDownload(api, 'pt_first')
    resetPtSubmitted()
    expect(ptDownloadState('pt_first')).toBe('busy')
    const duplicate = submitPtDownload(api, 'pt_first')
    expect((await first).ok).toBe(true)
    expect((await duplicate).ok).toBe(false)
    expect(ptDownloadState('pt_first')).toBe('done')
    expect((await submitPtDownload(api, 'pt_first')).ok).toBe(false)
    expect((await submitPtDownload(api, 'pt_second')).ok).toBe(true)
    expect(api.post).toHaveBeenCalledTimes(2)
    resetPtSubmitted()
    expect(ptDownloadState('pt_first')).toBeUndefined()
  })

  it('空响应和断线不标成功，明确失败保留具体原因', async () => {
    const api = { get: vi.fn(), post: vi.fn()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({ success: false, message: '票据过期', data: { ok: true } }) }
    for (const reason of ['核对下载器', '核对下载器', '票据过期']) {
      const result = await submitPtDownload(api, 'pt_retry')
      expect(result.ok).toBe(false)
      expect(result.message).toContain(reason)
      expect(ptDownloadState('pt_retry')).toBeUndefined()
    }
  })

  it('浏览器存在历史 replace 偏好时仍然提交合并保留，并绑定选定票据', async () => {
    vi.stubGlobal('localStorage', { getItem: () => 'replace' })
    const api = { get: vi.fn(), post: vi.fn().mockResolvedValue({ success: true, ok: true }) }
    const result = await submitPtDownload(api, 'pt_selected', 'merge', { category: 'video' })
    expect(result.ok).toBe(true)
    expect(api.post).toHaveBeenCalledWith('plugin/pt-square/download', {
      token: 'pt_selected', washMode: 'merge', category: 'video',
    })
  })
})

describe('现货快照：rememberSquare / squareOf', () => {
  it('未登记的番号返回 null', () => {
    expect(squareOf('SNIS-896')).toBeNull()
    expect(squareOf('')).toBeNull()
    expect(squareOf(null)).toBeNull()
  })

  it('登记后可读回种子与库内版本，重复登记覆盖旧值', () => {
    rememberSquare('SNIS-896', { torrents: [torrent('pt_a')], lib: null, versionSummary: '' })
    const first = squareOf('SNIS-896')
    expect(first?.number).toBe('SNIS-896')
    expect(first?.torrents.map(item => item.token)).toEqual(['pt_a'])
    expect(first?.lib).toBeNull()
    expect(first?.versionSummary).toBe('')

    rememberSquare('SNIS-896', {
      torrents: [],
      lib: { id: '12598', versionSummary: '1080P · 中字' },
    })
    const second = squareOf('SNIS-896')
    expect(second?.torrents).toEqual([])
    expect(second?.lib?.id).toBe('12598')
    // 未显式给 versionSummary 时取库内摘要
    expect(second?.versionSummary).toBe('1080P · 中字')
  })

  it('空白番号不写入', () => {
    rememberSquare('   ', { torrents: [torrent('pt_x')] })
    expect(squareOf('')).toBeNull()
  })
})

describe('翻页合并：同番号并入种子，不产生重复卡片', () => {
  it('旧接口的并集标签和升级文案不能覆盖首条资源', () => {
    const old = card('TEST-001', ['a', 'b'])
    old.lib = { id: '1' }
    old.upgradeHint = '升级 4K·AI破解'
    old.aiUncensored = old.res4k = true
    old.torrents![0]!.aiUncensored = true
    old.torrents![1]!.res = '2160p'
    const [item] = mergeSquareItems([], [old])
    expect(item).toMatchObject({ aiUncensored: true, res4k: false, upgradeHint: '版本待核实' })
    expect(old.res4k).toBe(true)
  })

  it('跨页保留首条的标题、规格与对比结果，新增资源保留自己的结论', () => {
    const a = card('TEST-001', ['a'])
    const b = card('TEST-001', ['b'])
    a.title = '第一页'
    b.title = '第二页'
    a.lib = b.lib = { id: '1', versionSummary: '1080P · AI破解' }
    Object.assign(a.torrents![0]!, { aiUncensored: true, comparison: {kind: 'same', label: '已有同规版'} })
    Object.assign(b.torrents![0]!, { res: '2160p', free: true, comparison: {kind: 'better', label: '升级 4K'} })
    const [item] = mergeSquareItems([a], [b])
    expect(item).toMatchObject({ title: '第一页', aiUncensored: true, res4k: false, free: false, upgradeHint: '已有同规版' })
    expect(item?.torrents?.[1]?.comparison?.label).toBe('升级 4K')
  })

  it('按番号合并、按票据去重，新番号追加到末尾', () => {
    const merged = mergeSquareItems(
      [card('SNIS-896', ['pt_a']), card('ABP-123', ['pt_b'])],
      [card('SNIS-896', ['pt_c', 'pt_a']), card('SSIS-001', ['pt_d'])],
    )
    expect(merged.map(item => item.number)).toEqual(['SNIS-896', 'ABP-123', 'SSIS-001'])
    expect(merged[0]?.torrents?.map(item => item.token)).toEqual(['pt_a', 'pt_c'])
    expect(merged[1]?.torrents?.map(item => item.token)).toEqual(['pt_b'])
  })

  it('新页缺少封面时保留已有封面', () => {
    const previous = { ...card('SNIS-896', ['pt_a']), cover: 'cover-a' }
    const incoming = { ...card('SNIS-896', ['pt_b']), cover: '' }
    const merged = mergeSquareItems([previous], [incoming])
    expect(merged).toHaveLength(1)
    expect(merged[0]?.cover).toBe('cover-a')
    expect(merged[0]?.torrents?.map(item => item.token)).toEqual(['pt_a', 'pt_b'])
  })
})
