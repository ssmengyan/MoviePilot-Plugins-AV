/**
 * 图片加载的分档与受控并发（1.1.7）。
 *
 * 背景：1.1.6 的 `<Thumb>` 有一次 `@error` 就永久锁死（老实现没有第二跳），而 `/img` 把上游
 * **瞬断**也一律回成 `404` —— 于是 JavDB 图床 `tp.mllsh.com` 的 TLS 握手抖动（实测 5 次里
 * 3~4 次、每次只 10~20ms）会变成「这几张预览图永远不加载」。1.1.7 把两件事分开：
 *
 * 1. 后端把错误分档：`429` 限流 / `502` 上游瞬断重试耗尽 / `403` 签名过期 / `404` 真没有；
 * 2. 前端按档位决定「退避再试」还是「立刻放弃」，并且**绝不把失败当成终态锁死**。
 *
 * 本模块只放纯逻辑（可单测、不碰 DOM）：错误分类、退避算式、受控并发队列。
 * `<Thumb>` 只管把状态机接到这些函数上，`DetailDrawer` 只管用队列排队。
 */

/** 单张图的状态。`queued` 只在父组件用 `defer` 排队时出现。 */
export type ThumbState = 'queued' | 'loading' | 'retrying' | 'loaded' | 'failed' | 'expired'

/** 失败后该怎么办：`retry` 退避重试、`expired` 提示刷新页面、`terminal` 直接放弃。 */
export type ImgErrorAction = 'retry' | 'expired' | 'terminal'

/** 单张图的自动重试上限（不含首次请求）。 */
export const IMG_RETRY_MAX = 2

/** 详情抽屉预览图的回源并发：11 张 + 封面 + 头像 + 长图也压在后端 8 槽之下。 */
export const PREVIEW_CONCURRENCY = 3

/** 网络/网关类失败的退避基准（毫秒）：第 1 次、第 2 次。 */
export const IMG_RETRY_BASE_MS = [800, 2000]

/** `429` 的退避基准（毫秒）：与 `Retry-After` 取较大值，再夹进下面的上限。 */
export const IMG_RETRY_429_BASE_MS = [1000, 2500]

/** 退避总量的硬上限：任何情况下 10 秒内必须落地，不能让用户盯着「加载中」干等。 */
export const IMG_RETRY_AFTER_MAX_MS = 10_000

/** 抖动幅度（毫秒）：11 张图同时失败时错开，别把重试排成一次脉冲。 */
const RETRY_JITTER_MS = [400, 800]
/** `429` 分支的抖动幅度（毫秒）。 */
const RETRY_AFTER_JITTER_MS = 400

/** 插件 `/img` 代理地址的两个标记（与后端 `image_url()` / `emby_image_url()` 的写法一致）。 */
const PROXY_URL_MARK = '/img?url='
const PROXY_EMBY_MARK = '/img?emby='

/** 这个地址是不是插件图片代理的 `?url=` 分支。 */
export function isPluginImgUrl(url: string): boolean {
  return String(url || '').includes(PROXY_URL_MARK)
}

/** 这个地址是不是插件图片代理的 `?emby=` 分支（唯一会回 `403` 的分支：签名过期）。 */
export function isEmbyImgUrl(url: string): boolean {
  return String(url || '').includes(PROXY_EMBY_MARK)
}

/** 这个地址是不是插件图片代理（任一分支）。 */
export function isProxyImgUrl(url: string): boolean {
  return isPluginImgUrl(url) || isEmbyImgUrl(url)
}

/**
 * 把 `/img` 的状态码翻成「怎么办」。
 *
 * - `403` → `expired`：只有 `?emby=` 的短期签名会这么回，重试必然还是 403，只会白烧限流额度；
 * - `404` → `terminal`：1.1.7 起后端只把「上游真没有 / 白名单外 / 非法入参」回成 404；
 * - `429` / `5xx` / 读不到状态码（网络中断、超时）→ `retry`：都是瞬态；
 * - 其余 4xx（401/410/451…）与「200 但不是图」→ `terminal`；
 * - 非代理地址（外链直连）不走重试分支 —— 外链只能靠 `<img>` 自己直连，跨域 `fetch` 读不到状态码。
 */
export function classifyImgError(status: number | null, isProxyUrl = true): ImgErrorAction {
  if (!isProxyUrl) return 'terminal'
  if (status === null) return 'retry'
  if (status === 403) return 'expired'
  if (status === 429) return 'retry'
  if (status >= 500 && status <= 599) return 'retry'
  if (status >= 400 && status <= 499) return 'terminal'
  // 2xx 却仍触发 `<img>` 的 error：正文不是能解码的图片，重试无意义
  return 'terminal'
}

