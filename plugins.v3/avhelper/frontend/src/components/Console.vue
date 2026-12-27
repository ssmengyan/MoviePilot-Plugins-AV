<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch, type Component } from 'vue'
import brandUrl from '../brand.svg'
import { definePluginAsync } from '../composables/asyncComponent'
// 设计令牌与统一细滚动条（P2-1）：全局样式，随本组件的 CSS 一起加载。
import '../styles/tokens.css'
import { DEFAULT_MAX_WIDTH, type ConfigProps } from './contract'
import { CONSOLE_EMIT_NAMES } from './emitContract'
import {
  bindPluginApi,
  hostToast,
  type PluginApi,
  type PluginConfig,
} from '../composables/usePluginApi'
import { useRuntimeInfo } from '../composables/useRuntimeInfo'
import { useSettingsDraft, type RuleState } from '../composables/useSettingsDraft'
import { useHostConfirm } from '../composables/useHostDialogs'
import { restoreSectionScroll, saveSectionScroll } from '../composables/sectionScroll'
import { SETTINGS_SECTIONS, type SectionItem } from './settings/panels'
import GeneralPanel from './settings/GeneralPanel.vue'
import DiscoverView from './views/DiscoverView.vue'
import BottomToast from './common/BottomToast.vue'
import { usePluginStore } from '../composables/usePluginStore'
import { configureNoticesScope, countUnread } from '../composables/noticesSeen'
import { takePendingSettingsSection } from '../composables/settingsJump'
import { toMovieSiteSearch, type MovieSiteSearch } from '../composables/movieSiteSearch'
import { createDetailDrawerState } from '../composables/detailDrawerState'
import { setCacheScope, clearAllCaches } from '../composables/cacheScope'
import { enterWithoutComposition } from '../composables/ime'
import { clearDetailCache } from '../composables/detailCache'
import { confirmHostConfigSaved } from '../composables/hostConfigSync'
import { btDirty as btSourcesDirty, resetBtSourcesDraft } from '../composables/btSourcesDraft'
import { useEscBarrier } from '../composables/useEscLayer'
import type { OpenMoviePayload } from '../composables/detailSeed'

// 非首屏 15 个按需拆包：6 个数据台视图 + 6 个设置面板 + 3 个跨栏弹层。
// 统一走 `definePluginAsync`：带加载占位、错误提示与「重试」出口，分包加载失败不会
// 静默渲染成空白（裸 `defineAsyncComponent` 会把失败态缓存到会话结束，见该文件说明）。
const SitesPanel = definePluginAsync(() => import('./settings/SitesPanel.vue'))
const SubtitlesPanel = definePluginAsync(() => import('./settings/SubtitlesPanel.vue'))
const RulePanel = definePluginAsync(() => import('./settings/RulePanel.vue'))
const NotifyPanel = definePluginAsync(() => import('./settings/NotifyPanel.vue'))
const LibraryPanel = definePluginAsync(() => import('./settings/LibraryPanel.vue'))
const RuntimePanel = definePluginAsync(() => import('./settings/RuntimePanel.vue'))
const AboutPanel = definePluginAsync(() => import('./settings/AboutPanel.vue'))

const ActorsView = definePluginAsync(() => import('./views/ActorsView.vue'))
const SubsView = definePluginAsync(() => import('./views/SubsView.vue'))
const TasksView = definePluginAsync(() => import('./views/TasksView.vue'))
const DownloadsView = definePluginAsync(() => import('./views/DownloadsView.vue'))
const LibraryView = definePluginAsync(() => import('./views/LibraryView.vue'))
const SiteSearchView = definePluginAsync(() => import('./views/SiteSearchView.vue'))
const SubtitleSearchView = definePluginAsync(() => import('./views/SubtitleSearchView.vue'))
const PtSquareView = definePluginAsync(() => import('./views/PtSquareView.vue'))

const DetailDrawer = definePluginAsync(() => import('./detail/DetailDrawer.vue'))
const NotifyDrawer = definePluginAsync(() => import('./detail/NotifyDrawer.vue'))
const SearchDialog = definePluginAsync(() => import('./detail/SearchDialog.vue'))

/**
 * 壳只有两种**入口模式**，决定设置窗口的初始开合：
 * - `data`     = 插件详情弹窗（`./Page`）：先看数据台，设置窗口默认关着；
 * - `settings` = 插件配置弹窗（`./Config`）：一进来就把设置窗口打开，数据台仍画在它后面
 *   —— 关掉设置窗口就露出数据台，不再有"关掉设置就整个界面消失"的第三条路。
 */
type ConsoleMode = 'data' | 'settings'

/**
 * props 默认值必须自包含（`defineProps()` 会被提升到 setup 之外，不能引用本地变量）：
 * `api` 的默认值就是一个必然失败的兜底请求器，宿主没传时界面照样画得出来。
 */
const props = withDefaults(defineProps<ConfigProps & { mode?: ConsoleMode }>(), {
  api: () => ({
    get: () => Promise.reject(new Error('宿主 api 不可用')),
    post: () => Promise.reject(new Error('宿主 api 不可用')),
  }),
  pluginId: '',
  sourcePluginId: '',
  nativeSubscribe: null,
  show_switch: true,
  initialConfig: () => ({}),
  mode: 'data',
})

/**
 * 事件必须用**字符串数组**声明（见 `emitContract.ts` 里记的真机根因）：
 * 写成 `defineEmits(consoleEmits())` 会编译出 `emits: <函数>`，Vue 认不出来，
 * 五个事件退化成 fallthrough attrs 后一次点击双发 —— 那正是"设置弹窗叠两层、
 * 关一次关不掉、再关整个界面消失"的来源。
 */
const emit = defineEmits(CONSOLE_EMIT_NAMES)

const navIcons: Record<string, string> = {
  discover: 'M3 19V5m0 14h18M6 14l5-6 4 4 6-8',
  ptsquare: 'M12 2a10 10 0 1 0 .01 20A10 10 0 0 0 12 2ZM16 8l-2 6-6 2 2-6z',
  actors: 'M9 3a4 4 0 1 0 .01 8A4 4 0 0 0 9 3ZM2 21v-2q0-5 7-5h2m7-3 1.5 3.2L23 15l-2.5 2.5.5 3.5-3-1.6-3 1.6.5-3.5L13 15l3.5-.8z',
  subs: 'M5 17a2 2 0 1 1 0 4 2 2 0 1 1 0-4M3 10a11 11 0 0 1 11 11M3 3a18 18 0 0 1 18 18',
  tasks: 'M9 6h12M9 12h12M9 18h12M2 6l1.5 1.5L6 4.8M2 12l1.5 1.5L6 10.8M2 18l1.5 1.5L6 16.8',
  downloads: 'M12 3v12m-5-5 5 5 5-5M3 16v4h18v-4',
  library: 'M4 3h4v18H4zM11 3h3v18h-3zM17 4l4 16',
  sitesearch: 'M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14m5 12 6 6-6 6',
  subtitles: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM6.5 11h2m3 0h6m-11 4h6m3 0h2',
}

const DATA_SECTIONS: SectionItem[] = [
  { key: 'discover', title: '发现榜单', icon: 'mdi-chart-line' },
  // 「PT 广场」（方案 §4.1）：站点成人区的当页种子按番号聚合成卡片墙，卡片上直接下单。
  { key: 'ptsquare', title: 'PT 广场', icon: 'mdi-compass-rose' },
  { key: 'actors', title: '我的演员', icon: 'mdi-account-star' },
  { key: 'subs', title: '订阅', icon: 'mdi-rss' },
  { key: 'tasks', title: '任务', icon: 'mdi-clipboard-list' },
  // 「下载」内部有两个页签（下载中 / 下载历史，2026-10-12 融合）：完成的番号落到台账后
  // 由同栏的「下载历史」页签兜底（删了文件也还在），所以左栏不再单列「下载历史」。
  { key: 'downloads', title: '下载', icon: 'mdi-download' },
  // 「已入库的番号」（2026-10-12 加）：Emby 库里**此刻**的片子，实时口径，删了就不在其中。
  // 与「下载历史」分工明确：这一栏答"库里有什么"，那一栏答"插件下过什么"。
  { key: 'library', title: '已入库的番号', icon: 'mdi-library-shelves' },
  { key: 'sitesearch', title: '站点搜索', icon: 'mdi-magnify' },
  { key: 'subtitles', title: '字幕搜索', icon: 'mdi-subtitles-outline' },
]

const pluginId = computed(() => props.pluginId || props.sourcePluginId || '')

/**
 * 数据台**已原生化**的栏目 → 视图组件（0.10.0 收口为七栏）。
 *
 * 2026-11-01 起这张表是**唯一**的栏目渲染来源：旧内嵌应用（`ui/` 那个 iframe）已删除，
 * 表里没有的栏目只会出一句提示。
 *
 * 所有原生视图共用同一组 props（`store` / `pluginId` / `api` / `toast`）；
 * `@switch` / `@refresh-side` / `@open-movie` 也统一绑在 `<component>` 上——没有声明这些
 * 事件的视图只是收不到回调（它们本来就不发），不影响行为。
 */
const NATIVE_VIEWS: Record<string, Component> = {
  discover: DiscoverView,
  ptsquare: PtSquareView,
  sitesearch: SiteSearchView,
  subtitles: SubtitleSearchView,
  downloads: DownloadsView,
  library: LibraryView,
  tasks: TasksView,
  subs: SubsView,
  actors: ActorsView,
}

/** iframe 必须用实例 id（普通插件 = pluginId；分身共享同一份联邦产物）。 */
const framePluginId = computed(() => props.pluginId || props.sourcePluginId || '')

/**
 * 数据台与设置窗口**各存一份栏目**：设置是盖在数据台之上的独立窗口，
 * 关掉它数据台的栏目不该被改动（老实现两个 Console 实例本来就是各存一份）。
 */
const section = ref<string>(DATA_SECTIONS[0]!.key)
const settingsSection = ref<string>(SETTINGS_SECTIONS[0]!.key)

/**
 * 内容区根节点：切换栏目时按它找真正在滚的那一层，记下/还原滚动位置。
 *
 * 视图切走会卸载（`<component :is>` 换实例），滚动位置跟着丢；用户从「PT 广场」翻到中段、
 * 点进详情或切去别的栏目再回来时，期望停在原处而不是回到顶部。
 */
const contentEl = ref<HTMLElement | null>(null)

/**
 * 站点搜索视图的**保活**与一次性导航载荷（v1.1.0 阶段四）。
 *
 * - `siteSearchVisited`：第一次切到该栏目后视图就常驻（`v-show` 切换），
 *   所以从详情跳过去、再切回别的栏目、再回来，**原搜索结果还在**；
 * - `siteSearchRequest`：从详情带过去的一次性载荷（目标编号 + 演员/封面上下文），
 *   视图消费后立刻 `emit('searchConsumed')`，这里置空；
 * - 停靠侧签的「还在同一部片」判定不再单存一个对照编号：它属于抽屉状态机
 *   （`detailDrawerState` 的 `dockedSession` / `dockReason`），由 `onSiteSearchStarted()` 维护。
 */
const siteSearchVisited = ref(section.value === 'sitesearch')
const siteSearchRequest = ref<MovieSiteSearch | null>(null)
const subtitleSearchVisited = ref(false)
const subtitleSearchRequest = ref<MovieSiteSearch | null>(null)

watch(section, (next, prev) => {
  if (!prev || prev === next) return
  saveSectionScroll(pluginId.value + "/" + prev, contentEl.value)
  void nextTick(() => restoreSectionScroll(pluginId.value + "/" + next, contentEl.value))
})

/** 第一次切到「站点搜索」时把视图挂上，之后一直保活（`v-show` 只切显隐）。 */
watch(section, value => {
  if (value === 'sitesearch') siteSearchVisited.value = true
  if (value === 'downloads') downloadsVisited.value = true
  if (value === 'subtitles') subtitleSearchVisited.value = true
}, { flush: 'sync' })
/**
 * 设置窗口开合。
 *
 * 2026-10-11 起设置是**本组件内的独立窗口**（`<v-dialog>`），不再走宿主的
 * Page ⇄ Config 互换 —— 那条路只有一个结局：宿主换弹窗时把数据台一起关掉，
 * 于是"关掉设置"要么停在设置页（叠了两层时），要么整个界面消失（最后一层也关了）。
 */
const settingsOpen = ref(props.mode === 'settings')

/**
 * 设置窗口是宿主自己画的模态框，盖在所有浮层之上：它开着时 Esc 归 Vuetify（关窗口），
 * 浮层栈让位（否则详情抽屉那层会把 Esc 吃掉，用户看到的是“按 Esc 没反应”）。
 */
