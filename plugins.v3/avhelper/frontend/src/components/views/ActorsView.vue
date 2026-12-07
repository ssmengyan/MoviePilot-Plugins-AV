<script setup lang="ts">
/**
 * 视图：我的演员（S6 第五个原生化视图）。
 *
 * 对照老实现 `ui/views/actors.js`（`renderActors` / `openActorPicker` / `addFav` /
 * `delFav` / `toggleFav` / `refreshFavButtons` / `openActor` / `filmRow` /
 * `renderActorDetail`）与它的调用方 `ui/app.js`（`render()` 的
 * `if (S.actor && S.view === 'actors')` 分支、`bindUi` 的 `actor-retry` /
 * `picker-retry` / `modal-close` 事件委托、`renderPills`），逐条对齐的是**行为与文案**，
 * DOM 换成 Vuetify 组件：
 *
 * | 老实现 | 这里 |
 * | --- | --- |
 * | **演员详情不是抽屉**：`S.actor` 非空时 `render()` 走 `renderActorDetail(m)`，同一个视图里换内容 | 同一个行为：`actor` 非空 → 本组件画作品史（**没有**改成弹窗/抽屉），顶部仍是 `← 返回` |
 * | `renderActors`：空态 `还没有收藏演员<br><br>` ＋ `➕ 从演员榜挑选` | `EmptyState` 文案逐字一致 + 默认插槽里同一颗按钮 |
 * | 非空：工具条 `共 n 位` ＋ 右侧 `➕ 添加演员`；`.actors` 网格的 `⭐` 卡片 | 同一句话、同一个按钮、同一个网格（卡片本体是 `common/ActorRow.vue`）；工具条另加本地搜索与排序胶囊，卡片右上角改画「已订阅」徽标 |
 * | 点卡片 → `openActor(name)`：`S.actor = name; S.view='actors'`，**重置** `S.actorYear`，`#main` 滚回顶部 | 同一顺序：设 `actor` → 清年份 → `loadPage()` → 根元素 `scrollIntoView({block:'start'})`（`#main` 就是壳的内容区） |
 * | `openActorPicker()`：弹窗标题 `从演员榜挑选`、右下 `关闭`；正文按缓存画：加载 `正在抓取演员榜…`／错误 `errHtml(msg,'picker-retry')`／全已收藏 `演员榜里的人都已收藏。`／否则提示 `点 ➕ 加入收藏` + 卡片网格 | `v-dialog`（`attach="body"`，写法照设置台 `SitesPanel`）：标题、关闭按钮、四种正文状态与文案逐字一致 |
 * | `avail = ent.data.filter(a => !findFav(a.name))`：**paint 时过滤一次**，之后加的收藏只把这卡就地改成 `✓ 已收藏`（`tag.className='tag on'`、`cursor:default`、解绑 onclick） | 同一语义：打开弹窗时把过滤后的名单存成**快照** `pickerRows`，加成功后只往 `pickerAdded` 里记名字 → 卡片就地翻成 `✓ 已收藏`（`ActorRow` 的 `favorited`），不整块重建 |
 * | 抓榜失败：正文 `errHtml(r.message \|\| '演员榜抓取失败，请稍后重试')` ＋ `toast('演员榜抓取失败', r.message \|\| '请稍后重试','warn')` | 同一句话进 `ErrorState`；toast 拆成 `t.warning('演员榜抓取失败')` + `t.info(原因)`（宿主 toast 只有单行正文，写法照 S6-4 订阅页） |
 * | `picker-retry` → `delete CACHE['actors']; openActorPicker()`（弹窗不关，就地把正文换成加载态） | `retryRank()`：清掉榜单缓存重抓，弹窗保持打开 |
 * | `addFav(name, zh, avatar)`：已收藏不发请求；成功 `toast('已收藏', name + ' 会出现在「我的演员」里','ok')`；失败 `toast('收藏失败', msg \|\| '请稍后重试','warn')` | 文案逐字一致（拆 `t.success` + `t.info`）；请求本身在 `usePluginStore.addFav` 里（本视图唯一碰的 composable，理由见下） |
 * | `delFav` / `toggleFav`：成功 `已取消收藏`，失败 `取消收藏失败`；`refreshFavButtons()`（详情抽屉里的按钮）不适用 | `usePluginStore.delFav` + 本视图的 `toggleFav`；**抽屉里的那颗按钮属于未迁移的 detail 视图**，不在这里补 |
 * | 加/取消收藏后 `renderPills()`（右栏「收藏演员」计数是本地计数） | `emit('refreshSide')` → 壳重拉 `/bootstrap`（写 S6-4 订阅页同一套）；角标口径仍是 `store.favs` |
 * | `renderActorDetail`：加载态 `正在抓取演员档案与作品史…`；错误 `errHtml(entry.error,'actor-retry')`；两种状态下 `← 返回` 都在 | 同顺序、同文案；重试 = 清 `page:actor:<name>` 缓存后重抓 |
 * | 档案卡：`.profile` 头像 132×132 + `h2`（`名字 / 中文名`）+ `.kv`（`作品/年龄/生日/身高cm/罩杯/出身/IG` + 无条件 `本次返回作品 n 部`）+ `.acts` 三颗按钮 | 同一结构、同一字段顺序；按钮文案 `★ 已收藏`／`☆ 收藏该演员`、`✓ 已订阅新片`(禁用)／`📌 订阅该演员的新片`、`⚡ 检查她的新片` 逐字一致 |
 * | 订阅判定 `S.subs.filter(s => s.type==='actor' && s.name===name)[0]` | `store.subs` 同一条过滤 |
 * | `subActorDialog(name, zh, avatar)`：**弹出规则编辑器** → `POST /subs` → 成功顺手收藏该演员 + `toast('订阅已创建', name,'ok')` + 切到订阅页 | 按 S6-4 订阅页的先例**不做规则编辑器**（规则唯一归属设置台「下载规则」栏）：直接 `store.subscribeNumber(name,'actor')`，成功后仍**顺手收藏**该演员、`t.success('订阅已创建')` + `t.info(name)`；**不切页**（宿主合同里没有"切到数据台某栏"的事件，见下） |
 * | `runCheck(name)`：订阅检查那条 toast 链（正在检查 / 限流 / 完成 / 失败） | 与 S6-4 订阅页**同一段实现**（先提示再请求；限流是业务结果，不是失败），文案一字不改 |
 * | `filmRow(mv,i)`：`.pic`（`--bg` 模糊底 + 竖版 `contain` 封面）+ `.fn` 番号 + `.ftt` 标题（有才画）+ `.fd`（日期 ／ `中字`\|`无中字` ／ `🧲 n` ／ 有 `lib` 才画 `已入库`） | 同一字段、同一顺序；**封面口径 2026-10-21 换成大图档**：`cover` 优先、`thumb` 兜底，`Thumb variant="thumb"`（cover + 贴右裁出 377/538 那段），盒子 `aspect-ratio: 377/538`；模糊底用本地 `--bg` + `::before`（`--bg` 的 URL 转义照抄 `cssUrl`） |
 * | **作品史服务端分页**（老 `#btnMoreFilms`）：首屏 `page=1&limit=30`，`.morebar` 里一颗「加载更多（已显示 n / 共 m 部）」，续拉下一页按 `id|番号` 去重后追加；`hasMore` 为假且不止一页时显示 `已加载全部 n 部` | `loadMoreFilms()` 同一套（页码存进页内缓存，切走只更新缓存不重绘），按钮 `:loading` 转圈 |
 * | 年份收敛：`years.length > 1` 才画 `.filmyears`，按钮 `全部 n`（还有下一页时带 `+`）+ 每年 `2025 6`（`opacity:.65` 的数字）；点击 `S.actorYear=y` | 同（保留 `全部 ` 后面那个空格与弱化数字）；筛选只作用于**已加载**的那几页，`hasMore` 时年份空态会提示「继续加载试试」 |
 * | 作品史接口 `apiGet('/actor', {name, page, limit:30})`（服务端分页；后端 `ACTOR_PAGE=30`、单页硬上限 50） | `api.get('plugin/actor', { params: { name, page, limit: FILM_PAGE } })`（契约 `GET /actor?name=&page=&limit=`，回 `page/limit/total/hasMore`） |
 * | ——（老实现**没有**，2026-10-13 加）「加载全部」 | `loadAllFilms()`：50/页（站点单页上限）、最多连拉 20 页 = 1000 部（对齐 javdb-cli `--all` 的口径）；每拉完一页就写回缓存、列表**当场**变长；在飞时同一颗按钮变「⏸ 停止」。翻页口径与偏移实测见 `ALL_LIMIT` / `ALL_MAX_PAGES` 的注释 |
 * | ——（老实现**没有**，2026-10-13 加）「回到顶部」 | 作品史里挂 `common/BackToTop.vue`：往下滑过 260px 才浮出（不默认显示），点一下平滑回顶；榜单栏挂同一颗 |
 * | ——（老实现**没有**，2026-10-15 加）**收藏演员列表滚动翻页** | 只渲染**前 60 位**，滚到底自动追加下一批（`composables/usePagedList.ts`：纯前端分段渲染，数据仍是 `store.favs` 全量）。与已入库列表同一套接入方式；作品史那份**服务端**分页（`loadMoreFilms` / `loadAllFilms`）一字未动 |
 * | ——（老实现**没有**，P2-5 加）收藏列表本地搜索与排序 | 搜索框按 `name` / `zh` / `aliasOf(name)` 大小写不敏感即时过滤；排序胶囊为 `收藏顺序` / `已订阅优先` / `按名称排序`。过滤与排序的结果交给同一个 `usePagedList` 分段渲染，不在这一层切片 |
 * | ——（老实现**没有**，P2-5 加）挑选弹窗按名字过滤 | 弹窗顶部按 `name` / `zh` 过滤 `pickerRows` 快照；「缓存命中时过滤已收藏」的既有逻辑不动 |
 * | 演员榜接口 `apiGet('/actors')` → `r.data.actors` | `api.get('plugin/actors')`，同样认 `{success, actors}` 与 `{success,data:{actors}}` 两种信封 |
 * | 页内缓存 `CACHE['page:actor:'+name]` / `CACHE['actors']`（跨栏目切换仍在，来回看演员不重抓） | 同名的模块级缓存（`Map` + `reactive`），组件卸载/重挂不掉 |
 *
 * 刻意**不做**（老实现也没有，或属于别的视图）：
 * - 不改抽屉/弹窗：老实现就是"同一视图内切换"，这里照做（设计文档 §6.1「番号/演员的跳转与抽屉行为一致」）；
 * - 不做规则编辑器（见上表 `subActorDialog` 一行）；
 * - 收藏卡右上角只画「已订阅」徽标（`ActorRow` 的 `subscribed` prop），不再画老实现的星标：
 *   收藏页每张卡都处于已收藏状态，星标不携带信息；
 * - 不加轮询：老演员页没有任何定时器。
 *
 * 与老实现的行为差异（都在下面各自位置有注释）：
 * 1. **订阅演员成功后不跳页**：老实现 `S.view='subs'; render()`。宿主合同（`switch` / `close` / `save` /
 *    `layout` / `action`）里没有"把数据台切到某一栏"的事件，要跳页得给壳加一个新事件 —— 本轮不扩合同，
 *    改为 `t.info` 指路「在「订阅」栏里可以看到它」；
 * 2. 老实现"弹窗开着时下面那层先不重绘"是 innerHTML 重建的权宜：Vue 里底层列表是响应式的，
 *    收藏成功会立刻反映到弹窗背后的「我的演员」网格（弹窗盖着，不打架）；
 * 3. **预热（S6-8 补齐）**：老实现里有三条"抢跑"，本视图的处理是 ——
 *    - **作品史详情抢跑**（搬）：老 `renderActorDetail` 末尾的 `prefetchCards(m, PREFETCH_N)`
 *      （前 6 部）与每行 `el.onmouseenter = () => prefetchDetail(num, id)` → 本文件用
 *      共用的 `composables/prefetchDetail.ts` 的预热器（串行 1 条 / 限量 6 / 命中
 *      `detailCache` 跳过），换演员或卸载即 `flush()`（队里没跑的丢掉、在飞的那条作废不落地）；
 *    - **头像预热**（搬）：老 `preload(S.favs.map(a => a.avatar))` → 同名手法的
 *      `warmImage()`，按老语义跳过空地址（见下面那条 watch 的注释）；
 *    - **封面预热**（故意不搬）：老 `preload(list.map(x => x.thumb))`，理由见下面那段注释。
 * 4. 未搬：`actorAvatarOf` 里 `cached('actor:'+name)` 那一档来自搜索弹窗
 *    —— 搜索弹窗已原生化（`detail/SearchDialog.vue`），但那份缓存键属于老 `CACHE`，未搬。
 *
 * **S6-7 收口**：`openFilm()` 已从"一句 t.info"换成 `emit('openMovie', {number, id})`
 * （壳接详情抽屉），并新增 `focusActor` prop 承接"详情/搜索里点演员 → 打开作品史"。
 */
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import ActorRow from '../common/ActorRow.vue'
import BackToTop from '../common/BackToTop.vue'
import EmptyState from '../common/EmptyState.vue'
import ErrorState from '../common/ErrorState.vue'
import PosterGridSkeleton from '../common/PosterGridSkeleton.vue'
import Thumb from '../common/Thumb.vue'
import { errorText, hostToast, type PluginApi } from '../../composables/usePluginApi'
import { splitActorName } from '../../composables/actorName'
import { cssUrl } from '../../composables/cssUrl'
import {
  fetchPagesConcurrently,
  hasMoreAfterFetch,
  mergePageProgress,
  type FetchPagesResult,
} from '../../composables/concurrentPages'
import { seedFromCard, type OpenMoviePayload } from '../../composables/detailSeed'
import { PREFETCH_N, createDetailPrefetcher, warmImage } from '../../composables/prefetchDetail'
import { actorPageCache, actorRankCache, putActorPage } from '../../composables/actorsCache'
import type { Cached } from '../../composables/actorsCache'
import { usePagedList } from '../../composables/usePagedList'
import type { PluginStore } from '../../composables/usePluginStore'
import type { FavActor } from '../../composables/storeTypes'
import { isSeenOrOwned, seenBadge, type SeenInfo } from '../../composables/filmMemory'

