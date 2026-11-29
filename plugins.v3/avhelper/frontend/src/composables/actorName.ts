/**
 * 演员名称的展示判据（`ActorRow` / `DetailDrawer` / `ActorsView` 共用一份）。
 *
 * 主位取 `zh || name`；辅位只在 `zh` 非空且与原名不同时取原名 —— 汉字艺名（如「河北彩花」）
 * 的中文名与原名相同，重复渲染会让同一张卡片上下印两行一样的名字。
 * 判据放这里而不是各组件里各写一遍：三处显示必须同一口径，改一处不能漏另外两处。
 */
export interface ActorNames {
  /** 主位（大字）。 */
  primary: string
  /** 辅位（小字）；空串 = 不渲染这一行。 */
  secondary: string
}

/** 把 `name`（原名）与 `zh`（中文名）拆成主位与辅位。 */
export function splitActorName(name: unknown, zh: unknown): ActorNames {
  const rawName = String(name ?? '').trim()
  const rawZh = String(zh ?? '').trim()
  if (!rawZh) return { primary: rawName, secondary: '' }
  if (rawZh === rawName) return { primary: rawZh, secondary: '' }
  return { primary: rawZh, secondary: rawName }
}
