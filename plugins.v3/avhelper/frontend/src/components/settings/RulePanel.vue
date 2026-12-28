<script setup lang="ts">
/**
 * 设置台 · 下载规则（全局默认规则）。
 *
 * 字段对齐旧界面的「默认规则」弹窗（`ui/views/subs.js` 的 `ruleFieldsHtml`），
 * 只是搬进设置台常驻，不再每次开弹窗。规则由插件自管，点顶条「保存修改」才落库。
 *
 * `minIntervalMin` **只读展示**、`maxPerDay` **封顶 6**：这两个是按用户明确要求定的政策值
 * （每天 ≤6 次、间隔 ≥240 分钟），界面不给放宽入口；后端 `merge_rule()` / `check_allowed()`
 * 还会再夹一道（0.6.0 修：此前每天上限能填 100，写进规则就真按 100 放行）。
 *
 * 搜索范围只回显一行文本，勾选在「选择站点」弹窗里完成（与设置台「搜索站点」栏同一份
 * `rule.sites`，弹窗控件同构，避免两处各自维护一套勾选逻辑）。
 */
import { computed, ref } from 'vue'
import type { DownloaderOption, RuleState, SiteOption } from '../../composables/settingsModel'
import { versionChoice, versionOptions, versionPatch } from '../../composables/settingsModel'
import { POLICY_MAX_PER_DAY, POLICY_MIN_INTERVAL_MIN } from '../../composables/settingsPolicy'

const props = withDefaults(
  defineProps<{
    rule: RuleState
    /** `/bootstrap.check.minIntervalMin`（拿不到时按政策固定值展示）。 */
    policyMinInterval: number
    /** 搜索范围站点数（与 `rule.sites` 同源；站点名列表拿不到时用它回显条数）。 */
    siteScopeCount: number
    /** 宿主索引器清单（`/bootstrap.sites`），供「选择站点」弹窗使用。 */
    siteOptions?: SiteOption[]
    /** 站点清单是否已经拿到（区分「没选」与「还没加载」）。 */
    sitesLoaded?: boolean
    /** 宿主已启用的下载器清单（`/bootstrap.downloaders`）。 */
    downloaderOptions?: DownloaderOption[]
  }>(),
  { siteOptions: () => [], sitesLoaded: false, downloaderOptions: () => [] },
)

const emit = defineEmits<{
  (event: 'patch', patch: Partial<RuleState>): void
}>()

const RES_OPTIONS = [
  { value: '1080p', label: '1080P 优先' },
  { value: '2160p', label: '4K 优先' },
  { value: 'only4k', label: '仅 4K' },
] as const

/** 「允许 4K 择优」只在「1080P 优先」下有意义（另两档本身就是 4K 口径）。 */
const allow4kMatters = computed(() => props.rule.res === '1080p')
const version = computed(() => versionChoice(props.rule))
const versionHints = {
  any: '允许所有版本参与选种，仍需符合分辨率、字幕和做种数要求。',
  prefer: '同档候选中优先选择破解或无码版。普通版也可能触发提醒或下载。',
  uncensored: '只接受明确标注的破解、无码或流出版本，包含 AI 破解。未匹配时继续等待。',
  ai: '只接受 AI 破解版本（含 LTX、LXT）。其他版本不会触发订阅提醒或自动下载。',
}

function patch<K extends keyof RuleState>(key: K, value: RuleState[K]): void {
  emit('patch', { [key]: value } as Partial<RuleState>)
}

/** 数字输入：空串/非法先按 0 显示，真正归一交给草稿层（保存时再 floor + 兜底）。 */
function patchNumber(key: 'minSeeders' | 'maxPerDay', raw: string): void {
  const parsed = Number.parseInt(raw, 10)
  patch(key, Number.isFinite(parsed) ? parsed : 0)
}

/** 每日检查上限：**封顶政策值**（用户可往下调，不许往上放宽）。 */
function patchMaxPerDay(raw: string): void {
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed)) {
    patch('maxPerDay', POLICY_MAX_PER_DAY)
    return
  }
  patch('maxPerDay', Math.min(Math.max(parsed, 1), POLICY_MAX_PER_DAY))
}

/* ---------- 下载投递（下载器 / 保存目录 / 分类） ---------- */

/**
 * 下载器下拉框的选项：首项固定是「跟随 MoviePilot 默认下载器」（值为空串）。
 *
 * 已存的值如果不在宿主清单里（那台被停用 / 改名 / 卸载了），动态补一项并标注出来 ——
 * 不补的话 `v-select` 找不到对应项，界面会显示成空，用户下次一保存就把原值丢了。
 */
const downloaderItems = computed(() => {
  const items: Array<{ value: string; title: string }> = [
    { value: '', title: '跟随 MoviePilot 默认下载器' },
  ]
  const seen = new Set<string>([''])
  for (const option of props.downloaderOptions || []) {
    const name = String(option.name || '').trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    const tail = [option.type || '', option.default ? '默认' : ''].filter(Boolean).join(' · ')
    items.push({ value: name, title: tail ? `${name}（${tail}）` : name })
  }
  const current = String(props.rule.downloader || '').trim()
  if (current && !seen.has(current)) {
    items.push({ value: current, title: `${current}（当前未启用或未找到）` })
  }
  return items
})

