<script setup lang="ts">
/**
 * 同番号选种弹层（方案 §4.1 的情况 B）。
 *
 * 只在两种情况下由 `PtSquareView.vue` 打开：该番号聚合了 2 条及以上种子，
 * 或该番号已在 Emby 库中（此时需要先确定洗版方式）。
 *
 * 三个约定：
 * 1. **弹层不自己发请求**：点行内按钮只发 `submit({token, washMode})`，
 *    由视图提交下载并决定提示文案（与详情抽屉、卡片按钮同一条链）；
 * 2. **行内转圈由 props 驱动**：`rowState` 记录每个票据的状态。弹层被
 *    `definePluginAsync` 包成异步组件，模板 `ref` 取不到内部方法（见
 *    `composables/asyncComponent.ts`），因此状态只能经属性下行；
 * 3. **洗版方式切换即落盘**：`update:washMode` 交给视图写 `localStorage`，
 *    弹层自身不读写存储，保持纯展示。
 */
import { computed, reactive, ref, watch } from 'vue'
import { comparisonLabel, torrent4k, type PtSquareCard, type PtTorrent, type WashMode } from '../../composables/ptSquareCache'
import type { DeliveryOverride, DownloaderOption } from '../../composables/settingsModel'
import { seenBadge } from '../../composables/filmMemory'

const props = withDefaults(
  defineProps<{
    /** 弹层开合（`v-model`）。 */
    modelValue?: boolean
    /** 当前番号卡片（含全部种子与库内信息）。 */
    item?: PtSquareCard | null
    /** 当前洗版方式：`merge` 合并保留多版本、`replace` 下完后删除旧版文件。 */
    washMode?: WashMode
    /** 每个票据的提交状态：`busy` 转圈、`done` 停在已提交。 */
    rowState?: Record<string, 'busy' | 'done'>
    /** 宿主已启用的下载器清单（`/bootstrap.downloaders`）；空表时只留「跟随规则」。 */
    downloaderOptions?: DownloaderOption[]
    /** 全局规则里的默认投递（只用于摘要回显，不参与提交）。 */
    defaultDelivery?: DeliveryOverride | null
  }>(),
  {
    modelValue: false,
    washMode: 'merge',
    rowState: () => ({}),
    downloaderOptions: () => [],
    defaultDelivery: null,
  },
)

const emit = defineEmits<{
  /** 开合变化。 */
  (event: 'update:modelValue', value: boolean): void
  /** 洗版方式变化（视图负责写 `localStorage`）。 */
  (event: 'update:washMode', value: WashMode): void
  /** 选中一条种子：由视图提交下载；`delivery` 只在用户填了本次覆盖时才有。 */
  (event: 'submit', payload: { token: string; washMode: WashMode; delivery?: DeliveryOverride }): void
}>()

/** 该番号的全部种子。 */
const torrents = computed<PtTorrent[]>(() => props.item?.torrents || [])
/** 已入库信息；非空时顶部展示库内版本并给出洗版方式。 */
const lib = computed(() => props.item?.lib || null)
/** 弹层标题里的番号。 */
const number = computed(() => String(props.item?.number || props.item?.key || ''))

/**
 * 影片记忆提醒（影片记忆 §5.2）：不在库、但曾下载 / 有记忆时，顶部画一条柔和警告横幅，
 * 写明上次日期、版本与备注 —— 多种卡片不弹二次确认，这条横幅就是它的事前拦截。
 */
const memoryBadge = computed(() => seenBadge(props.item || null))

/* ---------- 本次投递设置（可选覆盖，默认跟随规则） ---------- */

/**
 * 折叠状态与三个覆盖输入。
 *
 * 默认全部留空 = 完全跟随已存规则；用户点开折条才显示控件。每次**重新打开弹窗**都重置：
 * 上一部片的临时覆盖不该跟到下一部片（用户明确要求「关闭或重开时重置为跟随全局规则」）。
 */
const deliveryOpen = ref(false)
const overrides = reactive<DeliveryOverride>({ downloader: '', savePath: '', category: '' })

watch(
  () => props.modelValue,
  open => {
    if (!open) return
    deliveryOpen.value = false
    overrides.downloader = ''
    overrides.savePath = ''
    overrides.category = ''
  },
  { immediate: true },
)

