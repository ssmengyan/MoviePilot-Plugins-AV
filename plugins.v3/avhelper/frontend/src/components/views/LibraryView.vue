<script setup lang="ts">
/**
 * 视图：已入库的番号（2026-10-12 新增，用户诉求见 `docs/AVHelper-已入库列表设计.md`）。
 *
 * 一句话：**把 Emby 库里此刻所有的番号，按「发现榜单」那套卡片墙列出来**。
 *
 * | 项 | 口径 |
 * | --- | --- |
 * | 位置 | 左侧数据台独立一栏「已入库的番号」（排在「下载」之后） |
 * | 内容 | 当前库中已有的番号视频，**不包含已删除的**（后端 `/library` 直读 Emby 索引，文件删了下一轮就不在其中） |
 * | 交互 | 点卡片 = 打开在线详情（与发现榜单同一个抽屉：简介 / 资料 / 预览图 / 磁力 / 长图）； |
 * |      | 卡片上的「▶ 观看」= 直达 Emby（MB）观看地址（`lib.url`，新标签页）； |
 * |      | 已入库的片子进详情页本来就有「在 Emby 中打开 ↗」（0.2.3 就有，本轮不动它） |
 * | 翻页 | 只渲染**前 60 条**，滚到底自动追加下一批（`composables/usePagedList.ts`：纯前端分段渲染，数据仍一次取回） |
 *
 * 与「下载历史」的分工（用户 2026-10-12 重新定义过，别混）：
 * - 这一栏 = **库里现在有什么**（实时，删了就没有）；
 * - 「下载历史」= **本插件下载过什么**（台账，文件删了也还在）。
 * 所以库里那些"本来就有、不是插件下的"片子只出现在这里，不会出现在下载历史里。
 *
 * 数据只有一个来源：`GET plugin/library`（契约 §4）。**不碰 store**：`/bootstrap` 那份快照
 * 里没有库列表，也不该为这一页去给它加字段（`/bootstrap` 有"首屏 0.03 秒"的纪律，
 * 往里塞一次 Emby 全库抓取就破了）。
 *
 * 三条既有纪律（与历史页同一套，别在这里破例）：
 * 1. `api` 是壳（`Console.vue` 的 `bindPluginApi`）已经补好实例 id 的请求器，这里只写
 *    `plugin/library`；再补一次 id 会变成 `plugin/<id>/<id>/library`；
 * 2. 颜色全走 `rgb(var(--v-theme-…))`，不写死深色值；
 * 3. 封面**不发额外网络请求**：`thumb` 由后端从本地「番号 → 封面」索引与 7 天详情缓存里捞，
 *    没有就是没有（卡片画番号占位）。这一页只按发现榜单同一条纪律预热**前 6 张**详情
 *    （`createDetailPrefetcher` 的串行 + 限量），预热回来的详情会顺手把封面写进后端索引，
 *    所以第二趟进来能多出几张图 —— 但绝不为了铺满封面去逐个番号起 javdb 子进程。
 *
 * 列表**翻页**（2026-10-15 加，方案 §2.4 P4）：用户口径是「这个列表没有翻页功能，库里很多内容
 * 都没有这种翻页」—— 早先那句"本机 109 条，一次画完比翻页好用"**已被用户否决**，别再改回去。
 * 现在的口径：数据仍然一次取回（`GET /library` 不动），但**只渲染前 60 条**，滚到底自动追加下一批
 * （`composables/usePagedList.ts`，纯前端分段渲染；末尾哨兵那行同时兼作进度提示）。
 * 先不上虚拟滚动 / 服务端分页的理由见 `usePagedList.ts` 的文件头：卡片墙一屏几十张、量级还在几百，
 * 分段渲染就够；等库里到几千条再上服务端分页 + 虚拟滚动。**筛选 / 排序 / 搜索的语义不受影响**：
 * 这一层只做"前缀切片"，源头数组仍是下面那份**全量过滤结果**。
 *
 * 刻意**不做**：
 * - 不在卡片上做「移除/删除」：这一栏是 Emby 的实时投影，要删片得去 Emby 里删，
 *   插件里给一个"看起来能删"的按钮只会误导（台账那边的「移除记录」是另一回事）；
 * - 不显示磁力/发行日/时长：库索引里没有这些（要抓一遍 javdb 才有），
 *   `NumCard` 的库模式按"有什么画什么"处理（见 `NumCard.vue` 的差异 3）。
 *
 * v4 刮削线（0.7.0）加的**版本角标**（v4.1 §9.2 第 6 条）：同番号多版本时在卡片**右上角**画
 * `中字` / `流出` / `中字流出` / `4K` / `2版本`。`NumCard` 不认识 `version_tags` / `badge`，
 * 成品串由本视图的 `versionBadgeOf()` 算出后经 `versionBadge` prop 传入，与状态徽标同组画在右上角。
 * 数据缺字段（老后端）时 `versionBadgeOf()` 返回空串、整颗不渲染。
 *
 * P2-3：每张卡下方原本外挂的整行「↻ 重刷元数据」按钮已移除，改为封面右下角的毛玻璃圆形图标按钮，
 * 经 `NumCard` 的 `overlay` 插槽注入（桌面端悬停卡片或正在刷新时浮现，触屏设备常驻半透明显示）。
 * 按钮的可点区域、转圈态与防重复点击口径不变，刷新逻辑仍走 `createLibraryRefresher()`。
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import SubtitleBatchPanel from './SubtitleBatchPanel.vue'
import { requestSettingsSection } from '../../composables/settingsJump'
import EmptyState from '../common/EmptyState.vue'
import ErrorState from '../common/ErrorState.vue'
import NumCard from '../common/NumCard.vue'
import PosterGridSkeleton from '../common/PosterGridSkeleton.vue'
import type { CardMovie } from '../common/NumCard.vue'
import { createDetailPrefetcher } from '../../composables/prefetchDetail'
import { createLibraryRefresher } from '../../composables/libraryRefresh'
import { seedFromCard, type OpenMoviePayload } from '../../composables/detailSeed'
import { sharedViewCache } from '../../composables/viewCache'
import { usePagedList } from '../../composables/usePagedList'
import { errorText, hostToast, unwrap, type PluginApi } from '../../composables/usePluginApi'
import {
  filterLibraryItems,
  matchesSubtitles, subtitleFilters, subtitleLabel, subtitleState,
  type SubtitleVersion, type SubtitleFilter, subtitleBlocks,
  libraryErrorState,
  scheduleAfterRefresh,
} from '../../composables/libraryFilter'

const props = withDefaults(
  defineProps<{
    /** 本插件实例 id：给 `NumCard` → `Thumb` 拼图片代理地址用。 */
    pluginId?: string
    /** 宿主请求器（已补插件 id）：`plugin/library` 与详情预热走它。 */
    api?: PluginApi | null
    /** 宿主 toast（`moviepilot:toast` 注入），拿不到时静默降级。 */
    toast?: unknown
  }>(),
  { pluginId: '', api: null },
)

