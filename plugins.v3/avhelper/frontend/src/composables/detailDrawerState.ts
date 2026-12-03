/**
 * 影片详情抽屉的**三态状态机**（`closed` / `open` / `docked`）。
 *
 * 背景：抽屉原本只用一个布尔 `drawerOpen` 表示开合，"收起成右缘侧签"这件事散落在壳里
 * （`showDetailTab` 里的一串条件 + 一个 `siteSearchDetailNumber` 对照量）。四个入口
 * （列表卡片 / 搜索弹窗 / 站点搜索 / 详情内跳转）各自改这个布尔，于是出现几类分裂：
 *
 * 1. 展开态点左缘侧签时只是把布尔翻成 `false`，没有"停靠"语义 —— 到了非站点搜索栏目，
 *    侧签就此消失，用户以为还能点回来；
 * 2. 从详情跳到站点搜索后点右上角 `×`，抽屉关了但对照编号没清，侧签继续挂着旧片；
 * 3. 站点搜索页手动改词搜别的编号，对照编号还是旧的，侧签会拉回上一部片；
 * 4. 手动搜索打开详情后收不起来，从详情点演员跳走之后也拉不回原详情。
 *
 * 因此把「哪一部片、处于哪种展示形态、为什么停靠」收进一个纯状态机：
 * 组件只读 `isOpen` / `isDocked` 决定渲染，只调方法改状态。**零 DOM 依赖**，
 * 单测（`tests/detail-drawer-state.test.ts`）可以逐条覆盖迁移。
 *
 * 三态语义：
 * - `closed`：什么都不显示（抽屉本体与右缘侧签都不在）。普通浏览刷列表的默认态。
 * - `open`  ：抽屉展开。
 * - `docked`：抽屉收起，右缘留一颗「影片详情」侧签，点一下回到 `open`。
 *
 * 「往返会话」（`dockedSession`）：用户主动把抽屉收起过（或从详情跳到别的栏目），
 * 于是这一部片进入"暂存往返"状态 —— 此时点遮罩 / 按 Esc 是**柔和退回** `docked`
 * 而不是彻底关掉，往返入口不丢；从未进入会话时点遮罩 / Esc 是彻底关闭，
 * 刷列表时不会莫名其妙留下一颗侧签。
 */
import { computed, ref, type ComputedRef, type Ref } from 'vue'
import type { DetailSeed } from './detailSeed'

/** 抽屉的三态。 */
export type DetailDrawerMode = 'closed' | 'open' | 'docked'

/**
 * 停靠原因：
 * - `manual`      = 用户点了展开态左缘的「收起」侧签（主动暂存，不自动清）；
 * - `site_search` = 从详情跳到「站点搜索」栏（该栏换了编号就该清掉，避免错片）；
 * - `actor`       = 从详情点了演员跳到「我的演员」栏（跨栏引用，不自动清）。
 */
export type DetailDockReason = 'manual' | 'site_search' | 'actor'

/** `openMovie()` 的载荷：与 `OpenMoviePayload` 同形，字段全部可选（守卫在状态机里）。 */
export interface DetailDrawerOpenPayload {
  number?: string
  id?: string
  seed?: Partial<DetailSeed> | null
}

/**
 * 番号归一：去首尾空白 + 统一大写。
 *
 * 只用于**比较**（"是不是同一部片"），不写回展示值 —— 后端与站点给的写法可能是
 * `SNIS-896` / `snis896` / ` SNIS-896 `，它们在语义上是同一部。
 */
export function normalizeDrawerNumber(value: string): string {
  return String(value ?? '').trim().toUpperCase()
}

export interface DetailDrawerState {
  /** 当前形态。 */
  mode: Ref<DetailDrawerMode>
  /** 是否曾经打开过（壳据此决定要不要把抽屉组件挂上；挂上后才有滑入动画）。 */
  everOpened: Ref<boolean>
  /** 当前番号（原样保存，比较时走 `normalizeDrawerNumber`）。 */
  number: Ref<string>
  /** 当前条目 id（来自列表卡片的 javdb id）。 */
  id: Ref<string>
  /** 列表卡片带来的种子摘要（详情未回来时的首帧骨架数据）。 */
  seed: Ref<Partial<DetailSeed> | null>
  /** 当前这一部是否已进入"暂存往返会话"。 */
  dockedSession: Ref<boolean>
  /** 停靠原因（未停靠时为 `null`）。 */
  dockReason: Ref<DetailDockReason | null>
  /** 抽屉是否展开。 */
  isOpen: ComputedRef<boolean>
  /** 是否显示右缘停靠侧签（`docked` 且有番号）。 */
  isDocked: ComputedRef<boolean>
  /** 打开某一部片；番号为空时忽略并返回 `false`。 */
  openMovie: (payload: DetailDrawerOpenPayload) => boolean
  /** 收起成停靠侧签。 */
  dockDrawer: (reason?: DetailDockReason) => void
  /** 从停靠侧签重新展开同一部片（只有 `docked` 态才生效）。 */
  reopenDocked: () => boolean
  /** 点遮罩 / 按 Esc：往返会话内柔和退回停靠，否则彻底关闭。 */
  dismissBackdropOrEsc: () => void
  /** 硬关闭（点 `×` 或点停靠侧签上的小 `×`）。 */
  closeDrawer: () => void
  /** 站点搜索换了关键词：`site_search` 停靠态下换了编号就清掉过期对照。 */
  onSiteSearchStarted: (keyword: string) => void
}

