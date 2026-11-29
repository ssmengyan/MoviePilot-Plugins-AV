/**
 * 灯箱缩放与平移的几何口径（`src/composables/lightboxMath.ts`）。
 *
 * 断言的是**具体数值与边界**：`1x` 时不允许位移、放大后不能拖出图片边界、超长图能拖到最顶部、
 * 光标锚点缩放前后该点对应的图像坐标不变。组件只把事件坐标交给这些函数，所以这里锁住算式
 * 就等于锁住了滚轮缩放与拖拽平移的行为。
 */
import { describe, expect, it } from 'vitest'

import {
  LIGHTBOX_SCALE_MAX,
  TALL_IMAGE_RATIO,
  baseDisplaySize,
  clampPan,
  fitWidthScale,
  maxPan,
  zoomAt,
} from '../src/composables/lightboxMath'

/** 普通横图：1280×720。 */
const NORMAL = { width: 1280, height: 720 }
/** 真实长缩略图：1224×5817（javdb 预览图的实测尺寸）。 */
const TALL = { width: 1224, height: 5817 }
/** 视口：1600×900。 */
const VIEW = { width: 1600, height: 900 }

describe('baseDisplaySize（1x 的基准渲染尺寸）', () => {
  it('小于视口上限时按原始尺寸显示，不做放大', () => {
    expect(baseDisplaySize(VIEW, NORMAL)).toEqual({ width: 1280, height: 720 })
    expect(baseDisplaySize(VIEW, { width: 320, height: 240 })).toEqual({ width: 320, height: 240 })
  })

  it('长图按高度上限 92vh 等比压缩（1224×5817 → 高 828）', () => {
    const size = baseDisplaySize(VIEW, TALL)
    expect(size.height).toBeCloseTo(828, 6)
    expect(size.width).toBeCloseTo(174.226, 2)
  })

  it('宽高未知（图片尚未加载）时返回 0', () => {
    expect(baseDisplaySize(VIEW, { width: 0, height: 0 })).toEqual({ width: 0, height: 0 })
  })
})

describe('clampPan（平移边界）', () => {
  it('缩放为 1 时两轴恒为 0，与传入的位移无关', () => {
    expect(clampPan(1, 999, -999, VIEW, NORMAL)).toEqual({ x: 0, y: 0 })
    expect(clampPan(1, 999, -999, VIEW, TALL)).toEqual({ x: 0, y: 0 })
  })

  it('放大后夹在放大后的超出量之内（1280×720 @2x → 横向 ±480、纵向 ±270）', () => {
    expect(maxPan(2, VIEW, NORMAL)).toEqual({ x: 480, y: 270 })
    expect(clampPan(2, 9999, -9999, VIEW, NORMAL)).toEqual({ x: 480, y: -270 })
    expect(clampPan(2, -120, 200, VIEW, NORMAL)).toEqual({ x: -120, y: 200 })
  })

  it('超长图放大后可纵向拖到最顶部（panY = maxPanY 即上边缘贴视口上边缘）', () => {
    expect(maxPan(1, VIEW, TALL)).toEqual({ x: 0, y: 0 })
    const limit = maxPan(2, VIEW, TALL)
    // 828 × 2 = 1656，超出视口高度 900 的部分上下各 378
    expect(limit.y).toBeCloseTo(378, 6)
    expect(limit.x).toBe(0)
    expect(clampPan(2, 0, 99999, VIEW, TALL)).toEqual({ x: 0, y: limit.y })
  })

  it('倍数超过上限时按 8 计算边界', () => {
    expect(maxPan(99, VIEW, NORMAL)).toEqual(maxPan(LIGHTBOX_SCALE_MAX, VIEW, NORMAL))
    expect(maxPan(99, VIEW, NORMAL).x).toBe(4320)
  })
})

describe('zoomAt（以光标为锚点缩放）', () => {
  it('同一光标位置缩放前后对应的图像坐标不变', () => {
    const pan = { x: 100, y: -40 }
    const offset = { x: 300, y: 200 }
    const next = zoomAt(2, pan, offset, 1.18, VIEW, NORMAL)
    const before = (offset.x - pan.x) / 2
    const after = (offset.x - next.pan.x) / next.scale
    expect(after).toBeCloseTo(before, 9)
  })

  it('1.18 倍缩放的落点数值（2x → 2.36x，平移由 (100,-40) 变为 (64,-83.2)）', () => {
    const next = zoomAt(2, { x: 100, y: -40 }, { x: 300, y: 200 }, 1.18, VIEW, NORMAL)
    expect(next.scale).toBeCloseTo(2.36, 10)
    expect(next.pan.x).toBeCloseTo(64, 10)
    expect(next.pan.y).toBeCloseTo(-83.2, 10)
  })

  it('缩放结果超过边界时夹回边界', () => {
    const next = zoomAt(1.5, { x: 0, y: 0 }, { x: 5000, y: 0 }, 5, VIEW, NORMAL)
    expect(next.scale).toBeCloseTo(7.5, 10)
    expect(next.pan.x).toBe(-4000)
  })

  it('缩到 1.03 以下直接回到 1 并复位平移', () => {
    expect(zoomAt(1, { x: 0, y: 0 }, { x: 120, y: 60 }, 1 / 1.18, VIEW, NORMAL))
      .toEqual({ scale: 1, pan: { x: 0, y: 0 } })
    expect(zoomAt(1.05, { x: 30, y: -10 }, { x: 120, y: 60 }, 1 / 1.18, VIEW, NORMAL))
      .toEqual({ scale: 1, pan: { x: 0, y: 0 } })
  })

  it('倍数夹在 [1, 8] 内', () => {
    expect(zoomAt(7.5, { x: 0, y: 0 }, { x: 0, y: 0 }, 1.18, VIEW, NORMAL).scale)
      .toBe(LIGHTBOX_SCALE_MAX)
    expect(zoomAt(1, { x: 0, y: 0 }, { x: 0, y: 0 }, 1, VIEW, NORMAL).scale).toBe(1)
  })
})

describe('fitWidthScale（适应宽）', () => {
  it('长图取「渲染宽度 = min(原始宽度, 视口宽 × 0.78)」的倍数', () => {
    // 目标宽度 1224（小于 1600 × 0.78 = 1248），基准宽度 174.226 → 7.025 倍
    expect(fitWidthScale(TALL, VIEW)).toBeCloseTo(7.025, 3)
  })

  it('普通横图算出的倍数小于 1，按 1 处理（保持原样）', () => {
    // 目标宽度 1248，基准宽度 1280 → 0.975
    expect(fitWidthScale(NORMAL, VIEW)).toBe(1)
  })

  it('窄视口下仍不超过上限 8', () => {
    expect(fitWidthScale(TALL, { width: 400, height: 800 })).toBeLessThanOrEqual(LIGHTBOX_SCALE_MAX)
  })
})

describe('长图判据（naturalHeight / naturalWidth > 2.2）', () => {
  it('1224×5817 判为长图，1280×720 判为普通图', () => {
    expect(TALL.height / TALL.width).toBeGreaterThan(TALL_IMAGE_RATIO)
    expect(NORMAL.height / NORMAL.width).toBeLessThan(TALL_IMAGE_RATIO)
  })
})
