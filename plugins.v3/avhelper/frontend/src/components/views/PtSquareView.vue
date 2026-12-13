<script setup lang="ts">
/**
 * 视图：PT 广场（方案 §4.1）。
 *
 * 一句话：把 PT 站点成人区的当页种子按番号聚合成卡片墙，卡片上直接下单，
 * 或点进统一详情抽屉看完长缩略图后再挑具体资源。
 *
 * | 项 | 口径 |
 * | --- | --- |
 * | 数据 | `GET plugin/pt-square`（站点、分类、标签位、库状态、关键词、页码） |
 * | 筛选栏 | 站点页签、分类页签、四个标签胶囊、库状态页签、关键词输入与「↻ 刷新」；不写说明句 |
 * | 卡片 | 封面 377/538；左上介质徽标、右上状态徽标；底部三行：番号 + 促销标 / 副标题 / 大小与做种 + 下载按钮 |
 * | 下载分流 | 未入库且仅 1 条种子 → 直接提交；2 条及以上、或已在库 → 打开选种弹层 |
 * | 翻页 | 「加载下一页」按同番号并入 `torrents`（`mergeSquareItems`），不产生重复卡片 |
 *
 * 三条既有纪律（与其它视图同一套，不在这里破例）：
 * 1. `api` 由壳（`Console.vue` 的 `bindPluginApi`）补好实例 id，这里只写 `plugin/pt-square`；
 * 2. 颜色全部走 `rgb(var(--v-theme-…))`；
 * 3. 缺封面的卡片走 `common.queueThumb` 的串行补图队列（每次最多 3 个、补过的不再排队），
 *    不新造并发池，也不阻塞首屏。
 *
 * 筛选状态与页面缓存都在 `composables/ptSquareCache.ts`（模块级）：切到别的栏目再回来，
 * 筛选条件与已加载卡片都还在，不重复请求站点。
 */
import { computed, ref, watch } from 'vue'
import BackToTop from '../common/BackToTop.vue'
import EmptyState from '../common/EmptyState.vue'
import ErrorState from '../common/ErrorState.vue'
import PosterGridSkeleton from '../common/PosterGridSkeleton.vue'
import Thumb from '../common/Thumb.vue'
import { filledThumbs, queueMissingThumbs } from '../common/common'
import { definePluginAsync } from '../../composables/asyncComponent'
import { pushBottomToast } from '../../composables/bottomToast'
import { errorText, hostToast, unwrap, type PluginApi } from '../../composables/usePluginApi'
import { enterWithoutComposition } from '../../composables/ime'
import { duplicateConfirmMessage, seenBadge } from '../../composables/filmMemory'
import { seedFromCard, type OpenMoviePayload } from '../../composables/detailSeed'
import { useHostConfirm } from '../../composables/useHostDialogs'
import {
  filterKey,
  loadWashMode,
  mergeSquareItems,
  rememberSquare,
  saveWashMode,
  squareCache,
  squareFilter,
  squareSites,
  submitPtDownload,
  type PtLibFilter,
  type PtKind,
  type PtSquareCard,
  type PtSquarePage,
  type PtSquareSite,
  type PtTorrent,
  type WashMode,
} from '../../composables/ptSquareCache'
import type { PluginStore } from '../../composables/usePluginStore'
import type { DeliveryOverride, DownloaderOption } from '../../composables/settingsModel'

/** 选种弹层按需拆包（与壳里其它弹层同一套包装：加载占位、失败提示与重试）。 */
const PtPickDialog = definePluginAsync(() => import('../common/PtPickDialog.vue'))

const props = withDefaults(
  defineProps<{
    /** 数据台单一数据源：`favs` 决定「⭐」徽标（后端 `actorFavorited` 缺省时兜底）。 */
    store: PluginStore
    /** 本插件实例 id：给 `Thumb` 拼图片代理地址用。 */
    pluginId?: string
    /** 宿主请求器（壳已补实例 id）：PT 广场与直下接口走它。 */
    api?: PluginApi | null
    /** 宿主 toast（`moviepilot:toast` 注入），拿不到时静默降级。 */
    toast?: unknown
  }>(),
  { pluginId: '', api: null },
)

const emit = defineEmits<{
  /** 点卡片主体：打开统一详情抽屉（与发现榜单同一个事件名与载荷形状）。 */
  (event: 'openMovie', payload: OpenMoviePayload): void
  /** 提交下载成功：请壳刷新左栏「运行概况」。 */
  (event: 'refreshSide'): void
}>()

const t = hostToast(props.toast as any)

