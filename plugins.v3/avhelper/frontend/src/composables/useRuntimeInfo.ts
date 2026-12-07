import { computed, ref, type Ref } from 'vue'
import { errorText, resolveApi, type ApiSource } from './usePluginApi'
import { createLatestGate, type LatestGate } from './latestGate'
import { PENDING_TASK_STATE } from './storeTypes'
import {
  formatBytes,
  formatCheckTime,
  toCheckInfo,
  type BootstrapLike,
  type CheckInfo,
} from './settingsModel'

/** `/bootstrap` 里用得到的字段（其余原样透传，不做假设）。 */
export interface BootstrapData extends BootstrapLike {
  favs?: any[]
  subs?: any[]
  known?: any[]
  tasks?: any[]
  queue?: any[]
}

/** 右栏「运行概况」能显示的几行。取不到的行显示 `—`，不编造数据。 */
export interface RuntimeOverview {
  enabled: boolean | null
  subs: number | null
  awaitTasks: number | null
  downloading: number | null
  favorites: number | null
  notices: number | null
  /** 缓存占用：`/bootstrap.cacheSizeText` 优先，没有就用 `cacheSize` 换算，都没有 = `—`。 */
  cacheSize: string
  /** 下次可检查时间：`/bootstrap.check.nextAt`（epoch 秒，`0` = 现在可检查），没上线 = `—`。 */
  nextCheck: string
  /** 限流只读展示用的归一结果（字段没上线 = `null`）。 */
  check: CheckInfo | null
}

export const POLL_ACTIVE_MS = 15_000
export const POLL_IDLE_MS = 60_000
export const POLL_INTERVAL_MS = POLL_ACTIVE_MS

function len(value: any): number | null {
  return Array.isArray(value) ? value.length : null
}

/**
 * 拉 `/bootstrap` 并算出右栏概况；自适应轮询（`downloading > 0` 时 15s，
 * `=== 0` 时 60s），页面不可见时跳过，回到可见时立刻补一次并重排定时器。
 * 非强制刷新时携带 `?rev=`，后端返回 `unchanged: true` 时跳过覆盖 `data`。
 *
 * :param gate: 快照序号闸（FND-003）。壳把 `store.gate` 传进来，每次请求**发起前**取票，
 *   响应只在票据仍是最新时才落地；写操作发起时会 `invalidate()` 作废在飞的读取。
 *   不传则自带一张（单测、独立使用都不会漏保护）。
 */