const props = withDefaults(
  defineProps<{
    /** 数据台单一数据源（`Console.vue` 建好后传进来）。 */
    store: PluginStore
    /** 本插件实例 id：给 `Thumb` 拼图片代理地址用。 */
    pluginId?: string
    /**
     * 宿主请求器：演员榜（`plugin/actors`）与演员作品史（`plugin/actor`）走它。
     * store 只暴露动作、不暴露底层请求器，而这两条是"页面级缓存 + 直接读形状"的读接口，
     * 与 S6-2/S6-3 用 `api` 补封面同一个理由。
     */
    api?: PluginApi | null
    /** 宿主 toast（`moviepilot:toast` 注入），拿不到时静默降级。 */
    toast?: unknown
    /**
     * 从别处（详情抽屉的演员行 / 搜索结果）指定要打开的作品史。
     *
     * 老实现 `openActor(name)`（`ui/views/actors.js`）由 `views/detail.js` 与 `views/search.js`
     * 直接调用，会顺手把 `S.view = 'actors'`、重置年份与展开态，再 `render()`。
     * 壳（`Console.vue`）负责前一半（切栏目 + 每次递增 `:key` 重挂本组件），
     * 后一半在这里：`watch(focusActor, …, {immediate:true})` → `openActor(name)`。
     *
     * 用"每次重挂"而不是"只改 prop"：`focusActor` 相同时（已经在看 A，再点一次 A）prop 不变，
     * watch 不会触发，而老实现会重新画一遍。
     */
    focusActor?: string
  }>(),
  { pluginId: '', api: null, focusActor: '' },
)

const emit = defineEmits<{
  /** 收藏 / 取消收藏 / 订阅成功：请壳刷新右栏「运行概况」（收藏演员计数只有 `/bootstrap` 读得到）。 */
  (event: 'refreshSide'): void
  /**
   * 点作品卡片：老 `openMovie(num, id)` 打开「影片详情」抽屉（S6-7 已原生化）。
   * 与发现榜单同一个事件名与载荷，壳统一接成 `DetailDrawer`。
   */
  (event: 'openMovie', payload: OpenMoviePayload): void
}>()

const t = hostToast(props.toast as any)

/**
 * 作品史按需加载（服务端分页）：首屏只抓一页（30 部），点「加载更多」再续拉下一页。
 *
 * 老实现曾是 `apiGet('/actor', {name})` 不带 limit → 后端 `--all` 全量：最多连抓 50 页
 * （20/页）≈ 35 秒，上千部的大牌演员还只能拿到 1000 部。现在与后端 `ACTOR_PAGE` 对齐，
 * 一页一付钱，翻页键即缓存键（`actor:<name>:p<page>:l<limit>`）。
 */
const FILM_PAGE = 30

// ---------- 接口 ----------

/** `GET plugin/actor` 返回的作品（后端 `_movie()`）。`filmRow` 用到的字段一个不少。 */
interface ActorMovie {
  number?: string
  /** 大图档（800×538 封套展开图）；演员页只有小图时后端会把同目录的 `covers/` 地址填进来。 */
  cover?: string
  thumb?: string
  title?: string
  date?: string
  cnsub?: boolean
  /** 磁力条数（0 也照画 `🧲 0`）。 */
  magnets?: number
  /** 已入库（Emby 库里命中）时存在；`filmRow` 只判真假。 */
  lib?: unknown
  /** javdb 内部 id（打开详情时回传）。 */
  id?: string
  /** 台账里已完成 / 正在下载（老载荷只有这两个布尔）。 */
  downloaded?: boolean
  downloading?: boolean
  /** 影片记忆投影（影片记忆 §5.2）：作品史行的状态标签由 `filmMemory.seenBadge()` 给。 */
  seen?: SeenInfo | null
}

/** 作品史行的状态标签（`!lib` 才有）：⏬下载中 / ⊘不收藏 / ✔曾下载 / ↺曾入库 / ✔已看过。 */
function filmTag(mv: ActorMovie) {
  return seenBadge(mv)
}

/** 标签语义色 → `.avh-tag--*` 样式类。 */
function filmTagClass(tone: string): string {
  if (tone === 'downloading') return 'avh-tag--dlg'
  if (tone === 'downloaded') return 'avh-tag--dl'
  if (tone === 'discarded') return 'avh-tag--disc'
  if (tone === 'emby_deleted') return 'avh-tag--del'
  return 'avh-tag--seen'
}

/** `GET plugin/actor` 返回的档案（后端 `api_actor` 的 `entity`）。 */
interface ActorEntity {
  name?: string
  zh?: string
  avatar?: string
  videos_count?: number | string
  age?: number | string
  birthday?: string
  height?: number | string
  cup?: string
  birthplace?: string
  instagram?: string
}

interface ActorPageData {
  entity?: ActorEntity
  movies?: ActorMovie[]
  /** 已拉到的页码（后端 `api_actor` 回传；续拉时 +1）。 */
  page?: number
  /** 每页条数（与后端 `ACTOR_PAGE` 一致）。 */
  limit?: number
  /** 站点记录总数（`entity.videos_count`）。 */
  total?: number
  /** 还有下一页。 */
  hasMore?: boolean
}

/**
 * 演员页缓存：`page:actor:<name>`（老 `CACHE['page:actor:'+name]`）。
 *
 * ⚠️ 真身在 `composables/actorsCache.ts`（**模块作用域**）。以前写在 `<script setup>` 顶层，
 * 注释写着"放模块级"，但那段代码会被编译进 `setup()` —— 每次切栏卸载重挂都得到一份空缓存，
 * 来回看同一个演员其实每次都在重抓（FND-012）。现在按插件实例取同一份，并带容量上限。
 */
const pageCache = actorPageCache<ActorPageData>(props.pluginId)

/** 演员榜缓存（老 `CACHE['actors']`）；`error` 非空表示上次抓失败过。同样按实例隔离。 */
const rankCache = actorRankCache(props.pluginId)

/** 老 `apiGet` 的等价：宿主 axios 抛错与业务 `success:false` 都折成一句话。 */
async function apiGet(
  path: string,
  params?: Record<string, string | number>,
): Promise<{ ok: true; payload: any } | { ok: false; message: string }> {
  const api = props.api
  if (!api || typeof api.get !== 'function') return { ok: false, message: '宿主请求器不可用' }
  try {
    const raw: any = await api.get(`plugin/${path}`, params ? { params } : undefined)
    const payload = raw && typeof raw === 'object' && 'success' in raw && 'data' in raw ? raw.data : raw
    if (payload && typeof payload === 'object' && payload.success === false) {
      return { ok: false, message: String(payload.message || payload.detail || '接口返回失败') }
    }
    return { ok: true, payload }
  } catch (err) {
    return { ok: false, message: errorText(err) }
  }
}

// ---------- 状态 ----------

const rootEl = ref<HTMLElement | null>(null)
/** 老 `S.actor`：非空 = 正在看这个演员的作品史（**同一个视图内切换**，不是抽屉）。 */
const actor = ref('')
/** 老 `S.actorYear`：`''` = 全部年份。 */
const actorYear = ref('')
/** 「加载更多」在飞（老实现只把按钮置灰改字，没有单独状态）。 */
const loadingMore = ref(false)
/** 「重试」转圈（老实现整块重绘，没有单独的 loading 态）。 */
const pageRetrying = ref(false)

/** 筛选栏当前年份（老 `const year = S.actorYear \|\| ''`）。 */
const year = computed(() => actorYear.value)

/** 收藏列表原样取（老实现直接 `S.favs.map(...)`，不过滤、不排序）。 */
const favs = computed<FavActor[]>(() =>
  Array.isArray(props.store.favs.value) ? props.store.favs.value : [],
)

/** 空数组也不画工具条（老实现 `.length ? 列表 : 空态`，两者互斥）。 */
const hasFavs = computed(() => favs.value.length > 0)

/** 收藏列表的搜索词：同时匹配原名、中文名与备注，大小写不敏感。 */
const favQuery = ref('')

/** 收藏列表的排序方式。 */
type FavSort = 'fav' | 'sub' | 'name'

/** 排序胶囊的取值与文案（顺序固定：收藏顺序在前）。 */
const FAV_SORTS: Array<{ key: FavSort; name: string }> = [
  { key: 'fav', name: '收藏顺序' },
  { key: 'sub', name: '已订阅优先' },
  { key: 'name', name: '按名称排序' },
]

