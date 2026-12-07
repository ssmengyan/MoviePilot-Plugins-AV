/**
 * FND-012：模块级缓存的作用域、容量上限与「清缓存要清干净」。
 *
 * 三组断言都对着**用户能看到的结果**：
 * 1. 两个 `pluginId` 的缓存互不可见（分身穿台）；
 * 2. 演员页缓存真的跨组件重挂存活（以前写在 `<script setup>` 里，切栏即毁）；
 * 3. 设置台「清理缓存」一次清空全部已登记缓存（以前只清详情与长图）。
 *
 * 另有两条源码守卫：缓存声明不能再回到 `<script setup>` 里；`cleanCache()` 不能再只清一份。
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CACHE_LIMITS,
  __resetCacheRegistry,
  cacheScope,
  clearAllCaches,
  normalizeCacheScope,
  registeredCacheNames,
  scopedKey,
  setBounded,
  setCacheScope,
  unscopedKey,
} from '../src/composables/cacheScope'
import {
  cachedDetail,
  clearDetailCache,
  detailCache,
  longState,
  longStateOf,
  putDetail,
  putLongState,
} from '../src/composables/detailCache'
import { rankCache } from '../src/composables/discoverCache'
import { squareCache, squareTable } from '../src/composables/ptSquareCache'
import {
  __resetSharedViewCaches,
  clearSharedViewCaches,
  sharedViewCache,
} from '../src/composables/viewCache'
import {
  actorPageCache,
  actorRankCache,
  clearActorsCaches,
  putActorPage,
} from '../src/composables/actorsCache'
import {
  NOTICES_SEEN_KEY,
  configureNoticesScope,
  markNoticesSeen,
  seenAt,
} from '../src/composables/noticesSeen'
import { filledThumbs, resetThumbFill } from '../src/components/common/common'
import actorsViewSrc from '../src/components/views/ActorsView.vue?raw'
import consoleSrc from '../src/components/Console.vue?raw'

/** 每个用例从干净的作用域开始（避免上一个用例的写残留）。 */
beforeEach(() => {
  setCacheScope('')
  clearDetailCache()
  rankCache.clear()
  squareCache.clear()
  squareTable.clear()
  clearActorsCaches()
  clearSharedViewCaches()
  resetThumbFill()
})

describe('作用域键', () => {
  it('pluginId 空值归一到 default，键带实例前缀且可无损拆回', () => {
    expect(normalizeCacheScope('')).toBe('default')
    expect(normalizeCacheScope('   ')).toBe('default')
    expect(normalizeCacheScope(' AVHelper_1 ')).toBe('AVHelper_1')

    expect(scopedKey('IPX-001', 'A')).not.toBe(scopedKey('IPX-001', 'B'))
    expect(scopedKey('', 'A')).toBe('')
    expect(unscopedKey(scopedKey('IPX-001', 'A'))).toBe('IPX-001')

    setCacheScope('B')
    expect(cacheScope()).toBe('B')
    expect(scopedKey('IPX-001')).toBe(scopedKey('IPX-001', 'B'))
  })
})

describe('容量上限（setBounded）', () => {
  it('超限淘汰最旧的一条，覆盖写把键挪到最新', () => {
    const map = new Map<string, number>()
    setBounded(map, 'a', 1, 2)
    setBounded(map, 'b', 2, 2)
    setBounded(map, 'a', 10, 2) // 覆盖写 = 变成最新
    setBounded(map, 'c', 3, 2)
    expect([...map.keys()]).toEqual(['a', 'c'])
    expect(map.get('a')).toBe(10)
  })

  it('非法上限按 1 处理，不会把 Map 清成负容量', () => {
    const map = new Map<string, number>()
    setBounded(map, 'a', 1, Number.NaN)
    setBounded(map, 'b', 2, Number.NaN)
    expect(map.size).toBe(1)
    expect(map.get('b')).toBe(2)
  })
})