/**
 * 选种弹层用的「下载器清单 + 默认投递摘要」：都取自数据台 store（`/bootstrap` 同一份），
 * 视图自己不再请求；壳那边的 `applyBootstrap` 已经把它同步进来了。
 */
const downloaderOptions = computed<DownloaderOption[]>(() => props.store?.downloaders?.value || [])
const defaultDelivery = computed<DeliveryOverride>(() => {
  const rule: any = props.store?.rule?.value || {}
  return {
    downloader: String(rule.downloader || '').trim(),
    savePath: String(rule.savePath || '').trim(),
    category: String(rule.category || '').trim(),
  }
})


/** 分类页签。 */
const KIND_TABS: Array<{ key: PtKind; name: string }> = [
  { key: 'all', name: '全部' },
  { key: 'censored', name: '有码' },
  { key: 'uncensored', name: '无码' },
]

/** 库状态页签（`fresh` = 未看过，影片记忆 §4.2：在库 / 已下载 / 有记忆一律滤掉）。 */
const LIB_TABS: Array<{ key: PtLibFilter; name: string }> = [
  { key: 'all', name: '全部' },
  { key: 'fresh', name: '未看过' },
  { key: 'unowned', name: '未入库' },
  { key: 'owned', name: '已入库' },
]

const confirm = useHostConfirm()

/**
 * 卡片右上角状态徽标（影片记忆 §5.2）：`!lib` 时由 `filmMemory.seenBadge()` 统一给
 * （⏬下载中 / ⊘不收藏 / ✔曾下载 / ↺曾入库 / ✔已看过），文案、语义色类、悬停详情一处收口。
 */
function stateBadgeOf(card: PtSquareCard) {
  return seenBadge(card)
}

function stateBadgeClass(tone: string): string {
  if (tone === 'downloading') return 'avh-pt__badge--dlg'
  if (tone === 'downloaded') return 'avh-pt__badge--dl'
  if (tone === 'discarded') return 'avh-pt__badge--disc'
  if (tone === 'emby_deleted') return 'avh-pt__badge--del'
  return 'avh-pt__badge--seen'
}

/** 标签多选胶囊（可叠加点亮）。 */
type TagKey = 'ai' | 'cnsub' | 'res4k' | 'free'
const TAG_PILLS: Array<{ key: TagKey; label: string }> = [
  { key: 'ai', label: 'AI破解' },
  { key: 'cnsub', label: '中字' },
  { key: 'res4k', label: '4K' },
  { key: 'free', label: '免费/促销' },
]

// ---------- 筛选状态（模块级，切换栏目后保持） ----------

/** 当前筛选键：页面缓存的键，也是请求参数的唯一来源。 */
const key = computed(() => filterKey(squareFilter))

/** 当前筛选键对应的缓存条目（`null` = 还没成功读过）。 */
const entry = computed<PtSquarePage | null>(() => squareCache.get(key.value) || null)

/** 卡片列表。 */
const cards = computed<PtSquareCard[]>(() => entry.value?.items || [])

/** 读取失败的原因（有值时整块换成错误态）。 */
const error = computed(() => String(entry.value?.error || ''))

/** 还有下一页。 */
const hasMore = computed(() => !!entry.value?.hasMore)

/** 可用站点（后端每次响应都会带）。 */
const sites = computed<PtSquareSite[]>(() => squareSites.value)

/** 当前高亮的站点：筛选值优先，为空时用后端实际采用的站点。 */
const activeSite = computed(() => squareFilter.site || String(entry.value?.site || ''))

/** 关键词输入框的本地草稿（回车才写入筛选状态）。 */
const keywordDraft = ref(String(squareFilter.keyword || ''))

/** 首屏 / 刷新在飞。 */
const busy = ref(false)
/** 下一页在飞。 */
const loadingMore = ref(false)

function pickSite(name: string): void {
  squareFilter.site = String(name || '')
}

function pickKind(value: PtKind): void {
  squareFilter.kind = value
}

function pickLibFilter(value: PtLibFilter): void {
  squareFilter.libFilter = value
}

/** 标签胶囊是否点亮。 */
function tagOn(tag: TagKey): boolean {
  return !!squareFilter[tag]
}

/** 切换一个标签位（四个标签互相独立，可叠加）。 */
function toggleTag(tag: TagKey): void {
  squareFilter[tag] = !squareFilter[tag]
}

/** 回车检索：写入关键词；关键词未变时按一次刷新处理。 */
function applyKeyword(): void {
  const next = String(keywordDraft.value || '').trim()
  if (next === squareFilter.keyword) {
    void reload()
    return
  }
  squareFilter.keyword = next
}

