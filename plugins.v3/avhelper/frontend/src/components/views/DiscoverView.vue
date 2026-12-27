<script lang="ts">
/**
 * 发现榜单的**模块级**状态：榜单缓存 / 后台详情预热。
 *
 * **为什么这些不能写在 `<script setup>` 里**：那里的顶层变量会落进 `setup()`，
 * 随组件卸载一起丢掉（`Console.vue` 的 `<component :is>` 没有 keep-alive，切到别的栏目就是卸载）；
 * 而老实现的 `CACHE` / `S.period` / `S.kind` 是**模块级全局对象**：
 * - 榜单缓存在，切走再回「发现榜单」不重抓榜单（javdb 有站点限流，这条是纪律不是优化）；
 * - 详情缓存在（`composables/detailCache.ts`），后台预热的结果才留得住（详情抽屉直接读它）；
 * - `period` / `kind` 在，切走再回来还停在你上次看的那一档（老 `S` 是全局的）。
 *
 * **S6-7 起真身搬到 `composables/discoverCache.ts`**：详情抽屉的骨架要照老 `findMovie(number)`
 * 遍历「所有列表缓存」找榜单里那张卡片，它得读同一份 `rankCache`；让抽屉反向从视图模块 import
 * 会在 `views/DiscoverView.vue ↔ detail/DetailDrawer.vue` 之间绕一圈。这里只做一次转出，
 * 视图内部的引用一律不改名。
 *
 * **S6-8 起预热的队列纪律搬到 `composables/prefetchDetail.ts`**：演员作品史要的是同一套
 * （串行 1 条 / 限量 / 命中缓存跳过 / 换演员即在途作废），抽成 `createDetailPrefetcher()`；
 * 发现榜单这份仍是模块级单例（老 `PRE` 也是全局的），`discoverCache` 继续按原签名转出
 * `prefetchDetail` / `prefetchCards` / `PREFETCH_N`，所以本视图**一行都不用改**。
 */
export {
  PREFETCH_N,
  rankCache,
  periodState,
  kindState,
  prefetchDetail,
  prefetchCards,
  detailCache,
  putDetail,
} from '../../composables/discoverCache'
export type { RankMovie, RankEntry } from '../../composables/discoverCache'
/* `detailCache` / `putDetail` 的真身在 `composables/detailCache.ts`，由 discoverCache 转出。 */
</script>


