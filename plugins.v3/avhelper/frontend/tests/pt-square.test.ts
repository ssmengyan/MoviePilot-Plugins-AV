import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  WASH_MODE_KEY,
  filterKey,
  loadWashMode,
  mergeSquareItems,
  rememberSquare,
  saveWashMode,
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

describe('洗版方式记忆：默认值与非法值回落', () => {
  it('无记录时为 merge，写入 replace 后可读回', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value)
      },
      removeItem: (key: string) => {
        store.delete(key)
      },
    })
    expect(loadWashMode()).toBe('merge')
    saveWashMode('replace')
    expect(store.get(WASH_MODE_KEY)).toBe('replace')
    expect(loadWashMode()).toBe('replace')
  })

  it('存储里的非法值回落到 merge', () => {
    const store = new Map<string, string>([[WASH_MODE_KEY, 'replace-old']])
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value)
      },
    })
    expect(loadWashMode()).toBe('merge')
    // 写入非法值同样归一：记忆里不会留下第三个取值
    saveWashMode('删除旧版' as any)
    expect(store.get(WASH_MODE_KEY)).toBe('merge')
  })

  it('本地存储不可用（抛错）时读为 merge、写入不抛错', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    })
    expect(loadWashMode()).toBe('merge')
    expect(saveWashMode('replace')).toBeUndefined()
    expect(loadWashMode()).toBe('merge')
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