useEscBarrier(() => settingsOpen.value)
const version = ref('')
/** 「清空通知」请求在跑（确认框关闭后到请求结束之间的按钮态）。 */
const noticeClearing = ref(false)

/**
 * 详情抽屉（S6-7）与顶栏搜索（同批）：两者都是**跨栏目**的弹层，所以由壳持有状态，
 * 视图只发事件（`@open-movie` / `@open-actor`）。
 * - `drawerState`：详情抽屉的三态状态机（`closed` / `open` / `docked`，见
 *   `composables/detailDrawerState.ts`）—— 抽屉开关、当前番号 / id / 种子、以及
 *   “收起成右缘侧签后能不能再拉回来”全在它里面，壳只读 `isOpen` / `isDocked`；
 * - `searchOpen` / `query` / `searchDialog`：老 `#qInput` / `#qBtn` 与 `doSearch` 的弹窗；
 * - `actorFocus` / `actorNonce`：老 `openActor(name)` 的落点（切到「我的演员」栏并打开 ta）。
 */
const drawerState = createDetailDrawerState()
const searchOpen = ref(false)
const resumeResults = ref(false)
const downloadsVisited = ref(false)
watch(drawerState.isOpen, open => {
  if (!open && resumeResults.value) {
    if (!drawerState.isDocked.value) searchOpen.value = true
    resumeResults.value = false
  }
})
const searchEverOpened = ref(false)
const searchKeyword = ref('')
const searchNonce = ref(0)
const query = ref('')
const actorFocus = ref('')
const actorNonce = ref(0)

/**
 * 通知抽屉（老 `ui/index.html` 的 `#bellBtn` / `#ndrawer` + `ui/views/notify.js`）：
 * 与详情抽屉、搜索弹窗一样是**跨栏目**的浮层，所以状态同样由壳持有。
 *
 * - 数据源就是数据台的 store（`store.notices`）；`/bootstrap` 自适应轮询已经在拉它
 *   （`useRuntimeInfo`），所以这里**不新开轮询、也不额外打 `/notices`**；
 * - 未读角标与设置台「通知」栏共用同一个已读位点
 *   （**键 = `avhnext.settings.noticesSeen`**，见 `composables/noticesSeen.ts`）；
 * - 打开抽屉即 `markNoticesSeen()`（抽屉内部做），角标随位点响应式归零。
 */
const notifyOpen = ref(false)
const notifyEverOpened = ref(false)

/**
 * 未读条数（`time` 晚于已读位点的条数）。
 *
 * 数据来源与抽屉一致，都是数据台 store 的 `store.notices`（`/bootstrap` 轮询那份）；
 * 兜底再读一次设置台草稿的 `notices`（设置台挂载时自己 `GET /notices` 拉的同一份数据）
 * ——在 `?dedupe=1` 之前的老宿主行为、或 `/bootstrap` 某轮没带 `notices` 时，
 * 草稿那份更可信。**取两者的较大值**：同一条通知不会被数两次，角标只会少不会多。
 *
 * 写成函数而不是 `computed`：它要读设置台草稿的 `notices`，而那份解构在本行**之后**才发生
 * （模块顶层的 TDZ 会直接抛错）。模板里每次渲染都会重新求值，响应式照样跟得上。
 */
function notifyUnread(): number {
  return Math.max(countUnread(store.notices.value), countUnread(draftNotices.value))
}

/** 打开通知抽屉：老 `openNotify()` 第一件事就是关掉详情抽屉与弹窗（同一时刻只开一层）。 */
function openNotify(): void {
  // 详情抽屉正开着才走 `dismissBackdropOrEsc()`：它处于往返会话时只退回停靠态，
  // 不硬毁会话（与点遮罩 / 按 Esc 同一条口径）；未打开时不扰动，避免把旧详情停靠出来。
  if (drawerState.isOpen.value) drawerState.dismissBackdropOrEsc()
  searchOpen.value = false
  notifyEverOpened.value = true
  notifyOpen.value = true
}

/**
 * 「清空通知」（通知抽屉那一侧）。抽屉自己已经过了宿主确认，这里直接发请求。
 *
 * 数据源是 store，所以清空走 `store.clearNotices()`；设置台草稿（`draft.notices`）是同一份
 * 数据的另一个副本，清完顺手同步一把，免得切到设置台还看见已经删掉的条目。
 */
async function clearNoticesFromDrawer(): Promise<void> {
  noticeClearing.value = true
  try {
    const result = await store.clearNotices()
    if (!result.ok) {
      toast.warning(result.message || '清空通知失败')
      return
    }
    draftNotices.value = []
    toast.success(result.message || '通知已清空')
    await refreshRuntime()
  } finally {
    noticeClearing.value = false
  }
}

/**
 * 这个 Console 是不是宿主「插件配置」弹窗里那一个（`./Config`，`mode === 'settings'`）。
 *
 * 只影响一件事：宿主配置（`enabled` / `proxy` / …）该由谁 PUT ——
 * 宿主的 `PluginConfigDialog` 自己接了 `save` 事件，而 `PluginDataDialog` 没接（见 `saveHostConfig`）。
 */
const settingsEntry = computed(() => props.mode === 'settings')

/** 设置窗口当前栏目（`settingsSection` 的归一结果；key 不认识时回落第一栏）。 */
const activeSetting = computed<SectionItem>(
  () => SETTINGS_SECTIONS.find(item => item.key === settingsSection.value) || SETTINGS_SECTIONS[0]!,
)

/**
 * 每个栏目的短词提示（画在右栏标题头右侧）：只标用途，具体说明由面板自身承担。
 */
const SETTINGS_HINTS: Record<string, string> = {
  general: '启用、代理与路径',
  sites: '搜索范围',
  subtitles: '偏好语言与字幕来源',
  rule: '打分与淘汰',
  notify: '推送与时间表',
  library: 'Emby / Jellyfin 媒体库',
  runtime: '缓存与运行状态',
  about: '版本与仓库',
}

const activeSettingHint = computed(() => SETTINGS_HINTS[activeSetting.value.key] || '')

/**
 * 这一栏的面板**会不会被渲染出来**（0.9.1 加的兜底判断，见模板右栏末尾）。
 *
 * 为什么需要它：用户 2026-10-27 报的两个症状是同一个根因的两面 ——
 * ① 点「演员」页签后右栏空空；② 点空白处退出后再进设置，整窗**全透明、无内容**。
 * 共同点是"整张设置卡片一个面板都没挂上"：设置窗口是 `v-dialog` + `v-card`，
 * 卡片里没有子元素撑高度，就只剩一层玻璃底 —— 看起来就是"全透明"。
 * 现在右栏末尾有一块兜底提示，`title` 做了一次归一（`applyPendingSection` 的 else 分支），
 * 让指针永远落在一个画得出来的栏目上。
 *
 * ⚠️ 这里过去是 `computed<SectionItem>` 那种写法之外**多出来的一段**，必须是 `computed`：
 * 写成普通函数、模板里却带括号调用（`sectionHasPanel()`）时，Vue 会把函数本身当 getter
 * 存进 computed 槽 —— 真机症状是点一下栏目整块渲染抛
 * `TypeError: computed.fn is not a function`，设置窗口直接消失（2026-10-27 本会话踩过）。
 */
const sectionHasPanel = computed<boolean>(() =>
  SETTINGS_SECTIONS.some(item => item.key === settingsSection.value))

/** 当前栏目有没有原生视图：`null` → 内容区走 iframe（设置台栏目的 key 不在 `NATIVE_VIEWS` 里）。 */
const nativeView = computed<Component | null>(() => NATIVE_VIEWS[section.value] || null)

/** 宿主要求复用的统一 toast（官方指南 §5.8）；拿不到时静默降级，不自建 Toast。 */
const injectedToast = inject<any>('moviepilot:toast', null)
const toast = hostToast(injectedToast)
/** 宿主要求复用的确认弹窗（官方指南 §5.10）；拿不到时降级 `window.confirm`。 */
const confirm = useHostConfirm()

/** 拉不到宿主 api 时的兜底实现：请求立刻失败，走错误分支。 */
const FALLBACK_API: PluginApi = {
  get: () => Promise.reject(new Error('宿主 api 不可用')),
  post: () => Promise.reject(new Error('宿主 api 不可用')),
}

/**
 * 宿主**原始**请求器：只给宿主自己的路由用（`plugin/page/<id>`、`plugin/remotes`、
 * `plugin/form/<id>`）——那些路径不能补插件 id，否则会被当成插件端点而 404/空。
 */
function rawApi(): PluginApi {
  return props.api && typeof props.api.get === 'function' ? props.api : FALLBACK_API
}

/**
 * 插件自身端点的请求器：`bindPluginApi` 给每条 `plugin/<端点>` 补上实例 id。
 *
 * 宿主**不会**替组件补（普通安装下 `source_plugin_id` 为 `null`，垫片原样转发），
 * 少了这一步所有数据接口都会落到 `/api/v1/plugin/<端点>` 的兜底路由上、静默返回空
 * —— 真机症状就是"完全加载不出来数据"（详见 `bindPluginApi` 的说明）。
 *
 * 用 `computed` 是为了**对象标识稳定**：模板里 `:api="currentApi()"` 每次重渲染都会
 * 求值，直接新建对象会让子组件的 props 每次都变、把 `watch(api)` 一类的逻辑反复触发。
 */
const boundApi = computed<PluginApi>(() => bindPluginApi(rawApi(), pluginId.value))

function currentApi(): PluginApi {
  return boundApi.value
}

/**
 * 数据台 store：原生视图共用一份状态（S6 逐个把 iframe 里的视图搬过来）。
 * 用壳已经拉到的 `/bootstrap` 灌一次（`hydrate` 不发请求），避免和右栏概况重复拉同一个端点。
 *
 * ⚠️ 必须**先**建 store 再建 `useRuntimeInfo`：轮询要拿 `store.gate` 取票（FND-003），
 * 否则晚到的 `/bootstrap` 会绕过序号闸把写操作结果回滚。
 */
/**
 * 模块级缓存的作用域（FND-012）：详情 / 长图 / 榜单 / PT 广场 / 通知已读位点这些
 * 「被模块级预热器与多个弹层共用」的缓存按**当前挂载实例**分键。`pluginId` 是 props，
 * 分身场景下会变，所以先在 setup 写一次、再用 watch 跟住。
 */
setCacheScope(pluginId.value)
configureNoticesScope(pluginId.value)
watch(pluginId, value => {
  resumeResults.value = searchOpen.value = false
  query.value = searchKeyword.value = ''
  setCacheScope(value)
  configureNoticesScope(value)
})

// 传**函数**而不是 `currentApi()` 的一次求值结果（FND-018）：`api` 是 props，宿主重渲染后
// 可能换对象（切弹窗、分身场景切实例）；三个 composable 每次请求时现取，才不会打旧实例。
const store = usePluginStore(currentApi)

// 仅导航至现有数据，站点搜索只填写番号，避免重复发起请求。
watch(store.destination, ({ page, id }) => {
  if (!['tasks', 'downloads', 'sitesearch', 'history'].includes(page)) return
  if (drawerState.isOpen.value) drawerState.dockDrawer('manual')
  if (page === 'sitesearch') siteSearchRequest.value = { number: id, prefillOnly: true }
  section.value = page === 'history' ? 'downloads' : page
  void nextTick(() => { if (contentEl.value) contentEl.value.scrollTop = 0 })
})

/**
 * `/bootstrap` 轮询：只认最新一次发起的响应（共享 store 的序号闸）。
 * 写操作（退订 / 收藏 / 备注 / 下单）发起时会作废在飞票据，旧快照不落 `data`。
 */
const runtime = useRuntimeInfo(currentApi, store.gate)
const { data: bootstrap, overview, updatedAt, error: runtimeError, loading: runtimeLoading, refresh: refreshRuntime } = runtime

watch(
  bootstrap,
  (payload) => {
    if (payload) store.hydrate(payload as Record<string, unknown>)
  },
  { immediate: true },
)

