<script setup lang="ts">
/**
 * 视图：下载历史（0.3.4 新增的第七栏，见 `docs/AVHelper-下载历史设计.md` §5.1）。
 *
 * 用户诉求原话是"像 MP 的媒体整理那样能看下载过哪些片"：所以这一页是**台账表格**，
 * 不是卡片墙 —— 一行一部，封面/番号/标题/演员/大小/完成时间/库状态/操作八列，
 * 信息密度对齐 MP「媒体整理」。
 *
 * 数据只有一个来源：`GET plugin/downloads`（插件自管的 SQLite 台账）。**不碰 store**：
 * `/bootstrap` 那份快照里没有台账（也不该为了这一页去加字段），所以本视图自己拉、
 * 自己过滤、自己就地更新。
 *
 * 三条纪律（都是本项目的既有约定，别在这里破例）：
 * 1. `api` 是壳（`Console.vue` 的 `bindPluginApi`）已经补好实例 id 的请求器，
 *    所以这里只写 `plugin/downloads`；再补一次 id 会变成 `plugin/<id>/<id>/downloads`。
 * 2. 颜色全走 `rgb(var(--v-theme-…))`，不写死深色值（老宿主主题浅色时也能看）。
 * 3. 破坏性操作先过宿主确认弹窗（`moviepilot:confirm`，拿不到时 `useHostConfirm`
 *    自动降级 `window.confirm`），与订阅页「取消」、设置台「清空通知」同一道闸。
 *
 * 列表**翻页**（2026-10-15 加，与「已入库的番号」栏同一套）：数据仍然一次取回
 * （`GET /downloads` 不动），但**只渲染前 60 条**，滚到底自动追加下一批
 * （`composables/usePagedList.ts`，纯前端分段渲染；末尾哨兵那行同时兼作进度提示）。
 * 先不上虚拟滚动 / 服务端分页的理由见 `usePagedList.ts` 的文件头。**筛选（搜索 / 只看不在库）、
 * 计数、行 key、移除记录等语义不受影响**：这一层只做"前缀切片"，源头数组仍是下面那份
 * **全量过滤结果** `rows`。
 *
 * 「全部记忆足迹」（影片记忆 §5.4，2026-11 加）：**不新建第三个页签**，工具条最左多一组两档
 * 范围切换胶囊 —— `本插件下载`（默认，上面那套一字不改）/ `全部记忆足迹`（懒加载
 * `GET plugin/memory`：曾入 Emby 后被删的、本插件下过的、手动标「不收藏」的全在这）。
 * 记忆档的工具条有自己的搜索（番号/标题/演员/备注）+ 状态筛选胶囊 + 计数概况；表格列与
 * 下载历史同一视觉风格；操作支持「标不收藏 ↔ 改回已看过 / 改备注 / 忘掉记录（可选同时从下载历史移除）」。
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue'
// 台账这张表只在**本页**用，所以类型与纯函数收在自己的 composable 里
// （`storeTypes.ts` / `usePluginStore.ts` 这一批由另一条线在改，别去共享文件里加字段）。
import EmptyState from '../common/EmptyState.vue'
import ErrorState from '../common/ErrorState.vue'
import Thumb from '../common/Thumb.vue'
import { errorText, hostToast, type PluginApi } from '../../composables/usePluginApi'
import { runListRequest } from '../../composables/envelopeRequest'
import { useHostConfirm } from '../../composables/useHostDialogs'
import { seedFromCard, type OpenMoviePayload } from '../../composables/detailSeed'
import { enterWithoutComposition } from '../../composables/ime'
import { sharedViewCache } from '../../composables/viewCache'
import {
  HISTORY_DOWNLOADS_CACHE_KEY,
  HISTORY_MEMORY_CACHE_KEY,
} from '../../composables/memorySync'
import { usePagedList } from '../../composables/usePagedList'
import { safeUrl } from '../../composables/safeUrl'
import {
  completedText,
  displayNumber,
  filterRecords,
  inLibrary,
  normKey,
  parseDownloadList,
  recordKey,
  sizeLabel,
  withinGrace,
  type DownloadCounts,
  type DownloadRecord,
} from '../../composables/downloadHistory'
import {
  memoryMatches,
  memoryQueryHit,
  memoryResponse,
  memoryStatusText,
  memoryStatusTone,
  parseMemoryList,
  type MemoryCounts,
  type MemoryFilter,
  type MemoryRecord,
} from '../../composables/filmMemory'

const props = withDefaults(
  defineProps<{
    /**
     * 宿主注入的已认证请求器（`Console.vue` 的 `currentApi()`）。
     *
     * 本视图**不**要 `store`：台账数据不在 `/bootstrap` 里，走 store 得给它加字段，
     * 而 `usePluginStore.ts` 这一批由另一条线在改 —— 不越界。`null` 时按请求失败处理。
     */
    api?: PluginApi | null
    /** 本插件实例 id：只给 `Thumb` 拼图片代理地址用（端点前缀由 `api` 负责）。 */
    pluginId?: string
    /** 宿主 toast（`moviepilot:toast` 注入），拿不到时静默降级。 */
    toast?: unknown
  }>(),
  { api: null, pluginId: '' },
)

/** 端点：设计文档 §4 的 `GET /downloads` 与 `DELETE /downloads?key=…`。 */
const ENDPOINT = 'plugin/downloads'

const t = hostToast(props.toast as any)
const confirm = useHostConfirm()

/**
 * 本视图发出的事件：点行内的小封面或番号 → 壳打开影片详情抽屉。
 *
 * 本视图在「下载」栏里由 `DownloadsView` 挂载，事件由它原样上抛给 `Console.vue`。
 */
const emit = defineEmits<{
  (event: 'openMovie', payload: OpenMoviePayload): void
}>()

/** 台账全量（后端已按完成时间倒序，前端不再排序）。 */
const items = ref<DownloadRecord[]>([])
/** 后端给的三个计数；后端没给时退回本地计数（见 `counts`）。 */
const serverCounts = ref<DownloadCounts | null>(null)
/** 加载**中**（首屏与手动刷新都会置上；刷新时列表保留，只把按钮转起来）。 */
const loading = ref(false)
/** 读失败的原因（进 `ErrorState`）。 */
const error = ref('')
/** 是否已经成功读过一次（决定空态文案是"还没有记录"还是"没匹配到"）。 */
const loaded = ref(false)

/** 搜索词：番号 / 标题 / 演员，本地过滤（设计文档 §5.1）。 */
const query = ref('')
/** 「只看不在库」开关。 */
const onlyMissing = ref(false)
/** 正在删的那一行（同一时刻只允许一条，按钮转圈用）。 */
const deletingKey = ref('')

/** 首屏骨架行数：够铺满一屏、又不至于把表格撑得很长。 */
const SKELETON_ROWS = 6

/**
 * 切栏 SWR 快照（阶段五 05，两个范围档各一份）。
 *
 * 数据台切栏是卸载重建（`<component :is>`，没有 keep-alive）；本页在「下载」栏里由
 * `DownloadsView` 用 `v-show` 藏着（页签切换不重建），但从别的栏目切回「下载」仍会重挂。
 * 快照让那次重挂直接画出上次的表格，只有超过 TTL（30s）才后台静默刷新。
 *
 * 必须是 `sharedViewCache`（模块级单例）：`createViewCache()` 每个组件实例各一份，重挂即空。
 *
 * 用户能明确要求"看最新"的四条路径全部 `invalidate()`：手动刷新、移除记录、
 * 标记记忆、忘掉记录 —— 删掉的行绝不允许从快照里诈尸。
 */
const downloadsCache = sharedViewCache<{ items: DownloadRecord[]; counts: DownloadCounts | null }>(
  HISTORY_DOWNLOADS_CACHE_KEY,
  undefined,
  props.pluginId,
)
const memoryCache = sharedViewCache<{ items: MemoryRecord[]; counts: MemoryCounts | null }>(
  HISTORY_MEMORY_CACHE_KEY,
  undefined,
  props.pluginId,
)

/** 过滤后的行（搜索 + 只看不在库）。 */
const rows = computed<DownloadRecord[]>(() =>
  filterRecords(items.value, query.value, onlyMissing.value),
)

/** 是否有过滤条件（搜索词或开关）——决定空态说"还没记录"还是"没匹配到"。 */
const filtered = computed(() => !!String(query.value || '').trim() || onlyMissing.value)

/**
 * 每批渲染多少条（用户口径 **60**，与 `usePagedList` 的默认值同数；这里显式写出来，
 * 以后这一页想调批次只改这一处，别去动通用件的默认值 —— 与已入库列表同一个写法）。
 */