<script setup lang="ts">
/**
 * 视图：发现榜单（S6 第六个、也是最后一个原生化视图）。
 *
 * 对照老实现 `ui/views/discover.js`（`renderDiscover` / `periodTabsHtml` / `zoneTabsHtml` /
 * `bindTabs` / `rankBodyHtml` / `loadDiscover` / `loadDiscoverForce` / `card` /
 * `prefetchDetail` / `pumpPrefetch` / `prefetchCards` / `bindCards`）与它的调用方
 * `ui/app.js`（`render()` 的首屏门与 `bindUi()` 的 `rank-retry` 委托），逐条对齐的是
 * **行为与文案**，DOM 换成 Vuetify 组件：
 *
 * | 老实现 | 这里 |
 * | --- | --- |
 * | `render()`：`!S.booted && S.view === 'discover'` → 整屏 `loadingHtml('正在读取插件状态…')`（连工具条都不画） | `!booted && !bootError` → `PosterGridSkeleton`（12 张占位卡，不画工具条） |
 * | `S.bootError` → 工具条（两组 tabs，**没有**「↻ 重新抓取」、**没有**「n 部」）＋ `errHtml('插件状态读取失败：'+bootError+'（仍可尝试直接抓取榜单）','data-act="rank-retry"')` | 同一结构、同一句文案（`ErrorState` 画「重试」，文案不变）；失败文案取自 `store.error` |
 * | `periodTabsHtml()`：`日榜/周榜/月榜`，`S.period` 命中的那颗 `.on` | 同一组按钮（`.avh-tabs` 对齐 `app.css` 的 `.tabs`/`.tabs button.on`），`period` 是模块级 ref（= 老 S 的全局性） |
 * | `zoneTabsHtml()`：`有码/无码/FC2`，`S.kind` 命中 | 同（`kind`） |
 * | `bindTabs(m)`：切一下就把 `S.period`/`S.kind` 写回去并 `render()`（重画工具条 + 榜单） | 同义：改 ref → 缓存命中就立刻画，没命中就落 `PosterGridSkeleton` 再画 |
 * | 工具条：`<span class="hint">{n} 部</span>`（**只在 `entry.data` 存在时画**，空榜单也画 `0 部`）＋ `<div style="flex:1">` ＋ `<button class="ghost" id="btnReload">↻ 重新抓取</button>` | 同一句「n 部」、同一个出现条件、同一个右侧位置（按钮用 `variant="outlined"`，写法照任务页的「↻ 刷新任务」） |
 * | `#btnReload` → `loadDiscoverForce(true)` | `reloadRank()` |
 * | `rankBodyHtml`：`entry.error` → `errHtml(entry.error,'data-act="rank-retry"')`；空数组 → `emptyHtml('该榜单暂无数据，换个周期 / 分类试试')`；否则 `.grid` + `card(mv)` | 同一个判定顺序、同一句空态文案；卡片本体是 `common/NumCard.vue` |
 * | `card(mv)`：`.thumb`（`imgWithPlaceholder` + `.badges`：中字／破解／⭐已收藏演员／✔已入库）＋ `.meta`（番号 ／ 演员或 `—` ＋ `🧲 n` ／ 日期 ＋ `时长′`） | `NumCard` 同字段同顺序；`merged = mv.actor && S.favs.some(...)` → `actorFavorited` prop（口径仍是 `store.favs`） |
 * | `loadDiscover(force)`：`apiGet('/rankings', {period,kind})` → `r.data.movies` 写 `rank:<period>:<kind>`；失败 `toast('榜单抓取失败', r.message \|\| '抓取失败，请稍后重试','warn')` | `loadRank()` → `api.get('plugin/rankings', { params: { period, kind } })`（一致：**只认 `movies`**，空就是空）；失败拆成 `t.warning('榜单抓取失败')` + `t.info(原因)` |
 * | 传输层失败：老 `apiGet()` 自己 catch，折成 `请求失败（HTTP n）` / `网络请求失败：…` **返回值**（所以照样走上面那条 toast 分支） | `fetchRank()` 把 axios 的 reject 折回同一对文案与同一个 toast 分支（语义不变：传输失败也提示） |
 * | 意外异常（`renderDiscover` 里挂在 `.then(paint).catch(...)` 上的那条）→ `{error:'抓取失败，请稍后重试（' + e.message + '）'}`，不 toast | `loadRank()` 的 catch 原样照搬这句（老实现里 `apiGet` 从不 reject，所以那一支基本是死代码；这里留给"归一过程本身出意外"的情况） |
 * | `loadDiscoverForce(true)`：删缓存 → `toast('javdb-cli','正在重新抓取榜单…')` → 重抓 → `toast('榜单已更新','{n} 条','ok')` / `toast('重新抓取失败', e.error,'warn')` → `if (S.view==='discover') render()` | `reloadRank()`：两对 toast 逐字照搬；最后那次 `render()` 由响应式缓存更新替代（无需手动重绘） |
 * | `bindUi()` 的 `rank-retry`：`S.bootError && !cached(key)` → `bootAndRender()`，否则 `loadDiscoverForce(true)` | `retryRank()` 同条件：先 `store.refresh()`（重拉 `/bootstrap`），仍失败就停在错误框；否则走 `reloadRank()` |
 * | `bindCards(root)`：点卡片 `openMovie(num, id)`、`onmouseenter` 抢跑 `prefetchDetail` | `NumCard` 的 `@select` / `@hover`；本轮点开只 `emit('openMovie',…)`（见下方差异 1） |
 * | `prefetchCards(body, PREFETCH_N)`：paint 完之后预热前 6 张详情（串行、命中缓存跳过、失败不写条目） | `watch(movies)` 每次列表变化补一轮（`prefetchCards` 在模块级实现里，逐条对齐） |
 *
 * 刻意**不做**（本轮不做、或老实现也没有）：
 * - **详情抽屉不在这里**：老 `openMovie(number,id)` / `paintDetail` / 预览图 / 磁力 / 长图补图 / 灯箱
 *   （`ui/views/detail.js` + `ui/ui/lightbox.js`）是**下一轮**的独立视图；本轮只把番号与 id 交出去；
 * - 不做图片 `preload()`：老 `renderDiscover` 也没预热图片（`preload` 只服务于演员页与详情页）；
 * - 不把 `period`/`kind` 落到 `localStorage`：老实现只在内存里（`S`），刷新页面照样回到 周榜/有码；
 * - 不加「点击卡片时的 loading 遮罩」：老实现点下去就开抽屉，没有中间态；
 * - 不改 `.grid` 的列宽策略：照抄 `repeat(auto-fill, minmax(172px, 1fr))`；
 * - **「回到顶部」是 2026-10-13 新加的**（老实现没有）：榜单滑到几十张卡之后要回顶部只能手工拨，
 *   现在视图末行挂了 `common/BackToTop.vue` —— 往下滑过 260px 才浮出来（不是常显），点一下平滑回顶。
 *
 * 与老实现的差异（都在下面各自位置有注释）：
 * 1. **点卡片只发事件**：老实现 `openMovie()` 直接开抽屉，抽屉下一轮才做 → 这里
 *    `emit('openMovie', {number, id})`，由壳（`Console.vue`）先给一句临时提示；
 * 2. **`booted` / `bootError` 的来源**：老实现是 `S.booted` / `S.bootError`（`bootAndRender()`
 *    失败时也会把 `booted` 置 true，并带 `接口无响应` 兜底文案进错误框）。这里用 store 的
 *    `booted`（成功 hydrate 过）与 `error`（读状态失败的那句话）。取不到文案时停在
 *    「正在读取插件状态…」等右栏那次 15 秒 `/bootstrap` 轮询自愈，而不是进一个只能反复重试的错误框；
 * 3. **同一 key 加了在途守卫**：老实现靠"有缓存就不发 + 每次 `render()` 重建 DOM"隐式避免重复请求；
 * 4. toast 拆成两行是宿主 toast 的单行正文所致（写法照 S6-4 订阅页 / S6-5 演员页）；
 * 5. `NumCard` 自带 `:title`（悬停显示片名）是 S6 地基里就有的通用件行为，老 `card()` 没有这个属性 —— 多一个 tooltip，不改文案与布局。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import BackToTop from '../common/BackToTop.vue'
import EmptyState from '../common/EmptyState.vue'
import ErrorState from '../common/ErrorState.vue'
import NumCard from '../common/NumCard.vue'
import PosterGridSkeleton from '../common/PosterGridSkeleton.vue'
import { errorText, hostToast, type PluginApi } from '../../composables/usePluginApi'
import {
  PREFETCH_N,
  detailCache,
  kindState,
  periodState,
  prefetchCards,
  prefetchDetail,
  putDetail,
  rankCache,
  rankRevision,
  acceptRank,
  unwrap,
} from '../../composables/discoverCache'
import type { RankEntry, RankMovie } from '../../composables/discoverCache'
import type { PluginStore } from '../../composables/usePluginStore'
import { createJavdbAuthChecker } from '../../composables/javdbAuth'
import { requestSettingsSection } from '../../composables/settingsJump'
import { isSeenOrOwned } from '../../composables/filmMemory'

const props = withDefaults(
  defineProps<{
    /** 数据台单一数据源（`Console.vue` 建好后传进来）：`favs` 决定「⭐已收藏演员」角标。 */
    settingsOpen?: boolean
    bootstrap?: any
    store: PluginStore
    /** 本插件实例 id：给 `NumCard` → `Thumb` 拼图片代理地址用。 */
    pluginId?: string
    /**
     * 宿主请求器：榜单（`plugin/rankings`）与后台预热（`plugin/detail`）走它。
     * store 只暴露动作、不暴露底层请求器，而这两条是"模块级缓存 + 直接读形状"的读接口，
     * 与 S6-2/S6-3 用 `api` 补封面同一个理由。
     */
    api?: PluginApi | null
    /** 宿主 toast（`moviepilot:toast` 注入），拿不到时静默降级。 */
    toast?: unknown
  }>(),
  { pluginId: '', api: null },
)