/**
 * 数据台左栏的**数量角标**（老 `ui/index.html` 的 `#pillFavs` / `#pillSubs` /
 * `#pillTasks` / `#pillQueue` 四颗，口径逐条照抄老 `ui/app.js` 的 `renderPills()`）：
 *
 * | 栏目 | 老 id | 老口径 | 这里取的 store 字段 |
 * | --- | --- | --- | --- |
 * | 我的演员 | `#pillFavs` | `S.favs.length` | `favs` |
 * | 订阅 | `#pillSubs` | `S.subs.length` | `subs` |
 * | 任务 | `#pillTasks` | `S.tasks` 里 `state === 'await'` 的条数 | `awaitTasks` |
 * | 下载 | `#pillQueue` | `S.queue` 里 `state !== 'done'` 的条数 | `downloading` |
 *
 * 数据全部来自数据台 store，也就是壳已经在轮询的 `/bootstrap`（`useRuntimeInfo`，15 秒一轮，
 * 页面不可见时暂停）灌进来的那一份 —— **不新增请求、也不新增轮询**。
 * 「发现榜单」「站点搜索」照老实现**没有**角标（`badge` 为 `null`，模板里不渲染）。
 *
 * 计数为 0 时**照样显示 `0`**：老实现就是 `$('#pillX').textContent = n`，没有隐藏分支
 * （只有顶栏 `#bellCount` 有 `.zero{display:none}`），所以这里只在 0 时加 `avh-pill--zero`
 * 做视觉弱化，角标本身仍然画出来。
 */
interface NavBadge {
  /** 角标文本（老实现是 `textContent = n`，非数字不参与格式化）。 */
  count: number
  /** `true` = 老 `.pill.warn` 配色（老实现只有「任务」栏是 warn）。 */
  warn: boolean
}

const navBadges = computed<Record<string, NavBadge>>(() => ({
  actors: { count: store.favs.value.length, warn: false },
  subs: { count: store.subs.value.length, warn: false },
  tasks: { count: store.awaitTasks.value, warn: true },
  downloads: { count: store.downloading.value, warn: false },
}))

/** 数据台左栏条目 = 栏目 + 角标（`badge === null` = 这一栏不画角标）。 */
const dataSections = computed<(SectionItem & { badge: NavBadge | null })[]>(() =>
  DATA_SECTIONS.map(item => ({ ...item, badge: navBadges.value[item.key] ?? null })),
)

/**
 * 「运行概况」2×2 指标格：点任意一格切到对应栏目（既是仪表盘也是快捷入口）。
 * 栏目 key 直接取自 `DATA_SECTIONS`，与左栏导航同一份来源。
 */
function goSection(key: string): void {
  section.value = key
}

/** 缓存占用比例（0–100）：拿不到字节数或上限时返回 `null`，不画进度条。 */
const cachePercent = computed<number | null>(() => {
  const data = bootstrap.value as Record<string, any> | null
  if (!data) return null
  const used = Number(data.cacheSize)
  const limit = Number(data.cacheLimit)
  if (!Number.isFinite(used) || !Number.isFinite(limit) || limit <= 0) return null
  return Math.min(100, Math.max(0, Math.round((used / limit) * 100)))
})

/** 缓存上限文案（`/bootstrap.cacheLimitText`）；后端没带时显示 `—`。 */
const cacheLimitText = computed(() => String((bootstrap.value as any)?.cacheLimitText || '—'))

/** 设置草稿：脏标记与保存顺序都在这里（设计文档 §5）。 */
const sourceReceipt = ref('')
function savedState(label: string, changed: boolean) {
  if (label === '保存中') return label
  return changed ? (label === '保存失败' || label === '请检查配置' ? label : '待保存') : label === '已保存' ? label : '未更改'
}
const draft = useSettingsDraft({
  api: currentApi,
  initialConfig: props.initialConfig,
  toast: injectedToast,
  // 第 2 步（宿主配置）由 `saveHostConfig` 按入口选路：宿主接 save 就交给宿主，不接就自己 PUT。
  onSaveHost: saveHostConfig,
})

/**
 * 解构出来给模板用：`draft` 是普通对象，模板里 `draft.rule` 拿到的是 ref 本身
 * 而不是值（只有 `setup()` 返回值与顶层 ref 才会自动解包），所以显式取出。
 */
const {
  rule: ruleDraft,
  hostConfig,
  notifyView,
  notifyMeta,
  notifyLoadError,
  sites,
  sitesLoaded,
  /** 宿主已启用的下载器（`/bootstrap.downloaders`）；设置台「下载规则」栏的下拉框用它。 */
  downloaders: downloaderOptions,
  /**
   * ⚠️ 解构出来的名字**不能叫 `notices`**：本文件还 import 了一份同名的
   * `composables/noticesSeen`（里面是 `noticesSeen.ts` 的已读位点那套），解构会把那份
   * **整个遮蔽**掉 —— `notifyUnread()` 读到的就不是收件箱了（2026-10-27 实际踩过）。
   */
  notices: draftNotices,
  cacheText,
  cacheBytes,
  checkInfo,
  dirty,
  enabledKnown,
  hostLoaded,
  saveButtonLabel,
  validation,
  loading: draftLoading,
  /** 草稿是否**成功**加载过（`/rule` 读到）；失败时保持 false，重开设置窗会再试。 */
  loaded: draftLoaded,
  saving: draftSaving,
  noticeLoading,
  /** 重新读一次收件箱（`GET /notices`）：通知栏「刷新」与「测试渠道」之后用。 */
  reloadNotices,
  cacheCleaning,
  error: draftError,
  sectionDirty,
  load: loadDraft,
  ensureNotifyLoaded,
  patchNotify,
  testChannel,
  applyBootstrap,
  hydrateHost,
  save: saveDraft,
  cleanCache: cleanCacheDraft,
} = draft

/** `/bootstrap` 轮询结果灌进草稿：站点清单、缓存占用、限流信息只有它有。 */
watch(bootstrap, value => applyBootstrap(value), { immediate: true })

const navGroups = computed(() => [
  { title: '发现', keys: ['discover','ptsquare','sitesearch','subtitles'] },
  { title: '关注', keys: ['actors','subs'] },
  { title: '管理', keys: ['tasks','downloads','library'] },
].map(group => ({ ...group, items: group.keys.map(key => dataSections.value.find(i => i.key === key)!) })))
function choosePage(event: Event) {
  const item = dataSections.value.find(i => i.key === (event.target as HTMLSelectElement).value)
  if (item) pick(item)
}
const activeNavKey = computed(() => `data:${section.value}`)

/** 草稿还没就绪时（`/rule` 在飞）为 null，面板按需隐藏/回显空值。 */
const ruleView = computed<RuleState | null>(() => ruleDraft.value)

function patchRule(patch: Partial<RuleState>): void {
  const current = ruleDraft.value
  if (!current) return
  ruleDraft.value = { ...current, ...patch }
}

function pick(item: SectionItem): void {
  missingTarget.value = ''
  store.destination.value = { page: '', id: '' }
  section.value = item.key
}

/**
 * 切到设置台的某一栏。
 */
function pickSetting(item: SectionItem): void {
  settingsSection.value = item.key
  ensureSectionReady(item.key)
}

/** 按栏懒加载：通知栏的渠道与设定读一次 `GET /notify`。 */
function ensureSectionReady(key: string): void {
  if (key === 'notify') ensureNotifyLoaded()
}

/**
 * 「发现榜单」点卡片：老实现 `openMovie(number, id)` 打开「影片详情」抽屉
 * （`ui/views/detail.js`：预览图 + 磁力 + 长图补图 + 灯箱）。
 *
 * 载荷里的 `seed`（可选）是列表卡片现成的字段：抽屉拿它当首帧骨架数据，
 * 于是从任何一栏点开未缓存的片都不用对着空白等 1.6~2.3 秒。
 */
function onOpenMovie(payload: OpenMoviePayload): void {
  const number = String(payload?.number || '')
  if (!number) return
  drawerState.openMovie({
    number,
    id: String(payload?.id || ''),
    seed: payload?.seed && typeof payload.seed === 'object' ? payload.seed : null,
  })
}

/**
 * 详情抽屉标题栏「站点搜索」：带着当前编号与上下文切到「站点搜索」栏。
 *
 * 抽屉先**停靠**（`dockDrawer('site_search')`）而不是硬关：用户可以随时从右缘侧签
 * 滑回同一部片的详情。停靠原因记 `site_search` —— 站点搜索栏之后换了编号，
 * `onSiteSearchStarted()` 会把这个过期对照清掉，不会出现“搜 B 却拉回 A”。
 */
function openSiteSearchFromDetail(movie: MovieSiteSearch): void {
  const request = toMovieSiteSearch(movie)
  if (!request) return
  drawerState.dockDrawer('site_search')
  searchOpen.value = false
  notifyOpen.value = false
  siteSearchRequest.value = { ...request }
  section.value = 'sitesearch'
}

/**
 * 站点搜索视图消费完一次性载荷：马上清掉，避免切换栏目/重渲染时又触发一次搜索。
 */
function consumeSiteSearch(): void {
  siteSearchRequest.value = null
}

function openSubtitleSearchFromDetail(movie: MovieSiteSearch): void {
  drawerState.dockDrawer('manual')
  searchOpen.value = false
  notifyOpen.value = false
  subtitleSearchRequest.value = movie
  section.value = 'subtitles'
}

function consumeSubtitleSearch(): void {
  subtitleSearchRequest.value = null
}

/**
 * 停靠侧签是否展示（抽屉收起、右缘留一颗「影片详情」）。
 *
 * 只看状态机（`isDocked`）与“没有别的浮层占着屏幕”：设置窗口 / 顶栏搜索 / 通知抽屉
 * 任一个开着时都不显示，否则侧签会叠在它们旁边乱点。
 */
const showDockedDetailTab = computed<boolean>(() =>
  !!framePluginId.value
  && drawerState.isDocked.value
  && !settingsOpen.value
  && !searchOpen.value
  && !notifyOpen.value,
)

/**
 * 展开态抽屉左缘「收起」侧签是否展示。
 *
 * 与停靠态同一套“浮层独占”口径：抽屉展开时如果设置窗口 / 搜索 / 通知叠在上面，
 * 左缘侧签也会被遮住一半，不如干脆不画。
 */
const showExpandedDetailTab = computed<boolean>(() =>
  !!framePluginId.value
  && drawerState.isOpen.value
  && !settingsOpen.value
  && !searchOpen.value
  && !notifyOpen.value,
)

/**
 * 详情抽屉里点了演员：老实现 `closeAll(); openActor(name)`。
 *
 * 与下面 `openActorFromOverlay()` 的差别：这条入口**总是**把抽屉停靠（`actor`）——
 * 用户是从某一部片的详情跳走的，应当能一键拉回那部片；而浮层（搜索弹窗 / 站点搜索）
 * 里的演员入口不该无故把未打开的旧详情停靠出来。
 */
function openActorFromDetail(name: string): void {
  const target = String(name || '')
  if (!target) return
  drawerState.dockDrawer('actor')
  searchOpen.value = false
  actorFocus.value = target
  actorNonce.value += 1
  section.value = 'actors'
}

/**
 * 浮层（搜索弹窗 / 站点搜索 / 其它视图）里点了演员：老实现 `closeAll(); openActor(name)`。
 */
function openActorFromOverlay(name: string): void {
  const target = String(name || '')
  if (!target) return
  // 详情抽屉当前开着才让它柔和退出（往返会话内退回停靠态，不硬毁会话）。
  if (drawerState.isOpen.value) drawerState.dismissBackdropOrEsc()
  searchOpen.value = false
  actorFocus.value = target
  actorNonce.value += 1
  section.value = 'actors'
}

/** 输入法组合态的 Enter 守卫（FND-009）：选词时按 Enter 不再误触发搜索。 */
function onSearchEnter(event: KeyboardEvent): void {
  enterWithoutComposition(event, runSearch)
}

/** 顶栏搜索：通过 props (`:keyword` + `:search-nonce`) 声明式驱动异步挂载的 SearchDialog。 */
function runSearch(): void {
  const kw = String(query.value || '').trim()
  if (!kw) return
  searchEverOpened.value = true
  searchKeyword.value = kw
  searchNonce.value += 1
  searchOpen.value = true
}

/** 搜索结果里点影片：老 `closeAll(); openMovie(el.dataset.num, el.dataset.id || '')`。 */
function onSearchPickMovie(payload: OpenMoviePayload): void {
  resumeResults.value = true
  searchOpen.value = false
  onOpenMovie(payload)
}

