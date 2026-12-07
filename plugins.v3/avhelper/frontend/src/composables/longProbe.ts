/**
 * 长图探针的「同一拍去重」闸（FND-013）。
 *
 * 详情抽屉有**两个** watch 都会调 `loadLong(false)`：
 * 1. `[open, activeNumber, id]` —— 打开/换片；
 * 2. `[activeNumber, cover, thumb, longimage]` —— 详情到位或地址变化。
 *
 * 命中缓存打开时两条 watch 会在**同一拍**（同一次 flush）里各调一次：轻则两次
 * `new Image()` 预载同一张图、后一次把前一次令牌作废；重则两次 `/longimage` 请求。
 *
 * 这里只做一件事：同一部片在**同一拍内**只放行第一次。下一拍（详情真的变了、
 * 用户点重试）照常放行 —— 所以不是"把第二次永久吞掉"，只是把重复触发合并。
 */

/** 默认的"这一拍结束"调度：`queueMicrotask` 在所有同步 watcher 回调之后才跑。 */
const defaultSchedule = (fire: () => void): void => {
  if (typeof queueMicrotask === 'function') queueMicrotask(fire)
  else void Promise.resolve().then(fire)
}

export interface LongProbeGate {
  /** 申请放行；同一部片在同一拍内第二次调用返回 `false`。 */
  enter: (number: string) => boolean
  /** 清空当前闸（换片重置、或用户强制「重试 / 重新抓取」时用）。 */
  reset: () => void
}

/**
 * 造一张闸。
 *
 * :param schedule: "这一拍结束"的调度器（单测注入可控实现）
 */
export function createLongProbeGate(schedule: (fire: () => void) => void = defaultSchedule): LongProbeGate {
  let current = ''

  function clearWhenDone(number: string): void {
    schedule(() => {
      if (current === number) current = ''
    })
  }

  return {
    enter(number: string): boolean {
      const key = String(number || '')
      if (!key) return false
      if (current === key) return false
      current = key
      clearWhenDone(key)
      return true
    },
    reset(): void {
      current = ''
    },
  }
}