const emit = defineEmits<{
  /**
   * 点卡片：老 `openMovie(number, id)` 打开「影片详情」抽屉。
   * 抽屉是 §6.1 的最后一批（下一轮），本轮由壳先接一句临时提示。
   */
  (event: 'switch'): void
  (event: 'openMovie', payload: { number: string; id: string }): void
}>()

const t = hostToast(props.toast as any)

/** 周期切换项：老 `periodTabsHtml()` 的三项（文案与顺序逐字一致）。 */
const PERIOD_TABS = [
  { key: 'day', name: '日榜' },
  { key: 'week', name: '周榜' },
  { key: 'month', name: '月榜' },
]
/** 分类切换项：老 `zoneTabsHtml()` 的三项。 */
const ZONE_TABS = [
  { key: 'censored', name: '有码' },
  { key: 'uncensored', name: '无码' },
  { key: 'fc2', name: 'FC2' },
]

/** 模板侧的当前周期 / 分类（真身是模块级 ref，切栏目回来不变）。 */
const period = computed(() => periodState.value)
const kind = computed(() => kindState.value)

/** 切周期 / 切分类：老 `bindTabs(m)` 里的 `S.period = b.dataset.p` / `S.kind = b.dataset.z`。 */
function pickPeriod(key: string): void {
  periodState.value = key
}

