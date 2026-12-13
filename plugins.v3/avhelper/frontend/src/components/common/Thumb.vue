<script setup lang="ts">
/**
 * 番号缩略图（本次新增的通用件）。
 *
 * 与老实现的对应关系：
 * - 普通番号缩略图 = `ui/ui/image.js` 的 `imgWithPlaceholder(url, alt)`
 *   ＋ `ui/app.css` 的 `.thumb/.tposter/.mini/.av` 系列规则（`.noimg` 占位）；
 * - 「失败才回落代理」的完整链 = 老实现**只在长缩略图那一处**做过
 *   （`views/detail.js` 的 `paintLong()`：直连失败 → `apiUrl('/img',{url})` → 仍失败才提示），
 *   本次把它抽成所有图片统一的纪律，并按设计文档 §6.1 的硬要求补上
 *   `referrerpolicy="no-referrer"`（projectjav 图床校验 Referer，带上本站地址一律 403）。
 *
 * 行为（1.1.7 起是四态状态机，不再是「一次失败就永久锁死」）：
 * 1. 先按传入地址**直连**加载，且始终带 `referrerpolicy="no-referrer"`；
 * 2. 直连失败 → 换成插件图片代理 `/api/v1/plugin/<id>/img?url=...`（**只回落一次**）；
 * 3. 代理也失败 → 用同源 `fetch` 读一次**真状态码**（`cache: 'no-store'`），按
 *    `imageLoadPolicy.classifyImgError()` 分档：`429`/`5xx`/网络中断 → 指数退避重试（默认 2 次，
 *    每次递增 `imgKey` 重建 `<img>`，**绝不给 URL 加随机参数**，这样重试成功的那一张与灯箱
 *    100% 共用同一个浏览器缓存键）；`403` → 「链接已过期」；`404` → 「加载失败」；
 * 4. 终态才显示占位文案；`retryable` 时额外给一颗「↻ 重试」按钮（`@click.stop`，不连带开灯箱）。
 *
 * `defer` / `retryNonce` 是给详情抽屉用的两个闸门：`defer` 让它按并发 3 排队（详情一到就排队，
 * 不等滚到视口），`retryNonce` 让「灯箱已把同一地址拉进浏览器缓存」这一结果回流到缩略图。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  IMG_RETRY_MAX,
  classifyImgError,
  isProxyImgUrl,
  parseRetryAfterMs,
  retryDelayMs,
  type ThumbState,
} from '../../composables/imageLoadPolicy'

const props = withDefaults(
  defineProps<{
    /** 图片地址：可以是图床原地址，也可以是插件图片代理地址。 */
    src?: string
    /** 占位文案（老实现 `imgWithPlaceholder(url, alt)` 的 alt，默认「无图」）。 */
    alt?: string
    /** 本插件实例 id，用于拼图片代理地址（分身也为实例 id）。 */
    pluginId?: string
    /** 容器形态：`.thumb` 卡片封面 / `.tposter` 任务小图 / `.mini` 搜索行小图 / `.av` 演员头像 / `.film` 作品史封面。 */
    variant?: 'thumb' | 'tposter' | 'mini' | 'av' | 'film' | 'plain'
    /** 是否懒加载（老实现固定 `loading="lazy"`，首屏大图可关掉）。 */
    lazy?: boolean
    /** 兜底占位强制显示（父组件已知没有图时）。 */
    forcePlaceholder?: boolean
    /** 自动重试上限（`0` = 只回落代理、不重试；服务端已分档，404 不会白重试）。 */
    retryMax?: number
    /** 终态时是否给「加载失败 / 链接已过期 + ↻ 重试」：只有用户盯着的格子（预览图）才开。 */
    retryable?: boolean
    /** 外部重试信号：递增即重新挂一次 `<img>`（灯箱成功回流 / 手动重试）。 */
    retryNonce?: number
    /** 受控排队：`true` 时先不出图，等父组件放行（详情抽屉按并发 3 预载 11 张）。 */
    defer?: boolean
  }>(),
  {
    src: '',
    alt: '无图',
    pluginId: '',
    variant: 'plain',
    lazy: true,
    forcePlaceholder: false,
    retryMax: IMG_RETRY_MAX,
    retryable: false,
    retryNonce: 0,
    defer: false,
  },
)

const emit = defineEmits<{
  /** 进终态失败（直连与代理都没拿到图），载荷 = `props.src`。 */
  (event: 'failed', src: string): void
  /** 加载成功，载荷 = `props.src`（父组件据此记「本会话已加载过」）。 */
  (event: 'loaded', src: string): void
  /** 状态流转（只用 `queued` / `loading` / `retrying` / `loaded` / `failed` / `expired`）。 */
  (event: 'state', state: ThumbState): void
}>()

