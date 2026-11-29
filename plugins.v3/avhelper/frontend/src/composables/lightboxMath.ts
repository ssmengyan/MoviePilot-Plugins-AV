/**
 * 灯箱缩放与平移的几何计算（`detail/Lightbox.vue` 的唯一计算来源）。
 *
 * 单独成文件的理由：这些算式只与尺寸和位移有关，不依赖 DOM 与 Vue 实例，可以按纯函数
 * 单测（`tests/lightbox.test.ts`）；组件只负责取 `event` 与 `naturalWidth/naturalHeight`
 * 并写回响应式状态。
 *
 * 坐标口径（全文件统一）：
 * - **视口坐标系**：原点在视口正中，`+x` 向右、`+y` 向下，单位是像素；
 * - **平移量 `pan`**：图片中心相对视口中心的位移，正值表示图片向右、向下移动；
 * - **基准尺寸**：`scale === 1` 时图片的实际渲染尺寸，等于原始像素尺寸按
 *   `.avh-lb__img` 的 `max-width: 94vw` / `max-height: 92vh` 等比压缩后的结果
 *   （原始尺寸小于上限时按原始尺寸显示，不做放大）。
 */

/** 尺寸（像素）。 */
export interface Size {
  width: number
  height: number
}

/** 视口坐标系下的位移。 */
export interface Pan {
  x: number
  y: number
}

/** 缩放倍数下限：`1` 表示整图恰好放得下，不提供缩小。 */
export const LIGHTBOX_SCALE_MIN = 1
/** 缩放倍数上限。 */
export const LIGHTBOX_SCALE_MAX = 8
/** 基准尺寸的宽度上限占视口宽度的比例，与 `.avh-lb__img` 的 `max-width` 一致。 */
export const LIGHTBOX_FIT_WIDTH_RATIO = 0.94
/** 基准尺寸的高度上限占视口高度的比例，与 `.avh-lb__img` 的 `max-height` 一致。 */
export const LIGHTBOX_FIT_HEIGHT_RATIO = 0.92
/** 长缩略图判据：`naturalHeight / naturalWidth` 超过该值即长图。 */
export const TALL_IMAGE_RATIO = 2.2
/** 双击时普通横竖图的放大倍数。 */
export const DOUBLE_CLICK_SCALE = 2.5
/** 「适应宽」的目标宽度占视口宽度的比例。 */
export const FIT_WIDTH_VIEWPORT_RATIO = 0.78
/** 滚轮与按钮每档的缩放因子（向上滚乘以它，向下滚除以它）。 */
export const WHEEL_ZOOM_FACTOR = 1.18
/** 缩小到该倍数以下时直接回到 `1` 并复位平移。 */
export const SNAP_BACK_SCALE = 1.03
/** 拖拽位移超过该像素数时，忽略紧随其后的一次背景点击关闭。 */
export const DRAG_CLICK_TOLERANCE = 4

/** 把非正数与非有限值当作 0（未加载完成的图片宽高为 0，几何计算随之退化）。 */
function extent(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0
}

/** 缩放倍数夹到 `[1, 8]`；非有限值按 `1` 处理。 */
export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return LIGHTBOX_SCALE_MIN
  return Math.min(Math.max(scale, LIGHTBOX_SCALE_MIN), LIGHTBOX_SCALE_MAX)
}

/**
 * `scale === 1` 时的渲染尺寸：原始尺寸等比压缩到
 * `视口宽 × 0.94` 与 `视口高 × 0.92` 围成的框内，原始尺寸更小则保持原样。
 */
export function baseDisplaySize(view: Size, natural: Size): Size {
  const naturalWidth = extent(natural.width)
  const naturalHeight = extent(natural.height)
  if (!naturalWidth || !naturalHeight) return { width: 0, height: 0 }
  const factor = Math.min(
    1,
    (extent(view.width) * LIGHTBOX_FIT_WIDTH_RATIO) / naturalWidth,
    (extent(view.height) * LIGHTBOX_FIT_HEIGHT_RATIO) / naturalHeight,
  )
  return { width: naturalWidth * factor, height: naturalHeight * factor }
}