function pickKind(key: string): void {
  kindState.value = key
}

// ---------- 首屏门与状态读取（老 `S.booted` / `S.bootError`） ----------

/** 插件状态（`/bootstrap`）读到过没有：老 `S.booted`。 */
const booted = computed(() => props.store.booted.value === true)
/** 状态读取失败的那句话：老 `S.bootError`（成功读到时是空串）。 */
const bootError = computed(() => String(props.store.error.value || ''))

// ---------- 缓存与取数 ----------

/** 当前榜单 key：老 `'rank:' + S.period + ':' + S.kind`。 */
const rankKey = computed(() => `rank:${period.value}:${kind.value}`)

/** 当前 key 的缓存条目（`undefined` = 还没抓过，画加载态）。 */
const entry = computed<RankEntry | null>(() => rankCache.get(rankKey.value) || null)

/** 当前榜单的片单：老 `entry.data || []`。 */
const movies = computed<RankMovie[]>(() => (entry.value && entry.value.data) || [])

/** 榜单错误文案：老 `entry.error`（有错时优先于列表与空态）。 */
const rankError = computed(() => String((entry.value && entry.value.error) || ''))

/**
 * 「隐藏已看/在库」开关（影片记忆 §5.2）：**本地过滤**，不动后端缓存 ——
 * 榜单缓存是按「周期:分类」整份存的，把过滤结果写回去会让关掉开关时少一批卡片。
 * 开着时只画没经历过的片子（`isSeenOrOwned` 为假：不在库、没下过、没记忆）。
 */
const hideSeen = ref(false)

/** 实际渲染的片单：开关关着就是全量，开着按 `isSeenOrOwned` 过滤。 */
const visibleMovies = computed<RankMovie[]>(() =>
  hideSeen.value ? movies.value.filter(mv => !isSeenOrOwned(mv)) : movies.value,
)

/** 在途的榜单请求 key：同一个 key 不重复发（差异 3）。 */
const inflight = ref(new Map<string, number>())

