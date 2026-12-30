<script setup lang="ts">
/**
 * 影片详情抽屉（老实现 `ui/views/detail.js` 全量 + `ui/ui/drawer.js` / `ui/core/state.js` 的
 * `CURSOR` / `ui/app.js` 的 `detail-retry` 委托）。
 *
 * 逐条对齐的是**行为与文案**，DOM 换成 Vuetify（抽屉 = `v-navigation-drawer`）：
 *
 * | 老实现 | 这里 |
 * | --- | --- |
 * | `openMovie(number, id)`：`CURSOR.number !== number` 时清 `CURSOR.id`；有 id 就写；`detailFresh = number`；`openDrawer('影片详情 · '+number, '')`；标题栏显示「↻ 重新抓取」 | `syncCursor(number, id)` 同一顺序；`open` 为真时抽屉滑出，标题栏以番号为主标题（旁附复制按钮），右侧「重新抓取 / 关闭」两颗图标按钮常驻 |
 * | `paintDetail(number)`：命中缓存直接画 → 错误条目画 `errHtml(entry.error,'data-act="detail-retry"')` → 否则 `skeletonHtml(number)` + `GET plugin/detail?number=&id=` | 同一个三分支：`entry && !error` 画正文、`entry.error` 画 `ErrorState`、无条目画骨架并自动发同一次请求 |
 * | 详情抓失败：`toast('详情抓取失败', r.message \|\| '抓取失败，请稍后重试','warn')` + `put(key,{error})` | 同一句话拆成 `t.warning` + `t.info`（宿主 toast 只有单行正文，写法照 S6 各视图） |
 * | `detailTopIfFresh(number)`：**刚打开**的那一部首帧画完把抽屉滚回顶部（长图回填 / 重新抓取的重绘不动用户的滚动位置） | `scrollTopIfFresh()` 同一条守卫（模块级 `freshNumber`），在 `nextTick` 后与详情回来后各调一次 |
 * | `skeletonHtml(number)`：拿 `findMovie(number)` 的列表数据先画封面/番号/发行/演员 ＋「⏳ 正在抓取影片详情（预览图与磁力随后填充）…」 | 同一个骨架（封面走 `Thumb`，文案逐字一致） |
 * | `detailHtml`：`hero`（封面 + `h2` 番号 + `librow` ＋ 演员行 ＋ `kv` ＋ `acts`）／`预览图（n 张）`／`磁力链接（n 条）`／长图容器 | 同一字段、同一顺序、同一句话（见模板注释） |
 * | `magnetListHtml`：`mn` 种子名、`mh` 里 `中字/无中字`＋`高清`＋`大小` 三个 tag、`magnet:?xt=urn:btih:<hash>` 直链、右侧「⬇ 下载」 | 同（按钮文案 `⬇ 下载`，提交中 `⏳ 提交中…`，成功 `✅ 已提交`） |
 * | `dlMagnet`：`POST plugin/magnet-download {number,hash,name}`；失败 `toast('下载失败', msg \|\| '请检查下载器配置','warn')` 并把按钮复原；成功 `toast('已提交下载', msg \|\| '进度见「下载」页','ok')` | 同一对文案；失败复原按钮、成功停在 `✅ 已提交`（老实现同样不复位）；成功后请壳刷新右栏概况（老实现 `renderPills()`）。**0.9.6**：按钮态按 `<番号>#<hash>` 记，换一部片互不影响（此前裸 hash 会把状态串到别的片上） |
 * | `bindDetail` 的演员行点击：`closeAll(); openActor(name)` | `emit('openActor', name)` —— 抽屉自己关，再由壳切到「我的演员」栏并打开该演员 |
 * | `#btnPtSearch`：老 `ptSearch(number, mv.actor, mv.thumb, btn)`（老 `views/tasks.js`：**只搜种**、后台落进任务列表、底部一条 hint） | **0.6.0 改了语义**：按钮文案「⬇ 下载该影片」，走 `store.acquireMovie()` → `POST /tasks/acquire`，由后端按规则当场决定直接下单还是落待确认；提示语由后端 `toasts` 给（见下面"与老实现的行为差异"第 2 条） |
 * | `#btnSubNum`：`subscribeNumber(number)` | `store.subscribeNumber(number)`，成功 `t.success('订阅已创建')` + `t.info(number)` |
 * | `#btnFavInDetail`：`toggleFav(mv.actor, mv.actor_avatar)` | `store.addFav/delFav` + 同一对文案 |
 * | `loadLong(number, knownUrl, force)`：`knownUrl`（详情里的 `longimage`）直接画；否则 `⏳ 正在获取长缩略图…` ＋ `GET plugin/longimage?number=`；`force` 走 `&force=1` | 同一条链，状态机在 `composables/detailCache.ts` 的 `longState` 里 |
 * | `paintLong`：`<img referrerpolicy="no-referrer">`（图床校验 Referer）→ **直连失败才**换 `apiUrl('/img',{url})` → 再失败 `longFail('长缩略图加载失败：浏览器直连与插件代理都没取到。')` | 同一个 `Image()` + 逐级 `onerror` 回落（**顺序与文案一字不改**）；点图 `openLb([src],0)` |
 * | `longFail`：`<div class="hint" style="color:var(--warn)">` 正文 ＋ 可选 URL 行 ＋「重试」按钮（`loadLong(number,'',true)`） | 同（`--warn` → warning 主题色；URL 行 `word-break:break-all`） |
 * | 预览图 `shot`：格子固定 16:9、图 `object-fit:contain`、**底下垫一层同图模糊底**（`--bg`）填满留白 | 同一个 `contain` + `::before` 模糊底（**绝不用 cover**：javdb 预览图横竖混排，cover 会把竖图裁掉一半） |
 * | 封面：`img src=cover` ＋ `onerror` → `IMG_FALLBACK`（data-URI 的「图片加载失败」） | `coverSrc`：直连失败换成后端真源 `movie.thumb`，再失败换同一张 data-URI 兜底 |
 * | 点预览图：`openLb(imgs, i + (mv.cover ? 1 : 0))`（列表 = 封面 + 预览图） | 同一条算式，灯箱是 `detail/Lightbox.vue` |
 *
 * 刻意**不做**（老实现也没有，或属于别的模块）：
 * - 抽屉里**不**画编号跳转 / 上一部下一部（老实现没有）；
 * - 不新开弹窗做磁力确认（老实现点一下直接推给下载器）；
 * - 不缓存 `id` 到组件外（老实现 `CURSOR` 是全局的，这里 `lastId` 只服务于"同一部片重开时复用 id"）。
 *
 * 与老实现的行为差异（都在下面各自位置有注释）：
 * 1. **Esc**：抽屉由 `v-navigation-drawer` 自己关（先关灯箱、再关抽屉，与老实现同先后）；
 * 2. 「下载该影片」的提示：老实现是底部浮动 hint（`ui/views/tasks.js` 的 `hint()`），
 *    宿主 toast（`moviepilot:toast`）里没有那个通道，而且真机实测宿主 toast 落在**右下角**
 *    （vue-toastification + `position:"bottom-right"`）—— 于是 0.6.0 起这条链路改用
 *    插件自带的**底部居中提示条**（`common/BottomToast.vue` + `composables/bottomToast.ts`），
 *    文案与顺序仍由后端 `toasts` 给；
 * 3. 骨架里 `Thumb` 在封面缺失时给 `.noimg` 占位，而老 `skeletonHtml` 是一句
 *    「正在获取封面…」的文字提示；文案保留在同一位置（缺封面时才出现）；
 * 4. 老实现 `renderPills()` 之后还要等整应用重绘；这里 `emit('refreshSide')` 请壳去刷右栏概况。
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import EmptyState from '../common/EmptyState.vue'
import ErrorState from '../common/ErrorState.vue'
import Thumb from '../common/Thumb.vue'
import Lightbox from './Lightbox.vue'
import { hostToast, type PluginApi } from '../../composables/usePluginApi'
import { useEscLayer } from '../../composables/useEscLayer'
import { splitActorName } from '../../composables/actorName'
import { createLibraryRefresher } from '../../composables/libraryRefresh'
import { normKey } from '../../composables/downloadHistory'
import { playBottomToasts, pushBottomToast } from '../../composables/bottomToast'
import { cssUrl } from '../../composables/cssUrl'
import { PREVIEW_CONCURRENCY, createImageQueue } from '../../composables/imageLoadPolicy'
import { useDetailContent } from '../../composables/detailContent'
import { safeUrl } from '../../composables/safeUrl'
import {
  cachedDetail,
  dropDetail,
  dropLong,
  fetchLongUrl,
  longStateOf,
  putDetail,
  putDetailError,
  putLongState,
  setLongUrl,
} from '../../composables/detailCache'
import { rankCache } from '../../composables/discoverCache'
import { enterWithoutComposition } from '../../composables/ime'
import { createLongProbeGate } from '../../composables/longProbe'
import { createMemoryOverride } from '../../composables/memoryOverride'
import { syncMemoryAcrossCaches } from '../../composables/memorySync'
import { mergeSeed, type DetailSeed } from '../../composables/detailSeed'
import { duplicateConfirmMessage, memoryResponse, seenBadge, seenTooltip, type SeenInfo } from '../../composables/filmMemory'
import { useHostConfirm } from '../../composables/useHostDialogs'
import {
  squareOf,
  ptDownloadState,
  submitPtDownload,
  comparisonLabel,
  torrent4k,
  type PtTorrent,
} from '../../composables/ptSquareCache'
import type { PluginStore } from '../../composables/usePluginStore'
import type { MovieSiteSearch } from '../../composables/movieSiteSearch'
import type { FavActor } from '../../composables/storeTypes'

const props = withDefaults(
  defineProps<{
    /** 抽屉是否打开（壳控制；老实现是 `#drawer.classList.add('on')`）。 */
    open?: boolean
    /** 当前番号（老 `CURSOR.number`）。 */
    number?: string
    /** 来自列表卡片的 javdb id（老 `openMovie(number, id)`），带上可省一次「番号→id」往返。 */
    id?: string
    /**
     * 列表卡片带来的种子摘要（阶段五 05）：壳从 `@open-movie` 的载荷里拿到它，
     * 详情还没回来时先用它把封面 / 番号 / 标题 / 演员 / 发行日画出来。
     * 缺字段就不画那一行，完全向后兼容（不传 = 老行为）。
     */
    seedMovie?: Partial<DetailSeed> | null
    /** 数据台单一数据源：收藏 / 订阅 / 搜种 / 磁力下载都走它。 */
    store: PluginStore
    /** 本插件实例 id：给 `Thumb` 与图片代理地址用。 */
    pluginId?: string
    /** 宿主请求器：详情与长图两个读接口走它。 */
    api?: PluginApi | null
    /** 宿主 toast（`moviepilot:toast` 注入），拿不到时静默降级。 */
    toast?: unknown
    /**
     * 是否展示抽屉左边缘的「收起」竖排侧签（v1.1.0 阶段四）。
     *
     * 由壳（`Console.vue`）按状态机算好传入（`showExpandedDetailTab`）：抽屉**展开**时才有
     * 这条侧签；收起态由壳在窗体右缘渲染独立的停靠侧签。侧签是抽屉自己的子元素，
     * 因此**随抽屉一起滑动**，不需要任何 Teleport。
     */
    showTab?: boolean
  }>(),
  { open: false, number: '', id: '', pluginId: '', api: null, seedMovie: null, showTab: false },
)

const emit = defineEmits<{
  /** 彻底关闭：**只**由标题栏右上角 `×` 触发。 */
  (event: 'close'): void
  /**
   * 柔和退出：点遮罩（`@update:model-value` 收到 false）或按 Esc 时触发。
   *
   * 交给壳按状态机分流：处于「暂存往返会话」时退回停靠态（不丢往返入口），
   * 否则彻底关闭（普通浏览刷列表零打扰）。抽屉自己不做这个判断。
   */
  (event: 'dismiss'): void
  /** 点了左边缘的「收起」侧签：收起成右缘停靠侧签（始终停靠，不再是单纯的开合翻转）。 */
  (event: 'dock'): void
  /** 点了演员行：老 `closeAll(); openActor(name)` —— 由壳切到「我的演员」栏并打开 ta。 */
  (event: 'openActor', name: string): void
  /** 收藏 / 订阅 / 下载成功：请壳刷新右栏「运行概况」（老 `renderPills()`）。 */
  (event: 'refreshSide'): void
  /** 标题栏「站点搜索」：把当前影片交给壳，由壳切到「站点搜索」栏并带上这次的目标编号。 */
  (event: 'siteSearch', movie: MovieSiteSearch): void
  (event: 'subtitleSearch', movie: MovieSiteSearch): void
}>()

/**
 * Esc 关抽屉（FND-006）。
 *
 * **不能**指望 `v-navigation-drawer` 自己关 —— 真机实测按 Esc 抽屉纹丝不动、遮罩继续挡住点击，
 * 而老实现是 `document` 上的全局 keydown → `closeAll()`。
 *
 * 但也不能自己和灯箱/备注弹窗一起抢同一次按键（老写法就是这样一次关两层的）：现在统一交给
 * `escStack`，**后打开的在上**，栈顶消费了事件就 `stopImmediatePropagation`。
 * 灯箱与备注弹窗各自压栈，这里保留两道显式检查只当双保险（万一某层没压上）。
 */
useEscLayer(() => props.open, () => {
  if (lightbox.value?.isOpen?.() || memoryDialog.value) return 'consume'
  emit('dismiss')
  return 'consume'
})

const t = hostToast(props.toast as any)
const confirm = useHostConfirm()
const { isRefreshing: isLibraryRefreshing, refreshItem: refreshLibraryItem } = createLibraryRefresher(
  () => props.api,
  t,
)

/** 老 `IMG_FALLBACK`（`ui/ui/image.js`）：兜底图上写着「图片加载失败」。 */
const IMG_FALLBACK =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><rect width="100%" height="100%" fill="#1c232d"/>' +
      '<text x="50%" y="50%" fill="#6b7887" font-size="16" text-anchor="middle">图片加载失败</text></svg>',
  )

/**
 * 「刚打开」的番号（老 `detailFresh`）：首帧画完把抽屉滚回顶部。
 *
 * 放**模块级**而不是组件内：老实现里它就是模块级 `let`，跨番号复用同一个值；
 * 同一个番号的重绘（长图回填 / 重新抓取）不该动用户已经滚到的位置。
 */
let freshNumber = ''

/** 抽屉正文的滚动容器（老 `#drawerBody`）。 */
const bodyEl = ref<HTMLElement | null>(null)
/** 灯箱（老 `window.AVH.openLb`）。 */
const lightbox = ref<InstanceType<typeof Lightbox> | null>(null)

/**
 * 往上找**真正在滚**的那个祖先（含自己），但**绝不越过抽屉根**。
 *
 * 为什么不能直接写 `bodyEl.scrollTop = 0`：抽屉的真实 DOM 是 Vuetify 给的
 * `.v-navigation-drawer > .v-navigation-drawer__content > [我们的 head + body]`，
 * 而 `.v-navigation-drawer__content` 自带 `overflow-y:auto; height:100%`、又是 **block**
 * 容器（`frontend/node_modules/vuetify/lib/components/VNavigationDrawer/VNavigationDrawer.css:71-77`）
 * —— 于是 `.avh-detail__body` 既不是 flex 子项、高度也等于内容高度，**永远不溢出**，
 * 写它的 `scrollTop` 是空操作（真机实测：把 A 片滚到底再打开 B 片仍停在底部，
 * 而 `__content.scrollTop` 一直是 5278、`body.scrollHeight == body.clientHeight == 6121`）。
 *
 * **必须止步于抽屉根**：抽屉外层还有宿主的一堆容器（数据台的 `.v-card` 实测就是可滚的，
 * `scrollHeight 2251 / clientHeight 880`）。不设边界时，冷缓存那一帧我们的内容还没长高，
 * 循环会一路往上命中宿主的滚动容器，把用户身后的榜单页顶回顶部 —— 点开一部片却把背景滚乱。
 *
 * 顺带：这里按"谁溢出就复位谁"来找、不写死类名，将来 Vuetify 改结构或我们改回单层滚动
 * 都不用跟着改。找不到就退回自身（那时写自身是安全的值）。
 */