/** 当前排序方式；默认沿用 `store.favs` 的原始顺序。 */
const favSort = ref<FavSort>('fav')

/**
 * 已开启新片订阅的演员原名集合（`type === 'actor'`）。
 *
 * 卡片右上角的「已订阅」徽标与「已订阅优先」排序共用这一份，避免在排序比较函数里
 * 反复遍历 `store.subs`。
 */
const subscribedActorNames = computed<Set<string>>(() => {
  const out = new Set<string>()
  const subs = Array.isArray(props.store.subs.value) ? props.store.subs.value : []
  for (const item of subs) {
    if (item.type !== 'actor') continue
    const name = String(item.name || '')
    if (name) out.add(name)
  }
  return out
})

/**
 * 该演员是否已开启新片订阅（`type === 'actor'`）。
 *
 * 判据与作品史里 `sub` 相同，只是入参换成列表项：本函数只读 `store.subs`，不发请求。
 */
function isActorSubscribed(name: string): boolean {
  const target = String(name || '')
  return target ? subscribedActorNames.value.has(target) : false
}

/**
 * 收藏列表的过滤与排序结果（先按搜索词过滤，再按 `favSort` 排序）。
 *
 * 过滤判据：`name`、`zh`、`aliasOf(name)` 三者任一包含搜索词即命中（大小写不敏感）；
 * 排序只重排副本，`收藏顺序` 保持 `store.favs` 的原始顺序不变。
 */
const visibleFavs = computed<FavActor[]>(() => {
  const keyword = String(favQuery.value || '').trim().toLowerCase()
  const rows = keyword
    ? favs.value.filter(item => {
        const name = String(item.name || '')
        return [name, String(item.zh || ''), aliasOf(name)].some(
          field => field.toLowerCase().indexOf(keyword) >= 0,
        )
      })
    : favs.value.slice()
  if (favSort.value === 'sub') {
    // 已订阅的排前面；`Array.prototype.sort` 稳定，同一档内仍保持收藏顺序。
    return rows.slice().sort((a, b) => {
      const left = isActorSubscribed(String(a.name || '')) ? 0 : 1
      const right = isActorSubscribed(String(b.name || '')) ? 0 : 1
      return left - right
    })
  }
  if (favSort.value === 'name') {
    // 名称取展示主位（与卡片、档案头同一份判据），中文名优先。
    return rows.slice().sort((a, b) => {
      const left = splitActorName(String(a.name || ''), String(a.zh || '')).primary
      const right = splitActorName(String(b.name || ''), String(b.zh || '')).primary
      return left.localeCompare(right, 'zh-Hans-CN')
    })
  }
  return rows
})

/**
 * 每批渲染多少位（用户口径 **60**，与 `usePagedList` 的默认值同数；这里显式写出来，
 * 以后这一栏想调批次只改这一处，别去动通用件的默认值 —— 与已入库列表同一个写法）。
 */
const FAVS_PAGE_SIZE = 60

/**
 * 收藏演员列表**分段渲染**（2026-10-15 加）：源数组是 `visibleFavs`（搜索与排序之后的那份，
 * 数据仍来自 `store.favs` 全量），这一层只决定"画多少" —— 首屏 60 位，
 * 滚到底自动追加下一批（见 `usePagedList.ts`）。
 *
 * 三条边界（与已入库列表同一套）：
 * 1. **不给后端加 `page`/`limit`**：收藏表本来就随 `/bootstrap` 一次取回，服务端分页留给"到几千条"那一版；
 * 2. **不改计数与预热语义**：`favs`（工具条那句「共 n 位」、`findFav`、头像预热都用它）一字未动，
 *    这里只拿 `visibleFavs` 的前缀；`ActorRow` 的 key 仍是 `item.name`；
 * 3. **收藏表或搜索词换身份 = 源数组换身份** → `usePagedList` 自动回到第一批（`shown` 重置为 60），
 *    不会出现"刷新回来一口气全画"。
 *
 * `hasMore` 在这里必须换名（本视图的作品史已有一个服务端分页的 `hasMore`，
 * 同名会把作品史的「加载更多 / 年份 + 号」一起改掉语义）。
 */
const {
  rows: pagedRows,
  shown: shownRows,
  total: pagedTotal,
  hasMore: hasMoreRows,
  sentinel,
} = usePagedList(visibleFavs, { pageSize: FAVS_PAGE_SIZE })

/** 末尾哨兵那行文案：还有下一批就报进度，到底了就说加载完了（单位跟工具条那句「位」一致）。 */
const pagedHint = computed(() => (
  hasMoreRows.value
    ? `已显示 ${shownRows.value} / ${pagedTotal.value} 位 · 继续下滑自动加载`
    : `已全部加载（${pagedTotal.value} 位）`
))

/** 老 `findFav(name)`：`S.favs.filter(f => f.name === name)[0] || null`。 */
function findFav(name: string): FavActor | null {
  return favs.value.filter(item => item.name === name)[0] || null
}

/**
 * 老 `actorAvatarOf(name)`：收藏里没有头像时逐个缓存在找。
 * 老实现还有一档 `cached('actor:'+name)`（搜索弹窗的缓存，`views/search.js`，本轮未迁移，见文件头）。
 */
function actorAvatarOf(name: string): string {
  const fav = findFav(name)
  if (fav && fav.avatar) return fav.avatar
  const rank = rankCache.data
  if (rank) {
    const hit = rank.filter(item => item.name === name)[0]
    if (hit && hit.avatar) return hit.avatar
  }
  const page = pageCache.get(`page:actor:${name}`)
  if (page && page.data && page.data.entity && page.data.entity.avatar) return page.data.entity.avatar
  return ''
}

/** 收藏卡片的头像：老实现 `a.avatar || actorAvatarOf(a.name)`。 */
function favAvatar(item: FavActor): string {
  return String(item.avatar || actorAvatarOf(String(item.name || '')))
}

// ---------- 演员自定义备注 ----------

/**
 * 备注表（`{演员原名: 备注}`）：来自 `/bootstrap` 的 `aliases`，与收藏是两张表
 * （没收藏的演员也能有备注），所以这里**只读 `store.aliases`**，不从 `favs` 派生。
 */
const aliases = computed<Record<string, string>>(() =>
  props.store.aliases && typeof props.store.aliases.value === 'object' && props.store.aliases.value
    ? props.store.aliases.value
    : {},
)

/** 查一位演员的备注；后端只回非空项，所以查不到就是没备注。 */
function aliasOf(name: string): string {
  return aliases.value[String(name || '')] || ''
}

/** 备注编辑弹窗（`null` = 没打开；值就是草稿，取消即丢弃，不写库）。 */
const aliasDraft = ref<string | null>(null)
const aliasSaving = ref(false)

function openAliasDialog(): void {
  if (!actor.value) return
  aliasDraft.value = aliasOf(actor.value)
}

async function saveAlias(): Promise<void> {
  const name = actor.value
  if (!name || aliasDraft.value === null || aliasSaving.value) return
  aliasSaving.value = true
  try {
    const res = await props.store.setAlias(name, aliasDraft.value)
    if (!res.ok) {
      t.warning('保存备注失败')
      t.info(res.message || '请稍后重试')
      return
    }
    // 用后端那句话：保存回「已保存备注 X」、清除回「已清除备注 X」，两条路径文案不同
    t.success(res.message || '已保存备注')
    t.info(name)
    aliasDraft.value = null
    // 不 emit('refreshSide')：右栏概况不显示备注，本地表已由响应里的 aliases 同步，不必整份刷新
  } finally {
    aliasSaving.value = false
  }
}

/** 「清除」= 存空串（后端删行）。草稿一并置空，弹窗接着显示"已无备注"的实况。 */
async function clearAlias(): Promise<void> {
  const name = actor.value
  if (!name || aliasSaving.value) return
  aliasDraft.value = ''
  await saveAlias()
}

// ---------- 收藏列表 / 作品史：数据 ----------

/** 当前演员页的缓存条目；`null` = 还在抓（老实现 `if (!entry)` 那一支）。 */
const pageEntry = computed<Cached<ActorPageData> | null>(() =>
  actor.value ? pageCache.get(`page:actor:${actor.value}`) || null : null,
)

/** 加载态：有演员名、缓存里还没这条。 */
const pageLoading = computed(() => !!actor.value && !pageEntry.value)

/** 错误态文案（老 `errHtml(entry.error, 'data-act="actor-retry"')`）。 */
const pageError = computed(() => (pageEntry.value ? pageEntry.value.error : ''))

const pageData = computed<ActorPageData>(() => (pageEntry.value ? pageEntry.value.data : {}))
const entity = computed<ActorEntity>(() => pageData.value.entity || {})
const movies = computed<ActorMovie[]>(() =>
  Array.isArray(pageData.value.movies) ? (pageData.value.movies as ActorMovie[]) : [],
)

/**
 * 档案头名称：判据在 `composables/actorName.ts`（与演员卡、详情抽屉同一份）。
 * 主位优先中文名；汉字艺名的中文名与原名相同，辅位为空串，绝不渲染第二行重复名称。
 */
const displayName = computed(() => splitActorName(entity.value.name || actor.value, entity.value.zh))

/** 是否已收藏（作品史里那颗按钮的文案与样式都看它）。 */
const faved = computed(() => !!findFav(actor.value))

/** 该演员的订阅（老 `S.subs.filter(s => s.type==='actor' && s.name===name)[0] || null`）。 */
const sub = computed(
  () =>
    (Array.isArray(props.store.subs.value) ? props.store.subs.value : []).filter(
      item => item.type === 'actor' && item.name === actor.value,
    )[0] || null,
)

/** 年份清单与各年计数：老实现按作品出现顺序收集（**只认 4 位数字前缀**）。 */
const yearInfo = computed(() => {
  const years: string[] = []
  const yearCount: Record<string, number> = {}
  movies.value.forEach(mv => {
    const value = String(mv.date || '').slice(0, 4)
    if (/^\d{4}$/.test(value)) {
      if (!yearCount[value]) {
        yearCount[value] = 0
        years.push(value)
      }
      yearCount[value] += 1
    }
  })
  return { years, yearCount }
})

/**
 * 「隐藏已看/在库」开关（影片记忆 §5.2）：与发现榜单同一套。开着时只画没经历过的作品 ——
 * 作品史动辄几百部，用户翻它多半就是在找"还没看过的"，这个开关比逐行看标签省事。
 */
const hideSeen = ref(false)

/** 年份筛选后的作品（老 `movies.filter(mv => String(mv.date||'').slice(0,4) === year)`）。 */
const list = computed<ActorMovie[]>(() => {
  const byYear = year.value
    ? movies.value.filter(mv => String(mv.date || '').slice(0, 4) === year.value)
    : movies.value
  // 「隐藏已看/在库」：本地过滤，年份计数与「加载更多」口径不动
  return hideSeen.value ? byYear.filter(mv => !isSeenOrOwned(mv)) : byYear
})

/** 站点还有下一页（后端 `hasMore`）。 */
const hasMore = computed(() => !!pageData.value.hasMore)

/** 站点记录总数：后端没给就退回已加载条数（老 `Number(d.total || 0) || movies.length`）。 */
const totalCount = computed(() => Number(pageData.value.total || 0) || movies.value.length)