/** 「重试」按钮的转圈态（老实现没有，是 `ErrorState` 的既有能力）。 */
const retrying = ref(false)

/**
 * 「↻ 重新抓取」在飞（FND-016）。
 *
 * 以前没有忙碌守卫：连点两下时第二下先把缓存删掉，`loadRank()` 又因 `inflight.has(key)`
 * 立刻返回，于是随后的"看看结果如何"读到 `undefined`，误弹「重新抓取失败」。
 * 现在同一时间只跑一次，按钮也转圈（用户看得见它已经在抓）。
 */
const reloading = ref(false)

/**
 * 抓一次榜单（老 `loadDiscover(force)`）：`GET plugin/rankings?period=&kind=`。
 *
 * - 成功了只认 `movies`（老 `(r.data && r.data.movies) || []`，空数组就是空态）；
 * - 手动刷新失败时保留已有列表。首次加载失败时显示错误和重试入口。
 */
async function loadRank(p: string, k: string, force: boolean): Promise<void> {
  const key = `rank:${p}:${k}`
  const previous = rankCache.get(key)
  if (!force && previous && (!previous.recheckAt || previous.recheckAt > Date.now())) return
  const revision = rankRevision.value
  if (inflight.value.get(key) === revision) return
  inflight.value.set(key, revision)
  const failed = (message: string) => {
    if (!force && previous?.data) {
      previous.recheckAt = Date.now() + 60000
      return
    }
    if (!rankCache.get(key)?.data) rankCache.set(key, { error: message })
    t.warning(force ? '重新抓取失败' : '榜单抓取失败')
    t.info(message)
  }
  try {
    const res = await fetchRank(p, k, force)
    if (revision !== rankRevision.value) return
    if (!res.ok) {
      failed(res.message || '抓取失败，请稍后重试')
      return
    }
    acceptRank(key, res.movies, res.stale)
    if (force) t.success(`榜单已更新，共 ${res.movies.length} 条`)
  } catch (err) {
    if (revision === rankRevision.value) failed(`抓取失败，请稍后重试（${errorText(err)}）`)
  } finally {
    if (inflight.value.get(key) === revision) inflight.value.delete(key)
  }
}

/**
 * 传输层失败折成一句话：老 `apiGet()` 的两条文案（`请求失败（HTTP n）` / `网络请求失败：…`）。
 * 它们与业务失败走**同一个** toast 分支（老 `r.ok === false` 那一支），所以这里也返回消息而不是抛。
 */
function transportMessage(err: unknown): string {
  const status = Number((err as any)?.response?.status || (err as any)?.status || 0)
  if (status) return `请求失败（HTTP ${status}）`
  return `网络请求失败：${errorText(err)}`
}

/** 一次榜单请求的归一结果（老 `apiGet('/rankings')` 的 `{ok, data|message}`）。 */
async function fetchRank(
  p: string,
  k: string,
  fresh: boolean,
): Promise<{ ok: true; movies: RankMovie[]; stale: boolean } | { ok: false; message: string }> {
  const api = props.api
  if (!api || typeof api.get !== 'function') return { ok: false, message: '宿主请求器不可用' }
  let raw: any
  try {
    raw = await api.get('plugin/rankings', { params: { period: p, kind: k, ...(fresh ? { fresh: 1 } : {}) } })
  } catch (err) {
    return { ok: false, message: transportMessage(err) }
  }
  const payload: any = unwrap(raw)
  if (payload && typeof payload === 'object' && payload.success === false) {
    return { ok: false, message: String(payload.message || payload.detail || '') }
  }
  const list = Array.isArray(payload?.movies)
    ? payload.movies
    : Array.isArray(payload?.data?.movies)
      ? payload.data.movies
      : null
  if (!list) return { ok: false, message: '服务端没有返回有效榜单' }
  return { ok: true, movies: list as RankMovie[], stale: !!(payload?.stale ?? payload?.data?.stale) }
}