function scrollHostOf(el: HTMLElement | null): HTMLElement | null {
  if (!el) return null
  const root = el.closest('.v-navigation-drawer') || el.closest('.avh-detail')
  let node: HTMLElement | null = el
  while (node) {
    if (node.scrollHeight - node.clientHeight > 1) return node
    if (node === root) break
    node = node.parentElement
  }
  return el
}

/**
 * 刚打开的那一部：首帧画完把抽屉滚回顶部（老 `detailTopIfFresh`）。
 *
 * 浏览器有「滚动锚定」，只换内容它可能又把上一部的偏移找回来，所以打开时多调一次。
 * 两个容器都写：改样式后 `.avh-detail__body` 会变成真正的滚动容器，
 * 但换片那一帧它可能还没溢出（内容比视口矮），这时真正的偏移仍在旧的
 * `__content` 上 —— 两处都归零才不会漏。
 */
function scrollTopIfFresh(): void {
  if (freshNumber !== activeNumber.value) return
  freshNumber = ''
  const el = bodyEl.value
  if (!el) return
  el.scrollTop = 0
  const host = scrollHostOf(el)
  if (host && host !== el) host.scrollTop = 0
}

/** 当前番号（老 `CURSOR.number`）。 */
const activeNumber = computed(() => String(props.number || ''))
/** 上一次 `syncCursor` 看到的番号：换片判定必须和它比，不能和已经是新值的 `activeNumber` 比。 */
let lastNumber = ''
/** 当前 javdb id（老 `CURSOR.id`）：同一部片重开时复用，换片必清。 */
const lastId = ref('')

/** 正在抓取详情的番号集合（按番号去重：同片防并发，但切到新片绝不被旧片的在途请求拦住）。 */
const fetchingNumbers = new Set<string>()

/** 当前详情条目（老 `cached('detail:'+number)`）；`null` = 还没抓过。 */
const entry = computed(() => (activeNumber.value ? cachedDetail(activeNumber.value) : undefined))

/** 详情载荷（老 `entry.data || {}`）。 */
const detail = computed<Record<string, any>>(() => (entry.value && entry.value.data) || {})
const movie = computed<Record<string, any>>(() => detail.value.movie || {})
const { visibleTags, toggle: tagToggle, toggleLabel, hasTrailer, busy: trailerBusy,
  failure: trailerFailure, fallback, play: playTrailer } = useDetailContent(
  movie, activeNumber, () => props.open, async params => props.api?.get('plugin/detail/trailer', { params }),
)
const actors = computed<any[]>(() => (Array.isArray(detail.value.actors) ? detail.value.actors : []))
/** 老 `const previews = d.previews || []`（空串地址由模板逐张兜底）。 */
const previews = computed<string[]>(() =>
  Array.isArray(detail.value.previews) ? detail.value.previews : [],
)
const magnets = computed<any[]>(() => (Array.isArray(detail.value.magnets) ? detail.value.magnets : []))

/** 老 `const num = mv.number || number`（后端有时不带 number）。 */
const num = computed(() => String(movie.value.number || activeNumber.value || ''))

/** 灯箱列表：`[mv.cover].concat(previews).filter(Boolean)`（老 `imgs`）。 */
const lightboxImages = computed<string[]>(() =>
  [String(movie.value.cover || ''), ...previews.value.map(item => String(item || ''))].filter(Boolean),
)

/** 详情抓失败时的错误文案（老 `entry.error`）。 */
const detailError = computed(() => String((entry.value && entry.value.error) || ''))

/** 有没有可画的东西：老 `entry && !entry.error` 那一支。 */
const hasDetail = computed(() => !!entry.value && !entry.value.error)

// ---------- 骨架用的列表数据（老 `findMovie(number)`） ----------

/**
 * 老 `findMovie(num)`：遍历全局 `CACHE`，在数组载荷或 `{movies}` 里找同一个番号，
 * 用**列表里已有的卡片数据**先把壳画出来，别让用户对着空白等。
 *
 * 这里对着发现榜单的模块级缓存找同一份数据（`rank:<period>:<kind>`）。
 */
function findMovie(number: string): Record<string, any> | null {
  if (!number) return null
  for (const item of rankCache.values()) {
    const list = item && Array.isArray(item.data) ? item.data : null
    if (!list) continue
    const hit = list.filter(movie => movie && String(movie.number || '') === number)[0]
    if (hit) return hit
  }
  return null
}

/**
 * 骨架数据：**先**用榜单缓存里找到的那张卡片，**再**叠上壳传来的种子摘要。
 *
 * 种子赢（`mergeSeed(base=榜单卡片, override=种子)`）：它是用户刚点的那个列表给的，
 * 最新、最贴；榜单缓存可能是几分钟前的另一档。两边各有一半字段时也能拼出更完整的一帧。
 */
const skeletonMovie = computed<Record<string, any>>(() => {
  const fromRank = findMovie(activeNumber.value) || {}
  const seed = props.seedMovie
  if (!seed || typeof seed !== 'object') return fromRank
  return mergeSeed(fromRank, { ...seed, number: String(seed.number || activeNumber.value) })
})

/** 骨架封面：大图优先，没有才用列表缩略图（两者都可能已经是插件代理地址）。 */
const skeletonCover = computed(() => {
  const row = skeletonMovie.value
  return String(row.cover || row.thumb || '')
})

/** 骨架演员：单串优先；投影带 `actors[]` 时取其中第一个（中文名优先）。 */
const skeletonActor = computed(() => {
  const row = skeletonMovie.value
  const direct = String(row.actor || '').trim()
  if (direct) return direct
  const list = Array.isArray(row.actors) ? row.actors : []
  const first = list[0] || {}
  return String(first.name || first.zh || first.jp || '').trim()
})

// ---------- 收藏 / 演员头像 ----------

/** 老 `findFav(name)`：`S.favs.filter(f => f.name === name)[0] || null`。 */
function findFav(name: string): FavActor | null {
  const list = props.store.favs.value || []
  return list.filter(item => String(item.name || '') === name)[0] || null
}

/**
 * 演员行（老 `detailHtml` 的 `.actorchips`）：
 * `actors` 非空就逐个画；否则退到 `mv.actor` 一个；再没有就一句「未识别到演员」。
 */
interface ActorChip {
  name: string
  zh: string
  avatar: string
  /** 自定义备注（BRIEF §3）：空串 = 不画那一行。 */
  alias: string
  /** 主位名字：`zh || name`。 */
  primaryName: string
  /** 辅位名字：中文名与原名不同时才取原名，同名为空串。 */
  secondaryName: string
}

/**
 * 主位 / 辅位的判据在 `composables/actorName.ts`（与 `ActorRow.vue`、`ActorsView.vue` 同一份）：
 * 主位 = `zh || name`；辅位 = `zh` 非空且与原名不同时才取原名，否则为空串 ——
 * 汉字艺名（如「河北彩花」）的原名与中文名相同时绝不重复画第二行。
 */
function displayNames(name: string, zh: string): { primaryName: string; secondaryName: string } {
  const names = splitActorName(name, zh)
  return { primaryName: names.primary, secondaryName: names.secondary }
}

const actorChips = computed<ActorChip[]>(() => {
  if (actors.value.length) {
    return actors.value.map(item => {
      const name = String(item?.name || '')
      const zh = String(item?.zh || '')
      return {
        name,
        zh,
        avatar: String(item?.avatar || ''),
        alias: aliasOf(name),
        ...displayNames(name, zh),
      }
    })
  }
  const single = String(movie.value.actor || '')
  if (single) {
    return [{
      name: single,
      zh: '',
      avatar: String(movie.value.actor_avatar || ''),
      alias: aliasOf(single),
      ...displayNames(single, ''),
    }]
  }
  return []
})

/**
 * 详情页的主演员（老 `mv.actor`）：详情载荷缺失时退到演员行第一位的原名。
 * `faved` 与 `toggleFav()` 都以它为准，两处判定不会漂到不同的名字上。
 */
const primaryActor = computed(() =>
  String(movie.value.actor || actorChips.value[0]?.name || ''),
)

/** 「☆ 收藏该演员」那颗按钮的当前态：老 `faved = mv.actor ? !!findFav(mv.actor) : false`。 */
const faved = computed(() => (primaryActor.value ? !!findFav(primaryActor.value) : false))

/**
 * 演员自定义备注（BRIEF §3 的冻结接口）：`props.store.aliases.value[name]`。
 *
 * 为什么包成函数而不是在模板里直接写 `store.aliases.value[...]`：
 * ① 取法集中在一处，将来改口径（比如回落到中文名）只动这里；
 * ② 模板里裸取 ref 在字段缺失时是硬报错（`aliases` 未定义 → 渲染直接炸），
 *    这里保留运行时判空 —— 真机与工装的装配顺序不完全一致，断言只做编译期的事。
 */
function aliasOf(name: string): string {
  const key = String(name || '')
  if (!key) return ''
  return String(props.store?.aliases?.value?.[key] || '')
}

// ---------- 抽屉滚动（老 `detailTopIfFresh`） ----------
// `scrollTopIfFresh()` 与它依赖的 `scrollHostOf()` 定义在 `bodyEl` 旁边（见上），
// 不在这里重复定义 —— 曾经留下过一份旧的单容器版本，两块一起看会误判成"改好了"。

/** 拿封面地址：直连 → 后端真源 `thumb` → data-URI 兜底（老实现直接 `onerror` 上兜底图）。 */
const coverSrc = ref('')
function syncCover(): void {
  coverSrc.value = String(movie.value.cover || movie.value.thumb || '')
}

/**
 * Hero 氛围层的样式：把当前封面地址写进 `--avh-hero-bg`。
 *
 * 底层由 `.avh-hero::before` 以 `filter: blur(36px) saturate(130%)`、`opacity: 0.14` 铺开，
 * 其上再叠一层向 `rgb(var(--v-theme-surface))` 过渡的渐变，因此深浅主题下都不会压住正文对比度。
 * 取不到封面时不设置该变量，底层不绘制，仅保留渐变提供的柔和底色。
 */
function heroStyle(): Record<string, string> | undefined {
  const raw = String(coverSrc.value || '')
  if (!raw) return undefined
  return { '--avh-hero-bg': `url('${cssUrl(raw)}')` }
}

function onCoverError(): void {
  const thumb = String(movie.value.thumb || '')
  if (thumb && coverSrc.value !== thumb) {
    coverSrc.value = thumb
    return
  }
  if (coverSrc.value !== IMG_FALLBACK) coverSrc.value = IMG_FALLBACK
}

// ---------- 取详情（老 `paintDetail` 的那次 apiGet） ----------

/**
 * 抓详情（老 `paintDetail` 里 `apiGet('/detail', {number, id})`）。
 *
 * 老实现每次 `paintDetail` 都会在"没有缓存条目"时发一次请求；这里用 `fetching` 合并并发，
 * 并在请求回来后**再调一次** `paintDetail`（本实现里就是缓存写入 + 响应式重绘）。
 */
async function fetchDetail(force = false): Promise<void> {
  const number = activeNumber.value
  const key = number.trim().toUpperCase()
  if (!key || fetchingNumbers.has(key)) return
  fetchingNumbers.add(key)
  const prior = cachedDetail(number)
  const targetId = lastNumber.trim().toUpperCase() === key ? lastId.value : ''
  try {
    const res = await fetchDetailRaw(number, targetId, force)
    if (!force && cachedDetail(number) !== prior) return
    if (!res.ok) {
      putDetailError(number, res.message || '抓取失败，请稍后重试')
      t.warning('详情抓取失败')
      t.info(res.message || '抓取失败，请稍后重试')
      return
    }
    putDetail(number, res.data)
  } finally {
    fetchingNumbers.delete(key)
    void nextTick(() => scrollTopIfFresh())
  }
}

/**
 * 一次详情请求（老 `apiGet` 的 `{ok, data|message}` 归一）。
 *
 * 用"抛错的 raw 请求"是为了拿到后端的 `message` 原文：业务失败（`success:false`）与
 * 传输失败（HTTP 5xx / 网络）都折成同一句，与老 `apiGet` 的两条文案一致。
 */
async function fetchDetailRaw(
  number: string,
  id: string,
  force = false,
): Promise<{ ok: true; data: Record<string, any> } | { ok: false; message: string }> {
  const api = props.api
  if (!api || typeof api.get !== 'function') return { ok: false, message: '宿主请求器不可用' }
  // 老 `apiUrl()` 会把空值参数丢掉，所以 id 为空时不带这一段。
  const params: Record<string, string> = { number }
  if (id) params.id = id
  if (force) params.force = '1'
  try {
    const raw: any = await api.get('plugin/detail', { params })
    const payload = raw && typeof raw === 'object' && 'data' in raw ? raw.data : raw
    if (payload && typeof payload === 'object' && payload.success === false) {
      return { ok: false, message: String(payload.message || payload.detail || '抓取失败，请稍后重试') }
    }
    return { ok: true, data: (payload as Record<string, any>) || {} }
  } catch (err: any) {
    const status = Number(err?.response?.status || err?.status || 0)
    if (status) return { ok: false, message: `请求失败（HTTP ${status}）` }
    const payload = err?.payload || err?.response?.data
    const message = String(payload?.message || payload?.detail || err?.message || '')
    return { ok: false, message: message ? `网络请求失败：${message}` : '网络请求失败' }
  }
}

/**
 * 写 `CURSOR`（老 `openMovie` 的第二步）：换片才清 id，带上 id 就记下来。
 *
 * **命名注意**：这个函数**不能**叫 `open` —— 本组件有一个同名 prop（`open` = 抽屉开着没有），
 * `setup()` 的返回值覆盖了同名 prop 的模板解引用，模板里 `:model-value="open"` 会拿到这个函数
 * （函数恒真），于是抽屉一挂载就滑出来、遮罩挡住整页。踩过一次，别再改回去。
 */
function syncCursor(number: string, id = ''): void {
  const numValue = String(number || '').trim()
  if (!numValue) return
  if (lastNumber.trim().toUpperCase() !== numValue.toUpperCase()) {
    lastId.value = ''
    lastNumber = numValue
  }
  if (id) lastId.value = String(id)
}

/**
 * 老 `openMovie` 里那句 `detailFresh = number`：标记「刚打开」。
 *
 * 单独暴露给壳调用（`open()` 之后调一次），而不是塞进 `watch` 里 —— watch 在组件内部
 * 状态变化时也会触发，而"刚打开"只该由**用户点开抽屉**这一个动作决定：
 * 同一个番号重开（关掉再点同一张卡）也要滚回顶部，同一个番号的重绘（长图回填 /
 * 重新抓取）则不许动用户的滚动位置。
 *
 * 「✅ 已提交」的复位**不在这里做**：抽屉组件跨番号复用，0.9.6 前这两处状态
 * （`acquired` / `dlState`）是"当前番号"的裸值，换个番号就串到别的片上（下完 B 片，
 * 再开 A 片，A 片的按钮也写着「已提交」）。现在按番号记（见 `submitted` / `dlState`）。
 */
function focusFresh(): void {
  freshNumber = activeNumber.value
  void nextTick(() => scrollTopIfFresh())
}

// ---------- 磁力：复制 / 下载（老 `magnetListHtml` + `dlMagnet`） ----------

/** `magnet:?xt=urn:btih:<hash>`（老实现同一条拼法）。 */
function magnetUri(hash: string): string {
  return hash ? `magnet:?xt=urn:btih:${hash}` : ''
}

