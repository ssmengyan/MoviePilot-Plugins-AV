<script setup lang="ts">
/**
 * 站点搜索默认按番号聚合单站检索结果。单片选种使用任务接口，沿用多站规则和候选表。
 * 两个视图各自保留搜索状态。从影片详情跳转时只触发单片选种。
 */
import { computed, nextTick, ref, watch, type Ref } from 'vue'
import PtSquareView from './PtSquareView.vue'
import { posterSites } from '../../composables/ptSquareCache'
import type { OpenMoviePayload } from '../../composables/detailSeed'
import CandTable from '../common/CandTable.vue'
import EmptyState from '../common/EmptyState.vue'
import ErrorState from '../common/ErrorState.vue'
import { queueThumb } from '../common/common'
import { pushBottomToast } from '../../composables/bottomToast'
import { hostToast, type PluginApi } from '../../composables/usePluginApi'
import { requestSettingsSection } from '../../composables/settingsJump'
import { nowStr } from '../../composables/storeTypes'
import type { PluginStore } from '../../composables/usePluginStore'
import type { SearchTask, SiteOption } from '../../composables/storeTypes'
import { enterWithoutComposition } from '../../composables/ime'
import { duplicateConfirmMessage, shouldConfirmDuplicate } from '../../composables/filmMemory'
import { useHostConfirm } from '../../composables/useHostDialogs'
import { siteSearchResultKey, type MovieSiteSearch } from '../../composables/movieSiteSearch'
import type { CandDownloadPayload } from '../../composables/candKey'

const props = withDefaults(
  defineProps<{
    /** 数据台单一数据源（`Console.vue` 建好后传进来）。 */
    store: PluginStore
    /** 本插件实例 id：给 `Thumb` 拼图片代理地址用（后端给的相对地址也靠它）。 */
    pluginId?: string
    /**
     * 用请求器补封面（`plugin/detail`）。不传时退回 `NOOP_API`，补图失败不影响搜索。
     * 与 store 分开是因为 store 只暴露动作，不暴露底层请求器。
     */
    api?: PluginApi | null
    /** 宿主 toast（`moviepilot:toast` 注入），拿不到时静默降级。 */
    toast?: unknown
    /**
     * 从影片详情跳过来的一次性导航载荷（v1.1.0 阶段四）。
     *
     * 消费后立刻 `emit('searchConsumed')`，由壳置空 —— 因此它只在「跳转那一次」有效，
     * 切栏目回来不会又触发一次搜索。
     */
    searchRequest?: MovieSiteSearch | null
  }>(),
  { pluginId: '', api: null, searchRequest: null },
)

const emit = defineEmits<{
  /** 用户点「改范围」：请壳把弹窗切到设置台的「搜索站点」栏（宿主合同里的 switch）。 */
  (event: 'switch'): void
  /** 搜索完成 / 范围栏被点：请壳刷新右栏「运行概况」。 */
  (event: 'refreshSide'): void
  /** 候选表里点小封面或番号：把载荷原样上抛给壳（详情抽屉由壳统一打开）。 */
  (event: 'openMovie', payload: OpenMoviePayload): void
  /** 一次性导航载荷已消费：请壳把它置空（否则重渲染会再触发一次搜索）。 */
  (event: 'searchConsumed', request: MovieSiteSearch): void
  /**
   * 本栏发起了一次搜索（关键词已过空值校验）：请壳据此校准停靠侧签的对照编号。
   *
   * 为什么不由壳去看关键词：这一栏的输入框与搜索请求都是本视图自己的状态，
   * 壳只看得到“搜索开始了”，看不到“搜的是哪个词”；`doSearch()` 是唯一入口，
   * 在这里发一次就不会漏掉手动搜索、重试与载荷触发的三条路径。
   */
  (event: 'searchStarted', keyword: string): void
}>()

const t = hostToast(props.toast as any)
const posters = ref(true)
const posterView = ref<InstanceType<typeof PtSquareView> | null>(null)
const candTableRef = ref<InstanceType<typeof CandTable> | null>(null)
/** 宿主确认框（影片记忆 §5.3 的下单前软确认）。 */
const confirm = useHostConfirm()

