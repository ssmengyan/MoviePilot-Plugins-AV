/**
 * 受控并发分页拉取：把"一页一页串行 await"换成"最多 3 页同时在飞"，并保证顺序不乱。
 *
 * 为什么要它：演员作品史的「加载全部」用 `for` 循环逐页 `await`，20 页实测约 34 秒；
 * 每页都是独立的 HTTP 往返，串行等于把 RTT 乘以页数。但也不能一把梭全发出去 ——
 * 站点有速率限制，并发太高会被限流甚至封。所以窗口固定 3（耗时压降约 65%，又不打爆上游）。
 *
 * 三条必须同时成立的性质（都是用户可见的）：
 * 1. **顺序严格不乱**：`onProgress` 收到的永远是"从起始页开始的连续前缀"，
 *    即使第 3 页先回来、第 2 页后回来，也不会把 3 的结果插到 2 前面；
 * 2. **边抓边显示**：每推进一页就回调一次，列表当场变长，不是等全部拉完才画；
 * 3. **随时能刹住**：`hasMore === false`、空页、报错、用户点停止、切走演员 ——
 *    任何一种都立刻停发新页并优雅收尾（已在飞的那几页照常收，不会留悬挂 Promise）。
 *
 * 本模块不碰 Vue、不发请求（`fetchPage` 由调用方给），所以可以纯函数式单测。
 */

/** 一页的通用形状：`items` 是本页数据，`hasMore` 决定还有没有下一页。 */
export interface PageResult<T> {
  items: T[]
  hasMore: boolean
  /** 站点给的总数（可选，调用方自己决定怎么用）。 */
  total?: number
}

/** 失败回执（与成功回执同层，避免调用方为"抛不抛"分两套写法）。 */
export interface PageFailure {
  ok: false
  message?: string
}

/** 拉取一页的函数：`page` 从 `startPage` 开始。抛异常 / 返回 `{ok:false}` 都算失败。 */
export type PageFetcher<T> = (page: number) => Promise<PageResult<T> | PageFailure>

export interface FetchPagesOptions<T> {
  /** 从第几页开始（断点续拉）；默认 1。 */
  startPage?: number
  /** 最多拉多少页（触顶就收工，`capped` 回 true）；默认 20。 */
  maxPages?: number
  /** 同时在飞的页数上限；默认 3。 */
  concurrency?: number
  /**
   * 每推进一页回调一次：`items` 是**到目前为止按页码顺序累积的合并结果**，
   * `page` 是刚并进去的那一页，`pages` 是已完成的页数。
   */
  onProgress?: (items: T[], page: number, pages: number) => void
  /** 去重键（默认按 `id|number`）；同一次拉取里重复的条目只保留第一次出现的。 */
  keyOf?: (item: T) => string
  /** 用户点「停止」/ 切走演员：返回 true 就立刻停发新页（在飞的那几页照常收）。 */
  shouldStop?: () => boolean
}

export interface FetchPagesResult<T> {
  /** 按页码顺序合并去重后的全部条目。 */
  items: T[]
  /** 成功合并了多少页。 */
  pages: number
  /** 站点说没有下一页了（自然到底）。 */
  exhausted: boolean
  /** 触到 `maxPages` 上限停下的。 */
  capped: boolean
  /** 用户 / 调用方主动刹的车。 */
  stopped: boolean
  /** 中途失败时的原因（空串 = 没失败）。 */
  error: string
}

/** 默认去重键：`id|number`（站点翻页期间新增作品会让整体位移，不去重会看到重复卡片）。 */
export function defaultPageKey(item: any): string {
  if (!item || typeof item !== 'object') return String(item ?? '')
  return `${item.id ?? ''}|${item.number ?? ''}`
}

/**
 * 「加载全部」每次进度回调的合并：`base`（点按钮那一刻已经画出来的条目）+ 当次累计数组。
 *
 * `onProgress` 传进来的 `items` 是**从第 1 页到当前页的累计数组**（工具保证顺序、保证每页只
 * 推进一次），所以这里每次都从 `base` 重新合并。去重表**必须是当次局部的 Set**：把它提到回调
 * 外面跨调用复用，第 2 页回调时第 1 页的条目已经全在表里、会被当重复项丢掉 —— 4 页最后只剩
 * 第 4 页（FND-001，用户点「加载全部」静默丢掉 95% 的作品）。
 *
 * :param base: 基准列表（通常是"现在画出来的那一份"，先放它，保证重来时不闪短）
 * :param items: 当次回调收到的累计数组
 * :param keyOf: 去重键（与 `fetchPagesConcurrently` 的 `keyOf` 用同一个函数）
 */
