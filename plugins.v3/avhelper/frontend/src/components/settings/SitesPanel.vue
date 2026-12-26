<script setup lang="ts">
/**
 * 设置台 · 搜索站点。
 *
 * **用户明确要求：不要把十几个站点平铺在主界面上。** 主界面只回显当前搜索范围
 * （「当前搜索范围：馒头、Rousi」/「全部站点」），勾选、筛选、排序全在弹窗里做：
 *   - 「选择站点」：全选 / 全不选 / 按名字筛选 / 逐项勾选 → 写入 `rule.sites`；
 *   - 「优先站点」：先勾（默认沿用 `rule.sites`），再上下移排序 → 写入 `rule.prefSites`。
 *
 * 数据归属：插件自管（默认规则里的 `sites` / `prefSites`），点「保存修改」才真正落库。
 *
 * 弹窗用 Vuetify 的 `v-dialog`（`attach="body"`，躲开宿主卡片的层叠上下文），
 * 不用注入的 `moviepilot:dialog`：设计文档 §4 明确两者二选一，而这两个弹窗自带数据、
 * 不需要宿主托管的复杂表单；宿主弹窗只留给「确认」这种简单场景（见 useHostDialogs）。
 */
import { computed, onMounted, ref } from 'vue'
import {
  BT_SOURCE_MAPPING_KEYS,
  blankBtSource,
  btSourceTemplateIssue,
  btSourceUrlOk,
  str,
  type BtSourceItem,
  type BtSourceMapping,
  type SiteOption,
} from '../../composables/settingsModel'
import { BT_SOURCE_TEMPLATES, applyBtSourceTemplate } from '../../composables/btSourceTemplates'
import {
  addBtSource as addBtRow,
  applyBtSources,
  btAdvancedIssueText,
  btAdvancedPatch,
  btDirty,
  btIssuesText,
  btLoadError,
  btLoading,
  btRows,
  btSourceIssues,
  btSourcesPayload,
  loadBtSources,
  moveBtSource as moveBtRow,
  patchBtSource as patchBtRow,
  removeBtSource as removeBtRow,
  type BtSourceIssue,
} from '../../composables/btSourcesDraft'
import {
  errorText,
  hostToast,
  unwrap,
  type HostToast,
  type PluginApi,
} from '../../composables/usePluginApi'

const props = defineProps<{
  /** 搜索范围站点；空数组 = 全部站点。 */
  sites: string[]
  /** 优先站点（顺序有意义：命中即停）。 */
  prefSites: string[]
  /** 宿主索引器清单（`/bootstrap.sites`）。 */
  options: SiteOption[]
  /** 站点清单是否已经拿到（区分「没选」与「还没加载」）。 */
  loaded: boolean
  /** 宿主请求器（壳已补插件实例 id）：外部 BT 源那几张卡片走它。 */
  api?: PluginApi | null
  /** 宿主 toast（`moviepilot:toast` 注入），拿不到时静默降级。 */
  toast?: unknown
}>()

const emit = defineEmits<{
  (event: 'saveStatus', status: string): void
  (event: 'update:sites', value: string[]): void
  (event: 'update:prefSites', value: string[]): void
}>()

/** 主界面回显：空 = 全部已配置站点。 */
const scopeText = computed(() =>
  props.sites.length ? props.sites.join('、') : '全部站点',
)

const prefText = computed(() =>
  props.prefSites.length ? props.prefSites.join(' › ') : '未设置（按站点清单顺序）',
)

/* ---------- 外部 BT / 资源库源（v1.1.0 阶段三） ---------- *
 *
 * 这组配置**不进宿主配置**：它存在插件自管的 kv（`POST plugin/bt-sources`），
 * 所以有自己的「保存外部源」按钮，不跟设置台顶条的「保存修改」混在一起
 * （但**参与** `sectionDirty('sites')`，见 `btSourcesDraft.ts`）。
 * 地址必须是 http/https（与后端 `btsources.valid_url()` 同口径），保存时后端还会再归一一次。
 *
 * FND-007 的两条硬口径：
 * 1. 每行有稳定 `uid`（模块级草稿里生成），删行/上下移之后「测试中」与测试结果仍挂在同一条源上；
 *    旧实现用 `'draft-' + index`，删掉第 1 行后第 2 行的结果就串到上一行；
 * 2. **非法行不再被静默过滤**：保存前先 `btSourceIssues()` 校验，有错就阻止保存 + 字段级标红，
 *    并说清是第几行、哪个字段 —— 旧实现把非法行丢掉后照样弹「已保存」，用户填的源就这么没了。
 */
const t = hostToast((props.toast ?? null) as HostToast | null)