const keyword = ref('')
/** 搜索在途：按钮 `:loading` + 文案「搜索中…」（老实现直接改按钮文字与 disabled）。 */
const searching = ref(false)
/** 上次成功搜索的时刻（`HH:MM:SS`）：老实现 `S.siteSearchAt`，只活在本页。 */
const searchedAt = ref('')
/** 最近一次搜索的结果任务：老实现 `S.siteTask`。 */
const task: Ref<SearchTask | null> = ref(null)
/** 搜索失败文案；成功后清空（老实现只 toast，这里同时留一条可重试的错误态）。 */
const errorText = ref('')
/** 「重试」按钮的转圈态。 */
const retrying = ref(false)
/**
 * 上一次成功搜索的「同条件复用键」（`siteSearchResultKey()`）。
 *
 * 从详情跳过来时用它判断「当前这份结果是不是同一个编号 + 同一套站点 + 同一条规则算出来的」，
 * 是就直接复用、不重发请求；手动点「重新搜索」不看它（显式意图优先）。
 */
const resultKey = ref('')
/** 从详情带过来的上下文（演员/封面）：只在该编号就是当前搜索词时才随请求发出。 */
const movieContext = ref<{ number: string; actor?: string; thumb?: string } | null>(null)
/** 已消费过的载荷对象（防止同一份载荷在一次搜索结束后被重复消费）。 */
let consumedRequest: MovieSiteSearch | null = null

/**
 * 上下文只在「搜索词就是那部片」时才附带：用户跳到站点搜索后又手动改了关键词，
 * 把上一部片的演员/封面挂到新请求上就是脏数据。
 */
function contextOf(target: string): { actor?: string; thumb?: string } {
  const ctx = movieContext.value
  if (!ctx) return {}
  if (String(ctx.number).trim().toUpperCase() !== String(target).trim().toUpperCase()) return {}
  return { actor: ctx.actor, thumb: ctx.thumb }
}

/** 站点名清单（老 `sitePickList()` 只回传 `S.sites` 的名字，不写回状态）。 */
const siteNames = computed<string[]>(() =>
  (props.store.sites.value as SiteOption[]).map(item => String(item?.name || '')).filter(Boolean),
)

const searchSites = computed(() => {
  const rule = props.store.rule.value
  return posterSites(siteNames.value, rule.sites || [], rule.prefSites || [])
})

/**
 * 本次搜索用的站点范围 = 规则里的 `sites`；**空数组 = 全部站点**。
 * 过滤掉规则里有、但当前站点清单里已没有的名字，避免给后端送一个不存在的站点名。
 */
const picked = computed<string[]>(() => {
  const names = siteNames.value
  return (props.store.rule.value.sites || []).map(String).filter(name => names.indexOf(name) >= 0)
})

/** 站点 → 适配器标签（老实现 `infoOf(n).adapterLabel`）。 */
function labelOf(name: string): string {
  const hit = (props.store.sites.value as SiteOption[]).filter(item => item.name === name)[0]
  return String(hit?.adapterLabel || '')
}

/** 范围回显：`馒头（馒头成人区…）、Rousi（…）`，空 = 「全部站点」。 */
const scopeText = computed<string>(() => {
  if (!picked.value.length) return '全部站点'
  return picked.value
    .map(name => {
      const label = labelOf(name)
      return label ? `${name}（${label}）` : name
    })
    .join('、')
})

/** 结果区展示：老实现是 `S.siteTask && cands.length ? candTable : 空态`。 */
const cands = computed(() => (Array.isArray(task.value?.cands) ? task.value?.cands || [] : []))
const hasResult = computed(() => !!task.value && cands.value.length > 0)

/** 无候选时的说明：后端给了原因就用它，否则给一句可照做的提示。 */
const emptyReason = computed(() =>
  String(task.value?.reason || '').trim() || '没有找到候选资源，可重新搜索或调整搜索范围',
)

/**
 * 按钮文案：搜索中 →「搜索中…」；已有结果 →「重新搜索」（手动点击强制重发）；
 * 其余 →「搜索站点」（老实现文案）。
 */
const searchLabel = computed(() => {
  if (searching.value) return '搜索中…'
  return task.value ? '重新搜索' : '搜索站点'
})

/** 计数不等于 0 时先解挂行内 loading，再换表（老实现是整块 innerHTML 重建）。 */
watch(task, async () => {
  candTableRef.value?.clearAllPending()
  await nextTick()
  candTableRef.value?.clearAllPending()
})

/** 整表解锁：整块结果都要换新时才用（重搜 / 结果被替换）。 */
function clearPending(): void {
  candTableRef.value?.clearAllPending()
  void nextTick(() => candTableRef.value?.clearAllPending())
}

/** 输入法组合态的 Enter 守卫（FND-009）：中文关键词选词时不再误触发站点搜索。 */
function onSearchEnter(event: KeyboardEvent): void {
  enterWithoutComposition(event, () => void doSearch(true))
}