describe('详情 / 长图缓存按 pluginId 隔离', () => {
  it('A 写的详情与长图在 B 读不到，切回 A 还在', () => {
    setCacheScope('A')
    putDetail('IPX-001', { movie: { number: 'IPX-001', title: 'A 实例的详情' } })
    putLongState('IPX-001', { url: 'https://img.test/a.jpg' })
    expect(cachedDetail('IPX-001')?.data.movie.title).toBe('A 实例的详情')
    expect(longStateOf('IPX-001')?.url).toBe('https://img.test/a.jpg')

    setCacheScope('B')
    expect(cachedDetail('IPX-001')).toBeUndefined()
    expect(longStateOf('IPX-001')).toBeNull()

    setCacheScope('A')
    expect(cachedDetail('IPX-001')?.data.movie.title).toBe('A 实例的详情')
  })

  it('详情缓存有容量上限：两个实例的条目共用一个上限，超了淘汰最旧的', () => {
    setCacheScope('A')
    for (let i = 0; i < CACHE_LIMITS.detail + 5; i += 1) putDetail(`NUM-${i}`, { i })
    expect(detailCache.size).toBe(CACHE_LIMITS.detail)
    expect(cachedDetail('NUM-0')).toBeUndefined() // 最旧的被淘汰
    expect(cachedDetail(`NUM-${CACHE_LIMITS.detail + 4}`)).toBeTruthy()

    setCacheScope('B')
    putDetail('OTHER-1', { other: true })
    expect(detailCache.size).toBe(CACHE_LIMITS.detail) // 不因多一个实例就翻倍
    expect(cachedDetail('OTHER-1')?.data.other).toBe(true)
  })
})

describe('榜单 / PT 广场缓存按 pluginId 隔离', () => {
  it('同一条榜单在两个实例各存一份，过滤键相同也互不可见', () => {
    setCacheScope('A')
    rankCache.set('rank:week:censored', { error: '', data: [{ number: 'A-1' }] })
    squareCache.set('site|all', {
      items: [{ number: 'A-1' }],
      page: 1,
      hasMore: false,
      cachedAt: '',
      error: '',
      site: '',
    })
    squareTable.set('A-1', { number: 'A-1', torrents: [], lib: null, versionSummary: '' })

    setCacheScope('B')
    expect(rankCache.get('rank:week:censored')).toBeUndefined()
    expect(squareCache.get('site|all')).toBeUndefined()
    expect(squareTable.get('A-1')).toBeUndefined()

    setCacheScope('A')
    expect(rankCache.get('rank:week:censored')?.data?.[0]?.number).toBe('A-1')
    expect(squareCache.get('site|all')?.items[0]?.number).toBe('A-1')
    expect(squareTable.get('A-1')?.number).toBe('A-1')
  })

  it('forEach 回传去作用域的业务键（详情抽屉据它遍历同号卡片）', () => {
    setCacheScope('A')
    rankCache.set('rank:week:censored', { error: '', data: [] })
    const seenKeys: string[] = []
    rankCache.forEach((_entry, key) => seenKeys.push(key))
    expect(seenKeys).toEqual(['rank:week:censored'])
  })
})

describe('演员页缓存（FND-012 主角）', () => {
  it('同一实例跨"卸载重挂"仍是同一份缓存，另一个实例读不到', () => {
    const first = actorPageCache('A') // 第一次挂载
    putActorPage('A', 'page:actor:河北彩花', { error: '', data: { movies: [{ number: 'IPX-001' }] } })
    const second = actorPageCache('A') // 切走再切回来
    expect(second).toBe(first)
    expect(second.get('page:actor:河北彩花')?.data.movies).toHaveLength(1)

    const other = actorPageCache('B')
    expect(other).not.toBe(first)
    expect(other.size).toBe(0)
  })

  it('演员榜缓存同一实例是同一个对象（可直接改 data 字段）', () => {
    const rank = actorRankCache('A')
    expect(actorRankCache('A')).toBe(rank)
    rank.data = [{ name: '河北彩花' }]
    expect(actorRankCache('A').data?.[0]?.name).toBe('河北彩花')
    expect(actorRankCache('B').data).toBeNull()
  })

  it('页缓存有上限，最旧的一页被淘汰', () => {
    for (let i = 0; i < CACHE_LIMITS.actorPages + 2; i += 1) {
      putActorPage('A', `page:actor:${i}`, { error: '', data: { page: i } })
    }
    expect(actorPageCache('A').size).toBe(CACHE_LIMITS.actorPages)
    expect(actorPageCache('A').has('page:actor:0')).toBe(false)
  })
})

