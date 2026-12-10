/**
 * 设置台「搜索站点 · 外部 BT / 资源库接口」的草稿（FND-007）。
 *
 * 为什么状态放在**模块级**而不是 `SitesPanel.vue` 的 `ref`：设置台右栏是 `<v-else-if>`
 * 链切换的，切到别的栏目时 `SitesPanel` 整个卸载，组件内的草稿（含尚未保存的源行）
 * 会随 DOM 一起丢掉。用户的要求是「切栏不丢」；壳那边也不该再另建一份分散脏状态
 * （见 `docs/agent/pitfalls.md`「界面与前端」）。
 *
 * 与顶条「保存修改」的关系：外部源走**自己**的 `POST plugin/bt-sources`（不进宿主配置、
 * 也不进默认规则），所以它只参与 `sectionDirty('sites')`（左栏红点），不参与顶条的
 * `dirty`（顶条保存时不会提交它，把顶条点亮会误导用户）。
 *
 * 每行带一个**稳定 `uid`**：删行/上下移之后，测试连通性的「测试中」与结果仍挂回同一条源。
 * 旧实现用 `'draft-' + index` 当 key，删掉第 1 行后第 2 行的测试结果就串到上一行身上了。
 */
import { computed, ref, type Ref } from 'vue'

import {
  BT_SOURCE_MAPPING_KEYS,
  blankBtSource,
  btHeaderIssue,
  btMappingPathIssue,
  btParamIssue,
  btSourceTemplateIssue,
  btSourceUrlOk,
  str,
  toBtSourceMapping,
  toBtSourcePairs,
  toBtSources,
  type BtSourceItem,
} from './settingsModel'
import { errorText, unwrap, type PluginApi } from './usePluginApi'

/** 草稿行 = 后端形状 + 仅前端使用的稳定键。 */
export interface BtSourceRow extends BtSourceItem {
  /** 稳定行键（`bt-1` / `bt-2`…）；只在前端用，提交前剥掉。 */
  uid: string
}

/** 一行的字段级错误（字段名与后端 `valid_url()` / `normalize_sources()` 的口径一致）。 */
export interface BtSourceIssue {
  uid: string
  /** 从 1 开始的展示序号（"第 2 行"）。 */
  line: number
  /** 名称错误；空串 = 没问题。 */
  name: string
  /** 地址错误；空串 = 没问题。 */
  url: string
  /** 高级设置里的问题（请求头 / 查询参数 / 鉴权头 / 字段映射）；空串 = 没问题。 */
  advanced: string
}

let uidSeq = 0

function nextUid(): string {
  uidSeq += 1
  return `bt-${uidSeq}`
}

/** 当前草稿行（响应式，面板与 `sectionDirty` 共用这一份）。 */
const rows: Ref<BtSourceRow[]> = ref([])
/** 上次落库的内容（JSON 文本，脏标记的比较基准）。 */
const savedJson = ref('[]')
const loaded = ref(false)
const loading = ref(false)
const loadError = ref('')

/** 提交给后端的形状（剥掉 `uid`；不认识的键本来也会被后端归一掉）。 */
function toPayload(list: BtSourceRow[]): BtSourceItem[] {
  return list.map(row => ({
    id: row.id,
    name: row.name,
    protocol: row.protocol,
    url: row.url,
    apikey: row.apikey,
    authHeader: row.authHeader,
    authPrefix: row.authPrefix,
    headers: row.headers.map(item => ({ key: item.key, value: item.value })),
    params: row.params.map(item => ({ key: item.key, value: item.value })),
    mapping: { ...row.mapping },
    enabled: row.enabled,
    priority: row.priority,
    verifySsl: row.verifySsl,
  }))
}

function freshRows(raw: unknown): BtSourceRow[] {
  return toBtSources(raw).map(row => ({ ...row, uid: nextUid() }))
}