const emit = defineEmits<{
  /** 点卡片：把番号交出去，由壳打开「影片详情」抽屉（与发现榜单同一个事件名与形状）。 */
  (event: 'openMovie', payload: OpenMoviePayload): void
  (event: 'switch'): void
}>()

const t = hostToast(props.toast as any)
const { isRefreshing, refreshItem } = createLibraryRefresher(() => props.api, t)

/** 端点：契约 §4 的 `GET /library`。 */
const ENDPOINT = 'plugin/library'

/**
 * 每批渲染多少张（用户口径 **60**，与 `usePagedList` 的默认值同数；这里显式写出来，
 * 以后这一栏想调批次只改这一处，别去动通用件的默认值）。
 */
const LIBRARY_PAGE_SIZE = 60

/** 库列表（后端已按入库时间新→旧给好，前端不再排序）。 */
type LibraryMovie = CardMovie & { lib?: { versions?: SubtitleVersion[] } | null }
const items = ref<LibraryMovie[]>([])
const subtitleFilter = ref<SubtitleFilter>('all')
const fetching = ref(new Set<string>())
const batchActive = ref(false)

function sourceKey(source: SubtitleVersion) {
  return JSON.stringify([source.itemId, source.sourceId])
}

async function fetchSubtitle(movie: LibraryMovie, source: SubtitleVersion) {
  const key = sourceKey(source)
  if (!props.api || !source.canFetch || fetching.value.has(key)) return
  fetching.value.add(key)
  try {
    const response = await props.api.post('plugin/library/subtitles', {
      number: movie.number, id: movie.lib?.id, itemId: source.itemId, sourceId: source.sourceId,
    }, { timeout: 180000 })
    if (!response?.success) throw new Error(response?.message || '字幕未保存，请刷新查看')
    viewCache.invalidate()
    source.subtitles = ['external']
    source.canFetch = false
    t.success(movie.number + ' · ' + response.message)
    await load()
  } catch (err) {
    t.warning(movie.number + ' · ' + errorText(err))
  } finally {
    fetching.value.delete(key)
  }
}
/** 后端给的库里总数（过滤只改显示行数，计数仍按全量）。 */
const total = ref(0)
/**
 * 媒体库连上了没有。
 *
 * 后端只在**列表为空**时才带这个字段：空列表可能是"库里真没片"，也可能是"Emby 没连上"
 * （`emby().index()` 静默降级成空索引）。两者给用户的下一步完全不同（一个去看片、
 * 一个去查设置），所以必须分开说，不能让用户对着"库里没有片子"去翻 Emby。
 */
