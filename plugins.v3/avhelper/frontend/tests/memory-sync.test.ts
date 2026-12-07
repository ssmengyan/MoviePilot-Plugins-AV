/**
 * FND-013：详情抽屉的状态错位与重复长图探针。
 *
 * 四个可静态验证的点各有一组断言：
 * 1. `seenOverride` 的键统一走 `normKey`（以前写 `movie.number`、读 `props.number`，写法不同就读不到）；
 * 2. 标记 / 忘掉记忆后详情、榜单、PT 广场就地同步，历史与记忆的切栏快照整份作废；
 * 3. 长图探针在同一拍内只放行一次（两个 watch 都会调 `loadLong`）；
 * 4. 失败态保留原链、刷新按钮有 loading、收藏按钮判 `primaryActor`、灯箱带 `no-referrer`。
 */

import { beforeEach, describe, expect, it } from 'vitest'
import { parse } from '@vue/compiler-sfc'
import { createLongProbeGate } from '../src/composables/longProbe'
import { createMemoryOverride, memoryKeyOf } from '../src/composables/memoryOverride'
import {
  HISTORY_DOWNLOADS_CACHE_KEY,
  HISTORY_MEMORY_CACHE_KEY,
  sameNumber,
  syncMemoryAcrossCaches,
} from '../src/composables/memorySync'
import { cachedDetail, clearDetailCache, putDetail } from '../src/composables/detailCache'
import { rankCache } from '../src/composables/discoverCache'
import { squareCache } from '../src/composables/ptSquareCache'
import { clearSharedViewCaches, sharedViewCache } from '../src/composables/viewCache'
import { setCacheScope } from '../src/composables/cacheScope'
import detailDrawerSrc from '../src/components/detail/DetailDrawer.vue?raw'
import lightboxSrc from '../src/components/detail/Lightbox.vue?raw'

beforeEach(() => {
  setCacheScope('')
  clearDetailCache()
  rankCache.clear()
  squareCache.clear()
  clearSharedViewCaches()
})

describe('长图探针同一拍去重', () => {
  it('同一部片同一拍只放行一次，下一拍照常放行', () => {
    const pending: Array<() => void> = []
    const gate = createLongProbeGate(fire => pending.push(fire))

    expect(gate.enter('IPX-001')).toBe(true)
    expect(gate.enter('IPX-001')).toBe(false) // 第二个 watch 的重复触发
    expect(gate.enter('IPX-002')).toBe(true)  // 换片不受影响

    pending.splice(0).forEach(fire => fire())  // 这一拍结束
    expect(gate.enter('IPX-001')).toBe(true)   // 详情真的变了（下一拍）要能重新加载
  })

  it('reset（换片 / 用户点重试）之后同一拍也能重新放行', () => {
    const pending: Array<() => void> = []
    const gate = createLongProbeGate(fire => pending.push(fire))
    expect(gate.enter('IPX-001')).toBe(true)
    gate.reset()
    expect(gate.enter('IPX-001')).toBe(true)
    expect(gate.enter('IPX-001')).toBe(false)
    pending.splice(0).forEach(fire => fire())
  })
})

describe('记忆覆盖表的键归一', () => {
  it('写法不同的同一个番号读写落在同一个键上', () => {
    const override = createMemoryOverride()
    override.apply('ipx-001', { status: 'discarded' })

    expect(override.keyOf('IPX001')).toBe('IPX1')
    expect(override.get('IPX001')?.status).toBe('discarded')
    expect(override.has('IPX-001')).toBe(true)

    override.apply('IPX-00961', null) // 抹数字段前导零：与 IPX-961 同一个键
    expect(override.isForgotten('IPX961')).toBe(true)
    expect(override.get('IPX961')).toBeNull()
  })

  it('没写过的番号是 undefined，不被当成"已忘掉"；空番号不建键', () => {
    const override = createMemoryOverride()
    expect(override.get('SSIS-001')).toBeUndefined()
    expect(override.has('SSIS-001')).toBe(false)
    override.apply('', { status: 'seen' })
    expect(override.values.value).toEqual({})
  })

  it('memoryKeyOf 对纯符号串退回原文，别把键抹没', () => {
    expect(memoryKeyOf('IPX-001')).toBe('IPX1')
    expect(memoryKeyOf('--')).toBe('--')
  })
})