/** 输入法组合态的 Enter 守卫（FND-009）：站内关键词一般是英文，但粘贴/中文备注也会用到。 */
function onKeywordEnter(event: KeyboardEvent): void {
  enterWithoutComposition(event, applyKeyword)
}

/**
 * 点搜索框的「清除」图标（`clearable`）：Vuetify 只清 v-model（本地草稿），
 * 已生效的筛选词不会跟着清 —— 以前清除后列表仍是按旧关键词过滤的（FND-016）。
 * 这里把草稿与筛选状态一起清掉，并重新取第一页。
 */
function clearKeyword(): void {
  keywordDraft.value = ''
  if (!squareFilter.keyword) return
  squareFilter.keyword = ''
}

// ---------- 取数 ----------

/** 请求序号：只接受最后一次请求的结果，避免快速切换筛选时旧响应覆盖新列表。 */
let seq = 0

/** 按当前筛选状态拼查询参数（假值不带，空串不带）。 */
function buildParams(page: number, fresh: boolean): Record<string, string | number> {
  const params: Record<string, string | number> = { page }
  if (squareFilter.site) params.site = squareFilter.site
  if (squareFilter.kind !== 'all') params.kind = squareFilter.kind
  if (squareFilter.ai) params.ai = 1
  if (squareFilter.cnsub) params.cnsub = 1
  if (squareFilter.res4k) params.res4k = 1
  if (squareFilter.free) params.free = 1
  if (squareFilter.libFilter !== 'all') params.libFilter = squareFilter.libFilter
  if (squareFilter.keyword) params.keyword = squareFilter.keyword
  if (fresh) params.fresh = 1
  return params
}

/**
 * 读一页并写入缓存。
 *
 * - `append`：把本页并入已有卡片（同番号走 `mergeSquareItems`）；
 * - `fresh`：要求后端跳过页面缓存；
 * - 站点为空时后端会选第一个可用站点，这里把实际站点写回筛选状态，
 *   使站点页签的高亮与后续请求保持一致（写入后筛选键变化，缓存条目同步落在新键下）。
 */
async function fetchPage(page: number, fresh: boolean, append: boolean): Promise<void> {
  const client = props.api
  if (!client || typeof client.get !== 'function') {
    squareCache.set(key.value, {
      items: [], page: 0, hasMore: false, cachedAt: '', error: '宿主请求器不可用', site: '',
    })
    return
  }
  const token = ++seq
  if (append) loadingMore.value = true
  else busy.value = true
  try {
    const raw: any = await client.get('plugin/pt-square', { params: buildParams(page, fresh) })
    if (token !== seq) return
    const payload: any = unwrap<any>(raw) || {}
    if (payload.success === false) {
      throw new Error(String(payload.message || 'PT 广场读取失败'))
    }
    const items: PtSquareCard[] = Array.isArray(payload.items) ? payload.items : []
    if (Array.isArray(payload.sites)) squareSites.value = payload.sites as PtSquareSite[]
    const resolved = String(payload.site || '')
    if (resolved && resolved !== squareFilter.site) squareFilter.site = resolved
    const targetKey = key.value
    const previous = squareCache.get(targetKey)
    const merged = mergeSquareItems(append ? previous?.items : [], items)
    squareCache.set(targetKey, {
      items: merged,
      page: Number(payload.page || page) || page,
      hasMore: !!payload.hasMore,
      cachedAt: String(payload.cachedAt || ''),
      error: '',
      site: resolved,
    })
    if (fresh) t.success('列表已更新')
  } catch (err) {
    if (token !== seq) return
    const message = errorText(err)
    if (append) {
      pushBottomToast('warning', '加载下一页失败')
      pushBottomToast('info', message)
      return
    }
    const previous = squareCache.get(key.value)
    const kept = !!previous?.items.length
    if (fresh || !kept) {
      pushBottomToast('warning', 'PT 广场读取失败')
      pushBottomToast('info', message)
    }
    squareCache.set(key.value, {
      items: previous?.items || [],
      page: previous?.page || 0,
      hasMore: previous?.hasMore || false,
      cachedAt: previous?.cachedAt || '',
      error: kept ? '' : message,
      site: previous?.site || '',
    })
  } finally {
    if (token === seq) {
      busy.value = false
      loadingMore.value = false
    }
  }
}

/** 切到某个筛选组合时：有缓存直接画，没有才请求。 */
function ensure(): void {
  if (entry.value) return
  void fetchPage(1, false, false)
}

