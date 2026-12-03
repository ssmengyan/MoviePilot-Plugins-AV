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
  blankBtSource,
  str,
  toBtSources,
  type BtSourceItem,
  type SiteOption,
} from '../../composables/settingsModel'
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
 * 所以有自己的「保存外部源」按钮，不跟设置台顶条的「保存修改」混在一起。
 * 地址必须是 http/https（与后端 `btsources.valid_url()` 同口径），保存时后端还会再归一一次。
 */
const t = hostToast((props.toast ?? null) as HostToast | null)

const btSources = ref<BtSourceItem[]>([])
const btSaved = ref('[]')
const btLoading = ref(false)
const btSaving = ref(false)
const btError = ref('')
const btTesting = ref<Record<string, boolean>>({})
const btTest = ref<Record<string, { ok: boolean; text: string }>>({})

const PROTOCOL_ITEMS = [
  { value: 'json', title: 'JSON API' },
  { value: 'torznab', title: 'Torznab' },
]

/** 每行的稳定 key：草稿里新加的行还没有 id，用下标兼底。 */
function rowKey(index: number): string {
  const row = btSources.value[index]
  return row?.id || `draft-${index}`
}

const btDirty = computed(() => JSON.stringify(btSources.value) !== btSaved.value)

function applyBtSources(raw: unknown): void {
  const rows = toBtSources(raw)
  btSources.value = rows
  btSaved.value = JSON.stringify(rows)
}

async function loadBtSources(): Promise<void> {
  const client = props.api
  if (!client || typeof client.get !== 'function') return
  btLoading.value = true
  btError.value = ''
  try {
    const payload: any = unwrap<any>(await client.get('plugin/bt-sources')) || {}
    applyBtSources(payload.sources)
  } catch (err) {
    btError.value = errorText(err)
  } finally {
    btLoading.value = false
  }
}

onMounted(() => {
  void loadBtSources()
})

function addBtSource(): void {
  const next = blankBtSource(btSources.value.length + 1)
  btSources.value = [...btSources.value, next]
}

function removeBtSource(index: number): void {
  btSources.value = btSources.value.filter((_row, i) => i !== index)
}

/** 上下移一位（顺序即优先级；移完统一重排 1..n）。 */
function moveBtSource(index: number, delta: number): void {
  const target = index + delta
  if (target < 0 || target >= btSources.value.length) return
  const rows = [...btSources.value]
  const [row] = rows.splice(index, 1)
  if (!row) return
  rows.splice(target, 0, row)
  btSources.value = rows.map((item, i) => ({ ...item, priority: i + 1 }))
}

/** 勾选/取消一个词的草稿更新（地址与名称由输入框直接 v-model）。 */
function patchBtSource(index: number, patch: Partial<BtSourceItem>): void {
  btSources.value = btSources.value.map((row, i) => (i === index ? { ...row, ...patch } : row))
}

async function testBtSource(index: number): Promise<void> {
  const client = props.api
  const row = btSources.value[index]
  if (!row || !client || typeof client.post !== 'function') return
  const key = rowKey(index)
  btTesting.value = { ...btTesting.value, [key]: true }
  try {
    const payload: any = unwrap<any>(
      await client.post('plugin/bt-sources/test', { source: row }),
    ) || {}
    if (payload.ok) {
      btTest.value = {
        ...btTest.value,
        [key]: { ok: true, text: `连通正常 · ${str(payload.count)} 条 · ${str(payload.elapsedMs)} ms` },
      }
    } else {
      btTest.value = {
        ...btTest.value,
        [key]: { ok: false, text: str(payload.message) || '测试失败' },
      }
    }
  } catch (err) {
    btTest.value = { ...btTest.value, [key]: { ok: false, text: errorText(err) } }
  } finally {
    const next = { ...btTesting.value }
    delete next[key]
    btTesting.value = next
  }
}

async function saveBtSources(): Promise<void> {
  const client = props.api
  if (!client || typeof client.post !== 'function') {
    t.warning('宿主请求器不可用')
    return
  }
  btSaving.value = true
  btError.value = ''
  try {
    const payload: any = unwrap<any>(
      await client.post('plugin/bt-sources', { sources: btSources.value }),
    ) || {}
    if (payload.success === false) {
      btError.value = str(payload.message) || '保存失败'
      t.warning(btError.value)
      return
    }
    applyBtSources(payload.sources)
    t.success(str(payload.message) || '外部源已保存')
  } catch (err) {
    btError.value = errorText(err)
    t.warning(`保存失败：${btError.value}`)
  } finally {
    btSaving.value = false
  }
}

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
        支持 JSON API 与 Torznab（Jackett / Prowlarr 等）；本组配置单独保存。
      </v-card-subtitle>
    </v-card-item>

    <v-card-text>
      <div v-if="btLoading" class="text-caption text-medium-emphasis mb-2">正在读取…</div>

      <div v-for="(row, index) in btSources" :key="rowKey(index)" class="avh-bt">
        <div class="avh-bt__head">
          <v-switch
            :model-value="row.enabled"
            color="primary"
            density="compact"
            hide-details
            inset
            class="avh-bt__switch"
            @update:model-value="(value: any) => patchBtSource(index, { enabled: value === true })"
          />
          <v-text-field
            :model-value="row.name"
            label="名称"
            placeholder="如 Jackett"
            variant="outlined"
            density="compact"
            hide-details
            class="avh-bt__name"
            @update:model-value="(value: any) => patchBtSource(index, { name: value ?? '' })"
          />
          <v-select
            :model-value="row.protocol"
            :items="PROTOCOL_ITEMS"
            label="协议"
            variant="outlined"
            density="compact"
            hide-details
            class="avh-bt__proto"
            @update:model-value="(value: any) => patchBtSource(index, { protocol: value || 'json' })"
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
            @update:model-value="(value: any) => patchBtSource(index, { priority: Number(value) || index + 1 })"
          />
          <v-btn
            icon="mdi-arrow-up"
            size="small"
            variant="text"
            title="上移"
            :disabled="index === 0"
            @click="moveBtSource(index, -1)"
          />
          <v-btn
            icon="mdi-arrow-down"
            size="small"
            variant="text"
            title="下移"
            :disabled="index === btSources.length - 1"
            @click="moveBtSource(index, 1)"
          />
          <v-btn
            size="small"
            variant="tonal"
            prepend-icon="mdi-lan-connect"
            :loading="!!btTesting[rowKey(index)]"
            @click="testBtSource(index)"
          >测试连通</v-btn>
          <v-btn
            icon="mdi-delete"
            size="small"
            variant="text"
            title="删除"
            @click="removeBtSource(index)"
          />
        </div>

        <div class="avh-bt__fields">
          <v-text-field
            :model-value="row.url"
            label="接口地址"
            placeholder="https://bt-api.example.test/search 或 Torznab 地址"
            variant="outlined"
            density="compact"
            hide-details
            @update:model-value="(value: any) => patchBtSource(index, { url: value ?? '' })"
          />
          <v-text-field
            :model-value="row.apikey"
            type="password"
            label="API Key（可选）"
            placeholder="只随请求头发送，不进日志"
            variant="outlined"
            density="compact"
            hide-details
            @update:model-value="(value: any) => patchBtSource(index, { apikey: value ?? '' })"
          />
        </div>

        <div v-if="btTest[rowKey(index)]" class="text-caption avh-bt__result">
          <span :class="btTest[rowKey(index)]!.ok ? 'text-success' : 'text-warning'">
            {{ btTest[rowKey(index)]!.text }}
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
