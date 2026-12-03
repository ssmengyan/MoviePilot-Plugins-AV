/**
 * 详情抽屉的**种子摘要**：让任意列表点开一部未缓存的影片时，抽屉首帧就有封面与番号。
 *
 * 问题：详情抽屉的骨架原本只从「发现榜单」的模块级缓存里找同一部片（老 `findMovie(number)`）。
 * 从「PT 广场 / 已入库 / 我的演员 / 下载历史 / 搜索弹窗」点开一部没缓存过的片时，
 * 那个缓存里没有它 → 抽屉首帧只剩一个番号，得等 `GET /detail` 回来（实测 1.6~2.3 秒）
 * 才有封面、标题、演员、发行日。
 *
 * 解法：`@open-movie` 的载荷**可选**多带一份 `seed`（卡片上现成的字段），壳把它传给抽屉，
 * 抽屉把它当成"骨架数据"与 `findMovie()` 的结果合并 —— 于是首帧立刻有内容，
 * 详情回来后原地替换。载荷向后兼容：只传 `{number, id}` 照常工作（老行为一字不改）。
 *
 * 本模块只做两件事：定义形状、从卡片里挑字段。不发请求、不碰缓存。
 */

/** 种子摘要：全部字段可选，缺什么就不画什么。 */
export interface DetailSeed {
  /** 番号（展示主键，抽屉标题用它）。 */
  number?: string
  /** javdb 内部 id：带上可省一次「番号 → id」往返。 */
  id?: string
  /** 片名。 */
  title?: string
  /** 封面（大图 / 代理地址）。 */
  cover?: string
  /** 缩略图（列表卡片那张）。 */
  thumb?: string
  /** 演员（单串，后端 `_movie().actor` 的口径）。 */
  actor?: string
  /** 发行日期（`YYYY-MM-DD`）。 */
  date?: string
  /** 已在媒体服务器库中时是对象（详情页据此画「已在库中」那一行）。 */
  lib?: { id?: string; name?: string; path?: string; url?: string } | null
}

/** `@open-movie` 的载荷：`seed` 可选（老调用方只给前两个字段）。 */
export interface OpenMoviePayload {
  number: string
  id?: string
  seed?: Partial<DetailSeed>
}

/** 只取非空字符串（避免把 `undefined` 写进种子后让模板画出空行）。 */
function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim()
}

/**
 * 从一张列表卡片里挑出种子字段（缺字段就是空串，调用方可以放心展开）。
 *
 * 卡片形状在各视图之间是同一份（后端 `_movie()` 的投影），所以这里按字段名读、
 * 不做类型假设 —— 传进来的可能是不带类型的行对象（如台账记录）。
 */
export function seedFromCard(card: any): DetailSeed {
  const row = (card && typeof card === 'object' ? card : {}) as Record<string, any>
  const seed: DetailSeed = {}
  const number = text(row.number)
  if (number) seed.number = number
  const id = text(row.id)
  if (id) seed.id = id
  const title = text(row.title)
  if (title) seed.title = title
  // 封面优先用 `cover`（大图），没有才退回 `thumb`；两者都留着，抽屉自己按需取
  const cover = text(row.cover)
  if (cover) seed.cover = cover
  const thumb = text(row.thumb)
  if (thumb) seed.thumb = thumb
  const actor = text(row.actor)
  if (actor) seed.actor = actor
  const date = text(row.date)
  if (date) seed.date = date
  if (row.lib && typeof row.lib === 'object') seed.lib = row.lib
  return seed
}

/**
 * 合并两份种子：`override` 里**非空**的字段赢，其余保留 `base`。
 *
 * 抽屉用它把"壳传来的种子"与"榜单缓存里找到的卡片"叠在一起 ——
 * 两边各有一半字段时（比如缓存里有演员、壳给了新封面）能拼出更完整的一帧。
 */
export function mergeSeed(
  base: Partial<DetailSeed> | null | undefined,
  override: Partial<DetailSeed> | null | undefined,
): DetailSeed {
  const out: DetailSeed = { ...(base || {}) }
  const next = override || {}
  for (const key of Object.keys(next) as Array<keyof DetailSeed>) {
    const value = next[key]
    if (value === undefined || value === null) continue
    if (typeof value === 'string' && !value.trim()) continue
    // 类型收窄：`lib` 是对象、其余是字符串；运行时值就是那一类，这里只做赋值
    ;(out as Record<string, unknown>)[key] = value
  }
  return out
}