const HISTORY_PAGE_SIZE = 60

/**
 * 台账表格**分段渲染**（2026-10-15 加）：源数组仍是上面那份**全量过滤结果**（`rows`），
 * 这一层只决定"画多少" —— 首屏 60 行，滚到底自动追加下一批（见 `usePagedList.ts`）。
 *
 * 三条边界（与已入库列表同一套）：
 * 1. **不给后端加 `page`/`limit`**：台账本来就一次取回，服务端分页留给"到几千条"那一版；
 * 2. **不改筛选/计数/行 key 语义**：`rows`（空态判定、`v-for` 的 `rowKey`、`isDeleting` 都还用它）
 *    一字未动，这里只拿它的前缀；「移除记录」删的仍是台账里的那一行；
 * 3. **换搜索词/开关 = 源数组换身份** → `usePagedList` 自动回到第一批（`shown` 重置为 60），
 *    不会出现"筛出 300 行一口气全画"。
 */
const {
  rows: pagedRows,
  shown: shownRows,
  total: pagedTotal,
  hasMore,
  sentinel,
} = usePagedList(rows, { pageSize: HISTORY_PAGE_SIZE })

/** 末尾哨兵那行文案：还有下一批就报进度，到底了就说加载完了（单位跟表格的「条」一致）。 */
const pagedHint = computed(() => (
  hasMore.value
    ? `已显示 ${shownRows.value} / ${pagedTotal.value} 条 · 继续下滑自动加载`
    : `已全部加载（${pagedTotal.value} 条）`
))

/** 显示用计数：后端给了就用后端的，否则本地数一遍（口径与设计文档 §4 一致）。 */
const counts = computed<Required<DownloadCounts>>(() => {
  const given = serverCounts.value
  const local = {
    total: items.value.length,
    inLibrary: items.value.filter(item => inLibrary(item)).length,
    missing: items.value.filter(item => !inLibrary(item)).length,
  }
  if (!given) return local
  // 过滤只作用于**显示**，所以计数永远按全量算（后端那份也是全量口径）；缺项用本地补。
  return {
    total: typeof given.total === 'number' ? given.total : local.total,
    inLibrary: typeof given.inLibrary === 'number' ? given.inLibrary : local.inLibrary,
    missing: typeof given.missing === 'number' ? given.missing : local.missing,
  }
})

/**
 * 入库状态的**三档**（2026-10-15 加，用户诉求"新下载影片时，若刮削未完成或已入库，
 * 当前逻辑不清晰，需明确整体逻辑"）。
 *
 * 原来只有两档：Emby 命中=「在库」，没命中=「不在库（可能已删除）」。问题是**刚下完的片子**
 * 也会落进第二档 —— 文件刚落盘、Emby 还没扫到/刮削还没跑完，界面就说"可能已删除"，
 * 用户会以为片子丢了。所以插一档「待入库」：
 *
 * | 档 | 判据 | 给用户的话 |
 * | --- | --- | --- |
 * | `in` | 此刻 Emby 索引里有这个番号 | 在库 |
 * | `pending` | 没有，但完成时间在 `IMPORT_GRACE_H` 小时内 | 待入库（Emby 还没扫到 / 还没刮削） |
 * | `gone` | 没有，且完成时间已超过宽限期 | 不在库（文件可能已删） |
 *
 * 宽限期取 48 小时（方案 §4.2 的取值）：Emby 实时监控通常几分钟到几小时入库，
 * 48 小时足够覆盖"片子大、扫描慢、刮削排队"的正常情况。**注意它不等于"一定会入库"** ——
 * 站点收录有缺口（本库实测 4 条永远刮不到），所以文案里说"可能"，不承诺。
 *
 * 时间解析与宽限期判定在 `composables/downloadHistory.ts`（`parseTimeMs()` /
 * `withinGrace()`，带边界单测）：后端给的是 ISO-8601（`2026-12-07T14:00:00`），
 * 老实现把 `-` 换成 `/` 再 `Date.parse` → `NaN`，48 小时内刚下完的片会被误判成「可能已删除」（FND-017）。
 */
type LibTier = 'unknown' | 'in' | 'pending' | 'gone'

/** 一条记录的入库档位。 */
function libTier(item: DownloadRecord): LibTier {
  if (item.libraryUnknown) return 'unknown'
  if (inLibrary(item)) return 'in'
  return withinGrace(item.completedAt || item.createdAt) ? 'pending' : 'gone'
}

/** 库状态文案（三档）。 */
function libraryText(item: DownloadRecord): string {
  const tier = libTier(item)
  if (tier === 'unknown') return item.lib ? '上次在库 · 待核实' : '库状态待核实'
  if (tier === 'in') return '在库'
  return tier === 'pending' ? '待入库' : '不在库（可能已删除）'
}

/** 每档的颜色与悬浮说明（`v-chip` 的 `color` 与 `title`）。 */
function libColor(item: DownloadRecord): string | undefined {
  const tier = libTier(item)
  return tier === 'in' ? 'success' : tier === 'pending' ? 'warning' : undefined
}

function libHint(item: DownloadRecord): string {
  const tier = libTier(item)
  if (tier === 'unknown') return item.libraryCheckedAt ? '上次成功核对 ' + item.libraryCheckedAt : '媒体库未连接或暂不可用'
  if (tier === 'in') return String(item.lib?.path || '')
  if (tier === 'pending') {
    return '刚下载完成，等待 Emby / MetaTube 扫描入库（超过 48 小时未入库将归为不在库）'
  }
  return 'Emby 库里没有这个番号，文件可能已经删了'
}

/** 三档各自的条数（全量口径：过滤只改下面的行数）。 */
const tiers = computed(() => {
  const out = { in: 0, pending: 0, gone: 0, unknown: 0 }
  for (const item of items.value) out[libTier(item)] += 1
  return out
})

/** 工具条那句概况：`共 n 条 · 在库 x · 待入库 y · 不在库 z`。 */
const summary = computed(
  () => `共 ${counts.value.total} 条 · 在库 ${tiers.value.in}`
    + ` · 待入库 ${tiers.value.pending} · 不在库 ${tiers.value.gone}`,
)

/** 演员那一段：投影给的 `actors[]` 优先（中文名口径），没有才退回台账那个单串。 */
function actorText(item: DownloadRecord): string {
  const list = (item as unknown as Record<string, any>).actors
  if (Array.isArray(list)) {
    const names = list
      .map(row => String((row || {}).name || (row || {}).zh || '').trim())
      .filter(Boolean)
    if (names.length) return names.join(' / ')
  }
  return String(item.actor || '')
}

/**
 * 把成功回执写进下载台账的响应式状态（**只有成功路径会调它**，见 `runListRequest`）。
 *
 * 落定顺序是硬约束：解包失败时连这一行都不执行，旧表原样留在界面上。
 */
function applyDownloads(parsed: ReturnType<typeof parseDownloadList>): void {
  if (parsed.items.some(i => i.libraryUnknown)) onlyMissing.value = false
  items.value = parsed.items
  serverCounts.value = parsed.counts
  loaded.value = true
}

/** 同一份落定给记忆档（`memoryLoaded` 置位放在这里，失败时保持原值）。 */
function applyMemoryParsed(parsed: ReturnType<typeof parseMemoryList>): void {
  memoryItems.value = parsed.items
  memoryServerCounts.value = parsed.counts
  memoryLoaded.value = true
}

/**
 * 读台账。
 *
 * - `notify` = 手动刷新（非静默）：先提示"正在刷新…"，失败时给一句 toast；
 * - 首屏与请求失败后的重试都是 `notify = false`：失败落进 `ErrorState` 就够，
 *   页面刚打开就弹 toast 反而吵。
 *
 * 失败时**不清空**已有列表：网络抖一下不该把用户正在看的表清成空白（静默重试的常见纪律）。
 * 表里已经有行时连 `ErrorState` 都不画（否则"保留旧表"只是状态里留着、界面却换成错误页），
 * 只弹一句 warning；只有一行都没有时（首屏 / 重试）才落进 `ErrorState` 的重试按钮。
 */