/** 宿主/后端生成的代理地址标记：命中就不再套一层代理（该标记就是后端 `image_url()` 的写法）。 */
const PROXY_MARK = '/img?url='

/** 诊断探针的超时：`fetch` 自己也可能挂在网络上，必须有上限。 */
const PROBE_TIMEOUT_MS = 12_000

/** 直连阶段失败、已切到代理地址。 */
const useProxy = ref(false)
/** 当前这张图的状态（四态 + 排队 + 退避中）。 */
const status = ref<ThumbState>(props.defer ? 'queued' : 'loading')
/** `<img>` 的重建计数：每次换源 / 重试都加一，迫使浏览器重新发一次请求。 */
const imgKey = ref(0)
/** 本轮已经自动重试过几次。 */
const attempt = ref(0)

const imgEl = ref<HTMLImageElement | null>(null)
/** 退避计时器（卸载 / 换源 / 手动重试时都要清掉）。 */
let retryTimer: number | undefined
/** 诊断探针的取消句柄。 */
let probeAbort: AbortController | null = null
/** 组件已卸载：探针的 `await` 回来后不得再改状态。 */
let unmounted = false

function setStatus(next: ThumbState): void {
  if (status.value === next) return
  status.value = next
  emit('state', next)
}

/**
 * 是否已经加载成功。
 *
 * 包成函数而不是直接判 `status.value === 'loaded'`：`onError()` 开头的守卫会把 ref 的类型
 * 窄化掉 `'loaded'`，`await` 之后那句检查会被 `vue-tsc` 判成「两个类型没有重叠」。
 */
function alreadyLoaded(): boolean {
  return status.value === 'loaded'
}

function clearRetryTimer(): void {
  if (retryTimer !== undefined) {
    window.clearTimeout(retryTimer)
    retryTimer = undefined
  }
}

/** 插件图片代理地址；`pluginId` 缺失时不拼（宁可不显示，也不去猜实例 id）。 */
const proxySrc = computed(() => {
  const raw = String(props.src || '')
  if (!raw) return ''
  if (raw.includes(PROXY_MARK)) return raw
  if (!props.pluginId) return ''
  return `/api/v1/plugin/${props.pluginId}/img?url=${encodeURIComponent(raw)}`
})

const currentSrc = computed(() => {
  const raw = String(props.src || '')
  if (!raw) return ''
  if (!useProxy.value) return raw
  return proxySrc.value
})

/** 根本没有可显示的地址（父组件已知没图 / 地址为空 / 拼不出代理）：直接出老占位文案。 */
const noImage = computed(
  () => props.forcePlaceholder || !String(props.src || '') || !currentSrc.value,
)

/** 已经落地的失败态：`failed`（不会再自动重试）与 `expired`（签名过期，重试无意义）。 */
const isTerminal = computed(() => status.value === 'failed' || status.value === 'expired')

/** 是否渲染 `<img>`：终态与排队中都不挂，避免浏览器反复发无效请求。 */
const showImg = computed(() => !noImage.value && !props.defer && !isTerminal.value)

/**
 * 图片元素：`nextTick` 里补一次 `complete` 判定。
 *
 * 浏览器在磁盘缓存命中时可能在本组件的 `@load` 绑定生效之前就完成加载，此时 `load` 事件已经过去，
 * `status` 会一直停在 `loading`，而淡入的起点是 `opacity: 0`，图片因此不可见。
 * 换源（`watch(props.src)`）同样要走一遍：新地址命中缓存时不会再有 `load` 事件。
 */
function checkComplete(): void {
  void nextTick(() => {
    const el = imgEl.value
    if (el && el.complete && el.naturalWidth > 0) settleLoaded()
  })
}

function onLoad(): void {
  settleLoaded()
}

function settleLoaded(): void {
  clearRetryTimer()
  attempt.value = 0
  if (status.value === 'loaded') return // 幂等：缓存命中补判与 `@load` 可能同时到
  setStatus('loaded')
  emit('loaded', String(props.src || ''))
}

function settleFailed(): void {
  clearRetryTimer()
  if (status.value === 'failed') return
  setStatus('failed')
  emit('failed', String(props.src || ''))
}

function settleExpired(): void {
  clearRetryTimer()
  if (status.value === 'expired') return
  setStatus('expired')
  emit('failed', String(props.src || ''))
}

/** 重挂 `<img>`：**不改 URL**，这样重试成功的那张图与灯箱共用同一个浏览器缓存键。 */
function remount(): void {
  imgKey.value += 1
  setStatus('loading')
}

