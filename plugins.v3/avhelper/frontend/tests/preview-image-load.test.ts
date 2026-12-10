/**
 * 1.1.7：详情抽屉预览图的四态状态机、错误分档、退避算式与并发 3 队列。
 *
 * 故障背景：1.1.6 里 `<Thumb>` 一次 `@error` 就永久锁死，而 `/img` 把图床瞬断也一律回成
 * `404` —— 于是 `tp.mllsh.com` 的 TLS 握手抖动（实测 5 次里 3~4 次，每次只 10~20ms）变成了
 * 「这几张预览图永远不加载」，而竖图格子里还永久盖着一层自己的放大模糊版。
 *
 * 本文件锁三样东西：
 * 1. `imageLoadPolicy` 的纯逻辑（分类矩阵、退避数值、队列并发/取消/预热）；
 * 2. 三个 SFC 的**结构性行为**（源码守卫）—— 本工程没有 `@vue/test-utils` / `jsdom`，
 *    组件的行为契约只能盯源码里的关键写法；
 * 3. 「后端分档 → 前端分流」的口径一致：`403` 不重试、`404` 不重试、`429`/`5xx` 重试。
 */
import { describe, expect, it } from 'vitest'
import { parse } from '@vue/compiler-sfc'

import {
  IMG_RETRY_AFTER_MAX_MS,
  IMG_RETRY_MAX,
  PREVIEW_CONCURRENCY,
  classifyImgError,
  createImageQueue,
  isEmbyImgUrl,
  isPluginImgUrl,
  isProxyImgUrl,
  parseRetryAfterMs,
  retryDelayMs,
} from '../src/composables/imageLoadPolicy'
import thumbSrc from '../src/components/common/Thumb.vue?raw'
import detailDrawerSrc from '../src/components/detail/DetailDrawer.vue?raw'
import lightboxSrc from '../src/components/detail/Lightbox.vue?raw'

function sfc(src: string) {
  const descriptor = parse(src).descriptor
  return {
    script: (descriptor.scriptSetup?.content || '') + (descriptor.script?.content || ''),
    template: descriptor.template?.content || '',
    style: (descriptor.styles || []).map(block => block.content).join('\n'),
  }
}

const thumb = sfc(thumbSrc)
const drawer = sfc(detailDrawerSrc)
const lightbox = sfc(lightboxSrc)

describe('classifyImgError：把 `/img` 的状态码翻成「怎么办」', () => {
  it('403（?emby= 签名过期）→ expired，绝不自动重试', () => {
    expect(classifyImgError(403, true)).toBe('expired')
  })

  it('404（上游真没有 / 白名单外）→ terminal，不白重试', () => {
    expect(classifyImgError(404, true)).toBe('terminal')
    expect(classifyImgError(410, true)).toBe('terminal')
  })

  it('429 / 5xx / 读不到状态码（网络中断、超时）→ retry', () => {
    for (const status of [429, 500, 502, 503, 504, 599]) {
      expect(classifyImgError(status, true), String(status)).toBe('retry')
    }
    expect(classifyImgError(null, true)).toBe('retry')
  })

  it('2xx 却仍触发 <img> 的 error（正文不是图）→ terminal', () => {
    expect(classifyImgError(200, true)).toBe('terminal')
    expect(classifyImgError(206, true)).toBe('terminal')
  })

  it('外链直连地址不走代理重试分支（跨域 fetch 读不到状态码）', () => {
    for (const status of [null, 429, 502, 404]) {
      expect(classifyImgError(status, false), String(status)).toBe('terminal')
    }
  })
})

describe('parseRetryAfterMs：只认秒数形态', () => {
  it('数字秒 → 毫秒', () => {
    expect(parseRetryAfterMs('3')).toBe(3000)
    expect(parseRetryAfterMs(' 1 ')).toBe(1000)
    expect(parseRetryAfterMs('0.5')).toBe(500)
  })

  it('缺失 / 空串 / 乱码 / 负数 / HTTP-date 一律按无头处理', () => {
    expect(parseRetryAfterMs(null)).toBe(0)
    expect(parseRetryAfterMs(undefined)).toBe(0)
    expect(parseRetryAfterMs('')).toBe(0)
    expect(parseRetryAfterMs('soon')).toBe(0)
    expect(parseRetryAfterMs('-2')).toBe(0)
    expect(parseRetryAfterMs('Wed, 21 Oct 2026 07:28:00 GMT')).toBe(0)
  })
})