async function loadVersion(): Promise<void> {
  if (!framePluginId.value) return
  try {
    // 宿主自己的路由（`/api/v1/plugin/page/<id>`），走原始请求器、不补插件 id。
    const res: any = await rawApi().get(`plugin/page/${framePluginId.value}`)
    const payload = res && typeof res === 'object' && 'data' in res ? res.data : res
    const value = payload?.plugin_version
    if (typeof value === 'string' && value) {
      version.value = value
      return
    }
  } catch {
    // 拿不到就走下面的兜底；都不行就不显示版本号，不影响界面其余部分。
  }
  // 兜底：宿主 `plugin/page` 只返回 {render_mode, page}，不带插件版本；
  // 而 `plugin/remotes` 的入口 URL 上挂着 `?v=<plugin_version>`（宿主自己拼的），从那里取。
  try {
    const remotes: any = await rawApi().get('plugin/remotes?token=moviepilot')
    const list = Array.isArray(remotes) ? remotes : (remotes?.data ?? [])
    const mine = (Array.isArray(list) ? list : []).find(
      (item: any) => String(item?.id || '').toLowerCase() === framePluginId.value.toLowerCase(),
    )
    const matched = /[?&]v=([^&]+)/.exec(String(mine?.url || ''))
    if (matched) version.value = decodeURIComponent(matched[1])
  } catch {
    // 静默：版本号只是装饰。
  }
}