/**
 * 哪些番号**本页会话里**已经提交过下载（「✅ 已提交」按钮态）。
 *
 * 必须按番号记、不能用一个布尔：抽屉是跨番号复用的（关掉换一部只是换 props），
 * 裸布尔会把 B 片的下单结果算到 A 片头上。同一部片重开保持「✅ 已提交」，
 * 换一部就回到「⬇ 下载该影片」—— 这是本按钮原来的口径。
 */
const receipts = ref<Record<string, { status: string; id?: string; queueId?: string }>>({})
/** 当前番号的「✅ 已提交」态（老实现那句 "同一部重开则保持已提交态"）。 */
const downloadStep = computed(() => {
  const key = normKey(num.value)
  const record = receipts.value[key]
  const matches = props.store.tasks.value.filter(t => key && normKey(t.number) === key)
  const wait = matches.find(t => t.state === 'await' && t.id === record?.id)
    || matches.find(t => t.state === 'await')
  const queue = props.store.queue.value.filter(q => key && normKey(q.number) === key && !['failed', 'canceled', 'done'].includes(q.state || ''))
  const row = queue.find(q => q.id && q.id === record?.queueId)
    || queue.find(q => q.taskId && q.taskId === record?.id)
    || (!record?.queueId ? queue[0] : undefined)
  const check = { label: '核对下载状态', page: 'verify', id: '' }
  if (wait?.receipt === 'unknown' || (wait?.id && props.store.unverified.value[wait.id])) {
    return { ...check, id: String(wait.id) }
  }
  if (row?.id) return { label: '查看下载进度', page: 'downloads', id: row.id }
  if (wait?.id) return { label: wait.cands?.length ? '继续选种' : '查看待确认任务', page: 'tasks', id: String(wait.id) }
  if (record?.status === 'unknown' || record?.status === 'syncing') return check
  if (record?.status === 'queued') return { label: '查看下载历史', page: 'history', id: key }
  return { label: props.store.rule.value.trigger === 'auto' ? '按规则下载' : '搜索并选种', page: '', id: '' }
})

async function followDownload(): Promise<void> {
  const { page, id } = downloadStep.value
  if (!page) return ptSearch()
  if (page !== 'verify') {
    props.store.destination.value = { page, id }
    return
  }
  const key = normKey(num.value)
  ptSearching.value = true
  try {
    const ok = await props.store.refreshTasks(false)
    if (!ok || key !== normKey(num.value)) {
      if (!ok) pushBottomToast('warning', '队列读取失败，请稍后再核对')
      return
    }
    const result = downloadStep.value
    if (result.page === 'verify') {
      pushBottomToast('warning', '尚未确认结果，请核对下载器。此次没有重新提交。')
      if (id) props.store.destination.value = { page: 'tasks', id }
    } else if (result.page) props.store.destination.value = { page: result.page, id: result.id }
  } finally { ptSearching.value = false }
}

/** 键：`<番号>#<hash>` —— 同一颗磁力按钮的状态也只属于自己那一部片。 */
function dlKey(hash: string): string {
  return `${activeNumber.value}#${hash}`
}

/** 每条磁力按钮的当前文案（老实现直接改 `btn.textContent`）。 */
const dlState = ref<Record<string, 'idle' | 'busy' | 'done'>>({})
/** 正在提交的 hash；`idle` 之外的按钮禁用（老实现 `disabled = true`）。 */
function dlBusy(hash: string): boolean {
  return (dlState.value[dlKey(hash)] || 'idle') !== 'idle'
}
function dlLabel(hash: string): string {
  const state = dlState.value[dlKey(hash)] || 'idle'
  if (state === 'busy') return '⏳ 提交中…'
  if (state === 'done') return '✅ 已提交'
  return '⬇ 下载'
}

// ---------- 复制（番号 / 磁力链接） ----------

/** 复制成功后「✓ 已复制」的保持时长（毫秒）。 */
const COPY_HINT_MS = 1600

/** 已复制成功的目标键集合（番号用 `num:<番号>`，磁力用 `<番号>#<hash>`）。 */
const copied = ref<Set<string>>(new Set())
/** 每个目标的复位定时器，卸载时统一清除。 */
const copyTimers = new Map<string, number>()

onBeforeUnmount(() => {
  copyTimers.forEach(timer => window.clearTimeout(timer))
  copyTimers.clear()
})

/** 复制成功的轻提示：按钮文案短暂切换为「✓ 已复制」，到时自动复原。 */
function markCopied(key: string): void {
  copied.value = new Set([...copied.value, key])
  const prev = copyTimers.get(key)
  if (prev) window.clearTimeout(prev)
  copyTimers.set(key, window.setTimeout(() => {
    copyTimers.delete(key)
    const next = new Set(copied.value)
    next.delete(key)
    copied.value = next
  }, COPY_HINT_MS))
}

/**
 * 写入剪贴板。
 *
 * 优先 `navigator.clipboard.writeText`；该接口只在安全上下文（HTTPS 或 localhost）可用，
 * 通过内网地址以 HTTP 访问 NAS 时它不存在或调用被拒，因此回退到隐藏 `textarea` 与
 * `document.execCommand('copy')`。两条路径都失败时返回 `false`，由调用方给出提示。
 */
async function writeClipboard(text: string): Promise<boolean> {
  const value = String(text || '')
  if (!value) return false
  const clipboard = typeof navigator === 'undefined' ? null : navigator.clipboard
  if (clipboard && typeof clipboard.writeText === 'function') {
    try {
      await clipboard.writeText(value)
      return true
    } catch {
      // 权限被拒或非安全上下文：继续走下面的回退路径
    }
  }
  if (typeof document === 'undefined') return false
  const area = document.createElement('textarea')
  area.value = value
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.top = '0'
  area.style.left = '-9999px'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  area.setSelectionRange(0, value.length)
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  document.body.removeChild(area)
  return ok
}

/** 番号复制键（与磁力的 `<番号>#<hash>` 区分开）。 */
function numberCopyKey(number: string): string {
  return `num:${number}`
}

/** 番号是否处于「已复制」态。 */
const numberCopied = computed(() => !!num.value && copied.value.has(numberCopyKey(num.value)))

/** 复制番号：成功后给一句轻提示，图标短暂切换为对勾。 */
async function copyNumber(): Promise<void> {
  const value = num.value
  if (!value) return
  const ok = await writeClipboard(value)
  if (!ok) {
    t.warning('复制失败')
    t.info('请手动选中番号后复制')
    return
  }
  markCopied(numberCopyKey(value))
  t.info(`已复制番号 ${value}`)
}

/** 完整磁力链接：`magnet:?xt=urn:btih:<hash>&dn=<种子名>`（`dn` 缺失时不带该参数）。 */
function magnetFullUri(magnet: any): string {
  const hash = String(magnet?.hash || '')
  if (!hash) return ''
  const base = `magnet:?xt=urn:btih:${hash}`
  const name = String(magnet?.name || '')
  return name ? `${base}&dn=${encodeURIComponent(name)}` : base
}

/** 磁力复制按钮的文案：复制成功后短暂显示「✓ 已复制」。 */
function magnetCopyLabel(hash: string): string {
  return copied.value.has(dlKey(hash)) ? '✓ 已复制' : '复制'
}

/**
 * 复制一条磁力的完整链接。
 *
 * 远程访问 NAS 时浏览器点击 `magnet:` 只会唤起本机已安装的下载软件，
 * 无法把链接粘贴到其他下载工具，因此需要一段可复制的文本。
 */
async function copyMagnet(magnet: any): Promise<void> {
  const hash = String(magnet?.hash || '')
  const link = magnetFullUri(magnet)
  if (!hash || !link) return
  const ok = await writeClipboard(link)
  if (!ok) {
    t.warning('复制失败')
    t.info('请手动复制磁力地址')
    return
  }
  markCopied(dlKey(hash))
  t.info('已复制磁力链接')
}

// ---------- 磁力筛选与排序（纯前端派生，不改动缓存数据） ----------

type MagnetFilter = 'all' | 'cnsub' | 'hd'
type MagnetSort = 'default' | 'size'

/** 筛选胶囊：全部 / 只看中字 / 只看高清。 */
const MAGNET_FILTERS: Array<{ key: MagnetFilter; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'cnsub', label: '只看中字' },
  { key: 'hd', label: '只看高清' },
]

/** 排序胶囊：默认排序 / 文件大小降序。 */
const MAGNET_SORTS: Array<{ key: MagnetSort; label: string }> = [
  { key: 'default', label: '默认排序' },
  { key: 'size', label: '文件大小降序' },
]

const magnetFilter = ref<MagnetFilter>('all')
const magnetSort = ref<MagnetSort>('default')

/** 磁力条数超过该值时显示筛选与排序胶囊。 */
const MAGNET_FILTER_MIN = 3

/** 解析后端给的可读文件大小（如 `1.4GB`）；取不到时返回 -1，排序时排在最后。 */
function magnetBytes(magnet: any): number {
  const raw = String(magnet?.size || '').trim()
  if (!raw) return -1
  const hit = raw.match(/([\d.]+)\s*(TB|GB|MB|KB|B)\b/i)
  if (!hit) return -1
  const value = Number(hit[1])
  if (!Number.isFinite(value)) return -1
  const unit = hit[2].toUpperCase()
  const scale: Record<string, number> = {
    B: 1,
    KB: 1024,
    MB: 1024 ** 2,
    GB: 1024 ** 3,
    TB: 1024 ** 4,
  }
  return value * (scale[unit] || 1)
}

/** 是否显示筛选与排序胶囊（磁力条数 > 3）。 */
const magnetFilterable = computed(() => magnets.value.length > MAGNET_FILTER_MIN)

/**
 * 展示用的磁力列表：`magnets` 的派生副本。
 *
 * - 条数不超过 3 时直接返回原顺序（此时胶囊不显示，筛选条件也不参与）；
 * - 排序只在副本上执行，原始缓存数组不动（详情缓存与后端缓存都不受影响）。
 */
const visibleMagnets = computed<any[]>(() => {
  const list = magnets.value.slice()
  if (!magnetFilterable.value) return list
  const filter = magnetFilter.value
  const filtered = filter === 'all'
    ? list
    : list.filter(item => (filter === 'cnsub' ? !!item?.cnsub : !!item?.hd))
  if (magnetSort.value === 'size') {
    return filtered.sort((left, right) => magnetBytes(right) - magnetBytes(left))
  }
  return filtered
})

/** 含中字且高清的条目：左侧加柔和绿色竖线高亮。 */
function magnetBest(magnet: any): boolean {
  return !!magnet?.cnsub && !!magnet?.hd
}

/**
 * 老 `dlMagnet(number, hash, name, btn)`：直接把磁力推给下载器，
 * 不用先复制再粘到下载器里（保存路径/分类/下载器取全局规则）。
 *
 * 软确认（影片记忆 §5.3）：不在库、但曾下载 / 有影片记忆时先过宿主确认框，取消则什么都不做。
 */
async function downloadMagnet(magnet: any): Promise<void> {
  const hash = String(magnet?.hash || '')
  if (!hash) return
  const key = dlKey(hash)
  const current = dlState.value[key] || 'idle'
  if (current !== 'idle') return
  if (!(await guardDuplicateDownload())) return
  if (key !== dlKey(hash) || dlBusy(hash)) return
  const name = String(magnet?.name || '')
  dlState.value = { ...dlState.value, [key]: 'busy' }
  const res = await props.store.downloadMagnet(hash, name, activeNumber.value)
  if (!res.ok) {
    dlState.value = { ...dlState.value, [key]: 'idle' }
    t.warning(res.message || '请检查下载器配置')
    return
  }
  // 老实现成功后按钮停在「✅ 已提交」，不复位。
  dlState.value = { ...dlState.value, [key]: 'done' }
  t.success(res.message || '已提交下载')
  emit('refreshSide')
}

// ---------- PT 站点现货（方案 §4.2） ----------

/**
 * 当前番号的现货快照：由「PT 广场」点卡片时登记（`ptSquareCache.rememberSquare`）。
 *
 * 抽屉自己不请求站点：这个区块的用途是"在详情页挑具体资源"，数据在打开抽屉之前
 * 已随卡片聚合完成；没有登记过就整块不渲染。
 */
const spot = computed(() => {
  const number = num.value
  if (!number) return null
  /* 番号可能带或不带连字符（`SNIS-896` / `SNIS896`）：两种写法都查一次 */
  return squareOf(number) || squareOf(number.replace(/[-\s]/g, ''))
})
const spotTorrents = computed<PtTorrent[]>(() => spot.value?.torrents || [])

/** 库内信息：详情载荷优先，快照兜底（部分路径下的详情载荷不带 `lib`）。 */
const spotLib = computed(() => movie.value.lib || spot.value?.lib || null)

/** 库内版本摘要：`movie.lib.versionSummary` 优先，其次用快照里的版本串。 */
const libVersion = computed(() => {
  const direct = String(movie.value.lib?.versionSummary || '')
  if (direct) return direct
  return String(spot.value?.versionSummary || '')
})

/**
 * 库内入口该写哪家媒体服务器。
 *
 * 判据是后端给的跳转地址形态（`emby.py` 的 `_web_url()`）：Jellyfin 用 `#!/details?id=`，
 * Emby 用 `#!/item?id=`。认不出就按 Emby 写（存量行为不变）。
 */
const libServerName = computed(() =>
  String(movie.value.lib?.url || '').includes('/details?id=') ? 'Jellyfin' : 'Emby',
)

function spotLabel(token: string): string {
  const state = ptDownloadState(token)
  if (state === 'busy') return '提交中'
  if (state === 'done') return '✓ 已提交'
  return '下载此版本'
}

function spotSeeders(torrent: PtTorrent): string {
  const value = torrent.seeders
  return value === null || value === undefined ? '—' : String(value)
}

/** 提交一条现货下载：已入库时带上洗版方式，未入库时不带。 */
async function downloadSpot(torrent: PtTorrent): Promise<void> {
  const token = String(torrent?.token || '')
  const number = activeNumber.value
  if (!token || ptDownloadState(token)) return
  // 软确认（影片记忆 §5.3）：不在库但曾下载 / 有记忆时先弹确认框；在库洗版由 guard 自动放行
  if (!(await guardDuplicateDownload())) return
  if (activeNumber.value !== number || ptDownloadState(token)) return
  const mode = spotLib.value ? 'merge' : ''
  const res = await submitPtDownload(props.api, token, mode)
  pushBottomToast(res.ok ? 'success' : 'warning', `${number} · ${res.message}`)
  if (res.ok) emit('refreshSide')
}

// ---------- 影片记忆（看过 / 曾拥有 / 不收藏，设计 §5.2 / §5.3） ----------

/**
 * 就地覆盖：`POST` / `DELETE /memory` 之后不重拉详情，直接把返回的 `seen` 记在这里。
 * 值为 `null` 表示「已忘掉记录」—— 此时详情载荷里老的 `downloaded: true` 也要一并按没有处理，
 * 否则徽标会立刻弹回「✔曾下载」。换一部片 key 不同，互不影响。
 */
const memoryOverride = createMemoryOverride()

/**
 * 覆盖表的查询号：`num`（详情载荷的番号）与 `activeNumber`（打开抽屉时传的番号）可能是
 * 同一个番号的两种写法，统一走 `normKey` 归一 —— 以前写用 `num`、读用 `activeNumber`，
 * 写法不同就永远读不到刚写进去的那条（FND-013）。`num` 已自带 `movie.number || activeNumber` 的兜底。
 */
const seenKey = computed(() => memoryOverride.keyOf(num.value || activeNumber.value))

/** 当前片的 `seen`：就地覆盖优先，其次详情载荷。 */
const currentSeen = computed<SeenInfo | null | undefined>(() => {
  if (!seenKey.value) return movie.value.seen as SeenInfo | undefined
  const overridden = memoryOverride.get(seenKey.value)
  if (overridden !== undefined) return overridden
  return movie.value.seen as SeenInfo | undefined
})

/** 「已忘掉」：覆盖键存在且值为 `null`。 */
const memoryForgotten = computed(() => !!seenKey.value && memoryOverride.isForgotten(seenKey.value))