/** 下载器下拉框：首项固定「跟随规则」，再补宿主清单；已存值不在清单里也补一项保住原值。 */
const downloaderItems = computed(() => {
  const items: Array<{ value: string; title: string }> = [
    { value: '', title: '跟随规则' },
  ]
  const seen = new Set<string>([''])
  for (const option of props.downloaderOptions || []) {
    const name = String(option.name || '').trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    const tail = [option.type || '', option.default ? '默认' : ''].filter(Boolean).join(' · ')
    items.push({ value: name, title: tail ? `${name}（${tail}）` : name })
  }
  const current = String(overrides.downloader || '').trim()
    || String((props.defaultDelivery || {}).downloader || '').trim()
  if (current && !seen.has(current)) items.push({ value: current, title: current })
  return items
})

/** 本次覆盖的非空键（空串 = 跟随规则，不发出去）。 */
function deliveryOf(): DeliveryOverride | undefined {
  const out: DeliveryOverride = {}
  const downloader = String(overrides.downloader || '').trim()
  const savePath = String(overrides.savePath || '').trim()
  const category = String(overrides.category || '').trim()
  if (downloader) out.downloader = downloader
  if (savePath) out.savePath = savePath
  if (category) out.category = category
  return Object.keys(out).length ? out : undefined
}

/** 摘要文案：没填覆盖时显示「跟随规则」+ 规则里的三件，填了就显示改成了什么。 */
const deliverySummary = computed(() => {
  const override = deliveryOf()
  if (override) {
    return [
      override.downloader ? `下载器 ${override.downloader}` : '',
      override.savePath ? `目录 ${override.savePath}` : '',
      override.category ? `分类 ${override.category}` : '',
    ].filter(Boolean).join(' · ')
  }
  const base = props.defaultDelivery || {}
  const ruleText = [
    String(base.downloader || '').trim() || '默认下载器',
    String(base.savePath || '').trim() || '默认目录',
    String(base.category || '').trim() || '不设分类',
  ].join(' · ')
  return `跟随规则：${ruleText}`
})

/** 关闭弹层（遮罩、Esc 与右上角按钮同一条出口）。 */
function close(): void {
  emit('update:modelValue', false)
}

/** `v-dialog` 的开合回传。 */
function onToggle(value: boolean): void {
  emit('update:modelValue', value)
}

/** 切换洗版方式：先回传，再由视图落盘。 */
function pickWash(mode: WashMode): void {
  if (props.washMode === mode) return
  emit('update:washMode', mode)
}

/** 做种数：缺省显示 `—`。 */
function seedersOf(torrent: PtTorrent): string {
  const value = torrent.seeders
  return value === null || value === undefined ? '—' : String(value)
}

/** 发布时间只取日期（时间部分对「选哪一版」没有帮助）。 */
function dateOf(torrent: PtTorrent): string {
  const match = /(\d{4}-\d{2}-\d{2})/.exec(String(torrent.pubdate || ''))
  return match ? match[1] : ''
}

/** 行内按钮文案。 */
function rowLabel(torrent: PtTorrent): string {
  const state = props.rowState[String(torrent.token || '')]
  if (state === 'busy') return '⏳ 提交中…'
  if (state === 'done') return '✅ 已提交'
  return '⬇ 下载此条'
}

/** 行内按钮是否不可点（提交中与已提交都不再接受点击）。 */
function rowDisabled(torrent: PtTorrent): boolean {
  const state = props.rowState[String(torrent.token || '')]
  return state === 'busy' || state === 'done'
}

/** 点行内按钮：把票据、当前洗版方式与（可选的）本次投递覆盖交给视图。 */
function submit(torrent: PtTorrent): void {
  const token = String(torrent.token || '')
  if (!token || rowDisabled(torrent)) return
  const payload: { token: string; washMode: WashMode; delivery?: DeliveryOverride } = {
    token,
    washMode: props.washMode,
  }
  const delivery = deliveryOf()
  if (delivery) payload.delivery = delivery
  emit('submit', payload)
}
</script>