/**
 * 搜索（老 `doSiteSearch()`）：空关键词只提示、不发请求。
 *
 * :param force: 手动点按钮时传 `true` —— 即使已有「同条件结果」也重新发一次检索；
 *   自动消费详情载荷时传 `false`，命中同样的条件就直接复用现有结果（不打扰站点限流）。
 */
async function doSearch(force = false): Promise<void> {
  const kw = keyword.value.trim()
  if (!kw) {
    t.warning('请先输入番号')
    return
  }
  // 手动输入姓名时使用海报检索，避免把多部影片记录为同一个任务。
  if (force && (!/\d/.test(kw) || /[\u3040-\u30ff\u3400-\u9fff]/.test(kw))) {
    posters.value = true
    posterView.value?.searchFor(kw)
    return
  }
  // 老实现用 `#ssBtn` 的 disabled 兜住重复点击；这里是显式守卫（语义一致）。
  if (searching.value) return
  // 关键词有效即告知壳层（含“同条件结果复用”这条不重发请求的路径）：停靠侧签要跟着换片。
  emit('searchStarted', kw)
  const sites = picked.value.slice()
  const nextKey = siteSearchResultKey(kw, sites, props.store.rule.value)
  if (!force && task.value && !errorText.value && resultKey.value && resultKey.value === nextKey) {
    return                              // 同条件结果复用：不重发请求
  }
  searching.value = true
  errorText.value = ''
  // 搜索开始就清掉旧结果：工具条上的「重新搜索」与新结果不会并存，避免用户看到上一部片的候选
  task.value = null
  searchedAt.value = ''
  resultKey.value = ''
  try {
    const res = await props.store.searchKeyword(kw, sites, contextOf(kw))
    if (!res.ok) {
      errorText.value = res.message || '请稍后重试'
      t.warning(res.message || '搜索失败，请稍后重试')
      return
    }
    const result = (res.data || null) as SearchTask | null
    task.value = result
    resultKey.value = nextKey
    searchedAt.value = nowStr()
    // 并进 store 的待确认列表要走 store 的方法（会作废在飞的读票）——
    // 以前直接写 `store.tasks.value`，绕过了序号闸，迟到的 `/tasks` 能把它盖回去（FND-017）。
    if (result) props.store.upsertTask(result)
    const count = Array.isArray(result?.cands) ? (result?.cands || []).length : 0
    // 老实现是一条 toast：命中走 ok（正文「kw · 选一个点「下载」」），没命中走 warn（正文取后端 reason）。
    if (count) {
      t.success(`搜到 ${count} 个候选`)
      t.info(`${kw} · 选一个点「下载」`)
    } else {
      t.warning('没有候选')
      t.info((result && result.reason) || '换个关键词或站点再试')
    }
    // 后端没有这个番号的封面时后台补一次（补到就换上）；老实现的调用点就是这里。
    if (result?.number && props.api) queueThumb(props.api, result.number)
    void props.store.refreshTasks(false)
    emit('refreshSide')
  } catch (err) {
    // 请求器抛异常（宿主断流 / 超时）也要落到可重试的错误态，而不是只在控制台里
    errorText.value = errorTextOf(err)
    t.warning(`搜索失败：${errorText.value}`)
  } finally {
    searching.value = false
    clearPending()
  }
}

/** 异常 → 一句人话（与 `usePluginApi.errorText` 同口径，这里单独取以免多引一个运行时依赖）。 */
function errorTextOf(err: unknown): string {
  const payload = (err as any)?.payload
  const message = String(payload?.message || (err as any)?.message || err || '').trim()
  return message || '请稍后重试'
}

/**
 * 消费详情跳转过来的一次性载荷。
 *
 * 三条约束：
 * 1. 搜索在飞时不动（等这一轮结束再看，`watch` 的 `searching` 依赖负责重入）；
 * 2. 同一份载荷只消费一次（壳会在消费后置空，但置空是异步的，这里用标记兜住）；
 * 3. 已有**同条件**成功结果就直接复用，不重发请求（`doSearch(false)` 里判断）。
 */
function consumeRequest(): void {
  const request = props.searchRequest
  if (!request || searching.value) return
  if (request === consumedRequest) return
  const target = String(request.number || '').trim()
  if (!target) return
  consumedRequest = request
  emit('searchConsumed', request)
  posters.value = false
  keyword.value = target
  movieContext.value = {
    number: target,
    actor: String(request.actor || ''),
    thumb: String(request.thumb || ''),
  }
  if (request.prefillOnly) {
    task.value = null
    errorText.value = searchedAt.value = resultKey.value = ''
    return
  }
  void doSearch(false)
}