/** 「作品史」标题：老实现把已加载数、站点总数与当前年份条数拼在同一行里。 */
const filmsTitle = computed(() => {
  const loaded = `作品史（按发行时间倒序，已加载 ${movies.value.length} 部`
  const site = totalCount.value > movies.value.length ? ` / 站点记录 ${totalCount.value} 部` : ''
  const scope = year.value ? `，${year.value} 年 ${list.value.length} 部` : ''
  return `${loaded}${site}${scope}）`
})

/** 「加载更多」按钮文案（老实现按有没有选年份分两句）。 */
const moreLabel = computed(() =>
  year.value
    ? `继续加载 ${FILM_PAGE} 部（往更早的年份找）`
    : `加载更多（已显示 ${movies.value.length} / 共 ${totalCount.value} 部）`,
)

/**
 * 当前筛选把**已加载的作品全筛掉了**（不是"真的没作品"）。
 *
 * `list` 是年份 + 「隐藏已看/在库」两层本地过滤的结果，而「加载更多」看的是服务端的
 * `hasMore`。以前只要 `list` 为空就进"这位演员暂无作品数据"那一支，连同底部的
 * 加载更多/加载全部一起藏掉 —— 开启「隐藏已看」的用户在第 1 页被筛空后**永远翻不到第 2 页**
 * （FND-016）。现在空态分两种说法，翻页条按 `hasMore` 单独判断、不跟着列表走。
 */
const filteredEmpty = computed(() => movies.value.length > 0 && list.value.length === 0)

/** 该年份没作品 / 这位演员没作品 / 已加载的部分里没有（还有下一页，老实现的三元四支）+ 本地筛掉的分支。 */
const filmsEmptyText = computed(() => {
  if (filteredEmpty.value) {
    return hasMore.value
      ? `已加载的 ${movies.value.length} 部都被「隐藏已看/在库」筛掉了，继续加载试试。`
      : '这个演员已加载的作品都已看过或在库（可关掉「隐藏已看/在库」查看）。'
  }
  if (!year.value) return '这位演员暂无作品数据。'
  if (hasMore.value) {
    return `已加载的 ${movies.value.length} 部里没有 ${year.value} 年的作品，继续加载试试。`
  }
  return '该年份没有作品记录。'
})

// ---------- 演员页：加载 / 导航 ----------

/**
 * 抓演员档案与作品史（老 `renderActorDetail` 里那次 `apiGet('/actor')`）。
 *
 * 失败：缓存里写 `{error}`（老 `put(key, {error})`）+ 两条 toast；
 * 成功：写 `{data}`。晚到的响应只影响缓存，界面按 `actor` 是否还停在这个人上自动决定画不画。
 */
async function loadPage(name: string, force = false): Promise<void> {
  const key = `page:actor:${name}`
  if (!force && pageCache.has(key)) return
  const res = await apiGet('actor', { name, page: 1, limit: FILM_PAGE })
  if (!res.ok) {
    putActorPage(props.pluginId, key, { error: res.message || '抓取失败，请稍后重试', data: {} })
    t.warning('演员抓取失败')
    t.info(res.message || '抓取失败，请稍后重试')
    return
  }
  putActorPage(props.pluginId, key, { error: '', data: (res.payload || {}) as ActorPageData })
}

/** 点演员卡片：老 `openActor(name)`（重置年份，页面滚回顶部）。 */
function openActor(name: string): void {
  const target = String(name || '')
  if (!target) return
  actor.value = target
  actorYear.value = ''
  allCapped.value = false        // 换了人，"一次拉满上限"那句提示是上一位的，收掉
  void loadPage(target)
  // 老实现 `const m = $('#main'); if (m) m.scrollTop = 0;` —— 壳的内容区就是滚动容器。
  void nextTick(() => rootEl.value?.scrollIntoView({ block: 'start' }))
}

/** `← 返回`：老 `S.actor = null; render()`（**不**重置年份，下次进别的演员才重置）。 */
function backToList(): void {
  actor.value = ''
}

/**
 * 作品史切人 / 拉到新档案时把备注草稿跟上去（弹窗开着换演员，草稿不能还停在上一人）。
 *
 * `flush:'sync'` 且**不**停用：`actor` 是同步改的，而备注可能在详情抽屉里刚被改过
 * （`store.aliases` 变了、`actor` 没变），只挂在 `actor` 上的 watch 不会触发。同步刷新
 * 才能保证渲染读草稿时它已经是当前人的值（异步刷新会先画一帧上一个人的备注）。
 */
watch(
  [actor, aliases],
  () => {
    if (aliasDraft.value === null) return
    aliasDraft.value = aliasOf(actor.value)
  },
  { flush: 'sync' },
)

/** 错误态「重试」：老 `actor-retry` → `delete CACHE['page:actor:'+S.actor]; render()`。 */
async function retryPage(): Promise<void> {
  const name = actor.value
  if (!name) return
  pageRetrying.value = true
  allCapped.value = false        // 重抓回第 1 页，「一次拉满上限」那句提示作废
  try {
    pageCache.delete(`page:actor:${name}`)
    await loadPage(name, true)
  } finally {
    pageRetrying.value = false
  }
}

/** 年份 tab：老 `S.actorYear = b.dataset.y; render()`。 */
function pickYear(value: string): void {
  actorYear.value = value
}

/** 某年份在已加载作品里的条数（老 `yearCountOf`）。 */
function yearCountOf(items: ActorMovie[], target: string): number {
  return items.filter(mv => String(mv.date || '').slice(0, 4) === target).length
}

/**
 * 续拉下一页作品史（老 `#btnMoreFilms`）：追加到已加载列表后面。
 *
 * 按 `id|番号` 去重——翻页期间站点新增作品会让整体位移，不去重就会看到重复卡片。
 * 整块由 Vue 重画，年份筛选跟着已加载的部分走；这一批里没有当前年份的作品时给个提示，
 * 免得看起来像没反应（老实现同样两条 toast）。
 */
async function loadMoreFilms(): Promise<void> {
  const name = actor.value
  const entry = pageEntry.value
  if (!name || !entry || loadingMore.value || allLoading.value) return
  const data = entry.data || {}
  // 页号必须配**同一页尺寸**（服务端偏移分页）：全量拉过之后 limit 是 50，接着就得用 50 翻
  const limit = Number(data.limit) || FILM_PAGE
  const page = (Number(data.page) || 1) + 1
  const before = year.value ? yearCountOf(movies.value, year.value) : 0
  loadingMore.value = true
  try {
    const res = await apiGet('actor', { name, page, limit })
    if (!res.ok) {
      t.warning('加载更多失败')
      t.info(res.message || '请稍后重试')
      return
    }
    const next = (res.payload || {}) as ActorPageData
    // 基准取缓存里那份列表（不是 `movies.value`）：请求在飞时用户可能已经换了演员或返回列表，
    // 那时 `movies.value` 已经是别人的列表，concat 会把两个人的作品混进同一条缓存。
    const base: ActorMovie[] = Array.isArray(data.movies) ? (data.movies as ActorMovie[]) : []
    const seen: Record<string, boolean> = {}
    base.forEach((x: ActorMovie) => {
      seen[`${x.id || ''}|${x.number || ''}`] = true
    })
    const add = (next.movies || []).filter(x => !seen[`${x.id || ''}|${x.number || ''}`])
    data.movies = base.concat(add)
    data.page = page
    data.hasMore = !!next.hasMore
    data.total = next.total || data.total
    data.entity = next.entity || data.entity
    // 换了续拉方式（手动一页页来），"一次拉满上限"那句提示就该收了
    allCapped.value = false
    if (actor.value !== name) return      // 已经切走了：只更新缓存
    if (year.value && yearCountOf(data.movies, year.value) === before) {
      t.warning('继续加载')
      t.info(`这一批没有 ${year.value} 年的作品，已加载 ${data.movies.length} 部`)
    }
  } finally {
    loadingMore.value = false
  }
}

// ---------- 「加载全部」：从最新一部一路拉到最旧一部（2026-10-13 加） ----------

/**
 * 全量模式每页条数 = 站点单页硬上限（后端 `ACTOR_PAGE_MAX = 50`，实测 50 条）。
 *
 * 为什么不沿用首屏那 30：站点是**服务端偏移分页**，`page` 与 `limit` 一起决定取哪一段。
 * 2026-10-13 实测（三上悠亜，站点记录 323 部）：`p1 l30` 正好是 `p1 l50` 的前 30 条，
 * 而 `p2 l50` 从第 51 条开始 —— 拿 `p1 l30` 去接 `p2 l50` 会**丢掉第 31–50 条**。
 * 所以全量一律 50/页、并且从第 1 页重来（首屏那 30 条本来就是它的前 30 条，等于原地加长）。
 */
const ALL_LIMIT = 50

/**
 * 一次「加载全部」最多连拉多少页 = 1000 部。
 *
 * 对齐 javdb-cli 自己 `--all` 的口径（`AllEntityMovies`：上限 50 页 × 20/页，官方注释写明
 * "上千部的大牌演员只能拿到 1000 部"）。不设上限的话，4000+ 部的演员会变成几分钟不停的请求。
 * 触顶不是失败：已拉到的留在界面上，给一句话，再点一次接着拉。
 */
const ALL_MAX_PAGES = 20

/**
 * 「加载全部」的并发窗口：最多同时在飞 3 页。
 *
 * 取 3 的理由：串行 20 页实测约 34 秒（每页一个 RTT）；窗口开到 3 能把这部分压降约 65%，
 * 而站点是**服务端偏移分页**、有速率限制，再往上（比如 6/8）就容易被限流甚至封 ——
 * 工具本身不改请求频率，只把「等 RTT」重叠起来。
 */
const ALL_CONCURRENCY = 3

/** 「加载全部」在飞 / 用户按了停止（当前这一页回来就收工）。 */
const allLoading = ref(false)
const allStop = ref(false)
/** 本次连拉了第几页（只用于触顶判定）。 */
const allPages = ref(0)
/** 触到一次连拉的上限停下来了（界面补一句"再点一次继续"）。 */
const allCapped = ref(false)

/** 「加载全部」按钮文案：在飞时是进度 + 停止（`⏸` 是实测能画出来的那个，`⏹` 在本机是空白方块）。 */
const allLabel = computed(() => {
  const loaded = movies.value.length
  const total = totalCount.value
  if (allLoading.value) {
    return total > loaded ? `⏸ 停止（已加载 ${loaded} / ${total} 部）` : `⏸ 停止（已加载 ${loaded} 部）`
  }
  if (total > loaded) return `⏬ 加载全部（还有 ${total - loaded} 部）`
  return '⏬ 加载全部'
})

/**
 * 「加载全部」：从第 1 页（或上次停下的下一页）一路拉到站点说没有为止。
 *
 * 与「加载更多」共用同一份页内缓存（`page:actor:<name>`），于是：
 * - 拉到第几页、每页多少条都记在缓存条目里，切走再回来接着拉，不重头再来；
 * - 每拉完一页就写回缓存 → 列表当场变长（不是等全部拉完才画）；
 * - 切走这位演员就停（`actor.value !== name`），已拉的留在他的缓存条目里，不污染别人的。
 *
 * 阶段五 05：翻页从「一页一页串行 await」换成 `fetchPagesConcurrently` 的**受控并发**
 * （窗口 3 页，20 页实测从约 34 秒降到十几秒）。三条语义一字不改：
 * - 顺序严格不乱（工具保证 `onProgress` 永远是连续前缀，所以列表永远按页码递增变长）；
 * - `ALL_LIMIT` / `ALL_MAX_PAGES` 触顶提示 / 断点续拉口径不变；
 * - 「⏸ 停止」与切走演员仍然立刻刹车（`shouldStop` 一为真就不再派发新页）。
 */
