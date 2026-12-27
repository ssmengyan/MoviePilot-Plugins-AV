<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { batchTargets, type BatchMovie, type BatchTarget } from '../../composables/subtitleBatch'
import { errorText, unwrap, type PluginApi } from '../../composables/usePluginApi'

interface Progress {
  status: 'idle' | 'running' | 'stopping' | 'stopped' | 'done' | 'error'
  job?: string
  total: number
  done: number
  saved: number
  missing: number
  failed: number
  skipped: number
  current: string
  message: string
  issues: string[]
}
const props = defineProps<{ api?: PluginApi | null; movies: BatchMovie[]; enabled: boolean; filtered: boolean }>()
const emit = defineEmits<{ busy: [value: boolean]; refresh: [] }>()
const targets = computed(() => batchTargets(props.movies))
const selection = ref<BatchTarget[]>([])
const dialog = ref(false)
const state = ref<Progress>()
const pending = ref(false)
const problem = ref('')
const hidden = ref(false)
const active = computed(() => ['running', 'stopping'].includes(state.value?.status ?? ''))
const title = computed(() => ({
  idle: '', running: '正在补字幕', stopping: '正在停止', stopped: '已停止', done: '批量补字幕完成', error: '任务中断',
})[state.value?.status ?? 'idle'])
let timer: ReturnType<typeof setTimeout> | undefined
let serial = 0

async function sync(action?: 'start' | 'stop') {
  if (!props.api || pending.value) return
  clearTimeout(timer)
  const request = ++serial
  pending.value = !!action
  try {
    const response = action
      ? await props.api.post('plugin/library/subtitles/batch', action === 'start'
        ? { action, items: selection.value } : { action, job: state.value?.job })
      : await props.api.get('plugin/library/subtitles/progress')
    if (request !== serial) return
    const next = unwrap<Progress>(response)
    if (!next?.status || response?.success === false) throw new Error(response?.message || '无法获取批量任务进度')
    const wasActive = active.value
    state.value = next
    emit('busy', active.value)
    if (wasActive && !active.value) emit('refresh')
    problem.value = ''
    if (action) hidden.value = false
  } catch (err) {
    if (request === serial) problem.value = errorText(err)
  } finally {
    if (request === serial) {
      pending.value = false
      if (active.value || (action && problem.value)) timer = setTimeout(() => void sync(), 3000)
    }
  }
}

function confirmBatch() {
  selection.value = targets.value
  dialog.value = true
}
function start() {
  dialog.value = false
  void sync('start')
}
watch(() => props.api, () => void sync(), { immediate: true })
onBeforeUnmount(() => { serial++; clearTimeout(timer) })
</script>

<template>
  <div v-if="targets.length || state?.job || problem" class="avh-batch">
    <div v-if="!active && targets.length && enabled" class="avh-batch__row">
      <v-btn color="primary" variant="tonal" size="small" prepend-icon="mdi-subtitles-outline"
        :disabled="pending || targets.length > 5000" @click="confirmBatch">批量补字幕</v-btn>
      <span>{{ filtered ? '当前筛选' : '全部已入库' }} · {{ targets.length }} 个版本可补
        <template v-if="targets.length > 5000">，请筛选至 5000 个以内</template>
      </span>
    </div>
    <v-alert v-if="problem" type="warning" density="compact" variant="tonal">
      {{ problem }} <v-btn variant="text" size="small" @click="sync()">刷新进度</v-btn>
    </v-alert>
    <div v-if="state?.job && (!hidden || active)" class="avh-batch__box">
      <div class="avh-batch__row" role="status">
        <strong>{{ title }} · {{ state.done }} / {{ state.total }}</strong>
        <span v-if="state.current">{{ state.current }}</span>
        <v-spacer />
        <v-btn v-if="active" variant="text" size="small" color="warning"
          :disabled="pending || state.status === 'stopping'" @click="sync('stop')">停止任务</v-btn>
        <v-btn v-else variant="text" size="small" @click="hidden = true">收起</v-btn>
      </div>
      <v-progress-linear v-if="active" color="primary" :model-value="100 * state.done / state.total"
        aria-label="批量补字幕进度" rounded />
      <div class="avh-batch__row">
        <span>已保存 {{ state.saved }}</span><span>未找到 {{ state.missing }}</span>
        <span>已跳过 {{ state.skipped }}</span><span>失败 {{ state.failed }}</span>
      </div>
      <div v-if="state.message">{{ state.message }}</div>
      <details v-if="state.issues.length">
        <summary>未找到或失败的记录（最近 {{ state.issues.length }} 条）</summary>
        <div v-for="(issue, i) in state.issues" :key="i">{{ issue }}</div>
      </details>
    </div>
    <v-dialog v-model="dialog" max-width="430">
      <v-card title="批量补字幕">
        <v-card-text>
          将为{{ filtered ? '当前筛选结果' : '全部已入库影片' }}中的 <strong>{{ selection.length }}</strong>
          个版本逐个搜索字幕，包括尚未滚动显示的影片。按偏好语言保存到影片目录，已有字幕不会覆盖。
          <div class="mt-3">离开页面后任务会继续。可随时停止，重载插件会结束任务。</div>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="dialog = false">取消</v-btn>
          <v-btn color="primary" variant="flat" :disabled="pending || active || !enabled" @click="start">开始补字幕</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.avh-batch { display: grid; gap: 8px; margin-bottom: 12px; font-size: 13px; }
.avh-batch__row { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; }
.avh-batch__box {
  display: grid;
  gap: 8px;
  padding: 12px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.15);
  border-radius: 10px;
  overflow-wrap: anywhere;
}
.avh-batch summary { cursor: pointer; color: rgb(var(--v-theme-primary)); }
</style>
