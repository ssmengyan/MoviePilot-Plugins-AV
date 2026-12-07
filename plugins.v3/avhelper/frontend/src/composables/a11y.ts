/**
 * 无障碍的共用判定（FND-008）。
 *
 * 三件小事，全部是纯函数/纯取值，方便单测与样式层共用：
 * 1. `activateOnKey()`：给 `role="button"` 的 `div/td` 补上 Enter / Space 激活
 *    （原生 `<button>` 自带，不需要它）；
 * 2. `prefersReducedMotion()`：系统是否要求减弱动效；
 * 3. `scrollBehavior()`：`BackToTop` 的滚动行为据此在 `smooth` / `auto` 之间切换。
 *
 * 说明：读屏器实测无法在本地做（见审查报告的 `blocked` 项），这里只提供可静态验证的语义。
 */

/** 被视为"激活"的按键（`Spacebar` 是老浏览器的写法）。 */
export const ACTIVATION_KEYS = ['Enter', ' ', 'Spacebar'] as const

/** 这次按键是否应当激活一个 `role="button"` 元素。 */
export function isActivationKey(event: { key?: string } | null | undefined): boolean {
  const key = String(event?.key ?? '')
  return (ACTIVATION_KEYS as readonly string[]).includes(key)
}

/**
 * 键盘激活：只认 Enter / Space，命中后 `preventDefault()`（Space 默认会滚动页面）。
 *
 * 用法（模板里）：
 * `@keydown.enter.prevent="run()"` 与 `@keydown.space.prevent="run()"`，
 * 或者 `@keydown="event => activateOnKey(event, run)"`。
 */
export function activateOnKey(event: KeyboardEvent | null | undefined, run: () => void): void {
  if (!event || !isActivationKey(event)) return
  event.preventDefault()
  run()
}

/** 系统是否要求「减弱动效」（`matchMedia` 缺失时按"不要求"处理）。 */
export function prefersReducedMotion(): boolean {
  try {
    return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  } catch {
    return false
  }
}

/** 滚动行为：尊重系统的减弱动效设置。 */
export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth'
}

/**
 * 把多个标签拼成一个可访问名（去掉空段，用「·」分隔）。
 *
 * 图标按钮/卡片常用：`accessibleLabel('打开', number, title)`。
 */
export function accessibleLabel(...parts: Array<unknown>): string {
  return parts
    .map(part => String(part ?? '').trim())
    .filter(Boolean)
    .join(' · ')
}