/** 需要时才抓当前榜单（老 `if (entry) paint(entry); else loadDiscover(false)`）。 */
async function ensureRank(): Promise<void> {
  if (bootError.value || !booted.value) return
  await loadRank(period.value, kind.value, false)
}

/** 「↻ 重新抓取」与错误态的非 boot 分支：老 `loadDiscoverForce(true)`。 */
async function reloadRank(): Promise<void> {
  if (reloading.value) return
  reloading.value = true
  const p = period.value
  const k = kind.value
  try {
    t.info('正在重新抓取榜单…')
    await loadRank(p, k, true)
  } finally {
    reloading.value = false
  }
}

/**
 * 错误框里的「重试」：老 `bindUi()` 的 `rank-retry` 委托 ——
 * 状态没读到、且当前榜单还没有缓存时，先补一次状态（老 `bootAndRender()`）；
 * 其余情况都等于「重新抓取这一档榜单」。
 */
async function retryRank(): Promise<void> {
  retrying.value = true
  try {
    if (bootError.value && !rankCache.has(rankKey.value)) {
      await props.store.refresh()
      return
    }
    await reloadRank()
  } finally {
    retrying.value = false
  }
}

// ---------- 列表与卡片 ----------

/** 演员是否已在「我的演员」里：老 `mv.actor && S.favs.some(f => f.name === mv.actor)`。 */
function isActorFaved(movie: RankMovie): boolean {
  const actor = String(movie.actor || '')
  if (!actor) return false
  return (props.store.favs.value || []).some(item => item.name === actor)
}

/** 卡片 key：老实现按数组顺序画；这里用番号 + 下标，避免刷新时卡片被重建。 */
function cardKey(movie: RankMovie, index: number): string {
  return `${movie.number || ''}#${index}`
}

/** 点卡片：老 `bindCards` 的 `openMovie(num, id)`（本轮只发事件，见差异 1）。 */
function openCard(movie: RankMovie): void {
  emit('openMovie', { number: String(movie.number || ''), id: String(movie.id || '') })
}

/** 鼠标进入卡片：老 `onmouseenter = () => prefetchDetail(num, id)`，点下去时多半已在路上。 */
function hoverCard(movie: RankMovie): void {
  prefetchDetail(props.api, movie.number, movie.id)
}

// ---------- 生效点 ----------

/** 状态到位或切档之后：有缓存立刻画，没有就抓（老 `renderDiscover` 的分支）。 */
watch([booted, bootError, rankKey], () => void ensureRank(), { immediate: true })
let refreshTimer: ReturnType<typeof setInterval>
onMounted(() => {
  refreshTimer = setInterval(() => {
    if (!document.hidden && !props.settingsOpen && entry.value?.data) void ensureRank()
  }, 15000)
})
onUnmounted(() => clearInterval(refreshTimer))
watch(rankRevision, () => {
  if (booted.value && !bootError.value) void loadRank(period.value, kind.value, true)
})

const setup = createJavdbAuthChecker(() => props.api, t)
const needsLogin = computed(() => ['invalid', 'unavailable'].includes(setup.state.value.status))
const connectionOpen = ref(false)
const rankingOk = computed(() => !!entry.value?.data && !rankError.value)
const status = computed(() => {
  const auth = setup.state.value.status
  if (needsLogin.value) return auth === 'invalid' ? '登录失效' : '客户端未就绪'
  if (rankingOk.value) return '可浏览'
  return auth === 'valid' ? '账号正常，请重试榜单' : auth === 'error' ? '连接异常' : '未检查'
})
const sourceStatus = computed(() => {
  if (!props.bootstrap) return '未检查'
  const sites = props.store.sites.value.length
  const downloaders = props.store.downloaders.value.length
  return [sites ? sites + ' 个站点' : '未配置站点', downloaders ? downloaders + ' 个下载器' : '未发现下载器'].join(' · ')
})
function repair(section: 'general' | 'sites' | 'library') {
  requestSettingsSection(section)
  emit('switch')
}
watch(rankError, message => {
  if (message) {
    connectionOpen.value = true
    void setup.check(false)
  }
}, { immediate: true })
watch(() => props.settingsOpen, async (open, previous) => {
  if (open || !previous || !rankError.value) return
  const result = await setup.check(false)
  if (result.status === 'valid') await retryRank()
})
watch(rankingOk, ok => { if (ok) connectionOpen.value = false })
/** paint 之后预热前 `PREFETCH_N` 张（老 `paint()` 末尾的 `prefetchCards(body, PREFETCH_N)`）。 */
watch(movies, list => prefetchCards(props.api, list), { immediate: true })
</script>