/**
 * 读一次真状态码（只在 `<img>` 报错之后发，正常加载零额外请求）。
 *
 * `cache: 'no-store'` 是有意的：`<img>` 刚才那一摔可能已经把一份坏响应塞进了内存缓存，
 * 带着缓存去探只会探到同一份坏结果；而这一探本来也**不该**往 HTTP 缓存里写东西 —— 真正要进
 * 缓存的那次请求交给 `remount()` 后白 <img> 自己发（带正常缓存语义、与灯箱同键）。
 * 拿到 `200` 时把正文读掉再返回（消掉悬空连接），并按「可重试」处理 —— 后端刚把字节落到磁盘缓存，
 * 重挂一次大概率就出图；计入 `attempt` 上限，所以不会在这里打转。
 */
async function probeProxy(url: string): Promise<{ action: 'retry' | 'expired' | 'terminal'; retryAfterMs: number }> {
  probeAbort?.abort()
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  probeAbort = controller
  const timer = controller ? window.setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS) : undefined
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller?.signal,
    })
    const retryAfterMs = parseRetryAfterMs(response.headers.get('Retry-After'))
    if (response.ok) {
      await response.arrayBuffer().catch(() => undefined)
      return { action: 'retry', retryAfterMs: 0 }
    }
    return { action: classifyImgError(response.status, true), retryAfterMs }
  } catch {
    // 探针自己失败（断网 / 超时 / 被中止）：按瞬断处理，退避后再来一次
    return { action: 'retry', retryAfterMs: 0 }
  } finally {
    if (timer !== undefined) window.clearTimeout(timer)
    if (probeAbort === controller) probeAbort = null
  }
}

/** 退避到期后重挂 `<img>`；退避期间维持加载态（不再闪占位文案）。 */
function scheduleRetry(delayMs: number): void {
  clearRetryTimer()
  setStatus('retrying')
  retryTimer = window.setTimeout(() => {
    retryTimer = undefined
    if (unmounted) return
    remount()
  }, Math.max(0, delayMs))
}

async function onError(): Promise<void> {
  if (unmounted || alreadyLoaded()) return
  clearRetryTimer()
  const raw = String(props.src || '')
  // 第一跳：外链直连失败 → 换插件代理（只换一次，与老实现一致；不发跨域 fetch，避免 CORS 报错）
  if (!useProxy.value && proxySrc.value && proxySrc.value !== raw) {
    useProxy.value = true
    remount()
    return
  }
  const address = proxySrc.value || raw
  if (!isProxyImgUrl(address)) {
    // 外链且没有可用的代理地址：没有第二跳，直接终态
    settleFailed()
    return
  }
  const verdict = await probeProxy(address)
  if (unmounted || alreadyLoaded()) return
  if (verdict.action === 'expired') {
    settleExpired()
    return
  }
  if (verdict.action === 'terminal') {
    settleFailed()
    return
  }
  if (attempt.value >= Math.max(0, Number(props.retryMax) || 0)) {
    settleFailed()
    return
  }
  attempt.value += 1
  scheduleRetry(retryDelayMs(attempt.value, verdict.retryAfterMs))
}

/** 「↻ 重试」：只重拉这一张（`@click.stop` 由模板保证，不连带开灯箱）。 */
function manualRetry(): void {
  clearRetryTimer()
  probeAbort?.abort()
  attempt.value = 0
  useProxy.value = isProxyImgUrl(String(props.src || ''))
  status.value = props.defer ? 'queued' : 'loading'
  imgKey.value += 1
  emit('state', status.value)
}

/** 换源：清掉上一张的所有定时器与状态，回到初始态。 */
function reset(): void {
  clearRetryTimer()
  probeAbort?.abort()
  attempt.value = 0
  useProxy.value = false
  imgKey.value += 1
  status.value = props.defer ? 'queued' : 'loading'
  emit('state', status.value)
  checkComplete()
}

onMounted(checkComplete)

watch(() => props.src, reset)

watch(
  () => props.defer,
  (deferred) => {
    if (!deferred && status.value === 'queued') setStatus('loading')
    if (!deferred) checkComplete()
  },
)

watch(
  () => props.retryNonce,
  () => {
    // 灯箱已经把这个地址拉进浏览器缓存：直接重挂一次就能秒出图，不必再从第 1 次退避开始
    if (status.value === 'loaded' || !String(props.src || '')) return
    manualRetry()
  },
)

onBeforeUnmount(() => {
  unmounted = true
  clearRetryTimer()
  probeAbort?.abort()
})
</script>