describe('retryDelayMs：指数退避 + jitter，尊重 Retry-After', () => {
  /** 固定随机源：jitter 取半档，数值可写死。 */
  const half = () => 0.5

  it('没有 Retry-After 时第 1 次 800+200、第 2 次 2000+400（随 attempt 递增）', () => {
    expect(retryDelayMs(1, 0, half)).toBe(1000)
    expect(retryDelayMs(2, 0, half)).toBe(2400)
    expect(retryDelayMs(2, 0, half)).toBeGreaterThan(retryDelayMs(1, 0, half))
  })

  it('jitter 在区间内（0 与 1 是两端）', () => {
    expect(retryDelayMs(1, 0, () => 0)).toBe(800)
    expect(retryDelayMs(1, 0, () => 1)).toBe(1200)
    expect(retryDelayMs(2, 0, () => 0)).toBe(2000)
    expect(retryDelayMs(2, 0, () => 1)).toBe(2800)
  })

  it('429 带 Retry-After: 3 → 至少等 3000ms', () => {
    expect(retryDelayMs(1, parseRetryAfterMs('3'), half)).toBeGreaterThanOrEqual(3000)
    expect(retryDelayMs(1, parseRetryAfterMs('3'), () => 0)).toBe(3000)
  })

  it('Retry-After 比基准还小时用基准；超大值被夹在上限内', () => {
    expect(retryDelayMs(1, 200, () => 0)).toBe(1000)
    expect(retryDelayMs(2, 200, () => 0)).toBe(2500)
    expect(retryDelayMs(1, parseRetryAfterMs('999'), () => 1)).toBe(IMG_RETRY_AFTER_MAX_MS)
    expect(retryDelayMs(2, parseRetryAfterMs('999'), half)).toBeLessThanOrEqual(IMG_RETRY_AFTER_MAX_MS)
  })

  it('attempt 越界（0 / 负数 / 超大）不抛错，退回第一档 / 最后一档', () => {
    expect(retryDelayMs(0, 0, () => 0)).toBe(800)
    expect(retryDelayMs(-3, 0, () => 0)).toBe(800)
    expect(retryDelayMs(9, 0, () => 0)).toBe(2000)
  })
})

describe('createImageQueue：受控并发、取消与预热', () => {
  it('11 个任务同时在飞峰值严格 3，release 后按序补位，共跑 11 次', () => {
    const queue = createImageQueue(PREVIEW_CONCURRENCY)
    const started: number[] = []
    for (let index = 0; index < 11; index += 1) {
      queue.enqueue(() => started.push(index))
    }
    expect(started).toEqual([0, 1, 2])
    expect(queue.stats()).toEqual({ running: 3, queued: 8, concurrency: 3 })

    queue.release()
    expect(started).toEqual([0, 1, 2, 3])
    queue.release()
    queue.release()
    expect(started).toEqual([0, 1, 2, 3, 4, 5])

    while (queue.stats().running > 0 || queue.stats().queued > 0) queue.release()
    expect(started).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(queue.stats()).toEqual({ running: 0, queued: 0, concurrency: 3 })
  })

  it('cancelAll（换片 / 关抽屉）后剩余任务不再启动，旧一代的 release 不影响新一代', () => {
    const queue = createImageQueue(3)
    const started: string[] = []
    for (let index = 0; index < 6; index += 1) queue.enqueue(() => started.push(`a${index}`))
    expect(started).toEqual(['a0', 'a1', 'a2'])

    queue.cancelAll()
    expect(queue.stats()).toEqual({ running: 0, queued: 0, concurrency: 3 })
    // 上一代在途任务的 `release()` 随后才到：不能把新一代的槽位吃掉
    queue.release()
    queue.release()

    const fresh: string[] = []
    for (let index = 0; index < 4; index += 1) queue.enqueue(() => fresh.push(`b${index}`))
    expect(fresh).toEqual(['b0', 'b1', 'b2'])
    queue.release()
    expect(fresh).toEqual(['b0', 'b1', 'b2', 'b3'])
  })

  it('release 多于实际在飞张数也不会把并发跑飞（running 夹在 0）', () => {
    const queue = createImageQueue(2)
    const started: number[] = []
    for (let index = 0; index < 3; index += 1) queue.enqueue(() => started.push(index))
    expect(started).toEqual([0, 1])
    queue.release()
    queue.release()
    queue.release()
    queue.release()
    expect(started).toEqual([0, 1, 2])
    expect(queue.stats().running).toBe(0)
  })

  it('markWarm / isWarm：本会话成功过的地址可以直通不排队', () => {
    const queue = createImageQueue(3)
    const url = '/api/v1/plugin/AVHelper/img?url=https%3A%2F%2Ftp.mllsh.com%2Fa.jpg'
    expect(queue.isWarm(url)).toBe(false)
    queue.markWarm(url)
    expect(queue.isWarm(url)).toBe(true)
    queue.markWarm('')
    expect(queue.isWarm('')).toBe(false)
  })

  it('并发上限认不出（0 / NaN）时退回默认 3，不会被填成 0 就整队卡死', () => {
    expect(createImageQueue(0).stats().concurrency).toBe(PREVIEW_CONCURRENCY)
    expect(createImageQueue(Number.NaN).stats().concurrency).toBe(PREVIEW_CONCURRENCY)
  })
})