/** 从信封或裸对象里取一句提示文案。 */
function messageOf(res: any): string {
  if (!res || typeof res !== 'object') return ''
  for (const key of ['message', 'detail', 'msg']) {
    const value = (res as Record<string, any>)[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

/**
 * 顶条「保存修改」（仅设置台）：严格按设计文档 §5 —— 草稿层先合并提交 `rule` + `notify` 到 `POST /rule`，
 * 失败就 toast 报错并**不**把宿主配置交出去（弹窗不关）；成功后才交由宿主保存。
 */
async function saveAll(): Promise<void> {
  if (draftSaving.value) return
  const ok = await saveDraft()
  if (!ok) return
  emit('action')
  await refreshRuntime()
}

/** 「清理缓存」：破坏性操作，先过宿主确认（拿不到注入就降级 `window.confirm`）。 */
async function cleanCache(): Promise<void> {
  const ok = await confirm({
    type: 'warn',
    title: '清理缓存',
    content: '将删除插件缓存目录里的图片与 JSON 缓存（不影响已下载的媒体、不删数据库）。确认继续？',
    confirmText: '清理',
    cancelText: '取消',
  })
  if (!ok) return
  const done = await cleanCacheDraft()
  if (!done) return
  // 清缓存要清干净（FND-012）：以前只清详情与长图，榜单 / PT 广场 / 历史 / 记忆 /
  // 已入库 / 补图缓存都留着，用户看到"点了清理还是旧数据"。现在各缓存模块在 import 时
  // 登记清理函数，这里一次全清（后端缓存目录由 `cleanCacheDraft()` 负责）。
  clearAllCaches()
  // 详情/长图是唯一被「详情预热」越权写入的缓存，这里再显式清一次（不依赖模块加载顺序）。
  clearDetailCache()
  await refreshRuntime(true)
}

/** 「清空通知」：不可恢复，同样先确认。 */
async function clearNotices(): Promise<void> {
  const ok = await confirm({
    type: 'warn',
    title: '清空通知',
    content: `将清空全部 ${draftNotices.value.length} 条通知，且无法恢复。确认继续？`,
    confirmText: '清空',
    cancelText: '取消',
  })
  if (!ok) return
  noticeClearing.value = true
  try {
    // 走 store 这条实现（与通知抽屉同一条）：清空后 store 的 notices 归零 → 顶栏角标**即时**消失。
    // 只清设置台那份草稿的话，角标要等 ≤15s 的下一次 `/bootstrap` 才归零（缺口 G7）。
    const result = await store.clearNotices()
    if (!result.ok) {
      toast.warning(result.message || '清空通知失败')
      return
    }
    draftNotices.value = []          // 设置台「通知」栏显示的就是这个 ref，顺手清掉，免得还列着旧条目
    await refreshRuntime()
  } finally {
    noticeClearing.value = false
  }
}

function closePanel(): void {
  emit('close')
}

function openSubtitleSettings(): void {
  openSettings()
  settingsSection.value = 'subtitles'
}

/**
 * 打开设置窗口（左栏底部那颗「⚙ 打开设置台」，以及「站点搜索 → 改范围」「订阅 → 改规则」）。
 *
 * 设置是**本组件内的独立窗口**：打开只是把数据台之上的那一层盖上来，数据台本身不卸载、
 * 不换弹窗，所以关掉它必然回到数据台 —— 这正是用户要的"关掉设置就回主界面"。
 *
 * 顺带办两件事：① 读一次「落到哪一栏」的一次性便签（`settingsJump.ts`）；
 * ② 首次打开时把设置草稿拉起来（`/rule` + `/notices`，都在本机、很快）。
 */
const settingsContent = ref<HTMLElement | null>(null)
let focusLogin = false
function showLogin() {
  if (!focusLogin) return
  focusLogin = false
  const panel = settingsContent.value
  const login = panel?.querySelector<HTMLElement>('.avh-auth')
  if (panel && login) panel.scrollTop += login.getBoundingClientRect().top - panel.getBoundingClientRect().top - 54
}
const missingTarget = ref('')
function locateNotice(target: string) {
  if (target === 'settings:general') {
    notifyOpen.value = false
    openSettings()
    settingsSection.value = 'general'
    focusLogin = true
    return
  }
  const match = /^(tasks|downloads):([\w.-]+)$/.exec(target)
  if (!match) return
  const [, page, id] = match
  const exists = page === 'tasks'
    ? store.tasks.value.some(task => task.id === id && task.state === 'await')
    : store.queue.value.some(item => item.id === id && !['failed','done','canceled'].includes(item.state || ''))
  notifyOpen.value = false
  missingTarget.value = exists ? '' : '该目标已处理或暂不可用'
  store.destination.value = { page: page!, id: exists ? id! : '' }
}
function openSettings(): void {
  applyPendingSection()
  ensureDraft()
  settingsOpen.value = true
}

/**
 * 设置草稿只在**第一次打开设置窗口**时拉一次（`/rule` + `/notices`）：
 * 数据台弹窗里的用户可能根本不进设置，那两次请求就不该发。
 *
 * 顺带补一次**宿主配置真实值**：宿主 `./Page`（数据台弹窗）**不传** `initialConfig`，
 * 而宿主配置是整份覆盖的 `PUT plugin/<id>` —— 拿空草稿去 PUT 会把 `enabled` / `proxy`
 * 一起写没。2026-10-11 真机就是这么把插件关掉、代理也清空的（详见 `hostLoaded` 的说明）。
 * `./Config` 入口（宿主传了 `initialConfig`）不需要这一步：`hostLoaded` 一开始就是 true。
 *
 * 规则与通知只在首次打开时拉取；**宿主配置每次打开都补一次**：`loadHostConfig()` 自己
 * 在 `hostLoaded` 为真时立即返回，读失败过一次的用户重开设置窗口即可再试，不会被
 * `hostLoaded` 闸门永久挡在「保存失败」上。
 */
let draftInFlight = false
function ensureDraft(): void {
  // FND-005 ④：`draftLoaded` 只由草稿层在**加载成功后**置位（`useSettingsDraft.loaded`）。
  // 旧实现在 `loadDraft()` 返回**之前**就把它置 true —— 首次 `GET /rule` 失败后，
  // 关掉再开设置窗口永远不会重试，错误条上也没有出口。
  if (!draftLoaded.value && !draftInFlight) {
    draftInFlight = true
    void (async () => {
      try {
        await loadDraft()
      } finally {
        draftInFlight = false
      }
    })()
  }
  if (!hostLoaded.value) void loadHostConfig()
}

/** 错误条上的「重试」：`loadDraft()` 失败后 `loaded` 仍是 false，直接再走一次 `ensureDraft`。 */
function retryDraft(): void {
  ensureDraft()
}

/** 读一次宿主保存的插件配置（宿主路由 `GET plugin/<实例id>`），给草稿补上基准值。 */
async function loadHostConfig(): Promise<void> {
  if (hostLoaded.value) return
  const api = rawApi()
  if (!api.get || !pluginId.value) return
  try {
    const res: any = await api.get(`plugin/${pluginId.value}`, { feedback: 'silent' })
    const payload = res && typeof res === 'object' && 'data' in res ? res.data : res
    hydrateHost(payload)
  } catch {
    // 拿不到就保持 hostLoaded=false：保存时第 2 步会被挡下（宁可报错，也不写空配置）。
  }
}

/**
 * 关闭设置窗口（FND-005 ⑤）：有未保存改动先问一句，确认后才丢弃草稿并关闭。
 *
 * 所有关法（右上 ×、Esc、点遮罩、`mode` 切走）都走这里 —— 前三种由模板上的
 * `@update:model-value` 拦下（`v-dialog` 只用 `:model-value` 受控，不直接改状态），
 * `mode` 切走那条是宿主在关整个弹窗，用 `force = true`（问也来不及，也不算欺骗）。
 */
/** 关闭确认正在等用户选择：期间再按 Esc / 再点 × 不再叠第二个确认框。 */
let closingSettings = false

async function closeSettings(force = false): Promise<void> {
  if (!settingsOpen.value || closingSettings) return
  if (!force && (dirty.value || btSourcesDirty.value)) {
    closingSettings = true
    try {
      const ok = await confirm({
        type: 'warn',
        title: '有未保存的设置',
        content: '关闭设置窗口会丢弃这次还没保存的改动（默认规则 / 宿主配置 / 通知 / 外部 BT 源）。确认关闭？',
        confirmText: '丢弃并关闭',
        cancelText: '继续编辑',
      })
      if (!ok) return
    } finally {
      closingSettings = false
    }
  }
  draft.reset()
  resetBtSourcesDraft()
  settingsOpen.value = false
}

/**
 * 保存宿主配置（`enabled` / `proxy` / `javdb_bin` / `data_root` / `emby_host` / `emby_apikey`
 * / `cache_max_gb`）：按入口分两条路。
 *
 * - **配置弹窗侧**（`mode === 'settings'`，用户从插件卡片的「设置」菜单进来）：
 *   交给宿主 —— 宿主的 `PluginConfigDialog` 接了 `save`，它自己 `PUT plugin/<id>`，
 *   并顺带刷新插件卡与侧栏导航；
 * - **数据台侧**（`mode === 'data'`，用户点开插件详情后在里面进设置）：
 *   宿主**没接** `save` —— MP v3.1.4 前端产物实测，`PluginDataDialog` 的 vue 分支只绑了
 *   `action` / `layout` / `switch` / `close`，所以这一步得我们按同一条宿主路由自己 PUT。
 *   路径固定 `plugin/<实例id>`：宿主只在**分身**场景才重写 `plugin/<源id>`，
 *   而我们这里写的就是实例 id，普通安装与分身都对得上（详见 `api/pluginInstance.ts`）。
 *
 * **前置条件**：必须已经读到过宿主配置（`hostLoaded`）。`PUT plugin/<id>` 是整份覆盖，
 * 草稿里那七个字段就是配置的全部内容；基准没读到就提交等于把配置清空 —— 直接抛错，
 * 让草稿层的 catch 提示「保存失败」，脏标记留着，用户重开设置窗口再试。
 */
async function saveHostConfig(config: PluginConfig): Promise<void> {
  if (!hostLoaded.value) {
    throw new Error('尚未读到插件配置，本次未提交宿主配置（请关掉设置窗口重开一次再保存）')
  }
  if (!pluginId.value) {
    throw new Error('缺少插件实例 id，无法保存宿主配置')
  }
  if (settingsEntry.value) {
    // `./Config`：宿主负责 PUT（交回去才能拿到插件卡与侧栏的后续刷新），但它**不回结果**。
    // FND-005 ①：发出去之后按「读回来对账」判定成败 —— 对不上就抛错，让草稿层报失败、
    // 保留「● 未保存」，不再像旧实现那样无条件弹「已保存」。
    emit('save', { ...config })
    const confirmed = await confirmHostConfigSaved({
      submitted: config,
      read: () => readHostConfig(),
      // 宿主 PUT 与 `save` 事件同一拍发出，第一次读常常还是旧值：给两次补读（最多 ~400ms）。
      attempts: 3,
      delayMs: 200,
    })
    if (!confirmed) {
      throw new Error('宿主没有确认这次保存：读回来的插件配置仍是旧值，请重试或检查宿主日志')
    }
    return
  }
  const api = rawApi()
  if (!api.put) {
    throw new Error('宿主不支持保存插件配置（缺少 PUT 能力）')
  }
  const res: any = await api.put(`plugin/${pluginId.value}`, config, { feedback: 'silent' })
  const payload = res && typeof res === 'object' && 'data' in res ? res.data : res
  if (payload?.success === false) {
    throw new Error(messageOf(payload) || '插件配置保存失败')
  }
}

/** 读一次宿主上保存的插件配置（`GET plugin/<实例id>`）；失败返回 null。 */
async function readHostConfig(): Promise<PluginConfig | null> {
  const api = rawApi()
  if (!api.get || !pluginId.value) return null
  try {
    const res: any = await api.get(`plugin/${pluginId.value}`, { feedback: 'silent' })
    const payload = res && typeof res === 'object' && 'data' in res ? res.data : res
    return payload && typeof payload === 'object' ? (payload as PluginConfig) : null
  } catch {
    return null
  }
}

watch(
  () => props.mode,
  (mode) => {
    // 同一个实例被宿主复用、mode 从 data 变到 settings（或反过来）时，跟着把设置窗口开合一次。
    if (mode === 'settings') openSettings()
    else void closeSettings(true)
  },
)

/**
 * 设置窗口落点：数据台里点「改范围 / 改规则」时，视图先写一张一次性便签
 * （`settingsJump.ts` 的 `requestSettingsSection`）再发 `switch`，这里在**打开窗口前**取走它。
 *
 * 便签机制保留原样：它本来就是"跨实例传一次落点"的办法，现在虽然同一个 Console 就能定位，
 * 但视图那侧不必改（少动一处就少一处回归面）；读后即删，便签为空或栏目名不认识就停在当前栏。
 */
function applyPendingSection(): void {
  const pending = takePendingSettingsSection()
  focusLogin = pending === 'general'
  // 「落地到哪一栏」**认不出就忽略**：栏目 key 从开发期就在变（0.3.x 的 `SETTINGS_SECTIONS`
  // 只有七栏，0.9.0 才加「演员」），一个过期的 key 不该让设置窗口停在空白上 ——
  // 认不出就留在当前栏（0.9.1 的「透明设置窗口」就是它留下的：落点是一个没有面板的 key）。
  if (pending && SETTINGS_SECTIONS.some(item => item.key === pending)) {
    settingsSection.value = pending
    ensureSectionReady(pending)
  } else if (pending) {
    settingsSection.value = SETTINGS_SECTIONS[0]!.key
  }
}

onMounted(() => {
  // 设计文档 §3：弹窗宽度由 `layout` 事件声明（宿主默认 80rem）。
  emit('layout', { maxWidth: DEFAULT_MAX_WIDTH })
  runtime.start()
  void loadVersion()
  if (props.mode === 'settings') {
    // 配置弹窗入口：一进来就把设置窗口打开（便签在这时也再取一次，覆盖 setup 后才写入的情况）。
    openSettings()
  }
})

onBeforeUnmount(() => {
  runtime.stop()
})
</script>

<template>
  <div class="avh-console">
    <v-toolbar density="comfortable" color="surface" class="avh-topbar">
      <!--
        顶栏 = **三段式**：左块（图标 + 标题 + 版本 + 「已停用」chip）/ 中间搜索框 / 右块（🔔 + 关闭）。
        为什么改：原来是「标题 + `<v-spacer>` + 搜索框 + 一串按钮」，右侧按钮越多，搜索框就被推得越靠右
        —— 真机实测它与工具条的几何中心差 53~177px。现在左右两块都是 `flex: 1 1 0`
        （flex-basis 为 0、grow 相同 → 严格等宽），搜索框是固定基准宽的第三段，
        于是它必然落在工具条几何中心，与右块有几颗按钮无关。
      -->
      <div class="avh-topbar__left">
        <img class="avh-brand ms-2" :src="brandUrl" width="31" height="31" alt="" />
        <v-toolbar-title class="avh-title">
          <span class="text-h6">AV 资源助手</span>
          <span v-if="version" class="text-caption text-medium-emphasis">v{{ version }}</span>
          <v-chip
            v-if="overview.enabled === false"
            size="x-small"
            color="warning"
            variant="tonal"
          >已停用</v-chip>
        </v-toolbar-title>
      </div>

      <!-- 顶栏搜索（老 `ui/index.html` 的 `#qInput` / `#qBtn`）：占位符与按钮文案逐字照抄。
           「搜索」按钮嵌在输入框的 `#append-inner` 里，输入框与按钮同高、同一层描边，
           不再出现 40px 输入框与 28px 按钮高低错位 12px 的割裂。 -->
      <div class="avh-searchbox">
        <v-text-field
          v-model="query"
          density="compact"
          variant="outlined"
          hide-details
          single-line
          clearable
          autocomplete="off"
          prepend-inner-icon="mdi-magnify"
          placeholder="搜索番号 / 演员（如 SSIS-001）…"
          class="avh-searchbox__input"
          @keydown.enter="onSearchEnter"
        >
          <template #append-inner>
            <v-btn
              color="primary"
              variant="flat"
              size="x-small"
              class="avh-searchbox__btn"
              @click="runSearch"
            >搜索</v-btn>
          </template>
        </v-text-field>
      </div>

      <!-- 右块：与左块严格等宽的第三段，内容右对齐 —— 两块等宽才是搜索框居中的前提。 -->
      <div class="avh-topbar__right">
        <!--
          通知（老 `ui/index.html` 顶条最右那颗 `#bellBtn`）。
          位置与老实现一致：搜索框右侧、破坏性/主操作按钮之前。
          图标换成与右侧「关闭」同一套 `mdi-*` 图标，未读角标是绝对定位的胶囊红点；
          未读为 0 时整颗不画（等价老 `.bellbadge.zero{display:none}`）。
        -->
        <v-btn
          variant="text"
          class="avh-bell"
          title="通知"
          icon
          @click="openNotify"
        >
          <v-icon icon="mdi-bell-outline" />
          <span v-if="notifyUnread() > 0" class="avh-bellbadge">{{ notifyUnread() }}</span>
        </v-btn>

        <!-- 顶栏**没有**「运行一次」：用户明确要求删掉 —— 功能冗余（「订阅」栏自带「检查一次」、
             「我的演员」栏自带「检查她」，都在各自视图里，未受影响），而且它占着顶栏右端、
             把搜索框挤离几何中心。随它一起删掉的还有 `runCheck()` 与 `running` ref。 -->

        <!-- 「保存修改」也不在这里：它跟着设置窗口走（见下面那个 v-dialog 的顶条），
             数据台本身没有可保存的东西。 -->

        <v-btn variant="text" prepend-icon="mdi-close" class="me-2" @click="closePanel">关闭</v-btn>
      </div>
    </v-toolbar>

    <v-divider />

    <div class="avh-body">
      <!--
        左栏：上 = 滚动区（栏目列表 + 运行概况），下 = 钉底的设置入口。
        运行概况原本是内容区右侧独立的一栏（`<aside class="avh-side">`，白占 264px、还把内容区挤窄），
        现在搬进这里：窄栏里它照样完整可读，内容区则拿到整宽。
      -->
      <nav class="avh-nav">
        <label class="avh-chooser">
          <svg class="avh-nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="navIcons[section]" /></svg>
          <select :value="section" aria-label="切换栏目" @change="choosePage">
            <optgroup v-for="group in navGroups" :key="group.title" :label="group.title">
              <option v-for="item in group.items" :key="item.key" :value="item.key">{{ item.title }}{{ item.badge?.count ? ' · ' + item.badge.count : '' }}</option>
            </optgroup>
          </select>
        </label>
        <div class="avh-nav__scroll">
          <v-list density="compact" nav :selected="[activeNavKey]" mandatory>
            <template v-for="group in navGroups" :key="group.title">
            <v-list-subheader>{{ group.title }}</v-list-subheader>
            <!--
              数量角标（老 `nav .pill`）：`#append` 插槽画在标题右侧，与老 `<button>文字<span class="pill">`
              的位置一致。「发现榜单」「站点搜索」的 `badge` 为 `null` → 不画，照老实现。
            -->
            <v-list-item
              v-for="item in group.items"
              :key="item.key"
              :value="`data:${item.key}`"
              :title="item.title"
              @click="pick(item)"
            >
              <template #prepend>
                <svg class="avh-nav-icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path :d="navIcons[item.key]" />
                </svg>
              </template>
              <template #append>
                <span
                  v-if="item.badge"
                  class="avh-pill"
                  :class="{ 'avh-pill--warn': item.badge.warn, 'avh-pill--zero': item.badge.count === 0 }"
                >{{ item.badge.count }}</span>
              </template>
            </v-list-item>
            </template>
          </v-list>

          <!-- 运行概况（挂载后取 /bootstrap，自适应轮询，页面不可见时暂停）。
               4 项核心计数排成 2×2 指标格：点任意一格切到对应栏目，兼顾仪表盘与快捷入口；
               下方两行辅助状态（缓存占用配比例条、下次检查）把原来 7 行竖排的高度收掉约 35%。 -->
          <v-card variant="outlined" class="avh-overview mt-2">
            <v-card-item>
              <template #prepend>
                <v-icon icon="mdi-gauge" color="primary" />
              </template>
              <v-card-title class="text-body-2 font-weight-medium">运行概况</v-card-title>
              <template #append>
                <v-btn
                  icon="mdi-refresh"
                  size="x-small"
                  variant="text"
                  title="刷新运行概况"
                  aria-label="刷新运行概况"
                  :loading="runtimeLoading"
                  @click="refreshRuntime(true)"
                />
              </template>
            </v-card-item>
            <v-card-subtitle v-if="updatedAt" class="text-caption">更新于 {{ updatedAt }}</v-card-subtitle>

            <v-card-text>
              <div class="avh-overview__row">
                <span>缓存占用</span>
                <span class="avh-overview__value">
                  {{ overview.cacheSize }}<template v-if="cacheLimitText !== '—'"> / {{ cacheLimitText }}</template>
                </span>
              </div>
              <div v-if="cachePercent !== null" class="avh-cachebar">
                <span class="avh-cachebar__fill" :style="{ width: cachePercent + '%' }" />
              </div>

              <div class="avh-overview__row">
                <span>最早可检查</span>
                <span class="avh-overview__value">{{ overview.nextCheck }}</span>
              </div>
              <div class="avh-overview__row">
                <span>计划触发</span><span class="avh-overview__value">{{ (bootstrap as any)?.check?.scheduled || '未知' }}</span>
              </div>

              <v-alert
                v-if="runtimeError"
                type="warning"
                variant="tonal"
                density="compact"
                class="mt-2 text-caption"
              >{{ runtimeError }}</v-alert>
            </v-card-text>
          </v-card>
        </div>

        <!-- 设置唯一入口：打开本组件内的设置窗口（不是宿主弹窗互换）。
             设置窗口里**没有**「打开数据台」那颗按钮 —— 关掉窗口本来就回到这里。
             它钉在左栏最底部（`.avh-nav__switch` 的 `margin-top: auto`）：滚动区怎么滚都不动它。 -->
        <v-btn
          block
          size="small"
          variant="text"
          prepend-icon="mdi-cog-outline"
          class="avh-nav__switch"
          @click="openSettings"
        >打开设置</v-btn>
      </nav>

      <v-divider vertical />

      <!-- 内容区 -->
      <section ref="contentEl" class="avh-content">
        <v-alert v-if="missingTarget" variant="tonal" density="compact" closable @click:close="missingTarget = ''">
          {{ missingTarget }} <v-btn size="small" variant="text" @click="missingTarget = ''; goSection('tasks')">返回任务列表</v-btn>
        </v-alert>
        <!--
          窄屏运行概况折叠后仍保留**故障提示与刷新入口**（FND-011）：`≤768px` 时
          `.avh-overview` 整块 `display:none`，把 runtimeError 报警条与那颗刷新按钮一起藏了 ——
          手机上只看到一片空白，没法排障。这条只在窄屏显示（桌面仍用概况卡片，不重复）。
        -->
        <div
          v-if="runtimeError || runtimeLoading"
          class="avh-mobilenote"
          :class="{ 'avh-mobilenote--error': !!runtimeError }"
          role="status"
        >
          <v-icon :icon="runtimeError ? 'mdi-alert-circle-outline' : 'mdi-progress-clock'" size="16" />
          <span class="avh-mobilenote__text">{{ runtimeError || '正在读取运行概况…' }}</span>
          <v-btn
            icon="mdi-refresh"
            size="x-small"
            variant="text"
            aria-label="刷新运行概况"
            :loading="runtimeLoading"
            @click="refreshRuntime(true)"
          />
        </div>
        <!-- 已原生化的栏目走 Vue 组件（见 NATIVE_VIEWS）。旧内嵌应用（`ui/` iframe）2026-11-01
             删除：这张表里没有的栏目不再有兜底页面，直接给一句可照做的提示。 -->
        <!-- 「站点搜索」单独常驻（`v-show` 切显隐）：从详情跳过来再切走再回来，
             组件不卸载，搜索结果与输入都还在（v1.1.0 阶段四）。 -->
        <SiteSearchView
          v-if="siteSearchVisited && framePluginId"
          v-show="section === 'sitesearch'"
          :store="store"
          :plugin-id="framePluginId"
          :api="currentApi()"
          :toast="injectedToast"
          :search-request="siteSearchRequest"
          @search-consumed="consumeSiteSearch"
          @search-started="drawerState.onSiteSearchStarted"
          @switch="openSettings"
          @refresh-side="refreshRuntime(true)"
          @open-movie="onOpenMovie"
          @open-actor="openActorFromOverlay"
        />

        <SubtitleSearchView
          v-if="subtitleSearchVisited && framePluginId"
          v-show="section === 'subtitles'"
          :api="currentApi()"
          :toast="injectedToast"
          :search-request="subtitleSearchRequest"
          :plugin-id="framePluginId"
          :active="section === 'subtitles' && !settingsOpen"
          @search-consumed="consumeSubtitleSearch"
          @settings="openSubtitleSettings"
          @open-movie="onOpenMovie"
        />

        <DownloadsView v-if="downloadsVisited && framePluginId" v-show="section === 'downloads'"
          :key="'queue-'+framePluginId" :visible="section === 'downloads'"
          :store="store" :plugin-id="framePluginId" :api="currentApi()" :toast="injectedToast"
          @refresh-side="refreshRuntime(true)" @open-movie="onOpenMovie" @open-actor="openActorFromOverlay" />
        <DiscoverView v-if="framePluginId" v-show="section === 'discover'"
          :key="'discover-'+framePluginId" :settings-open="settingsOpen" :bootstrap="bootstrap" :store="store" :plugin-id="framePluginId" :api="currentApi()"
          :toast="injectedToast" @switch="openSettings" @open-movie="onOpenMovie" @open-actor="openActorFromOverlay" />
        <component
          :is="nativeView"
          v-if="nativeView && framePluginId && !['sitesearch','downloads','discover','subtitles'].includes(section)"
          :key="section === 'actors' ? `actors:${actorNonce}` : section"
          :store="store"
          :plugin-id="framePluginId"
          :api="currentApi()"
          :toast="injectedToast"
          :focus-actor="section === 'actors' ? actorFocus : ''"
          @switch="openSettings"
          @refresh-side="refreshRuntime(true)"
          @open-movie="onOpenMovie"
          @open-actor="openActorFromOverlay"
        />
        <!-- 内容区兜底提示：只有在「这一栏既没有专用视图、也没有原生化组件」时才出现 -->
        <v-alert v-else-if="!framePluginId || !nativeView" type="warning" variant="tonal">
          {{ framePluginId
            ? '这一栏还没有原生视图（旧的内嵌应用已下线），请升级插件或把栏目切回去。'
            : '宿主没有传入 pluginId，界面无法定位自己所属的插件实例。' }}
        </v-alert>
      </section>
    </div>

    <!--
      设置窗口（2026-10-11 重构）：**本组件内的独立弹窗**，盖在数据台之上。

      为什么不再走宿主的 Page ⇄ Config 互换：
      - 宿主换弹窗时会把数据台那个弹窗一起关掉（`PluginDataDialog` 的 `closeOn` 含 `switch`），
        于是"关掉设置"只能要么停在设置页、要么整个界面消失 —— 用户实测的两个症状都出自这里；
      - 弹窗层次由宿主栈决定，一旦同名事件被转发两次（`defineEmits` 写法踩过的坑，见
        `emitContract.ts`）就会叠出两层一模一样的设置弹窗，第一下"关闭"看起来毫无反应。

      现在这一层的开合完全由本组件掌握：**任何**关闭方式（右上 ×、ESC、点遮罩）
      都走 `closeSettings()`（有未保存改动先问一句，FND-005 ⑤），数据台一直在下面，
      关掉必然回到主界面。
      窗口里也**没有**「打开数据台」按钮 —— 关掉就是数据台。
    -->
    <v-dialog
      :model-value="settingsOpen"
      @after-enter="showLogin"
      class="avh-dialog"
      transition="avh-dialog"
      max-width="1120"
      scrollable
      @update:model-value="(value: any) => { if (!value) void closeSettings() }"
    >
      <v-card class="avh-settings">
        <v-toolbar density="comfortable" color="surface" class="avh-settings__bar">
          <img class="avh-brand ms-2" :src="brandUrl" width="29" height="29" alt="" />
          <v-toolbar-title class="text-h6">设置</v-toolbar-title>

          <v-spacer />

          <!-- 保存按钮跟着设置窗口走：数据台没有可保存的东西。
               草稿还在读（`draftLoading`）时禁用：此时提交的是空草稿，会把宿主配置清空。 -->
          <v-btn
            :color="dirty ? 'warning' : 'primary'"
            :variant="dirty ? 'flat' : 'tonal'"
            prepend-icon="mdi-content-save"
            :loading="draftSaving"
            :disabled="draftLoading"
            class="me-2"
            @click="saveAll"
            :aria-label="saveButtonLabel"
          >保存修改<span v-if="dirty" class="avh-save-state"> ● 未保存</span></v-btn>

          <v-btn
            variant="text"
            icon="mdi-close"
            title="关闭设置（回到数据台）"
            aria-label="关闭设置（回到数据台）"
            class="me-2"
            @click="closeSettings()"
          />
        </v-toolbar>

        <v-divider />

        <div class="avh-receipts" role="status">
          <span>规则与通知 · {{ savedState(draft.receipts.rule, draft.ruleDirty.value || draft.notifyDirty.value) }}</span>
          <span>宿主配置 · {{ savedState(draft.receipts.host, draft.hostDirty.value) }}</span>
          <button type="button" @click="settingsSection = 'sites'">外部 BT 源 · {{ savedState(sourceReceipt, btSourcesDirty) }}（单独保存）</button>
          <v-btn v-if="dirty && [draft.receipts.host,draft.receipts.rule].includes('保存失败')"
            variant="tonal" color="warning" size="small" :loading="draftSaving" @click="saveAll">重试未保存项</v-btn>
        </div>
        <div class="avh-settings__body">
          <!-- 左栏：设置七栏 -->
          <nav class="avh-settings__nav">
            <v-list density="compact" nav :selected="[settingsSection]" mandatory>
              <v-list-item
                v-for="item in SETTINGS_SECTIONS"
                :key="item.key"
                :value="item.key"
                :prepend-icon="item.icon"
                :title="item.title"
                @click="pickSetting(item)"
              >
                <template #append>
                  <v-icon
                    v-if="sectionDirty(item.key)"
                    icon="mdi-circle"
                    size="8"
                    color="warning"
                    title="本栏有未保存改动"
                  />
                </template>
              </v-list-item>
            </v-list>
          </nav>

          <v-divider vertical />

          <!-- 右栏：当前设置栏 -->
          <section ref="settingsContent" class="avh-settings__content">
            <v-alert
              v-if="draftError"
              type="warning"
              variant="tonal"
              density="compact"
              class="text-caption mb-3"
            >
              {{ draftError }}
              <v-btn
                size="small"
                variant="text"
                color="warning"
                prepend-icon="mdi-refresh"
                :loading="draftLoading"
                class="ms-2"
                @click="retryDraft"
              >重试</v-btn>
            </v-alert>

            <div class="avh-settings__head">
              <v-icon :icon="activeSetting.icon" size="18" color="primary" />
              <span class="avh-settings__title">{{ activeSetting.title }}</span>
              <span v-if="activeSettingHint" class="avh-settings__hint">{{ activeSettingHint }}</span>
            </div>

            <!-- 规则草稿还没到位时才出骨架（`/rule` 在飞）。它是独立的，不参与下面的
                 v-if/v-else-if 链：否则「常规」「通知」这些不依赖规则的栏目会被一起挡住。 -->
            <v-skeleton-loader v-if="draftLoading && !ruleView" type="article" class="mb-3" />

            <GeneralPanel
              v-if="settingsSection === 'general'"
              :config="hostConfig"
              :enabled-known="enabledKnown"
              :api="currentApi()"
              :toast="injectedToast"
              @patch="(patch: any) => Object.assign(hostConfig, patch)"
            />

            <SitesPanel
              @save-status="sourceReceipt = $event"
              v-else-if="settingsSection === 'sites'"
              :sites="ruleView?.sites || []"
              :pref-sites="ruleView?.prefSites || []"
              :options="sites"
              :loaded="sitesLoaded"
              :api="currentApi()"
              :toast="injectedToast"
              @update:sites="(value: string[]) => patchRule({ sites: value })"
              @update:pref-sites="(value: string[]) => patchRule({ prefSites: value })"
            />

            <SubtitlesPanel
              v-else-if="settingsSection === 'subtitles'"
              :api="currentApi()"
              :config="hostConfig"
              :disabled="!hostLoaded || draftSaving"
              @patch="(patch: Partial<typeof hostConfig>) => Object.assign(hostConfig, patch)"
            />

            <RulePanel
              v-else-if="settingsSection === 'rule' && ruleView"
              :rule="ruleView"
              :policy-min-interval="checkInfo?.minIntervalMin || 0"
              :site-scope-count="ruleView.sites.length"
              :site-options="sites"
              :sites-loaded="sitesLoaded"
              :downloader-options="downloaderOptions"
              @patch="patchRule"
            />

            <!-- 通知栏：拿不到 `GET /notify` 的清单时传 undefined，由 NotifyPanel 自己的
                 props 默认值兜底。 -->
            <NotifyPanel
              v-else-if="settingsSection === 'notify'"
              :settings="notifyView"
              :channels="notifyMeta?.channels"
              :kinds="notifyMeta?.kinds"
              :cron-text="notifyMeta?.cronText || ''"
              :load-error="notifyLoadError"
              :notices="draftNotices"
              :loading="noticeLoading"
              :clearing="noticeClearing"
              @patch="patchNotify"
              @test-channel="testChannel"
              @clear="clearNotices"
              @reload="() => reloadNotices()"
            />

            <LibraryPanel
              :connection-changed="draft.connectionChanged.value"
              v-else-if="settingsSection === 'library'"
              :config="hostConfig"
              :validation="validation"
              :api="currentApi()"
              :toast="injectedToast"
              @patch="(patch: any) => Object.assign(hostConfig, patch)"
            />

            <RuntimePanel
              v-else-if="settingsSection === 'runtime'"
              :config="hostConfig"
              :cache-text="cacheText"
              :cache-bytes="cacheBytes"
              :check="checkInfo"
              :cleaning="cacheCleaning"
              :loading="runtimeLoading"
              @patch="(patch: any) => Object.assign(hostConfig, patch)"
              @clean="cleanCache"
              @refresh="refreshRuntime(true)"
            />

            <AboutPanel
              v-else-if="settingsSection === 'about'"
              :version="version"
              :plugin-id="props.pluginId"
              :source-plugin-id="props.sourcePluginId"
              :config="hostConfig"
            />

            <v-alert v-else-if="!sectionHasPanel" type="warning" variant="tonal" density="compact" class="text-caption mb-3">
              本栏「{{ activeSetting.title }}」没有可显示的内容（0.9.1 的兜底提示）：
              这个栏目在这个版本里没有对应的面板。请点左栏其它栏目，或把插件升到最新版。
            </v-alert>
          </section>
        </div>
      </v-card>
    </v-dialog>

    <!--
      停靠态「影片详情」侧签：紧贴插件窗体右边缘。
      详情抽屉收起时完全交给 Vuetify 隐藏，不让抽屉本体露在弹窗右侧，只留这颗侧签；
      它由两颗同级按钮组成（外层 div 只负责定位与整体视觉，不嵌 button）：
      上面那颗点一下重新展开同一部影片的详情，下面的小 `×` 一键消掉侧签（硬关闭）。
    -->
    <div v-if="showDockedDetailTab" class="avh-detail-tab-docked">
      <button
        type="button"
        class="avh-detail-tab-docked__open"
        :title="'展开影片详情 · ' + drawerState.number.value"
        aria-label="展开影片详情"
        aria-expanded="false"
        @click="drawerState.reopenDocked()"
      >
        <v-icon icon="mdi-chevron-left" size="16" />
        <span class="avh-detail-tab-docked__text">影片详情</span>
      </button>
      <button
        type="button"
        class="avh-detail-tab-docked__close"
        title="关闭侧签"
        aria-label="关闭侧签"
        @click.stop="drawerState.closeDrawer()"
      >
        <v-icon icon="mdi-close" size="12" />
      </button>
    </div>

    <!--
      跨栏目的三个弹层（按需异步拆包 + 首次打开后才挂载）：
      挂在壳的根节点上，切栏目不会把已经打开的浮层弄丢。
    -->
    <DetailDrawer
      v-if="framePluginId && drawerState.everOpened.value"
      :open="drawerState.isOpen.value"
      :number="drawerState.number.value"
      :id="drawerState.id.value"
      :seed-movie="drawerState.seed.value"
      :store="store"
      :plugin-id="framePluginId"
      :api="currentApi()"
      :toast="injectedToast"
      :show-tab="showExpandedDetailTab"
      @close="drawerState.closeDrawer()"
      @dismiss="drawerState.dismissBackdropOrEsc()"
      @dock="drawerState.dockDrawer('manual')"
      @open-actor="openActorFromDetail"
      @refresh-side="refreshRuntime(true)"
      @site-search="openSiteSearchFromDetail"
      @subtitle-search="openSubtitleSearchFromDetail"
    />

    <SearchDialog
      v-if="framePluginId && searchEverOpened"
      :key="framePluginId"
      :suspended="resumeResults"
      :open="searchOpen"
      :keyword="searchKeyword"
      :search-nonce="searchNonce"
      :store="store"
      :plugin-id="framePluginId"
      :api="currentApi()"
      @close="searchOpen = false"
      @open-movie="onSearchPickMovie"
      @open-actor="openActorFromOverlay"
    />

    <!--
      通知抽屉（S6-8）：列表就是 `store.notices`（`/bootstrap` 轮询那份），
      「清空」走 `store.clearNotices()`；已读位点由抽屉内部上移（打开即已读）。
    -->
    <NotifyDrawer
      v-if="notifyEverOpened"
      :open="notifyOpen"
      :notices="store.notices.value"
      :plugin-id="framePluginId"
      :clearing="noticeClearing"
      @close="notifyOpen = false"
      @locate="locateNotice"
      @clear="clearNoticesFromDrawer"
    />

    <!--
      底部居中的提示条（0.6.0）：只有它和宿主 toast 两条通道。
      宿主 toast 是右下角（`vue-toastification` + MP 的 `position:"bottom-right"`），
      而「PT 站未找到资源」这类提示按用户要求要在界面中间下方 —— 见
      `composables/bottomToast.ts` 的文件头。挂在这里，任何子组件都能推。
    -->
    <BottomToast />
  </div>
</template>

<style scoped>
.avh-console {
  position: relative;
  display: flex;
  flex-direction: column;
  /*
   * 固定高度：宿主弹窗是**按内容量尺寸**的，根盒子不定高时「发现榜单」能长到 5562px、
   * 其它栏目只有 501~645px，于是切栏目弹窗忽大忽小。78vh 是本项目既有口径
   * （旧内嵌 iframe 时代定下的高度），**不用** `calc(100vh - …)`（改它需要真机调，设计文档 §7）。
   * `min-height` 兜住矮视口，`overflow: hidden` 让多出来的内容由内部滚动消化（内容区本来就
   * 是 `overflow: auto`），根盒子从此不再长高 —— 任何栏目下弹窗外框都一样大。
   */
  height: 78vh;
  /* 矮视口（手机横屏 / 分屏）不再被写死的 520px 撑破弹窗（FND-011） */
  min-height: min(520px, 86vh);
  overflow: hidden;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
}

/* 收起态「影片详情」停靠侧签：固定在插件窗体右边缘垂直居中，视觉与抽屉展开态侧签一致 */
/*
 * 停靠态侧签（抽屉收起后右缘那颗）。
 *
 * 外层容器只负责定位与**整体视觉**（圆角 / 主色底 / 边框 / 阴影），上下两颗按钮
 * 共享这套外观、各自只做 hover 反馈；`overflow: hidden` 把子元素的方角裁进容器圆角，
 * 底部小 `×` 与上面的展开按钮之间用一条半透明白线轻差分。
 */
.avh-detail-tab-docked {
  position: absolute;
  top: 50%;
  right: 0;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  align-items: stretch;
  overflow: hidden;
  color: rgb(var(--v-theme-surface));
  white-space: nowrap;
  border: 1px solid rgb(var(--v-theme-primary));
  border-right: none;
  border-radius: 8px 0 0 8px;
  background: rgb(var(--v-theme-primary));
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18);
  z-index: 20;
}

/* 两颗按钮的公共部分：无内建样式、纯自绘（不能嵌 button，所以外层是 div） */
.avh-detail-tab-docked__open,
.avh-detail-tab-docked__close {
  display: flex;
  align-items: center;
  justify-content: center;
  color: inherit;
  font: inherit;
  background: transparent;
  border: none;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

/* 展开按钮：竖排文字（图标在上、文字在下） */
.avh-detail-tab-docked__open {
  flex-direction: column;
  gap: 6px;
  padding: 12px 6px 10px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 2px;
}

/* 底部小 `×`：与展开按钮之间一条轻分线，占位紧凑，悬停时提亮 */
.avh-detail-tab-docked__close {
  padding: 6px 4px;
  border-top: 1px solid rgba(255, 255, 255, 0.22);
}

.avh-detail-tab-docked__open:hover,
.avh-detail-tab-docked__close:hover {
  color: rgb(var(--v-theme-on-surface-variant));
  background: rgb(var(--v-theme-surface-variant));
}

.avh-detail-tab-docked__text {
  writing-mode: vertical-rl;
  text-orientation: mixed;
  line-height: 1;
}

.avh-topbar {
  flex: 0 0 auto;
  padding-inline: 6px;
}

.avh-topbar__right :deep(.v-btn.v-btn--variant-text) {
  color: var(--avh-muted) !important;
}

.avh-topbar__right :deep(.v-btn:hover) {
  color: var(--avh-accent) !important;
}

/* 三段式顶栏的左块：与右块等宽（flex-basis 0）、内容左对齐。
   `min-width: 0` + `overflow: hidden` 让它在窄弹窗里先被压缩，把宽度让给中间的搜索框。 */
.avh-brand { flex: none; border-radius: 28%; }
.avh-nav-icon { width: 19px; height: 19px; stroke: currentColor; fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; margin-inline-end: 10px; }
@media(max-width: 600px) {
  .avh-brand { width: 26px; height: 26px; }
  .avh-nav-icon { width: 16px; height: 16px; margin-inline-end: 5px; }
}
.avh-topbar__left {
  flex: 1 1 0;
  min-width: 0;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 8px;
}

/* 右块：与左块严格等宽 + 内容右对齐 —— 两块等宽，夹在中间的搜索框才落在工具条几何中心。 */
.avh-topbar__right {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
}

.avh-title {
  display: flex;
  align-items: center;
  gap: 6px;
}

/* 顶栏搜索（老 `.searchbox`：输入框 + 紧贴的「搜索」按钮，占位符同款）。
   三段式里的中段：grow 0 / basis 420px → 固定基准宽，被两侧等宽块顶到几何中心；
   窄弹窗里可一路缩到 200px（工具条本身是 nowrap 的 flex，始终单行不换行）。
   「搜索」按钮在 `#append-inner` 里，与输入框同一层描边、同高。 */
.avh-searchbox {
  display: flex;
  align-items: center;
  flex: 0 1 420px;
  min-width: 200px;
  margin-right: 0;
}

.avh-searchbox__input :deep(.v-field) {
  background: var(--avh-surface-subtle);
  border-radius: var(--avh-radius-md);
  transition: box-shadow var(--avh-feedback), background-color var(--avh-feedback);
}

.avh-searchbox__input :deep(.v-field:not(.v-field--focused) .v-field__outline) {
  --v-field-border-opacity: 0.2;
}

.avh-searchbox__input :deep(.v-field--focused) {
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 0 0 3px var(--avh-tint);
}

.avh-searchbox__input :deep(input) {
  font-size: 14px;
}

.avh-searchbox__input {
  flex: 1 1 auto;
  min-width: 120px;
}

/* `#append-inner` 默认上下留白会把按钮顶偏，这里让它与输入行垂直居中 */
.avh-searchbox__input :deep(.v-field__append-inner) {
  align-items: center;
  padding-top: 0;
}

.avh-searchbox__btn {
  margin-inline: 4px -6px;
  min-height: 28px;
  padding-inline: 14px;
  border-radius: var(--avh-radius-sm);
  font-size: 12px;
  letter-spacing: normal;
}

/* 顶栏通知按钮：图标化后与右侧「关闭」同一风格；角标绝对定位到右上角。 */
.avh-bell {
  position: relative;
  white-space: nowrap;
}

/* 未读角标：胶囊红点，数字用等宽数字避免位数变化时抖动。
   老实现用 `.zero{display:none}` 在 0 时隐藏，这里等价地 `v-if="notifyUnread() > 0"` 不渲染。 */
.avh-bellbadge {
  position: absolute;
  top: 4px;
  right: 2px;
  display: inline-block;
  min-width: 16px;
  padding: 0 4px;
  border-radius: 999px;
  font-size: 10px;
  line-height: 15px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  color: rgb(var(--v-theme-on-error));
  background: rgb(var(--v-theme-error));
}

/* 常规计数保持中性，只有当前栏目与待确认任务着色。 */
.avh-pill {
  display: inline-block;
  min-width: 16px;
  padding: 0 6px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 16px;
  text-align: center;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  background: rgba(var(--v-theme-on-surface), 0.07);
  color: var(--avh-muted);
}

.v-list-item--active .avh-pill:not(.avh-pill--warn) {
  color: var(--avh-accent);
  background: var(--avh-tint);
}

/* 只有「任务」栏使用警示色。 */
.avh-pill--warn {
  background: rgb(var(--v-theme-warning));
  color: rgb(var(--v-theme-on-warning));
}

/* 计数为 0 也照画（老实现 `textContent = n`，不留空），只是弱化到不抢眼。 */
.avh-pill--zero {
  opacity: 0.55;
}

.avh-body {
  display: flex;
  align-items: stretch;
  /* 根盒子定高后，这一层必须自己吃掉剩余高度：原来是 `flex: 0 1 auto`，
     内容一多它就把根盒子撑高、再被根盒子的 `overflow: hidden` 裁掉一节。 */
  flex: 1 1 auto;
  min-height: 0;
  padding: 12px;
  gap: 4px;
}

/* 左栏：上 = 滚动区（栏目列表 + 运行概况），下 = 钉底的设置入口。
   216px = 原右栏 264px 的收窄版：概况整块搬进来后，内容区反而拿到了整宽。 */
.avh-nav {
  flex: 0 0 216px;
  max-width: 216px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
}

/* 左栏滚动区：`min-height: 0` 不能省 —— flex 子项默认 `min-height: auto` 会拒绝收缩，
   内容一多就把左栏顶出根盒子。滚动条只出现在这里，底部那颗按钮永远留在栏底。 */
.avh-nav__scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}

/* 栏目行高收到 34px（Vuetify 默认 40）：左栏多装了「运行概况」整张卡片，
   6 行栏目 + 卡片 + 底部按钮要在 78vh 减去工具栏的高度里全部装下 ——
   实测 34px 正好让左栏在 1440×900 下不需要滚动（更矮的窗口仍由 `__scroll` 兜底）。 */
.avh-nav__scroll > .v-list .v-list-item {
  min-height: 34px;
}

.avh-nav__scroll,
.avh-settings__nav {
  --avh-nav-color: rgba(var(--v-theme-on-surface), 0.8);
}

:is(.avh-nav__scroll, .avh-settings__nav) :deep(.v-list-item) {
  color: var(--avh-nav-color);
  border-radius: var(--avh-radius-md);
  transition: color var(--avh-feedback), background-color var(--avh-feedback);
}

:is(.avh-nav__scroll, .avh-settings__nav) :deep(.v-list-item__prepend .v-icon) {
  font-size: 20px;
}

:is(.avh-nav__scroll, .avh-settings__nav) :deep(.v-list-item__prepend .v-list-item__spacer) {
  width: 12px;
}

:is(.avh-nav__scroll, .avh-settings__nav) :deep(.v-list-item--active) {
  color: var(--avh-accent) !important;
  background-color: var(--avh-tint);
}

:is(.avh-nav__scroll, .avh-settings__nav) :deep(.v-list-item--active .v-list-item__overlay) {
  opacity: 0;
}

:is(.avh-nav__scroll, .avh-settings__nav) :deep(.v-list-item--active .v-list-item-title) {
  font-weight: 600;
}

/* 「打开设置」：`margin-top: auto` 把它钉在左栏最底部，`flex: 0 0 auto` 保证它不被滚动区挤压。
   位置/样式是本轮唯一改动 —— 它的 `@click="openSettings"` 与文案一字未改。 */
.avh-nav__switch {
  margin-top: auto;
  flex: 0 0 auto;
}

.avh-content {
  flex: 1 1 auto;
  min-width: 0;
  overflow: auto;
  padding-inline: 12px;
}

/*
 * 运行概况（原右栏卡片，现挂左栏列表下方）：卡片内边距收紧、标题降一档，
 * 让 7 行信息（订阅 / 待确认任务 / 下载中 / 收藏演员 / 通知 / 缓存 / 下次检查）
 * + 分割线 + 「刷新」在 216px 窄栏里也完整显示。
 * 这里**没有** `position: sticky`（右栏那版有）：卡片现在是滚动区里的最后一项，
 * sticky 只会让它在滚动时浮到顶部盖住栏目列表（outlined 卡片还是透明底，会糊在一起）。
 */
.avh-overview.v-card {
  border-color: var(--avh-border);
  border-radius: var(--avh-radius-lg);
  background: var(--avh-surface-subtle);
}

.avh-overview :deep(.v-card-subtitle) {
  padding-inline: 12px;
  color: var(--avh-muted);
  opacity: 1;
}

.avh-overview :deep(.v-card-item) {
  padding: 8px 10px 4px;
}

/* 标题图标与文字之间默认 8px，窄栏里收到 6px */
.avh-overview :deep(.v-card-item__prepend) {
  padding-inline-end: 6px;
}

.avh-overview :deep(.v-card-text) {
  padding: 4px 10px 8px;
}

/*
 * 2×2 指标格（Bento Mini-Grid）：上=等宽数字，下=弱化标签；整格可点，点一下切到对应栏目。
 * 用 `<button>` 而不是 `div`：键盘可聚焦、回车/空格可用，且不需要额外的 role。
 */
.avh-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.avh-metric {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 7px 8px;
  border-radius: var(--avh-radius-sm);
  color: inherit;
  text-align: start;
  cursor: pointer;
  transition: background-color var(--avh-feedback), transform 100ms ease-out;
}

@media (hover: hover) {
  .avh-metric:hover {
    background: var(--avh-tint);
  }
}

.avh-metric:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 1px;
}

.avh-metric__num {
  font-size: 16px;
  font-weight: 600;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}

.avh-metric__label {
  font-size: 12px;
  line-height: 1.3;
  color: var(--avh-muted);
}

/* 有待确认任务时高亮 warning，有下载时高亮 primary —— 与左栏角标同一套语义色 */
.avh-metric--warn .avh-metric__num {
  color: rgb(var(--v-theme-warning));
}

.avh-metric--primary .avh-metric__num {
  color: var(--avh-accent);
}

/* 辅助状态两行：标签在左、值在右，值不换行 */
.avh-overview__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-top: 8px;
  font-size: 11px;
  color: var(--avh-muted);
}