/** 模块级草稿（`btSourcesDraft.ts`）：切栏卸载后不丢，`sectionDirty('sites')` 也读它。 */
const btSources = btRows
const btSaving = ref(false)
const btSaveError = ref('')
/** 上一次保存时算出来的字段级错误（按 uid 索引到行）。 */
const btIssues = ref<BtSourceIssue[]>([])
const btTesting = ref<Record<string, boolean>>({})
const btTest = ref<Record<string, { ok: boolean; warn?: boolean; text: string }>>({})

const PROTOCOL_ITEMS = [
  { value: 'json', title: 'JSON API' },
  { value: 'torznab', title: 'Torznab' },
  { value: 'custom', title: '自定义 REST' },
]

/** 鉴权头下拉（也允许直接输入自定义头名：`v-combobox`）。 */
const AUTH_HEADER_CHOICES = ['X-API-Key', 'Authorization']

/** 模板下拉（`BT_SOURCE_TEMPLATES` 是唯一真值，后端没有内置适配器）。 */
const TEMPLATE_ITEMS = BT_SOURCE_TEMPLATES.map(item => (
  { value: item.key, title: item.label }
))

/** JSON API 的占位符提示（v1.1.8）：用户不知道可以写占位符，就会多拼一个 `&q=`。 */
function urlHint(row: BtSourceItem): string {
  if (row.protocol === 'torznab') return '标准 Torznab 地址，检索时会补 t=search&q=；API Key 走查询参数 apikey'
  if (row.protocol === 'custom') return 'URL 模板：{code} / {keyword} / {q} 等价；额外参数与字段映射在「高级设置」里'
  return '支持 {code} / {keyword} 占位符；不写占位符才默认追加 ?q='
}

/** API Key 的发送方式（按协议说清楚，Torznab 的老文案是错的）。 */
function apikeyPlaceholder(row: BtSourceItem): string {
  if (row.protocol === 'torznab') return '随查询参数 apikey 发送，不进日志'
  const header = str(row.authHeader).trim() || 'X-API-Key'
  return `只随鉴权头 ${header} 发送，不进日志`
}

/** 一行高级设置的摘要（主列表只显示计数，不把表格铺开）。 */
function advancedSummary(row: BtSourceItem): string {
  const parts: string[] = []
  if (row.headers.length) parts.push(`请求头 ${row.headers.length}`)
  if (row.params.length) parts.push(`参数 ${row.params.length}`)
  const mapped = BT_SOURCE_MAPPING_KEYS.filter(key => str(row.mapping[key]).trim()).length
  if (mapped) parts.push(`映射 ${mapped} 项`)
  return parts.length ? `高级：${parts.join(' · ')}` : ''
}

const btError = computed(() => btSaveError.value || btLoadError.value)

const btIssueMap = computed<Record<string, BtSourceIssue>>(() => {
  const map: Record<string, BtSourceIssue> = {}
  for (const issue of btIssues.value) map[issue.uid] = issue
  return map
})

/** 名称字段的错误文案（空串 = 没问题）。 */
function nameError(uid: string): string {
  return btIssueMap.value[uid]?.name || ''
}

/** 地址字段的错误文案（空串 = 没问题）。 */
function urlError(uid: string): string {
  return btIssueMap.value[uid]?.url || ''
}

/** 高级设置（请求头 / 参数 / 鉴权头 / 映射）的错误文案；空串 = 没问题。 */
function advancedError(uid: string): string {
  return btIssueMap.value[uid]?.advanced || ''
}

/** 改过的行不再保留上一次保存时的红字（否则用户改了还一直红着）。 */
function dropIssue(uid: string): void {
  if (!btIssues.value.some(issue => issue.uid === uid)) return
  btIssues.value = btIssues.value.filter(issue => issue.uid !== uid)
}

function addBtSource(): void {
  btSaveError.value = ''
  addBtRow()
}

/** 按 `uid` 删（不是按下标）：顺手清掉这一行的测试态，别的行不受影响。 */
function removeBtSource(uid: string): void {
  removeBtRow(uid)
  dropIssue(uid)
  const testing = { ...btTesting.value }
  delete testing[uid]
  btTesting.value = testing
  const result = { ...btTest.value }
  delete result[uid]
  btTest.value = result
}

/** 上下移一位（顺序即优先级；移完统一重排 1..n）。 */
function moveBtSource(uid: string, delta: number): void {
  moveBtRow(uid, delta)
}

/** 输入框逐字更新（名称 / 地址 / 协议 / 优先级 / 开关）。 */
function patchBtSource(uid: string, patch: Partial<BtSourceItem>): void {
  patchBtRow(uid, patch)
  dropIssue(uid)
}

