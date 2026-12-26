<script setup lang="ts">
/**
 * 设置台 · 运行与缓存。
 *
 * - **缓存上限（0.6.3 加，用户要求）**：一个可编辑的 GB 输入框，属于**宿主插件配置**
 *   （`cache_max_gb`，与 `proxy` 同类：点「保存修改」时随整份配置 PUT 上去）。
 *   默认 1G。输入框旁边实时给出「已用 / 上限」的占比，改完不必保存也能先看到效果。
 * - 缓存占用（`/bootstrap.cacheSizeText`，拿不到就用 `cacheSize` 自己换算，都没有显示 `—`）
 *   与「清理缓存」按钮（破坏性操作，先过注入的宿主确认弹窗）。
 * - 订阅检查限流**只读展示**：今天已检查 n/上限、上次检查时间、最早可手动检查时间、间隔下限。
 *   限流参数是按用户明确要求定的（每天 ≤6 次、间隔 ≥240 分钟），界面不给编辑入口。
 * - **图片代理的两道闸（M-4 方案 c，`img_rate_limit` / `img_concurrency`）**：每 IP 限速（次/秒，
 *   突发 = 速率 × 6 秒）与全局同时回源上限。它们也是宿主配置字段（同 `cache_max_gb`），
 *   归一/夹取在 `toImgRateText()` / `toImgConcurrencyText()`，后端 `imgproxy.rate_of()` /
 *   `concurrency_of()` 还会再夹一道；填 0 或留空一律按默认值（**不是「不限制」**）。
 * - javdb 二进制状态后端暂时没有对应字段：不显示，也不编造。
 *
 * 口径提醒：输入框里的空/乱码/0 由 `toCacheGbText()`（前端）与 `paths.cache_limit_gb()`
 * （后端）按同一套规则归一成 1G，**不是**「不限制」——上限归零会让每晚的淘汰清空缓存目录。
 *
 * 数据来源：`/bootstrap` 的 `cacheSize*` 与 `check`、`POST /cache/clean`、
 * 宿主配置草稿（`config.cache_max_gb`）。
 */
import { computed } from 'vue'
import {
  CACHE_MAX_GB_FALLBACK,
  CACHE_MAX_GB_MIN,
  IMG_CONCURRENCY_FALLBACK,
  IMG_RATE_FALLBACK,
  formatBytes,
  formatCheckTime,
  toCacheGb,
} from '../../composables/settingsModel'
import type { CheckInfo, HostConfigDraft } from '../../composables/settingsModel'

const props = defineProps<{
  /** 宿主配置草稿（本栏只关心 `cache_max_gb`）。 */
  config: HostConfigDraft
  /** 缓存占用可读文本；空串 = 拿不到。 */
  cacheText: string
  /** 缓存占用字节数；`null` = 拿不到（占比就不显示）。 */
  cacheBytes: number | null
  check: CheckInfo | null
  cleaning: boolean
  loading: boolean
}>()

const emit = defineEmits<{
  (event: 'clean'): void
  (event: 'refresh'): void
  /** 打补丁到宿主配置草稿（只传改动的字段）。 */
  (event: 'patch', patch: Partial<HostConfigDraft>): void
}>()

const DASH = '—'

const cacheLabel = computed(() => (props.cacheText ? props.cacheText : DASH))

/** 上限（归一后的数值）：输入框里是 0.05 也按 0.1 算，与保存后真正生效的一样。 */
const limitGb = computed(() => toCacheGb(props.config.cache_max_gb))

/** 「已用 180 MB / 上限 1 GB（18%）」：占比拿不到字节数就只报上限。 */const usageLabel = computed(() => {
  const limitText = `${limitGb.value} GB`
  const bytes = props.cacheBytes
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) {
    return `上限 ${limitText}`
  }
  const percent = limitGb.value > 0 ? Math.round((bytes / (limitGb.value * 1024 ** 3)) * 100) : 0
  return `已用 ${props.cacheText || formatBytes(bytes)} / 上限 ${limitText}（${percent}%）`
})

/** 输入框的提示：上限的清理口径（用户填了 0.05 也能立刻看到会被抬到 0.1）。 */
const limitHint = computed(() => {
  const raw = String(props.config.cache_max_gb ?? '').trim()
  const normalized = toCacheGb(raw)
  const base = `超出上限按最旧自动清理（默认 ${CACHE_MAX_GB_FALLBACK} GB）`
  if (!raw || Number.parseFloat(raw) === normalized) return base
  return `${base} 当前输入按 ${normalized} GB 生效（下限 ${CACHE_MAX_GB_MIN} GB）。`
})

const todayLabel = computed(() => {
  const info = props.check
  if (!info || info.checkedToday === undefined) return DASH
  const limit = info.maxPerDay === undefined ? DASH : info.maxPerDay
  return `${info.checkedToday} / ${limit}`
})