/** 「↻ 刷新」与错误态重试：跳过后端页面缓存重读第一页。 */
async function reload(): Promise<void> {
  if (busy.value) return
  // 重新取列表 = 新的一屏结果：上一屏里「✅ 已提交」的记忆作废，否则那些番号永远点不动
  // （FND-016；服务端也会过滤掉已提交的番号，只是本地这份 Set 以前从不重置）。
  submitted.value = new Set()
  await fetchPage(1, true, false)
}

/** 「加载下一页」：按当前页码 +1，同番号并入已有卡片。 */
async function loadMore(): Promise<void> {
  if (busy.value || loadingMore.value) return
  const next = Number(entry.value?.page || 0) + 1
  await fetchPage(next, false, true)
}

// ---------- 卡片展示 ----------

/** 卡片番号。 */
function numberOf(card: PtSquareCard): string {
  return String(card.number || card.key || '')
}

/** 代表种子：后端已按「合格优先 + 分值」排序，首条即卡片默认展示的那条。 */
function leadTorrent(card: PtSquareCard): PtTorrent | null {
  return (card.torrents || [])[0] || null
}

/** 封面：`cover` 优先，其次 `thumb`，最后用串行补图队列回填的那张。 */
function coverOf(card: PtSquareCard): string {
  return String(card.cover || card.thumb || filledThumbs.value[numberOf(card)] || '')
}

/** 演员是否已收藏：后端给了就直接用，缺省时按「我的演员」兜底。 */
function actorFavorited(card: PtSquareCard): boolean {
  if (card.actorFavorited) return true
  const actor = String(card.actor || '')
  if (!actor) return false
  return (props.store?.favs?.value || []).some(item => item.name === actor)
}

/** 升级提示：`已有同规版` 是后端固定文案，卡片上缩写成 `已存同规`。 */
function upgradeOf(card: PtSquareCard): string {
  const hint = String(card.upgradeHint || '')
  if (!card.lib || !hint) return ''
  return hint === '已有同规版' ? '已存同规' : hint
}

/** 促销标：取代表种子的 `discountLabel`（`FREE` / `50%` 之类）。 */
function discountOf(card: PtSquareCard): string {
  return String(leadTorrent(card)?.discountLabel || '')
}

/** 促销标配色：`FREE` 走成功色，其余折扣走警告色。 */
function discountClassOf(card: PtSquareCard): string {
  return discountOf(card).toUpperCase() === 'FREE'
    ? 'avh-pt__discount--free'
    : 'avh-pt__discount--cut'
}

/** 副标题：站点副标题优先，没有才用种子名与片名。 */
function subOf(card: PtSquareCard): string {
  const torrent = leadTorrent(card)
  return String(torrent?.sub || torrent?.title || card.title || '')
}

/** 大小。 */
function sizeOf(card: PtSquareCard): string {
  return String(leadTorrent(card)?.size || '—')
}

/** 做种数。 */
function seedersOf(card: PtSquareCard): string {
  const value = leadTorrent(card)?.seeders
  return value === null || value === undefined ? '—' : String(value)
}

// ---------- 下载 ----------

/** 卡片直下的提交态：按番号记，互不阻塞。 */
const submitting = ref<Record<string, boolean>>({})
/** 本页会话里已提交成功的番号。 */
const submitted = ref<Set<string>>(new Set())

/** 卡片按钮文案。 */
function buttonLabel(card: PtSquareCard): string {
  const number = numberOf(card)
  if (submitted.value.has(number)) return '✅ 已提交'
  if (submitting.value[number]) return '⏳ 提交中…'
  const count = (card.torrents || []).length
  return count >= 2 ? `⬇ 选种(${count})` : '⬇ 下载'
}

/** 卡片按钮是否不可点（提交中、已提交、没有资源）。 */
function buttonDisabled(card: PtSquareCard): boolean {
  const number = numberOf(card)
  return !(card.torrents || []).length || !!submitting.value[number] || submitted.value.has(number)
}

/**
 * 情况 A：未入库且仅 1 条种子，直接提交。
 *
 * 按钮按番号独立转圈，成功后停在「✅ 已提交」；提示走插件底部提示条，
 * 因此连续点多个番号不会互相阻塞，也不会互相挤掉提示。
 *
 * 软确认（影片记忆 §5.3）：不在库、但曾下载 / 有影片记忆的番号，先弹宿主确认框
 * （主按钮「仍要下载」、取消「先不下」）；用户取消就什么都不做。洗版（在库）走弹层，不在这里。
 */