describe('记忆写入的跨缓存同步', () => {
  function seed() {
    setCacheScope('A')
    putDetail('IPX-001', { movie: { number: 'IPX-001', downloaded: true } })
    rankCache.set('rank:week:censored', {
      error: '',
      data: [
        { number: 'IPX-001', downloaded: true },
        { number: 'SSIS-001', downloaded: true },
      ],
    })
    squareCache.set('|all|0|0|0|0|all|', {
      items: [
        { number: 'ipx001', downloaded: true },
        { number: 'SSIS-001', downloaded: true },
      ],
      page: 1,
      hasMore: false,
      cachedAt: '',
      error: '',
      site: '',
    })
    sharedViewCache<string[]>(HISTORY_DOWNLOADS_CACHE_KEY, undefined, 'A').set(['old'])
    sharedViewCache<string[]>(HISTORY_MEMORY_CACHE_KEY, undefined, 'A').set(['old'])
  }

  it('标记不收藏：详情 / 榜单 / PT 广场就地改，历史与记忆快照作废，别的番号不动', () => {
    seed()
    syncMemoryAcrossCaches('IPX-001', { status: 'discarded', date: '2026-12-01' }, 'A')

    expect(cachedDetail('IPX-001')?.data.movie.seen.status).toBe('discarded')
    const rank = rankCache.get('rank:week:censored')?.data || []
    expect(rank[0]?.seen?.status).toBe('discarded')
    expect(rank[1]?.seen).toBeUndefined()

    const page = squareCache.get('|all|0|0|0|0|all|')
    expect(page?.items[0]?.seen?.status).toBe('discarded') // 小写写法也命中
    expect(page?.items[1]?.seen).toBeUndefined()

    expect(sharedViewCache<string[]>(HISTORY_DOWNLOADS_CACHE_KEY, undefined, 'A').get()).toBeNull()
    expect(sharedViewCache<string[]>(HISTORY_MEMORY_CACHE_KEY, undefined, 'A').get()).toBeNull()
  })

  it('忘掉记录：删 seen 并把老载荷的 downloaded 清掉', () => {
    seed()
    syncMemoryAcrossCaches('IPX-001', null, 'A')

    const movie = cachedDetail('IPX-001')?.data.movie
    expect(movie.seen).toBeUndefined()
    expect(movie.downloaded).toBe(false)
    expect(rankCache.get('rank:week:censored')?.data?.[0]?.downloaded).toBe(false)
  })

  it('快照失效按 pluginId 分键：另一个实例的快照不受影响', () => {
    seed()
    sharedViewCache<string[]>(HISTORY_DOWNLOADS_CACHE_KEY, undefined, 'B').set(['B 实例'])
    syncMemoryAcrossCaches('IPX-001', { status: 'seen' }, 'A')
    expect(sharedViewCache<string[]>(HISTORY_DOWNLOADS_CACHE_KEY, undefined, 'B').get()).toEqual(['B 实例'])
  })

  it('sameNumber：连字符 / 大小写 / 前导零都能对上，空串永远不等', () => {
    expect(sameNumber('ipx-001', 'IPX001')).toBe(true)
    expect(sameNumber('IPX-00961', 'IPX-961')).toBe(true)
    expect(sameNumber('IPX-001', 'IPX-002')).toBe(false)
    expect(sameNumber('', '')).toBe(false)
  })
})

describe('源码守卫：详情抽屉与灯箱的四处修正', () => {
  const drawer = parse(detailDrawerSrc).descriptor
  const lightbox = parse(lightboxSrc).descriptor
  const template = (descriptor: typeof drawer): string => descriptor.template?.content || ''
  const script = (descriptor: typeof drawer): string => descriptor.scriptSetup?.content || ''

  it('覆盖表读写都走 memoryOverride（不再直接写 seenOverride[movie.number]）', () => {
    expect(script(drawer)).toContain('createMemoryOverride()')
    expect(script(drawer)).toContain('memoryOverride.apply(')
    expect(drawer.template?.content || '').not.toContain('seenOverride')
  })

  it('长图失败保留原链、刷新按钮有 loading', () => {
    expect(script(drawer)).toContain('longFailedUrl.value = raw')
    expect(template(drawer)).toContain('v-if="longFailedUrl"')
    expect(template(drawer)).toContain(':loading="refreshing"')
    expect(template(drawer)).not.toMatch(/v-if="longSrc" class="avh-longerr__url"/)
  })

  it('收藏按钮判 primaryActor，与 faved / toggleFav 同一口径', () => {
    expect(template(drawer)).toContain('v-if="primaryActor"')
    expect(template(drawer)).not.toContain('v-if="movie.actor"\n                variant="outlined"\n                size="small"\n                :loading="favBusy"')
  })

  it('灯箱外链图片带 referrerpolicy="no-referrer"', () => {
    expect(template(lightbox)).toContain('referrerpolicy="no-referrer"')
  })
})