/** 用后端回的列表重填草稿（加载 / 保存成功之后）。 */
export function applyBtSources(raw: unknown): void {
  rows.value = freshRows(raw)
  savedJson.value = JSON.stringify(toPayload(rows.value))
  loaded.value = true
  loadError.value = ''
}

/** 上次落库的那一份（丢掉未保存改动）。 */
export function resetBtSourcesDraft(): void {
  let raw: unknown = []
  try {
    raw = JSON.parse(savedJson.value)
  } catch {
    raw = []
  }
  rows.value = freshRows(raw)
}

export function addBtSource(): string {
  const row: BtSourceRow = { ...blankBtSource(rows.value.length + 1), uid: nextUid() }
  rows.value = [...rows.value, row]
  return row.uid
}

/** 按 `uid` 删（不是按下标：删除时下标已经变了，按 uid 才不会删错行）。 */
export function removeBtSource(uid: string): void {
  rows.value = rows.value.filter(row => row.uid !== uid)
}

/** 上下移一位（顺序即优先级；移完统一重排 1..n）。 */
export function moveBtSource(uid: string, delta: number): void {
  const index = rows.value.findIndex(row => row.uid === uid)
  const target = index + delta
  if (index < 0 || target < 0 || target >= rows.value.length) return
  const list = [...rows.value]
  const [row] = list.splice(index, 1)
  if (!row) return
  list.splice(target, 0, row)
  rows.value = list.map((item, i) => ({ ...item, priority: i + 1 }))
}

/** 按 `uid` 打补丁（输入框逐字更新）。 */
export function patchBtSource(uid: string, patch: Partial<BtSourceItem>): void {
  rows.value = rows.value.map(row => (row.uid === uid ? { ...row, ...patch } : row))
}

/** 提交给后端的那份（无 `uid`）。 */
export function btSourcesPayload(): BtSourceItem[] {
  return toPayload(rows.value)
}

/**
 * 一行的**高级设置**问题（请求头 / 查询参数 / 鉴权头 / 字段映射），空表 = 通过。
 *
 * 与后端 `btsources.source_issues()` 同口径：保存前就能说清哪一行、哪一项不对，
 * 不必等「测试连通」撞出一个 `InvalidURL` 或悄悄丢掉整条配置。
 */
export function btAdvancedProblems(row: BtSourceItem): string[] {
  const problems: string[] = []
  row.headers.forEach((item, index) => {
    const why = btHeaderIssue(item.key, item.value)
    if (why) problems.push(`请求头第 ${index + 1} 行：${why}`)
  })
  row.params.forEach((item, index) => {
    const why = btParamIssue(item.key, item.value)
    if (why) problems.push(`查询参数第 ${index + 1} 行：${why}`)
  })
  const auth = str(row.authHeader).trim()
  const authWhy = auth ? btHeaderIssue(auth, '') : ''
  if (authWhy) problems.push(`鉴权头名：${authWhy}`)
  if (/[\r\n\u0000]/.test(str(row.authPrefix))) problems.push('鉴权头前缀不能含换行或空字符')
  for (const key of BT_SOURCE_MAPPING_KEYS) {
    const why = btMappingPathIssue(row.mapping[key])
    if (why) problems.push(`字段映射 ${key}：${why}`)
  }
  return problems
}

/** 高级设置弹窗的一句拦截文案（空串 = 通过）。 */
export function btAdvancedIssueText(row: BtSourceItem): string {
  const problems = btAdvancedProblems(row)
  return problems.length ? `高级设置有 ${problems.length} 项不合法：${problems.join('；')}` : ''
}

/**
 * 字段级校验（FND-007）：非法行**阻止保存**并在字段下写明原因，而不是像老实现那样
 * 被 `toBtSources()` 静默过滤掉再弹一句「已保存」（用户填的源就这么消失了）。
 *
 * v1.1.8 起多一类：高级设置（自定义请求头 / 查询参数 / 鉴权头 / 字段映射）也参与拦截 ——
 * 请求头能注入 CRLF、字段路径能超层，这些都不该拖到后端才发现。
 */