describe('清缓存一次清干净', () => {
  it('已登记的缓存都真的清空（详情 / 长图 / 榜单 / PT / 演员 / 切栏快照 / 补图）', () => {
    setCacheScope('A')
    putDetail('IPX-001', { movie: { number: 'IPX-001' } })
    putLongState('IPX-001', { url: 'https://img.test/a.jpg' })
    rankCache.set('rank:week:censored', { error: '', data: [] })
    squareCache.set('site|all', { items: [], page: 1, hasMore: false, cachedAt: '', error: '', site: '' })
    squareTable.set('A-1', { number: 'A-1', torrents: [], lib: null, versionSummary: '' })
    putActorPage('A', 'page:actor:X', { error: '', data: {} })
    const view = sharedViewCache<string[]>('library', undefined, 'A')
    view.set(['x'])
    filledThumbs.value = { 'A-1': 'https://img.test/x.jpg' }

    // 这些模块都已 import，清理函数必须在登记表里
    const names = registeredCacheNames()
    for (const name of ['detail', 'rank', 'pt-square', 'actors', 'views', 'thumbs']) {
      expect(names).toContain(name)
    }

    clearAllCaches()

    expect(cachedDetail('IPX-001')).toBeUndefined()
    expect(longState.size).toBe(0)
    expect(rankCache.size).toBe(0)
    expect(squareCache.size).toBe(0)
    expect(squareTable.size).toBe(0)
    expect(actorPageCache('A').size).toBe(0)
    expect(view.get()).toBeNull()
    expect(filledThumbs.value).toEqual({})
  })

})

describe('切栏快照按实例隔离', () => {
  it('同名栏目 + 不同 pluginId 是两份；同实例重取还是同一份；登记表有上限', () => {
    __resetSharedViewCaches()
    const a = sharedViewCache<string[]>('library', undefined, 'A')
    a.set(['A 的库'])
    const b = sharedViewCache<string[]>('library', undefined, 'B')
    expect(b).not.toBe(a)
    expect(b.get()).toBeNull()
    expect(sharedViewCache<string[]>('library', undefined, 'A')).toBe(a)

    for (let i = 0; i < CACHE_LIMITS.views + 2; i += 1) {
      sharedViewCache<string[]>('temp', undefined, `inst-${i}`).set([`v${i}`])
    }
    // 最早的 'A:library' 被挤出登记表 → 再取会给一份新的空缓存
    const recreated = sharedViewCache<string[]>('library', undefined, 'A')
    expect(recreated).not.toBe(a)
    expect(recreated.get()).toBeNull()
  })
})

describe('通知已读位点按实例分键（localStorage）', () => {
  it('有实例 id 时写新键；新键没值时回落到老的全局键', () => {
    const storage = new Map<string, string>()
    storage.set(NOTICES_SEEN_KEY, '2026-01-01 00:00:00')
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    })
    try {
      configureNoticesScope('A')
      expect(seenAt.value).toBe('2026-01-01 00:00:00') // 迁移：旧全局位点仍算已读

      markNoticesSeen([{ time: '2026-02-01 00:00:00' }])
      expect(storage.get(`${NOTICES_SEEN_KEY}.A`)).toBe('2026-02-01 00:00:00')
      expect(storage.get(NOTICES_SEEN_KEY)).toBe('2026-01-01 00:00:00') // 旧键不被改写

      configureNoticesScope('B')
      expect(seenAt.value).toBe('2026-01-01 00:00:00') // B 看不到 A 的位点
    } finally {
      vi.unstubAllGlobals()
      configureNoticesScope('')
    }
  })
})

describe('登记表本身被清掉也不炸（防御：模块还没加载时）', () => {
  it('clearAllCaches 在空登记表上是空操作', () => {
    __resetCacheRegistry()
    expect(() => clearAllCaches()).not.toThrow()
    expect(registeredCacheNames()).toEqual([])
  })
})

describe('源码守卫：缓存不能再回到 setup 里、清缓存不能再只手清一份', () => {
  it('ActorsView 用 actorsCache 的访问器，不再在 <script setup> 顶层 new Map', () => {
    expect(actorsViewSrc).toContain('actorPageCache<ActorPageData>(props.pluginId)')
    expect(actorsViewSrc).toContain('actorRankCache(props.pluginId)')
    expect(actorsViewSrc).not.toContain('const pageCache = reactive(new Map')
    expect(actorsViewSrc).not.toContain('const rankCache: Cached<')
  })

  it('Console 的「清理缓存」走统一全清入口', () => {
    expect(consoleSrc).toContain('clearAllCaches()')
    expect(consoleSrc).toContain('setCacheScope(pluginId.value)')
    expect(consoleSrc).toContain("import { configureNoticesScope, countUnread } from '../composables/noticesSeen'")
  })
})