<template>
  <div class="avh-discover">
    <div v-if="connectionOpen" class="avh-setup">
      <div><strong>连接检查</strong><v-btn size="small" variant="text" @click="connectionOpen = false">收起</v-btn></div>
      <div><b>看榜单</b><span>{{ status }}</span>
        <v-btn v-if="needsLogin" size="small" color="primary" variant="tonal" @click="repair('general')">前往常规</v-btn>
        <v-btn v-else size="small" variant="tonal" :loading="retrying" @click="retryRank">重试榜单</v-btn></div>
      <div><b>选种下载</b><span>{{ sourceStatus }}</span><v-btn size="small" variant="text" @click="repair('sites')">站点设置</v-btn></div>
      <div><b>入库核对</b><span>{{ bootstrap?.libraryConfigured == null ? '未检查' : bootstrap.libraryConfigured ? '已配置媒体库' : '可稍后配置，不影响浏览' }}</span>
        <v-btn size="small" variant="text" @click="repair('library')">媒体库设置</v-btn></div>
    </div>
    <button v-else-if="bootError || rankError || booted" type="button" class="avh-connection" @click="connectionOpen = true">连接检查</button>
    <!-- 首屏：老 `render()` 的 `!S.booted && S.view==='discover'` 分支（连工具条都不画） -->
    <PosterGridSkeleton v-if="!booted && !bootError" :count="12" />

    <template v-else>
      <div class="avh-discover__toolbar">
        <div class="avh-tabs">
          <button
            v-for="item in PERIOD_TABS"
            :key="item.key"
            :class="{ 'avh-tabs__on': item.key === period }"
            :aria-pressed="item.key === period"
            @click="pickPeriod(item.key)"
          >{{ item.name }}</button>
        </div>
        <div class="avh-tabs">
          <button
            v-for="item in ZONE_TABS"
            :key="item.key"
            :class="{ 'avh-tabs__on': item.key === kind }"
            :aria-pressed="item.key === kind"
            @click="pickKind(item.key)"
          >{{ item.name }}</button>
        </div>

        <!-- 老实现：`entry && entry.data` 才画「n 部」（错误态与首屏都没有它）。
             开了「隐藏已看/在库」时补一句筛选后计数，否则工具条显示的永远是未过滤总数（FND-016）。 -->
        <span v-if="!bootError && entry && entry.data" class="avh-discover__hint">
          {{ visibleMovies.length }} 部<template v-if="hideSeen">（共 {{ entry.data.length }}，隐藏 {{ movies.length - visibleMovies.length }}）</template>
        </span>

        <span v-if="entry?.stale" class="avh-discover__hint">显示上次成功的榜单</span>
        <div class="avh-discover__spacer" />

        <!-- 「隐藏已看/在库」（影片记忆 §5.2）：轻量切换胶囊，本地过滤，不改后端缓存 -->
        <label class="avh-discover__hide" title="隐藏已在库、曾下载或有影片记忆（看过 / 不收藏）的卡片">
          <input v-model="hideSeen" type="checkbox" class="avh-discover__hidebox" />
          隐藏已看/在库
        </label>

        <!-- 老实现：状态读取失败时不画「↻ 重新抓取」（那种情况下重试按钮在错误框里） -->
        <v-btn
          v-if="!bootError"
          variant="outlined"
          size="small"
          :loading="reloading"
          :disabled="reloading || inflight.has(rankKey)"
          @click="reloadRank"
        >↻ 重新抓取</v-btn>
      </div>

      <ErrorState
        v-if="bootError"
        :message="`插件状态读取失败：${bootError}（仍可尝试直接抓取榜单）`"
        :retrying="retrying"
        @retry="retryRank"
      />

      <template v-else>
        <ErrorState
          v-if="rankError"
          :message="rankError"
          :retrying="retrying"
          @retry="retryRank"
        />

        <PosterGridSkeleton v-else-if="!entry" :count="12" />

        <EmptyState v-else-if="!movies.length" text="该榜单暂无数据，换个周期 / 分类试试" />

        <div v-else-if="!visibleMovies.length" class="text-center">
          <EmptyState text="这一档里的卡片都已看过或在库" />
          <v-btn color="primary" variant="tonal" @click="hideSeen = false">清除隐藏筛选</v-btn>
        </div>

        <div v-else class="avh-discover__grid">
          <NumCard
            v-for="(movie, index) in visibleMovies"
            :key="cardKey(movie, index)"
            :movie="movie"
            :plugin-id="pluginId"
            :actor-favorited="isActorFaved(movie)"
            @select="openCard(movie)"
            @hover="hoverCard(movie)"
          />
        </div>
      </template>
    </template>

    <!-- 回到顶部：滚下去才浮出来（放视图根元素最后一行，见 common/BackToTop.vue） -->
    <BackToTop />
  </div>
