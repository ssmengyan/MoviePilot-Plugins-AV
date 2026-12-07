/**
 * 把「某个浮层是否打开」接到 Escape 栈上（FND-006 的组件侧入口）。
 *
 * 用法（组件 `setup()` 里，紧跟 `open` 状态定义之后）：
 * ```ts
 * useEscLayer(() => props.open, () => { emit('close'); return 'consume' })
 * ```
 * 打开时压栈、关闭时出栈、组件卸载时兜底出栈 —— 组件里不再手写
 * `document.addEventListener('keydown', ..., true)`，也不用判断其它浮层。
 */
import { onScopeDispose, watch } from 'vue'

import {
  pushEscBarrier,
  pushEscLayer,
  type EscLayerHandler,
} from './escStack'

export function useEscLayer(active: () => boolean, handler: EscLayerHandler): void {
  let release: (() => void) | null = null
  const stop = watch(
    active,
    (open) => {
      if (open) {
        if (!release) release = pushEscLayer(handler)
        return
      }
      if (release) {
        release()
        release = null
      }
    },
    // 同步：同一拍里「关一个、开一个」时顺序必须是确定的（后打开的在栈顶）。
    { immediate: true, flush: 'sync' },
  )
  onScopeDispose(() => {
    stop()
    if (release) release()
    release = null
  })
}

/** 同 `useEscLayer`，但挂的是"让位闸"（见 `escStack.pushEscBarrier`）。 */
export function useEscBarrier(active: () => boolean): void {
  let release: (() => void) | null = null
  const stop = watch(
    active,
    (on) => {
      if (on) {
        if (!release) release = pushEscBarrier()
        return
      }
      if (release) {
        release()
        release = null
      }
    },
    { immediate: true, flush: 'sync' },
  )
  onScopeDispose(() => {
    stop()
    if (release) release()
    release = null
  })
}