async function downloadDirect(card: PtSquareCard): Promise<void> {
  const number = numberOf(card)
  const torrent = leadTorrent(card)
  if (!number || !torrent || submitting.value[number] || submitted.value.has(number)) return
  if (!card.lib && (card.downloaded || card.seen?.status)) {
    const message = duplicateConfirmMessage(number, card.seen, card.downloaded)
    const ok = await confirm({
      type: 'warn',
      title: '可能重复下载',
      content: message || `「${number}」曾下载过。要再下一次吗？`,
      confirmText: '仍要下载',
      cancelText: '先不下',
    })
    if (!ok) return
  }
  submitting.value = { ...submitting.value, [number]: true }
  const res = await submitPtDownload(props.api, String(torrent.token || ''), '')
  const next = { ...submitting.value }
  delete next[number]
  submitting.value = next
  if (!res.ok) {
    pushBottomToast('warning', '下载失败')
    pushBottomToast('info', res.message)
    return
  }
  submitted.value = new Set([...submitted.value, number])
  pushBottomToast('success', res.message || '已提交下载')
  emit('refreshSide')
}

/** 点卡片上的下载按钮：不冒泡到卡片主体（不打开详情抽屉）。 */
function onDownload(card: PtSquareCard): void {
  if (buttonDisabled(card)) return
  if (card.lib || (card.torrents || []).length >= 2) {
    openPick(card)
    return
  }
  void downloadDirect(card)
}

// ---------- 选种弹层（情况 B） ----------

const pickOpen = ref(false)
const pickCard = ref<PtSquareCard | null>(null)
/** 选种弹层每行的提交态：键 = 票据。 */
const pickRowState = ref<Record<string, 'busy' | 'done'>>({})
/** 洗版方式：弹层内切换即写 `localStorage`，下次打开沿用。 */
const washMode = ref<WashMode>(loadWashMode())

function openPick(card: PtSquareCard): void {
  pickCard.value = card
  pickRowState.value = {}
  washMode.value = loadWashMode()
  pickOpen.value = true
}

/** 弹层里切换洗版方式：写入记忆。 */
function onWashModeChange(mode: WashMode): void {
  washMode.value = mode
  saveWashMode(mode)
}

/**
 * 弹层选中一条种子：提交下载，按行独立转圈。
 *
 * `payload.delivery` 是弹层里用户填的**本次**投递覆盖（下载器 / 目录 / 分类），
 * 没填就没有这个键 —— 后端保持既有行为（完全按全局规则投递）。
 */
async function onPickSubmit(
  payload: { token: string; washMode: WashMode; delivery?: DeliveryOverride },
): Promise<void> {
  const token = String(payload?.token || '')
  if (!token || pickRowState.value[token]) return
  pickRowState.value = { ...pickRowState.value, [token]: 'busy' }
  const mode: WashMode | '' = pickCard.value?.lib ? (payload.washMode || washMode.value) : ''
  const res = await submitPtDownload(props.api, token, mode, payload.delivery || null)
  if (!res.ok) {
    const next = { ...pickRowState.value }
    delete next[token]
    pickRowState.value = next
    pushBottomToast('warning', '下载失败')
    pushBottomToast('info', res.message)
    return
  }
  pickRowState.value = { ...pickRowState.value, [token]: 'done' }
  pushBottomToast('success', res.message || '已提交下载')
  emit('refreshSide')
}

// ---------- 打开详情 ----------

/**
 * 点卡片主体：登记现货快照后交给壳打开统一详情抽屉。
 *
 * 登记之后，详情抽屉的「PT 站点现货」区块与库内版本胶囊直接读这份快照，
 * 不再为同一个番号重复请求站点。
 */
function openCard(card: PtSquareCard): void {
  const number = numberOf(card)
  if (!number) return
  const snapshot = {
    torrents: card.torrents || [],
    lib: card.lib || null,
    versionSummary: card.lib?.versionSummary || '',
  }
  rememberSquare(number, snapshot)
  /* 番号写法可能带或不带连字符：两种写法都登记，详情抽屉按任一种都能读到 */
  const compact = number.replace(/[-\s]/g, '')
  if (compact && compact !== number) rememberSquare(compact, snapshot)
  // 卡片现成的封面 / 片名 / 演员当种子摘要：详情抽屉首帧就能画出来（阶段五 05）
  emit('openMovie', { number, id: '', seed: seedFromCard(card) })
}

// ---------- 生效点 ----------

/** 筛选组合变化：有缓存立即画，没有才请求。 */
watch(key, () => ensure(), { immediate: true })

