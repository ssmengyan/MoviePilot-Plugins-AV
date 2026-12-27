<script setup lang="ts">
/**
 * 图片灯箱（老实现 `ui/ui/lightbox.js`：`openLb` / `showLb` / `lbStep` + `ui/app.js` 的
 * `bindUi()` 里那几条 `#lb*` 绑定）。
 *
 * 老实现的 DOM 与交互：
 * ```
 * <div id="lb">
 *   <img id="lbImg">
 *   <div class="nav prev">‹</div><div class="nav next">›</div>
 *   <div class="ctr">i / n</div><div class="close">✕</div>
 * </div>
 * ```
 * · `openLb(list, idx)`：`list.filter(Boolean)`，空列表**直接不开**（老实现第一句就 return）；
 *   下标越界回 0；`idx < 0` 时取最后一张（`lbStep(-1)` 的环形语义）；
 * · `showLb()`：`#lbImg.src = list[idx]`、`#lbCtr.textContent = (idx+1) + ' / ' + n`；
 * · `lbStep(d)`：`(idx + d + n) % n` —— 首尾环形，不是到头禁用；
 * · 图片加载失败：`#lbImg.onerror` 把计数改成 `i / n（图片加载失败）`，**不关灯箱**；
 * · Esc / 方向键 / 点背景关闭（`app.js` 的 `keydown` 与 `#lb` 的 onclick 只在 `e.target.id==='lb'` 时关）。
 *
 * 这里逐条对齐，只有两处是"宿主化"的：
 * 1. 关闭方式换成 `v-overlay` 的 `v-model`，语义与老实现一致 —— 灯箱开着时 Esc **先关灯箱**，
 *    抽屉还留着，再按一次才关抽屉（与老实现同先后；由 `escStack` 保证一次只关一层，见 FND-006）；
 * 2. 箭头切换在 `v-overlay` 吃掉方向键之前处理：capture 阶段的 document 监听 + `preventDefault`。
 *
 * `z-index: 3000` 是必要的：抽屉是 `v-navigation-drawer`（z-index 1004/1005），
 * 灯箱必须压在所有弹层之上，否则"点预览图开灯箱"会被抽屉盖住。
 *
 * 缩放与平移：几何计算全部落在 `composables/lightboxMath.ts`（纯函数，可单测），
 * 本组件只负责取事件坐标与 `naturalWidth` / `naturalHeight` 并写回响应式状态。
 * · 滚轮以光标为锚点缩放，倍数夹在 `[1, 8]`，缩到 `1.03` 以下直接复位；
 * · 放大后按住主键拖动平移，边界由 `clampPan()` 给出（放大后仍小于视口的方向不位移）；
 * · 双击：`1x` 时长图按「适应宽」展开并把图片上边缘对齐视口上边缘，普通横竖图放大到 `2.5x`；
 *   已放大时回到 `1x`；
 * · 拖拽位移超过 4 像素时吞掉紧随其后的一次背景点击，避免松手时误关灯箱。
 */
import { computed, nextTick, watch, onBeforeUnmount, onMounted, ref } from 'vue'
import { useEscLayer } from '../../composables/useEscLayer'
import {
  DOUBLE_CLICK_SCALE,
  DRAG_CLICK_TOLERANCE,
  LIGHTBOX_SCALE_MAX,
  TALL_IMAGE_RATIO,
  WHEEL_ZOOM_FACTOR,
  clampPan,
  fitWidthScale,
  maxPan,
  zoomAt,
  type Pan,
  type Size,
} from '../../composables/lightboxMath'

const open = ref(false)
const dialog = ref<HTMLElement | null>(null)
let origin: HTMLElement | null = null
function focusDialog() {
  if (open.value && !dialog.value?.contains(document.activeElement)) {
    dialog.value?.querySelector<HTMLElement>('.avh-lb__close')?.focus({ preventScroll: true })
  }
}
watch(open, value => {
  if (value) {
    origin = document.activeElement as HTMLElement | null
    void nextTick(() => requestAnimationFrame(focusDialog))
  } else {
    void nextTick(() => { if (!open.value && origin?.isConnected) origin.focus({ preventScroll: true }) })
  }
}, { flush: 'sync' })
const list = ref<string[]>([])
/** 当前下标（老 `LB.idx`）。 */
const idx = ref(0)
/** 当前这张是否加载失败（老实现直接改写计数文案；Vue 里由模板拼同一句话）。 */
const failed = ref(false)