/** 造一个全新的状态机（每个壳实例一份）。 */
export function createDetailDrawerState(): DetailDrawerState {
  const mode = ref<DetailDrawerMode>('closed')
  const everOpened = ref(false)
  const number = ref('')
  const id = ref('')
  const seed = ref<Partial<DetailSeed> | null>(null)
  const dockedSession = ref(false)
  const dockReason = ref<DetailDockReason | null>(null)

  const isOpen = computed(() => mode.value === 'open')
  const isDocked = computed(() => mode.value === 'docked' && !!number.value)

  /**
   * 打开某一部片。
   *
   * 换片（按归一后的番号判定）要重置往返会话与停靠原因：上一部片的"暂存往返"
   * 不能延续到新片头上，否则点遮罩只会退回一个与新片无关的停靠态。
   * 同一部片重开（大小写 / 首尾空格不同也算同一部）保留会话，从站点搜索切回来不会丢入口。
   */
  function openMovie(payload: DetailDrawerOpenPayload): boolean {
    const raw = String(payload?.number ?? '').trim()
    if (!raw) return false
    if (normalizeDrawerNumber(raw) !== normalizeDrawerNumber(number.value)) {
      dockedSession.value = false
      dockReason.value = null
    }
    number.value = raw
    id.value = String(payload?.id || '')
    const incoming = payload?.seed
    seed.value = incoming && typeof incoming === 'object'
      ? { ...incoming, number: raw }
      : null
    everOpened.value = true
    mode.value = 'open'
    return true
  }

  /** 收起成停靠侧签；没有番号时无可停靠，直接回到 `closed`。 */
  function dockDrawer(reason: DetailDockReason = 'manual'): void {
    if (!number.value) {
      mode.value = 'closed'
      return
    }
    mode.value = 'docked'
    dockedSession.value = true
    dockReason.value = reason
  }

  /**
   * 从停靠侧签重新展开。
   *
   * **只在 `docked` 态生效**：彻底关闭（`closeDrawer()`）之后不允许被侧签误拉起 ——
   * 那是脏状态，用户已经用 `×` 表达了"不要了"。
   */
  function reopenDocked(): boolean {
    if (mode.value !== 'docked' || !number.value) return false
    everOpened.value = true
    mode.value = 'open'
    return true
  }

  /** 点遮罩 / 按 Esc。 */
  function dismissBackdropOrEsc(): void {
    if (mode.value !== 'open') return
    if (dockedSession.value && !!number.value) {
      mode.value = 'docked'
      return
    }
    closeDrawer()
  }

  /** 硬关闭：形态与会话标记一起清，之后不会再冒侧签。 */
  function closeDrawer(): void {
    mode.value = 'closed'
    dockedSession.value = false
    dockReason.value = null
  }

  /**
   * 站点搜索发起了一次新的搜索。
   *
   * 只有 `site_search` 停靠态需要跟随：该栏的目标编号变了，侧签再挂着旧片就是错片。
   * `manual` / `actor` 是用户主动暂存或跨栏引用，不动（否则"跳去演员栏再回来"的入口会丢）。
   */
  function onSiteSearchStarted(keyword: string): void {
    if (mode.value !== 'docked' || dockReason.value !== 'site_search') return
    const next = normalizeDrawerNumber(keyword)
    if (!next) return
    if (next !== normalizeDrawerNumber(number.value)) closeDrawer()
  }

  return {
    mode,
    everOpened,
    number,
    id,
    seed,
    dockedSession,
    dockReason,
    isOpen,
    isDocked,
    openMovie,
    dockDrawer,
    reopenDocked,
    dismissBackdropOrEsc,
    closeDrawer,
    onSiteSearchStarted,
  }
}