/**
 * 指定倍数下平移量的合法上限（两轴各自独立）。
 *
 * 放大后的图片超出视口的半边长度即上限：`panX = +maxPan.x` 时图片左边缘贴住视口左边缘，
 * `panY = +maxPan.y` 时图片上边缘贴住视口上边缘（长图「对齐最顶部」用的就是它）。
 * 放大后仍小于视口的方向上限为 `0`，该方向不允许拖动。
 */
export function maxPan(scale: number, view: Size, natural: Size): Pan {
  const base = baseDisplaySize(view, natural)
  const factor = clampScale(scale)
  return {
    x: Math.max(0, (base.width * factor - extent(view.width)) / 2),
    y: Math.max(0, (base.height * factor - extent(view.height)) / 2),
  }
}

/** 把平移量夹进 `maxPan()` 给出的边界；倍数等于 `1` 时两轴恒为 `0`。 */
export function clampPan(
  scale: number,
  panX: number,
  panY: number,
  view: Size,
  natural: Size,
): Pan {
  const limit = maxPan(scale, view, natural)
  return {
    x: clampAxis(panX, limit.x),
    y: clampAxis(panY, limit.y),
  }
}

/** 单轴夹取；结果统一成 `+0`，避免 `-0` 出现在 `transform` 里。 */
function clampAxis(value: number, limit: number): number {
  const parsed = Number.isFinite(value) ? value : 0
  const clamped = Math.min(Math.max(parsed, -limit), limit)
  return clamped === 0 ? 0 : clamped
}

/**
 * 以光标为锚点缩放：缩放前后光标所指的那一个图像点在屏幕上保持不动。
 *
 * 设光标相对视口中心的偏移为 `o`、旧倍数 `s0`、新倍数 `s1`、旧平移 `p`，则
 * 光标下的图像点满足 `o = u * s0 + p`；令 `u * s1 + p1 = o` 得
 * `p1 = o - ((o - p) / s0) * s1`，即本函数的两行算式。
 *
 * 新倍数低于 `SNAP_BACK_SCALE` 时直接回到 `1` 并复位平移（避免停在 1.01 这种看不出差别的状态）。
 */
export function zoomAt(
  scale: number,
  pan: Pan,
  offset: Pan,
  factor: number,
  view: Size,
  natural: Size,
): { scale: number; pan: Pan } {
  const current = clampScale(scale)
  const ratio = Number.isFinite(factor) && factor > 0 ? factor : 1
  if (current * ratio < SNAP_BACK_SCALE) {
    return { scale: LIGHTBOX_SCALE_MIN, pan: { x: 0, y: 0 } }
  }
  const next = clampScale(current * ratio)
  const ox = Number.isFinite(offset.x) ? offset.x : 0
  const oy = Number.isFinite(offset.y) ? offset.y : 0
  const panX = ox - ((ox - pan.x) / current) * next
  const panY = oy - ((oy - pan.y) / current) * next
  return { scale: next, pan: clampPan(next, panX, panY, view, natural) }
}

/**
 * 「适应宽」的倍数：让渲染宽度达到 `min(原始宽度, 视口宽 × 0.78)`。
 *
 * 长缩略图（原始宽度远大于基准渲染宽度）得到大于 `1` 的倍数；普通横竖图算出的倍数
 * 小于 `1`（基准尺寸本来就接近视口宽），按 `[1, 8]` 夹取后回 `1`，即保持原样。
 */
export function fitWidthScale(natural: Size, viewport: Size): number {
  const base = baseDisplaySize(viewport, natural)
  const naturalWidth = extent(natural.width)
  const viewWidth = extent(viewport.width)
  if (!base.width || !naturalWidth || !viewWidth) return LIGHTBOX_SCALE_MIN
  const target = Math.min(naturalWidth, viewWidth * FIT_WIDTH_VIEWPORT_RATIO)
  return clampScale(target / base.width)
}