const libraryReady = ref(true)
/** 加载中（首屏与手动刷新都会置上；刷新时列表保留，只把按钮转起来）。 */
const loading = ref(false)
/** 读失败、且**没有任何旧数据**时的原因（进 `ErrorState`）。 */
const error = ref('')
/**
 * 后台刷新失败、但墙上已经有旧数据时的非破坏提示（FND-016）。
 *
 * 以前失败一律写 `error.value`，模板用 `ErrorState` 把整面卡片墙替掉 —— 一次网络抖动就
 * 把用户正在看的库清成错误页，与"失败不清空已有列表"的纪律相反。现在只挂一条提示条。
 */
const warning = ref('')
/** 是否已经成功读过一次。 */
const loaded = ref(false)

/** 搜索词：番号 / 片名 / 演员，本地过滤。 */
const query = ref('')

/**
 * 切栏 SWR 快照（阶段五 05）。
 *
 * 数据台是 `<component :is>` 切栏（**没有 keep-alive**），切走就是卸载；以前每次切回本栏
 * 都要清空列表 + 画整页骨架 + 等一次 `GET /library`（实测约 1 秒的闪烁）。现在挂载时
 * 先拿快照 0ms 画出上次的列表，只有快照过期（>30s）才在后台静默刷新。
 *
 * 必须是 `sharedViewCache`（模块级单例）而不能是 `createViewCache()`：后者每个组件实例
 * 都新建一份，切栏重挂就又是空的。
 *
 * 手动「刷新」与「重刷元数据」都会 `invalidate()`：那是用户明确要求看最新的两条路径，
 * 绝不能让快照冒充结果。
 */
const viewCache = sharedViewCache<{ items: CardMovie[]; total: number; libraryReady: boolean }>(
  'library',
  undefined,
  props.pluginId,
)

/**
 * 过滤后的行（FND-016）：番号走 `normKey` 归一，演员名同时查 `actors[]`
 * （卡片展示用它，`item.actor` 常为空 —— 以前搜中文演员名搜不到已入库的片）。
 */
const rows = computed(() => filterLibraryItems(items.value, query.value)
  .filter(movie => matchesSubtitles(movie.lib?.versions, subtitleFilter.value)))

/** 是否带过滤条件 —— 决定空态说"库里没有片子"还是"没匹配到"。 */
const filtered = computed(() => subtitleFilter.value !== 'all' || !!String(query.value || '').trim())
const unauthorized = computed(() => rows.value.reduce((total, movie) =>
  total + (movie.lib?.versions?.filter(v => v.fetchBlock === 'unauthorized').length || 0), 0))

function openLibrarySettings() {
  requestSettingsSection('library')
  emit('switch')
}

/**
 * 卡片墙**分段渲染**（2026-10-15 加）：源数组仍是上面那份**全量过滤结果**（`rows`），
 * 这一层只决定"画多少" —— 首屏 60 张，滚到底自动追加下一批（见 `usePagedList.ts`）。
 *
 * 三条边界：
 * 1. **不给后端加 `page`/`limit`**：库列表本来就一次取回，服务端分页留给"到几千条"那一版；
 * 2. **不改筛选/排序/搜索语义**：`rows`（计数、空态判定、详情预热都还用它）一字未动，
 *    这里只拿它的前缀；
 * 3. **换筛选词 = 源数组换身份** → `usePagedList` 自动回到第一批（`shown` 重置为 60），
 *    不会出现"筛出 300 张一口气全画"。
 */