<template>
  <v-dialog :model-value="modelValue" max-width="760" scrollable @update:model-value="onToggle">
    <v-card class="avh-pick">
      <v-toolbar density="comfortable" color="surface" class="avh-pick__bar">
        <v-icon icon="mdi-download-multiple" color="primary" class="ms-2" />
        <v-toolbar-title class="avh-pick__title">
          {{ number }} · {{ torrents.length }} 个资源
        </v-toolbar-title>
        <v-spacer />
        <v-btn
          icon="mdi-close"
          variant="text"
          size="small"
          title="关闭"
          aria-label="关闭"
          @click="close"
        />
      </v-toolbar>

      <v-divider />

      <v-card-text class="avh-pick__body">
        <!-- 影片记忆提醒（影片记忆 §5.2）：不在库但曾下载 / 有记忆 → 柔和警告横幅，不弹二次确认 -->
        <div v-if="memoryBadge" class="avh-pick__memory">
          <span class="avh-pick__memory-tag">{{ memoryBadge.text }}</span>
          <span class="avh-pick__memory-text">{{ memoryBadge.tooltip }}</span>
          <span class="avh-pick__memory-hint">要重温 / 洗版直接选种即可，这里只是提醒</span>
        </div>

        <!-- 已在库：先看清库内版本，再选洗版方式 -->
        <div v-if="lib" class="avh-pick__lib">
          <div class="avh-pick__lib-row">
            <span class="avh-pick__lib-label">当前库内版本</span>
            <span class="avh-pick__lib-ver">{{ lib.versionSummary || '未记录版本' }}</span>
          </div>
          <div class="avh-pills">
            <button
              type="button"
              :class="{ 'avh-pills__on': washMode === 'merge' }"
              @click="pickWash('merge')"
            >合并保留多版本</button>
            <button
              type="button"
              :class="{ 'avh-pills__on': washMode === 'replace' }"
              @click="pickWash('replace')"
            >下完后删除旧版文件</button>
          </div>
        </div>

        <!-- 本次投递设置：默认折叠，展开才出现三个覆盖输入 -->
        <div class="avh-pick__delivery">
          <button
            type="button"
            class="avh-pick__delivery-toggle"
            :aria-expanded="deliveryOpen"
            @click="deliveryOpen = !deliveryOpen"
          >
            <span>{{ deliveryOpen ? '▾' : '▸' }} 本次投递设置（默认跟随规则）</span>
            <span class="avh-pick__delivery-summary">{{ deliverySummary }}</span>
          </button>
          <div v-if="deliveryOpen" class="avh-pick__delivery-body">
            <v-select
              v-model="overrides.downloader"
              :items="downloaderItems"
              label="下载器"
              hint="留空跟随规则里的下载器"
              persistent-hint
              variant="outlined"
              density="compact"
              class="mb-2"
            />
            <v-text-field
              v-model="overrides.savePath"
              clearable
              label="保存目录"
              placeholder="留空跟随规则"
              variant="outlined"
              density="compact"
              class="mb-2"
            />
            <v-text-field
              v-model="overrides.category"
              clearable
              label="下载分类"
              placeholder="留空跟随规则"
              variant="outlined"
              density="compact"
            />
          </div>
        </div>

        <div
          v-for="torrent in torrents"
          :key="torrent.token"
          class="avh-pick__row"
        >
          <div class="avh-pick__main">
            <!-- 完整副标题：不省略，长文本按字符折行 -->
            <div class="avh-pick__sub">{{ torrent.sub || torrent.title || '未命名资源' }}</div>
            <div class="avh-pick__meta">
              <span v-if="torrent.site" class="avh-tag avh-tag--site">{{ torrent.site }}</span>
              <span v-if="torrent.aiUncensored" class="avh-tag avh-tag--ai">AI破解</span>
              <span v-if="torrent.cnsub" class="avh-tag avh-tag--on">中字</span>
              <span v-if="torrent4k(torrent)" class="avh-tag avh-tag--4k">4K</span>
              <span v-if="lib" class="avh-tag" :title="torrent.comparison?.reasons?.join(' · ')">{{ comparisonLabel(torrent) }}</span>
              <span v-if="torrent.free" class="avh-tag avh-tag--free">{{ torrent.discountLabel || 'FREE' }}</span>
              <span v-if="torrent.spec" class="avh-tag">{{ torrent.spec }}</span>
              <span class="avh-pick__hint">
                {{ torrent.size || '—' }} · ⬆{{ seedersOf(torrent) }}<template v-if="dateOf(torrent)"> · {{ dateOf(torrent) }}</template>
              </span>
            </div>
          </div>
          <v-btn
            variant="outlined"
            size="small"
            class="avh-pick__act"
            :loading="rowState[String(torrent.token || '')] === 'busy'"
            :disabled="rowDisabled(torrent)"
            @click="submit(torrent)"
          >{{ rowLabel(torrent) }}</v-btn>
        </div>

        <div v-if="!torrents.length" class="avh-pick__hint">该番号没有可用资源</div>
      </v-card-text>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.avh-pick {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.avh-pick__bar {
  flex: 0 0 auto;
  padding-inline: 0;
}

.avh-pick__title {
  font-size: 15px;
  font-weight: 600;
}

.avh-pick__body {
  overflow-y: auto;
  padding: 14px 16px 18px;
}

/* 影片记忆提醒横幅（影片记忆 §5.2）：柔和警告（warning 低饱和），不抢选种行的注意力 */
.avh-pick__memory {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
  padding: 8px 12px;
  font-size: 12.5px;
  border: 1px solid rgba(var(--v-theme-warning), 0.4);
  border-radius: 8px;
  background: rgba(var(--v-theme-warning), 0.12);
}

.avh-pick__memory-tag {
  padding: 1px 8px;
  font-size: 11.5px;
  font-weight: 600;
  color: rgb(var(--v-theme-on-warning));
  border-radius: 999px;
  background: rgba(var(--v-theme-warning), 0.85);
}

.avh-pick__memory-text {
  color: rgba(var(--v-theme-on-surface), 0.87);
}

.avh-pick__memory-hint {
  margin-left: auto;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

/* 库内版本横幅：与详情抽屉 `.avh-librow` 同一套语义色 */
.avh-pick__lib {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
  padding: 8px 12px;
  border: 1px solid rgba(var(--v-theme-primary), 0.45);
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.14);
}

.avh-pick__lib-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex: 1 1 auto;
  min-width: 0;
}