/** 图片元素：读取原始尺寸与做指针捕获都要用它。 */
const imgEl = ref<HTMLImageElement | null>(null)
/** 缩放倍数（`[1, 8]`，`1` = 整图放得下）。 */
const scale = ref(1)
/** 图片中心相对视口中心的横向位移（像素）。 */
const panX = ref(0)
/** 图片中心相对视口中心的纵向位移（像素）。 */
const panY = ref(0)
/** 是否正在按住主键拖动（拖动期间禁用过渡，保证跟手）。 */
const dragging = ref(false)
/** 当前这张是否为长缩略图（`naturalHeight / naturalWidth > 2.2`）。 */
const isTallImage = ref(false)

const emit = defineEmits<{
  /** 关闭（点背景 / Esc / ✕）。 */
  (event: 'closed'): void
  /** 当前这张真的出图了（载荷 = 地址）：网格里同地址的缩略图据此重挂一次秒出图。 */
  (event: 'loaded', src: string): void
}>()

/** 老 `showLb()`：换 src 时把失败标记清掉；切图与重开灯箱同时复位缩放与平移。 */
function show(index: number): void {
  idx.value = index
  failed.value = false
  isTallImage.value = false
  resetTransform()
}

/**
 * 老 `openLb(list, idx)`。
 *
 * :param images: 图片地址列表（老实现会先 `filter(Boolean)`）。
 * :param index: 起始下标；`< 0` 取最后一张；越界回 0。
 */
function openAt(images: (string | undefined | null)[], index = 0): void {
  const items = (images || []).filter(Boolean).map(item => String(item))
  if (!items.length) return // 老实现：空列表不弹灯箱
  list.value = items
  let next = Number(index) || 0
  if (next < 0) next = items.length - 1
  if (next < 0 || next >= items.length) next = 0
  show(next)
  open.value = true
}

/** 老 `lbStep(d)`：`(idx + d + n) % n`（环形）。 */
function step(delta: number): void {
  const total = list.value.length
  if (!total) return
  show(((idx.value + delta + total) % total + total) % total)
}

/* ---------- 缩放与平移 ---------- */

/** 视口尺寸（灯箱铺满视口，锚点以视口中心为原点）。 */
function viewSize(): Size {
  if (typeof window === 'undefined') return { width: 0, height: 0 }
  return { width: window.innerWidth, height: window.innerHeight }
}

/** 当前图片的原始像素尺寸；未加载完成时为 0，几何计算随之退化为不位移。 */
function naturalSize(): Size {
  const element = imgEl.value
  return { width: element?.naturalWidth || 0, height: element?.naturalHeight || 0 }
}

/** 当前平移量（交给纯函数时用）。 */
function currentPan(): Pan {
  return { x: panX.value, y: panY.value }
}

/** 复位到 `1x`：切图、重开灯箱、双击回退与点击百分比都走这一处。 */
function resetTransform(): void {
  scale.value = 1
  panX.value = 0
  panY.value = 0
  dragging.value = false
}

/** 写回一次几何计算的结果。 */
function applyTransform(next: { scale: number; pan: Pan }): void {
  scale.value = next.scale
  panX.value = next.pan.x
  panY.value = next.pan.y
}

/** `@load`：按原始宽高比判定长缩略图，并把「这张已经能出图」回传给网格。 */
function onImgLoad(): void {
  emit('loaded', list.value[idx.value] || '')
  const element = imgEl.value
  if (!element || !element.naturalWidth) {
    isTallImage.value = false
    return
  }
  isTallImage.value = element.naturalHeight / element.naturalWidth > TALL_IMAGE_RATIO
}

/** 滚轮缩放：以光标为锚点，向上滚放大、向下滚缩小。 */
function onWheel(event: WheelEvent): void {
  if (!event.deltaY) return
  const view = viewSize()
  const offset: Pan = { x: event.clientX - view.width / 2, y: event.clientY - view.height / 2 }
  const factor = event.deltaY < 0 ? WHEEL_ZOOM_FACTOR : 1 / WHEEL_ZOOM_FACTOR
  applyTransform(zoomAt(scale.value, currentPan(), offset, factor, view, naturalSize()))
}