const {
  rows: pagedRows,
  shown: shownRows,
  total: pagedTotal,
  hasMore,
  sentinel,
} = usePagedList(rows, { pageSize: LIBRARY_PAGE_SIZE })

/** 末尾哨兵那行文案：还有下一批就报进度，到底了就说加载完了。 */
const pagedHint = computed(() => (
  hasMore.value
    ? `已显示 ${shownRows.value} / ${pagedTotal.value} 部 · 继续下滑自动加载`
    : `已全部加载（${pagedTotal.value} 部）`
))

/** 工具条那句计数：`共 N 部`；有过滤时补一句「已筛出 M 部」。 */
const summary = computed(() => {
  const all = total.value || items.value.length
  return filtered.value ? `共 ${all} 部 · 筛出 ${rows.value.length} 部` : `共 ${all} 部`
})

/** 详情预热器：本视图一份队列（串行、限量、卸载即 flush，见 `prefetchDetail.ts`）。 */
const prefetcher = createDetailPrefetcher(() => props.api)

/**
 * 读一次库列表。
 *
 * - `fresh` = 手动刷新：多带一个 `fresh=1`，让后端**丢掉 Emby 索引那 5 分钟缓存**重抓
 *   （"我刚在 Emby 里删了这部片，怎么还在"就靠它）；
 * - `notify` = 手动刷新时给一句 toast；首屏与失败重试都是静默的（失败已落在 `ErrorState` 里）；
 * - 失败**不清空**已有列表：网络抖一下不该把用户正在看的墙清成空白。
 */
async function load(fresh = false, notify = false): Promise<void> {
  if (loading.value) return
  loading.value = true
  error.value = ''
  warning.value = ''
  if (notify) t.info('正在读取媒体库…')
  try {
    const client = props.api
    if (!client || typeof client.get !== 'function') throw new Error('宿主 api 不可用')
    const response = await client.get(ENDPOINT, { params: fresh ? { fresh: 1 } : {} })
    const payload: any = unwrap<any>(response)
    if (payload && typeof payload === 'object' && payload.success === false) {
      throw new Error(String(payload.message || '已入库列表读取失败'))
    }
    const list = Array.isArray(payload?.items) ? payload.items : []
    items.value = list as CardMovie[]
    total.value = Number(payload?.total || list.length) || list.length
    // 字段缺省（老后端）时按"连上了"处理：宁可显示"库里没有片子"，也别乱指路去查设置
    libraryReady.value = payload?.libraryReady === undefined ? true : !!payload.libraryReady
    loaded.value = true
    // 写回模块级快照：下次切回本栏 0ms 出列表（只存数据，不存 `loading` / `error` 这些瞬时态）
    viewCache.set({
      items: items.value,
      total: total.value,
      libraryReady: libraryReady.value,
    })
    if (notify) t.success(`共 ${total.value} 部`)
  } catch (err) {
    // 有旧数据就只是"这次没刷新成功"：保留卡片墙，挂一条提示；没有旧数据才进错误态。
    const decided = libraryErrorState(items.value.length > 0, errorText(err))
    error.value = decided.error
    warning.value = decided.warning
    if (notify) t.warning(`已入库列表读取失败：${decided.error || decided.warning}`)
  } finally {
    loading.value = false
  }
}

/** 点卡片：交给壳开详情抽屉（在线详情：简介 / 资料 / 预览图 / 磁力 / 长图）。 */
function openCard(movie: CardMovie): void {
  // 顺带把卡片已有的字段当种子摘要交给抽屉：首帧立刻有封面与番号，不用对着空白等详情
  emit('openMovie', {
    number: String(movie.number || ''),
    id: String(movie.id || ''),
    seed: seedFromCard(movie),
  })
}

/** 鼠标进入卡片：抢跑一次详情（点下去时多半已经在路上）。 */
function hoverCard(movie: CardMovie): void {
  prefetcher.enqueue(movie.number, movie.id)
}

/**
 * 「重刷元数据」（卡片右下角那颗）：通知媒体服务器重刷成功后，**丢掉切栏快照**。
 *
 * 重刷的意义就是换封面/元数据，不失效的话用户切走再回来会看到旧快照里的旧图
 * （快照里存的是整行卡片数据）。刷新成功后再静默重拉一次，新结果立即进列表。
 */