async function loadAllFilms(): Promise<void> {
  const name = actor.value
  const entry = pageEntry.value
  if (!name || !entry || loadingMore.value) return
  if (allLoading.value) {
    allStop.value = true                 // 在飞时再点一次 = 停止
    return
  }
  const data = entry.data || {}
  const loadedLimit = Number(data.limit) || FILM_PAGE
  const loadedPage = Number(data.page) || 1
  // 上次已经是全量口径（50/页）就接着下一页拉；否则从第 1 页重来（理由见 ALL_LIMIT）
  const resume = loadedLimit === ALL_LIMIT && loadedPage >= 1 && movies.value.length > 0
  const startPage = resume ? loadedPage + 1 : 1
  // 基准一律取"现在画出来的那一份"（重来时也一样）：新拉的页与它按 `id|番号` 求并集，
  // 于是**重来的那一瞬间列表不会变短**（先用 30/页拉到 60 部再点全量，头 50 部落地时仍是 60 部）。
  const base: ActorMovie[] = movies.value.slice()
  /** 去重键：与 `fetchPagesConcurrently` 的 `keyOf` 同一个函数（口径不许分叉）。 */
  const keyOf = (mv: ActorMovie): string => `${mv.id || ''}|${mv.number || ''}`
  /**
   * 累积结果（每推进一页重算一次）。
   *
   * **去重表不许提到回调外面**：`onProgress` 每次收到的 `items` 都是"第 1 页到当前页"的累计
   * 数组，跨调用共享的 `seen` 会让第 2 页回调把第 1 页全当重复项丢掉（FND-001）。
   * 合并口径收在 `mergePageProgress()`（每次调用自带局部 Set），这里只接结果。
   */
  let merged: ActorMovie[] = base

  allLoading.value = true
  allStop.value = false
  allCapped.value = false
  allPages.value = 0
  let result: FetchPagesResult<ActorMovie> | undefined
  try {
    result = await fetchPagesConcurrently<ActorMovie>(
      async (page: number) => {
        const res = await apiGet('actor', { name, page, limit: ALL_LIMIT })
        if (!res.ok) return { ok: false as const, message: res.message || '请稍后重试' }
        const next = (res.payload || {}) as ActorPageData
        // 页级元信息（总数 / 档案）当场写回缓存：即使某一页失败中断，已拿到的分页状态也自洽。
        // **`hasMore` 不在这里写**：三页并发时，慢的第 2 页晚回来会把末页的"到底"覆写成 true
        // （FND-001）。它在整轮结束后按汇总结果落定（见下面 `hasMoreAfterFetch()`）。
        data.limit = ALL_LIMIT
        data.total = Number(next.total || 0) || data.total
        data.entity = next.entity || data.entity
        return {
          items: Array.isArray(next.movies) ? next.movies : [],
          hasMore: !!next.hasMore,
          total: Number(next.total || 0) || undefined,
        }
      },
      {
        startPage,
        maxPages: ALL_MAX_PAGES,
        concurrency: ALL_CONCURRENCY,
        keyOf,
        // 切走演员 / 返回列表：立刻停发新页（已在飞的照常收，不会留悬挂 Promise）
        shouldStop: () => allStop.value || actor.value !== name,
        // 边抓边显示：每推进一页就写回缓存 → 列表当场变长，且**顺序严格不乱**
        onProgress: (items, page, pages) => {
          merged = mergePageProgress(base, items, keyOf)
          data.movies = merged
          data.page = page
          allPages.value = pages
        },
      },
    )
  } finally {
    allLoading.value = false
    allStop.value = false
  }

  // 缓存里的“已拉到的页码”与分页标志都要跟最终结果对齐（触顶 / 停止时也要能接着拉）：
  // `onProgress` 已经逐页写过一次，这里再写一遍是为了让“一页都没推进”的收尾
  // （第 1 页就报错）也不会把 `data.movies` 写成一个半成品。
  data.movies = merged
  data.hasMore = hasMoreAfterFetch(result)
  allCapped.value = !!result?.capped

  if (result?.error) {
    t.warning(allPages.value ? '「加载全部」中断' : '「加载全部」失败')
    t.info(result.error)
  }
  if (actor.value !== name) return
  if (result?.stopped) t.info(`已停止，共加载 ${merged.length} 部`)
  if (allCapped.value) {
    t.info(`已一次拉满 ${ALL_MAX_PAGES * ALL_LIMIT} 部，再点「加载全部」可以继续`)
  }
}

// ---------- 收藏动作 ----------

/** 收藏/取消收藏的 toast 文案（老 `addFav` / `delFav` 那两句 title + 正文）。 */
async function setFav(name: string, zh: string, avatar: string, next: boolean): Promise<boolean> {
  if (next) {
    const res = await props.store.addFav(name, zh, avatar)
    if (!res.ok) {
      t.warning('收藏失败')
      t.info(res.message || '请稍后重试')
      return false
    }
    t.success('已收藏')
    t.info(`${name} 会出现在「我的演员」里`)
    emit('refreshSide')
    return true
  }
  const res = await props.store.delFav(name)
  if (!res.ok) {
    t.warning('取消收藏失败')
    t.info(res.message || '请稍后重试')
    return false
  }
  t.warning('已取消收藏')
  t.info(name)
  emit('refreshSide')
  return true
}

/** 作品史里那颗 `☆/★`：老 `toggleFav(name, e.avatar || '')`。 */
async function toggleFav(): Promise<void> {
  const name = actor.value
  if (!name) return
  const wasFav = !!findFav(name)
  const avatar = String(entity.value.avatar || '') || actorAvatarOf(name)
  await setFav(name, String(entity.value.zh || ''), avatar, !wasFav)
}

/** 订阅该演员的新片（老 `subActorDialog` 剥掉规则编辑器后的那一半）。 */
const subscribing = ref(false)

async function subscribeActor(): Promise<void> {
  const name = actor.value
  if (!name || sub.value || subscribing.value) return
  subscribing.value = true
  try {
    const res = await props.store.subscribeNumber(name, 'actor')
    if (!res.ok) {
      t.warning('订阅失败')
      t.info(res.message || '请稍后重试')
      return
    }
    // 老实现：订阅成功顺手把演员加进收藏（`if (!findFav(name)) addFav(name, zh, avatar)`）。
    if (!findFav(name)) {
      await props.store.addFav(name, String(entity.value.zh || ''), String(entity.value.avatar || ''))
    }
    t.success('订阅已创建')
    t.info(`${name} · 在「订阅」栏里可以看到它`)
    emit('refreshSide')
  } finally {
    subscribing.value = false
  }
}

// ---------- 「检查她的新片」：与 S6-4 订阅页同一段 `runCheck` ----------

/** 请求在飞（按钮转圈并禁用）。 */
const checking = ref(false)

/** 老 `runCheck(name)`：**先**提示正在检查，**再**发请求；限流是业务结果不是失败。 */
async function checkActor(): Promise<void> {
  const name = actor.value
  if (!name || checking.value) return
  checking.value = true
  t.info(`正在检查 ${name}`)
  try {
    const res = await props.store.runCheck(name)
    if (!res.ok) {
      t.warning(`检查失败：${res.message || '请稍后重试'}`)
      return
    }
    if (res.kind === 'limited') {
      t.warning(res.message || '距上次检查不足间隔，已跳过')
    } else {
      t.success('检查完成')
      t.info(res.message || '检查完成')
    }
    emit('refreshSide')
  } finally {
    checking.value = false
  }
}

// ---------- 作品卡片 ----------

/**
 * 卡片封面图源：**优先 javdb 的大图档 `cover`，没有才退回小竖图 `thumb`**（2026-10-21）。
 *
 * 为什么换：`thumb` 实测只有 147×200 / 约 11 KB，而卡片盒子是 216 px 宽起、2× 屏要 432 物理像素，
 * 放大 2.5 倍以上必然糊。`cover` 是 800×538 的封套展开图（封底 | 书脊 | 封面），配合盒子上的
 * `object-fit: cover` + `object-position: 100%`（贴右，`Thumb` 的 `--thumb` 变体）取回最右边
 * 约 377×538 那段封面 —— 2× 屏下几乎 1:1，画面与老实现那张竖图同源，只是清楚得多。
 * 榜单/搜索的卡片（`NumCard`）早在 2026-10-13 就是这个口径，当时漏了这里。
 * 代价与榜单一致：单图约 11 KB → 约 118 KB（浏览器 30 天缓存 + NAS 图片缓存，只付一次）。
 */
function filmCover(mv: ActorMovie): string {
  return String(mv.cover || mv.thumb || '')
}

/** `.pic` 的内联 `--bg`（模糊底，用同一张图；有封面才给）。 */
function picStyle(mv: ActorMovie): Record<string, string> | undefined {
  const src = filmCover(mv)
  if (!src) return undefined
  return { '--bg': `url('${cssUrl(src)}')` }
}

/** 行 key：老实现按数组顺序画（`data-i`）；这里用番号 + 下标，避免刷新时行被重建。 */
function filmKey(mv: ActorMovie, index: number): string {
  return `${mv.number || ''}#${index}`
}

/**
 * 点作品卡片：老 `openMovie(num, id)` 打开「影片详情」抽屉。
 * S6-7 之前抽屉还没原生化，这里只给一句 `t.info`；现在把番号与 javdb id 交给壳
 * （事件名与载荷和 `DiscoverView` 完全一致，壳只接一处）。
 */
function openFilm(mv: ActorMovie): void {
  const num = String(mv.number || '')
  if (!num) return
  // 作品卡片现成的封面 / 片名 / 演员 / 发行日顺带交给抽屉当种子摘要（阶段五 05）
  emit('openMovie', { number: num, id: String(mv.id || ''), seed: seedFromCard(mv) })
}

// ---------- 详情抢跑 / 头像预热（老 `renderActorDetail` 末尾那三行） ----------

/**
 * 作品史详情的后台抢跑（老 `prefetchCards(m, PREFETCH_N)` ＋ 每行
 * `el.onmouseenter = () => prefetchDetail(num, id)`）。
 *
 * 队列纪律全在 `composables/prefetchDetail.ts`（与发现榜单**同一套**）：
 * 串行 1 条 / 限量 `PREFETCH_N` / 命中 `detailCache` 跳过 / 已在飞不重复发；
 * 这里只负责"什么时候排"和"什么时候取消"。
 *
 * **一份队列一个组件实例**（`createDetailPrefetcher()` 在 `setup` 里建）：
 * 壳用 `:key="actors:${actorNonce}"` 挂本视图（详情抽屉里点演员会 `actorNonce++`），
 * 换演员时是"旧实例卸载 + 新实例挂载"。队列若放模块级，旧实例卸载时的 `flush()`
 * 会把新实例刚排进去的作品史任务一起清掉。
 */
const prefetcher = createDetailPrefetcher(() => props.api)

/** 鼠标进入某一行作品：老 `onmouseenter` 抢跑（点下去时多半已经在路上）。 */
function prefetchFilm(mv: ActorMovie): void {
  prefetcher.enqueue(mv.number, mv.id)
}