async function testBtSource(uid: string): Promise<void> {
  const client = props.api
  const row = btSources.value.find(item => item.uid === uid)
  if (!row || !client || typeof client.post !== 'function') return
  // 请求体不带前端专用键 `uid`（后端只认它自己的字段，多传也无害，但没必要）。
  const { uid: _uid, ...source } = row
  btTesting.value = { ...btTesting.value, [uid]: true }
  try {
    const payload: any = unwrap<any>(
      await client.post('plugin/bt-sources/test', { source }),
    ) || {}
    const detail = str(payload.message).trim()
    if (payload.ok) {
      btTest.value = {
        ...btTest.value,
        // 后端现在会给「有效可下载 N 条」与字段映射告警，直接用它的文案
        [uid]: {
          ok: true,
          // 连通正常但一条可下载的都没有：后端给 warn，界面按警告色画
          warn: payload.warn === true,
          text: detail
            || `连通正常 · ${str(payload.count)} 条 · ${str(payload.elapsedMs)} ms`,
        },
      }
    } else {
      btTest.value = {
        ...btTest.value,
        [uid]: { ok: false, text: str(payload.message) || '测试失败' },
      }
    }
  } catch (err) {
    btTest.value = { ...btTest.value, [uid]: { ok: false, text: errorText(err) } }
  } finally {
    const next = { ...btTesting.value }
    delete next[uid]
    btTesting.value = next
  }
}

/* ---------- 高级设置弹窗（v1.1.8） ----------
 *
 * 主列表保持精简（防堆砌约定）：请求头 / 查询参数 / 字段映射 / 证书开关全在这个弹窗里，
 * 并且改的是**草稿的深拷贝**，点「应用」才写回模块级草稿，取消不影响主列表。
 */
const advOpen = ref(false)
const advUid = ref('')
const advDraft = ref<BtSourceItem>(blankBtSource())
const advError = ref('')
const advTemplate = ref('')
const advMappingOpen = ref(false)

const advTemplateHint = computed(() => {
  const found = BT_SOURCE_TEMPLATES.find(item => item.key === advTemplate.value)
  return found ? found.hint : ''
})

/** 弹窗里已填的映射项数（折叠时也能看出配了几项）。 */
const advMappedCount = computed(
  () => BT_SOURCE_MAPPING_KEYS.filter(key => str(advDraft.value.mapping[key]).trim()).length,
)

/** 字段映射的逐项标签（与后端 `MAPPING_FIELDS` 同集合）。 */
const MAPPING_FIELDS: Array<{ key: keyof BtSourceMapping; label: string; hint: string }> = [
  { key: 'listPath', label: '列表路径', hint: '如 data.items / result.rows（最多 6 层）' },
  { key: 'title', label: '标题', hint: '如 title / name' },
  { key: 'magnet', label: '磁力', hint: '如 magnet / magnet_url' },
  { key: 'downloadUrl', label: '种子直链', hint: '如 download_url / files.0.url' },
  { key: 'hash', label: 'Info Hash', hint: '如 info_hash（40 位十六进制）' },
  { key: 'size', label: '体积', hint: '如 size / file_size' },
  { key: 'seeders', label: '做种', hint: '如 seeders / seed_count' },
  { key: 'pubdate', label: '发布时间', hint: '如 published_at / pubdate' },
  { key: 'pageUrl', label: '详情页', hint: '如 detail_url / page_url' },
]

/** 深拷贝一行（含键值表与映射），弹窗的取消才能真正丢掉改动。 */
function cloneBtRow(row: BtSourceItem): BtSourceItem {
  return {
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
  }
}

function openAdvanced(uid: string): void {
  const row = btSources.value.find(item => item.uid === uid)
  if (!row) return
  advUid.value = uid
  advDraft.value = cloneBtRow(row)
  advError.value = ''
  advTemplate.value = ''
  advMappingOpen.value = false
  advOpen.value = true
}

function addHeaderRow(): void {
  advDraft.value.headers.push({ key: '', value: '' })
}

function removeHeaderRow(index: number): void {
  advDraft.value.headers.splice(index, 1)
}

function addParamRow(): void {
  advDraft.value.params.push({ key: '', value: '' })
}

function removeParamRow(index: number): void {
  advDraft.value.params.splice(index, 1)
}

/** 把模板铺进弹窗草稿（不改名称 / API Key / 启停 / 优先级）。 */
function fillTemplate(): void {
  if (!advTemplate.value) return
  advDraft.value = applyBtSourceTemplate(advDraft.value, advTemplate.value)
  advError.value = ''
}

/** 「应用」：先校验（模板 / 请求头 / 参数 / 鉴权头 / 映射），通过了才写回主草稿。 */
function applyAdvanced(): void {
  const row = advDraft.value
  const url = str(row.url).trim()
  const templateIssue = btSourceTemplateIssue(url)
  if (!url) advError.value = '接口地址不能为空'
  else if (templateIssue) advError.value = templateIssue
  else if (!btSourceUrlOk(url)) advError.value = '地址必须是 http:// 或 https:// 且有主机名'
  else advError.value = btAdvancedIssueText(row)
  if (advError.value) return
  patchBtRow(advUid.value, btAdvancedPatch(row))
  dropIssue(advUid.value)
  advOpen.value = false
}