watch(
  [() => props.searchRequest, searching],
  () => {
    if (searching.value) return
    consumeRequest()
  },
  { immediate: true, flush: 'post' },
)

/** 失败后的「重试」：重放上一次搜索（老实现点「搜索站点」等价）。 */
async function retry(): Promise<void> {
  retrying.value = true
  try {
    await doSearch(true)
  } finally {
    retrying.value = false
  }
}

/**
 * 行内「下载 / 仍要下载」：老 `bindDownloadButtons` → `startDownload(id, site, btn, force)`。
 *
 * 与任务页的唯一差别：这张卡片本身就是"搜索结果"，下完**不会消失**，所以成功时也要把
 * 那一行的转圈解下来（否则那一行会一直转到卡片被换掉）。转圈仍然只由**这一行**的结论结束：
 * 别的行完成、重搜之外的任何动作都不碰它。
 */
async function verifyTask(id: string): Promise<void> {
  if (!(await props.store.refreshTasks(false))) {
    pushBottomToast('warning', '下载队列读取失败，请稍后核对')
    return
  }
  const row = props.store.queue.value.find(q => q.taskId === id)
  if (row?.id) props.store.destination.value = { page: 'downloads', id: row.id }
  else pushBottomToast('warning', '尚无对应队列记录，请检查下载器。未重新提交。')
}

async function onDownload(payload: CandDownloadPayload): Promise<void> {
  // 软确认（影片记忆 §5.3）：不在库、但曾下载 / 有影片记忆的番号先弹确认框；取消就把这一行的转圈解下来
  const target = task.value
  if (target && shouldConfirmDuplicate(target)) {
    const ok = await confirm({
      type: 'warn',
      title: '可能重复下载',
      content: duplicateConfirmMessage(String(target.number || ''), target.seen, target.downloaded)
        || `「${target.number || ''}」曾下载过。要再下一次吗？`,
      confirmText: '仍要下载',
      cancelText: '先不下',
    })
    if (!ok) {
      clearRow(payload.taskId, payload.cid)
      return
    }
  }
  // `cid` 一起发：同站多候选各下一行，不再"按站点取第一条"（FND-002）
  const res = await props.store.startDownload(payload.taskId, payload.site, payload.force, payload.cid)
  // 同一行重复触发被 store 合并（正常点不出来）：静默，别动在飞那一次的转圈。
  if (res.kind === 'busy') return
  const site = String(payload.site || '').trim()
  clearRow(payload.taskId, payload.cid)
  if (!res.ok) {
    pushBottomToast('warning', res.kind === 'unknown' ? '结果待核实，请先检查下载器' : `${site ? site + ' · ' : ''}下载失败：${res.message || '请稍后重试'}`)
    return
  }
  if (task.value?.id === payload.taskId) task.value = { ...task.value, state: 'pushed' }
  delete props.store.unverified.value[payload.taskId]
  pushBottomToast(res.data?.receipt === 'syncing' ? 'warning' : 'success',
    res.data?.receipt === 'syncing' ? res.message : `已提交下载：${site ? site + ' · ' : ''}进度见「下载」页`)
  void props.store.refreshTasks(false)
}

/** 只解这一行（`任务id|候选键`），同站点的别的行不受影响。 */
function clearRow(taskId: string, cid: string): void {
  candTableRef.value?.clearRow(taskId, cid)
}

/**
 * 某一行等太久还没结论（`CandTable` 的 3 分钟安全阀）：只提示，不碰别的行、不取消请求。
 *
 * 站点搜索页以前**没接** `@timeout`（FND-017）：超时被解了转圈却一声不吭，用户以为
 * "点了没反应"又点一次。文案与任务页同一套。
 */
function onDownloadTimeout(payload: { site?: string; taskId: string }): void {
  const site = String(payload?.site || '').trim()
  props.store.unverified.value[payload.taskId] = true
  pushBottomToast('warning', `${site ? site + ' · ' : ''}提交超时，请先核对下载状态`)
}

/**
 * 候选表里点小封面或番号：载荷原样上抛给壳。
 *
 * 本视图不解析番号与 id（由 `CandTable` 决定），壳（`Console.vue`）统一接成详情抽屉。
 */
function onOpenMovie(payload: OpenMoviePayload): void {
  emit('openMovie', payload)
}

/** 「改范围」与范围条：本视图不改规则，直接切到设置台的「搜索站点」栏。 */
function changeScope(): void {
  // `switch` 只互换两个弹窗、不带载荷：用一次性便签让设置台实例直接落在「搜索站点」栏。
  requestSettingsSection('sites')
  emit('switch')
}

/** 点范围那一行也是同一个入口（不再弹指路提示）。 */
function onScopeClick(): void {
  changeScope()
}
</script>