async function load(notify = false): Promise<void> {
  if (loading.value) return
  loading.value = true
  error.value = ''
  if (notify) t.info('正在刷新下载历史…')
  try {
    const client = props.api
    if (!client || typeof client.get !== 'function') throw new Error('宿主 api 不可用')
    // 统一信封解包（FND-004）：`success:false` 在这里抛，`applyDownloads` 与快照都**不会**被执行
    // —— 业务失败不清表、不写空缓存，只弹一条 warning。
    await runListRequest(() => client.get(ENDPOINT, notify ? { params: { fresh: 1 } } : undefined), {
      parse: parseDownloadList,
      apply: applyDownloads,
      cache: downloadsCache,
    })
  } catch (err) {
    const message = errorText(err)
    // 表里已经有内容（含切栏快照恢复的那一份）：**保留旧表**，只给一句提示 ——
    // 业务失败/网络抖动都不该把用户正在看的历史换成一整屏错误（FND-004 的"不丢表"）。
    // 真的什么都没有（首屏 / 重试）才落进 ErrorState 的「重试」按钮。
    if (items.value.length) {
      t.warning(`下载历史刷新失败：${message}`)
    } else {
      error.value = message
      if (notify) t.warning(`下载历史读取失败：${message}`)
    }
  } finally {
    loading.value = false
  }
}

/**
 * 静默刷新入口（供外层 `DownloadsView.vue` 的页签切换调用）。
 *
 * `notify = false`：不弹提示、不清空搜索词与筛选开关，也不重置滚动位置；
 * 页签切回来时只需把新完成的记录补进表格。停在哪个范围档就刷哪一份。
 */
defineExpose({ rememberRow, resumeRow, reload: async () => {
  if (scope.value === 'memory') await loadMemory(false)
  else await load(false)
  resumeRow()
} })

/**
 * 「移除记录」：只删台账里这一行，**不动文件、也不动 Emby**。
 *
 * 走宿主确认弹窗（拿不到注入时降级 `window.confirm`）；确认后
 * `DELETE plugin/downloads?key=<归一化 key 或番号>`，成功就用返回的 items **就地刷新**
 * （契约 §4：删完再回一份列表）—— 不整表重拉，免得用户滚到的位置被打回去。
 */
async function removeRecord(item: DownloadRecord): Promise<void> {
  const key = recordKey(item, 0)
  if (!key || deletingKey.value) return
  const label = displayNumber(item) || key
  const ok = await confirm({
    type: 'warn',
    title: '移除记录',
    content: `将从下载历史里移除「${label}」这条记录（只删台账记录，不动已下载的文件与 Emby 里的条目）。移除后这个番号再出现在榜单/搜索里时会重新显得"没下载过"。确认继续？`,
    confirmText: '移除记录',
    cancelText: '先留着',
  })
  if (!ok) return

  const client = props.api
  if (!client || typeof client.delete !== 'function') {
    t.warning('移除记录失败')
    t.info('宿主请求器不支持 DELETE，无法执行该操作')
    return
  }
  deletingKey.value = key
  try {
    // 删掉的行不允许从切栏快照里诈尸：`refresh: true` = 先失效、成功后再写回新结果。
    // 失败（`success:false`）时快照与旧表都不动，只弹 warning —— 不再假报「已移除记录」。
    await runListRequest(() => client.delete!(ENDPOINT, { params: { key } }), {
      parse: parseDownloadList,
      apply: applyDownloads,
      cache: downloadsCache,
      refresh: true,
    })
    t.success('已移除记录')
    t.info(label)
  } catch (err) {
    t.warning(`移除记录失败：${errorText(err)}`)
  } finally {
    deletingKey.value = ''
  }
}

/** 行 key（台账本来就唯一；`v-for` 的 `:key` 直接用 `recordKey`）。 */
function rowKey(item: DownloadRecord, index: number): string {
  return recordKey(item, index)
}

/**
 * 点这一行的小封面或番号：打开影片详情抽屉。
 *
 * 番号取表格里显示的那个值（`displayNumber`），空值不发事件。
 */
function openMovie(item: DownloadRecord): void {
  const number = String(displayNumber(item) || '')
  if (!number) return
  // 台账行里已有的封面 / 片名 / 演员顺带当种子摘要：抽屉首帧就能画出来（阶段五 05）
  emit('openMovie', { number, id: '', seed: seedFromCard(item) })
}

/** 记忆行点小封面或番号：同样打开详情抽屉（番号优先，空才用 key）。 */
function openMemoryMovie(row: MemoryRecord): void {
  const number = String(row.number || row.key || '').trim()
  if (!number) return
  emit('openMovie', { number, id: '', seed: seedFromCard(row) })
}

/**
 * 这一行是不是正在删。
 *
 * 比较的是**行 key 而不是番号**：`recordKey` 优先用后端给的 `key`（归一后唯一），
 * 拿番号比会在 `IPZZ-961` 与 `IPZZ961` 两种写法并存时把两行的按钮一起转圈。
 */
function isDeleting(item: DownloadRecord, index: number): boolean {
  return !!deletingKey.value && deletingKey.value === rowKey(item, index)
}

/** 骨架行：只用来占位，`v-for` 需要个数字数组（别用 `Array(n)`，Vue 会警告）。 */
const skeletonRows = Array.from({ length: SKELETON_ROWS }, (_, index) => index)

// ---------- 「全部记忆足迹」（影片记忆 §5.4） ----------

/** 范围：`downloads` = 本插件下载（默认，契约原样）；`memory` = 全部记忆足迹。 */
type HistoryScope = 'downloads' | 'memory'

const SCOPES: Array<{ key: HistoryScope; name: string; hint: string }> = [
  { key: 'downloads', name: '本插件下载', hint: '只看本插件下载过的番号（下载台账）' },
  { key: 'memory', name: '全部记忆足迹', hint: '看过 / 曾入库 / 不收藏的全在这里，包括不是插件下载、后来从 Emby 删掉的' },
]

const scope = ref<HistoryScope>('downloads')

/** 端点：设计 §4.3 的 `GET /memory` / `POST /memory` / `DELETE /memory?key=`。 */
const MEMORY_ENDPOINT = 'plugin/memory'

/** 记忆全量（后端已按 `last_seen_at DESC, updated_at DESC` 排，前端不再排序）。 */
const memoryItems = ref<MemoryRecord[]>([])
const memoryServerCounts = ref<MemoryCounts | null>(null)
const memoryLoaded = ref(false)
const memoryLoading = ref(false)
const memoryError = ref('')
/** 搜索词：番号（归一后）/ 标题 / 演员 / 备注任一命中（本地过滤）。 */
const memoryQuery = ref('')
/** 状态筛选胶囊。 */
const memoryFilter = ref<MemoryFilter>('all')

const MEMORY_FILTERS: Array<{ key: MemoryFilter; name: string }> = [
  { key: 'all', name: '全部' },
  { key: 'discarded', name: '已标不收藏' },
  { key: 'deleted', name: '曾入库已删' },
  { key: 'downloaded', name: '曾下载' },
  { key: 'inLibrary', name: '仍在库' },
]

/** 记忆过滤后的行（状态胶囊 + 搜索）。 */
const memoryRows = computed<MemoryRecord[]>(() =>
  memoryItems.value.filter(
    row => memoryMatches(row, memoryFilter.value) && memoryQueryHit(row, memoryQuery.value, normKey),
  ),
)

/** 记忆档是否带了过滤条件（决定空态文案）。 */
const memoryFiltered = computed(() => !!String(memoryQuery.value || '').trim() || memoryFilter.value !== 'all')

/** 记忆档的分段渲染（与下载历史同一套 `usePagedList`，各用各的哨兵）。 */
const {
  rows: memoryPagedRows,
  shown: memoryShown,
  total: memoryTotal,
  hasMore: memoryHasMore,
  sentinel: memorySentinel,
} = usePagedList(memoryRows, { pageSize: HISTORY_PAGE_SIZE })

const memoryPagedHint = computed(() => (
  memoryHasMore.value
    ? `已显示 ${memoryShown.value} / ${memoryTotal.value} 条 · 继续下滑自动加载`
    : `已全部加载（${memoryTotal.value} 条）`
))

/** 记忆档计数：后端给了用后端的，缺项本地数。 */
const memoryCounts = computed<MemoryCounts>(() => {
  const given = memoryServerCounts.value
  const items = memoryItems.value
  const local: MemoryCounts = {
    total: items.length,
    inLibrary: items.filter(row => !!row.lib).length,
    deleted: items.filter(row => !!row.deletedAt).length,
    discarded: items.filter(row => row.status === 'discarded').length,
  }
  if (!given) return local
  return {
    total: typeof given.total === 'number' ? given.total : local.total,
    inLibrary: typeof given.inLibrary === 'number' ? given.inLibrary : local.inLibrary,
    deleted: typeof given.deleted === 'number' ? given.deleted : local.deleted,
    discarded: typeof given.discarded === 'number' ? given.discarded : local.discarded,
  }
})