async function saveBtSources(): Promise<void> {
  const client = props.api
  if (!client || typeof client.post !== 'function') {
    t.warning('宿主请求器不可用')
    return
  }
  // FND-007：非法行拦在本地，不再"过滤掉再报成功"。
  const issues = btSourceIssues()
  btIssues.value = issues
  if (issues.length) {
    emit('saveStatus', '请检查配置')
    btSaveError.value = btIssuesText(issues)
    t.warning(btSaveError.value)
    return
  }
  emit('saveStatus', '保存中')
  btSaving.value = true
  btSaveError.value = ''
  try {
    const payload: any = unwrap<any>(
      await client.post('plugin/bt-sources', { sources: btSourcesPayload() }),
    ) || {}
    if (payload.success === false) {
      btSaveError.value = str(payload.message) || '保存失败'
      t.warning(btSaveError.value)
      return
    }
    applyBtSources(payload.sources)
    btIssues.value = []
    btTesting.value = {}
    btTest.value = {}
    t.success(str(payload.message) || '外部源已保存')
  } catch (err) {
    btSaveError.value = errorText(err)
    t.warning(`保存失败：${btSaveError.value}`)
  } finally {
    emit('saveStatus', btSaveError.value ? '保存失败' : '已保存')
    btSaving.value = false
  }
}

/**
 * 挂载时读一次（模块级草稿已加载过就不重读：切栏回来不该把未保存的草稿用服务端那份覆盖）。
 * 首次读失败时 `btLoadError` 会画在面板上，草稿（空表）仍可编辑。
 */
onMounted(() => {
  void loadBtSources(props.api)
})

/* ---------- 选择站点弹窗 ---------- */
const pickOpen = ref(false)
const pickQuery = ref('')
const pickDraft = ref<string[]>([])

const filteredOptions = computed(() => {
  const keyword = pickQuery.value.trim().toLowerCase()
  const list = props.options.filter(item => item.name)
  if (!keyword) return list
  return list.filter(item =>
    `${item.name} ${item.adapter || ''} ${item.adapterLabel || ''}`.toLowerCase().includes(keyword),
  )
})

function openPick(): void {
  pickDraft.value = [...props.sites]
  pickQuery.value = ''
  pickOpen.value = true
}

function pickToggle(name: string): void {
  const index = pickDraft.value.indexOf(name)
  if (index >= 0) pickDraft.value.splice(index, 1)
  else pickDraft.value.push(name)
}

function pickAll(): void {
  // 只对「当前筛选出来的」做全选，方便先筛再选。
  const names = filteredOptions.value.map(item => item.name)
  pickDraft.value = Array.from(new Set([...pickDraft.value, ...names]))
}

function pickNone(): void {
  const names = new Set(filteredOptions.value.map(item => item.name))
  pickDraft.value = pickDraft.value.filter(name => !names.has(name))
}

function pickConfirm(): void {
  // 顺序按站点清单排，免得勾选顺序影响存库内容。
  const order = new Map(props.options.map((item, index) => [item.name, index]))
  emit('update:sites', [...pickDraft.value].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)))
  pickOpen.value = false
}

/* ---------- 优先站点弹窗 ---------- */

const prefOpen = ref(false)
const prefDraft = ref<string[]>([])
/** 未勾进优先列表的站点（弹窗里作为「候选」呈现）。 */
const prefCandidates = computed(() =>
  props.options.filter(item => item.name && !prefDraft.value.includes(item.name)),
)

function openPref(): void {
  prefDraft.value = [...props.prefSites]
  prefOpen.value = true
}

function prefAdd(name: string): void {
  if (!prefDraft.value.includes(name)) prefDraft.value.push(name)
}

function prefRemove(index: number): void {
  prefDraft.value.splice(index, 1)
}

/** 上下移：`delta` 为 -1 上移、+1 下移（优先站点命中即停，顺序有意义）。 */
function prefMove(index: number, delta: number): void {
  const target = index + delta
  if (target < 0 || target >= prefDraft.value.length) return
  const next = [...prefDraft.value]
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item as string)
  prefDraft.value = next
}

function prefConfirm(): void {
  emit('update:prefSites', [...prefDraft.value])
  prefOpen.value = false
}
</script>

