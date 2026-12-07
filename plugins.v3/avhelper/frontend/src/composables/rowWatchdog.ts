/**
 * 行内动作的兜底看门狗（FND-017）。
 *
 * 下载页的「取消下载 / 换资源 / 不要了 / 移除」都是"点了先转圈、等这一行自己的结论"：
 * 正常情况请求一落地就解，但宿主那条请求可能挂着不返回，于是每行起一个 `setTimeout`
 * 兜底解锁。老实现 `window.setTimeout(clear, WATCHDOG_MS)` 既没存句柄、也没在请求结算
 * 或组件卸载时 `clearTimeout` —— 组件切走（数据台是 `<component :is>` 卸载重建）之后
 * 定时器仍然挂在已销毁的组件上。
 *
 * 这里只做三件事，故意不碰 Vue：
 * - `arm(key, fire)`：给一行起兜底（同 key 重复 arm 先收掉旧的，永不叠加）；
 * - `disarm(key)`：这一行有结论了，立刻收掉（请求成功/失败都要调）；
 * - `disarmAll()`：组件卸载时一条不剩。
 *
 * 计时器可注入（单测用假时钟，不依赖真实 3 分钟）。
 */

/** 计时器的最小接口（生产用 `setTimeout` / `clearTimeout`，单测注入假实现）。 */
export interface WatchdogScheduler {
  set: (fire: () => void, ms: number) => number
  clear: (id: number) => void
}

export interface RowWatchdog {
  arm: (key: string, fire: () => void) => void
  disarm: (key: string) => void
  disarmAll: () => void
  /** 现在挂着几个（单测与调试用；业务代码不用）。 */
  size: () => number
}

const defaultScheduler: WatchdogScheduler = {
  set: (fire, ms) => (globalThis.setTimeout as unknown as (fn: () => void, ms: number) => number)(fire, ms),
  clear: id => (globalThis.clearTimeout as unknown as (id: number) => void)(id),
}

/**
 * 造一组按行记账的看门狗。
 *
 * :param timeoutMs: 兜底窗口（与 `CandTable` 同一口径：3 分钟）
 * :param fire: 超时回调（只解这一行）
 * :param scheduler: 计时器（默认 `setTimeout`；单测注入假实现）
 */
export function createRowWatchdogs(
  timeoutMs: number,
  fire: (key: string) => void,
  scheduler: WatchdogScheduler = defaultScheduler,
): RowWatchdog {
  const timers = new Map<string, number>()

  function disarm(key: string): void {
    const timer = timers.get(key)
    if (timer === undefined) return
    scheduler.clear(timer)
    timers.delete(key)
  }

  return {
    arm(key: string, run: () => void): void {
      disarm(key)
      // 先把自己从表里摘掉再回调：回调里若重新 arm 同一行，不会被随后的 delete 误删
      const id = scheduler.set(() => {
        timers.delete(key)
        run()
      }, timeoutMs)
      timers.set(key, id)
    },
    disarm,
    disarmAll(): void {
      timers.forEach(id => scheduler.clear(id))
      timers.clear()
    },
    size(): number {
      return timers.size
    },
  }
}