/** 控制栏的 `−` / `+`：以视口中心为锚点。 */
function zoomStep(direction: 1 | -1): void {
  const factor = direction > 0 ? WHEEL_ZOOM_FACTOR : 1 / WHEEL_ZOOM_FACTOR
  applyTransform(zoomAt(scale.value, currentPan(), { x: 0, y: 0 }, factor, viewSize(), naturalSize()))
}

/** 「适应宽」：渲染宽度对齐 `min(原始宽度, 视口宽 × 0.78)`，图片上边缘对齐视口上边缘。 */
function fitWidth(): void {
  const natural = naturalSize()
  const view = viewSize()
  const next = fitWidthScale(natural, view)
  scale.value = next
  panX.value = 0
  panY.value = maxPan(next, view, natural).y
}

/** 双击：`1x` 时展开到舒适阅读倍数，已放大时回到 `1x`。 */
function onDblclick(): void {
  if (scale.value !== 1) {
    resetTransform()
    return
  }
  if (isTallImage.value) {
    fitWidth()
    return
  }
  scale.value = DOUBLE_CLICK_SCALE
  panX.value = 0
  panY.value = 0
}

/* ---------- 指针拖拽 ---------- */

/** 按下时的光标位置（视口坐标）。 */
let dragOrigin: Pan = { x: 0, y: 0 }
/** 按下时的平移量。 */
let dragBase: Pan = { x: 0, y: 0 }
/** 本次按下到当前时刻的最大累计位移（像素，两轴绝对值之和）。 */
let dragDistance = 0
/** 上一次拖拽结束时是否要吞掉紧随其后的一次背景点击。 */
let ignoreBackdropClick = false

/** 背景按下：清掉上一次拖拽留下的「吞掉点击」标记。 */
function onBackdropPointerDown(): void {
  ignoreBackdropClick = false
}

/** 图片按下：仅主键、且已放大时开始拖动。 */
function onPointerDown(event: PointerEvent): void {
  ignoreBackdropClick = false
  if (event.button !== 0 || scale.value <= 1) return
  dragging.value = true
  dragDistance = 0
  dragOrigin = { x: event.clientX, y: event.clientY }
  dragBase = currentPan()
  const element = event.currentTarget as HTMLElement | null
  element?.setPointerCapture?.(event.pointerId)
  event.preventDefault()
}

/** 拖动中：累计位移并写回夹取后的平移量。 */
function onPointerMove(event: PointerEvent): void {
  if (!dragging.value) return
  const dx = event.clientX - dragOrigin.x
  const dy = event.clientY - dragOrigin.y
  dragDistance = Math.max(dragDistance, Math.abs(dx) + Math.abs(dy))
  const next = clampPan(scale.value, dragBase.x + dx, dragBase.y + dy, viewSize(), naturalSize())
  panX.value = next.x
  panY.value = next.y
}

/** 松开：结束拖动；位移超过阈值时标记吞掉随后的一次背景点击。 */
function onPointerUp(event: PointerEvent): void {
  if (!dragging.value) return
  dragging.value = false
  const element = event.currentTarget as HTMLElement | null
  if (element?.hasPointerCapture?.(event.pointerId)) element.releasePointerCapture(event.pointerId)
  ignoreBackdropClick = dragDistance > DRAG_CLICK_TOLERANCE
}

/** 图片样式：平移与缩放写在同一个 `transform` 里（`translate` 在前，先缩放再位移）。 */
const imgStyle = computed(() => ({
  transform: `translate3d(${panX.value}px, ${panY.value}px, 0) scale(${scale.value})`,
  // 拖拽期间禁用过渡保证跟手；滚轮与按钮缩放时启用 120ms 过渡。
  transition: dragging.value ? 'none' : 'transform 120ms ease-out',
  cursor: scale.value > 1 ? (dragging.value ? 'grabbing' : 'grab') : 'default',
}))

/** 控制栏显示的百分比。 */
const percent = computed(() => Math.round(scale.value * 100))

function close(): void {
  open.value = false
  emit('closed')
}

/** 老 `$('#lbImg').onerror`：只改计数文案，不关灯箱。 */
function onImgError(): void {
  failed.value = true
}