async function refreshCard(itemId: string): Promise<void> {
  const ok = await refreshItem(itemId)
  if (!ok) return
  viewCache.invalidate()
  // Emby 收下重刷请求只是入队：立刻重读拿回来的还是旧元数据，还会把旧值写回切栏快照。
  // 等它扫完一个短窗口再读（FND-016）。
  scheduleAfterRefresh(() => void load(false, false))
}

/** 卡片 key：番号 + 下标（同一番号理论上不会重复，防后端异常数据把 key 撞了）。 */
function cardKey(movie: CardMovie, index: number): string {
  return `${movie.number || ''}#${index}`
}

/**
 * 版本角标（v4.1 §9.2 第 6 条：同番号多版本时在卡片**右上角**画版本徽标，
 * 如 `中字` / `流出` / `中字流出` / `4K` / `2版本`）。
 *
 * 数据三处都认，**缺字段一律什么都不画**（老后端没有这些字段时卡片与以前一模一样）：
 * 1. `badge`（后端算好的成品串，优先）；
 * 2. `version_tags` 数组（`["中字","流出"]` → `中字/流出`）；
 * 3. `version_tags` 字典（契约 §3.1 的键：`is_zh_sub` / `is_uncensored_leak` / `resolution` /
 *    `is_iso` / `is_vr`）。
 * 同一番号有多个实例时（`version_count` / `versions` > 1）追加 `N版本`。
 */
function versionBadgeOf(movie: CardMovie): string {
  const row = movie as Record<string, any>
  const direct = String(row.badge ?? '').trim()
  const labels: string[] = []
  const push = (value: unknown) => {
    const label = String(value ?? '').trim()
    if (label && !labels.includes(label)) labels.push(label)
  }
  if (!direct) {
    const tags = row.version_tags
    if (Array.isArray(tags)) tags.forEach(push)
    else if (tags && typeof tags === 'object') {
      const dict = tags as Record<string, any>
      if (dict.is_zh_sub) push('中字')
      if (dict.is_uncensored_leak) push('流出')
      const resolution = String(dict.resolution ?? '').trim()
      if (resolution) push(/2160|4k/i.test(resolution) ? '4K' : resolution.toUpperCase())
      if (dict.is_iso) push('ISO')
      if (dict.is_vr) push('VR')
      if (dict.part_no) push(String(dict.part_no))
      if (dict.edition) push(String(dict.edition))
    }
  }
  const merged = [direct, labels.join('/')].filter(Boolean).join(' ')
  const count = Number(row.version_count ?? row.versions ?? 0)
  if (count > 1) return merged ? `${merged} ${count}版本` : `${count}版本`
  return merged
}

// 列表一变就预热前 6 张（与发现榜单同一个 `PREFETCH_N`）；挂载即读一次。
watch(rows, list => prefetcher.enqueueMany(list), { immediate: true })

onBeforeUnmount(() => {
  // 卸载即作废在途的预热（在飞的那条回来也不会写缓存）
  prefetcher.flush()
})

// 首屏：先拿切栏快照（0ms 出列表），再按需静默刷新。
//
// 这一栏没有轮询（库只在媒体服务器侧变动，没有秒级需求）；壳切栏会重挂组件，
// 所以“进来就是最新的”仍成立 —— 快照只用于免掉那次“清空 + 骨架 + 等 1 秒”的闪烁。
// 快照过期（>30s）时后台静默重拉，回来后平滑替换；手动「刷新」走 `load(true, true)`。
function restoreFromCache(): boolean {
  const snapshot = viewCache.get()
  if (!snapshot) return false
  items.value = snapshot.items as CardMovie[]
  total.value = snapshot.total
  libraryReady.value = snapshot.libraryReady
  loaded.value = true
  return true
}

/** 工具条那颗「↻ 刷新」：用户明确要求看最新的 → 丢快照 + 强刷。 */
function refreshNow(): void {
  viewCache.invalidate()
  void load(true, true)
}

if (restoreFromCache() && viewCache.isFresh()) {
  // 快照还在 TTL 内：一帧都不刷（切栏来回不该产生任何请求）
} else {
  void load(false, false)
}
</script>