/** 卡片列表变化：给缺封面的番号排一次串行补图（每次最多 3 个，不阻塞首屏）。 */
watch(cards, list => {
  const client = props.api
  if (!client) return
  queueMissingThumbs(
    client,
    list.map(card => ({ number: numberOf(card), thumb: String(card.cover || card.thumb || '') })),
  )
}, { immediate: true })
</script>

<template>
  <div class="avh-pt">
    <!-- 紧凑筛选栏：只有控件与计数，不写说明句 -->
    <div class="avh-pt__toolbar">
      <div v-if="sites.length" class="avh-tabs">
        <button
          v-for="site in sites"
          :key="site.name"
          type="button"
          :class="{ 'avh-tabs__on': site.name === activeSite }"
          :aria-pressed="site.name === activeSite"
          :title="site.adapterLabel || site.name"
          @click="pickSite(site.name)"
        >{{ site.name }}</button>
      </div>

      <div class="avh-tabs">
        <button
          v-for="item in KIND_TABS"
          :key="item.key"
          type="button"
          :class="{ 'avh-tabs__on': item.key === squareFilter.kind }"
          :aria-pressed="item.key === squareFilter.kind"
          @click="pickKind(item.key)"
        >{{ item.name }}</button>
      </div>

      <div class="avh-pt__pills">
        <button
          v-for="item in TAG_PILLS"
          :key="item.key"
          type="button"
          :class="{ 'avh-pt__pill--on': tagOn(item.key) }"
          :aria-pressed="tagOn(item.key)"
          @click="toggleTag(item.key)"
        >{{ item.label }}</button>
      </div>

      <div class="avh-tabs">
        <button
          v-for="item in LIB_TABS"
          :key="item.key"
          type="button"
          :class="{ 'avh-tabs__on': item.key === squareFilter.libFilter }"
          :aria-pressed="item.key === squareFilter.libFilter"
          @click="pickLibFilter(item.key)"
        >{{ item.name }}</button>
      </div>

      <div class="avh-pt__spacer" />

      <v-text-field
        v-model="keywordDraft"
        class="avh-pt__q"
        density="compact"
        variant="outlined"
        hide-details
        single-line
        clearable
        autocomplete="off"
        prepend-inner-icon="mdi-magnify"
        placeholder="关键词"
        aria-label="按站内关键词检索"
        @keydown.enter="onKeywordEnter"
        @click:clear="clearKeyword"
      />

      <span v-if="cards.length" class="avh-pt__hint">{{ cards.length }} 部</span>

      <v-btn variant="outlined" size="small" :loading="busy" @click="reload">↻ 刷新</v-btn>
    </div>

    <ErrorState
      v-if="error"
      :message="`PT 广场读取失败：${error}`"
      :retrying="busy"
      @retry="reload"
    />

    <PosterGridSkeleton v-else-if="!entry" :count="12" />

    <EmptyState
      v-else-if="!cards.length"
      text="该站点暂无资源"
      hint="可切换分类、标签或站点后重试"
    />

    <template v-else>
      <div class="avh-pt__grid">
        <div
          v-for="card in cards"
          :key="numberOf(card)"
          class="avh-pt__card"
          :title="subOf(card)"
          role="button"
          tabindex="0"
          :aria-label="`打开 ${numberOf(card)} 详情`"
          @click="openCard(card)"
          @keydown.enter.self.prevent="openCard(card)"
          @keydown.space.self.prevent="openCard(card)"
        >
          <div class="avh-pt__cover">
            <Thumb variant="thumb" :src="coverOf(card)" :alt="numberOf(card)" :plugin-id="pluginId" />
            <div class="avh-pt__badges">
              <div class="avh-pt__badge-group">
                <span v-if="card.cnsub" class="avh-pt__badge avh-pt__badge--cn">中字</span>
                <span v-if="card.aiUncensored" class="avh-pt__badge avh-pt__badge--ai">AI破解</span>
                <span v-if="card.res4k" class="avh-pt__badge avh-pt__badge--4k">4K</span>
                <span v-if="actorFavorited(card)" class="avh-pt__badge avh-pt__badge--star">⭐</span>
              </div>
              <div class="avh-pt__badge-group avh-pt__badge-group--state">
                <template v-if="card.lib">
                  <span class="avh-pt__badge avh-pt__badge--lib">✔已入库</span>
                  <span
                    v-if="upgradeOf(card)"
                    class="avh-pt__badge"
                    :class="{ 'avh-pt__badge--up': leadTorrent(card)?.comparison?.kind === 'better' }"
                  >{{ upgradeOf(card) }}</span>
                </template>
                <template v-else>
                  <!-- 状态徽标（影片记忆 §5.2）：⏬下载中 / ⊘不收藏 / ✔曾下载 / ↺曾入库 / ✔已看过，悬停给详情 -->
                  <span
                    v-if="stateBadgeOf(card)"
                    class="avh-pt__badge"
                    :class="stateBadgeClass(stateBadgeOf(card)?.tone || '')"
                    :title="stateBadgeOf(card)?.tooltip || ''"
                  >{{ stateBadgeOf(card)?.text || '' }}</span>
                </template>
                <span v-if="(card.torrents || []).length > 1" class="avh-pt__badge avh-pt__badge--count">
                  {{ (card.torrents || []).length }} 个资源
                </span>
              </div>
            </div>
          </div>

          <div class="avh-pt__meta">
            <div class="avh-pt__row avh-pt__row--num">
              <b class="avh-pt__num">{{ numberOf(card) }}</b>
              <span v-if="discountOf(card)" class="avh-pt__discount" :class="discountClassOf(card)">
                {{ discountOf(card) }}
              </span>
            </div>
            <div class="avh-pt__sub" :title="subOf(card)">{{ subOf(card) }}</div>
            <div class="avh-pt__row">
              <span class="avh-pt__spec">{{ sizeOf(card) }} · ⬆{{ seedersOf(card) }}</span>
              <v-btn
                class="avh-pt__dl"
                variant="flat"
                color="primary"
                size="x-small"
                :loading="!!submitting[numberOf(card)]"
                :disabled="buttonDisabled(card)"
                @click.stop="onDownload(card)"
              >{{ buttonLabel(card) }}</v-btn>
            </div>
          </div>
        </div>
      </div>

      <!-- 翻页：新页同番号的种子并入已有卡片，不产生第二张同番号卡片 -->
      <div class="avh-pt__more">
        <v-btn
          v-if="hasMore"
          variant="outlined"
          size="small"
          :loading="loadingMore"
          :disabled="loadingMore"
          @click="loadMore"
        >加载下一页</v-btn>
        <span v-else class="avh-pt__hint">已全部加载（{{ cards.length }} 部）</span>
      </div>
    </template>

    <!-- 选种与洗版弹层（情况 B） -->
    <PtPickDialog
      v-if="pickOpen"
      v-model="pickOpen"
      :item="pickCard"
      :wash-mode="washMode"
      :row-state="pickRowState"
      :downloader-options="downloaderOptions"
      :default-delivery="defaultDelivery"
      @update:wash-mode="onWashModeChange"
      @submit="onPickSubmit"
    />

    <BackToTop />
  </div>