/**
 * 老 `bindUi()` 的 keydown 分支：灯箱开着时 Esc 关灯箱、←/→ 切换。
 *
 * Esc 不在本监听里消费：它走 `escStack`（FND-006）—— 一次按键只关最上层，
 * 关完灯箱那一下不会再把详情抽屉关掉。这里只留方向键。
 */
function onKeydown(event: KeyboardEvent): void {
  if (!open.value) return
  if (event.key === 'Tab' && dialog.value) {
    const nodes = Array.from(dialog.value.querySelectorAll<HTMLElement>('button:not(:disabled),[tabindex="0"]'))
      .filter(node => node.getClientRects().length)
    if (!nodes.length) return
    event.preventDefault()
    event.stopPropagation()
    const current = nodes.indexOf(document.activeElement as HTMLElement)
    nodes[(current + (event.shiftKey ? -1 : 1) + nodes.length) % nodes.length]?.focus()
    return
  }
  if (event.key === 'ArrowLeft') {
    event.preventDefault()
    step(-1)
    return
  }
  if (event.key === 'ArrowRight') {
    event.preventDefault()
    step(1)
  }
}

onMounted(() => document.addEventListener('keydown', onKeydown, true))
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown, true))

/** 灯箱是浮层栈的最上一层：Esc 只关它（`stopImmediatePropagation` 由栈统一做）。 */
useEscLayer(() => open.value, () => {
  close()
  return 'consume'
})

/**
 * 点背景关闭：老实现判的是 `e.target.id === 'lb'`，这里对应"点到的就是这层容器本身"。
 * 图片在放大状态下可拖动，拖拽松手时浏览器会补发一次 `click`：本次按下到松开的位移超过
 * 阈值时吞掉那一次，避免松手把灯箱关掉。
 */
function onBackdrop(event: MouseEvent): void {
  if (ignoreBackdropClick) {
    ignoreBackdropClick = false
    return
  }
  if (event.target === event.currentTarget) close()
}

/** 给外层抽屉用：灯箱开着时 Esc 归灯箱处理（老实现命中灯箱就 `return`，不再去关抽屉）。 */
const isOpen = (): boolean => open.value

defineExpose({ openAt, step, close, isOpen })
</script>

<template>
  <v-overlay
    v-model="open"
    :z-index="3000"
    class="avh-lb-overlay"
    @after-enter="focusDialog"
  >
    <!-- 点背景关闭；图片本身可拖动平移，所以点图不再触发关闭（判定仍只看 `target === currentTarget`） -->
    <div
      v-if="open"
      ref="dialog"
      class="avh-lb"
      role="dialog"
      aria-modal="true"
      aria-label="图片灯箱"
      @click="onBackdrop"
      @wheel.prevent="onWheel"
      @pointerdown="onBackdropPointerDown"
    >
      <!-- `referrerpolicy="no-referrer"`：灯箱里既可能是插件 /img 代理地址，也可能是外链长图；
           带 Referer 时图床直接 403（FND-013）。与详情里的 `<img>` 保持同一条纪律。 -->
      <img
        ref="imgEl"
        class="avh-lb__img"
        :src="list[idx] || ''"
        :style="imgStyle"
        alt=""
        referrerpolicy="no-referrer"
        draggable="false"
        decoding="async"
        @error="onImgError"
        @load="onImgLoad"
        @dblclick.stop="onDblclick"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
      >

      <!-- `role="button"` 之外还要 `tabindex` + Enter/Space：只标 role 的 div 键盘聚焦不到（FND-008） -->
      <div
        class="avh-lb__nav avh-lb__prev"
        role="button"
        tabindex="0"
        aria-label="上一张"
        @click="step(-1)"
        @keydown.enter.prevent="step(-1)"
        @keydown.space.prevent="step(-1)"
      >‹</div>
      <div
        class="avh-lb__nav avh-lb__next"
        role="button"
        tabindex="0"
        aria-label="下一张"
        @click="step(1)"
        @keydown.enter.prevent="step(1)"
        @keydown.space.prevent="step(1)"
      >›</div>

      <!-- 底部紧凑胶囊：缩放 −/百分比/+、「适应宽」（仅长图）、分隔点、计数 -->
      <div class="avh-lb__bar">
        <button type="button" class="avh-lb__btn" aria-label="缩小" @click="zoomStep(-1)">−</button>
        <button type="button" class="avh-lb__btn avh-lb__pct" aria-label="复位" @click="resetTransform">
          {{ percent }}%
        </button>
        <button
          type="button"
          class="avh-lb__btn"
          aria-label="放大"
          :disabled="scale >= LIGHTBOX_SCALE_MAX"
          @click="zoomStep(1)"
        >+</button>
        <template v-if="isTallImage">
          <span class="avh-lb__dot">·</span>
          <button type="button" class="avh-lb__btn" @click="fitWidth">适应宽</button>
        </template>
        <span class="avh-lb__dot">·</span>
        <!-- 计数文案与老实现逐字一致；加载失败时追加「（图片加载失败）」 -->
        <span class="avh-lb__count">{{ idx + 1 }} / {{ list.length }}{{ failed ? '（图片加载失败）' : '' }}</span>
      </div>

      <div
        class="avh-lb__close"
        role="button"
        tabindex="0"
        aria-label="关闭"
        @click="close"
        @keydown.enter.prevent="close"
        @keydown.space.prevent="close"
      >✕</div>
    </div>
  </v-overlay>