/** 文本输入的空值归一：`clearable` 清空时给的是 `null`，统一存空串（= 跟随默认）。 */
function patchText(key: 'savePath' | 'category' | 'downloader', raw: unknown): void {
  patch(key, String(raw ?? '').trim())
}

/* ---------- 搜索范围回显与站点选择 ---------- */

/** 搜索范围单行文本：空表 = 全部已配置站点。 */
const scopeText = computed(() => {
  const names = props.rule.sites || []
  if (names.length) return names.join('、')
  return props.siteScopeCount > 0 ? `限 ${props.siteScopeCount} 站` : '全部已配置站点'
})

const pickOpen = ref(false)
const pickQuery = ref('')
const pickDraft = ref<string[]>([])

const filteredOptions = computed(() => {
  const keyword = pickQuery.value.trim().toLowerCase()
  const list = (props.siteOptions || []).filter(item => item.name)
  if (!keyword) return list
  return list.filter(item =>
    `${item.name} ${item.adapter || ''} ${item.adapterLabel || ''}`.toLowerCase().includes(keyword),
  )
})

function openPick(): void {
  pickDraft.value = [...(props.rule.sites || [])]
  pickQuery.value = ''
  pickOpen.value = true
}

function pickToggle(name: string): void {
  const index = pickDraft.value.indexOf(name)
  if (index >= 0) pickDraft.value.splice(index, 1)
  else pickDraft.value.push(name)
}

/** 全选只作用于当前筛选结果，便于先按名字筛再批量勾选。 */
function pickAll(): void {
  const names = filteredOptions.value.map(item => item.name)
  pickDraft.value = Array.from(new Set([...pickDraft.value, ...names]))
}

function pickNone(): void {
  const names = new Set(filteredOptions.value.map(item => item.name))
  pickDraft.value = pickDraft.value.filter(name => !names.has(name))
}

/** 确定：顺序按站点清单排，勾选顺序不影响落库内容。 */
function pickConfirm(): void {
  const order = new Map((props.siteOptions || []).map((item, index) => [item.name, index]))
  patch('sites', [...pickDraft.value].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)))
  pickOpen.value = false
}
</script>