<template>
  <div class="avh-library">
    <!-- 本地按字幕状态和关键词组合筛选 -->
    <div class="avh-library__toolbar">
      <v-select
        v-model="subtitleFilter" :items="subtitleFilters" class="avh-library__filter"
        aria-label="按字幕状态筛选" density="compact" variant="outlined" hide-details
      />
      <div class="avh-library__spacer" />

      <v-text-field
        v-model="query"
        class="avh-library__q"
        density="compact"
        variant="outlined"
        hide-details
        clearable
        single-line
        prepend-inner-icon="mdi-magnify"
        placeholder="番号 / 片名 / 演员"
        aria-label="按番号、片名或演员过滤已入库的番号"
      />

      <v-btn variant="outlined" size="small" :loading="loading" @click="refreshNow">↻ 刷新</v-btn>
    </div>

    <!-- 计数：过滤只改下面的**行数**，总数仍是库里全部 -->
    <div v-if="!error && (loaded || items.length)" class="avh-library__stats">
      <v-chip size="x-small" variant="flat" color="success" label>已入库</v-chip>
      <span class="avh-library__hint">{{ summary }}</span>
      <span class="avh-library__hint">中字标签来自文件名或下载记录，可能是硬字幕</span>
    </div>

    <v-alert v-if="unauthorized && !loading && !warning && !error" type="warning" variant="tonal" density="compact" class="mb-3">
      有 {{ unauthorized }} 个版本的目录未获补字幕授权。
      <v-btn size="small" variant="text" @click="openLibrarySettings">前往媒体库设置</v-btn>
    </v-alert>
    <SubtitleBatchPanel
      :api="props.api" :movies="rows" :filtered="filtered"
      :enabled="!warning && !loading && !error && !fetching.size && ['all', 'missing'].includes(subtitleFilter)"
      @busy="batchActive = $event" @refresh="refreshNow"
    />

    <!-- 后台刷新失败但有旧数据：只挂一条提示，卡片墙留着（FND-016） -->
    <v-alert
      v-if="warning && !error"
      type="warning"
      variant="tonal"
      density="compact"
      class="avh-library__warn"
      closable
      @click:close="warning = ''"
    >这次刷新失败：{{ warning }}（列表仍是上一次的结果）</v-alert>

    <ErrorState
      v-if="error"
      :message="`已入库列表读取失败：${error}`"
      :retrying="loading"
      @retry="load(false, false)"
    />

    <PosterGridSkeleton v-else-if="loading && !items.length" :count="12" />

    <!-- 媒体库没连上：与"库里真没片"分开说，下一步动作不一样 -->
    <EmptyState
      v-else-if="!libraryReady && !items.length"
      text="没有连上 Emby 媒体库"
      hint="插件默认复用 MoviePilot「设置 → 媒体服务器」里已启用的 Emby；也可以在「设置 → 媒体库」里单独填 host 与 api_key"
    />

    <EmptyState
      v-else-if="!items.length"
      text="媒体库里还没有片子<br>下载并整理入库后，这里会按入库时间列出全部番号"
    />

    <EmptyState
      v-else-if="filtered && !rows.length"
      text="没有匹配的番号"
      hint="试试清空搜索词或切换字幕筛选"
    />

    <template v-else>
      <div class="avh-library__grid">
        <!--
          卡片右上角的版本角标（v4.1 §9.2-6）：成品串由 `versionBadgeOf()` 算出后交给 `NumCard`
          与状态徽标同组绘制；缺字段时返回空串，那一颗不渲染（老后端行为不变）。
          列表源是 `pagedRows`（`usePagedList` 的已渲染段，首屏 60 张），**不是**全量的 `rows`。
          卡片右下角的「重刷元数据」按钮经 `overlay` 插槽注入；`--busy` 让正在刷新的那张卡常显按钮。
        -->
        <div
          v-for="(movie, index) in pagedRows"
          :key="cardKey(movie, index)"
          class="avh-library__cell"
          :class="{ 'avh-library__cell--busy': !!movie.lib?.id && isRefreshing(movie.lib?.id) }"
        >
          <NumCard
            :movie="movie"
            :plugin-id="pluginId"
            mode="library"
            :version-badge="versionBadgeOf(movie)"
            @select="openCard(movie)"
            @hover="hoverCard(movie)"
          >
            <template v-if="movie.lib?.id" #overlay>
              <v-btn
                class="avh-library__refresh"
                icon="mdi-refresh"
                size="small"
                variant="text"
                density="comfortable"
                :loading="isRefreshing(movie.lib?.id)"
                :disabled="isRefreshing(movie.lib?.id)"
                title="通知 Emby 重刷元数据"
                aria-label="通知 Emby 重刷元数据"
                @click.stop="refreshCard(movie.lib?.id || '')"
              />
            </template>
          </NumCard>
          <div
            v-for="(source, i) in movie.lib?.versions" :key="sourceKey(source)"
            class="avh-library__subtitle" :title="source.path.split(/[\\/]/).pop()"
          >
            <span :class="{ 'avh-library__found': subtitleState(source) === 'present' }">
              <template v-if="(movie.lib?.versions?.length || 0) > 1">{{ i + 1 }} · {{ source.res }} </template>
              {{ subtitleLabel(source) }}
            </span>
            <v-btn
              v-if="source.canFetch" size="small" color="primary" variant="flat"
              :aria-label="movie.number + ' 版本 ' + (i + 1) + ' 搜索并保存字幕'"
              :disabled="batchActive" :loading="fetching.has(sourceKey(source))" @click="fetchSubtitle(movie, source)"
            >补字幕</v-btn>
            <span v-else-if="subtitleState(source) !== 'present'" class="avh-library__hint">
              {{ subtitleBlocks[source.fetchBlock || ''] || '请核对路径或番号' }}
            </span>
          </div>
        </div>
      </div>

      <!--
        末尾哨兵（`usePagedList` 的 `sentinel`，2026-10-15 加）：
        滚到底自动追加下一批就靠它往上找**真正在滚的那一层**（判定照抄 `common/BackToTop.vue`），
        所以它**必须待在滚动层内部**，不能挪到视图外面去。顺带兼作进度提示。
      -->
      <div ref="sentinel" class="avh-library__more">
        <span class="avh-library__hint">{{ pagedHint }}</span>
      </div>
    </template>
  </div>