/** 顶部信息条与徽标：在库不画；文案 / 语义色 / 悬停详情由 `filmMemory.seenBadge()` 给。 */
const memoryBadge = computed(() => seenBadge({
  lib: movie.value.lib,
  downloaded: memoryForgotten.value ? false : !!movie.value.downloaded,
  downloading: !!movie.value.downloading,
  seen: memoryForgotten.value ? null : currentSeen.value,
}))

/** 信息条正文：`2026-10-11 曾下载 · 1080P · 中字 · 备注：剧情一般`（有覆盖时用覆盖的，否则用载荷）。 */
const memoryText = computed(() => seenTooltip(memoryForgotten.value ? null : currentSeen.value)
  || (memoryBadge.value?.tooltip ?? ''))

/** 是否已标不收藏（按钮文案据此切换）。 */
const markedDiscarded = computed(() => !memoryForgotten.value && currentSeen.value?.status === 'discarded')

/** 标记 / 忘掉 在飞。 */
const memoryBusy = ref(false)
/** 备注小弹窗的开合。 */
const memoryDialog = ref(false)

/** 备注弹窗压在最上层：这一次 Esc 只关它，详情抽屉留着（FND-006）。 */
useEscLayer(() => memoryDialog.value, () => {
  memoryDialog.value = false
  return 'consume'
})
/** 备注草稿。 */
const memoryNote = ref('')

/** 端点：`plugin/memory`（`api` 已由壳补好实例 id）。 */
const MEMORY_ENDPOINT = 'plugin/memory'

/** 打开备注弹窗：草稿预填现有备注。 */
function openMemoryDialog(): void {
  if (!num.value) return
  memoryNote.value = String((!memoryForgotten.value && currentSeen.value?.note) || '')
  memoryDialog.value = true
}

/**
 * 备注弹窗里按 Enter：**只存备注，保持条目当前状态**（FND-009）。
 *
 * 以前传 `markedDiscarded ? 'seen' : 'discarded'` —— 按一次 Enter 就把当前状态反转：
 * 「不收藏」的片被改成看过、看过的片被标成不收藏。弹窗里的按钮仍各自明确状态。
 */
function currentMemoryStatus(): 'discarded' | 'seen' {
  if (memoryForgotten.value) return 'seen'
  return currentSeen.value?.status === 'discarded' ? 'discarded' : 'seen'
}

async function saveMemoryNote(): Promise<void> {
  await submitMemory(currentMemoryStatus())
}

/** 输入法组合态的 Enter 守卫：中文备注选词时不再误提交、误改状态。 */
function onMemoryNoteEnter(event: KeyboardEvent): void {
  enterWithoutComposition(event, () => void saveMemoryNote())
}

/**
 * 标记（`POST plugin/memory`）：`status` 为 `discarded`（不收藏）或 `seen`（改回已看过）。
 * 成功后把回执里的 `seen` 写进就地覆盖并弹 toast；失败只弹一句。
 */
async function submitMemory(status: 'discarded' | 'seen'): Promise<void> {
  const number = num.value
  const api = props.api
  if (!number || memoryBusy.value || !api || typeof api.post !== 'function') return
  memoryBusy.value = true
  try {
    const res: Record<string, any> = memoryResponse(await api.post(MEMORY_ENDPOINT, {
      number,
      status,
      note: memoryNote.value,
      title: String(movie.value.title || ''),
      actor: String(movie.value.actor || ''),
      thumb: String(movie.value.thumb || ''),
    }))
    if (res.success === false) {
      pushBottomToast('warning', '标记失败')
      pushBottomToast('info', String(res.message || '请稍后重试'))
      return
    }
    const seen = (res.seen || null) as SeenInfo | null
    memoryOverride.apply(number, seen)
    syncDetailMemory(number, seen)
    memoryDialog.value = false
    pushBottomToast('success', String(res.message || (status === 'discarded' ? '已标记为不收藏' : '已标记为看过')))
    emit('refreshSide')
  } catch (err) {
    pushBottomToast('warning', '标记失败')
    pushBottomToast('info', String((err as any)?.message || '请稍后重试'))
  } finally {
    memoryBusy.value = false
  }
}

/**
 * 标记 / 忘掉成功后，把结果**同步进详情缓存**（`detailCache` 里该片 `movie.seen` / `downloaded`）与
 * 榜单缓存（`rankCache` 里的同号卡片）：抽屉关闭重开、或回榜单时看到的才是新状态，不是旧载荷。
 * `seen=null` 表示「已忘掉」：删掉 `seen` 并把老的 `downloaded` 一并清掉，否则徽标会弹回「✔曾下载」。
 */
function syncDetailMemory(number: string, seen: SeenInfo | null): void {
  // 真身在 `composables/memorySync.ts`：详情 + 榜单 + PT 广场就地改，历史 / 记忆切栏快照作废
  // （以前这里漏了 PT 广场与历史/记忆缓存，标完不收藏回去还能看到旧徽标 —— FND-013）。
  syncMemoryAcrossCaches(number, seen, props.pluginId)
}

/**
 * 「忘掉记录」：先过宿主确认框，再 `DELETE plugin/memory?key=<番号>&clear_download=1`
 * （顺手把台账那一行也移除）。成功后就地覆盖写 `null`，徽标与信息条当场消失。
 */
async function forgetMemory(): Promise<void> {
  const number = num.value
  const api = props.api
  if (!number || memoryBusy.value || !api || typeof api.delete !== 'function') return
  const ok = await confirm({
    type: 'warn',
    title: '忘掉记录',
    content: `将忘掉「${number}」的影片记忆（看过 / 曾入库 / 不收藏的记录），并同步从下载历史里移除它的记录；不动已下载的文件与 Emby 里的条目。之后这个番号再出现时会重新显得"没经历过"。确认继续？`,
    confirmText: '忘掉记录',
    cancelText: '先留着',
  })
  if (!ok) return
  memoryBusy.value = true
  try {
    const res: Record<string, any> = memoryResponse(await api.delete(MEMORY_ENDPOINT, {
      params: { key: number, clear_download: 1 },
    }))
    if (res.success === false) {
      pushBottomToast('warning', '操作失败')
      pushBottomToast('info', String(res.message || '请稍后重试'))
      return
    }
    memoryOverride.apply(number, null)
    syncDetailMemory(number, null)
    memoryDialog.value = false
    pushBottomToast('success', String(res.message || '已忘掉记录'))
    emit('refreshSide')
  } catch (err) {
    pushBottomToast('warning', '操作失败')
    pushBottomToast('info', String((err as any)?.message || '请稍后重试'))
  } finally {
    memoryBusy.value = false
  }
}

/**
 * 下单前软确认（影片记忆 §5.3）：`!lib && (downloaded || seen)` 时先弹宿主确认框
 * （文案由 `filmMemory.duplicateConfirmMessage()` 生成），用户点「仍要下载」才放行。
 * 洗版（在库）与没有任何经历的番号不弹 —— 这条只拦"可能重复"，不拦正常操作。
 */
async function guardDuplicateDownload(): Promise<boolean> {
  if (!memoryBadge.value || movie.value.lib) return true
  const message = duplicateConfirmMessage(num.value, memoryForgotten.value ? null : currentSeen.value,
    memoryForgotten.value ? false : !!movie.value.downloaded)
  return await confirm({
    type: 'warn',
    title: '可能重复下载',
    content: message || `「${num.value}」曾下载过（文件可能已删除）。要再下一次吗？`,
    confirmText: '仍要下载',
    cancelText: '先不下',
  })
}

// ---------- 详情里的三个动作（老 `bindDetail`） ----------

/**
 * 「⬇ 下载该影片」：一次请求把「搜种 → 判定 → 兜底 → 下载/待确认」走完。
 *
 * 0.6.0 起这颗按钮不再只是"搜一下"（老 `ptSearch(number, actor, thumb, btn)` 只把候选丢进
 * 「任务」页）：后端 `POST /tasks/acquire` 会按全局规则的「命中之后」当场决定 ——
 * 自动下载就直接下单，仅通知或没找到就落一条待确认任务。**提示语与顺序由后端给**
 * （`toasts`：先「PT 站未找到资源」，再按 BT 兜底的结果补一句）。
 *
 * 提示走**插件自带的底部居中提示条**（`playBottomToasts`），不走宿主 toast：
 * 真机产物实测宿主 toast 是 vue-toastification + `position:"bottom-right"`（右下角），
 * 而这两句提示按用户要求要出现在界面中间下方，见 `composables/bottomToast.ts`。
 */
const ptSearching = ref(false)
/**
 * 「⬇ 下载该影片」：提交成功就记下**这一部**的番号（`submitted`），按钮停在「✅ 已提交」；
 * 换一部片自然回到「⬇ 下载该影片」。
 */
async function ptSearch(): Promise<void> {
  const number = num.value
  if (!number || ptSearching.value) return
  if (!(await guardDuplicateDownload())) return
  if (ptSearching.value || num.value !== number) return
  ptSearching.value = true
  try {
    const res = await props.store.acquireMovie(number, {
      actor: String(movie.value.actor || ''),
      thumb: String(movie.value.thumb || ''),
    })
    if (!res.ok) {
      if (res.kind === 'unknown') receipts.value[normKey(number)] = { status: 'unknown' }
      pushBottomToast('warning', res.kind === 'unknown' ? '未收到回执，请先核对下载状态' : res.message || '抓取失败，请稍后重试')
      return
    }
    const payload: any = res.data || {}
    playBottomToasts(payload.toasts)
    receipts.value[normKey(number)] = {
      status: payload.receipt || (payload.outcome === 'downloaded' ? 'queued' : 'pending'),
      id: payload.task?.id, queueId: payload.queueId,
    }
    emit('refreshSide')
  } finally {
    ptSearching.value = false
  }
}

/**
 * 「📌 订阅这个番号」：老 `subscribeNumber(number)`。
 *
 * 0.9.1 起与任务页那颗「转到订阅并自动搜索」走**同一条链**（`store.subscribeAndSearch`）：
 * 建订阅之后立刻只检查这一条，而不是等下一次 cron。理由与任务页那边一样 ——
 * 用户点订阅的意思就是"帮我盯着，现在也去找一下"；只建订阅不下单，他会以为没生效。
 * 三档提示（成功 / 被限流 / 检查没跑成）也照那边的口径，别两处各说各话。
 */
const subscribing = ref(false)
async function subscribeNumber(): Promise<void> {
  const number = num.value
  if (!number || subscribing.value) return
  subscribing.value = true
  try {
    t.info(`正在订阅 ${number} 并立刻搜索…`)
    const res = await props.store.subscribeAndSearch(number)
    if (res.kind === 'busy') return
    if (!res.ok) {
      t.warning('订阅失败')
      t.info(res.message || '请稍后重试')
      return
    }
    if (res.kind === 'limited') {
      t.warning('订阅已创建')
      t.info(res.message || `${number} · 这次检查被限流，等下一次订阅检查`)
    } else if (res.kind === 'partial') {
      t.warning('订阅已创建')
      t.info(res.message || `${number} · 但这次检查没跑成`)
    } else {
      t.success('订阅已创建并检查完成')
      t.info(number)
    }
    emit('refreshSide')
  } finally {
    subscribing.value = false
  }
}

/** 「☆ 收藏该演员 / ★ 已收藏」：老 `toggleFav(mv.actor, mv.actor_avatar || '')`。 */
const favBusy = ref(false)
async function toggleFav(): Promise<void> {
  const actor = primaryActor.value
  if (!actor || favBusy.value) return
  favBusy.value = true
  try {
    if (findFav(actor)) {
      const res = await props.store.delFav(actor)
      if (!res.ok) {
        t.warning('取消收藏失败')
        t.info(res.message || '请稍后重试')
        return
      }
      t.warning('已取消收藏')
      t.info(actor)
      emit('refreshSide')
      return
    }
    // 中文名与 `faved` 同源：从演员行里同名的那一条读取 `zh`，不得传空串 ——
    // 后端按 `ON CONFLICT(name) DO UPDATE SET zh=excluded.zh` 落库，空串会覆盖已有中文名。
    const res = await props.store.addFav(
      actor,
      actorChips.value.find(item => item.name === actor)?.zh || '',
      String(movie.value.actor_avatar || (actorChips.value[0] && actorChips.value[0].avatar) || ''),
    )
    if (!res.ok) {
      t.warning('收藏失败')
      t.info(res.message || '请稍后重试')
      return
    }
    t.success('已收藏')
    t.info(`${actor} 会出现在「我的演员」里`)
    emit('refreshSide')
  } finally {
    favBusy.value = false
  }
}

// ---------- 预览图 / 灯箱（老 `bindDetail` 的 `.shots [data-lb]`） ----------

/**
 * 预览图的并发队列（1.1.7）。
 *
 * 详情一到就整批排队预载（**不是滚到视口才加载**）。为什么不靠浏览器自己排：11 张预览图 +
 * 封面 + 演员头像 + 长图在 HTTP/2 下会同时开火，而后端 `/img` 的全局回源槽只有 8 个、满槽直接
 * `429`（不排队等），图床 `tp.mllsh.com` 的 TLS 握手又是高比例瞬断 —— 越挤越断。
 * 3 并发把总并发压在 5~6，同时不堵 HTTP/1.1 的 6 连接池（否则 `/detail`、`/longimage`
 * 和后续翻页都会被图片挤在后面）。
 */
const shotQueue = createImageQueue(PREVIEW_CONCURRENCY)
/** 每张预览图是否已获得槽位（`true` 才把 `<Thumb :defer>` 放开）。 */
const shotAllowed = ref<boolean[]>([])
/** 每张预览图的外部重试信号（灯箱成功回流时 +1，让它立刻重挂一次秒出图）。 */
const shotNonce = ref<number[]>([])
/** 本轮已经归还过槽位的下标：防同一张重复 `release()` 把并发上限意外抬高。 */
let shotReleased = new Set<number>()

/** 重排预览图队列：换片 / 详情到位 / 重开抽屉都走这里。 */
function scheduleShots(): void {
  shotQueue.cancelAll()
  shotReleased = new Set<number>()
  const list = previews.value.map(item => String(item || ''))
  shotAllowed.value = list.map(() => false)
  shotNonce.value = list.map((_, index) => shotNonce.value[index] || 0)
  list.forEach((raw, index) => {
    if (raw && shotQueue.isWarm(raw)) {
      shotAllowed.value[index] = true // 本会话已加载成功过：直接放行，重开同一部片瞬间全亮
      return
    }
    shotQueue.enqueue(() => {
      if (index < shotAllowed.value.length) shotAllowed.value[index] = true
    })
  })
}

/** 这一张进终态：归还槽位（同一下标只算一次）；成功过的地址记进「本会话已热」。 */
function releaseShot(index: number): void {
  if (shotReleased.has(index)) return
  shotReleased.add(index)
  shotQueue.release()
}

function onShotLoaded(index: number): void {
  const raw = String(previews.value[index] || '')
  if (raw) shotQueue.markWarm(raw)
  releaseShot(index)
}

function onShotFailed(index: number): void {
  releaseShot(index)
}

/**
 * 灯箱出图了 → 网格里同地址的缩略图立刻重挂一次（不再从第 1 次退避开始）。
 *
 * 这是「状态脱钩」的修补：1.1.6 里灯箱与网格各挂一个 `<img>`、互不知情，于是灯箱能看的大图
 * 在网格里仍然是「预览图」占位，直到关掉抽屉重开才可能恢复。重挂**不改 URL**，所以灯箱刚写进
 * 浏览器缓存（`max-age=86400`）的那份字节会直接命中。
 */
function onLightboxLoaded(src: string): void {
  const raw = String(src || '')
  if (!raw) return
  shotQueue.markWarm(raw)
  const index = previews.value.findIndex(item => String(item || '') === raw)
  if (index < 0) return
  const next = shotNonce.value.slice()
  next[index] = (next[index] || 0) + 1
  shotNonce.value = next
}

