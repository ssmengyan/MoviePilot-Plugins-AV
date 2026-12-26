import { afterEach, expect, it } from 'vitest'
import { acceptRank, rankCache } from '../src/composables/discoverCache'
import { cachedDetail, clearDetailCache, putDetail, putDetailError } from '../src/composables/detailCache'

const key = 'rank:week:censored'
afterEach(() => { rankCache.clear(); clearDetailCache() })

it('补全期间较快复查，详情更新后只失效变更的条目', () => {
  acceptRank(key, [{ number: 'A', detailAt: 0 }, { number: 'B', detailAt: 2 }], false)
  const first = rankCache.get(key)?.recheckAt || 0
  putDetailError('A', '超时')
  putDetail('B', { movie: { actor: '乙' } })
  acceptRank(key, [{ number: 'A', actor: '甲', detailAt: 3 }, { number: 'B', detailAt: 2 }], true)
  expect(rankCache.get(key)?.stale).toBe(true)
  expect(rankCache.get(key)?.recheckAt).toBeGreaterThan(first)
  expect(cachedDetail('A')).toBeUndefined()
  expect(cachedDetail('B')?.data.movie.actor).toBe('乙')
  acceptRank(key, [{ number: 'B', detailAt: 4 }], false)
  expect(cachedDetail('B')).toBeUndefined()
})