</template>

<style scoped>
/* 老 CSS 是 `#lb{position:fixed;inset:0;background:#000e}` + flex 居中；这里铺满 overlay 内容区 */
.avh-lb {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100vw;
  height: 100vh;
  /* 放大后的图片会超出视口，裁掉溢出部分，避免撑出滚动条 */
  overflow: hidden;
}
</style>

<style>
/*
 * 灯箱固定在视口正中，且**不受** `v-overlay` 内容容器（`v-overlay__content` 默认
 * `position:absolute; top:0; left:0`）与父级布局影响 —— 用非 scoped 规则挂到 overlay 根上，
 * 这是老 CSS `#lb{position:fixed;inset:0}` 的等价写法。
 */
.avh-lb-overlay .v-overlay__content {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  margin: 0;
}

.avh-lb__img {
  max-width: 94vw;
  max-height: 92vh;
  object-fit: contain;
  border-radius: 6px;
  /* 缩放以图片中心为原点，平移与缩放合成同一个 transform（见 `imgStyle`） */
  transform-origin: center center;
  will-change: transform;
  /* 原生拖拽与选中会与指针拖动冲突，必须关掉 */
  user-select: none;
  -webkit-user-drag: none;
  touch-action: none;
}

.avh-lb__nav {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  font-size: 30px;
  border-radius: 50%;
  color: rgb(var(--v-theme-on-surface));
  background: rgba(var(--v-theme-surface), 0.86);
  cursor: pointer;
  user-select: none;
}

.avh-lb__nav:hover {
  background: rgb(var(--v-theme-surface));
}

.avh-lb__prev {
  left: 12px;
}

.avh-lb__next {
  right: 12px;
}

/* 底部悬浮胶囊：缩放控制与计数合在一块，尺寸紧凑、不遮挡图片主体 */
.avh-lb__bar {
  position: absolute;
  bottom: 18px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 12px;
  font-size: 13px;
  color: rgb(var(--v-theme-on-surface));
  background: rgba(var(--v-theme-surface), 0.92);
  border-radius: 99px;
}

.avh-lb__btn {
  min-width: 22px;
  padding: 2px 6px;
  font-size: 14px;
  line-height: 1.4;
  color: inherit;
  background: transparent;
  border: 0;
  border-radius: 6px;
  cursor: pointer;
}

.avh-lb__btn:hover {
  background: rgba(var(--v-theme-on-surface), 0.12);
}

.avh-lb__btn:disabled {
  opacity: 0.4;
  cursor: default;
  background: transparent;
}

.avh-lb__pct {
  min-width: 46px;
  font-variant-numeric: tabular-nums;
}

.avh-lb__dot {
  opacity: 0.5;
}

.avh-lb__count {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.avh-lb__close {
  position: absolute;
  top: 14px;
  right: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  font-size: 22px;
  border-radius: 50%;
  color: rgb(var(--v-theme-on-surface));
  background: rgba(var(--v-theme-surface), 0.86);
  cursor: pointer;
}

.avh-lb__close:hover {
  background: rgb(var(--v-theme-surface));
}
</style>