</template>

<style scoped>
/* 筛选栏：一行放下四组控件 + 关键词 + 计数 + 刷新，窄屏自然折行 */
.avh-pt__toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.avh-pt__spacer {
  flex: 1;
}

.avh-pt__hint {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.5);
  font-variant-numeric: tabular-nums;
}

/* 页签容器：与发现榜单的 `.avh-tabs` 同一套观感 */
.avh-tabs {
  display: flex;
  gap: 4px;
  padding: 3px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.avh-tabs button {
  padding: 4px 12px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.5);
  background: none;
  border: 0;
  border-radius: 6px;
  cursor: pointer;
  white-space: nowrap;
}

.avh-tabs__on {
  color: rgb(var(--v-theme-on-primary)) !important;
  background: rgb(var(--v-theme-primary)) !important;
}

/* 标签多选胶囊：未点亮是描边，点亮走主色 */
.avh-pt__pills {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

.avh-pt__pills button {
  padding: 4px 10px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  background: none;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
}

.avh-pt__pills button:hover {
  border-color: var(--avh-border-hover);
}

.avh-pt__pill--on {
  color: rgb(var(--v-theme-on-primary)) !important;
  border-color: rgb(var(--v-theme-primary)) !important;
  background: rgb(var(--v-theme-primary)) !important;
}

.avh-pt__q {
  flex: 0 1 180px;
  min-width: 120px;
}

/* 卡片墙：列宽与发现榜单一致（172px 起），封面比例 377/538 */
.avh-pt__grid {
  display: grid;
  gap: 14px;
  grid-template-columns: repeat(auto-fill, minmax(172px, 1fr));
}

.avh-pt__card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  cursor: pointer;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 10px;
  background: rgb(var(--v-theme-surface));
  transition:
    transform 0.28s var(--avh-ease),
    box-shadow 0.28s var(--avh-ease),
    border-color 0.2s ease;
}

.avh-pt__card:hover {
  border-color: var(--avh-border-hover);
  transform: translateY(-3px);
  box-shadow: var(--avh-card-hover-shadow);
}