/** 记忆档概况：`共 n 条 · 不收藏 x · 曾入库已删 y · 仍在库 z`。 */
const memorySummary = computed(
  () => `共 ${memoryCounts.value.total} 条 · 不收藏 ${memoryCounts.value.discarded}`
    + ` · 曾入库已删 ${memoryCounts.value.deleted} · 仍在库 ${memoryCounts.value.inLibrary}`,
)

/** 正在改 / 删的那一行（同一时刻只允许一条）。 */
const memoryBusyKey = ref('')

/** 备注小弹窗：目标行与草稿。 */
const noteDialog = ref(false)
const noteTarget = ref<MemoryRecord | null>(null)
const noteDraft = ref('')

/**
 * 记忆档的一次读 / 删请求（`GET / DELETE` 都回整份列表）。
 *
 * 统一信封解包（FND-004）：`success:false` 抛出，状态与快照都不动。
 * `refresh: true`（删记录）先失效快照再写回；`after` 只在成功后才跑。
 */
async function runMemoryRequest(
  request: () => Promise<unknown>,
  options: { refresh?: boolean; after?: () => void } = {},
): Promise<void> {
  await runListRequest(request, {
    parse: parseMemoryList,
    apply: applyMemoryParsed,
    cache: memoryCache,
    refresh: !!options.refresh,
    after: options.after,
  })
}

/** 读记忆（首进记忆档懒加载；`notify=true` 是手动刷新）。 */
async function loadMemory(notify = false): Promise<void> {
  if (memoryLoading.value) return
  memoryLoading.value = true
  memoryError.value = ''
  if (notify) t.info('正在刷新记忆足迹…')
  try {
    const client = props.api
    if (!client || typeof client.get !== 'function') throw new Error('宿主 api 不可用')
    await runMemoryRequest(() => client.get(MEMORY_ENDPOINT))
  } catch (err) {
    const message = errorText(err)
    // 同下载台账：有旧表就留着（记忆档的「忘掉记录」失败也不许清表），只提示一句
    if (memoryItems.value.length) {
      t.warning(`记忆足迹刷新失败：${message}`)
    } else {
      memoryError.value = message
      if (notify) t.warning(`记忆足迹读取失败：${message}`)
    }
  } finally {
    memoryLoading.value = false
  }
}

/** 切范围：切到记忆档时先接上快照（秒开），快照过期才后台静默刷新。 */
const panel = ref<HTMLElement | null>(null)
const positions = new Map<HistoryScope, { id?: string; offset: number; top: number }>()
function rememberRow() {
  const el = panel.value?.closest<HTMLElement>('.avh-content')
  if (!el || !panel.value?.offsetHeight) return
  const top = el.getBoundingClientRect().top
  const row = Array.from(panel.value.querySelectorAll<HTMLElement>('[data-ledger-id]'))
    .find(item => item.getBoundingClientRect().bottom > top && item.offsetHeight)
  positions.set(scope.value, { id: row?.dataset.ledgerId, offset: row ? row.getBoundingClientRect().top - top : 0, top: el.scrollTop })
}
function resumeRow() {
  const pos = positions.get(scope.value)
  const el = panel.value?.closest<HTMLElement>('.avh-content')
  if (!pos || !el) return
  const inMemory = scope.value === 'memory'
  const all = inMemory ? memoryRows.value : rows.value
  const shown = inMemory ? memoryShown : shownRows
  const index = all.findIndex(item => (item.key || item.number) === pos.id)
  if (index >= shown.value) shown.value = Math.min(all.length, index + HISTORY_PAGE_SIZE)
  void nextTick(() => requestAnimationFrame(() => {
    if (!panel.value?.offsetHeight) return
    const anchor = Array.from(panel.value.querySelectorAll<HTMLElement>('[data-ledger-id]'))
      .find(item => item.dataset.ledgerId === pos.id && item.offsetHeight)
    el.scrollTop = anchor ? el.scrollTop + anchor.getBoundingClientRect().top - el.getBoundingClientRect().top - pos.offset : pos.top
  }))
}
watch([query, onlyMissing], () => positions.delete('downloads'))
watch([memoryQuery, memoryFilter], () => positions.delete('memory'))
function pickScope(next: HistoryScope): void {
  if (scope.value === next) return
  rememberRow()
  scope.value = next
  void nextTick(resumeRow)
  if (next !== 'memory') return
  if (!restoreMemoryCache() || !memoryCache.isFresh()) void loadMemory(false)
}

/** 记忆行的演员：投影 `actors[]` 优先，没有才退回单串。 */
function memoryActorText(row: MemoryRecord): string {
  const names = (row.actors || [])
    .map(a => String((a || {}).name || (a || {}).zh || '').trim())
    .filter(Boolean)
  return names.length ? names.join(' / ') : String(row.actor || '')
}

/** 记忆时间：`lastSeenAt` 优先，空则 `firstSeenAt`，再空显示 `—`。 */
function memoryTimeText(row: MemoryRecord): string {
  return String(row.lastSeenAt || row.firstSeenAt || '').trim() || '—'
}

/** 状态标签颜色（`v-chip`）：与 `memoryStatusText` 同一套优先级（不收藏 > 在库 > 投影分档），收口在 `filmMemory`。 */
function memoryChipColor(row: MemoryRecord): string | undefined {
  return memoryStatusTone(row)
}

/** 状态标签悬停：完整的「日期 · 状态 · 版本 · 备注」。 */
function memoryChipHint(row: MemoryRecord): string {
  const parts: string[] = []
  if (row.lastSeenAt) parts.push(`最近记录 ${row.lastSeenAt}`)
  if (row.firstSeenAt) parts.push(`首次记录 ${row.firstSeenAt}`)
  if (row.deletedAt) parts.push(`从 Emby 消失 ${row.deletedAt}`)
  if (row.sources?.length) parts.push(`来源 ${row.sources.join(' / ')}`)
  const tip = row.seen ? `${row.seen.date || ''} ${row.seen.status || ''}`.trim() : ''
  if (tip) parts.push(tip)
  return parts.join(' · ')
}

/** 打开备注弹窗：草稿预填现有备注。 */
function openNote(row: MemoryRecord): void {
  noteTarget.value = row
  noteDraft.value = String(row.note || '')
  noteDialog.value = true
}

/**
 * 标记（`POST plugin/memory`）：`discarded` = 不收藏、`seen` = 改回已看过；`withNote=true` 时带上备注草稿。
 * 回执里有整份列表，就地写回（不整表重拉）。
 */
async function saveMemory(row: MemoryRecord, status: 'discarded' | 'seen', withNote = false): Promise<void> {
  const key = String(row.key || row.number || '')
  const client = props.api
  if (!key || memoryBusyKey.value) return
  if (!client || typeof client.post !== 'function') {
    t.warning('标记失败')
    t.info('宿主请求器不支持 POST，无法执行该操作')
    return
  }
  memoryBusyKey.value = key
  try {
    const res: Record<string, any> = memoryResponse(await client.post(MEMORY_ENDPOINT, {
      number: row.number || key,
      status,
      note: withNote ? noteDraft.value : row.note,
      title: row.title,
      actor: row.actor,
      thumb: row.thumb,
    }))
    if (res.success === false) {
      t.warning(`标记失败：${String(res.message || '请稍后重试')}`)
      return
    }
    // 标记后记录状态变了：先失效快照，再用回执写回最新一份（绝不让旧状态诈尸）
    const parsed = parseMemoryList(res)
    applyMemoryParsed(parsed)
    memoryCache.invalidate()
    memoryCache.set({ items: parsed.items, counts: parsed.counts })
    noteDialog.value = false
    t.success(String(res.message || (status === 'discarded' ? '已标记为不收藏' : '已改回已看过')))
    if (withNote) t.info(displayNumber(row as unknown as DownloadRecord) || key)
  } catch (err) {
    t.warning(`标记失败：${errorText(err)}`)
  } finally {
    memoryBusyKey.value = ''
  }
}

/**
 * 备注弹窗里按 Enter：**只存备注，保持条目当前状态**（FND-009）。
 *
 * 以前这里硬编码 `'seen'`：给「⊘不收藏」的条目写中文备注、按 Enter 选词就直接把它改回
 * 「已看过」，防重下策略被顺手绕开。下面两颗按钮仍各自明确写着状态，只有 Enter 走这里。
 */