export function useRuntimeInfo(api: ApiSource, gate: LatestGate = createLatestGate()) {
  /**
   * 每次请求现取请求器（FND-018）：壳的 `api` 是 props，可能在重渲染后换对象；
   * 以前在 setup 顶部一次求值，轮询会一直打旧实例。
   */
  const client = (): ReturnType<typeof resolveApi> => resolveApi(api)
  const data: Ref<BootstrapData | null> = ref(null)
  const error: Ref<string> = ref('')
  const loading: Ref<boolean> = ref(false)
  const updatedAt: Ref<string> = ref('')
  const rev: Ref<string> = ref('')
  let timer: ReturnType<typeof setTimeout> | null = null
  let active = false
  /** 在飞时被点下的手动刷新（A4）：当前请求结束后补跑一次 `fresh=1`。 */
  let pendingFresh = false

  const overview = computed<RuntimeOverview>(() => {
    const d = data.value
    const queue = Array.isArray(d?.queue) ? d?.queue : null
    const tasks = Array.isArray(d?.tasks) ? d?.tasks : null
    const check = toCheckInfo(d?.check)
    const cacheText = typeof d?.cacheSizeText === 'string' ? d.cacheSizeText.trim() : ''
    const cacheBytes = Number.isFinite(Number(d?.cacheSize)) ? Number(d?.cacheSize) : null

    return {
      enabled: typeof d?.enabled === 'boolean' ? d.enabled : null,
      subs: len(d?.subs),
      // 只数 `await`：`submitting`（提交中的在途态）不算待确认，见 `PENDING_TASK_STATE`
      awaitTasks: tasks
        ? tasks.filter((item: any) => item?.state === PENDING_TASK_STATE).length
        : null,
      downloading: queue
        ? queue.filter(
            (item: any) =>
              item?.state !== 'done' && item?.state !== 'failed' && item?.state !== 'canceled',
          ).length
        : null,
      favorites: len(d?.favs),
      notices: len(d?.notices),
      // 两个字段都是后端本轮在补的：取不到就 `—`，不编造。
      cacheSize: cacheText || formatBytes(cacheBytes) || '—',
      nextCheck: formatCheckTime(check?.nextAt, 'next'),
      check,
    }
  })

  const recovery = computed(() => ({
    subs: Array.isArray(data.value?.subs) ? data.value?.subs ?? [] : [],
    tasks: Array.isArray(data.value?.tasks) ? data.value?.tasks ?? [] : [],
    queue: Array.isArray(data.value?.queue) ? data.value?.queue ?? [] : [],
  }))

  function nextPollDelay(): number {
    const dl = overview.value.downloading
    return typeof dl === 'number' && dl > 0 ? POLL_ACTIVE_MS : POLL_IDLE_MS
  }

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  function scheduleNext(): void {
    clearTimer()
    if (!active) return
    if (typeof document !== 'undefined' && document.hidden) return
    timer = setTimeout(() => {
      timer = null
      if (!active) return
      if (typeof document !== 'undefined' && document.hidden) return
      void refresh(false)
    }, nextPollDelay())
  }

  function nowText(): string {
    const now = new Date()
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
  }

  /**
   * 拉一次 `/bootstrap`。
   *
   * - `fresh = true`：手动刷新，带 `?fresh=1` 且不带 `rev`，强制拿最新全量并问一次下载器；
   * - `fresh = false`：轮询/恢复可见，带 `?rev=<lastRev>`，若后端回 `unchanged: true` 则
   *   只刷新时间戳，不覆盖 `data`（避免下游 `watch(bootstrap)` 重渲染）。
   */
  async function refresh(fresh = false): Promise<void> {
    if (loading.value) {
      if (fresh) pendingFresh = true
      return
    }
    loading.value = true
    let queuedFresh = false
    // FND-003：在飞的 `/bootstrap` 同样要过序号闸 —— 写操作（退订 / 收藏 / 备注 / 下单）
    // 会 `invalidate()` 作废这张票，响应回来时整份丢弃，不把写后状态盖回旧快照。
    const token = gate.start()
    try {
      const params: Record<string, string | number> = {}
      if (fresh) params.fresh = 1
      else if (rev.value) params.rev = rev.value
      const config = Object.keys(params).length ? { params } : undefined
      const res: any = await client().get('plugin/bootstrap', config)
      if (!gate.accept(token)) return
      const payload: BootstrapData =
        res && typeof res === 'object' && 'data' in res && 'success' in res
          ? (res.data ?? {})
          : (res ?? {})
      if (typeof payload.rev === 'string' && payload.rev) {
        rev.value = payload.rev
      }
      if (payload.unchanged !== true) {
        data.value = payload
      }
      error.value = ''
      updatedAt.value = nowText()
    } catch (err) {
      error.value = errorText(err)
    } finally {
      loading.value = false
      if (pendingFresh) {
        pendingFresh = false
        queuedFresh = true
        void refresh(true)
      }
      if (!queuedFresh) {
        scheduleNext()
      }
    }
  }

  function onVisibility(): void {
    if (typeof document !== 'undefined' && !document.hidden) {
      clearTimer()
      void refresh(false)
    }
  }

  function start(): void {
    if (active) return
    active = true
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility)
    }
    void refresh(false)
  }

  function stop(): void {
    active = false
    clearTimer()
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }

  return { data, error, loading, updatedAt, rev, overview, recovery, refresh, start, stop }
}