.avh-overview__value {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

/* 缓存占用比例条：细、圆角、随主题色 */
.avh-cachebar {
  height: 4px;
  margin-top: 4px;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  overflow: hidden;
}

.avh-cachebar__fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: rgb(var(--v-theme-primary));
  transition: width 0.3s var(--avh-ease);
}

/*
 * 设置窗口：窗口自身占满 `v-dialog` 的 `max-width`（1120px），
 * 左栏固定 190px、右栏自适应并各自滚动 —— 与数据台同一套排布，只是换成了独立窗口。
 */
.avh-settings {
  display: flex;
  flex-direction: column;
  min-height: 0;
  /* 与数据台同一口径的固定高度：设置窗口的尺寸也不再随栏目跳。
     这里**只加高度、不动结构**，内部两栏（`__nav` / `__content` 本来就是 `overflow: auto`）
     照旧各自滚动。

     ⚠️ 必须写 `min-height`，**不能写 `height`**（2026-10-11 实测）：`v-dialog scrollable` 会给
     卡片加一条 `max-height: 100%`，而外层 `.v-overlay__content` 的高度是"按内容算"的 ——
     卡片上写死的 `height: 78vh` 会被那条 `max-height:100%`（解析成卡片自己的内容高）夹回去，
     实测 7 栏里只有内容最高的两栏超过 520px，其余全停在内容高度（405/460/520）。
     `min-height` 的优先级高于 `max-height`，内容被撑到 78vh，那条 `100%` 也跟着变成 78vh。 */
  min-height: 78vh;
}