async function saveNoteOnly(): Promise<void> {
  const row = noteTarget.value
  if (!row) return
  const status: 'discarded' | 'seen' = String(row.status || '') === 'discarded' ? 'discarded' : 'seen'
  await saveMemory(row, status, true)
}

/** 输入法组合态的 Enter 守卫：中文备注选词时不再误存并误改状态。 */
function onNoteEnter(event: KeyboardEvent): void {
  enterWithoutComposition(event, () => void saveNoteOnly())
}

/**
 * 「忘掉记录」：先过宿主确认框（可勾选同时从下载历史移除，默认勾上），再
 * `DELETE plugin/memory?key=&clear_download=0|1`，回执整份列表就地写回。
 */
async function forgetMemory(row: MemoryRecord): Promise<void> {
  const key = String(row.key || row.number || '')
  const client = props.api
  if (!key || memoryBusyKey.value) return
  const label = displayNumber(row as unknown as DownloadRecord) || key
  const ok = await confirm({
    type: 'warn',
    title: '忘掉记录',
    content: `将忘掉「${label}」的影片记忆，并同步从下载历史里移除它的记录（不动已下载的文件与 Emby 里的条目）。之后这个番号再出现时会重新显得"没经历过"。确认继续？`,
    confirmText: '忘掉记录',
    cancelText: '先留着',
  })
  if (!ok) return
  if (!client || typeof client.delete !== 'function') {
    t.warning('操作失败')
    t.info('宿主请求器不支持 DELETE，无法执行该操作')
    return
  }
  memoryBusyKey.value = key
  try {
    // `clear_download:1` 后端已同步删掉台账行 → 成功后**两个**快照都要失效：
    // 只失效记忆档，切回「本插件下载」还会在 TTL 内看到那条已删除的记录（FND-004）。
    await runMemoryRequest(
      () => client.delete!(MEMORY_ENDPOINT, { params: { key, clear_download: 1 } }),
      { refresh: true, after: () => downloadsCache.invalidate() },
    )
    noteDialog.value = false
    t.success('已忘掉记录')
    t.info(label)
  } catch (err) {
    t.warning(`操作失败：${errorText(err)}`)
  } finally {
    memoryBusyKey.value = ''
  }
}

/** 这一行是不是正在改 / 删。 */
function memoryBusy(row: MemoryRecord): boolean {
  return !!memoryBusyKey.value && memoryBusyKey.value === String(row.key || row.number || '')
}

/**
 * 从快照恢复下载台账（0ms 出表格）。
 *
 * 只恢复数据，不恢复 `loading` / `error` / 搜索词 —— 那些是瞬时态，
 * 而搜索词本来就该是“这一趟进来”的选择（用户没要求跨卸载保留）。
 */
function restoreDownloadsCache(): boolean {
  const snapshot = downloadsCache.get()
  if (!snapshot) return false
  items.value = snapshot.items as DownloadRecord[]
  serverCounts.value = snapshot.counts
  loaded.value = true
  return true
}

/** 从快照恢复记忆档（同样只恢复数据）。 */
function restoreMemoryCache(): boolean {
  const snapshot = memoryCache.get()
  if (!snapshot) return false
  memoryItems.value = snapshot.items as MemoryRecord[]
  memoryServerCounts.value = snapshot.counts
  memoryLoaded.value = true
  return true
}

/** 工具条那颗「↻ 刷新」：用户明确要求看最新的 → 丢快照 + 强刷。 */
function refreshDownloads(): void {
  downloadsCache.invalidate()
  void load(true)
}

function refreshMemory(): void {
  memoryCache.invalidate()
  void loadMemory(true)
}

// 首次挂载：先拿快照 0ms 出表格，再按 TTL 决定要不要后台静默刷新。
//
// 这一栏没有轮询（台账只在自己删 / 插件写入时变化，没有秒级需求）；壳切栏会重挂组件，
// 快照只用来免掉“清空 + 骨架 + 等一次 GET”的闪烁。
onMounted(() => {
  if (!restoreDownloadsCache() || !downloadsCache.isFresh()) void load(false)
  // 记忆档默认不加载（懒加载）；已读过的快照先接上（切过去就是秒开），
  // 快照过旧就留着旧数据（SWR），`pickScope` 会在切过去时补一次静默刷新。
  restoreMemoryCache()
})
</script>