</template>

<style scoped>
/* 对齐 `.toolbar`：一行放两组 tabs + 计数 + 右侧按钮 */
.avh-discover__toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.avh-discover__spacer {
  flex: 1;
}

/* 「隐藏已看/在库」：与 `.avh-tabs` 同一套胶囊语汇，小一号、弱化色 */
.avh-discover__hide {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 9px;
  font-size: 12px;
  color: var(--avh-muted);
  cursor: pointer;
  user-select: none;
  border-radius: var(--avh-radius-sm);
  transition: color var(--avh-feedback), background-color var(--avh-feedback);
}

.avh-discover__hide:has(:checked) {
  background: var(--avh-tint);
  color: var(--avh-accent);
}

.avh-discover__hide:hover {
  color: rgb(var(--v-theme-on-surface));
}

.avh-discover__hidebox {
  width: 14px;
  height: 14px;
  margin: 0;
  accent-color: rgb(var(--v-theme-primary));
  cursor: pointer;
}

/* 对齐 `.hint` */
.avh-discover__hint {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--avh-muted);
}

@media (max-width: 480px) {
  .avh-discover__toolbar {
    gap: 6px;
    margin-bottom: 10px;
  }

  .avh-discover__toolbar .avh-tabs button {
    padding-inline: 7px;
  }

  .avh-discover__hide {
    padding-inline: 2px;
  }
}

/* 与库页和骨架屏共用列宽。 */
.avh-discover__grid {
  display: grid;
  gap: var(--avh-grid-gap);
  grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--avh-poster-min)), 1fr));
}
.avh-connection { float:right; font-size:12px; color:var(--avh-muted); line-height:34px; margin-left:12px; }
.avh-setup { border:1px solid var(--avh-border); border-radius:14px; padding:12px 16px; margin-bottom:14px; font-size:13px; }
.avh-setup > div { display:flex; gap:6px 12px; align-items:center; justify-content:space-between; padding:5px 0; }
.avh-setup span { flex:1; color:var(--avh-muted); }
.avh-setup strong { font-size:16px; }
@media(max-width:600px) {
  .avh-setup > div:not(:first-child) { display:grid; grid-template-columns:1fr auto; border-top:1px solid var(--avh-border); }
  .avh-setup span { grid-column:1; font-size:12px; }
  .avh-setup .v-btn { grid-area:1 / 2 / 3 / 3; }
  .avh-discover .avh-discover__grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
}
</style>