.avh-pick__lib-label {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.55);
}

.avh-pick__lib-ver {
  font-size: 13px;
  font-weight: 600;
  word-break: break-all;
}

/* 种子行：左内容右按钮，窄屏折行 */
.avh-pick__row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.1);
}

.avh-pick__row:last-of-type {
  border-bottom: none;
}

.avh-pick__main {
  flex: 1 1 auto;
  min-width: 0;
}

.avh-pick__sub {
  margin-bottom: 5px;
  font-size: 12.5px;
  line-height: 1.6;
  word-break: break-all;
}

.avh-pick__meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 11px;
}

.avh-pick__hint {
  font-size: 11.5px;
  color: rgba(var(--v-theme-on-surface), 0.5);
  font-variant-numeric: tabular-nums;
}

.avh-pick__act {
  flex: none;
  white-space: nowrap;
}

/* 本次投递设置折条：一行可点区域，展开后是三个紧凑输入 */
.avh-pick__delivery {
  margin-bottom: 12px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.avh-pick__delivery-toggle {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 7px 10px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.75);
  text-align: left;
  background: none;
  border: 0;
  cursor: pointer;
}

.avh-pick__delivery-summary {
  margin-left: auto;
  overflow: hidden;
  font-size: 11.5px;
  color: rgba(var(--v-theme-on-surface), 0.5);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.avh-pick__delivery-body {
  padding: 2px 10px 10px;
}

/* 胶囊切换组：与详情抽屉 `.avh-pills` 同一套观感 */
.avh-pills {
  display: flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.avh-pills button {
  padding: 3px 10px;
  font-size: 11.5px;
  color: rgba(var(--v-theme-on-surface), 0.55);
  background: none;
  border: 0;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
}

.avh-pills button:hover {
  color: rgb(var(--v-theme-on-surface));
}

.avh-pills__on {
  color: rgb(var(--v-theme-on-primary)) !important;
  background: rgb(var(--v-theme-primary)) !important;
}

/* 标签：颜色全部由主题语义色派生 */
.avh-tag {
  display: inline-block;
  padding: 1px 6px;
  font-size: 10.5px;
  border-radius: 4px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  color: rgba(var(--v-theme-on-surface), 0.55);
}

.avh-tag--on {
  border-color: rgba(var(--v-theme-success), 0.45);
  background: rgba(var(--v-theme-success), 0.18);
  color: rgb(var(--v-theme-on-surface));
}

/* AI 破解：主色，与普通「破解」（次要色）区分 */
.avh-tag--ai {
  border-color: rgba(var(--v-theme-primary), 0.55);
  background: rgba(var(--v-theme-primary), 0.24);
  color: rgb(var(--v-theme-on-surface));
}

.avh-tag--4k {
  border-color: rgba(var(--v-theme-info), 0.5);
  background: rgba(var(--v-theme-info), 0.2);
  color: rgb(var(--v-theme-on-surface));
}

.avh-tag--free {
  border-color: rgba(var(--v-theme-warning), 0.5);
  background: rgba(var(--v-theme-warning), 0.18);
  color: rgb(var(--v-theme-on-surface));
}

.avh-tag--site {
  border-color: rgba(var(--v-theme-secondary), 0.45);
  background: rgba(var(--v-theme-secondary), 0.16);
  color: rgb(var(--v-theme-on-surface));
}
</style>
