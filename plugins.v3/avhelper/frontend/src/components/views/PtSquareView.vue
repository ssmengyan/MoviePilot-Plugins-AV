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
  mergeSquareItems,
  ptDownloadState,
  resetPtSubmitted,
  rememberSquare,
  squareCache,
  squareFilter,
  squareSites,
  compareRefresh,
  submitPtDownload,
  type PtLibFilter,
  type PtKind,
  type PtSquareCard,
  type PtSquarePage,
  type PtSquareSite,
  type PtTorrent,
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
const more = ref(false)
const extraCount = computed(() => TAG_PILLS.filter(item => tagOn(item.key)).length + Number(squareFilter.libFilter !== 'all'))
function resetFilters() {
  keywordDraft.value = ''
  Object.assign(squareFilter, { kind:'all', keyword:'', ai:false, cnsub:false, free:false, res4k:false, libFilter:'all' })
}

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
      hiddenCount: Number(payload.hiddenCount || 0) + (append ? previous?.hiddenCount || 0 : 0),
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
  resetPtSubmitted()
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

function buttonLabel(card: PtSquareCard): string {
  const rows = card.torrents || []
  if (!rows.length) return '暂无资源'
  if (rows.length > 1) {
    const count = rows.filter(row => ptDownloadState(row.token) === 'done').length
    return count ? `已选 ${count}/${rows.length}` : `选种 (${rows.length})`
  }
  const state = ptDownloadState(rows[0].token)
  if (state === 'done') return '✓ 已提交'
  if (state === 'busy') return '提交中'
  return card.lib ? '查看版本' : rows[0].change ? '重新选择' : '下载'
}

function buttonDisabled(card: PtSquareCard): boolean {
  const rows = card.torrents || []
  return !rows.length || (rows.length === 1 && (!rows[0].token || !!ptDownloadState(rows[0].token)))
}

async function submitResource(number: string, token: string, mode: 'merge' | '', delivery?: DeliveryOverride) {
  if (!token || ptDownloadState(token)) return
  const res = await submitPtDownload(props.api, token, mode, delivery)
  pushBottomToast(res.ok ? 'success' : 'warning', `${number} · ${res.message}`)
  if (res.ok) emit('refreshSide')
  else if (res.data.expired || /票据.*过期/.test(res.message)) {
    const original = cards.value.find(item => item.torrents?.some(row => row.token === token))
    if (original && (!pickOpen.value || pickCard.value === original)) {
      openPick(original)
      blocked.value = true
      changeNote.value = '票据已过期，请更新此组资源后重新选择。'
    }
  }
}

async function downloadDirect(card: PtSquareCard): Promise<void> {
  const number = numberOf(card)
  const torrent = leadTorrent(card)
  if (!number || !torrent || buttonDisabled(card)) return
  if (!card.lib && (card.downloaded || card.seen?.status)) {
    const ok = await confirm({
      type: 'warn',
      title: '可能重复下载',
      content: duplicateConfirmMessage(number, card.seen, card.downloaded) || `「${number}」曾下载过。要再下一次吗？`,
      confirmText: '仍要下载',
      cancelText: '先不下',
    })
    if (!ok) return
  }
  await submitResource(number, torrent.token, '')
}

/** 点卡片上的下载按钮：不冒泡到卡片主体（不打开详情抽屉）。 */
function onDownload(card: PtSquareCard): void {
  if (buttonDisabled(card)) return
  if (card.lib || card.torrents?.some(row => row.change) || (card.torrents || []).length >= 2) {
    openPick(card)
    return
  }
  void downloadDirect(card)
}

// ---------- 选种弹层（情况 B） ----------

const pickOpen = ref(false)
const pickCard = ref<PtSquareCard | null>(null)
const pickRowState = computed(() => {
  const states: Record<string, 'busy' | 'done'> = {}
  for (const row of pickCard.value?.torrents || []) {
    const state = ptDownloadState(row.token)
    if (state) states[row.token] = state
  }
  return states
})

const groupBusy = ref(false)
const changeNote = ref('')
const blocked = ref(false)
let groupRevision = 0