/** 预览图列表变了（新详情到位 / 换片 / 清空）就重排队列。 */
watch(previews, () => scheduleShots(), { immediate: true })

/** 抽屉关掉就不再往外拉图：立即作废在途与排队的那一代。 */
watch(
  () => props.open,
  isOpen => {
    if (!isOpen) shotQueue.cancelAll()
  },
)

onBeforeUnmount(() => shotQueue.cancelAll())

/**
 * 点第 i 张预览图：老 `openLb(imgs, i + (mv.cover ? 1 : 0))`。
 * 灯箱列表 = 封面 + 预览图，所以有封面时下标要整体后移一位。
 */
function openShot(index: number): void {
  const offset = movie.value.cover ? 1 : 0
  lightbox.value?.openAt(lightboxImages.value, index + offset)
}

/** 点封面：`openLb(imgs, 0)`（老 `detailHtml` 里封面的 `onclick`）。 */
function openCover(): void {
  lightbox.value?.openAt(lightboxImages.value, 0)
}

// ---------- 长缩略图（老 `loadLong` / `paintLong` / `longFail`） ----------

/** 当前番号的长图状态（老 `LONG_STATE[number]`；按插件实例隔离，FND-012）。 */
const long = computed(() => longStateOf(activeNumber.value))
/** 已画出来的长图地址（`null` = 还在解析/加载）。 */
const longSrc = ref('')
/** 长图直连失败、已切到插件代理。 */
const longUseProxy = ref(false)
/** `null` = 还没失败；字符串 = 给 `longFail` 的正文。 */
const longError = ref<string | null>(null)

/**
 * 「当前这一次加载还在飞」＋它的令牌。
 *
 * 为什么要令牌：换片/重抓时我们会把 `longSrc` 清空、地址换新，但**旧那次请求的回调还在**。
 * 不认令牌的话，旧图的 load/error 会落到新一部片上（典型症状：切到 B 片后 A 片的失败
 * 把 B 片打成失败态）。令牌只增不减，回调只认自己那一次。
 *
 * 为什么要有这个标志：`longSrc` 只在 `paintLong()` 里被设上，而 `paintLong()` 是
 * **在 `new Image()` 预载成功之后**才调的（见下），所以 `longSrc` 非空 = 图上已经有像素。
 * 模板因此可以放心用 `v-if="longSrc"` 画 `<img>`，不必再猜"设了 src 但还没 load"。
 */
const longLoading = ref(false)
let longLoadId = 0

/**
 * load 成功后才写进 DOM 的固有尺寸（`<img width height>`）。
 *
 * 为什么不用 `naturalWidth` 直接读：模板里不能读 DOM，而这里本来就是 onload 回调，
 * 天然拿得到。写上这两个属性有实际作用 —— 长图高达 5817px，浏览器在 load 之后要重排
 * 整篇内容；显式尺寸让这一帧之后**布局不再依赖"图片解码进度"**，也就不会出现
 * "load 已经触发、盒子却还是 0 高"的中间态。
 */
const longNaturalW = ref(0)
const longNaturalH = ref(0)

/** 长图探针的「同一拍去重」闸（两个 watch 都会调 `loadLong`，FND-013）。 */
const longProbe = createLongProbeGate()

/** 最近一次失败时尝试过的地址（失败态里那行可复制的原链；以前 `longFail` 清空了 `longSrc`，模板那行成了死代码）。 */
const longFailedUrl = ref('')

/** 清掉"这一次加载"的全部状态（换片 / 重抓 / 地址变化时调）。 */
function resetLongLoad(): void {
  longLoadId++
  longLoading.value = false
  longError.value = null
  longSrc.value = ''
  longUseProxy.value = false
  longNaturalW.value = 0
  longNaturalH.value = 0
  longFailedUrl.value = ''
  longProbe.reset()
}

/**
 * 插件图片代理地址（老 `apiUrl('/img', {url})`）。
 *
 * 抽成函数是因为**两条链都要用同一个拼法**：① 渲染时的回落（`longSrcAttr`）；
 * ② `paintLong()` 预载时的代理那一跳。各写一份迟早会漂（2026-10-14 实测就吃过：
 * 预载的回落那一跳用的是**直连地址**，于是直连失败 → 回落 → 又直连 → 无限重试，
 * 6 秒打出 4443 条 403，界面上永远停在「⏳ 正在加载长缩略图…」）。
 *
 * 优先用 `longSrc`（本次真正要画的地址），它为空时才退回 `longState` 里的地址 ——
 * 这样"预载用的地址"与"渲染用的地址"始终是同一个。
 */
function proxySrcOf(raw: unknown): string {
  const url = String(raw || '')
  if (!url || !props.pluginId) return ''
  return `/api/v1/plugin/${props.pluginId}/img?url=${encodeURIComponent(url)}`
}

const longProxySrc = computed(() => proxySrcOf(String(longSrc.value || long.value?.url || '')))

const longSrcAttr = computed(() => (longUseProxy.value ? longProxySrc.value : longSrc.value))

/**
 * 每次换地址都换一个**新的** `<img>` 元素（`:key` 抖动）。
 *
 * 为什么必须这样：老 `paintLong()` 每次都 `new Image()`，直连失败后把 `im.src` 改成
 * `/img` 代理地址、再挂上去；而模板里复用同一个 `<img>` 时，Vue 打补丁会对比新旧 `src`，
 * **同一个地址不会重新写 DOM** → 那次失败不再触发 `error`，回落链就断在第一跳
 * （实测症状：直连失败后卡在"已切代理"但既不报错也不出失败态）。
 * 换 key 强制重建，等价于老实现的"新元素 + 新 src"。
 *
 * key 里**必须带番号**：不带的话，换片后如果新旧两部的长图地址恰好相同
 * （同一图床同一路径、或两次都是同一个代理串），Vue 会判定"同一个元素"而**不重建**，
 * 于是新片的长图不重新加载、也不重新触发 load。带上番号就没有这个复用口子。
 */
const longImgKey = computed(
  () => `${activeNumber.value}|${longUseProxy.value ? 'p' : 'd'}#${longSrc.value}`,
)

/**
 * 老 `paintLong()`：新图 → **预载成功之后**才换上、失败逐级回落。
 *
 * 为什么改成"离屏预载成功才挂进 DOM"（老实现其实是"边下边画"，这一步比老实现更严）：
 * 长图是详情里最后一个元素、动辄 1224×5817，而图床直连要 2.5~6.5 秒、插件代理冷缓存
 * 要 5~20 秒。原写法一点 `paintLong` 就把 `<img src=…>` 挂上去，于是那 5~20 秒里：
 * `longSrc` 已非空 → 提示分支被 `v-else-if="longSrc"` 挡掉；图又还没像素 → 元素恒为
 * 0 高。用户看到的是**一块什么都没有的空位**（实测：0~4.5s 全是
 * `complete=false nw=0 nh=0 rectH=0`，卡片文字为空，只有高度 0 的 `<img>`）。
 * 改成本函数后，"`longSrc` 非空 ⇒ 像素已经在手"成为结构性保证：
 * 要么画着 `⏳ 正在加载长缩略图…`，要么画着图，不再有第三种可能。
 *
 * 顺带恢复了老实现的一个副作用：预载用的是同一个 `Image()`，浏览器的解码缓存因此
 * 是热的，`loadLong(true)` 重画时不会又等一遍网络。
 *
 * :param useProxy: 这一次预载走**插件代理**。只有"直连失败后的那一跳"才传 true ——
 *   回落必须真的换地址重来，否则就是拿同一个直连地址反复重试（见 `proxySrcOf()` 的注释）。
 */
function paintLong(url: string, useProxy = false): void {
  const raw = String(url || '')
  if (!raw) return
  const token = ++longLoadId
  const target = useProxy ? proxySrcOf(raw) : raw
  // 先记下"这一次试的是哪张"：直连 → 代理两跳都失败时，错误块要能显示原链（不是死代码）。
  longFailedUrl.value = raw
  longSrc.value = ''
  longUseProxy.value = useProxy
  longError.value = null
  longNaturalW.value = 0
  longNaturalH.value = 0
  // 拿不到插件 id（没有可用代理）时直接判失败：不能退回直连，那会变成无限重试。
  if (!target) {
    longLoading.value = false
    longFail('长缩略图加载失败：浏览器直连与插件代理都没取到。')
    return
  }
  longLoading.value = true
  const probe = new Image()
  probe.decoding = 'async'
  probe.referrerPolicy = 'no-referrer'        // 关键：带 Referer 图床直接 403
  probe.onload = () => {
    if (token !== longLoadId) return          // 已经换片/换地址，这一次作废
    longNaturalW.value = probe.naturalWidth
    longNaturalH.value = probe.naturalHeight
    longLoading.value = false
    longFailedUrl.value = ''                  // 拿到像素了：失败地址作废
    longSrc.value = raw                       // 渲染时由 `longUseProxy` 决定直连还是代理
  }
  probe.onerror = () => {
    if (token !== longLoadId) return
    // 直连失败 → 用**代理地址**再预载一次；代理也失败才判失败（与老 `im.onerror` 同序，只回落一次）。
    if (!useProxy && proxySrcOf(raw)) {
      paintLong(raw, true)
      return
    }
    longLoading.value = false
    longFail('长缩略图加载失败：浏览器直连与插件代理都没取到。')
  }
  probe.src = target
}

/** 老 `longFail(text, url)`。 */
function longFail(text: string): void {
  longError.value = text
  // 失败态不画 `<img>`（模板里是 `v-if="longError"` 那一支），所以清掉地址更不容易误判；
  // 但**把试过的地址单独留一份**，错误块里那行原链才不是死代码（FND-013）。优先留预载过的那张。
  if (!longFailedUrl.value) longFailedUrl.value = String(longSrc.value || long.value?.url || '')
  longSrc.value = ''
}

/**
 * 长图区域的提示文案（老 `paintLong` 的「⏳ 正在加载长缩略图…」与 `loadLong` 的
 * 「⏳ 正在获取长缩略图…」两句，一字不改）：
 * - 地址已知、像素还没到（`longLoading`）→ 老 `paintLong` 那句；
 * - 还在问后端要地址 → 老 `loadLong` 那句；
 * - 失败态 → 交给 `longError`（返回空串，模板那一支不会画）。
 */
const longHint = computed(() => {
  if (longError.value) return ''
  if (longLoading.value) return '⏳ 正在加载长缩略图…'
  if (!longSrc.value && long.value && long.value.loading) return '⏳ 正在获取长缩略图…'
  return ''
})

/** 老 `loadLong` 里"地址还没解析出来"那句的兜底：详情在飞、地址也没在飞时也要有反馈。 */
const longFetching = computed(() => !longSrc.value && !longError.value && !longLoading.value)

/**
 * `<img>` 的 onerror：老 `im.onerror` 的逐级回落（**只回落一次**）。
 *
 * 换片令牌：元素换 key 重建后，旧元素的 error 仍可能在途（`longLoadId` 每次
 * `paintLong`/`resetLongLoad` 都会 +1），认令牌才不会把新一部片打成失败态。
 */
function onLongError(token: number): void {
  if (token !== longLoadId) return
  longLoading.value = false
  if (!longUseProxy.value && longProxySrc.value) {
    longUseProxy.value = true
    return
  }
  longFail('长缩略图加载失败：浏览器直连与插件代理都没取到。')
}

/** 给模板用的令牌快照（`longLoadId` 是 `let`，模板拿不到）。 */
function currentLongToken(): number {
  return longLoadId
}

/** 老 `loadLong(number, knownUrl, force)`。 */
async function loadLong(force = false): Promise<void> {
  const number = activeNumber.value
  if (!number) return
  // 两个 watch 在同一拍里各调一次（命中缓存打开时）：只放行第一次，第二次直接合并（FND-013）。
  if (force) longProbe.reset()
  else if (!longProbe.enter(number)) return
  if (force) dropLong(number)
  const known = String(detail.value.longimage || '')
  if (known) putLongState(number, { url: known })
  const state = longStateOf(number)
  if (state && state.url) {
    paintLong(state.url)
    return
  }
  if (state && state.err) {
    longFail(state.err)
    return
  }
  // 已知没有长图（详情里的 longimage 是空串）时才需要问后端；老实现同样先显示这句。
  longError.value = null
  longSrc.value = ''
  longFailedUrl.value = ''            // 还没拿到地址：失败时也没有可展示的原链
  if (state && state.loading) return // 已有请求在飞：等它回来统一重绘
  putLongState(number, { loading: true })
  const res = await fetchLongUrl(props.api, number, force)
  const url = res.ok ? String(res.url || '') : ''
  if (res.ok) {
    putLongState(number, url ? { url } : { err: '该番号在 projectjav / javfree 里都没找到长图。' })
  } else {
    putLongState(number, { err: `长图地址查询失败：${res.message || '请稍后重试'}` })
  }
  if (url) setLongUrl(number, url)
  // 回来后若还停在这一部，按新状态重画（老实现 `if ($('#drawer').classList.contains('on') && CURSOR.number === number) loadLong(number)`）。
  if (number === activeNumber.value) {
    if (url) paintLong(url)
    else longFail(String((longStateOf(number) || {}).err || '长图地址查询失败'))
  }
}

/**
 * 长图加载完成（老实现成功后 `w.innerHTML=''; appendChild(im)`）。
 *
 * 这里同时做一次"以真实元素为准"的尺寸回写：`paintLong()` 的离屏预载已经保证了
 * 图有像素才会挂进 DOM，所以这只是一层冗余保险（元素真正解码完成时把尺寸再对齐一次），
 * 代价是零 —— 却把"资源已 load ⇒ 一定看得见"从"依赖预载那一次"变成"两道都成立"。
 */
function onLongLoad(): void {
  longError.value = null
  longLoading.value = false
}

/** 点长图开灯箱：老 `im.onclick = () => openLb([im.src], 0)`。 */
function openLong(): void {
  const src = longSrcAttr.value
  if (src) lightbox.value?.openAt([src], 0)
}

// ---------- 生效点 ----------

/**
 * 打开/换片：老 `paintDetail()` 的入口 —— 同步封面、清掉上一部的磁力按钮态与长图态，
 * 没有缓存条目就抓一次（有缓存就只补长缩略图）。
 *
 * `props.open` 参与的写法与老 `openDrawer` 一致：抽屉没开时什么都不做。
 */
watch(
  () => [props.open, activeNumber.value, props.id] as const,
  ([isOpen, number, id]) => {
    if (!isOpen || !number) return
    syncCursor(number, String(id || ''))
    focusFresh()
    syncCover()
    // 换片重置磁力的筛选与排序：上一部片的条件带过来会让新一部片的磁力条目看起来缺失。
    magnetFilter.value = 'all'
    magnetSort.value = 'default'
    // `dlState` 已按 `<番号>#<hash>` 记键，换片自然互不干扰，这里不用再清空
    // （清空反而会把别的片上还在提交中的按钮状态丢掉）。
    // 换片：用 resetLongLoad 一次清干净（含"加载中"与换片令牌），别只清三个 ref —— 漏掉
    // `longLoading` 会让新一部片一直显示「⏳ 正在加载长缩略图…」而实际什么都没在加载。
    resetLongLoad()
    if (!entry.value) void fetchDetail()
    else void loadLong(false)
  },
  { immediate: true },
)

/** 详情到位（或换片）后：同步封面并补长缩略图（老 `bindDetail` 末尾那次 `loadLong`）。 */
watch(
  () => [activeNumber.value, movie.value.cover, movie.value.thumb, detail.value.longimage] as const,
  () => {
    if (!props.open || !activeNumber.value) return
    syncCover()
    void loadLong(false)
  },
)

/** 详情抓失败后按「重试」：老 `detail-retry` → `delete CACHE['detail:'+number]; paintDetail(number)`。 */
const retrying = ref(false)
async function retryDetail(): Promise<void> {
  const number = activeNumber.value
  if (!number || retrying.value) return
  retrying.value = true
  try {
    dropDetail(number)
    await fetchDetail(true)
  } finally {
    retrying.value = false
  }
}

