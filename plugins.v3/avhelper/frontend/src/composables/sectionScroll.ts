/**
 * 栏目滚动位置记忆：切走再回来时回到原处。
 *
 * 滚动层由挂载点往上找（与 `BackToTop.vue` 同一套判定）：壳的内容区 `.avh-content` 天生
 * `overflow: auto`，但宿主没给它限高、或内容还不够长的时候真正滚的是整页 —— 两种布局都要能记能还。
 *
 * 只记「用户滚到过的地方」：没滚过（或滚回顶部）的栏目切回来仍是顶部，不额外动作。
 */

/** 某一刻真正在滚的那一层：`el` 可能是内层容器，也可能是整页（`window`）。 */
export interface ScrollTarget {
  el: HTMLElement | Window
  top: number
}

/** 往上找最近一个「自己滚」的祖先；`overflow: hidden` 的中间层直接跳过。 */
export function findScroller(start: HTMLElement | null): HTMLElement | null {
  let el: HTMLElement | null = start
  while (el && el !== document.body && el !== document.documentElement) {
    const overflowY = window.getComputedStyle(el).overflowY
    if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') return el
    el = el.parentElement
  }
  return null
}

/**
 * 此刻真正在滚的那一层。
 *
 * 为什么不能只看候选容器：`.avh-content` 天生带 `overflow: auto`，但它**未必真的能滚**
 * —— 宿主没给它限高、或者内容还不够长的时候，滚的是整页（本地工装换个宿主布局就会变成这样）。
 * 所以规则是「候选容器真的能滚（`scrollHeight > clientHeight`）就用它；否则用整页」，
 * 两边都动过时以**已经动了的那个**为准 —— 真机与工装因此走同一套判定。
 */
export function activeScrollTarget(scroller: HTMLElement | null): ScrollTarget {
  const winTop = window.scrollY || document.documentElement.scrollTop || 0
  const inner = scroller
  if (inner && inner.scrollHeight - inner.clientHeight > 1) {
    if (inner.scrollTop > 0 || winTop <= 0) return { el: inner, top: inner.scrollTop }
  }
  return { el: window, top: winTop }
}

/** 栏目 key → 上次离开时的滚动位置（模块级：视图卸载后仍然保留）。 */
const saved = new Map<string, number>()

/** 记下某个栏目此刻的滚动位置（栏目切走前调用）。 */
export function saveSectionScroll(key: string, start: HTMLElement | null): void {
  const name = String(key || '')
  if (!name) return
  const { top } = activeScrollTarget(findScroller(start))
  if (top > 0) saved.set(name, top)
  else saved.delete(name)
}

/**
 * 还原某个栏目的滚动位置（栏目挂载后调用）。
 *
 * 内容高度在这一拍可能还没铺满（列表来自缓存时是同步的，图片与补图之后才长高），
 * 被浏览器夹小的 `scrollTop` 用逐帧重试补上；`frames` 用完就停，不会无限打转。
 */
export function restoreSectionScroll(key: string, start: HTMLElement | null, frames = 4): void {
  const name = String(key || '')
  const target = saved.get(name)
  if (!target || target <= 0) return
  const apply = (left: number): void => {
    const { el } = activeScrollTarget(findScroller(start))
    if (el === window) window.scrollTo(0, target)
    else (el as HTMLElement).scrollTop = target
    const now = el === window ? window.scrollY : (el as HTMLElement).scrollTop
    if (Math.abs(now - target) > 2 && left > 1) {
      window.requestAnimationFrame(() => apply(left - 1))
    }
  }
  window.requestAnimationFrame(() => apply(frames))
}

/** 清掉某个栏目的记忆（该栏目的数据被清空、位置已无意义时用）。 */
export function forgetSectionScroll(key: string): void {
  saved.delete(String(key || ''))
}