const lastCheckLabel = computed(() => formatCheckTime(props.check?.lastCheck, 'last'))
const nextCheckLabel = computed(() => formatCheckTime(props.check?.nextAt, 'next'))

const intervalLabel = computed(() => {
  const minutes = props.check?.minIntervalMin
  return minutes === undefined ? DASH : `${minutes} 分钟`
})

const blockedLabel = computed(() => {
  const info = props.check
  if (!info) return ''
  if (info.allowed === false) return info.reason || '当前不可执行检查（受限流约束）'
  return ''
})
</script>

<template>
  <v-card variant="tonal" class="avh-panel">
    <v-card-item>
      <template #prepend>
        <v-icon icon="mdi-database-cog" color="primary" />
      </template>
      <v-card-title>运行与缓存</v-card-title>
    </v-card-item>

    <v-card-text>
      <div class="avh-cache">
        <div>
          <div class="text-caption text-medium-emphasis">缓存占用</div>
          <div class="text-h6">{{ cacheLabel }}</div>
          <div class="text-caption text-medium-emphasis">{{ usageLabel }}</div>
        </div>
        <div class="avh-cache-actions">
          <v-btn
            color="warning"
            variant="tonal"
            prepend-icon="mdi-broom"
            :loading="props.cleaning"
            @click="emit('clean')"
          >清理缓存</v-btn>
          <v-btn
            variant="text"
            prepend-icon="mdi-refresh"
            :loading="props.loading"
            class="mt-2"
            @click="emit('refresh')"
          >刷新</v-btn>
        </div>
      </div>

      <v-text-field
        class="mt-4"
        :model-value="props.config.cache_max_gb"
        label="缓存上限（GB）"
        placeholder="留空 = 1"
        type="number"
        min="0.1"
        step="0.5"
        suffix="GB"
        :hint="limitHint"
        persistent-hint
        variant="outlined"
        density="comfortable"
        clearable
        @update:model-value="(value: any) => emit('patch', { cache_max_gb: value ?? '' })"
      />

      <v-row dense class="mt-2">
        <v-col cols="12" sm="6">
          <v-text-field
            :model-value="props.config.img_rate_limit"
            label="图片代理限速（次/秒）"
            placeholder="留空 = 20"
            type="number"
            min="1"
            max="200"
            step="1"
            :hint="`每 IP 一个令牌桶，突发额度 = 速率 × 6 秒（默认 ${IMG_RATE_FALLBACK} → 120 张）`"
            persistent-hint
            variant="outlined"
            density="comfortable"
            clearable
            @update:model-value="(value: any) => emit('patch', { img_rate_limit: value ?? '' })"
          />
        </v-col>
        <v-col cols="12" sm="6">
          <v-text-field
            :model-value="props.config.img_concurrency"
            label="同时回源上限"
            placeholder="留空 = 8"
            type="number"
            min="1"
            max="32"
            step="1"
            :hint="`全局同时回源张数（默认 ${IMG_CONCURRENCY_FALLBACK}）；超限直接回 429，不排队等`"
            persistent-hint
            variant="outlined"
            density="comfortable"
            clearable
            @update:model-value="(value: any) => emit('patch', { img_concurrency: value ?? '' })"
          />
        </v-col>
      </v-row>

      <v-divider class="my-4" />

      <div class="text-subtitle-2 mb-2">订阅检查配额</div>
      <v-list density="compact" class="pa-0">
        <v-list-item class="px-0">
          <v-list-item-title class="text-body-2">今天已检查</v-list-item-title>
          <template #append>
            <span class="text-body-2 font-weight-medium">{{ todayLabel }}</span>
          </template>
        </v-list-item>
        <v-list-item class="px-0">
          <v-list-item-title class="text-body-2">上次检查</v-list-item-title>
          <template #append>
            <span class="text-body-2">{{ lastCheckLabel }}</span>
          </template>
        </v-list-item>
        <v-list-item class="px-0">
          <v-list-item-title class="text-body-2">最早可手动检查</v-list-item-title>
          <template #append>
            <span class="text-body-2">{{ nextCheckLabel }}</span>
          </template>
        </v-list-item>
        <v-list-item class="px-0">
          <v-list-item-title class="text-body-2">计划触发</v-list-item-title>
          <template #append>{{ props.check?.scheduled || '未知' }}</template>
        </v-list-item>
        <v-list-item class="px-0">
          <v-list-item-title class="text-body-2">间隔下限</v-list-item-title>
          <template #append>
            <span class="text-body-2">{{ intervalLabel }}</span>
          </template>
        </v-list-item>
      </v-list>

      <v-alert
        v-if="blockedLabel"
        type="warning"
        variant="tonal"
        density="compact"
        class="text-caption mt-2"
      >{{ blockedLabel }}</v-alert>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.avh-panel {
  margin-bottom: 12px;
}

.avh-cache {
  display: flex;
  gap: 16px;
  align-items: flex-start;
  flex-wrap: wrap;
}

.avh-cache-actions {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  margin-left: auto;
}
</style>