export function btSourceIssues(list: BtSourceRow[] = rows.value): BtSourceIssue[] {
  const issues: BtSourceIssue[] = []
  list.forEach((row, index) => {
    const name = str(row.name).trim()
    const url = str(row.url).trim()
    const templateIssue = url ? btSourceTemplateIssue(url) : ''
    const issue: BtSourceIssue = {
      uid: row.uid,
      line: index + 1,
      name: name ? '' : '名称不能为空',
      url: url
        ? (templateIssue || (btSourceUrlOk(url) ? '' : '地址必须是 http:// 或 https:// 且有主机名'))
        : '地址不能为空',
      advanced: btAdvancedProblems(row).join('；'),
    }
    if (issue.name || issue.url || issue.advanced) issues.push(issue)
  })
  return issues
}

/** 一句可读的拦截文案（「第 2 行：地址必须是…」）；空数组 = 没问题。 */
export function btIssuesText(issues: BtSourceIssue[]): string {
  if (!issues.length) return ''
  const parts = issues.map(issue => {
    const why = [issue.name, issue.url, issue.advanced].filter(Boolean).join('；')
    return `第 ${issue.line} 行${why ? `：${why}` : ''}`
  })
  return `有 ${issues.length} 行外部源不合法，未保存。${parts.join('；')}`
}

/** 键值表归一（弹窗「应用」时用：丢掉名称空掉的行，值转字符串）。 */
export function normalizeBtPairs(raw: unknown): { key: string; value: string }[] {
  return toBtSourcePairs(raw)
}

/** 字段映射归一（弹窗「应用」时用：只留已知键、去空白）。 */
export function normalizeBtMapping(raw: unknown) {
  return toBtSourceMapping(raw)
}

/**
 * 高级设置弹窗点「应用」时写回主草稿的那份补丁（v1.1.8）。
 *
 * 只包含弹窗能改的字段：协议 / 地址 / 鉴权 / 请求头 / 参数 / 映射 / 证书开关 ——
 * 名称、API Key、启停与优先级永远不动（模板也不该把这些冲掉）。
 */
export function btAdvancedPatch(row: BtSourceItem): Partial<BtSourceItem> {
  return {
    protocol: row.protocol,
    url: str(row.url).trim(),
    authHeader: str(row.authHeader).trim(),
    authPrefix: str(row.authPrefix),
    headers: normalizeBtPairs(row.headers),
    params: normalizeBtPairs(row.params),
    mapping: normalizeBtMapping(row.mapping),
    verifySsl: row.verifySsl,
  }
}

/** 草稿与已保存的是否不同（含"只改了顺序"）。 */
export const btDirty = computed(
  () => JSON.stringify(btSourcesPayload()) !== savedJson.value,
)

export const btLoaded = loaded
export const btLoading = loading
export const btLoadError = loadError

/**
 * 读一次 `GET plugin/bt-sources`。请求器由面板传入（壳已经补好插件实例 id）。
 *
 * 已经加载过就直接返回：切栏回来不该把未保存的草稿又用服务端那份覆盖掉。
 *
 * :param force: `true` = 忽略已加载标记，强制重读（面板上的「刷新」用）。
 */
export async function loadBtSources(
  api: PluginApi | null | undefined,
  force = false,
): Promise<void> {
  if (!api || typeof api.get !== 'function') return
  if (loaded.value && !force) return
  loading.value = true
  loadError.value = ''
  try {
    const payload: any = unwrap<any>(await api.get('plugin/bt-sources')) || {}
    applyBtSources(payload.sources)
  } catch (err) {
    loadError.value = errorText(err)
  } finally {
    loading.value = false
  }
}

/** 部署/测试用：把整份草稿打回初始态（生产代码不调用）。 */
export function resetBtSourcesModule(): void {
  uidSeq = 0
  rows.value = []
  savedJson.value = '[]'
  loaded.value = false
  loading.value = false
  loadError.value = ''
}

export { rows as btRows }