<template>
  <v-card variant="tonal" class="avh-panel">
    <v-card-item>
      <template #prepend>
        <v-icon icon="mdi-web" color="primary" />
      </template>
      <v-card-title>搜索站点</v-card-title>
    </v-card-item>

    <v-card-text>
      <div class="avh-row">
        <div class="avh-row-main">
          <div class="text-caption text-medium-emphasis mb-1">当前搜索范围</div>
          <div class="avh-scope text-body-1">{{ scopeText }}</div>
          <div class="text-caption text-medium-emphasis mt-3 mb-1">优先站点</div>
          <div class="avh-scope text-body-2">{{ prefText }}</div>
        </div>
        <div class="avh-row-actions">
          <v-btn
            color="primary"
            variant="tonal"
            prepend-icon="mdi-checkbox-multiple-marked-outline"
            class="mb-2"
            @click="openPick"
          >选择站点</v-btn>
          <v-btn
            color="primary"
            variant="tonal"
            prepend-icon="mdi-sort"
            @click="openPref"
          >优先站点</v-btn>
        </div>
      </div>

      <v-alert
        v-if="loaded && !options.length"
        type="warning"
        variant="tonal"
        density="compact"
        class="mt-3 text-caption"
      >没有读到任何站点（MoviePilot 站点目录为空或读取失败），下面两个按钮打开也没有内容可选。</v-alert>
    </v-card-text>
  </v-card>

  <!-- 外部 BT / 资源库接口（v1.1.0 阶段三）：自带保存按钮，与顶条「保存修改」互不影响 -->
  <v-card variant="tonal" class="avh-panel">
    <v-card-item>
      <template #prepend>
        <v-icon icon="mdi-radar" color="primary" />
      </template>
      <v-card-title>外部 BT / 资源库接口</v-card-title>
      <v-card-subtitle class="text-caption">
        支持 JSON API / Torznab / 自定义 REST（v1.1.8）；请求头、查询参数与字段映射在「高级设置」里，本组配置单独保存。
      </v-card-subtitle>
    </v-card-item>

    <v-card-text>
      <div v-if="btLoading" class="text-caption text-medium-emphasis mb-2">正在读取…</div>

      <div v-for="(row, index) in btSources" :key="row.uid" class="avh-bt">
        <div class="avh-bt__head">
          <v-switch
            :model-value="row.enabled"
            color="primary"
            density="compact"
            hide-details
            inset
            class="avh-bt__switch"
            @update:model-value="(value: any) => patchBtSource(row.uid, { enabled: value === true })"
          />
          <v-text-field
            :model-value="row.name"
            label="名称"
            placeholder="如 Jackett"
            variant="outlined"
            density="compact"
            :error="!!nameError(row.uid)"
            :error-messages="nameError(row.uid) ? [nameError(row.uid)] : []"
            class="avh-bt__name"
            @update:model-value="(value: any) => patchBtSource(row.uid, { name: value ?? '' })"
          />
          <v-select
            :model-value="row.protocol"
            :items="PROTOCOL_ITEMS"
            label="协议"
            variant="outlined"
            density="compact"
            hide-details
            class="avh-bt__proto"
            @update:model-value="(value: any) => patchBtSource(row.uid, { protocol: value || 'json' })"
          />
          <v-text-field
            :model-value="String(row.priority)"
            type="number"
            min="1"
            label="优先级"
            variant="outlined"
            density="compact"
            hide-details
            class="avh-bt__prio"
            @update:model-value="(value: any) => patchBtSource(row.uid, { priority: Number(value) || index + 1 })"
          />
          <v-btn
            icon="mdi-arrow-up"
            size="small"
            variant="text"
            title="上移"
            aria-label="上移"
            :disabled="index === 0"
            @click="moveBtSource(row.uid, -1)"
          />
          <v-btn
            icon="mdi-arrow-down"
            size="small"
            variant="text"
            title="下移"
            aria-label="下移"
            :disabled="index === btSources.length - 1"
            @click="moveBtSource(row.uid, 1)"
          />
          <v-btn
            icon="mdi-tune-variant"
            size="small"
            variant="text"
            title="高级设置"
            aria-label="高级设置"
            @click="openAdvanced(row.uid)"
          />
          <v-btn
            size="small"
            variant="tonal"
            prepend-icon="mdi-lan-connect"
            :loading="!!btTesting[row.uid]"
            @click="testBtSource(row.uid)"
          >测试连通</v-btn>
          <v-btn
            icon="mdi-delete"
            size="small"
            variant="text"
            title="删除"
            aria-label="删除"
            @click="removeBtSource(row.uid)"
          />
        </div>

        <div v-if="advancedError(row.uid)" class="text-caption text-warning mt-1">
          {{ advancedError(row.uid) }}
        </div>

        <div v-if="advancedSummary(row) || !row.verifySsl" class="avh-bt__meta">
          <v-chip
            v-if="advancedSummary(row)"
            size="x-small"
            variant="tonal"
            prepend-icon="mdi-tune-variant"
          >{{ advancedSummary(row) }}</v-chip>
          <v-chip
            v-if="!row.verifySsl"
            size="x-small"
            variant="tonal"
            color="warning"
            prepend-icon="mdi-shield-off-outline"
          >不校验证书</v-chip>
        </div>

        <div class="avh-bt__fields">
          <v-text-field
            :model-value="row.url"
            label="接口地址"
            placeholder="https://bt-api.example.test/search 或 Torznab 地址"
            variant="outlined"
            density="compact"
            :error="!!urlError(row.uid)"
            :error-messages="urlError(row.uid) ? [urlError(row.uid)] : []"
            :hint="urlHint(row)"
            persistent-hint
            @update:model-value="(value: any) => patchBtSource(row.uid, { url: value ?? '' })"
          />
          <v-text-field
            :model-value="row.apikey"
            type="password"
            label="API Key（可选）"
            :placeholder="apikeyPlaceholder(row)"
            variant="outlined"
            density="compact"
            hide-details
            @update:model-value="(value: any) => patchBtSource(row.uid, { apikey: value ?? '' })"
          />
        </div>

        <div v-if="btTest[row.uid]" class="text-caption avh-bt__result">
          <span :class="btTest[row.uid]!.ok && !btTest[row.uid]!.warn ? 'text-success' : 'text-warning'">
            {{ btTest[row.uid]!.text }}
          </span>
        </div>
      </div>

      <div v-if="!btSources.length && !btLoading" class="text-caption text-medium-emphasis mb-2">
        还没有配置外部源。未配置时搜种行为与以前完全一致（不会发出任何外部请求）。
      </div>

      <div v-if="btError" class="text-caption text-warning mb-2">{{ btError }}</div>

      <div class="avh-bt__actions">
        <v-btn variant="tonal" prepend-icon="mdi-plus" @click="addBtSource">添加源</v-btn>
        <v-spacer />
        <v-btn
          color="primary"
          variant="flat"
          prepend-icon="mdi-content-save"
          :loading="btSaving"
          :disabled="!btDirty"
          @click="saveBtSources"
        >保存外部源</v-btn>
      </div>
    </v-card-text>
  </v-card>

  <!-- 高级设置（v1.1.8）：请求头 / 查询参数 / 证书开关 / 字段映射，全在弹窗里，不往主列表堆 -->
  <v-dialog v-model="advOpen" max-width="880" scrollable attach="body">
    <v-card>
      <v-card-title class="d-flex align-center">
        <v-icon icon="mdi-tune-variant" color="primary" class="me-2" />
        高级设置
        <span class="text-caption text-medium-emphasis ms-2">{{ advDraft.name || '外部源' }}</span>
      </v-card-title>
      <v-card-subtitle class="text-caption">
        全部可选：留空就走自动识别。占位符 {code} / {keyword} / {q} 等价，只允许出现在路径与查询参数里。
      </v-card-subtitle>

      <v-card-text>
        <div class="avh-adv__template">
          <v-select
            v-model="advTemplate"
            :items="TEMPLATE_ITEMS"
            label="填入常见模板"
            variant="outlined"
            density="compact"
            hide-details
            class="avh-adv__select"
          />
          <v-btn variant="tonal" :disabled="!advTemplate" @click="fillTemplate">填入</v-btn>
        </div>
        <v-alert
          v-if="advTemplateHint"
          type="info"
          variant="tonal"
          density="compact"
          class="text-caption mt-2"
        >{{ advTemplateHint }}</v-alert>

        <div class="avh-adv__meta text-caption text-medium-emphasis mt-3">
          <div>
            协议：{{ advDraft.protocol === 'custom' ? '自定义 REST' : advDraft.protocol === 'torznab' ? 'Torznab' : 'JSON API' }}
          </div>
        </div>
        <v-text-field
          v-model="advDraft.url"
          label="接口地址（支持 {code} / {keyword} 占位符）"
          placeholder="https://HOST/api/search?keyword={code}"
          variant="outlined"
          density="compact"
          persistent-hint
          hint="占位符只许出现在路径与查询参数里，不能进主机名 / 端口 / 用户信息"
        />

        <v-divider class="my-3" />

        <div class="text-subtitle-2 mb-1">鉴权</div>
        <div class="avh-adv__grid">
          <v-combobox
            v-model="advDraft.authHeader"
            :items="AUTH_HEADER_CHOICES"
            label="API Key 写进哪个头"
            placeholder="留空 = X-API-Key"
            variant="outlined"
            density="compact"
            persistent-hint
            hint="只写这一个头；填 Authorization 时默认带 Bearer 前缀"
          />
          <v-text-field
            v-model="advDraft.authPrefix"
            label="鉴权头前缀（可选）"
            placeholder="如 Bearer 或 Token"
            variant="outlined"
            density="compact"
            hide-details
          />
        </div>

        <div class="avh-adv__section">
          <div class="avh-adv__head">
            <span class="text-subtitle-2">请求头（{{ advDraft.headers.length }}）</span>
            <v-btn size="small" variant="text" prepend-icon="mdi-plus" @click="addHeaderRow">添加</v-btn>
          </div>
          <div v-for="(item, index) in advDraft.headers" :key="`h-${index}`" class="avh-adv__kv">
            <v-text-field
              v-model="item.key"
              label="名称"
              placeholder="X-Custom"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-text-field
              v-model="item.value"
              label="值"
              placeholder="值（日志里一律 ***）"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-btn
              icon="mdi-delete"
              size="small"
              variant="text"
              title="删除请求头"
              aria-label="删除请求头"
              @click="removeHeaderRow(index)"
            />
          </div>
          <div class="text-caption text-medium-emphasis">
            名称只能含字母、数字与连字符；不能覆盖 Host / Content-Length 等危险头，值里不能有换行。
          </div>
        </div>

        <div class="avh-adv__section">
          <div class="avh-adv__head">
            <span class="text-subtitle-2">查询参数（{{ advDraft.params.length }}）</span>
            <v-btn size="small" variant="text" prepend-icon="mdi-plus" @click="addParamRow">添加</v-btn>
          </div>
          <div v-for="(item, index) in advDraft.params" :key="`p-${index}`" class="avh-adv__kv">
            <v-text-field
              v-model="item.key"
              label="名称"
              placeholder="num"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-text-field
              v-model="item.value"
              label="值"
              placeholder="20 或 {code}"
              variant="outlined"
              density="compact"
              hide-details
            />
            <v-btn
              icon="mdi-delete"
              size="small"
              variant="text"
              title="删除查询参数"
              aria-label="删除查询参数"
              @click="removeParamRow(index)"
            />
          </div>
          <div class="text-caption text-medium-emphasis">
            值可以写占位符，统一走 urlencode；主列表地址里写过的参数不用重复填。
          </div>
        </div>

        <div class="avh-adv__section">
          <v-switch
            v-model="advDraft.verifySsl"
            color="primary"
            density="compact"
            hide-details
            label="校验 HTTPS 证书（只有自签证书的内网源才需要关）"
          />
        </div>

        <div class="avh-adv__section">
          <div class="avh-adv__head">
            <span class="text-subtitle-2">字段映射（{{ advMappedCount }} 项，全部可选）</span>
            <v-btn
              size="small"
              variant="text"
              :prepend-icon="advMappingOpen ? 'mdi-chevron-up' : 'mdi-chevron-down'"
              @click="advMappingOpen = !advMappingOpen"
            >{{ advMappingOpen ? '收起' : '展开' }}</v-btn>
          </div>
          <div v-if="advMappingOpen" class="avh-adv__grid">
            <v-text-field
              v-for="field in MAPPING_FIELDS"
              :key="field.key"
              v-model="advDraft.mapping[field.key]"
              :label="field.label"
              :placeholder="field.hint"
              variant="outlined"
              density="compact"
              hide-details
            />
          </div>
          <div class="text-caption text-medium-emphasis">
            留空的字段走自动识别（title / name、magnet、download_url 等）；路径只认纯键名与数组下标，最多 6 层。
          </div>
        </div>

        <div v-if="advError" class="text-caption text-warning mt-3">{{ advError }}</div>
      </v-card-text>

      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="advOpen = false">取消</v-btn>
        <v-btn color="primary" variant="flat" @click="applyAdvanced">应用</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <!-- 选择站点 -->
  <v-dialog v-model="pickOpen" max-width="640" scrollable attach="body">
    <v-card>
      <v-card-title class="d-flex align-center">
        <v-icon icon="mdi-checkbox-multiple-marked-outline" color="primary" class="me-2" />
        选择站点
      </v-card-title>
      <v-card-subtitle>不勾任何站点 = 搜索全部已配置站点（{{ props.options.length }} 个）</v-card-subtitle>
      <v-card-text>
        <v-text-field
          v-model="pickQuery"
          label="按名字筛选"
          prepend-inner-icon="mdi-magnify"
          variant="outlined"
          density="compact"
          clearable
          hide-details
          class="mb-3"
        />
        <div class="d-flex align-center mb-2">
          <v-btn size="small" variant="text" @click="pickAll">全选（当前筛选）</v-btn>
          <v-btn size="small" variant="text" @click="pickNone">全不选（当前筛选）</v-btn>
          <v-spacer />
          <span class="text-caption text-medium-emphasis">已选 {{ pickDraft.length }}</span>
        </div>
        <v-divider class="mb-1" />
        <div class="avh-list">
          <v-checkbox
            v-for="item in filteredOptions"
            :key="item.name"
            :model-value="pickDraft.includes(item.name)"
            :label="item.name"
            density="compact"
            hide-details
            color="primary"
            @update:model-value="() => pickToggle(item.name)"
          >
            <template #append>
              <span class="text-caption text-medium-emphasis">{{ item.adapterLabel || item.adapter || '' }}</span>
            </template>
          </v-checkbox>
          <div v-if="!filteredOptions.length" class="text-caption text-medium-emphasis pa-2">
            没有匹配的站点。
          </div>
        </div>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="pickOpen = false">取消</v-btn>
        <v-btn color="primary" variant="flat" @click="pickConfirm">确定</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <!-- 优先站点（勾选 + 上下移排序） -->
  <v-dialog v-model="prefOpen" max-width="640" scrollable attach="body">
    <v-card>
      <v-card-title class="d-flex align-center">
        <v-icon icon="mdi-sort" color="primary" class="me-2" />
        优先站点
      </v-card-title>
      <v-card-subtitle>先搜这些站，命中即停 —— 顺序就是搜索顺序</v-card-subtitle>
      <v-card-text>
        <div class="text-caption text-medium-emphasis mb-1">优先顺序（{{ prefDraft.length }}）</div>
        <v-list density="compact" class="avh-list mb-3">
          <v-list-item v-for="(name, index) in prefDraft" :key="`${name}:${index}`">
            <template #prepend>
              <span class="text-caption text-medium-emphasis avh-idx">{{ index + 1 }}</span>
            </template>
            <v-list-item-title>{{ name }}</v-list-item-title>
            <template #append>
              <v-btn
                icon="mdi-arrow-up"
                size="x-small"
                variant="text"
                :disabled="index === 0"
                @click="prefMove(index, -1)"
              />
              <v-btn
                icon="mdi-arrow-down"
                size="x-small"
                variant="text"
                :disabled="index === prefDraft.length - 1"
                @click="prefMove(index, 1)"
              />
              <v-btn
                icon="mdi-close"
                size="x-small"
                variant="text"
                @click="prefRemove(index)"
              />
            </template>
          </v-list-item>
          <v-list-item v-if="!prefDraft.length">
            <v-list-item-title class="text-caption text-medium-emphasis">
              还没有优先站点：按下面的候选加进来。
            </v-list-item-title>
          </v-list-item>
        </v-list>

        <v-divider class="mb-2" />
        <div class="text-caption text-medium-emphasis mb-1">候选站点（点击加入优先顺序）</div>
        <div class="avh-chips">
          <v-chip
            v-for="item in prefCandidates"
            :key="item.name"
            size="small"
            variant="tonal"
            prepend-icon="mdi-plus"
            @click="prefAdd(item.name)"
          >{{ item.name }}</v-chip>
          <span v-if="!prefCandidates.length" class="text-caption text-medium-emphasis">
            全部站点都已在优先列表里。
          </span>
        </div>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="prefOpen = false">取消</v-btn>
        <v-btn color="primary" variant="flat" @click="prefConfirm">确定</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