/**
 * 解析 `Retry-After`（秒数形态）。认不出 / 缺失 / 负数都返回 `0`（按无头处理）。
 *
 * HTTP-date 形态不解析：插件自己的 `/img` 只发秒数（见 `api_img` 的 429 分支），
 * 多写一条日期分支既没有实测场景，也多一处会被时区搞错的地方。
 */
export function parseRetryAfterMs(header: string | null | undefined): number {
  const text = String(header ?? '').trim()
  if (!text) return 0
  if (!/^\d+(\.\d+)?$/.test(text)) return 0
  const seconds = Number(text)
  if (!Number.isFinite(seconds) || seconds <= 0) return 0
  return Math.round(seconds * 1000)
}

/**
 * 第 `attempt` 次重试（**从 1 起**）该等多久（毫秒）。
 *
 * - 无 `Retry-After`：`[800, 2000]` + 抖动 `[0, 400]` / `[0, 800]`；
 * - 有 `Retry-After`：`max(Retry-After, [1000, 2500])` + 抖动 `[0, 400]`，最终夹在
 *   `[1000, 10_000]` 内 —— 后端说等 30 秒也不等，10 秒后照样重试一次。
 *
 * `rand` 可注入，单测固定成 `() => 0.5` 就能锁死数值。
 */
export function retryDelayMs(attempt: number, retryAfterMs = 0, rand: () => number = Math.random): number {
  const index = Math.min(Math.max(Math.floor(Number(attempt) || 1) - 1, 0), IMG_RETRY_BASE_MS.length - 1)
  const jitter = () => Math.max(0, Math.round(rand() * RETRY_JITTER_MS[index]))
  if (retryAfterMs > 0) {
    const base = Math.max(retryAfterMs, IMG_RETRY_429_BASE_MS[index])
    return Math.min(base + Math.max(0, Math.round(rand() * RETRY_AFTER_JITTER_MS)), IMG_RETRY_AFTER_MAX_MS)
  }
  return IMG_RETRY_BASE_MS[index] + jitter()
}

export interface ImageQueueStats {
  /** 正在加载的张数（拿到槽位、还没 `release()`）。 */
  running: number
  /** 还在排队、没开始的张数。 */
  queued: number
  /** 并发上限。 */
  concurrency: number
}

export interface ImageQueue {
  /** 入队一个「可以开始加载」的任务；有空槽时立即执行。 */
  enqueue(run: () => void): void
  /** 归还一个槽位（那张图进了终态：`loaded` / `failed` / `expired`）。 */
  release(): void
  /** 记下「这个地址本会话已经加载成功过」，重开同一部片直接放行。 */
  markWarm(url: string): void
  /** 这个地址是否已在本会话加载成功过。 */
  isWarm(url: string): boolean
  /** 换片 / 关抽屉 / 卸载：清空排队并让在途的那一代结果作废。 */
  cancelAll(): void
  stats(): ImageQueueStats
}

/**
 * 受控并发队列（默认 3）。
 *
 * 为什么不是「浏览器自己排队」：11 张预览图 + 11 个 `::before` + 封面 + 头像在 HTTP/2 下会
 * 同时开火，后端 `/img` 的全局回源槽只有 8 个（满槽直接 429，不排队），而图床的 TLS 握手
 * 越挤越容易断。这里把「同一时刻只出 3 张」变成前端自己的纪律。
 *
 * 空槽由调用方在**终态**时归还（`release()`），不是靠计时器：`<img>` 必然以 `load` 或
 * `error` 之一结束。`cancelAll()` 会把 `running` 归零 —— 上一代在途任务随后补的 `release()`
 * 遇到 `running === 0` 就跳过，最坏是多放行几张，**不会死锁**。
 */
export function createImageQueue(concurrency = PREVIEW_CONCURRENCY): ImageQueue {
  const limit = Math.max(1, Math.floor(Number(concurrency) || 0) || PREVIEW_CONCURRENCY)
  const warm = new Set<string>()
  const pending: Array<{ gen: number; run: () => void }> = []
  let gen = 0
  let running = 0

  function pump(): void {
    while (running < limit && pending.length) {
      const next = pending.shift() as { gen: number; run: () => void }
      if (next.gen !== gen) continue // 上一代残留：换片 / 关抽屉之后不许再启动
      running += 1
      next.run()
    }
  }

  return {
    enqueue(run: () => void): void {
      pending.push({ gen, run })
      pump()
    },
    release(): void {
      if (running > 0) running -= 1
      pump()
    },
    markWarm(url: string): void {
      const key = String(url || '')
      if (key) warm.add(key)
    },
    isWarm(url: string): boolean {
      return warm.has(String(url || ''))
    },
    cancelAll(): void {
      gen += 1
      pending.length = 0
      running = 0
    },
    stats(): ImageQueueStats {
      return { running, queued: pending.length, concurrency: limit }
    },
  }
}