<template>
  <div class="avh-sitesearch">
    <div class="avh-sitesearch__modes">
      <div class="avh-tabs" role="group" aria-label="搜索方式">
        <button type="button" :class="{ 'avh-tabs__on': posters }" :aria-pressed="posters"
          @click="posters = true">海报搜索</button>
        <button type="button" :class="{ 'avh-tabs__on': !posters }" :aria-pressed="!posters"
          @click="posters = false">单片选种</button>
      </div>
      <v-btn variant="text" size="small" prepend-icon="mdi-cog-outline" @click="changeScope">改范围</v-btn>
    </div>

    <PtSquareView
      v-show="posters"
      ref="posterView"
      :store="store"
      :api="api"
      :toast="toast"
      :plugin-id="pluginId"
      :search-sites="searchSites"
      @open-movie="onOpenMovie"
      @search-started="emit('searchStarted', $event)"
      @refresh-side="emit('refreshSide')"
    />

    <div v-show="!posters">
      <div class="avh-sitesearch__toolbar">
        <v-text-field
          v-model="keyword"
          class="avh-sitesearch__input"
          placeholder="输入番号，如 MIDV-946"
          aria-label="单片选种番号"
          autocomplete="off"
          density="compact"
          variant="outlined"
          hide-details
          :disabled="searching"
          @keydown.enter="onSearchEnter"
        />
        <v-btn
          color="primary"
          variant="flat"
          :loading="searching"
          :disabled="searching"
          prepend-icon="mdi-magnify"
          @click="doSearch(true)"
        >{{ searchLabel }}</v-btn>
        <div class="avh-sitesearch__spacer" />
        <span v-if="searchedAt" class="avh-sitesearch__hint">上次搜索 {{ searchedAt }}</span>
      </div>

      <div class="avh-sitesearch__range">
        <div class="avh-sitesearch__label">搜索范围</div>
        <div
          class="avh-sitesearch__scope"
          :title="scopeText"
          role="button"
          tabindex="0"
          aria-label="修改站点搜索范围"
          @click="onScopeClick"
          @keydown.enter.prevent="onScopeClick"
          @keydown.space.prevent="onScopeClick"
        >{{ scopeText }}</div>
      </div>

      <!-- 搜索在途：工具条下方一条不确定态进度（老实现只改按钮文字，看不出还在等） -->
      <v-progress-linear v-if="searching" indeterminate color="primary" class="mb-4" />

      <ErrorState
        v-if="errorText"
        :message="`站点搜索失败：${errorText}`"
        :retrying="retrying"
        @retry="retry"
      />

      <CandTable
        v-else-if="hasResult && task"
        ref="candTableRef"
        :task="task"
        :uncertain="!!store.unverified.value[String(task.id)] || store.tasks.value.some(t => t.id === task?.id && t.receipt === 'unknown')"
        @verify="verifyTask(String(task.id))"
        :plugin-id="pluginId"
        @download="onDownload"
        @timeout="onDownloadTimeout"
        @open-movie="onOpenMovie"
      />

      <!-- 搜到了但一条候选都没有：把后端给的原因说清楚，别只留一片空白 -->
      <EmptyState
        v-else-if="!searching && task"
        :text="emptyReason"
      />

      <EmptyState v-else-if="!searching" text="输入番号后按规则搜索候选版本" hint="搜索演员或片名请使用「海报搜索」" />
    </div>
  </div>
</template>

<style scoped>
.avh-sitesearch__modes {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 14px;
}

.avh-sitesearch__toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.avh-sitesearch__input {
  min-width: min(280px, 100%);
  flex: 0 1 360px;
}

.avh-sitesearch__input :deep(.v-field) {
  border-radius: var(--avh-radius-md);
}

.avh-sitesearch__spacer {
  flex: 1;
}

.avh-sitesearch__hint {
  font-size: 12px;
  color: var(--avh-muted);
}

/* 老实现是 `.fld > label + .chips`；这里只回显一行文本（站点不平铺成可点 chips）。 */
.avh-sitesearch__range {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.avh-sitesearch__label {
  font-size: 12px;
  color: var(--avh-muted);
}

.avh-sitesearch__scope {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 46rem;
  padding: 5px 10px;
  font-size: 12.5px;
  border-radius: var(--avh-radius-md);
  border: 1px solid var(--avh-border);
  background: var(--avh-surface-subtle);
  cursor: pointer;
  transition: border-color var(--avh-feedback);
}

.avh-sitesearch__scope:hover {
  border-color: var(--avh-border-hover);
}
</style>