describe('地址识别：插件代理的两个分支', () => {
  const proxyUrl = '/api/v1/plugin/AVHelper/img?url=https%3A%2F%2Ftp.mllsh.com%2Fa.jpg'
  const embyUrl = '/api/v1/plugin/AVHelper/img?emby=12598&type=Primary&e=1&s=abc'

  it('isPluginImgUrl / isEmbyImgUrl / isProxyImgUrl', () => {
    expect(isPluginImgUrl(proxyUrl)).toBe(true)
    expect(isEmbyImgUrl(proxyUrl)).toBe(false)
    expect(isEmbyImgUrl(embyUrl)).toBe(true)
    expect(isProxyImgUrl(embyUrl)).toBe(true)
    expect(isProxyImgUrl('https://tp.mllsh.com/a.jpg')).toBe(false)
    expect(isProxyImgUrl('')).toBe(false)
  })
})

describe('SFC 源码守卫：四态 / 重试 / 并发 3 / 无模糊层', () => {
  it('Thumb.vue：四态状态机、缓存命中补判、卸载清理、事件与手动重试', () => {
    expect(thumb.script).toContain('type ThumbState')
    expect(thumb.script).toContain('const status = ref<ThumbState>(')
    expect(thumb.script).toContain('nextTick')
    expect(thumb.script).toContain('complete && el.naturalWidth > 0')
    expect(thumb.script).toContain('onBeforeUnmount')
    expect(thumb.script).toContain('window.clearTimeout(retryTimer)')
    expect(thumb.script).toContain("emit('loaded'")
    expect(thumb.script).toContain("emit('failed'")
    expect(thumb.script).toContain('retryDelayMs(')
    expect(thumb.template).toContain('@click.stop="manualRetry"')
    expect(thumb.template).toContain('↻ 重试')
    expect(thumb.template).toContain('加载失败')
  })

  it('Thumb.vue：重试走 `imgKey` 重建 <img>，绝不给 URL 加时间戳参数', () => {
    expect(thumb.template).toContain(':key="imgKey"')
    expect(thumb.script).not.toContain('Date.now()')
    expect(thumb.script).not.toContain('?t=')
  })

  it('Thumb.vue：成功后占位/失败层必须撤掉（终态才渲染占位）', () => {
    // 占位分支的条件里必须出现终态判定，否则加载成功后仍会盖住图片
    expect(thumb.template).toContain('v-else-if="noImage || (isTerminal && !retryable)"')
    expect(thumb.template).toContain('v-else-if="isTerminal"')
    expect(thumb.script).toContain("const isTerminal = computed(() => status.value === 'failed' || status.value === 'expired')")
  })

  it('DetailDrawer.vue：预览格不再绑同图模糊底、无死代码占位', () => {
    expect(drawer.template).not.toContain("'avh-shot--blur': !!shot")
    expect(drawer.template).not.toContain(':style="shotStyle(shot)"')
    expect(drawer.script).not.toContain('function shotStyle(')
    expect(drawer.template).not.toContain('v-if="!shot"')
    expect(drawer.style).not.toContain('avh-shot--blur')
    expect(drawer.style).toContain('object-fit: contain')
  })

  it('DetailDrawer.vue：并发 3 队列 + defer 排队 + 灯箱回流 + 键盘用 .self', () => {
    expect(drawer.script).toContain('createImageQueue(PREVIEW_CONCURRENCY)')
    expect(drawer.script).toContain('shotQueue.cancelAll()')
    expect(drawer.script).toContain('shotQueue.markWarm(')
    expect(drawer.script).toContain('onLightboxLoaded')
    expect(drawer.template).toContain(':defer="!shotAllowed[index]"')
    expect(drawer.template).toContain(':retry-nonce="shotNonce[index] || 0"')
    expect(drawer.template).toContain('retryable')
    expect(drawer.template).toContain('@loaded="onLightboxLoaded"')
    expect(drawer.template).toContain('@keydown.enter.self.prevent="openShot(index)"')
    expect(drawer.template).toContain('@keydown.space.self.prevent="openShot(index)"')
  })

  it('DetailDrawer.vue：详情一到就整批排队，不等滚到视口（不用 IntersectionObserver）', () => {
    expect(drawer.script).toContain('watch(previews, () => scheduleShots()')
    expect(drawer.template).not.toContain('IntersectionObserver')
    expect(drawer.script).not.toContain('IntersectionObserver')
  })

  it('Lightbox.vue：出图后把地址回流给网格', () => {
    expect(lightbox.script).toContain("(event: 'loaded', src: string): void")
    expect(lightbox.script).toContain("emit('loaded', list.value[idx.value] || '')")
  })
})

describe('常量口径（与后端 `/img` 的闸门对齐）', () => {
  it('自动重试 2 次、预览并发 3、退避上限 10 秒', () => {
    expect(IMG_RETRY_MAX).toBe(2)
    expect(PREVIEW_CONCURRENCY).toBe(3)
    expect(IMG_RETRY_AFTER_MAX_MS).toBe(10_000)
  })
})