/**
 * 作品史列表变化时补一轮抢跑：老实现每次 `renderActorDetail` 末尾都跑一次
 * `prefetchCards(m, PREFETCH_N)`（前 6 部）。这里的 `list` 就是当时铺出来的那批
 * （年份筛选后的全部，抢跑仍只取前 6 部）；切年份 / 续拉下一页会重算 → 重新排一轮，
 * 已在缓存里的那些会被 `enqueue` 静默跳过。
 *
 * 老实现预热的是**全部**铺出来的卡片，这里同样把 `list` 交出去（`enqueueMany` 自己截前 N）。
 */
watch(
  list,
  items => prefetcher.enqueueMany(items, PREFETCH_N),
  { immediate: true },
)

/**
 * 换演员 / 离开视图：把在途与排队的抢跑**作废**。
 *
 * 老实现没有这一步（它靠"缓存按番号存、旧响应落地也无所谓"），但作品史的抢跑是
 * "为当前这个人准备的"：换人之后旧任务既占串行位、又会白起 javdb 子进程。
 * `flush()` 之后队里没跑的丢掉；正在飞的那条回来时会被代数闸门拦下、**不写进 `detailCache`**。
 *
 * 为什么不在 `openActor` / `backToList` 里先调一次：`actor` 的 watch 是 `pre` 刷新的，
 * 这两个函数同步设完 `actor` 就立刻 `loadPage()`（异步），flush 与 `pageCache` 的写入
 * 不在同一时刻，放在 watch 里才和"界面真的换了人"同一拍。
 */
watch(actor, () => prefetcher.flush())
onUnmounted(() => prefetcher.flush())

/**
 * 封面预热：老 `preload(list.map(x => x.thumb))` —— **故意不搬**（任务里允许，理由如下，实测过）。
 *
 * 1. **老实现确实有事可做，但新实现的事已经由 `<Thumb lazy>` 干了**：真机实测
 *    （`?mode=real`，1440×960，某位演员 12 部作品）首屏只看得到前 6 张，后 6 张要滚下去；
 *    老实现把它们全拉一遍，图确实"滚到就有"。新实现每张封面都是 `<Thumb lazy>`，
 *    滚到那一刻才开始取 —— 用户看到的差别是"滚过去会不会白一下"，不是"能不能看"。
 * 2. **会跟详情抢跑抢连接位（这条是决定性的）**：详情预热是**串行 1 条**、每条要起一个
 *    javdb 子进程（老实现注释：不并发压多个子进程），抢跑的全部价值就是"点开详情秒开"；
 *    封面预热会把浏览器对同站的连接位分走。不该为了"滚过去不白一下"去挤"点开要等几秒"。
 * 3. **预热的是原始地址、真正用的可能是代理**：`Thumb` 直连失败会回落到插件 `/img` 代理；
 *    老地址多半带 `images.projectjav.com`（该图床对 Referer 挑剔），直连 403 时预热等于白发一次请求。
 *
 * 真要恢复，就该连"代理地址"一起预热（那需要把 `Thumb` 的回落链也抽成小件），不是照抄一行。
 */

/**
 * 头像预热：老 `renderActors` 末尾的 `preload(S.favs.map(a => a.avatar))`。
 *
 * **与老实现的差异（有意）**：老实现预热的是 `S.favs` 里的原字段；这里预热的是
 * `favAvatar(item)` —— 即画在卡片上的那个地址（老实现要先 `actorAvatarOf` 回落，
 * 收藏里 `avatar` 为空时它画的和预热的根本不是同一个 URL）。空地址照样跳过（老 `preload` 的 `if (u)`）。
 *
 * `watch(…, {immediate:true})` 而不是只在新收藏进来时预热：落回链（收藏 → 演员榜 → 档案页）
 * 是"晚一步才有地址"的，`favAvatar` 变了再补一次，才对得上老实现"每次 `renderActors` 都跑一遍"。
 *
 * 实测备注（`?mode=real`，2026-10-10）：真机 8 位收藏的 `favs[].avatar` **都非空**
 * （各 ~97–98 字符的代理地址），所以这一条在真机上是真的有事可做：
 * 8 条 `new Image()`、8 个头像地址各被请求 1 次（与 `<Thumb>` 的取图去重，没有重复请求）。
 *
 * ⚠️ 2026-12 修（FND-018）：**只预热当前已渲染的那一批**（`pagedRows`，首屏 60 位），
 * 不再是全量 `favs` —— 几百位收藏会在首屏立刻打出几百条头像请求，`usePagedList` 的
 * 60 条分页节流等于白做，还会把代理与宿主连接池一起挤爆。滚到下一批时自动为新的一批预热。
 */
watch(
  () => pagedRows.value.map(item => favAvatar(item)).join('\n'),
  () => pagedRows.value.forEach(item => warmImage(favAvatar(item))),
  { immediate: true },
)

// ---------- 演员榜挑选弹窗 ----------

const pickerOpen = ref(false)
const pickerLoading = ref(false)
/** 弹窗正文的错误态（老 `errHtml(ent.error, 'data-act="picker-retry"')`）。 */
const pickerError = ref('')
/**
 * 弹窗里那份**名单快照**：老实现只在 paint 时按 `!findFav()` 过滤一次，
 * 之后加的收藏只把那张卡就地改成 `✓ 已收藏`（不会从弹窗里消失）。
 */
const pickerRows = ref<FavActor[]>([])
/** 挑选弹窗的搜索词：按原名与中文名过滤快照，大小写不敏感。 */
const pickerQuery = ref('')
/** 本次弹窗里加成功的名字（老实现就地改 DOM；Vue 里改成这份记录驱动 `favorited`）。 */
const pickerAdded = ref<string[]>([])
/** 正在加收藏的名字（防重复点击）。 */
const addingName = ref('')

/** 卡片是否已是收藏态：快照里加过的，或当前收藏列表里已有的（老 `findFav` 判定）。 */
function pickerFaved(name: string): boolean {
  return pickerAdded.value.indexOf(name) >= 0 || !!findFav(name)
}

/**
 * 弹窗里实际渲染的名单：`pickerRows` 快照按搜索词过滤后的结果。
 *
 * 只过滤快照本身，不重新抓榜、也不改变「已收藏不入榜」的口径（那一层在 `loadRank`）。
 */
const pickerFiltered = computed<FavActor[]>(() => {
  const keyword = String(pickerQuery.value || '').trim().toLowerCase()
  if (!keyword) return pickerRows.value
  return pickerRows.value.filter(item =>
    [String(item.name || ''), String(item.zh || '')].some(
      field => field.toLowerCase().indexOf(keyword) >= 0,
    ),
  )
})

/** 抓演员榜（老 `openActorPicker` 里那次 `apiGet('/actors')` + `put('actors', …)`）。 */
async function loadRank(force: boolean): Promise<void> {
  if (!force && rankCache.data) {
    // 缓存命中同样按「未收藏」过滤：首次加载与二次打开的快照语义必须一致，
    // 否则缓存里已收藏的演员会在第二次打开弹窗时重新出现。
    pickerRows.value = rankCache.data.filter(item => !findFav(item.name))
    return
  }
  pickerLoading.value = true
  pickerError.value = ''
  const res = await apiGet('actors')
  pickerLoading.value = false
  if (!res.ok) {
    const message = res.message || '演员榜抓取失败，请稍后重试'
    rankCache.data = null
    rankCache.error = message
    pickerError.value = message
    t.warning('演员榜抓取失败')
    t.info(res.message || '请稍后重试')
    return
  }
  const payload = (res.payload || {}) as Record<string, any>
  const rawList = Array.isArray(payload.actors)
    ? payload.actors
    : Array.isArray(payload.data && payload.data.actors)
      ? payload.data.actors
      : []
  const rankList: FavActor[] = rawList
    .filter((item: any) => item && typeof item === 'object')
    .map((item: any) => ({
      name: String(item.name || ''),
      zh: String(item.zh || ''),
      avatar: String(item.avatar || ''),
    }))
    .filter((item: FavActor) => !!item.name)
  rankCache.error = ''
  rankCache.data = rankList
  // paint 时过滤一次（老 `avail`），把结果当快照用。
  pickerRows.value = rankList.filter(item => !findFav(item.name))
}

/** `➕ 添加演员` / 空态里的 `➕ 从演员榜挑选`：老 `openActorPicker()`。 */
async function openPicker(): Promise<void> {
  pickerOpen.value = true
  pickerAdded.value = []
  pickerQuery.value = ''
  await loadRank(false)
}

/** 弹窗里的「重试」：老 `delete CACHE['actors']; openActorPicker()`（弹窗不关，就地把正文换成加载态）。 */
async function retryRank(): Promise<void> {
  rankCache.data = null
  rankCache.error = ''
  pickerAdded.value = []
  pickerQuery.value = ''
  await loadRank(true)
}

/** 点挑选卡：老 `addFav(card.dataset.n, zh, av)` + 就地改成 `✓ 已收藏`。 */
async function pickAdd(row: FavActor): Promise<void> {
  const name = String(row.name || '')
  if (!name || pickerFaved(name) || addingName.value) return
  addingName.value = name
  try {
    const ok = await setFav(name, String(row.zh || ''), String(row.avatar || ''), true)
    if (ok) pickerAdded.value = [...pickerAdded.value, name]
  } finally {
    addingName.value = ''
  }
}

// ---------- 外部指定演员（详情抽屉 / 搜索结果 → 壳下传） ----------

/**
 * 老实现 `openActor(name)` 由 `views/detail.js` 与 `views/search.js` 直接调用：重置年份与
 * 展开态、抓作品史、页面滚回顶部。壳负责"切到「我的演员」栏"，这里负责余下的同一段行为。
 *
 * `immediate: true`：壳每次都用新的 `:key` 重挂本组件，`focusActor` 在挂载那一刻就已经有值，
 * 不带 immediate 的话那次 watch 根本不会跑。
 */
watch(
  () => props.focusActor,
  name => {
    if (name) openActor(name)
  },
  { immediate: true },
)
</script>