/* 外部 BT 源：一行放开关/名称/协议/优先级/操作，窄屏自然折行 */
.avh-bt {
  margin-bottom: 12px;
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.02);
}

.avh-bt__head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.avh-bt__switch {
  flex: 0 0 auto;
}

.avh-bt__name {
  flex: 1 1 140px;
  min-width: 120px;
}

.avh-bt__proto {
  flex: 0 1 150px;
  min-width: 120px;
}

.avh-bt__prio {
  flex: 0 0 96px;
}

.avh-bt__fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 8px 12px;
  margin-top: 8px;
}

.avh-bt__result {
  margin-top: 6px;
}

/* 高级设置摘要：只放两三颗胶囊，不把表格铺到主列表里 */
.avh-bt__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}

/* 高级设置弹窗 */
.avh-adv__template {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.avh-adv__select {
  flex: 1 1 240px;
  min-width: 200px;
}

.avh-adv__meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.avh-adv__section {
  margin-top: 12px;
}

.avh-adv__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.avh-adv__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 8px 12px;
}

.avh-adv__kv {
  display: grid;
  grid-template-columns: minmax(140px, 1fr) minmax(180px, 2fr) auto;
  gap: 8px;
  align-items: center;
  margin-top: 8px;
}

.avh-bt__actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 4px;
}

.avh-panel {
  margin-bottom: 12px;
}

.avh-row {
  display: flex;
  gap: 16px;
  align-items: flex-start;
  flex-wrap: wrap;
}

.avh-row-main {
  flex: 1 1 320px;
  min-width: 0;
}

.avh-row-actions {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: stretch;
}

.avh-scope {
  word-break: break-word;
}

.avh-list {
  max-height: 46vh;
  overflow-y: auto;
}

.avh-idx {
  display: inline-block;
  min-width: 18px;
}

.avh-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
</style>
