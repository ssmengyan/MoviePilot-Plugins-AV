/**
 * 浮层 Escape 栈（FND-006）。
 *
 * 断言的是「一次 Esc 只关最上层」这条顺序语义：栈顶消费之后，底层浮层**收不到**这次按键，
 * 并且真的 `stopImmediatePropagation()`（只 preventDefault 挡不住同一次按键的其它监听）。
 *
 * 组件在 node 环境挂不上（见 `vitest.config.ts`），所以这里直接对栈派发键盘事件，
 * 再用源码契约盯住三个浮层确实改走 `useEscLayer`（不再各写一份 document 监听）。
 */
import { describe, expect, it, vi } from 'vitest'

import { createEscStack, dispatchEsc, type EscKeyEvent, type EscLayerHandler } from '../src/composables/escStack'
import detailDrawerSrc from '../src/components/detail/DetailDrawer.vue?raw'
import lightboxSrc from '../src/components/detail/Lightbox.vue?raw'
import notifyDrawerSrc from '../src/components/detail/NotifyDrawer.vue?raw'

function escapeEvent(): Required<Pick<EscKeyEvent, 'preventDefault' | 'stopImmediatePropagation'>> & EscKeyEvent {
  return { key: 'Escape', preventDefault: vi.fn(), stopImmediatePropagation: vi.fn() }
}

describe('escStack：一次 Escape 只交给最上层', () => {
  it('灯箱开着时：Esc 关灯箱，详情抽屉的监听收不到（且事件被停止传播）', () => {
    const stack = createEscStack()
    const drawer = vi.fn<EscLayerHandler>(() => 'consume')
    const lightbox = vi.fn<EscLayerHandler>(() => 'consume')
    stack.push(drawer)
    stack.push(lightbox)

    const event = escapeEvent()
    expect(dispatchEsc(stack, event)).toBe(true)
    expect(lightbox).toHaveBeenCalledTimes(1)
    expect(drawer).not.toHaveBeenCalled()
    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(event.stopImmediatePropagation).toHaveBeenCalledTimes(1)
  })

  it('灯箱关掉（出栈）之后：下一次 Esc 才轮到抽屉', () => {
    const stack = createEscStack()
    const drawer = vi.fn<EscLayerHandler>(() => 'consume')
    const lightbox = vi.fn<EscLayerHandler>(() => 'consume')
    stack.push(drawer)
    const release = stack.push(lightbox)

    dispatchEsc(stack, escapeEvent())
    expect(drawer).not.toHaveBeenCalled()

    release()
    const event = escapeEvent()
    expect(dispatchEsc(stack, event)).toBe(true)
    expect(lightbox).toHaveBeenCalledTimes(1)   // 没有第二次
    expect(drawer).toHaveBeenCalledTimes(1)
    expect(event.stopImmediatePropagation).toHaveBeenCalledTimes(1)
  })

  it('出栈函数幂等：重复调用不会把上层也摘掉', () => {
    const stack = createEscStack()
    const lower = vi.fn<EscLayerHandler>(() => 'consume')
    const upper = vi.fn<EscLayerHandler>(() => 'consume')
    stack.push(lower)
    const release = stack.push(upper)
    release()
    release()
    expect(stack.size()).toBe(1)
    dispatchEsc(stack, escapeEvent())
    expect(lower).toHaveBeenCalledTimes(1)
    expect(upper).not.toHaveBeenCalled()
  })

  it('非 Escape 键完全不碰（方向键仍由灯箱自己的监听处理）', () => {
    const stack = createEscStack()
    const handler = vi.fn<EscLayerHandler>(() => 'consume')
    stack.push(handler)
    const event: EscKeyEvent = { key: 'ArrowLeft', preventDefault: vi.fn() }
    expect(dispatchEsc(stack, event)).toBe(false)
    expect(handler).not.toHaveBeenCalled()
    expect(event.preventDefault).not.toHaveBeenCalled()
  })

  it("栈顶返回 'pass'：不消费、不阻断，但也不叫醒下层（交给宿主自己的模态框）", () => {
    const stack = createEscStack()
    const drawer = vi.fn<EscLayerHandler>(() => 'consume')
    const hostConfirm = vi.fn<EscLayerHandler>(() => 'pass')
    stack.push(drawer)
    stack.push(hostConfirm)

    const event = escapeEvent()
    expect(dispatchEsc(stack, event)).toBe(false)
    expect(hostConfirm).toHaveBeenCalledTimes(1)
    expect(drawer).not.toHaveBeenCalled()
    expect(event.stopImmediatePropagation).not.toHaveBeenCalled()
  })

  it('空栈不消费（设置窗口这类纯 Vuetify 弹窗保持原生 Esc 行为）', () => {
    const stack = createEscStack()
    const event = escapeEvent()
    expect(dispatchEsc(stack, event)).toBe(false)
    expect(event.stopImmediatePropagation).not.toHaveBeenCalled()
  })
})

describe('三个浮层改走 escStack（源码契约）', () => {
  it('灯箱：Esc 不再自己监听，交给栈（方向键仍在自己的监听里）', () => {
    expect(lightboxSrc).toContain('useEscLayer(')
    expect(lightboxSrc).not.toContain("event.key === 'Escape'")
    expect(lightboxSrc).toContain("event.key === 'ArrowLeft'")
  })

  it('详情抽屉与通知抽屉：Esc 走 useEscLayer，不再是各自挂 document 监听', () => {
    for (const src of [detailDrawerSrc, notifyDrawerSrc]) {
      expect(src).toContain('useEscLayer(')
      expect(src).not.toContain("document.addEventListener('keydown', onKeydown, true)")
    }
  })

  it('备注弹窗与清空确认框：各自在栈上（备注弹窗压栈、通知抽屉在确认时让位）', () => {
    expect(detailDrawerSrc).toContain('useEscLayer(() => memoryDialog.value')
    expect(notifyDrawerSrc).toContain("if (confirming.value) return 'pass'")
  })
})