<template>
  <div ref="rootEl" class="avh-actors-view">
    <!-- 演员作品史：**同一个视图内切换**（老 `S.actor` 非空 → `renderActorDetail`），不是抽屉/弹窗 -->
    <template v-if="actor">
      <div class="avh-actors__toolbar">
        <v-btn variant="outlined" size="small" @click="backToList">← 返回</v-btn>
      </div>

      <!-- 作品史首屏：与真实卡片同列宽（216px）的骨架网格，避免从一行文字跳变成整屏卡片 -->
      <PosterGridSkeleton v-if="pageLoading" :count="12" :min-width="216" />

      <ErrorState
        v-else-if="pageError"
        :message="pageError"
        :retrying="pageRetrying"
        @retry="retryPage"
      />

      <template v-else>
        <div class="avh-profile">
          <div class="avh-profile__av">
            <Thumb :src="entity.avatar" :alt="actor" :plugin-id="pluginId" />
          </div>
          <div class="avh-profile__main">
            <!-- 主位（大字）：有中文名就上中文名，没有才退回原名 —— 备注永远进不来（老实现的 `/ zh` 斜杠后缀已取消） -->
            <h2 class="avh-profile__name">{{ displayName.primary }}</h2>
            <!-- 辅位（小字）：仅当中文名与原名不是同一个名称时才渲染；同名（汉字艺名）不渲染第二行 -->
            <div v-if="displayName.secondary" class="avh-profile__zh">{{ displayName.secondary }}</div>
            <!-- 附加行：备注独立成行（更小更浅），有才画 —— 空行会把档案头撑高，有无备注两块就对不齐了 -->
            <div v-if="aliasOf(actor)" class="avh-profile__alias">{{ aliasOf(actor) }}</div>
            <div class="avh-kv">
              <span v-if="entity.videos_count" class="avh-kv__item"><b>作品</b>{{ entity.videos_count }}</span>
              <span v-if="entity.age" class="avh-kv__item"><b>年龄</b>{{ entity.age }}</span>
              <span v-if="entity.birthday" class="avh-kv__item"><b>生日</b>{{ entity.birthday }}</span>
              <span v-if="entity.height" class="avh-kv__item"><b>身高</b>{{ entity.height }}cm</span>
              <span v-if="entity.cup" class="avh-kv__item"><b>罩杯</b>{{ entity.cup }}</span>
              <span v-if="entity.birthplace" class="avh-kv__item"><b>出身</b>{{ entity.birthplace }}</span>
              <span v-if="entity.instagram" class="avh-kv__item"><b>IG</b>{{ entity.instagram }}</span>
              <span class="avh-kv__item"><b>本次返回作品</b>{{ movies.length }} 部</span>
            </div>
            <!-- 操作按钮按主次分层：订阅新片与检查新片走主色，收藏与备注为轮廓辅助 -->
            <div class="avh-acts">
              <v-btn
                :color="sub ? undefined : 'primary'"
                :variant="sub ? 'outlined' : 'flat'"
                size="small"
                :loading="subscribing"
                :disabled="!!sub || subscribing"
                @click="subscribeActor"
              >{{ sub ? '✓ 已订阅新片' : '📌 订阅该演员的新片' }}</v-btn>
              <v-btn
                color="primary"
                variant="tonal"
                size="small"
                :loading="checking"
                @click="checkActor"
              >⚡ 检查她的新片</v-btn>
              <v-btn variant="outlined" size="small" @click="toggleFav">
                {{ faved ? '★ 已收藏' : '☆ 收藏该演员' }}
              </v-btn>
              <v-btn variant="outlined" size="small" @click="openAliasDialog">✎ 备注</v-btn>
            </div>
          </div>
        </div>

        <div class="avh-secttl">{{ filmsTitle }}</div>

        <!-- 年份收敛：只有多于一个年份才画（老 `years.length > 1`） -->
        <div v-if="yearInfo.years.length > 1" class="avh-filmyears">
          <!-- 文案与老实现逐字一致：`全部 18`（还有下一页时带一个 `+`），年按钮是 `2025 6` -->
          <button
            type="button"
            :class="{ 'avh-filmyears__on': !year }"
            :aria-pressed="!year"
            @click="pickYear('')"
          >全部 {{ movies.length }}{{ hasMore ? '+' : '' }}</button>
          <button
            v-for="y in yearInfo.years"
            :key="y"
            type="button"
            :class="{ 'avh-filmyears__on': year === y }"
            :aria-pressed="year === y"
            @click="pickYear(y)"
          >{{ y }}<span class="avh-filmyears__n">{{ ' ' + yearInfo.yearCount[y] }}</span></button>
        </div>
        <!-- 「隐藏已看/在库」（影片记忆 §5.2）：年份条旁的轻量开关，本地过滤 -->
        <label
          class="avh-filmyears__hide"
          title="隐藏已在库、曾下载或有影片记忆（看过 / 不收藏）的作品"
        >
          <input v-model="hideSeen" type="checkbox" class="avh-filmyears__hidebox" />
          隐藏已看/在库
        </label>

        <template v-if="list.length">
          <div class="avh-films">
            <div
              v-for="(mv, index) in list"
              :key="filmKey(mv, index)"
              class="avh-film"
              :title="mv.title || mv.number || ''"
              role="button"
              tabindex="0"
              :aria-label="`打开 ${mv.number || '影片'} 详情`"
              @click="openFilm(mv)"
              @keydown.enter.prevent="openFilm(mv)"
              @keydown.space.prevent="openFilm(mv)"
              @mouseenter="prefetchFilm(mv)"
            >
              <div class="avh-film__pic" :style="picStyle(mv)">
                <Thumb
                  variant="thumb"
                  :src="filmCover(mv)"
                  :alt="mv.number || ''"
                  :plugin-id="pluginId"
                />
              </div>
              <div class="avh-film__ft">
                <div class="avh-film__fn">{{ mv.number || '' }}</div>
                <div v-if="mv.title" class="avh-film__ftt">{{ mv.title }}</div>
                <div class="avh-film__fd">
                  <span>{{ mv.date || '' }}</span>
                  <span class="avh-tag" :class="{ 'avh-tag--on': !!mv.cnsub }">
                    {{ mv.cnsub ? '中字' : '无中字' }}
                  </span>
                  <span>🧲 {{ mv.magnets || 0 }}</span>
                  <span v-if="mv.lib" class="avh-tag avh-tag--lib">已入库</span>
                  <!-- 状态标签（影片记忆 §5.2）：⏬下载中 / ⊘不收藏 / ✔曾下载 / ↺曾入库 / ✔已看过，悬停给详情 -->
                  <span
                    v-if="filmTag(mv)"
                    class="avh-tag"
                    :class="filmTagClass(filmTag(mv)?.tone || '')"
                    :title="filmTag(mv)?.tooltip || ''"
                  >{{ filmTag(mv)?.text || '' }}</span>
                </div>
              </div>
            </div>
          </div>
        </template>

        <!-- 当前页被本地筛选清空时的说明（真没作品 / 已筛掉两种情况，文案在 `filmsEmptyText`） -->
        <EmptyState v-if="!list.length" :text="filmsEmptyText" />

        <!--
          加载更多（老 `.morebar`）+ 加载全部（2026-10-13 加）：**只要站点还有下一页就画**。
          以前它长在 `v-if="list.length"` 里，本地筛选把当前页筛空时会和列表一起消失 ——
          用户既看到"暂无作品"，又没有任何入口去翻第 2 页（FND-016）。
        -->
        <div v-if="hasMore" class="avh-morebar">
          <v-btn
            variant="outlined"
            size="small"
            :loading="loadingMore"
            :disabled="allLoading"
            @click="loadMoreFilms"
          >
            {{ moreLabel }}
          </v-btn>
          <!-- 全量拉：一次 50/页、最多 20 页（1000 部）；在飞时这颗按钮就是「停止」 -->
          <v-btn
            :variant="allLoading ? 'outlined' : 'tonal'"
            :color="allLoading ? 'warning' : 'primary'"
            size="small"
            :disabled="loadingMore"
            @click="loadAllFilms"
          >
            {{ allLabel }}
          </v-btn>
        </div>
        <div v-if="allCapped" class="avh-morebar">
          <span class="avh-hint avh-morebar__tip">
            已一次拉满 {{ ALL_MAX_PAGES * ALL_LIMIT }} 部，
            再点一次「加载全部」可以接着往下拉。
          </span>
        </div>
        <div v-else-if="!hasMore && movies.length > FILM_PAGE" class="avh-morebar">
          <span class="avh-hint">已加载全部 {{ movies.length }} 部</span>
        </div>
      </template>
    </template>

    <!-- 我的演员：**只显示收藏的**（老 `renderActors`） -->
    <template v-else>
      <template v-if="hasFavs">
        <div class="avh-actors__toolbar">
          <span class="avh-hint">共 {{ favs.length }} 位</span>
          <!-- 本地即时搜索：原名 / 中文名 / 备注三处任一命中即过滤，结果仍交给 usePagedList 分段渲染 -->
          <v-text-field
            v-model="favQuery"
            class="avh-actors__search"
            density="compact"
            variant="outlined"
            hide-details
            clearable
            single-line
            prepend-inner-icon="mdi-magnify"
            placeholder="搜索演员原名 / 中文名 / 备注…"
            aria-label="按演员原名、中文名或备注过滤收藏"
          />
          <!-- 排序胶囊：作用在过滤后的列表上，`收藏顺序` 保持 store.favs 的原始顺序 -->
          <div class="avh-favsort">
            <button
              v-for="item in FAV_SORTS"
              :key="item.key"
              type="button"
              :class="{ 'avh-favsort__on': favSort === item.key }"
              :aria-pressed="favSort === item.key"
              @click="favSort = item.key"
            >{{ item.name }}</button>
          </div>
          <div class="avh-actors__spacer" />
          <v-btn variant="outlined" size="small" @click="openPicker">➕ 添加演员</v-btn>
        </div>
        <!--
          列表源是 `pagedRows`（`usePagedList` 的已渲染段，首屏 60 位），**不是**全量的 `favs`；
          工具条那句「共 n 位」仍按全量算（分段渲染不改计数口径）。
          卡片不传 `favorited`：收藏页每张卡都是已收藏，星标不携带信息；已开启新片订阅的演员
          由 `subscribed` 在右上角画「已订阅」徽标。
        -->
        <div class="avh-actors">
          <ActorRow
            v-for="item in pagedRows"
            :key="item.name"
            :name="String(item.name || '')"
            :zh="item.zh || ''"
            :avatar="favAvatar(item)"
            :plugin-id="pluginId"
            :alias="aliasOf(String(item.name || ''))"
            :subscribed="isActorSubscribed(String(item.name || ''))"
            @select="openActor"
          />
        </div>

        <!-- 搜索无命中：网格为空时给一句说明，避免只剩末尾哨兵那行进度提示 -->
        <div v-if="!visibleFavs.length" class="avh-hint avh-actors__empty">没有匹配的演员。</div>

        <!--
          末尾哨兵（`usePagedList` 的 `sentinel`，2026-10-15 加）：
          滚到底自动追加下一批就靠它往上找**真正在滚的那一层**（判定照抄 `common/BackToTop.vue`），
          所以它**必须待在滚动层内部**，不能挪到视图外面去。顺带兼作进度提示。
        -->
        <div ref="sentinel" class="avh-actors__more">
          <span class="avh-hint">{{ pagedHint }}</span>
        </div>
      </template>

      <EmptyState v-else text="还没有收藏演员">
        <v-btn color="primary" variant="flat" @click="openPicker">➕ 从演员榜挑选</v-btn>
      </EmptyState>
    </template>

    <!-- 从演员榜挑选（老 `openActorPicker` 的弹窗） -->
    <v-dialog v-model="pickerOpen" max-width="880" scrollable attach="body">
      <v-card>
        <v-card-title class="d-flex align-center">从演员榜挑选</v-card-title>
        <v-card-text>
          <div v-if="pickerLoading" class="avh-loading">正在抓取演员榜…</div>

          <ErrorState
            v-else-if="pickerError"
            :message="pickerError"
            :retrying="pickerLoading"
            @retry="retryRank"
          />

          <div v-else-if="!pickerRows.length" class="avh-hint">演员榜里的人都已收藏。</div>

          <template v-else>
            <!-- 弹窗顶部的按名过滤：只筛 `pickerRows` 快照，不重新抓榜 -->
            <v-text-field
              v-model="pickerQuery"
              class="avh-actorpick__q"
              density="compact"
              variant="outlined"
              hide-details
              clearable
              single-line
              prepend-inner-icon="mdi-magnify"
              placeholder="搜索演员原名 / 中文名…"
              aria-label="按演员原名或中文名过滤演员榜"
            />
            <div class="avh-actorpick__tip avh-hint">点 ➕ 加入收藏</div>
            <div v-if="pickerFiltered.length" class="avh-actors avh-actors--pick">
              <ActorRow
                v-for="row in pickerFiltered"
                :key="row.name"
                picker
                :name="String(row.name || '')"
                :zh="row.zh || ''"
                :avatar="row.avatar || ''"
                :plugin-id="pluginId"
                :favorited="pickerFaved(String(row.name || ''))"
                :adding="addingName === String(row.name || '')"
                @add="pickAdd(row)"
              />
            </div>
            <div v-else class="avh-hint">没有匹配的演员。</div>
          </template>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn color="error" variant="outlined" @click="pickerOpen = false">关闭</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- 回到顶部：只在作品史（长列表）里出现，滚下去才浮出来（见 common/BackToTop.vue） -->
    <BackToTop v-if="actor" />

    <!-- 备注编辑：只改显示名，键仍是演员原名；对没收藏的演员同样可写 -->
    <v-dialog
      :model-value="aliasDraft !== null"
      max-width="460"
      attach="body"
      @update:model-value="(value: unknown) => { if (!value) aliasDraft = null }"
    >
      <v-card>
        <v-card-title class="d-flex align-center">备注：{{ actor }}</v-card-title>
        <v-card-text>
          <v-text-field
            :model-value="aliasDraft ?? ''"
            label="备注名"
            placeholder="例如：桥本有菜"
            variant="outlined"
            density="comfortable"
            autofocus
            hide-details
            @update:model-value="(value: unknown) => (aliasDraft = String(value ?? ''))"
          />
          <div class="avh-hint" style="margin-top: 8px">
            只影响界面显示，原名不变；清空后保存即等于清除备注。
          </div>
        </v-card-text>
        <v-card-actions>
          <v-btn
            variant="outlined"
            size="small"
            :disabled="aliasSaving || !aliasOf(actor)"
            @click="clearAlias"
          >清除</v-btn>
          <v-spacer />
          <v-btn variant="outlined" @click="aliasDraft = null">取消</v-btn>
          <v-btn color="primary" variant="flat" :loading="aliasSaving" @click="saveAlias">保存</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