.avh-settings__bar {
  flex: 0 0 auto;
  padding-inline: 0;
}

.avh-settings__bar .v-btn.v-btn--variant-tonal:not(.v-btn--disabled) {
  color: var(--avh-accent) !important;
}

@media (max-width: 440px) {
  .avh-settings__bar .avh-save-state,
  .avh-settings__bar .avh-brand {
    display: none;
  }

  .avh-settings__bar .v-toolbar-title {
    min-width: 3em;
    margin-inline-start: 12px;
  }
}

.avh-settings__body {
  display: flex;
  align-items: stretch;
  min-height: 0;
  padding: 12px;
  gap: 4px;
}

.avh-settings__nav {
  flex: 0 0 190px;
  max-width: 190px;
  overflow-y: auto;
}

.avh-settings__content {
  flex: 1 1 auto;
  min-width: 0;
  overflow: auto;
  padding-inline: 12px;
  max-height: 68vh;
}

/*
 * 栏目标题头（0.9.1）：一行「图标 + 栏名 + 一句用途」，钉在内容区顶部。
 * `position: sticky` 是为了在长面板里滚到底部时仍知道自己看的是哪一栏。
 */
.avh-settings__head {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 6px 0 8px;
  margin-bottom: 6px;
  /* 盖住滚上来的面板内容：用卡片自身的表面色，不写死颜色（跟随宿主主题） */
  background: rgb(var(--v-theme-surface));
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.avh-settings__title {
  font-size: 15px;
  font-weight: 600;
}

.avh-settings__hint {
  font-size: 12px;
  color: var(--avh-muted);
}

.avh-settings__content :deep(.avh-panel) {
  border-radius: var(--avh-radius-md);
  border: 1px solid var(--avh-border);
}

.avh-settings__content :deep(.avh-panel > .v-card__underlay) {
  opacity: 0.025;
}

/*
 * 响应式两档断点。
 *
 * 中等视口（769–1100px，笔记本 150% 缩放或分屏窗口）：**保持左右双栏横向并排、不折行**。
 * 原来的 `flex-wrap: wrap` 会让左栏独占第一行并撑高约 480px，把内容区顶出定高容器
 * （`.avh-console` 是 `overflow: hidden`），表现为内容整块消失。这里改为收窄左栏、
 * 收起标题里的次要装饰，把宽度留给内容区。
 */
@media (max-width: 1100px) {
  .avh-body {
    flex-wrap: nowrap;
  }

  .avh-nav {
    flex: 0 0 180px;
    max-width: 180px;
  }

  .avh-settings__nav {
    flex: 0 0 160px;
    max-width: 160px;
  }

  /* 版本号是装饰性信息，窄视口优先保证搜索框与右侧按钮不挤压 */
  .avh-title .text-caption {
    display: none;
  }
}

/*
 * 窄屏 / 移动端（≤768px）：顶栏两行、左栏改为顶部胶囊横条、内容区吃满剩余高度。
 * 定高模型不变（仍由根盒子定高 + 内容区内部滚动消化），只把 78vh 放宽到 86vh。
 */
/* 窄屏运行状态条：默认不画（桌面由 `.avh-overview` 负责，避免重复） */
.avh-mobilenote {
  display: none;
}

@media (max-width: 768px) {
  .avh-console {
    height: 86vh;
  }

  /* 折叠运行概况之后，故障提示与刷新入口仍要可达（FND-011） */
  .avh-mobilenote {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 8px;
    padding: 6px 10px;
    font-size: 12.5px;
    color: rgba(var(--v-theme-on-surface), 0.75);
    border: 1px solid rgba(var(--v-theme-on-surface), 0.14);
    border-radius: 8px;
    background: rgba(var(--v-theme-surface), 0.8);
  }

  .avh-mobilenote--error {
    color: rgb(var(--v-theme-error));
    border-color: rgba(var(--v-theme-error), 0.45);
    background: rgba(var(--v-theme-error), 0.08);
  }

  .avh-mobilenote__text {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* 顶栏两行：第一行标题 + 通知 + 关闭，第二行全宽搜索框 */
  /* Vuetify 为工具条写入内联高度，双行布局要让内容决定高度。 */
  .avh-topbar,
  .avh-topbar :deep(.v-toolbar__content) {
    height: auto !important;
  }

  .avh-topbar :deep(.v-toolbar__content) {
    flex-wrap: wrap;
    row-gap: 4px;
    padding: 3px 2px 8px;
  }

  .avh-topbar__left :deep(.v-toolbar-title) {
    margin-inline-start: 0;
  }

  .avh-title .text-h6 {
    font-size: 16px !important;
  }

  .avh-topbar__right :deep(.v-btn) {
    min-width: 0;
    padding-inline: 6px;
    margin-inline-end: 0 !important;
  }

  .avh-topbar__left,
  .avh-topbar__right {
    flex: 1 1 auto;
  }

  .avh-searchbox {
    order: 3;
    flex: 1 1 100%;
    min-width: 0;
  }

  /* 左栏变为顶部紧凑横条：栏目横向滚动，概况卡片折叠，「打开设置」钉在尾端 */
  .avh-body {
    flex-direction: column;
    flex-wrap: nowrap;
    padding: 8px;
    gap: 8px;
  }

  .avh-body > .v-divider--vertical {
    display: none;
  }

  .avh-nav {
    flex: 0 0 auto;
    width: 100%;
    max-width: none;
    flex-direction: row;
    align-items: center;
    gap: 6px;
    overflow: hidden;
  }

  .avh-nav__scroll {
    flex: 1 1 auto;
    min-width: 0;
    overflow-x: auto;
    overflow-y: hidden;
  }

  .avh-nav__scroll > .v-list {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 0;
  }

  .avh-nav__scroll :deep(.v-list-subheader) {
    display: none;
  }

  .avh-nav__scroll :deep(.v-list-item) {
    flex: 0 0 auto;
    width: auto;
    border-radius: 999px;
  }

  /* 运行概况在窄屏收起：7 行信息会把横条撑成两屏 */
  .avh-overview {
    display: none;
  }

  /* 覆盖桌面 block 按钮的 100% 最小宽度，为左侧横向导航留出空间。 */
  .avh-nav__switch.v-btn {
    margin-top: 0;
    flex: 0 0 auto;
    width: auto;
    min-width: 0;
    padding-inline: 8px;
  }

  .avh-content {
    flex: 1 1 0;
    min-height: 0;
    padding-inline: 0;
  }

  /* 设置窗口：左栏同样改为纵向排列，右栏吃满剩余高度 */
  .avh-settings__body {
    /* 导航以下的正文以 0 为 flex-basis，父容器必须先占满剩余高度。 */
    flex: 1 1 auto;
    flex-direction: column;
    flex-wrap: nowrap;
    padding: 8px;
    gap: 8px;
  }

  .avh-settings__body > .v-divider--vertical {
    display: none;
  }

  /*
   * 设置七栏在窄屏改成**横向滚动胶囊**（FND-011）：以前纵向堆 7 行，把右栏内容区挤成一小条。
   * 与数据台左栏（`.avh-nav__scroll`）同一套观感；「有未保存改动」的小圆点仍在每项右侧。
   */
  .avh-settings__nav {
    flex: 0 0 auto;
    max-width: none;
    overflow-x: auto;
    overflow-y: hidden;
  }

  .avh-settings__nav :deep(.v-list) {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 0;
  }

  .avh-settings__nav :deep(.v-list-item) {
    flex: 0 0 auto;
    width: auto;
    border-radius: 999px;
  }

  .avh-settings__content {
    flex: 1 1 0;
    min-height: 0;
    max-height: none;
    padding-inline: 0;
  }

  .avh-settings__content :deep(.avh-panel > .v-card-text) {
    padding-inline: 12px;
  }

  .avh-settings__head {
    gap: 5px;
  }
}
.avh-receipts { display:flex; align-items:center; flex-wrap:wrap; padding:8px 16px; gap:5px 18px; font-size:12px; background:var(--avh-surface-subtle); }
.avh-receipts button { color:rgb(var(--v-theme-primary)); }
.avh-chooser { display:none; }
@media (max-width:768px) {
  .avh-nav .avh-nav__scroll { display:none; }
  .avh-chooser { flex:1; min-width:0; display:flex; gap:7px; align-items:center; padding:0 10px;
    color:rgb(var(--v-theme-primary)); background:rgba(var(--v-theme-primary),.09); border-radius:10px; }
  .avh-chooser select { appearance:auto; color:inherit; font-weight:650; font-size:14px; width:100%; min-width:0; height:42px; }
  .avh-chooser option, .avh-chooser optgroup { background:rgb(var(--v-theme-surface)); color:rgb(var(--v-theme-on-surface)); }
}
</style>


