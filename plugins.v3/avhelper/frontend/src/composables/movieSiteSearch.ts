/**
 * 「从影片详情直达站点搜索」的一次性导航载荷（v1.1.0 阶段四，吸收 PR #3）。
 *
 * 为什么单独成文件：壳（`Console.vue`）负责发起、站点搜索视图（`SiteSearchView.vue`）
 * 负责消费，两边都要这个形状与「结果复用键」的口径；放组件里会让视图为一个类型
 * 去 import 整个壳，也会让复用的判据散成两份。
 *
 * 载荷只在**跨栏目那一次**有效：视图消费后立刻 `emit('searchConsumed')`，壳把它置空。
 */

/** 一次性导航载荷：目标编号 + 可选的演员/封面上下文（用于搜索与详情卡片回显）。 */
export interface MovieSiteSearch {
  prefillOnly?: boolean
  number: string
  actor?: string
  thumb?: string
}

export const MOVIE_SEARCH_PLACEHOLDER = '番号或关键词（如 MIDV-946）…'

/** 规则里参与「同条件结果复用」判据的关键字段（改动任一字段都该重搜）。 */
const RULE_KEY_FIELDS = [
  'res',
  'mustCnsub',
  'versionFilter',
  'preferUncensored',
  'preferAiUncensored',
  'allow4k',
  'minSeeders',
  'btFallback',
  'btMode',
  'preferPtOverBt',
] as const

/** 布尔归一（缺键与非法值都按 `false`；与 `settingsModel.pickBool` 的宽松口径不同，这里只要稳定）。 */
function flag(value: unknown): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  const text = String(value ?? '').trim().toLowerCase()
  return text === 'true' || text === '1' || text === 'on' || text === 'yes'
}

/**
 * 「同条件结果」的复用键：**目标编号 + 排序后的站点范围 + 规则关键字段**。
 *
 * 规范化约定：
 * * 编号去首尾空白并转大写（`ssis-001 ` 与 `SSIS-001` 是同一部片）；
 * * 站点范围去空白、去空项、**排序**（勾选顺序不影响结果）；
 * * 规则只取影响打分的几个字段（`res` / `mustCnsub` / `btMode` / `preferPtOverBt` …），
 *   顺序固定，所以同一个规则对象每次得到同一个键。
 *
 * 用途：从详情跳过来时，如果当前已经有一份**同条件**的成功结果，直接复用、不重发请求；
 * 用户手动点「重新搜索」仍然强制重发（那是显式意图）。
 */
export function siteSearchResultKey(number: string, sites: string[], rule: unknown): string {
  const target = String(number ?? '').trim().toUpperCase()
  const scope = (Array.isArray(sites) ? sites : [])
    .map(item => String(item ?? '').trim())
    .filter(Boolean)
    .sort()
  const source = (rule && typeof rule === 'object' ? rule : {}) as Record<string, unknown>
  const fields = RULE_KEY_FIELDS.map(key => {
    const value = source[key]
    if (key === 'res' || key === 'btMode' || key === 'versionFilter') return `${key}=${String(value ?? '').trim()}`
    if (key === 'minSeeders') return `${key}=${Number.isFinite(Number(value)) ? Number(value) : 0}`
    return `${key}=${flag(value) ? 1 : 0}`
  })
  return [target, scope.join(','), fields.join('&')].join('|')
}

/** 把载荷归一成「一定有 number、字段都是字符串」的形状（空载荷返回 `null`）。 */
export function toMovieSiteSearch(raw: unknown): MovieSiteSearch | null {
  if (!raw || typeof raw !== 'object') return null
  const source = raw as Record<string, unknown>
  const number = String(source.number ?? '').trim()
  if (!number) return null
  const out: MovieSiteSearch = { number }
  const actor = String(source.actor ?? '').trim()
  const thumb = String(source.thumb ?? '').trim()
  if (actor) out.actor = actor
  if (thumb) out.thumb = thumb
  return out
}
