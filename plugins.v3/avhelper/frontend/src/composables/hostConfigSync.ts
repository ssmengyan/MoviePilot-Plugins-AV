/**
 * `/Config` 入口保存宿主配置后的**对账**（FND-005 ①）。
 *
 * 为什么需要它：`./Config`（插件卡片 kebab「设置」）这条路由由**宿主**执行 `PUT plugin/<id>`，
 * 我们只 `emit('save', config)`，宿主不回任何结果。旧实现发完事件就掩基准 + 弹「已保存」，
 * 宿主失败了也一样报成功。
 *
 * 现在的口径：发出去之后把配置**读回来**与提交的那份逐字段比。宿主 PUT 是异步的，
 * 所以给几次短间隔的重试；全都对不上就认为宿主没有接受这次保存（由调用方报失败、
 * 保留「● 未保存」）。两条路（宿主 PUT / 插件自己 PUT）落到同一个端点，读回来对账对两者都成立。
 */
import type { PluginConfig } from './usePluginApi'
import { normalizeHostConfig, sameHost } from './settingsModel'

export interface ConfirmHostConfigSavedOptions {
  /** 提交的那份（已经是归一化后的落库形状）。 */
  submitted: PluginConfig
  /** 读一次宿主上的当前配置（`GET plugin/<id>`）；失败返回 `null`。 */
  read: () => Promise<PluginConfig | null | undefined>
  /** 最多读几次（默认 3：宿主 PUT 通常与 `save` 事件同一拍，慢一拍也能对上）。 */
  attempts?: number
  /** 重试间隔毫秒（默认 150）。 */
  delayMs?: number
  /** 注入等待实现（单测用，避免真等待）。 */
  sleep?: (ms: number) => Promise<void>
}

/**
 * 读回来对账：与 `submitted` 一致即算宿主保存成功。
 *
 * 说明：宿主可能只在配置里放它认识的字段（`form` 里的那些），所以比较用
 * `normalizeHostConfig()` 归一后的九个字段（与设置台草稿同一份口径），多出来的键忽略。
 */
export async function confirmHostConfigSaved(
  options: ConfirmHostConfigSavedOptions,
): Promise<boolean> {
  const attempts = Math.max(1, options.attempts ?? 3)
  const delayMs = Math.max(0, options.delayMs ?? 150)
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)))
  const expected = normalizeHostConfig(options.submitted)
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt > 0) await sleep(delayMs)
    let conf: PluginConfig | null | undefined = null
    try {
      conf = await options.read()
    } catch {
      conf = null
    }
    if (conf && sameHost(normalizeHostConfig(conf), expected)) return true
  }
  return false
}