/* 对齐 `app.css` 的 `.toolbar` / `.hint` / `.spacer` */
.avh-actors__toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.avh-hint {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.avh-actors__spacer {
  flex: 1;
}

/* 收藏列表的搜索框：宽度固定，不随输入内容伸缩（工具条高度不跳）；
   300px 才放得下「搜索演员原名 / 中文名 / 备注…」整句占位符 */
.avh-actors__search {
  /* 窄屏不横向溢出（FND-011）：基准 300px，但永不超过容器；可以收缩 */
  width: 300px;
  max-width: 100%;
  flex: 0 1 300px;
}

/* 排序胶囊：与作品史年份胶囊同一套几何，选中那颗走主色 */
.avh-favsort {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.avh-favsort button {
  padding: 3px 11px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.5);
  background: rgba(var(--v-theme-on-surface), 0.06);
  border: 1px solid var(--avh-border);
  border-radius: 999px;
  cursor: pointer;
  transition: color 0.18s var(--avh-ease), border-color 0.18s var(--avh-ease);
}

.avh-favsort button:hover {
  border-color: var(--avh-border-hover);
}

.avh-favsort__on {
  color: rgb(var(--v-theme-on-primary)) !important;
  background: rgb(var(--v-theme-primary)) !important;
  border-color: rgb(var(--v-theme-primary)) !important;
}

/* 对齐 `.loading`：弱化色、居中、上下留白 */
.avh-loading {
  padding: 44px 20px;
  text-align: center;
  font-size: 13px;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

/* 对齐 `.actors`（挑选弹窗那份按老实现收窄到 120px） */
.avh-actors {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(auto-fill, minmax(136px, 1fr));
}

.avh-actors--pick {
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
}

/* 末尾哨兵（`usePagedList` 的 `sentinel`）：只画一行进度提示；滚动到底自动追加靠它定位滚动层 */
.avh-actors__more {
  padding: 14px 4px 2px;
  text-align: center;
}

/* 搜索无命中时的说明行（网格为空，只剩这一句） */
.avh-actors__empty {
  padding: 28px 4px;
  text-align: center;
}

/* 老实现的内联 `margin-bottom:12px` */
.avh-actorpick__tip {
  margin-bottom: 12px;
}

/* 挑选弹窗顶部的过滤框：与下方网格留一点距离 */
.avh-actorpick__q {
  margin-bottom: 10px;
}

/* 对齐 `.profile`：横向卡片，头像 132×132（大圆角方图，不是圆形） */
.avh-profile {
  display: flex;
  gap: 18px;
  flex-wrap: wrap;
  padding: 16px;
  margin-bottom: 16px;
  border: 1px solid var(--avh-border);
  border-radius: var(--avh-radius-lg);
  background: var(--avh-surface-subtle);
}

/* 头像：圆角方图，柔和描边 + 微阴影，与右侧资料胶囊拉开层次 */
.avh-profile__av {
  width: 132px;
  height: 132px;
  flex: none;
  overflow: hidden;
  border: 1px solid var(--avh-border);
  border-radius: var(--avh-radius-lg);
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.16);
}

.avh-profile__main {
  flex: 1;
  min-width: 240px;
}

.avh-profile__name {
  margin: 0 0 4px;
  font-size: 20px;
  font-weight: 600;
  line-height: 1.3;
}

/* 辅位：独立一行的原名（仅主位是中文名时才画），比主位小一号的浅色小字 */
.avh-profile__zh {
  font-size: 14px;
  font-weight: 400;
  line-height: 1.35;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

/* 附加行：备注独立成行、比 `zh` 还小一号的浅色小字（用户要求「浅色、小字体」），**永不占用主位** */
.avh-profile__alias {
  margin-top: 2px;
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

/* 键值胶囊：每项一块浅色底 + 细描边，键比正文更淡 */
.avh-kv {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.78);
}

.avh-kv__item {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  padding: 2px 9px;
  line-height: 1.7;
  border: 1px solid var(--avh-border);
  border-radius: 999px;
  background: var(--avh-surface-subtle);
}

.avh-kv__item b {
  font-weight: 400;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

/* 对齐 `.acts` */
.avh-acts {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 12px;
}

/* 对齐 `.secttl`：12px、弱化色、字距 .4px */
.avh-secttl {
  margin: 20px 0 8px;
  font-size: 12px;
  letter-spacing: 0.4px;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

/* 对齐 `.filmyears`：胶囊按钮，选中的那颗走主色 */
.avh-filmyears {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin: 0 0 12px;
}

.avh-filmyears button {
  padding: 3px 11px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.5);
  background: rgba(var(--v-theme-on-surface), 0.06);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 999px;
  cursor: pointer;
}

.avh-filmyears__on {
  color: rgb(var(--v-theme-on-primary)) !important;
  background: rgb(var(--v-theme-primary)) !important;
  border-color: rgb(var(--v-theme-primary)) !important;
}

.avh-filmyears__n {
  opacity: 0.65;
}

/* 对齐 `.films` */
.avh-films {
  display: grid;
  gap: 14px;
  grid-template-columns: repeat(auto-fill, minmax(216px, 1fr));
}

/* 对齐 `.film` */
.avh-film {
  overflow: hidden;
  cursor: pointer;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), 0.04);
  transition: 0.15s;
}

.avh-film:hover {
  border-color: rgb(var(--v-theme-primary));
  transform: translateY(-2px);
}

/* 对齐 `.film .pic` + `.pic::before`（同图模糊底，横竖混排也不裁切）。
 * 盒子比例 377/538 与 `NumCard` 的封面盒子一致（2026-10-21）：大图档 `cover` 是 800×538 的
 * 封套展开图，`--thumb` 变体贴右裁出最右那段恰好 377 宽、按高度铺满，1:1 不浪费也不裁变形。 */
.avh-film__pic {
  position: relative;
  aspect-ratio: 377 / 538;
  overflow: hidden;
  background: rgba(var(--v-theme-on-surface), 0.12);
}

.avh-film__pic::before {
  content: '';
  position: absolute;
  inset: -10px;
  background-image: var(--bg, none);
  background-size: cover;
  background-position: center;
  filter: blur(16px);
  opacity: 0.5;
}

/* 封面本体压在模糊底之上；`variant="thumb"` 已把 `object-fit` 定成 cover 并贴右（见 `Thumb.vue`） */
.avh-film__pic :deep(.avh-thumb) {
  position: absolute;
  inset: 0;
  z-index: 1;
  background: transparent;
}

.avh-film__ft {
  padding: 8px 10px 10px;
}

.avh-film__fn {
  font-size: 13px;
  font-weight: 700;
}

/* 对齐 `.ftt`：两行截断 */
.avh-film__ftt {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin-top: 2px;
  font-size: 11px;
  line-height: 1.35;
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.avh-film__fd {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 4px;
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

/* `.tag` / `.tag.on` / `.tag.lib` 的等价样式（老 `app.css` 同名规则；
   `ActorRow` 里那份是 scoped，作用不到作品史的标签上，所以这里再写一份） */
.avh-tag {
  display: inline-block;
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

.avh-tag--lib {
  border-color: rgba(var(--v-theme-primary), 0.5);
  background: rgba(var(--v-theme-primary), 0.22);
  color: rgb(var(--v-theme-on-surface));
}

/* 影片记忆的状态标签（影片记忆 §5.2）：语义色与 `NumCard` 徽标同一套 */
.avh-tag--dlg {
  border-color: rgba(var(--v-theme-warning), 0.5);
  background: rgba(var(--v-theme-warning), 0.22);
  color: rgb(var(--v-theme-on-surface));
}

.avh-tag--dl {
  border-color: rgba(var(--v-theme-info), 0.5);
  background: rgba(var(--v-theme-info), 0.2);
  color: rgb(var(--v-theme-on-surface));
}

.avh-tag--seen {
  border-color: rgba(var(--v-theme-on-surface), 0.28);
  background: rgba(var(--v-theme-on-surface), 0.08);
  color: rgb(var(--v-theme-on-surface));
}

.avh-tag--del {
  border-color: rgba(var(--v-theme-secondary), 0.5);
  background: rgba(var(--v-theme-secondary), 0.2);
  color: rgb(var(--v-theme-on-surface));
}

.avh-tag--disc {
  border-color: rgba(var(--v-theme-error), 0.5);
  background: rgba(var(--v-theme-error), 0.16);
  color: rgb(var(--v-theme-on-surface));
}

/* 「隐藏已看/在库」：与年份胶囊同一排、同一套胶囊语汇，弱化色 */
.avh-filmyears__hide {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 12px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  cursor: pointer;
  user-select: none;
}

.avh-filmyears__hidebox {
  width: 14px;
  height: 14px;
  margin: 0;
  accent-color: rgb(var(--v-theme-primary));
  cursor: pointer;
}

/* 对齐 `.morebar`（现在是两颗按钮：加载更多 / 加载全部） */
.avh-morebar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 16px;
}

/* 触到一次连拉上限那句提示：独占一行、居中，别把两颗按钮挤变形 */
.avh-morebar__tip {
  flex: 1 1 100%;
  text-align: center;
  line-height: 1.7;
}
</style>