/**
 * 标题栏「↻ 重新抓取」：老 `#drawerReload` → 删缓存 + `paintDetail(number)`。
 *
 * **这里故意不再 `dropDetail()`**（老实现会删）：删掉缓存条目会让模板立刻走骨架分支，
 * 内容一塌，浏览器把滚动位置从头夹到 0 —— 实测 `2639 → 0`，用户被顶回顶部，
 * 而"重绘不许动用户的滚动位置"是写进契约的。改成"先请求、成功后整条覆盖"：
 * 期间继续渲染旧内容（不闪屏、不塌），`putDetail()` 写进去后 Vue 原地重绘。
 * 失败就保留旧内容 + toast —— 拿一次刷新失败去换一页错误态不划算，用户还能再点一次。
 */
const refreshing = ref(false)
async function refreshDetail(): Promise<void> {
  const number = activeNumber.value
  if (!number || refreshing.value) return
  refreshing.value = true
  try {
    const targetId = lastNumber.trim().toUpperCase() === number.trim().toUpperCase() ? lastId.value : ''
    const res = await fetchDetailRaw(number, targetId, true)
    if (!res.ok) {
      t.warning('详情抓取失败')
      t.info(res.message || '抓取失败，请稍后重试')
      return
    }
    putDetail(number, res.data)
    // 重抓成功后长图地址可能变了：清掉这一部解析出来的地址与"加载中"，让新详情重新驱动。
    dropLong(number)
    if (number === activeNumber.value) {
      resetLongLoad()
      void loadLong(false)
    }
  } finally {
    refreshing.value = false
    void nextTick(() => scrollTopIfFresh())
  }
}

/**
 * 标题栏「站点搜索」：把当前影片的目标编号与上下文交给壳。
 *
 * 壳负责切栏目、带一次性载荷；本抽屉只发事件（与 `openActor` / `refreshSide` 同一套分工），
 * 这样抽屉不必知道「站点搜索」栏是怎么排列的。
 */
function searchSites(): void {
  const number = activeNumber.value
  if (!number) return
  emit('siteSearch', {
    number,
    actor: String(movie.value.actor || ''),
    thumb: String(movie.value.thumb || ''),
  })
}

/** 左边缘「收起」竖排侧签：收起成右缘停靠侧签（点一下停靠，不是关掉整部片）。 */
function dockTab(): void {
  emit('dock')
}

/** 标题栏那颗按钮的落点（名字保留 `reloadDetail`：模板与 `defineExpose` 都在用）。 */
async function reloadDetail(): Promise<void> {
  await refreshDetail()
}

/** 长图「重试」：老 `longFail` 里那颗按钮 → `loadLong(number, '', true)`（连后端缓存一起绕过）。 */
async function retryLong(): Promise<void> {
  await loadLong(true)
}

/** 点演员行：老 `closeAll(); openActor(name)`。 */
function pickActor(name: string): void {
  const target = String(name || '')
  if (!target) return
  emit('openActor', target)
}

defineExpose({ syncCursor, focusFresh, reloadDetail, retryDetail })
</script>

<template>
  <!--
    `disable-resize-watcher` 是必需的（真机与迷你宿主都一样）：
    Vuetify 的 `VNavigationDrawer` 有一条 `watch(isTemporary, val => isActive = !val)`，
    它在 `mobile` 判定第一次落地时会跑一遍，把**受控**的 `modelValue` 直接顶成 `true`
    （实测：1440px 宽下抽屉一挂载就是 `--active`，遮罩挡住整页，点不动卡片）。
    关掉那条 watcher，开关就只由壳的 `drawerOpen` 决定。
  -->
  <v-navigation-drawer
    :model-value="open"
    location="right"
    absolute
    temporary
    disable-resize-watcher
    :width="1080"
    class="avh-detail"
    @update:model-value="(value: boolean) => { if (!value) emit('dismiss') }"
  >
    <!--
      「收起」竖排侧签（v1.1.0 阶段四）：
      展开态原生挂在抽屉左边缘外侧（`right: 100%`），随抽屉一起展示，点一下收起成右缘停靠侧签；
      收起态时抽屉交回 Vuetify 原生隐藏（不再强行 `visibility: visible + translateX(100%)`
      导致抽屉本体在居中弹窗右侧露出一整块），由 `Console.vue` 在插件窗体右边缘渲染一颗
      独立的停靠侧签，点一下即可重新展开抽屉。

      文案是「收起」而不是「影片详情」：抽屉已经展开、标题栏就写着「影片详情」，
      左缘这颗按钮此刻的动作只有一个 —— 收起。与右上角 `×`（彻底关闭）语义分明。
    -->
    <button
      v-if="props.showTab && props.open && activeNumber"
      type="button"
      class="avh-detail-tab"
      title="收起到右边缘（可随时重新展开）"
      aria-label="收起到右边缘（可随时重新展开）"
      aria-expanded="true"
      @click="dockTab"
    >
      <v-icon
        icon="mdi-chevron-right"
        size="16"
        class="avh-detail-tab__icon"
      />
      <span class="avh-detail-tab__text">收起</span>
    </button>

    <div class="avh-detail__head">
      <span class="avh-detail__kicker">影片详情</span>
      <b class="avh-detail__title">{{ num || activeNumber }}</b>
      <!-- 复制番号：远程访问时番号无法选中，单独给一颗图标按钮 -->
      <v-btn
        v-if="num || activeNumber"
        class="avh-detail__copy"
        :icon="numberCopied ? 'mdi-check' : 'mdi-content-copy'"
        :color="numberCopied ? 'success' : undefined"
        variant="text"
        size="x-small"
        density="comfortable"
        title="复制番号"
        aria-label="复制番号"
        @click="copyNumber"
      />
      <div class="avh-detail__spacer" />
      <v-btn
        v-if="activeNumber"
        variant="outlined"
        size="small"
        prepend-icon="mdi-magnify"
        class="avh-detail__search"
        title="带着这个编号去站点搜索"
        aria-label="站点搜索"
        @click="searchSites"
      >站点搜索</v-btn>
      <v-btn
        v-if="activeNumber"
        icon="mdi-subtitles-outline"
        variant="text"
        size="small"
        title="搜索这个番号的字幕"
        aria-label="字幕搜索"
        @click="emit('subtitleSearch', { number: activeNumber, thumb: coverSrc })"
      />
      <v-btn
        v-if="activeNumber"
        icon="mdi-refresh"
        variant="text"
        size="small"
        :loading="refreshing"
        :disabled="refreshing"
        title="重新抓取详情"
        aria-label="重新抓取详情"
        @click="reloadDetail"
      />
      <v-btn
        icon="mdi-close"
        variant="text"
        size="small"
        title="关闭"
        aria-label="关闭"
        @click="emit('close')"
      />
    </div>

    <div ref="bodyEl" class="avh-detail__body">
      <!-- 老 `paintDetail` 的三个分支：命中缓存 → 错误条目 → 骨架 + 抓取 -->
      <template v-if="hasDetail">
        <!-- Hero 圆角卡片容器：底层是当前封面的模糊氛围层（见 `heroStyle()` 与 `.avh-hero::before`） -->
        <div class="avh-hero" :style="heroStyle()">
          <div class="avh-hero__big">
            <img
              v-if="coverSrc"
              :src="coverSrc"
              :alt="num"
              referrerpolicy="no-referrer"
              decoding="async"
              role="button"
              tabindex="0"
              aria-label="查看封面大图"
              @error="onCoverError"
              @click="openCover"
              @keydown.enter.prevent="openCover"
              @keydown.space.prevent="openCover"
            >
            <!-- 老实现：后端没给封面时是一句文字提示，不是占位图 -->
            <div v-else class="avh-hint">暂无封面</div>
          </div>

          <div class="avh-hero__info">
            <h2 class="avh-hero__num">{{ num }}</h2>

            <!-- 老 `librow`：已在媒体服务器库里（有合法 http(s) 地址才画入口，并可通知重刷元数据） -->
            <div v-if="movie.lib" class="avh-librow">
              ✅ 已在 {{ libServerName }} 库中
              <!-- 库内版本胶囊：直接判断现有文件是 1080P 还是 4K / AI破解，不必跳去 Emby -->
              <span
                v-if="libVersion"
                class="avh-librow__ver"
                :title="`库内版本：${libVersion}`"
              >已存：{{ libVersion }}</span>
              <template v-if="safeUrl(movie.lib.url)">
                · <a :href="safeUrl(movie.lib.url)" target="_blank" rel="noopener">在 {{ libServerName }} 中打开 ↗</a>
              </template>
              <v-btn
                v-if="movie.lib.id"
                variant="outlined"
                size="x-small"
                class="ms-auto"
                :loading="isLibraryRefreshing(movie.lib.id)"
                :disabled="isLibraryRefreshing(movie.lib.id)"
                @click="refreshLibraryItem(movie.lib.id)"
              >↻ 重刷元数据</v-btn>
            </div>

            <!--
              影片记忆信息条（影片记忆 §5.2，取代原来单行的「✔ 曾下载（未入库）」）：
              状态徽标 + 上次日期 · 上次版本 · 备注，右侧「忘掉记录」。投放条件仍是 `!lib`。
            -->
            <div v-if="memoryBadge" class="avh-dlrow" :class="`avh-dlrow--${memoryBadge.tone}`">
              <span class="avh-dlrow__tag">{{ memoryBadge.text }}</span>
              <span v-if="memoryText" class="avh-dlrow__text">{{ memoryText }}</span>
              <v-btn
                variant="text"
                size="x-small"
                class="ms-auto avh-dlrow__forget"
                :loading="memoryBusy"
                :disabled="memoryBusy"
                title="忘掉这部片的记录（并从下载历史移除）"
                @click="forgetMemory"
              >忘掉记录</v-btn>
            </div>

            <div v-if="movie.title" class="avh-hero__ttl">{{ movie.title }}</div>

            <!-- 演员行：老 `.actorchips` → 点一下 closeAll + openActor(name) -->
            <div class="avh-actorchips">
              <template v-if="actorChips.length">
                <div
                  v-for="(actor, index) in actorChips"
                  :key="`${actor.name}#${index}`"
                  class="avh-actorchip"
                  :title="actor.name"
                  role="button"
                  tabindex="0"
                  :aria-label="`查看 ${actor.name} 的作品史`"
                  @click="pickActor(actor.name)"
                  @keydown.enter.prevent="pickActor(actor.name)"
                  @keydown.space.prevent="pickActor(actor.name)"
                >
                  <Thumb class="avh-actorchip__av" variant="av" :src="actor.avatar" :alt="actor.name" :plugin-id="pluginId" />
                  <span class="avh-actorchip__body">
                    <!-- 主位（大字）：有中文名就上中文名，没有才退回原名 —— 备注永远进不来 -->
                    <span class="avh-actorchip__nm">{{ actor.primaryName }}</span>
                    <!-- 辅位（小字）：中文名与原名不同才另画一行；同名时为空串，不渲染节点 -->
                    <span v-if="actor.secondaryName" class="avh-actorchip__zh">{{ actor.name }}</span>
                    <!-- 附加行：自定义备注（BRIEF §3）只在非空时另起一行画，浅色小一号，不加图标不加前缀 -->
                    <span v-if="actor.alias" class="avh-actorchip__alias">{{ actor.alias }}</span>
                  </span>
                  <span
                    class="avh-actorchip__more"
                    role="img"
                    aria-label="查看该演员的全部作品"
                    title="查看该演员的全部作品"
                  >›</span>
                </div>
              </template>
              <span v-else class="avh-hint">未识别到演员</span>
            </div>

            <!-- 老 `.kv`：发行 / 时长 / 中文字幕 / 磁力 四个固定 + 片商 / 评分按需 -->
            <div class="avh-kv">
              <span><b>发行</b> {{ movie.date || '—' }}</span>
              <span><b>时长</b> {{ movie.duration || '—' }} 分钟</span>
              <span>
                <b>中文字幕</b>
                <span v-if="movie.cnsub" style="color: rgb(var(--v-theme-success))">有</span>
                <span v-else class="avh-hint">无</span>
              </span>
              <span><b>磁力</b> {{ movie.magnets || magnets.length || 0 }} 个</span>
              <span v-if="movie.maker"><b>片商</b> {{ movie.maker }}</span>
              <span v-if="movie.score"><b>评分</b> {{ movie.score }}</span>
            </div>

            <div v-if="visibleTags.length || hasTrailer || fallback" class="avh-content">
              <span v-if="visibleTags.length" class="avh-content__label">分类</span>
              <span v-for="tag in visibleTags" :key="tag" class="avh-content__tag">{{ tag }}</span>
              <button v-if="tagToggle" v-bind="tagToggle">{{ toggleLabel }}</button>
              <button v-if="hasTrailer" class="avh-content__play" type="button" :disabled="trailerBusy"
                :aria-busy="trailerBusy" @click="playTrailer">{{ trailerBusy ? '正在获取…' : '▷ 预告片 ↗' }}</button>
              <span v-if="trailerFailure" role="status">{{ trailerFailure }}</span>
              <a v-if="fallback" v-bind="fallback">前往 JavDB ↗</a>
            </div>

            <div class="avh-acts">
              <v-btn color="primary" variant="flat" size="small" :loading="ptSearching" @click="followDownload">
                {{ downloadStep.label }}
              </v-btn>
              <v-btn variant="outlined" size="small" :loading="subscribing" @click="subscribeNumber">
                📌 订阅这个番号
              </v-btn>
              <!-- 影片记忆一键切换（影片记忆 §5.2）：标记已看/不收藏 ↔ ✓ 已标不收藏，点开备注小弹窗 -->
              <v-btn
                variant="outlined"
                size="small"
                :color="markedDiscarded ? 'error' : undefined"
                :loading="memoryBusy"
                :disabled="memoryBusy || !num"
                :title="markedDiscarded ? '已标记为不收藏：点开可改回已看过或忘掉记录' : '标记为已看过 / 不收藏，可附一句备注'"
                @click="openMemoryDialog"
              >{{ markedDiscarded ? '✓ 已标不收藏' : '标记已看/不收藏' }}</v-btn>
              <!-- 收藏对象是 `primaryActor`（详情缺失时退到演员行第一位），与 `faved`/`toggleFav` 同一口径；
                   以前判 `movie.actor`，演员信息只在 `actors[]` 里时按钮整颗不画（FND-013）。 -->
              <v-btn
                v-if="primaryActor"
                variant="outlined"
                size="small"
                :loading="favBusy"
                @click="toggleFav"
              >{{ faved ? '★ 已收藏' : '☆ 收藏该演员' }}</v-btn>
            </div>
          </div>
        </div>

        <div class="avh-secttl">预览图（{{ previews.length }} 张）</div>
        <!-- 预览图横竖混排（实测 800×534 与 534×800 都有）：格子固定 16:9，图 `object-fit:contain`
             完整显示，留白由统一柔和暗底承担。**固定比例 + cover 会把竖图裁掉一半**，这是纪律不是偏好。
             1.1.7 去掉了每格那层「同图模糊底」（`::before`）：它既多发一路图片请求（不跟 `loading=lazy`），
             又永远不会在加载完成后撤掉 —— 竖图有 >60% 面积被自己的放大模糊版盖着。 -->
        <div class="avh-shots">
          <template v-if="previews.length">
            <div
              v-for="(shot, index) in previews"
              :key="`${index}#${String(shot).slice(-24)}`"
              class="avh-shot"
              role="button"
              tabindex="0"
              :aria-label="`查看第 ${index + 1} 张预览图`"
              @click="openShot(index)"
              @keydown.enter.self.prevent="openShot(index)"
              @keydown.space.self.prevent="openShot(index)"
            >
              <Thumb
                variant="plain"
                :src="shot"
                alt="预览图"
                :plugin-id="pluginId"
                :lazy="false"
                :defer="!shotAllowed[index]"
                :retry-nonce="shotNonce[index] || 0"
                retryable
                @loaded="onShotLoaded(index)"
                @failed="onShotFailed(index)"
              />
            </div>
          </template>
          <span v-else class="avh-hint">该片没有预览图</span>
        </div>

        <!--
          PT 站点现货（方案 §4.2）：数据来自 `ptSquareCache.squareOf(番号)`，由「PT 广场」
          点卡片时登记，这里不再请求站点。已有本地版本时保留旧文件。
          没有现货数据时整块不渲染。
        -->
        <template v-if="spotTorrents.length">
          <div class="avh-secttl avh-secttl--row">
            <span>PT 站点现货（{{ spotTorrents.length }} 条）</span>
            <span v-if="spotLib" class="avh-hint">保留已有版本</span>
          </div>
          <div class="avh-spot">
            <div v-for="torrent in spotTorrents" :key="torrent.token" class="avh-spot__row">
              <div class="avh-spot__main">
                <div class="avh-spot__sub">{{ torrent.sub || torrent.title || '未命名资源' }}</div>
                <div class="avh-spot__meta">
                  <span v-if="torrent.site" class="avh-tag avh-tag--pref">{{ torrent.site }}</span>
                  <span v-if="torrent.spec" class="avh-tag">{{ torrent.spec }}</span>
                  <span v-if="torrent.aiUncensored" class="avh-tag avh-tag--ai">AI破解</span>
                  <span v-if="torrent.cnsub" class="avh-tag avh-tag--on">中字</span>
                  <span v-if="torrent4k(torrent)" class="avh-tag avh-tag--4k">4K</span>
                  <span v-if="spotLib" class="avh-tag" :title="torrent.comparison?.reasons?.join(' · ')">{{ comparisonLabel(torrent) }}</span>
                  <span v-if="torrent.free" class="avh-tag avh-tag--free">{{ torrent.discountLabel || 'FREE' }}</span>
                  <span class="avh-hint">{{ torrent.size || '—' }} · 做种 {{ spotSeeders(torrent) }}</span>
                </div>
              </div>
              <v-btn
                variant="outlined"
                size="small"
                :loading="ptDownloadState(torrent.token) === 'busy'"
                :disabled="!torrent.token || !!ptDownloadState(torrent.token)"
                @click="downloadSpot(torrent)"
              >{{ spotLabel(torrent.token) }}</v-btn>
            </div>
          </div>
        </template>

        <!--
          磁力区标题行：条数 > 3 时右侧追加筛选（全部 / 只看中字 / 只看高清）与排序
          （默认排序 / 文件大小降序）两组胶囊，纯前端派生，不改动缓存数据。
        -->
        <div class="avh-secttl avh-secttl--row">
          <span>磁力链接（{{ magnets.length }} 条）</span>
          <template v-if="magnetFilterable">
            <div class="avh-pills">
              <button
                v-for="item in MAGNET_FILTERS"
                :key="item.key"
                :class="{ 'avh-pills__on': magnetFilter === item.key }"
                @click="magnetFilter = item.key"
              >{{ item.label }}</button>
            </div>
            <div class="avh-pills">
              <button
                v-for="item in MAGNET_SORTS"
                :key="item.key"
                :class="{ 'avh-pills__on': magnetSort === item.key }"
                @click="magnetSort = item.key"
              >{{ item.label }}</button>
            </div>
          </template>
        </div>
        <div v-if="magnets.length">
          <div
            v-for="(magnet, index) in visibleMagnets"
            :key="`${magnet.hash}#${index}`"
            class="avh-mag"
            :class="{ 'avh-mag--best': magnetBest(magnet) }"
          >
            <div class="avh-mag__mg">
              <div class="avh-mag__mn">{{ magnet.name || magnet.hash || '未命名' }}</div>
              <div class="avh-mag__mh">
                <span class="avh-tag" :class="{ 'avh-tag--on': !!magnet.cnsub }">{{ magnet.cnsub ? '中字' : '无中字' }}</span>
                <span v-if="magnet.hd" class="avh-tag avh-tag--pref">高清</span>
                <span v-if="magnet.size" class="avh-tag">{{ magnet.size }}</span>
              </div>
              <div v-if="magnetUri(String(magnet.hash || ''))" class="avh-mag__mh avh-mag__mh--link">
                <a
                  :href="magnetUri(String(magnet.hash || ''))"
                  :title="'用系统下载器打开'"
                  class="avh-mag__hash"
                >{{ magnet.hash }}</a>
              </div>
            </div>
            <div class="avh-mag__acts">
              <v-btn
                variant="outlined"
                size="small"
                :disabled="dlBusy(String(magnet.hash || ''))"
                @click="downloadMagnet(magnet)"
              >{{ dlLabel(String(magnet.hash || '')) }}</v-btn>
              <!-- 复制完整磁力链接：远程访问时 `magnet:` 只会唤起本机下载软件 -->
              <v-btn
                variant="text"
                size="small"
                :disabled="!magnet.hash"
                :title="'复制完整磁力链接'"
                @click="copyMagnet(magnet)"
              >{{ magnetCopyLabel(String(magnet.hash || '')) }}</v-btn>
            </div>
          </div>
          <div v-if="!visibleMagnets.length" class="avh-hint">当前筛选条件没有匹配的磁力</div>
        </div>
        <div v-else class="avh-hint">没有磁力链接</div>

        <!-- 长缩略图：详情一画完就自己去补（老 `bindDetail` 末尾那次 `loadLong`） -->
        <div class="avh-longwrap">
          <div v-if="longError" class="avh-longerr">
            {{ longError }}
            <div v-if="longFailedUrl" class="avh-longerr__url">{{ longFailedUrl }}</div>
            <div class="avh-longerr__act">
              <v-btn variant="outlined" size="small" @click="retryLong">重试</v-btn>
            </div>
          </div>
          <img
            v-else-if="longSrc"
            :key="longImgKey"
            class="avh-longimg"
            :src="longSrcAttr"
            :width="longNaturalW || undefined"
            :height="longNaturalH || undefined"
            alt="长缩略图"
            referrerpolicy="no-referrer"
            decoding="async"
            role="button"
            tabindex="0"
            aria-label="查看长缩略图大图"
            @load="onLongLoad"
            @error="onLongError(currentLongToken())"
            @click="openLong"
            @keydown.enter.prevent="openLong"
            @keydown.space.prevent="openLong"
          >
          <!--
            占位提示：`longSrc` 非空 ⇒ 像素已在手（见 `paintLong()`），所以这两句只会在
            "还没图"时出现 —— 修的就是原来那 5~20 秒"既没图也没提示"的空白（那时
            `longSrc` 已被设上、`v-else-if="longSrc"` 把提示挡掉了）。
          -->
          <div v-else-if="longHint" class="avh-hint">{{ longHint }}</div>
          <div v-else-if="longFetching" class="avh-hint">⏳ 正在获取长缩略图…</div>
        </div>
      </template>

      <ErrorState
        v-else-if="detailError"
        :message="detailError"
        :retrying="retrying"
        @retry="retryDetail"
      />

      <!--
        骨架：先用列表卡片数据把壳画出来，别让用户对着空白等（老 `skeletonHtml`）。
        阶段五 05：骨架数据多了一路来源（壳传来的种子摘要），所以从「PT 广场 / 已入库 /
        我的演员 / 下载历史 / 搜索弹窗」点开未缓存的片时，首帧就已经有封面与番号，
        1~2 秒后完整详情与磁力无感替换。
      -->
      <template v-else>
        <div class="avh-hero">
          <div class="avh-hero__big">
            <Thumb
              v-if="skeletonCover"
              variant="plain"
              :src="skeletonCover"
              :alt="activeNumber"
              :plugin-id="pluginId"
              :lazy="false"
            />
            <div v-else class="avh-hint">正在获取封面…</div>
          </div>
          <div class="avh-hero__info">
            <h2 class="avh-hero__num">{{ activeNumber }}</h2>
            <!-- 片名：列表卡片给了就先画（长片名两行截断，不挤掉下面的行） -->
            <div v-if="skeletonMovie.title" class="avh-hero__ttl avh-hero__ttl--seed">
              {{ skeletonMovie.title }}
            </div>
            <div class="avh-kv">
              <span v-if="skeletonMovie.date"><b>发行</b> {{ skeletonMovie.date }}</span>
              <span v-if="skeletonActor"><b>演员</b> {{ skeletonActor }}</span>
            </div>
            <div class="avh-hint avh-skeleton__tip">⏳ 正在抓取影片详情（预览图与磁力随后填充）…</div>
          </div>
        </div>
      </template>

      <!-- 空态兜底：抽屉打开但没有任何内容时别留白（老实现靠 `openMovie` 的番号守卫回避） -->
      <EmptyState v-if="!activeNumber" text="没有指定番号" />
    </div>

    <!-- 图片灯箱（老 `window.AVH.openLb`） -->
    <Lightbox ref="lightbox" @loaded="onLightboxLoaded" />

    <!--
      影片记忆备注小弹窗（影片记忆 §5.2）：可选一句简短备注，一键直标也行。
      不走宿主 `moviepilot:confirm`（它只回布尔、没法输入）；`attach="body"` 不受抽屉裁切。
    -->
    <v-dialog v-model="memoryDialog" class="avh-dialog" max-width="440" attach="body">
      <v-card class="avh-mem">
        <v-card-title class="avh-mem__title">
          <v-icon icon="mdi-bookmark-minus-outline" size="20" class="me-2" />
          {{ num }} · 影片记忆
        </v-card-title>
        <v-card-text class="avh-mem__body">
          <div class="avh-mem__hint">
            标记后，这个番号再出现在榜单 / 搜索 / PT 广场时会带「⊘不收藏」徽标，订阅自动下载也不会再下单；
            「隐藏已看/在库」开关会把它藏起来。备注可留空。
          </div>
          <v-text-field
            v-model="memoryNote"
            label="备注（可选，如：剧情一般 / 画质糊）"
            variant="outlined"
            density="compact"
            hide-details
            maxlength="200"
            counter
            single-line
            class="avh-mem__note"
            @keydown.enter="onMemoryNoteEnter"
          />
        </v-card-text>
        <v-card-actions class="avh-mem__acts">
          <v-btn
            v-if="memoryBadge"
            variant="text"
            size="small"
            color="error"
            :loading="memoryBusy"
            :disabled="memoryBusy"
            @click="forgetMemory"
          >忘掉记录</v-btn>
          <v-spacer />
          <v-btn variant="text" size="small" @click="memoryDialog = false">取消</v-btn>
          <v-btn
            v-if="markedDiscarded"
            variant="outlined"
            size="small"
            :loading="memoryBusy"
            :disabled="memoryBusy"
            @click="submitMemory('seen')"
          >✔ 改回已看过</v-btn>
          <v-btn
            v-else
            color="primary"
            variant="flat"
            size="small"
            :loading="memoryBusy"
            :disabled="memoryBusy"
            @click="submitMemory('discarded')"
          >⊘ 标记不收藏</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-navigation-drawer>