<template>
  <div ref="panel" class="avh-history">
    <!-- 工具条：**不画说明句**（用户 2026-10-15 要求），只留范围胶囊 + 搜索 + 只看不在库 + 刷新 -->
    <div class="avh-history__toolbar">
      <!-- 范围切换（影片记忆 §5.4）：本插件下载（默认，原样）/ 全部记忆足迹（懒加载 GET /memory） -->
      <div class="avh-history__scopes">
        <button
          v-for="item in SCOPES"
          :key="item.key"
          type="button"
          :class="{ 'avh-history__scope--on': scope === item.key }"
          :title="item.hint"
          @click="pickScope(item.key)"
        >{{ item.name }}</button>
      </div>

      <template v-if="scope === 'downloads'">
        <div class="avh-history__spacer" />

        <v-text-field
          v-model="query"
          class="avh-history__q"
          density="compact"
          variant="outlined"
          hide-details
          clearable
          single-line
          prepend-inner-icon="mdi-magnify"
          placeholder="番号 / 标题 / 演员"
          aria-label="按番号、标题或演员过滤下载历史"
        />

        <!--
          开关只显示**未入库**的行（`lib == null`，含「待入库」那一档）：
          批量清点"记录在、库里还没有"的那批。标签从「只看不在库」改成「只看未入库」是
          2026-10-15 加三档时顺手对齐的 —— 它本来就含待入库，旧标签会让人以为待入库也被滤掉。
        -->
        <v-switch
          v-model="onlyMissing"
          :disabled="!!tiers.unknown"
          class="avh-history__switch"
          color="primary"
          density="compact"
          hide-details
          label="只看未入库"
        />

        <v-btn variant="outlined" size="small" :loading="loading" @click="refreshDownloads">↻ 刷新</v-btn>
      </template>

      <template v-else>
        <div class="avh-history__spacer" />

        <v-text-field
          v-model="memoryQuery"
          class="avh-history__q avh-history__q--wide"
          density="compact"
          variant="outlined"
          hide-details
          clearable
          single-line
          prepend-inner-icon="mdi-magnify"
          placeholder="番号 / 标题 / 演员 / 备注"
          aria-label="按番号、标题、演员或备注过滤记忆足迹"
        />

        <v-btn variant="outlined" size="small" :loading="memoryLoading" @click="refreshMemory">↻ 刷新</v-btn>
      </template>
    </div>

    <!-- 记忆档的状态筛选胶囊（全部 / 已标不收藏 / 曾入库已删 / 曾下载 / 仍在库），本地过滤 -->
    <div v-if="scope === 'memory'" class="avh-history__filters">
      <button
        v-for="item in MEMORY_FILTERS"
        :key="item.key"
        type="button"
        class="avh-history__filter"
        :class="{ 'avh-history__filter--on': memoryFilter === item.key }"
        :aria-pressed="memoryFilter === item.key"
        @click="memoryFilter = item.key"
      >{{ item.name }}</button>
    </div>

    <template v-if="scope === 'downloads'">
    <v-alert v-if="tiers.unknown" density="compact" type="warning" variant="tonal" class="mb-2">
      库状态待核实 {{ tiers.unknown }} 条，未计入缺失。
      {{ items[0]?.libraryCheckedAt ? '上次成功核对 ' + items[0].libraryCheckedAt : '请检查媒体库连接。' }}
      <v-btn variant="text" size="small" :loading="loading" @click="refreshDownloads">重新核对</v-btn>
    </v-alert>
    <!-- 库状态与规模：在库绿、待入库黄、不在库灰；过滤只改下面表格里的**行数**，计数仍按全量 -->
    <div v-if="!error && !tiers.unknown && (loaded || items.length)" class="avh-history__stats">
      <v-chip
        size="x-small"
        variant="flat"
        color="success"
        label
      >在库 {{ tiers.in }}</v-chip>
      <v-chip
        v-if="tiers.pending"
        size="x-small"
        variant="flat"
        color="warning"
        label
        title="刚下载完成，等待 Emby / MetaTube 扫描入库（超过 48 小时未入库将归为不在库）"
      >待入库 {{ tiers.pending }}</v-chip>
      <v-chip
        size="x-small"
        variant="outlined"
        label
      >不在库 {{ tiers.gone }}</v-chip>
      <span class="avh-history__hint">{{ summary }}</span>
    </div>

    <div v-if="loading && !items.length" class="avh-history__tablewrap" aria-busy="true">
      <!-- 骨架：首屏还没数据时铺几行空的，表格宽度与列宽都不跳（比一行"加载中"更稳） -->
      <div class="avh-history__loading">正在读取下载历史…</div>
      <table class="avh-history__table">
        <colgroup>
          <col class="avh-history__col-pic" />
          <col class="avh-history__col-no" />
          <col />
          <col class="avh-history__col-actor" />
          <col class="avh-history__col-size" />
          <col class="avh-history__col-time" />
          <col class="avh-history__col-lib" />
          <col class="avh-history__col-act" />
        </colgroup>
        <thead>
          <tr>
            <th>封面</th>
            <th>番号</th>
            <th>标题</th>
            <th>演员</th>
            <th>大小</th>
            <th>完成时间</th>
            <th>库状态</th>
            <th class="avh-history__act">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in skeletonRows" :key="`sk-${row}`">
            <td><div class="avh-history__sk avh-history__sk--pic" /></td>
            <td><div class="avh-history__sk" /></td>
            <td><div class="avh-history__sk" /></td>
            <td><div class="avh-history__sk" /></td>
            <td><div class="avh-history__sk" /></td>
            <td><div class="avh-history__sk" /></td>
            <td><div class="avh-history__sk" /></td>
            <td><div class="avh-history__sk" /></td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 错误态：给足可重试的按钮（重试是静默的，失败会再落回这里） -->
    <ErrorState
      v-else-if="error"
      :message="`下载历史读取失败：${error}`"
      :retrying="loading"
      @retry="load(false)"
    />

    <div v-else-if="pagedRows.length" class="avh-history__tablewrap">
      <table class="avh-history__table">
        <colgroup>
          <col class="avh-history__col-pic" />
          <col class="avh-history__col-no" />
          <col />
          <col class="avh-history__col-actor" />
          <col class="avh-history__col-size" />
          <col class="avh-history__col-time" />
          <col class="avh-history__col-lib" />
          <col class="avh-history__col-act" />
        </colgroup>
        <thead>
          <tr>
            <th>封面</th>
            <th>番号</th>
            <th>标题</th>
            <th>演员</th>
            <th>大小</th>
            <th>完成时间</th>
            <th>库状态</th>
            <th class="avh-history__act">操作</th>
          </tr>
        </thead>
        <tbody>
          <!--
            行源是 `pagedRows`（`usePagedList` 的已渲染段，首屏 60 行），**不是**全量的 `rows`；
            `rowKey` / `isDeleting` 原样用（分段渲染不动行的身份与移除记录的口径）。
          -->
          <tr v-for="(item, index) in pagedRows" :key="rowKey(item, index)" :data-ledger-id="item.key || item.number">
            <!-- 封面：48×64 竖版小图（`Thumb` 自带"直连失败回落插件代理、再失败显示占位"）；
                 小封面与番号都是打开详情的入口，悬停走主色 -->
            <td class="avh-history__pic">
              <Thumb
                class="avh-history__thumb avh-history__open"
                variant="tposter"
                :src="String(item.thumb || '')"
                alt="无图"
                :plugin-id="pluginId"
                title="打开影片详情"
                @click="openMovie(item)"
              />
            </td>
            <td
              class="avh-history__no avh-history__open"
              title="打开影片详情"
              role="button"
              tabindex="0"
              :aria-label="`打开 ${displayNumber(item)} 详情`"
              @click="openMovie(item)"
              @keydown.enter.prevent="openMovie(item)"
              @keydown.space.prevent="openMovie(item)"
            >{{ displayNumber(item) }}</td>
            <!-- 标题长了省略号，`title` 给全量（照候选表 `.avh-cand__spec` 的处理）。
                 0.7.4 起这个值是**读侧统一投影的中文标题**（后端 `_film_extra` 让投影说话），
                 不再是下载那一刻的种子名 —— 与榜单/下载页/库页同一个值。 -->
            <td class="avh-history__title" :title="String(item.title || '')">
              {{ String(item.title || '') || '—' }}
            </td>
            <!-- 演员：投影的 `actors[]`（中文名口径）优先，没有才退回台账那个单串 -->
            <td :title="actorText(item)">{{ actorText(item) || '—' }}</td>
            <td>{{ sizeLabel(item) }}</td>
            <td :title="String(item.completedAt || item.createdAt || '')">{{ completedText(item) }}</td>
            <!-- 入库三档：在库绿 / 待入库黄 / 不在库灰；`title` 给出该怎么理解这一档 -->
            <td :title="libHint(item)">
              <v-chip
                size="x-small"
                label
                :variant="libTier(item) === 'gone' ? 'outlined' : 'flat'"
                :color="libColor(item)"
                class="avh-history__lib"
              >{{ libraryText(item) }}</v-chip>
              <!-- 在库的行给一个直达 Emby 的入口（`lib.url` 现成，判"是不是同一部片"时有用）；
                   动态链接统一过 `safeUrl()`，只放行绝对 http(s) -->
              <a
                v-if="safeUrl(item.lib?.url)"
                class="avh-history__embylink"
                :href="safeUrl(item.lib?.url)"
                target="_blank"
                rel="noopener"
              >打开 ↗</a>
            </td>
            <td class="avh-history__act">
              <v-btn
                variant="outlined"
                size="small"
                :loading="isDeleting(item, index)"
                @click.stop="removeRecord(item)"
              >移除记录</v-btn>
            </td>
          </tr>
        </tbody>
      </table>

      <!--
        末尾哨兵（`usePagedList` 的 `sentinel`，2026-10-15 加）：
        滚到底自动追加下一批就靠它往上找**真正在滚的那一层**（判定照抄 `common/BackToTop.vue`），
        所以它**必须待在滚动层内部**（这里就待在表格后面），不能挪到视图外面去。顺带兼作进度提示。
        放表格容器里面而不是外面：外面夹在 `v-else-if` 与空态的 `v-else-if` 之间会把那条链断开。
      -->
      <div v-if="pagedRows.length" ref="sentinel" class="avh-history__more">
        <span class="avh-history__hint">{{ pagedHint }}</span>
      </div>
    </div>

    <!-- 空态：有过滤条件时说"没匹配到"，否则说"还没有记录" -->
    <EmptyState
      v-else-if="filtered && loaded"
      text="没有匹配的下载记录"
      hint="试试清空搜索词，或关掉「只看未入库」"
    />

    <EmptyState
      v-else
      text="还没有下载记录<br>插件下载过的番号会自动登记在这里，删掉文件也不会消失"
    />
    </template>

    <!-- ====== 全部记忆足迹（影片记忆 §5.4）：曾入 Emby 后被删 / 本插件下载 / 手动标不收藏 ====== -->
    <template v-else>
      <!-- 计数概况：不收藏红、曾入库已删灰、仍在库绿；过滤只改下面表格里的行数，计数仍按全量 -->
      <div v-if="!memoryError && (memoryLoaded || memoryItems.length)" class="avh-history__stats">
        <v-chip v-if="memoryCounts.discarded" size="x-small" variant="flat" color="error" label>不收藏 {{ memoryCounts.discarded }}</v-chip>
        <v-chip v-if="memoryCounts.deleted" size="x-small" variant="flat" color="secondary" label>曾入库已删 {{ memoryCounts.deleted }}</v-chip>
        <v-chip v-if="memoryCounts.inLibrary" size="x-small" variant="flat" color="success" label>仍在库 {{ memoryCounts.inLibrary }}</v-chip>
        <span class="avh-history__hint">{{ memorySummary }}</span>
      </div>

      <div v-if="memoryLoading && !memoryItems.length" class="avh-history__tablewrap" aria-busy="true">
        <div class="avh-history__loading">正在读取记忆足迹…</div>
        <table class="avh-history__table avh-history__table--memory">
          <colgroup>
            <col class="avh-history__col-pic" />
            <col class="avh-history__col-no" />
            <col />
            <col class="avh-history__col-actor" />
            <col class="avh-history__col-ver" />
            <col class="avh-history__col-time" />
            <col class="avh-history__col-lib" />
            <col class="avh-history__col-memact" />
          </colgroup>
          <thead>
            <tr>
              <th>封面</th><th>番号</th><th>标题与备注</th><th>演员</th><th>上次版本</th><th>记录时间</th><th>状态</th><th class="avh-history__act">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in skeletonRows" :key="`msk-${row}`">
              <td><div class="avh-history__sk avh-history__sk--pic" /></td>
              <td><div class="avh-history__sk" /></td>
              <td><div class="avh-history__sk" /></td>
              <td><div class="avh-history__sk" /></td>
              <td><div class="avh-history__sk" /></td>
              <td><div class="avh-history__sk" /></td>
              <td><div class="avh-history__sk" /></td>
              <td><div class="avh-history__sk" /></td>
            </tr>
          </tbody>
        </table>
      </div>

      <ErrorState
        v-else-if="memoryError"
        :message="`记忆足迹读取失败：${memoryError}`"
        :retrying="memoryLoading"
        @retry="loadMemory(false)"
      />

      <div v-else-if="memoryPagedRows.length" class="avh-history__tablewrap">
        <table class="avh-history__table avh-history__table--memory">
          <colgroup>
            <col class="avh-history__col-pic" />
            <col class="avh-history__col-no" />
            <col />
            <col class="avh-history__col-actor" />
            <col class="avh-history__col-ver" />
            <col class="avh-history__col-time" />
            <col class="avh-history__col-lib" />
            <col class="avh-history__col-memact" />
          </colgroup>
          <thead>
            <tr>
              <th>封面</th><th>番号</th><th>标题与备注</th><th>演员</th><th>上次版本</th><th>记录时间</th><th>状态</th><th class="avh-history__act">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in memoryPagedRows" :key="String(row.key || row.number)" :data-ledger-id="row.key || row.number">
              <!-- 封面 / 番号：打开详情抽屉（与下载历史同一入口） -->
              <td class="avh-history__pic">
                <Thumb
                  class="avh-history__thumb avh-history__open"
                  variant="tposter"
                  :src="String(row.thumb || '')"
                  alt="无图"
                  :plugin-id="pluginId"
                  title="打开影片详情"
                  @click="openMemoryMovie(row)"
                />
              </td>
              <td
                class="avh-history__no avh-history__open"
                title="打开影片详情"
                role="button"
                tabindex="0"
                :aria-label="`打开 ${row.number || row.key} 详情`"
                @click="openMemoryMovie(row)"
                @keydown.enter.self.prevent="openMemoryMovie(row)"
                @keydown.space.self.prevent="openMemoryMovie(row)"
              >
                {{ row.number || row.key }}
                <!-- 仍在库的行给一个直达 Emby 的入口（与下载历史同一口径） -->
                <a
                  v-if="safeUrl(row.lib?.url)"
                  class="avh-history__embylink"
                  :href="safeUrl(row.lib?.url)"
                  target="_blank"
                  rel="noopener"
                  @click.stop
                >Emby ↗</a>
              </td>
              <td class="avh-history__title" :title="String(row.title || '')">
                {{ String(row.title || '') || '—' }}
                <!-- 备注另起一行（小一号、弱化色）；没有就不画这一行 -->
                <div v-if="row.note" class="avh-history__note" :title="`备注：${row.note}`">备注：{{ row.note }}</div>
              </td>
              <td :title="memoryActorText(row)">{{ memoryActorText(row) || '—' }}</td>
              <td :title="String(row.lastVersion || '')">{{ row.lastVersion || '—' }}</td>
              <td :title="String(row.lastSeenAt || row.firstSeenAt || '')">{{ memoryTimeText(row) }}</td>
              <!-- 状态标签：⊘不收藏 / ↺曾入库 / ✔曾下载 / 仍在库；`title` 给完整的时间与来源 -->
              <td :title="memoryChipHint(row)">
                <v-chip
                  size="x-small"
                  label
                  :variant="row.seen?.status || row.deletedAt || row.status === 'discarded' ? 'flat' : 'outlined'"
                  :color="memoryChipColor(row)"
                  class="avh-history__lib"
                >{{ memoryStatusText(row) }}</v-chip>
              </td>
              <td class="avh-history__act avh-history__act--mem">
                <!-- 一键切换：已标不收藏 → 「改回已看过」；否则「⊘ 不收藏」 -->
                <v-btn
                  variant="outlined"
                  size="small"
                  :color="row.status === 'discarded' ? undefined : 'error'"
                  :loading="memoryBusy(row)"
                  :disabled="memoryBusy(row)"
                  @click.stop="saveMemory(row, row.status === 'discarded' ? 'seen' : 'discarded')"
                >{{ row.status === 'discarded' ? '✓ 改回已看' : '⊘ 不收藏' }}</v-btn>
                <v-btn variant="text" size="small" title="改备注" @click.stop="openNote(row)">✎ 备注</v-btn>
                <v-btn
                  variant="text"
                  size="small"
                  class="avh-history__forget"
                  :loading="memoryBusy(row)"
                  :disabled="memoryBusy(row)"
                  @click.stop="forgetMemory(row)"
                >忘掉记录</v-btn>
              </td>
            </tr>
          </tbody>
        </table>

        <div ref="memorySentinel" class="avh-history__more">
          <span class="avh-history__hint">{{ memoryPagedHint }}</span>
        </div>
      </div>

      <EmptyState
        v-else-if="memoryFiltered && memoryLoaded"
        text="没有匹配的记忆记录"
        hint="试试清空搜索词，或把状态筛选切回「全部」"
      />

      <EmptyState
        v-else
        text="还没有任何记忆足迹<br>在 Emby 里出现过的、本插件下载过的、手动标记过的番号，都会自动留在这里"
      />
    </template>

    <!-- 备注小弹窗（影片记忆 §5.4）：可选一句简短备注，一键直标也行 -->
    <v-dialog v-model="noteDialog" max-width="440" attach="body">
      <v-card class="avh-memnote">
        <v-card-title class="avh-memnote__title">
          <v-icon icon="mdi-bookmark-minus-outline" size="20" class="me-2" />
          {{ noteTarget ? (noteTarget.number || noteTarget.key) : '' }} · 备注
        </v-card-title>
        <v-card-text class="avh-memnote__body">
          <div class="avh-memnote__hint">备注可留空；下面两颗按钮都会把备注一起存下。</div>
          <v-text-field
            v-model="noteDraft"
            label="备注（如：剧情一般 / 画质糊）"
            variant="outlined"
            density="compact"
            hide-details
            maxlength="200"
            counter
            single-line
            @keydown.enter="onNoteEnter"
          />
        </v-card-text>
        <v-card-actions class="avh-memnote__acts">
          <v-spacer />
          <v-btn variant="text" size="small" @click="noteDialog = false">取消</v-btn>
          <v-btn variant="outlined" size="small" @click="noteTarget && saveMemory(noteTarget, 'seen', true)">✔ 已看过 + 存备注</v-btn>
          <v-btn color="error" variant="flat" size="small" @click="noteTarget && saveMemory(noteTarget, 'discarded', true)">⊘ 不收藏 + 存备注</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
