/**
 * 影片记忆写入后的**跨缓存同步**（FND-013）。
 *
 * 详情抽屉标记「已看过 / 不收藏」或「忘掉记录」之后只就地改覆盖表，不重拉详情。
 * 但同一个番号还会出现在别的栏里：发现榜单、PT 广场卡片、下载台账、记忆页。
 * 以前只同步了 `detailCache` 与 `rankCache`，于是：
 * - PT 广场卡片继续画「⊘不收藏」，直到整页重抓；
 * - 下载历史 / 全部记忆足迹的切栏快照（`sharedViewCache`）还是写入前的旧行。
 *
 * 这个模块是那一次写的唯一落点：详情、榜单、PT 广场**就地改字段**（列表还热着，不清空
 * 用户正在看的墙），历史与记忆的切栏快照**整份作废**（那两页的派生字段多，重读一次最稳）。
 */

import { cachedDetail } from './detailCache'
import { rankCache } from './discoverCache'
import { squareCache } from './ptSquareCache'
import { sharedViewCache } from './viewCache'
import { normKey } from './downloadHistory'
import type { SeenInfo } from './filmMemory'

/** 下载历史的切栏快照键（`HistoryView.vue` 与这里必须是同一个）。 */
export const HISTORY_DOWNLOADS_CACHE_KEY = 'history.downloads'
/** 「全部记忆足迹」的切栏快照键。 */
export const HISTORY_MEMORY_CACHE_KEY = 'history.memory'

/** 两个番号写法是否指同一部（`ipx-001` / `IPX001` / `IPX00961` 归一后相等）。 */
export function sameNumber(left: unknown, right: unknown): boolean {
  const a = normKey(left)
  const b = normKey(right)
  return !!a && a === b
}

/** 把 `seen` 写进一个卡片对象（`seen=null` = 忘掉：删 `seen`、顺手清掉老载荷的 `downloaded`）。 */
function applySeen(target: Record<string, any>, seen: SeenInfo | null): void {
  if (seen) target.seen = seen
  else {
    delete target.seen
    target.downloaded = false
  }
}

/**
 * 把一次记忆写入同步到全部相关缓存。
 *
 * :param number: 后端回执里那个番号（原始写法即可，比对走 `normKey`）
 * :param seen: 新的投影；`null` = 已忘掉记录
 * :param pluginId: 当前实例 id（切栏快照按实例分键）
 */
export function syncMemoryAcrossCaches(
  number: unknown,
  seen: SeenInfo | null,
  pluginId = '',
): void {
  const key = String(number ?? '').trim()
  if (!key) return

  // ① 详情缓存（抽屉关闭重开直接读它）
  const entry = cachedDetail(key)
  const movie = entry && entry.data ? entry.data.movie : null
  if (movie && typeof movie === 'object') applySeen(movie, seen)

  // ② 发现榜单（按周期 × 分类分组的卡片）
  rankCache.forEach(item => {
    const list = item && Array.isArray(item.data) ? item.data : []
    list.forEach(card => {
      if (card && typeof card === 'object' && sameNumber((card as any).number, key)) {
        applySeen(card as Record<string, any>, seen)
      }
    })
  })

  // ③ PT 广场（按筛选键分组的页面；卡片与详情抽屉的现货块是同一份业务对象）
  squareCache.forEach(page => {
    const list = page && Array.isArray(page.items) ? page.items : []
    list.forEach(card => {
      if (card && typeof card === 'object') {
        const target = (card.number || card.key) as unknown
        if (sameNumber(target, key)) applySeen(card as Record<string, any>, seen)
      }
    })
  })

  // ④ 下载历史 / 全部记忆足迹：整份快照作废，切回那一栏时重读（派生字段多，不逐条补）
  sharedViewCache(HISTORY_DOWNLOADS_CACHE_KEY, undefined, pluginId).invalidate()
  sharedViewCache(HISTORY_MEMORY_CACHE_KEY, undefined, pluginId).invalidate()
}