</template>

<style scoped>
/*
 * 容器定位与宽度上限：
 * - MoviePilot 把插件渲染在居中的 `v-dialog` 里，若抽屉走 Vuetify 默认的 `position: fixed`，
 *   收起态 `translateX(1080px)` 会逃出 `.avh-console` 的 `overflow: hidden` 裁剪区，
 *   直接停在居中弹窗右侧的空白视口里（Vuetify 收起抽屉只做 translateX，不设 visibility: hidden）。
 * - 改为 `absolute` 并锁定 `top/bottom/right/height` 贴齐 `.avh-console` 四边后，
 *   抽屉的滑入/滑出都在 `.avh-console` 右边缘被原生裁掉（真正“消失在边缘”）；
 *   再叠一层 `:not(.v-navigation-drawer--active) { visibility: hidden; pointer-events: none; }`
 *   作为收起结束后的兜底隐藏（利用 Vuetify 自身的 `visibility` 0.2s 过渡，不打断滑出动画）。
 * - `max-width: calc(100% - 44px)` 按 `.avh-console` 实际宽度留出左缘「收起」侧签（约 30px）
 *   的展示空间，任意窗体宽度下都不被左边缘裁切。
 */
.avh-detail {
  position: absolute !important;
  top: 0 !important;
  bottom: 0 !important;
  right: 0 !important;
  height: 100% !important;
  max-width: calc(100% - 44px) !important;
  overflow: visible;
  transition-duration: 240ms;
  transition-timing-function: var(--avh-ease);
}

.avh-detail:not(.v-navigation-drawer--active) {
  visibility: hidden;
  pointer-events: none;
}

/*
 * 把 Vuetify 的滚动槽改成 flex 列、并**收掉它自己的滚动**。
 *
 * 不加这段时：`.v-navigation-drawer__content` 是 `overflow-y:auto; height:100%` 的 block
 * 容器（VNavigationDrawer.css:71-77），滚的是**它**，于是 ① 我们的 `.avh-detail__head`
 * （含「↻ 重新抓取 / 关闭」两颗按钮）跟着内容一起被滚走 —— 而契约要的是标题栏常驻；
 * ② `.avh-detail__body` 的 `flex:1 1 auto; min-height:0; overflow:auto` 全是死代码
 * （它不是 flex 子项、高度=内容高度、永不溢出），往它写 `scrollTop` 是空操作。
 *
 * 收掉 `__content` 的滚动之后，`.avh-detail__body` 才真的成为唯一滚动容器：
 * head 是 `flex:none` 的行、body 吃掉剩余高度并自己滚。
 * （`scrollTopIfFresh()` 仍两个容器都归零：换片那一帧 body 可能还没溢出，
 *  偏移会短暂留在 `__content` 上。）
 */
.avh-detail :deep(.v-navigation-drawer__content) {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/*
 * 展开态「影片详情」竖排侧签（v1.1.0 阶段四）：
 * ① 抽屉本体 `overflow: visible`，让 `right: 100%` 的侧签探出抽屉左边缘，随抽屉一起滑入；
 * ② 收起态不再覆盖 Vuetify 的隐藏样式——MoviePilot 的插件弹窗居中展示，强行把收起态抽屉
 *    设为 `visibility: visible; transform: translateX(100%)` 会让抽屉本体直接露在弹窗右侧；
 *    收起态改由 `Console.vue` 的 `.avh-detail-tab-docked` 独自停靠在插件窗体右边缘。
 *
 * 关于裁剪：侧签写在默认插槽里，Vuetify 会把它包进 `.v-navigation-drawer__content`
 * （上面刚给它写了 `overflow: hidden`）。**它不会被裁掉** —— 侧签的包含块是
 * `.avh-detail` 本身（抽屉是 `position: absolute`），而 `overflow` 只裁「包含块在裁剪盒
 * 之内」的后代。别为了“看得见”把 `__content` 的 `overflow` 放开，那会让正文溢出抽屉。
 */
.avh-detail-tab {
  position: absolute;
  top: 50%;
  right: 100%;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 12px 6px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 2px;
  color: rgb(var(--v-theme-surface));
  white-space: nowrap;
  cursor: pointer;
  border: 1px solid rgb(var(--v-theme-primary));
  border-right: none;
  border-radius: 8px 0 0 8px;
  background: rgb(var(--v-theme-primary));
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18);
  pointer-events: auto;
  z-index: 1;
}

.avh-detail-tab:hover {
  background: rgb(var(--v-theme-surface-variant));
  color: rgb(var(--v-theme-on-surface-variant));
}

.avh-detail-tab__text {
  writing-mode: vertical-rl;
  text-orientation: mixed;
  line-height: 1;
}

.avh-detail-tab__icon {
  flex: none;
}

/*
 * 吸顶标题栏：半透明表面色 + 12px 背景模糊。
 *
 * 标题栏本身位于滚动容器之外（见上方 `__content` 的 flex 列），因此它始终常驻；
 * 背景取半透明表面色，滚动内容从其下方经过时保持通透，颜色仍由主题派生。
 */