/* 工具条：与下载页/演员页同款（`.toolbar` + `.hint` + `.spacer`） */
.avh-history__toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}

/* 范围切换胶囊（影片记忆 §5.4）：与发现页 `.avh-tabs` 同一套语汇 */
.avh-history__scopes {
  display: flex;
  gap: 4px;
  flex: none;
  padding: 3px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.avh-history__scopes button,
.avh-history__filter {
  padding: 4px 12px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.5);
  background: none;
  border: 0;
  border-radius: 6px;
  cursor: pointer;
  transition: color 0.18s var(--avh-ease), background 0.18s var(--avh-ease);
}

.avh-history__scopes button:hover,
.avh-history__filter:hover {
  color: rgba(var(--v-theme-on-surface), 0.87);
}

.avh-history__scope--on,
.avh-history__filter--on {
  color: rgb(var(--v-theme-on-primary)) !important;
  background: rgb(var(--v-theme-primary)) !important;
}

/* 记忆档的状态筛选胶囊：单独一行，圆角更大一号（999px），与年份胶囊同款 */
.avh-history__filters {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.avh-history__filter {
  padding: 3px 11px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.avh-history__filter--on {
  border-color: rgb(var(--v-theme-primary)) !important;
}

.avh-history__hint {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.avh-history__spacer {
  flex: 1;
}

/* 搜索框宽度固定：不跟着输入内容长短伸缩，工具条高度就不会跳 */
.avh-history__q {
  width: 220px;
  flex: none;
}

/* 记忆档的搜索框宽一点：占位符多了「备注」两个字 */
.avh-history__q--wide {
  width: 240px;
}

/* 开关自带上下留白，压掉一部分，让它和按钮在同一条基线上 */
.avh-history__switch {
  flex: none;
  margin: 0;
}

.avh-history__stats {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

/* 骨架表格顶上那句说明：与演员页 `.avh-loading` 同一号字，但居中留白小一些 */
.avh-history__loading {
  padding: 14px 8px 4px;
  text-align: center;
  font-size: 13px;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

/* 表格外框：与候选表 `.avh-cand` 同一套底色/描边/圆角 */
/*
 * 表格外框 + **横向滚动**（FND-011）：列宽合计超过手机屏宽（下载历史 8 列、记忆 9 列），
 * 以前 `overflow: hidden` 把右侧「操作」列直接裁掉，窄屏上「移除记录 / 备注」完全不可达。
 * 现在外层横向滚动，圆角与描边仍由这一层负责。
 */
.avh-history__tablewrap {
  overflow-x: auto;
  overflow-y: hidden;
  -webkit-overflow-scrolling: touch;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 10px;
  background: rgb(var(--v-theme-surface));
}

/*
 * `table-layout: fixed` + `<colgroup>` 显式列宽（照候选表）。
 *
 * 固定布局下表格宽度严格等于容器宽度，长标题不再参与列宽计算；代价是所有单元格
 * 必须自己 `overflow:hidden` + 省略号，否则内容会溢到相邻列上。
 * 唯一的弹性列是「标题」（唯一 `<col>` 不带 class 的那条）。
 */
.avh-history__table {
  table-layout: fixed;
  width: 100%;
  /* 显式列宽之和（含弹性标题列的最小值）：窄屏交给外层横向滚动，不压到操作列放不下 */
  min-width: 1024px;
  border-collapse: collapse;
  font-size: 12.5px;
}

/* 「全部记忆足迹」多两列（版本 / 记忆操作），需要更宽的下限 */
.avh-history__table--memory {
  min-width: 1280px;
}

.avh-history__col-pic {
  width: 60px;
}

.avh-history__col-no {
  width: 108px;
}

.avh-history__col-actor {
  width: 110px;
}

.avh-history__col-size {
  width: 84px;
}

/* 完整时间戳「YYYY-MM-DD HH:MM:SS」不截断（表格里时间排成一列才好扫） */
.avh-history__col-time {
  width: 152px;
}

/* 「不在库（可能已删除）」是这一页最长的一格文案，给足宽度免得被省略号吃掉；
   0.7.4 起这一格还要塞下在库行的「打开 ↗」，所以加宽 20px。 */
.avh-history__col-lib {
  width: 190px;
}

.avh-history__col-act {
  width: 100px;
}

/* 记忆档的「上次版本」列（`4K · AI破解 · 中字`）与三颗按钮的操作列 */
.avh-history__col-ver {
  width: 150px;
}

.avh-history__col-memact {
  width: 252px;
}

.avh-history__table th,
.avh-history__table td {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.avh-history__table th {
  padding: 8px;
  text-align: left;
  font-weight: 600;
  color: var(--avh-muted);
  background: var(--avh-surface-subtle);
  border-bottom: 1px solid var(--avh-border);
}

/* 在行底部叠加轻微背景，推荐行与候选状态仍由单元格自身着色。 */
.avh-history__table tbody tr {
  transition: background-color var(--avh-feedback);
}

@media (hover: hover) {
  .avh-history__table tbody tr:hover {
    background-color: rgba(var(--v-theme-primary), 0.055);
  }
}

.avh-history__table td {
  /* 单行定高（正文行约 19px + 上下 9px），矮一行就能多塞几部 */
  height: 38px;
  padding: 9px 8px;
  vertical-align: middle;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.065);
  font-variant-numeric: tabular-nums;
}

/* 封面列：整行被 64px 的竖图撑起（唯一不自设高度的一格） */
.avh-history__table td.avh-history__pic {
  height: auto;
  padding: 6px 8px;
  vertical-align: middle;
}

.avh-history__thumb {
  width: 48px;
  height: 64px;
  border-radius: 6px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}

/* 番号是扫表的锚点，给它一行里最重的字重（照候选表的`.avh-cand__no`口径） */
.avh-history__no {
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/* 小封面与番号是打开详情抽屉的入口：指针与悬停主色过渡 */
.avh-history__open {
  cursor: pointer;
  transition: color 0.18s var(--avh-ease), border-color 0.18s var(--avh-ease);
}

.avh-history__thumb.avh-history__open:hover {
  border-color: var(--avh-border-hover);
}

.avh-history__no.avh-history__open:hover {
  color: rgb(var(--v-theme-primary));
}

/* 标题列是唯一的弹性列（`<colgroup>` 里那条不带 class 的 `<col>`）：
   表格剩余宽度都给它，长标题靠下面那条省略号规则兜 */
.avh-history__title {
  color: rgba(var(--v-theme-on-surface), 0.87);
}

.avh-history__act {
  text-align: right;
  white-space: nowrap;
}

/* 记忆档操作列：三颗按钮之间不挤 */
.avh-history__act--mem .v-btn {
  margin-left: 4px;
}

.avh-history__forget {
  color: rgba(var(--v-theme-error), 0.85);
}

/* 备注另起一行：小一号、弱化色；这一格允许两行高，所以取消表格的单行省略号 */
.avh-history__note {
  margin-top: 1px;
  font-size: 11.5px;
  color: rgba(var(--v-theme-on-surface), 0.55);
}

/* 备注小弹窗 */
.avh-memnote__title {
  font-size: 15px;
  font-weight: 600;
}

.avh-memnote__body {
  padding-top: 4px;
}

.avh-memnote__hint {
  margin-bottom: 10px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.avh-memnote__acts {
  padding: 0 16px 12px;
}

/* 库状态标签：跟表格同一号字（`v-chip` 默认字比表格大一点，会显得突兀） */
.avh-history__lib {
  font-size: 11.5px;
}

/*
 * 在库行那颗「打开 ↗」：跟着 chip 排在后面，比表格正文小半号、走主色。
 * 在库那一格本来就是这一行最长的内容（170px 列宽），所以按钮必须能跟着 chip 挤在同一行
 * —— `nowrap` 交给 `td` 的既有规则，这里只控字号与颜色。
 */
.avh-history__embylink {
  margin-left: 6px;
  font-size: 11.5px;
  color: rgb(var(--v-theme-primary));
  text-decoration: none;
  white-space: nowrap;
}

.avh-history__embylink:hover {
  text-decoration: underline;
}

/* 骨架格：主题前景色 8% 铺一条，按文字高度给高（不引入动画，避免抢注意力） */
.avh-history__sk {
  height: 12px;
  border-radius: 3px;
  background: rgba(var(--v-theme-on-surface), 0.08);
}

.avh-history__sk--pic {
  width: 48px;
  height: 64px;
  border-radius: 6px;
}

/* 末尾哨兵（`usePagedList` 的 `sentinel`）：只画一行进度提示；滚动到底自动追加靠它定位滚动层 */
.avh-history__more {
  padding: 14px 4px 2px;
  text-align: center;
}
.avh-history__tablewrap { container: ledger / inline-size; }
@container ledger (min-width: 1024px) and (max-width: 1279px) {
  .avh-history__table--memory { min-width:0; }
  .avh-history__col-ver { width:108px; }
  .avh-history__col-lib { width:153px; }
  .avh-history__col-actor { width:90px; }
}
@container ledger (max-width: 1023px) {
  .avh-history__tablewrap .avh-history__table { display:block; width:100%; min-width:0; }
  .avh-history__table colgroup, .avh-history__table thead { display:none; }
  .avh-history__table tbody { display:block; }
  .avh-history__table tbody tr { display:grid; grid-template-columns: 52px minmax(0,1fr) auto; gap:6px 10px; padding:14px 10px; border-bottom:1px solid var(--avh-border); }
  .avh-history__table tbody tr td { display:block; padding:0; border:0; width:auto; max-width:none; height:auto; min-width:0; white-space:normal; overflow-wrap:anywhere; grid-column:2 / -1; text-align:left; }
  .avh-history__table tbody tr td:first-child { grid-area:1 / 1 / 4 / 2; }
  .avh-history__table tbody tr td:nth-child(2) { grid-area:1 / 2; font-weight:700; }
  .avh-history__table tbody tr td:nth-child(5) { grid-area:1 / 3; max-width:96px; }
  .avh-history__table tbody tr td:nth-child(6) { color:var(--avh-muted); font-variant-numeric:tabular-nums; }
  .avh-history__table tbody tr td:nth-child(7), .avh-history__table tbody tr td:last-child {
    grid-column:1 / -1; display:flex; align-items:center; gap:4px; flex-wrap:wrap;
  }
  .avh-history__table tbody tr td:last-child { justify-content:flex-end; }
  .avh-history__table .v-btn { min-height:38px; }
}
</style>