<template>
  <v-card variant="tonal" class="avh-panel">
    <v-card-item>
      <template #prepend>
        <v-icon icon="mdi-filter-cog" color="primary" />
      </template>
      <v-card-title>下载规则</v-card-title>
    </v-card-item>

    <v-card-text>
      <div class="text-caption text-medium-emphasis mb-1">分辨率策略</div>
      <v-btn-toggle
        :model-value="props.rule.res"
        mandatory
        density="comfortable"
        variant="outlined"
        color="primary"
        class="mb-4"
        @update:model-value="(value: any) => value && patch('res', value)"
      >
        <v-btn
          v-for="option in RES_OPTIONS"
          :key="option.value"
          :value="option.value"
        >{{ option.label }}</v-btn>
      </v-btn-toggle>
      <div class="text-caption text-medium-emphasis mb-1">版本策略</div>
      <div class="avh-versions" role="group" aria-label="版本策略">
        <v-btn v-for="(label, key) in versionOptions" :key="key"
          :aria-pressed="key === version" :variant="key === version ? 'flat' : 'outlined'"
          :color="key === version ? 'primary' : undefined" size="small"
          @click="emit('patch', versionPatch(key))">{{ label }}</v-btn>
      </div>
      <div class="text-caption text-medium-emphasis mt-2 mb-3" aria-live="polite">{{ versionHints[version] }}</div>
      <v-switch
        :model-value="props.rule.mustCnsub"
        color="primary"
        hide-details
        inset
        label="必须中文字幕"
        class="mb-3"
        @update:model-value="(value: any) => patch('mustCnsub', value === true)"
      />

      <v-switch v-if="version !== 'ai'"
        :model-value="props.rule.preferAiUncensored"
        color="primary"
        inset
        label="AI 破解（LTX）优先"
        hint="同分辨率、同来源档内优先选择 AI 破解版。"
        persistent-hint
        class="mb-3"
        @update:model-value="(value: any) => patch('preferAiUncensored', value === true)"
      />

      <v-switch
        :model-value="props.rule.allow4k"
        color="primary"
        hide-details
        inset
        :disabled="!allow4kMatters"
        label="允许 4K 择优"
        class="mb-3"
        @update:model-value="(value: any) => patch('allow4k', value === true)"
      />

      <div class="avh-grid mb-3">
        <v-text-field
          :model-value="String(props.rule.minSeeders)"
          type="number"
          min="0"
          label="做种数下限"
          hint="低于此值不下载"
          persistent-hint
          variant="outlined"
          density="comfortable"
          @update:model-value="(value: any) => patchNumber('minSeeders', String(value ?? ''))"
        />
        <v-text-field
          :model-value="String(props.rule.maxPerDay)"
          type="number"
          min="1"
          :max="POLICY_MAX_PER_DAY"
          label="每日检查上限"
          :hint="`最多 ${POLICY_MAX_PER_DAY} 次/天`"
          persistent-hint
          variant="outlined"
          density="comfortable"
          @update:model-value="(value: any) => patchMaxPerDay(String(value ?? ''))"
        />
        <v-text-field
          :model-value="String(props.policyMinInterval || POLICY_MIN_INTERVAL_MIN)"
          label="检查间隔下限（分钟，只读）"
          variant="outlined"
          density="comfortable"
          readonly
          disabled
        />
      </div>

      <v-switch
        :model-value="props.rule.btFallback"
        color="primary"
        hide-details
        inset
        label="PT 搜不到时用 BT 兜底"
        class="mb-2"
        @update:model-value="(value: any) => patch('btFallback', value === true)"
      />

      <div class="text-caption text-medium-emphasis mb-1">外部 BT 检索时机</div>
      <v-btn-toggle
        :model-value="props.rule.btMode"
        mandatory
        density="comfortable"
        variant="outlined"
        color="primary"
        class="mb-3"
        @update:model-value="(value: any) => value && patch('btMode', value)"
      >
        <v-btn value="fallback">仅 PT 未命中时兜底</v-btn>
        <v-btn value="always">与 PT 同搜合并展示</v-btn>
      </v-btn-toggle>

      <v-switch
        :model-value="props.rule.preferPtOverBt"
        color="primary"
        hide-details
        inset
        label="合格候选 PT 优先于 BT"
        hint="开启时 PT 候选排在 BT 之前（BT 的 AI 破解种也不例外）；关闭后同分辨率档内按版本档、分数与外部源优先级混排"
        persistent-hint
        class="mb-3"
        @update:model-value="(value: any) => patch('preferPtOverBt', value === true)"
      />

      <div class="text-caption text-medium-emphasis mb-1">下载投递</div>
      <div class="avh-grid mb-3">
        <v-select
          :model-value="props.rule.downloader || ''"
          :items="downloaderItems"
          label="下载器"
          hint="留空跟随 MoviePilot「设置 → 下载器」里的默认下载器"
          persistent-hint
          variant="outlined"
          density="comfortable"
          @update:model-value="(value: any) => patchText('downloader', value)"
        />
      </div>
      <div class="avh-grid mb-3">
        <v-text-field
          :model-value="props.rule.savePath"
          clearable
          label="保存目录"
          placeholder="留空跟随下载器或分类默认目录"
          hint="容器内路径；留空时交由 MoviePilot / 下载器按默认目录落盘"
          persistent-hint
          variant="outlined"
          density="comfortable"
          @update:model-value="(value: any) => patchText('savePath', value)"
        />
        <v-text-field
          :model-value="props.rule.category"
          clearable
          label="下载分类"
          placeholder="留空不设置分类"
          hint="如 avi（配合 qBittorrent 自动管理可按分类自动归档目录）"
          persistent-hint
          variant="outlined"
          density="comfortable"
          @update:model-value="(value: any) => patchText('category', value)"
        />
      </div>

      <div class="text-caption text-medium-emphasis mb-1">命中之后</div>
      <v-btn-toggle
        :model-value="props.rule.trigger"
        mandatory
        density="comfortable"
        variant="outlined"
        color="primary"
        class="mb-4"
        @update:model-value="(value: any) => value && patch('trigger', value)"
      >
        <v-btn value="notify">仅通知</v-btn>
        <v-btn value="auto">自动下载</v-btn>
      </v-btn-toggle>

      <div class="avh-scope">
        <div class="text-caption text-medium-emphasis">搜索范围</div>
        <div class="avh-scope__text text-body-2">{{ scopeText }}</div>
        <v-btn
          size="small"
          variant="tonal"
          color="primary"
          prepend-icon="mdi-checkbox-multiple-marked-outline"
          @click="openPick"
        >选择站点</v-btn>
      </div>
    </v-card-text>
  </v-card>

  <!-- 选择站点：写入 `rule.sites`，由顶条「保存修改」统一提交 -->
  <v-dialog v-model="pickOpen" max-width="640" scrollable attach="body">
    <v-card>
      <v-card-title class="d-flex align-center">
        <v-icon icon="mdi-checkbox-multiple-marked-outline" color="primary" class="me-2" />
        选择站点
      </v-card-title>
      <v-card-subtitle>不勾任何站点 = 搜索全部已配置站点（{{ (props.siteOptions || []).length }} 个）</v-card-subtitle>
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
            {{ props.sitesLoaded ? '没有匹配的站点。' : '站点清单尚未读到。' }}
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
</template>

<style scoped>
.avh-panel {
  margin-bottom: 12px;
}

.avh-versions {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 118px), 1fr));
  gap: 6px;
}
.avh-versions .v-btn { min-height: 36px; padding-inline: 4px; }

.avh-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px 16px;
}

/* 搜索范围：单行只读文本 + 「选择站点」按钮 */
.avh-scope {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.avh-scope__text {
  flex: 1 1 200px;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

/* 站点弹窗内的勾选清单：超出高度后在弹窗内滚动 */
.avh-list {
  max-height: 46vh;
  overflow-y: auto;
}
</style>
