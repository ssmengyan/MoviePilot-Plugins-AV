/**
 * 输入法组合态（IME）守卫（FND-009）。
 *
 * 中文输入法选词时按 Enter，浏览器会派发一次 `keydown(key="Enter")`。如果输入框把 Enter
 * 直接绑成"提交"，用户每选一次词就会误触发一次搜索 / 登录 / 保存。
 *
 * 判据两条（缺一不可）：
 * 1. `event.isComposing === true` —— 规范字段，Chrome / Firefox / Edge 支持；
 * 2. `event.keyCode === 229` —— Safari 在组合态里给的 keyCode，且 `keyup` 时 `isComposing`
 *    可能已经变回 false，只有 229 还能认出来。
 *
 * 模板里不直接写 `@keydown.enter="submit"`，而是 `@keydown.enter="onXxxEnter"`，
 * 由 `enterWithoutComposition(event, submit)` 统一过这道闸。
 */

/** 这次按键是否发生在输入法组合态里（选词中的 Enter 不该提交）。 */
export function isComposing(event: { isComposing?: boolean; keyCode?: number } | null | undefined): boolean {
  if (!event) return false
  return event.isComposing === true || event.keyCode === 229
}

/** 是否是一次"普通 Enter"（组合态之外的 Enter）。 */
export function isPlainEnter(event: { key?: string; isComposing?: boolean; keyCode?: number } | null | undefined): boolean {
  if (!event || isComposing(event)) return false
  return event.key === 'Enter' || event.keyCode === 13
}

/**
 * 组合态之外的 Enter 才执行动作。
 *
 * :param run: 提交动作（搜索 / 登录 / 保存备注…）
 */
export function enterWithoutComposition(
  event: { key?: string; isComposing?: boolean; keyCode?: number } | null | undefined,
  run: () => void,
): void {
  if (!isPlainEnter(event)) return
  run()
}