export function mergePageProgress<T>(
  base: readonly T[],
  items: readonly T[],
  keyOf: (item: T) => string,
): T[] {
  const out: T[] = []
  const seen = new Set<string>()
  for (const item of base) {
    const key = keyOf(item)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  for (const item of items) {
    const key = keyOf(item)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  return out
}

/**
 * 并发翻页收尾后 `hasMore` 的落定口径。
 *
 * 只有**站点说没有下一页**（`exhausted`）才是 `false`；触顶（`capped`，还有 1000 部之外的
 * 页没拉）、用户点了停止（`stopped`）、半途失败（`error`）都还有没拉完的页，保留 `true`
 * 才有"再点一次继续"的入口。
 *
 * 为什么不能在 `fetchPage` 里并发直写 `data.hasMore`（老写法）：三页同时在飞，慢的
 * 第 2 页晚于末页返回，会把已经到底的 `false` 覆写回 `true`（FND-001 的第二半）。
 */
export function hasMoreAfterFetch(
  result: Pick<FetchPagesResult<unknown>, 'exhausted'> | null | undefined,
): boolean {
  return !(result && result.exhausted)
}

/** 一个回执是不是失败。 */
function isFailure(value: unknown): value is PageFailure {
  return !!value && typeof value === 'object' && (value as PageFailure).ok === false
}

/**
 * 受控并发拉多页。
 *
 * 实现是一个"窗口 + 顺序闸"：同时最多 `concurrency` 个 `fetchPage` 在飞；
 * 回来的结果先放进 `buffered`，再由 `flush()` 按**页码连续前缀**依次并进 `acc` 并回调
 * —— 这样乱序返回也不会打乱顺序，而 `onProgress` 依然"每页一次、逐页推进"。
 */
export async function fetchPagesConcurrently<T>(
  fetchPage: PageFetcher<T>,
  options: FetchPagesOptions<T> = {},
): Promise<FetchPagesResult<T>> {
  const startPage = Math.max(1, Number(options.startPage) || 1)
  const maxPages = Math.max(1, Number(options.maxPages) || 20)
  const concurrency = Math.max(1, Math.floor(Number(options.concurrency) || 3))
  const lastPage = startPage + maxPages - 1
  const keyOf = options.keyOf || defaultPageKey
  const shouldStop = options.shouldStop || (() => false)

  const acc: T[] = []
  const seen = new Set<string>()
  /** 已拿到但还没轮到并进去的页（乱序返回时先在这儿等着）。 */
  const buffered = new Map<number, T[]>()
  let nextPage = startPage
  let dispatchPage = startPage
  let pages = 0
  let exhausted = false
  let stopped = false
  let error = ''

  /** 把"从 `nextPage` 起的连续前缀"依次并进 `acc` 并回调。 */
  const flush = (): void => {
    while (buffered.has(nextPage)) {
      const items = buffered.get(nextPage) as T[]
      buffered.delete(nextPage)
      pages += 1
      for (const item of items) {
        const key = keyOf(item)
        if (seen.has(key)) continue
        seen.add(key)
        acc.push(item)
      }
      options.onProgress?.(acc.slice(), nextPage, pages)
      nextPage += 1
    }
  }

  /** 还能发新页吗（`capped` 不在这里判：它要等收尾时按页数算）。 */
  const canDispatch = (): boolean => !error && !exhausted && !stopped && dispatchPage <= lastPage

  // 单页在飞的任务：自己负责把结果放进缓冲 / 置标志，绝不抛（异常折成 error）。
  const runPage = async (page: number): Promise<void> => {
    let result: PageResult<T> | PageFailure
    try {
      result = await fetchPage(page)
    } catch (err: any) {
      if (!error) error = String(err?.message || err || '请求失败')
      return
    }
    if (isFailure(result)) {
      if (!error) error = String(result.message || '请求失败')
      return
    }
    const items = Array.isArray(result?.items) ? result.items : []
    if (!items.length) {
      exhausted = true                    // 空页 = 到底了（偏移越界时站点也回空页）
      return
    }
    buffered.set(page, items)
    if (result.hasMore === false) exhausted = true
  }

  const inflight = new Set<Promise<void>>()

  /** 补满并发窗口（严格不超过 `concurrency` 个在飞）。 */
  const fill = (): void => {
    while (inflight.size < concurrency && canDispatch()) {
      const page = dispatchPage
      dispatchPage += 1
      const task: Promise<void> = runPage(page).then(() => {
        inflight.delete(task)
      })
      inflight.add(task)
    }
  }

  fill()
  while (inflight.size) {
    await Promise.race(inflight)
    flush()
    // 用户按了「停止」/ 切走了演员：记一笔就不再发新页（已在飞的照常收）
    if (!error && !exhausted && !stopped && dispatchPage <= lastPage && shouldStop()) {
      stopped = true
    }
    fill()
  }
  flush()

  // 收尾判定：三种"非自然到底"的结束方式互斥（失败 > 用户停止 > 触顶）
  const capped = !error && !stopped && !exhausted && pages >= maxPages

  return {
    items: acc,
    pages,
    exhausted: exhausted && !error && !stopped,
    capped,
    stopped: stopped && !error,
    error,
  }
}