</template>

<style scoped>
/* 工具条：与下载页 / 历史页同款（`.toolbar` + `.hint` + `.spacer`） */
.avh-library__toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}

.avh-library__hint {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.avh-library__filter {
  flex: 0 1 164px;
}

.avh-library__subtitle {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
  justify-content: space-between;
  min-height: 28px;
  margin: 4px 2px 0;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.76);
}

.avh-library__found {
  color: rgb(var(--v-theme-success));
}

.avh-library__spacer {
  flex: 1;
}

/* 搜索框宽度固定：不跟着输入内容长短伸缩，工具条高度就不会跳（照历史页） */
.avh-library__q {
  width: 220px;
  flex: none;
}

@media (max-width: 520px) {
  .avh-library__toolbar {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .avh-library__spacer {
    display: none;
  }

  .avh-library__q {
    width: 100%;
    grid-row: 2;
    grid-column: 1 / -1;
  }
}

.avh-library__stats {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.avh-library__warn {
  margin-bottom: 10px;
}

/* 与发现页和骨架屏共用列宽。 */
.avh-library__grid {
  display: grid;
  gap: var(--avh-grid-gap);
  grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--avh-poster-min)), 1fr));
}

/* 卡片定位盒子（版本角标要贴在卡片右上角）：`flex` 列让卡片撑满同一行的高度，观感与原来一致 */
.avh-library__cell {
  position: relative;
  display: flex;
  flex-direction: column;
}

/* 末尾哨兵（`usePagedList` 的 `sentinel`）：只画一行进度提示；滚动到底自动追加靠它定位滚动层 */
.avh-library__more {
  padding: 14px 4px 2px;
  text-align: center;
}

.avh-library__cell :deep(.avh-card) {
  flex: 1 1 auto;
}

/*
 * 「重刷元数据」按钮：封面右下角的毛玻璃圆形图标按钮（经 `NumCard` 的 `overlay` 插槽注入）。
 *
 * 浮现时机由 `NumCard` 的 `.avh-card__overlay` 控制（桌面端悬停卡片或键盘聚焦时浮现，
 * `@media (hover: none)` 下常驻半透明）；本视图只负责按钮外观与"正在刷新时常显"。
 * `!important` 用于覆盖 Vuetify `variant="text"` 的透明底色。
 */
.avh-library__refresh {
  color: rgb(var(--v-theme-on-surface)) !important;
  background: rgba(var(--v-theme-surface), 0.62) !important;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.18);
  border-radius: 50%;
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18);
}

.avh-library__refresh:hover {
  background: rgba(var(--v-theme-surface), 0.85) !important;
  border-color: rgba(var(--v-theme-primary), 0.55);
}

/* 正在刷新：不依赖悬停，始终显示按钮与转圈态 */
.avh-library__cell--busy :deep(.avh-card__overlay) {
  opacity: 1;
  transform: none;
}
</style>