.avh-pt__cover {
  position: relative;
  aspect-ratio: 377 / 538;
  overflow: hidden;
}

.avh-pt__cover :deep(.avh-thumb) {
  height: 100%;
}

.avh-pt__badges {
  position: absolute;
  top: 6px;
  left: 6px;
  right: 6px;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 4px;
}

.avh-pt__badge-group {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
}

.avh-pt__badge-group--state {
  justify-content: flex-end;
  text-align: right;
}

/* 徽标：底色走主题语义色，不写死色值；文字色取对应的 on-* 通道 */
.avh-pt__badge {
  padding: 1px 6px;
  font-size: 10px;
  font-weight: 500;
  border-radius: 4px;
  color: rgb(var(--v-theme-on-surface));
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  background: rgba(var(--v-theme-surface), 0.82);
}

.avh-pt__badge--cn {
  color: rgb(var(--v-theme-on-success));
  background: rgba(var(--v-theme-success), 0.88);
}

/* AI 破解：主色，与普通「破解」（次要色）区分 */
.avh-pt__badge--ai {
  color: rgb(var(--v-theme-on-primary));
  background: rgba(var(--v-theme-primary), 0.9);
}

.avh-pt__badge--4k {
  color: rgb(var(--v-theme-on-info));
  background: rgba(var(--v-theme-info), 0.88);
}

.avh-pt__badge--star {
  color: rgb(var(--v-theme-on-warning));
  background: rgba(var(--v-theme-warning), 0.88);
}

.avh-pt__badge--lib {
  color: rgb(var(--v-theme-on-primary));
  background: rgba(var(--v-theme-primary), 0.88);
}

.avh-pt__badge--up {
  color: rgb(var(--v-theme-on-warning));
  background: rgba(var(--v-theme-warning), 0.88);
}

.avh-pt__badge--dlg {
  color: rgb(var(--v-theme-on-warning));
  background: rgba(var(--v-theme-warning), 0.88);
}

.avh-pt__badge--dl {
  color: rgb(var(--v-theme-on-info));
  background: rgba(var(--v-theme-info), 0.88);
}

/* 影片记忆的三颗（影片记忆 §5.2）：与 `NumCard` 徽标同一套语义色 */
/*
 * 「✔已看过」（FND-010）：前景与底色必须来自**不同通道**。
 * 以前 fg = `on-surface`、bg = `rgba(on-surface, .55)` —— 同一通道叠色，徽标几乎读不出来
 * （深色主题是深字上深底，浅色主题是浅字上浅底）。现在底色用 `surface`、字用 `on-surface`，
 * 与卡片底图形成明确对比；再加一圈实线描边把边界画出来。
 */
.avh-pt__badge--seen {
  color: rgb(var(--v-theme-on-surface));
  background: rgba(var(--v-theme-surface), 0.92);
  border-color: rgba(var(--v-theme-on-surface), 0.36);
}

.avh-pt__badge--del {
  color: rgb(var(--v-theme-on-secondary));
  background: rgba(var(--v-theme-secondary), 0.72);
}

.avh-pt__badge--disc {
  color: rgb(var(--v-theme-on-error));
  background: rgba(var(--v-theme-error), 0.68);
}

.avh-pt__badge--count {
  background: rgba(var(--v-theme-surface), 0.9);
}

.avh-pt__meta {
  padding: 8px 9px 10px;
}

.avh-pt__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-top: 4px;
}

.avh-pt__row--num {
  margin-top: 0;
}

.avh-pt__num {
  font-size: 13px;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 促销标：`FREE` 绿标、其余折扣橙标 */
.avh-pt__discount {
  flex: none;
  padding: 0 5px;
  font-size: 10px;
  font-weight: 700;
  line-height: 16px;
  border-radius: 4px;
  font-variant-numeric: tabular-nums;
}

.avh-pt__discount--free {
  color: rgb(var(--v-theme-on-success));
  background: rgb(var(--v-theme-success));
}

.avh-pt__discount--cut {
  color: rgb(var(--v-theme-on-warning));
  background: rgb(var(--v-theme-warning));
}

/* 副标题：单行省略，全文看 `title` 属性 */
.avh-pt__sub {
  margin-top: 4px;
  overflow: hidden;
  font-size: 11px;
  line-height: 1.5;
  color: rgba(var(--v-theme-on-surface), 0.55);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.avh-pt__spec {
  overflow: hidden;
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.5);
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.avh-pt__dl {
  flex: none;
  white-space: nowrap;
}

.avh-pt__more {
  display: flex;
  justify-content: center;
  padding: 18px 0 4px;
}
</style>