async function refreshGroup() {
  const original = pickCard.value
  const page = entry.value
  const site = activeSite.value
  const filter = key.value
  if (!props.api || groupBusy.value || !original || !page || !site) return
  const ticket = ++groupRevision
  const number = numberOf(original)
  const prev = original.torrents || []
  groupBusy.value = true
  try {
    const raw = await props.api.get('plugin/pt-square', { params: { site, page: 1, keyword:number, fresh:1 } })
    if (ticket !== groupRevision || !pickOpen.value || key.value !== filter || page !== entry.value) return
    const response = unwrap<any>(raw)
    if (response?.success === false || response?.site !== site) throw Error('无法核实原站点，请稍后重试')
    const group = (response.items || []).find((row: PtSquareCard) => numberOf(row) === number)
    const fresh: PtTorrent[] = (group?.torrents || []).filter((row: PtTorrent) => row.site === site && row.token)
    if (!fresh.length) {
      blocked.value = true
      changeNote.value = '原站点未返回这一组，请关闭面板后选择其他资源。'
      return
    }
    const torrents = compareRefresh(prev, fresh)
    const gone = prev.filter(row => !torrents.some(next => next.token === row.token)).length
    const updated = { ...original, ...group, torrents }
    squareCache.set(filter, { ...page, items: page.items.map(item => numberOf(item) === number ? updated : item) })
    pickCard.value = updated
    blocked.value = false
    changeNote.value = (gone ? gone + ' 条原资源未找到。' : '') + '已更新 ' + torrents.length + ' 条，请重新选择。'
    rememberSquare(number, { torrents, lib:updated.lib || null, versionSummary:updated.lib?.versionSummary || '' })
  } catch (err) {
    if (ticket === groupRevision) changeNote.value = '更新失败，已保留原列表。' + errorText(err)
  } finally { if (ticket === groupRevision) groupBusy.value = false }
}
function openPick(card: PtSquareCard): void {
  groupRevision++
  groupBusy.value = blocked.value = false
  changeNote.value = ''
  pickCard.value = card
  pickOpen.value = true
}

function onPickSubmit(payload: { token: string; delivery?: DeliveryOverride }): void {
  const card = pickCard.value
  if (blocked.value || groupBusy.value || !card || !card.torrents?.some(row => row.token === payload.token)) return
  void submitResource(numberOf(card), payload.token, card.lib ? 'merge' : '', payload.delivery)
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

      <v-btn variant="tonal" size="small" :aria-expanded="more" @click="more = !more">
        {{ more ? '收起筛选' : '更多筛选' }}{{ extraCount ? ' · ' + extraCount : '' }}
      </v-btn>
      <template v-if="more">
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

      </template>
      <button v-if="extraCount || squareFilter.keyword || squareFilter.kind !== 'all'" class="text-primary text-caption"
        type="button" @click="resetFilters">清除筛选</button>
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

      <span v-if="cards.length" class="avh-pt__hint">{{ cards.length }} 部<span v-if="entry?.hiddenCount"> · 已隐藏 {{ entry.hiddenCount }}</span></span>

      <v-btn variant="outlined" size="small" :loading="busy" @click="reload">↻ 刷新</v-btn>
    </div>

    <ErrorState
      v-if="error"
      :message="`PT 广场读取失败：${error}`"
      :retrying="busy"
      @retry="reload"
    />

    <PosterGridSkeleton v-else-if="!entry" :count="12" />

    <div v-else-if="!cards.length" class="text-center">
      <EmptyState text="当前筛选下暂无资源" :hint="entry.hiddenCount ? '已隐藏 ' + entry.hiddenCount + ' 部' : '试试其他站点或分类'" />
      <v-btn color="primary" variant="tonal" @click="resetFilters">清除筛选</v-btn>
    </div>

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
              <span class="avh-pt__spec">
                {{ sizeOf(card) }}
                <span :class="{ 'text-warning': leadTorrent(card)?.seeders === 0 }">做种 {{ seedersOf(card) }}</span>
              </span>
              <v-btn
                class="avh-pt__dl"
                variant="flat"
                color="primary"
                size="x-small"
                :loading="card.torrents?.length === 1 && ptDownloadState(leadTorrent(card)?.token) === 'busy'"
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
      :row-state="pickRowState"
      :downloader-options="downloaderOptions"
      :default-delivery="defaultDelivery"
      :refreshing="groupBusy" :blocked="blocked" :refresh-note="changeNote"
      @refresh="refreshGroup"
      @submit="onPickSubmit"
    />

    <BackToTop />
  </div>
</template>

<style scoped>
.avh-pt {
  --avh-card-meta: 94px;
}

@media (pointer: coarse) {
  .avh-pt {
    --avh-card-meta: 102px;
  }
}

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
  color: var(--avh-muted);
  font-variant-numeric: tabular-nums;
}