.avh-detail__head {
  display: flex;
  align-items: center;
  /* 窄屏标题可换行，操作按钮始终可见。 */
  flex-wrap: wrap;
  gap: 8px;
  flex: none;
  padding: 10px 16px;
  border-bottom: 1px solid var(--avh-border);
  background: rgba(var(--v-theme-surface), 0.72);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}

/* 标题前的用途标签（小字，弱化） */
.avh-detail__kicker {
  flex: none;
  font-size: 11px;
  letter-spacing: 0.4px;
  color: var(--avh-muted);
}

/* 番号作为标题栏主标题 */
.avh-detail__title {
  /* 长番号/长标题换行时优先保留按钮，标题自己缩（FND-011） */
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 0.3px;
}

.avh-detail__copy {
  flex: none;
}

.avh-detail__spacer {
  flex: 1;
}

/* 老 `.drawer .db{overflow:auto;padding:18px}` */
.avh-detail__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 18px;
}

.avh-hint {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

/*
 * 老 `.hero`：封面 min(420px,46vw) + 右侧信息区，外包一层圆角卡片容器。
 *
 * `isolation: isolate` 让下面两个 `z-index: -1` 的伪元素只落在本卡片的堆叠上下文内：
 * `::before` 是当前封面的模糊氛围层（36px 模糊、130% 饱和、14% 不透明度），
 * `::after` 是向表面色过渡的线性渐变。两层叠加后正文仍落在接近纯表面色的底色上，
 * 深浅主题下的对比度都不受影响。
 */
.avh-hero {
  position: relative;
  isolation: isolate;
  display: flex;
  gap: 20px;
  flex-wrap: wrap;
  margin-bottom: 18px;
  padding: 16px;
  overflow: hidden;
  border: 1px solid var(--avh-border);
  border-radius: var(--avh-radius-lg);
  background: var(--avh-surface-subtle);
}

.avh-hero::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background-image: var(--avh-hero-bg, none);
  background-size: cover;
  background-position: center;
  filter: blur(36px) saturate(130%);
  opacity: 0.14;
}

.avh-hero::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background: linear-gradient(
    180deg,
    rgba(var(--v-theme-surface), 0.42) 0%,
    rgb(var(--v-theme-surface)) 82%
  );
}

.avh-hero__big {
  width: min(420px, 46vw, 100%);
  flex: none;
}

.avh-hero__big img {
  display: block;
  width: 100%;
  border-radius: 10px;
  cursor: zoom-in;
  background: rgba(var(--v-theme-on-surface), 0.08);
}

.avh-hero__info {
  flex: 1;
  min-width: min(260px, 100%);
  overflow-wrap: anywhere;
}

.avh-hero__num {
  margin: 0 0 6px;
  font-size: 20px;
  font-weight: 650;
  line-height: 1.35;
  font-variant-numeric: tabular-nums;
}

.avh-hero__ttl {
  font-size: 14px;
  line-height: 1.7;
  color: rgba(var(--v-theme-on-surface), 0.85);
}

@media (max-width: 600px) {
  .avh-detail__head {
    padding: 6px 10px;
    gap: 4px;
  }

  .avh-detail__body {
    padding: 12px;
  }

  .avh-hero {
    padding: 12px;
    gap: 14px;
  }

  .avh-hero__big {
    margin-inline: auto;
  }
}

@media (max-width: 500px) {
  .avh-detail__head {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    column-gap: 6px;
  }

  .avh-detail__title {
    grid-column: 2 / 4;
  }

  .avh-detail__spacer {
    display: none;
  }

  .avh-detail__search {
    grid-column: 1 / 3;
    justify-self: start;
  }

  .avh-acts > .v-btn {
    flex: 1 1 105px;
    min-height: 34px;
    padding-inline: 6px;
    font-size: 12px;
  }
}

/* 老 `.librow`：已入库横幅 */
.avh-librow {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin: 0 0 10px;
  padding: 7px 12px;
  font-size: 13px;
  border-radius: 8px;
  border: 1px solid rgba(var(--v-theme-primary), 0.45);
  background: rgba(var(--v-theme-primary), 0.16);
}

.avh-librow a {
  color: rgb(var(--v-theme-primary));
}

/* 库内版本胶囊：与「✔ 已在 Emby 库中」同一行，比正文弱一档 */
.avh-librow__ver {
  padding: 1px 8px;
  font-size: 11.5px;
  border-radius: 999px;
  border: 1px solid rgba(var(--v-theme-primary), 0.45);
  background: rgba(var(--v-theme-primary), 0.2);
  font-variant-numeric: tabular-nums;
}

/*
 * 影片记忆信息条（影片记忆 §5.2，取代原「✔ 曾下载（未入库）」单行）：与 `.avh-librow` 同构
 * （同一个位置、同一套留白与圆角），语义色按状态分档 —— 默认 `info`（曾下载）；
 * `--seen`（已看过）中性、`--del`（曾入库已删）secondary、`--disc`（不收藏）error、`--downloading` warning。
 * 理由与 `NumCard` 的 `.avh-badge--dl` 一样：「此刻在库里」与「经历过」是两件事，同色会分不清。
 */
.avh-dlrow {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin: 0 0 10px;
  padding: 7px 12px;
  font-size: 13px;
  border-radius: 8px;
  border: 1px solid rgba(var(--v-theme-info), 0.45);
  background: rgba(var(--v-theme-info), 0.16);
}

.avh-dlrow--seen {
  border-color: rgba(var(--v-theme-on-surface), 0.22);
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.avh-dlrow--del {
  border-color: rgba(var(--v-theme-secondary), 0.45);
  background: rgba(var(--v-theme-secondary), 0.14);
}

.avh-dlrow--disc {
  border-color: rgba(var(--v-theme-error), 0.45);
  background: rgba(var(--v-theme-error), 0.12);
}

.avh-dlrow--downloading {
  border-color: rgba(var(--v-theme-warning), 0.45);
  background: rgba(var(--v-theme-warning), 0.14);
}

/* 状态短标签：比正文略重；`--disc` 时走 error 色 */
.avh-dlrow__tag {
  font-weight: 600;
}

.avh-dlrow--disc .avh-dlrow__tag {
  color: rgb(var(--v-theme-error));
}

.avh-dlrow__text {
  color: rgba(var(--v-theme-on-surface), 0.72);
}

.avh-dlrow__forget {
  flex: none;
}

/* 影片记忆备注小弹窗 */
.avh-mem__title {
  font-size: 15px;
  font-weight: 600;
}

.avh-mem__body {
  padding-top: 4px;
}

.avh-mem__hint {
  margin-bottom: 10px;
  font-size: 12px;
  line-height: 1.7;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.avh-mem__note {
  margin-top: 2px;
}

.avh-mem__acts {
  padding: 0 16px 12px;
}

/* 老 `.actorchips` / `.actorchip`：胶囊演员卡 */
.avh-actorchips {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin: 10px 0;
}

.avh-actorchip {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 3px 12px 3px 3px;
  font-size: 13px;
  cursor: pointer;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.avh-actorchip:hover {
  border-color: rgb(var(--v-theme-secondary));
}

/*
 * 名字 / 备注两行的容器。
 *
 * `line-height: 0` 是必须的：内部两个 `<span>` 各自是 inline 盒子，父级行高会在它们
 * 基线周围再撑出空档（没有备注时胶囊会突然变高）。归零后由子元素自己定行高，
 * 有备注两行、没备注一行，都不会多出空白。
 */
.avh-actorchip__body {
  display: flex;
  flex-direction: column;
  line-height: 0;
}

.avh-actorchip__nm {
  line-height: 1.35;
}

/* 辅位（原名）：仅当主位是中文名时才画，浅色 + 小一号，与 `ActorRow` 的 `.avh-actor__zh` 同一口径 */
.avh-actorchip__zh,
/* 备注：浅色 + 小一号，与 `ActorRow` 的 `.avh-actor__alias` 同一口径（BRIEF §3） */
.avh-actorchip__alias {
  font-size: 11px;
  line-height: 1.3;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.avh-actorchip__av {
  width: 26px;
  height: 26px;
  flex: none;
  overflow: hidden;
  border-radius: 50%;
}

/* 演员胶囊右端的紧凑箭头：整颗胶囊可点，箭头只做指向，不占文字宽度 */
.avh-actorchip__more {
  flex: none;
  margin-inline-start: 2px;
  font-size: 15px;
  line-height: 1;
  color: rgba(var(--v-theme-on-surface), 0.45);
}

.avh-actorchip:hover .avh-actorchip__more {
  color: rgb(var(--v-theme-secondary));
}

/* 老 `.kv`：键值对一行，键比正文更淡；P2-4 起每一项是一颗带柔和底色的小胶囊 */
.avh-kv {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.72);
}

/*
 * 参数使用轻底色，键名与数值通过字重和明暗区分。
 * 键与值之间的间距由 `gap` 承担，因此模板里 `<b>` 与值之间不必保留空格文本节点。
 */
.avh-kv > span {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  padding: 4px 8px;
  max-width: 100%;
  border-radius: var(--avh-radius-sm);
  background: rgba(var(--v-theme-on-surface), 0.045);
  font-variant-numeric: tabular-nums;
  color: rgb(var(--v-theme-on-surface));
}

.avh-kv b {
  flex: none;
  font-weight: 400;
  color: var(--avh-muted);
}

.avh-content {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 12px;
  font-size: 12px;
  color: var(--avh-accent);
}
.avh-content__label { color: var(--avh-muted); }
.avh-content__tag {
  max-width: 100%;
  overflow-wrap: anywhere;
  border-radius: 999px;
  padding: 3px 10px;
  background: var(--avh-tint);
}
.avh-content button, .avh-content a {
  color: inherit;
  padding: 4px 8px;
  border: 1px solid var(--avh-border);
  border-radius: var(--avh-radius-sm);
  text-decoration: none;
  cursor: pointer;
}
.avh-content a, .avh-content button.avh-content__play { border-color: currentColor; }
.avh-content button:disabled { cursor: wait; opacity: .65; }
.avh-content :is(button, a):hover { background: var(--avh-tint); }
.avh-content :is(button, a):focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
@media (max-width: 600px) {
  .avh-content { gap: 5px; margin-top: 8px; }
}
@media (max-width: 500px) {
  .avh-content :is(button, a) { min-height: 34px; display: inline-flex; align-items: center; }
}

.avh-acts {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 12px;
}

/* 老 `.secttl` */
.avh-secttl {
  margin: 20px 0 10px;
  font-size: 14px;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.88);
}

/* 磁力区标题行：标题在左，筛选与排序胶囊在右 */
.avh-secttl--row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

/* 胶囊切换组（口径与 `DiscoverView.vue` 的 `.avh-tabs` 相同，尺寸更小一号） */
.avh-pills {
  display: flex;
  flex-wrap: wrap;
  max-width: 100%;
  gap: 2px;
  padding: 2px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.avh-pills button {
  padding: 2px 10px;
  font-size: 11px;
  color: var(--avh-muted);
  background: none;
  border: 0;
  border-radius: 999px;
  cursor: pointer;
  transition: color var(--avh-feedback), background-color var(--avh-feedback);
}

.avh-pills button:hover {
  color: rgb(var(--v-theme-on-surface));
}

.avh-pills__on {
  color: rgb(var(--v-theme-on-primary)) !important;
  background: rgb(var(--v-theme-primary)) !important;
}

/* 老 `.shots`：`repeat(auto-fill,minmax(250px,1fr))` */
.avh-shots {
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(auto-fill, minmax(min(250px, 100%), 1fr));
  margin-top: 6px;
}

/* 老 `.shot`：固定 16:9 格子；1.1.7 起留白由统一柔和暗底承担（不再垫同图模糊层） */
.avh-shot {
  position: relative;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  cursor: zoom-in;
  border-radius: var(--avh-radius-md);
  background: rgba(var(--v-theme-on-surface), 0.1);
  transition: box-shadow var(--avh-feedback);
}

@media (hover: hover) and (pointer: fine) {
  .avh-shot:hover {
    box-shadow: 0 0 0 2px var(--avh-border-hover);
  }
}

/* 图压在暗底之上；`Thumb` 里的 img 默认 `object-fit:cover`，这里改成 contain（不裁切） */
.avh-shot :deep(.avh-thumb) {
  position: absolute;
  inset: 0;
  background: transparent;
}

.avh-shot :deep(.avh-thumb img) {
  object-fit: contain;
}

/* 老 `.mag` 那一行：左内容 + 右「⬇ 下载」 */
.avh-mag {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}

.avh-mag:last-child {
  border-bottom: none;
}

.avh-mag__mg {
  flex: 1;
  min-width: 0;
}

/* 右侧操作列：下载与复制两颗按钮竖排，宽度固定，不挤压左侧种子名 */
.avh-mag__acts {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: none;
}

/*
 * 含中字且高清的优质条目：左侧柔和绿色竖线高亮。
 * 只在 `visibleMagnets` 里逐条判定，不改变其它条目的排版。
 */
.avh-mag--best {
  padding-left: 10px;
  border-left: 2px solid rgba(var(--v-theme-success), 0.55);
}

.avh-mag__mn {
  margin: 2px 0 4px;
  font-size: 12.5px;
  line-height: 1.5;
  word-break: break-all;
}

.avh-mag__mh {
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.5);
  word-break: break-all;
}

.avh-mag__mh--link {
  margin-top: 4px;
}

.avh-mag__hash {
  color: rgb(var(--v-theme-primary));
}

/* `.tag` / `.tag.on` / `.tag.pref` 的等价样式（老 `app.css` 同名规则） */
.avh-tag {
  display: inline-block;
  margin-right: 4px;
  padding: 1px 6px;
  font-size: 10.5px;
  border-radius: 4px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.avh-tag--on {
  border-color: rgba(var(--v-theme-success), 0.45);
  background: rgba(var(--v-theme-success), 0.18);
  color: rgb(var(--v-theme-on-surface));
}

.avh-tag--pref {
  border-color: rgba(var(--v-theme-primary), 0.5);
  background: rgba(var(--v-theme-primary), 0.22);
  color: rgb(var(--v-theme-on-surface));
}

/* AI 破解：主色，与普通「破解」（次要色）区分 */
.avh-tag--ai {
  border-color: rgba(var(--v-theme-primary), 0.55);
  background: rgba(var(--v-theme-primary), 0.26);
  color: rgb(var(--v-theme-on-surface));
}

.avh-tag--4k {
  border-color: rgba(var(--v-theme-info), 0.5);
  background: rgba(var(--v-theme-info), 0.2);
  color: rgb(var(--v-theme-on-surface));
}

/* PT 站点现货：与磁力行同一套排布（左内容 + 右按钮） */
.avh-spot {
  margin-top: 6px;
}

.avh-spot__row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 9px 0;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}

.avh-spot__row:last-child {
  border-bottom: none;
}

.avh-spot__main {
  flex: 1 1 auto;
  min-width: 0;
}

/* 完整副标题：折行显示，不省略 */
.avh-spot__sub {
  margin-bottom: 4px;
  font-size: 12.5px;
  line-height: 1.55;
  word-break: break-all;
}

.avh-spot__meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 11px;
}

/* 老 `.longwrap` / `.longwrap img` / `.longerr` */
.avh-longwrap {
  margin-top: 8px;
}

.avh-longimg {
  display: block;
  max-width: 100%;
  cursor: zoom-in;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.08);
}

.avh-longerr {
  font-size: 12px;
  line-height: 1.8;
  color: rgb(var(--v-theme-warning));
}

.avh-longerr__url {
  margin-top: 4px;
  word-break: break-all;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.avh-longerr__act {
  margin-top: 6px;
}

.avh-skeleton__tip {
  margin-top: 10px;
}

/*
 * 骨架里的片名（阶段五 05）：列表卡片给的标题可能很长，两行截断就行 ——
 * 它只是首帧占位，详情回来后会被完整正文替换，不该把封面与演员行挤下去。
 */
.avh-hero__ttl--seed {
  margin-bottom: 8px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>