<template>
  <div class="avh-thumb" :class="[`avh-thumb--${variant}`, `avh-thumb--${status}`]">
    <img
      v-if="showImg"
      :key="imgKey"
      ref="imgEl"
      :src="currentSrc"
      :alt="alt"
      :class="{ 'avh-thumb__img--loaded': status === 'loaded' }"
      referrerpolicy="no-referrer"
      :loading="lazy ? 'lazy' : 'eager'"
      decoding="async"
      @load="onLoad"
      @error="onError"
    />
    <!-- 没有地址 / 非 retryable 的终态：保持老实现同款占位文案（列表、头像、任务小图都是这一档） -->
    <div v-else-if="noImage || (isTerminal && !retryable)" class="avh-thumb__noimg">{{ alt || '无图' }}</div>
    <!-- `retryable` 的终态（详情预览图）：明确说「加载失败」并给一颗只重拉这一张的按钮 -->
    <div v-else-if="isTerminal" class="avh-thumb__noimg avh-thumb__noimg--failed">
      <span class="avh-thumb__note">{{ status === 'expired' ? '链接已过期' : '加载失败' }}</span>
      <button type="button" class="avh-thumb__retry" @click.stop="manualRetry">↻ 重试</button>
    </div>
  </div>
</template>

<style scoped>
/* 占位与外层尺寸都由使用方决定：这里只保证"图铺满 + 占位居中"两条老规则。 */
.avh-thumb {
  position: relative;
  overflow: hidden;
  background: rgba(var(--v-theme-on-surface), 0.08);
}

/*
 * 图片铺满容器，并在加载完成时由 `opacity: 0` 过渡到 `1`。
 *
 * 加载期间的可见反馈由外层容器的底色承担（`.avh-thumb` 的 8% on-surface），
 * 因此淡入不会留下空白块；`loaded` 由 `@load` 与挂载时的 `complete` 判定共同置位，
 * 缓存命中那一帧不会因为事件已经过去而停在透明状态。
 */
.avh-thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0;
  transition: opacity 200ms ease-out;
}

.avh-thumb img.avh-thumb__img--loaded {
  opacity: 1;
}

/* `.film .pic`：作品史封面是竖版标准封面，必须 contain，否则会被裁掉大半。 */
.avh-thumb--film img {
  object-fit: contain;
}

/*
 * 卡片封面（`--thumb`）的横向裁切位置：**贴右**，不是居中。
 *
 * javdb 的 `covers/` 大图（800×538 那档）是**封套展开图**：左半边是封底（截图墙、条形码、
 * 规格文字），右半边才是封面 —— 也就是老实现那张 147×200 竖图的画面。3:4 盒子配
 * `object-fit: cover` 默认居中，正好切在封底与封面的接缝上，看到的是"半张封底 + 半张封面"。
 *
 * 为什么右锚定（2026-10-13 实测，61 张封面逐张滑窗比对竖图模板）：
 * 59/61（96.8%）的最佳窗口就是最右那一条，误差 34.4 只有居中时 74.9 的一半；
 * 剩下 3 张右锚定也不比居中差。锚到右边 ≈ 把老实现那张竖图原样放大 2.7 倍取回来。
 *
 * 对竖图图源无副作用：「已入库的番号」栏的行只有 `thumb`（147×200），比例比盒子更窄，
 * 缩放由宽度决定、横向本就不溢出，这一条对它等于没写。
 */
.avh-thumb--thumb img {
  object-position: 100% 50%;
}

.avh-thumb--av img {
  border-radius: 50%;
}

.avh-thumb__noimg {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px;
  text-align: center;
  font-size: 12px;
  color: var(--avh-muted);
  background: linear-gradient(145deg, var(--avh-surface-subtle), transparent);
  overflow-wrap: anywhere;
}

.avh-thumb--av .avh-thumb__noimg {
  padding: 0 2px;
  font-size: 10px;
  white-space: nowrap;
  overflow: hidden;
}

/* 失败态：文案 + 「↻ 重试」上下排（160px 高的预览格里也放得下） */
.avh-thumb__noimg--failed {
  flex-direction: column;
  gap: 6px;
}

.avh-thumb__retry {
  padding: 2px 10px;
  font-size: 12px;
  line-height: 1.6;
  color: rgb(var(--v-theme-on-surface));
  background: rgba(var(--v-theme-on-surface), 0.12);
  border: 0;
  border-radius: 99px;
  cursor: pointer;
}

.avh-thumb__retry:hover {
  background: rgba(var(--v-theme-on-surface), 0.2);
}

/* 任务/下载队列的小封面（`.tposter .noimg`）：字号更小 */
.avh-thumb--tposter .avh-thumb__noimg {
  font-size: 11px;
}
</style>