/* 标签多选胶囊：未点亮是描边，点亮走主色 */
.avh-pt__pills {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

.avh-pt__pills button {
  padding: 5px 9px;
  font-size: 12px;
  color: var(--avh-muted);
  background: none;
  border: 1px solid var(--avh-border);
  transition: background-color var(--avh-feedback), border-color var(--avh-feedback),
    color var(--avh-feedback), transform 100ms ease-out;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
}

.avh-pt__pills button:hover {
  border-color: var(--avh-border-hover);
}

.avh-pt__pills .avh-pt__pill--on {
  color: var(--avh-accent);
  border-color: var(--avh-border-hover);
  background: var(--avh-tint);
  font-weight: 600;
}

.avh-pt__q {
  flex: 0 1 180px;
  min-width: 120px;
}

.avh-pt__q :deep(.v-field) {
  border-radius: var(--avh-radius-md);
}

@media (max-width: 480px) {
  .avh-pt__toolbar {
    gap: 6px;
    margin-bottom: 10px;
  }

  .avh-pt__toolbar .avh-tabs button {
    padding-inline: 7px;
  }

  .avh-pt__q {
    flex-grow: 1;
  }

  .avh-pt__spacer {
    display: none;
  }
}

/* 卡片墙与发现榜单共用列宽，封面比例 377/538。 */
.avh-pt__grid {
  display: grid;
  gap: var(--avh-grid-gap);
  grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--avh-poster-min)), 1fr));
}

.avh-pt__card {
  display: flex;
  flex-direction: column;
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
  flex-shrink: 0;
  max-width: 62%;
  justify-content: flex-end;
  text-align: right;
}

.avh-pt__badge--cn {
  --avh-tone: var(--v-theme-success);
}

/* AI 破解使用主色，与普通破解的次要色区分。 */
.avh-pt__badge--ai,
.avh-pt__badge--lib {
  --avh-tone: var(--v-theme-primary);
}

.avh-pt__badge--4k,
.avh-pt__badge--dl {
  --avh-tone: var(--v-theme-info);
}

.avh-pt__badge--star,
.avh-pt__badge--up,
.avh-pt__badge--dlg {
  --avh-tone: var(--v-theme-warning);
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
  --avh-tone: var(--v-theme-secondary);
}

.avh-pt__badge--disc {
  --avh-tone: var(--v-theme-error);
}

.avh-pt__badge--count {
  background: rgba(var(--v-theme-surface), 0.9);
}

.avh-pt__meta {
  padding: 8px 10px 10px;
  min-height: var(--avh-card-meta);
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
  font-size: 14px;
  font-weight: 650;
  line-height: 20px;
  font-variant-numeric: tabular-nums;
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
  font-size: 11.5px;
  line-height: 16px;
  color: var(--avh-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.avh-pt__spec {
  display: flex;
  flex-wrap: wrap;
  min-width: 0;
  column-gap: 6px;
  font-size: 11px;
  line-height: 1.45;
  color: rgba(var(--v-theme-on-surface), 0.7);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.avh-pt__spec > span {
  overflow: hidden;
  text-overflow: ellipsis;
}

.avh-pt__dl {
  flex: none;
  padding-inline: 9px;
  min-height: 32px;
  min-width: 60px;
  font-size: 12px;
  letter-spacing: normal;
  white-space: nowrap;
}

.avh-pt__dl.v-btn--disabled:not(.v-btn--loading) {
  opacity: 1;
  color: rgba(var(--v-theme-on-surface), 0.8) !important;
  background: rgba(var(--v-theme-on-surface), 0.08) !important;
}

@media (pointer: coarse) {
  .avh-pt__dl {
    min-height: 40px;
  }
}

.avh-pt__more {
  display: flex;
  justify-content: center;
  padding: 18px 0 4px;
}
@media(max-width:600px) {
  .avh-pt .avh-pt__grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .avh-pt__row { flex-wrap:wrap; }
  .avh-pt__dl { min-height:36px; }
}
</style>
