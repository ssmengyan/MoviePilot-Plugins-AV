import { computed, reactive, ref, shallowRef, type ComputedRef, type Ref } from 'vue'
import {
  errorText,
  hostToast,
  unwrap,
  type ApiSource,
  type HostToast,
  type PluginConfig,
  resolveApi,
} from './usePluginApi'
import {
  RULE_FALLBACK,
  embyHalfFilled,
  formatBytes,
  sameHost,
  sameRule,
  str,
  toCacheGbText,
  toCheckInfo,
  toDownloaderOptions,
  toImgConcurrencyText,
  toImgRateText,
  toMediaServerType,
  normalizeHostConfig,
  toRuleState,
  type BootstrapLike,
  type CheckInfo,
  type DownloaderOption,
  type HostConfigDraft,
  type MediaServerType,
  type NoticeItem,
  type RuleState,
  type SiteOption,
} from './settingsModel'
import {
  DIRTY_GROUPS,
  NOTIFY_DEFAULTS,
  NOTIFY_KEYS,
  toNotifySettings,
  type NotifySettings,
} from '../components/settings/panels'
import { btDirty } from './btSourcesDraft'

/**
 * 设置台草稿层（设计文档 §5 的唯一实现处）。
 *
 * 插件有两类可变状态，一个「保存修改」按钮要按顺序都提交：
 *   1. 插件自管数据（默认规则、站点范围、通知设置）→ `await api.post('plugin/rule', {rule})`；
 *   2. 宿主插件配置（`enabled` / `proxy` / `emby_host` / `emby_apikey` / `cache_max_gb`）→
 *      `emit('save', cfg)`，宿主负责 `PUT`。
 * 顺序固定「先 1 后 2」；第 1 步失败 → toast 报错 + **不**提交第 2 步 + 弹窗不关。
 *
 * 这里只管草稿与脏标记，不碰 DOM、不自己画 Toast：宿主能力（toast）由调用方注入。
 */

export type {
  BootstrapLike,
  CheckInfo,
  DownloaderOption,
  HostConfigDraft,
  MediaServerType,
  NoticeItem,
  RuleState,
  SiteOption,
} from './settingsModel'
export type { NotifySettings } from '../components/settings/panels'

export interface NotifyMeta {
  channels: Array<{ name: string; label: string }>
  kinds: Array<{ name: string; label: string }>
  cronText: string
}

export { POLICY_MIN_INTERVAL_MIN, POLICY_MAX_PER_DAY } from './settingsPolicy'
export {
  RULE_FALLBACK,
  formatBytes,
  formatCheckTime,
  formatMoment,
  toCacheGbText,
  toCheckInfo,
  toDownloaderOptions,
  toMediaServerType,
  normalizeHostConfig,
  toRuleState,
} from './settingsModel'

export interface UseSettingsDraftOptions {
  /**
   * 宿主注入的插件请求器：对象，或"现在拿哪个"的取值函数。
   *
   * 壳（`Console.vue`）传的是 `currentApi` 函数（FND-018）：`api` 是 props，宿主重渲染时
   * 可能换对象；以前在这里一次求值，设置草稿的保存会一直打旧实例。
   */
  api: ApiSource
  /** 宿主配置的初始值（`Config` 的 `initialConfig` prop）。 */
  initialConfig?: PluginConfig | null
  /** 宿主 toast 原始注入对象（拿不到就传 null，静默降级）。 */
  toast?: HostToast | null
  /**
   * 保存第 2 步（宿主配置）。
   *
   * 允许返回 Promise：宿主接了 `save` 时它就是同步的一发 `emit`；
   * 数据台弹窗里宿主没接 `save`，那边是自己 `PUT plugin/<id>`，**失败必须能报出来**，
   * 所以这一步是 await 的（抛异常 → 走下面 catch → toast「保存失败」并且不报成功）。
   */
  onSaveHost: (config: PluginConfig) => void | Promise<void>
}

export interface UseSettingsDraft {
  rule: Ref<RuleState | null>
  hostConfig: HostConfigDraft
  notifyView: ComputedRef<NotifySettings>
  notifyMeta: Ref<NotifyMeta | null>
  notifyLoaded: Ref<boolean>
  notifyLoadError: Ref<string>
  sites: Ref<SiteOption[]>
  sitesLoaded: Ref<boolean>
  /** 宿主已启用的下载器（`/bootstrap.downloaders`）；没配时是空表。 */
  downloaders: Ref<DownloaderOption[]>
  notices: Ref<NoticeItem[]>
  cacheText: Ref<string>
  cacheBytes: Ref<number | null>
  checkInfo: Ref<CheckInfo | null>
  ruleDirty: ComputedRef<boolean>
  hostDirty: ComputedRef<boolean>
  notifyDirty: ComputedRef<boolean>
  dirty: ComputedRef<boolean>
  receipts: { rule: string; host: string }
  connectionChanged: ComputedRef<boolean>
  /** 是否真的拿到了插件开关状态（`initialConfig.enabled` / `/bootstrap.enabled` 至少一个）。 */
  enabledKnown: ComputedRef<boolean>
  /**
   * 宿主配置是否已经读到过**真实值**（`initialConfig` 非空，或调用方用 `GET plugin/<id>` 补过一次）。
   *
   * 这一位是**保存第 2 步的前置条件**：宿主配置走的是整份覆盖的 `PUT plugin/<id>`，
   * 拿一份全空的草稿去 PUT 会把 `enabled` / `proxy` 一起写没（2026-10-11 真机踩过：
   * 数据台弹窗里宿主**不传** `initialConfig`，一保存就把插件关了、代理也清了）。
   */
  hostLoaded: Ref<boolean>
  /** 顶条「保存修改」按钮文案（含 `● 未保存` 标记）。 */
  saveButtonLabel: ComputedRef<string>
  /** 「两栏只填一半」这类跨栏校验提示；空串表示没问题。 */
  validation: ComputedRef<string>
  loading: Ref<boolean>
  /** 草稿是否**成功**加载过（`/rule` 读到）。只有成功才置位 —— 失败要能重试（FND-005）。 */
  loaded: Ref<boolean>
  saving: Ref<boolean>
  noticeLoading: Ref<boolean>
  cacheCleaning: Ref<boolean>
  error: Ref<string>
  /** 该栏目是否脏（用于左栏小圆点）。 */
  sectionDirty: (key: string) => boolean
  /**
   * 读一次规则与通知（挂载 / 重试）。
   *
   * :return: `/rule` 是否真读到了 —— `false` 时 `loaded` 仍为 false，
   *   调用方（设置窗口）要保留“还没加载好”的状态与重试入口（FND-005）。
   */
  load: () => Promise<boolean>
  ensureNotifyLoaded: () => void
  loadNotify: () => Promise<void>
  patchNotify: (patch: Partial<NotifySettings>) => void
  testChannel: (channel: string) => Promise<void>
  applyBootstrap: (data: BootstrapLike | null) => void
  /** 用宿主配置（`GET plugin/<id>` 的存储值）补一次基准；用户已经改过就不覆盖。 */
  hydrateHost: (conf: PluginConfig | null | undefined) => void
  save: () => Promise<boolean>
  reset: () => void
  resetRule: () => void
  loadNotices: () => Promise<void>
  /** 再读一次收件箱（通知栏「刷新」/ 测试渠道之后）：与 `loadNotices` 同一个实现，另起名字只为语义清楚。 */
  reloadNotices: () => Promise<void>
  /** 清空收件箱（`DELETE /notices`）：设置台「清空通知」用它。 */
  cleanNotices: () => Promise<boolean>
  cleanCache: () => Promise<boolean>
}

function sameNotify(a: NotifySettings, b: NotifySettings): boolean {
  return (
    a.notifyPush === b.notifyPush
    && a.notifyCron === b.notifyCron
    && a.notifyChannels.length === b.notifyChannels.length
    && a.notifyChannels.every((item, index) => item === b.notifyChannels[index])
    && a.notifyKinds.length === b.notifyKinds.length
    && a.notifyKinds.every((item, index) => item === b.notifyKinds[index])
  )
}

function cronTextOf(cron: any): string {
  if (!cron || typeof cron !== 'object') return ''
  const part = (value: any) => {
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (Array.isArray(value) && value.length) return value.length > 1 ? value.join(',') : String(value[0])
    return typeof value === 'number' ? String(value) : '*'
  }
  return ['minute', 'hour', 'day', 'month', 'day_of_week'].map(key => part(cron[key])).join(' ')
}

/**
 * 设置台草稿。`useRuntimeInfo` 的轮询结果通过 `applyBootstrap` 灌进来：
 * 站点清单、缓存占用、限流信息只有 `/bootstrap` 有，而 `/rule` 才是权威规则来源；
 * 两者到位顺序不定，所以「填一次就不被轮询覆盖」（见 `ruleHydrated` / `hostHydrated`）。
 */
export function useSettingsDraft(options: UseSettingsDraftOptions): UseSettingsDraft {
  /** 每次请求现取请求器（FND-018）。 */
  const apiOf = (): NonNullable<ReturnType<typeof resolveApi>> => resolveApi(options.api)

  const t = hostToast(options.toast)

  const rulePlain: Ref<RuleState | null> = ref(null)
  /** 正常路径就是这一个 ref；`rule` 只是它的别名（避免额外一层对象破坏依赖追踪）。 */
  const rule = rulePlain
  const hostConfig = reactive<HostConfigDraft>(normalizeHostConfig(options.initialConfig))

  const sites = ref<SiteOption[]>([])
  const sitesLoaded = ref(false)
  const downloaders = ref<DownloaderOption[]>([])
  const notices = ref<NoticeItem[]>([])
  const cacheText = ref('')
  const cacheBytes = ref<number | null>(null)
  const checkInfo = ref<CheckInfo | null>(null)
  /** `/bootstrap` 给过的 enabled（`null` = 没给过）；用于判断开关状态是否真实可信。 */
  const bootstrapEnabled = ref<boolean | null>(null)
  /**
   * 宿主配置是否读到过真实值。
   *
   * `initialConfig` 非空（宿主 `./Config` 入口会传 `get_form()` 的 model）即为真；
   * 数据台入口（`./Page`）宿主**不传**这个 prop，必须由调用方 `GET plugin/<id>` 后
   * 用 `hydrateHost()` 补上 —— 在补上之前**不允许**提交宿主配置（见 `hostLoaded` 的说明）。
   */
  const hostLoaded = ref(
    Boolean(options.initialConfig && Object.keys(options.initialConfig as object).length > 0),
  )

  const loading = ref(false)
  /** 只有“规则真的读到了”才算加载成功：`/rule` 失败时保持 `false`，重开设置窗或点「重试」会再拉一次。 */
  const loaded = ref(false)
  const saving = ref(false)
  const noticeLoading = ref(false)
  const cacheCleaning = ref(false)
  const error = ref('')

  const notifySettings = ref<NotifySettings>({ ...NOTIFY_DEFAULTS })
  const notifyPatches = ref<Partial<NotifySettings>>({})
  const notifyView = computed<NotifySettings>(() => ({ ...notifySettings.value, ...notifyPatches.value }))
  const notifyMeta = ref<NotifyMeta | null>(null)
  const notifyLoaded = ref(false)
  const notifyLoadError = ref('')

  /**
   * 原始快照：脏标记的比较基准（`rule` 由 `/rule` 填，`host` 取 props）。
   *
   * ⚠️ 必须是 **shallowRef**，不能是普通 `let`：`ruleDirty` / `hostDirty` 是 `computed`，
   * 只有响应式依赖变化才会重算。用普通变量时「保存后把基准改成当前值」不会触发重算，
   * 顶条的「● 未保存」就永远擦不掉（实测踩过：保存成功、toast 也弹了，标记还在）。
   */
  const ruleBase = shallowRef<RuleState | null>(null)
  const hostBase = shallowRef<HostConfigDraft | null>(null)
  /** 宿主配置是否已从 props 取过一次（只取一次，之后用户的编辑不被覆盖）。 */
  let hostHydrated = false
  /** `/bootstrap` 的 `defaultRule` 是否已经当兜底填过一次（仅当 `/rule` 尚未返回时）。 */
  let ruleHydrated = false

  function applyHostDraft(config: HostConfigDraft): void {
    Object.assign(hostConfig, {
      ...config,
      subtitle_mp_sites: [...config.subtitle_mp_sites],
      subtitle_external_sources: config.subtitle_external_sources.map(source => ({ ...source })),
      subtitle_languages: [...config.subtitle_languages],
      subtitle_roots: [...config.subtitle_roots],
    })
  }

  /** 首次取值：`initialConfig` 在挂载前就位；此刻还没有「用户编辑」可被覆盖。 */
  function hydrateHostFromProps(): void {
    if (hostHydrated) return
    hostHydrated = true
    hostBase.value = normalizeHostConfig(options.initialConfig)
    applyHostDraft(hostBase.value)
  }

  hydrateHostFromProps()

  /**
   * 用宿主配置（`GET plugin/<id>` 的存储值）补一次基准。
   *
   * 只在「用户还没改过任何宿主字段」时采纳：否则会把用户正在编辑的内容盖掉，
   * 而且脏标记的基准也会被悄悄挪走。拿不到配置（请求失败）时保持原状，
   * `hostLoaded` 仍为 false → 保存第 2 步会被上层挡下（宁可不提交，也不写空）。
   */
  function hydrateHost(conf: PluginConfig | null | undefined): void {
    if (!conf || typeof conf !== 'object') return
    if (hostDirty.value) return
    const next: HostConfigDraft = normalizeHostConfig(conf)
    hostHydrated = true
    applyHostDraft(next)
    hostBase.value = { ...next }
    hostLoaded.value = true
  }

  /** 把 `/bootstrap` 里的只读字段灌进草稿（不覆盖用户已经改过的规则）。 */
  function applyBootstrap(data: BootstrapLike | null): void {
    if (!data || typeof data !== 'object') return

    if (Array.isArray(data.sites)) {
      sites.value = (data.sites as Record<string, unknown>[])
        .map(item => {
          const site = (item || {}) as Record<string, unknown>
          return {
            id: (site.id as string | number | null | undefined) ?? null,
            name: str(site.name),
            adapter: str(site.adapter) || undefined,
            adapterLabel: str(site.adapterLabel) || undefined,
          }
        })
        .filter(item => item.name)
      sitesLoaded.value = true
    }

    if (Array.isArray(data.downloaders)) downloaders.value = toDownloaderOptions(data.downloaders)

    if (Array.isArray(data.notices)) notices.value = data.notices as NoticeItem[]

    // 缓存占用：优先用后端的 `cacheSizeText`，没有就用 `cacheSize` 自己换算；都没有 = `—`。
    const text = str(data.cacheSizeText).trim()
    const bytes = Number.isFinite(Number(data.cacheSize)) ? Number(data.cacheSize) : null
    cacheBytes.value = bytes
    cacheText.value = text || formatBytes(bytes)

    checkInfo.value = toCheckInfo(data.check)
    if (typeof data.enabled === 'boolean') bootstrapEnabled.value = data.enabled

    // 只有 `/rule` 还没回来时才拿 bootstrap 的 defaultRule 兜底；它不算脏标记的基准。
    // 已有未保存改动（`ruleDirty`）时一律跳过：轮询不得抹掉用户正在改的规则（FND-005 ③）。
    if (!ruleHydrated && !rule.value && !ruleDirty.value && data.defaultRule) {
      ruleHydrated = true
      rule.value = toRuleState(data.defaultRule)
    }

    if (!hostLoaded.value && typeof data.enabled === 'boolean' && !hostDirty.value) {
      // 宿主配置整份还没读到（数据台入口的常态，`GET plugin/<id>` 还在飞或失败了）：
      // 先把 `/bootstrap` 的 enabled 显示出来，免得把开关画成"假的关"。
      // 它只够显示 —— `hostLoaded` 仍是 false，第 2 步保存照样会被挡下，不会拿它去 PUT。
      hostBase.value = { ...(hostBase.value ?? normalizeHostConfig(hostConfig)), enabled: data.enabled }
      hostConfig.enabled = data.enabled
    }
  }

  /** 拉权威规则（`GET /rule`）：这一份同时充当脏标记的比较基准。 */
  async function loadRule(): Promise<void> {
    const res = await apiOf().get<any>('plugin/rule')
    const payload = unwrap<any>(res) ?? {}
    const raw = payload && typeof payload === 'object' && 'rule' in payload ? payload.rule : payload
    const next = toRuleState(raw)
    // FND-005 ③：已经有未保存改动时**只更新基准**，不动草稿 —— 重读（含首次失败后的重试）
    // 不能把用户正在改的值抹掉；脏标记按新基准重算，拍平了就自然消失。
    if (ruleDirty.value) {
      ruleBase.value = { ...next }
      return
    }
    rule.value = next
    ruleBase.value = { ...next }
  }

  async function loadNotices(): Promise<void> {
    noticeLoading.value = true
    try {
      const res: any = await apiOf().get('plugin/notices')
      const payload = unwrap<any>(res) ?? {}
      const list = Array.isArray(payload) ? payload : payload?.notices
      notices.value = Array.isArray(list) ? (list as NoticeItem[]) : []
    } catch (err) {
      error.value = errorText(err)
      t.warning(`通知读取失败：${error.value}`)
    } finally {
      noticeLoading.value = false
    }
  }

  /** 收件箱重新读一次（设置台「通知」栏的「刷新」，以及测试渠道之后）。 */
  async function reloadNotices(): Promise<void> {
    await loadNotices()
  }

  /** 挂载时跑一次：规则与通知要真数据，站点/缓存/限流由 `/bootstrap` 轮询补。 */
  async function load(): Promise<boolean> {
    loading.value = true
    error.value = ''
    let ok = false
    try {
      await loadRule()
      ok = true
    } catch (err) {
      error.value = errorText(err)
      // 规则拉不到不打死界面：草稿回落默认值，用户仍可编辑；此时没有基准 → 保持不脏。
      if (!rule.value) {
        rule.value = { ...RULE_FALLBACK }
        ruleBase.value = { ...RULE_FALLBACK }
      }
    } finally {
      loading.value = false
    }
    await loadNotices()
    // 只有成功才置位（FND-005 ④）：失败后 `loaded` 仍是 false，重开设置窗会再拉一次，
    // 错误条上的「重试」也不会被这个闸门挡住。
    if (ok) loaded.value = true
    return ok
  }

  function ensureNotifyLoaded(): void {
    if (notifyLoaded.value) return
    void loadNotify()
  }

  /** 读 `/notify`（渠道清单 + 分类 + 当前设置）；读不到只记原因，草稿照旧可用。 */
  async function loadNotify(): Promise<void> {
    notifyLoadError.value = ''
    try {
      const res: any = await apiOf().get('plugin/notify')
      const payload = unwrap<any>(res)
      const conf = payload && typeof payload === 'object' ? payload.conf : null
      notifySettings.value = toNotifySettings(conf)
      const channels = Array.isArray(payload?.channels) ? payload.channels : []
      const kinds = Array.isArray(payload?.kinds) ? payload.kinds : []
      notifyMeta.value = {
        channels: channels
          .map((row: any) => ({ name: String(row?.name || ''), label: String(row?.label || row?.name || '') }))
          .filter((row: any) => row.name),
        kinds: kinds
          .map((row: any) => ({ name: String(row?.name || ''), label: String(row?.label || row?.name || '') }))
          .filter((row: any) => row.name),
        cronText: cronTextOf(payload?.cron),
      }
      notifyLoaded.value = true
    } catch (err) {
      notifySettings.value = { ...NOTIFY_DEFAULTS }
      notifyLoadError.value = errorText(err)
    }
  }

  function patchNotify(patch: Partial<NotifySettings>): void {
    notifyPatches.value = { ...notifyPatches.value, ...patch }
  }

  async function testChannel(channel: string): Promise<void> {
    try {
      const res: any = await apiOf().post('plugin/notify/test', { channel })
      const payload = unwrap<any>(res)
      if (payload && typeof payload === 'object' && payload.success === false) {
        t.warning(str(payload.message) || `测试失败（${channel}）`)
        return
      }
      t.info(str(payload?.message) || `已交给 MoviePilot 推送（${channel}）`)
      await reloadNotices()
    } catch (err) {
      t.warning(`测试失败（${channel}）：${errorText(err)}`)
    }
  }

  const ruleDirty = computed(() => !sameRule(rule.value, ruleBase.value))
  const hostDirty = computed(() => !sameHost(hostConfig, hostBase.value))
  const notifyDirty = computed(() => !sameNotify(notifyView.value, notifySettings.value))
  const dirty = computed(() => ruleDirty.value || hostDirty.value || notifyDirty.value)

  const receipts = reactive({ rule: '', host: '' })
  const connectionChanged = computed(() =>
    (hostConfig.emby_host || '') !== (hostBase.value?.emby_host || '') ||
    (hostConfig.emby_apikey || '') !== (hostBase.value?.emby_apikey || ''))
  const saveButtonLabel = computed(() => (dirty.value ? '保存修改 ● 未保存' : '保存修改'))

  /** 开关状态是否来自真实数据（两边都没给就提示一句，别让人以为「关着」是真状态）。 */
  const enabledKnown = computed(
    () =>
      hostLoaded.value
      || typeof options.initialConfig?.enabled === 'boolean'
      || bootstrapEnabled.value !== null,
  )

  const validation = computed(() => embyHalfFilled(hostConfig))

  function sectionDirty(key: string): boolean {
    const group = DIRTY_GROUPS[key] || 'none'
    // 「搜索站点」栏除了默认规则（sites / prefSites）还挂着外部 BT 源草稿（FND-007）：
    // 它有自己的保存按钮，但左栏红点同样得亮，否则切栏回来才知道刚才改过什么。
    if (group === 'rule') return ruleDirty.value || btDirty.value
    if (group === 'host') return hostDirty.value
    if (group === 'notify') return notifyDirty.value
    if (group === 'both') return dirty.value
    return false
  }

  /**
   * 提交形状的宿主配置：空/乱码/0 在**保存时**就归一成兜底值再提交。
   *
   * 后端还会夹一道，但存进去的应当是「真正生效的那个数」—— 否则整份 GET 回来是个空串，
   * 用户下次打开只看到一个空输入框，根本不知道现在按几 G 淘汰。
   */
  function toHostPayload(from: HostConfigDraft): HostConfigDraft {
    return {
      enabled: from.enabled,
      proxy: str(from.proxy).trim(),
      javdb_bin: str(from.javdb_bin).trim(),
      data_root: str(from.data_root).trim(),
      emby_host: str(from.emby_host).trim(),
      emby_apikey: str(from.emby_apikey).trim(),
      media_server_type: toMediaServerType(from.media_server_type),
      media_library_filter: str(from.media_library_filter).trim(),
      cache_max_gb: toCacheGbText(str(from.cache_max_gb).trim()),
      // 同理：`/img` 的两道闸也存「真正生效的那个数」，否则 GET 回来是空串，界面看不出当前口径。
      img_rate_limit: toImgRateText(str(from.img_rate_limit).trim()),
      img_concurrency: toImgConcurrencyText(str(from.img_concurrency).trim()),
      subtitle_mp_sites: [...from.subtitle_mp_sites],
      subtitle_external_sources: from.subtitle_external_sources.map(source => ({ ...source })),
      subtitle_auto: from.subtitle_auto,
      subtitle_roots: [...from.subtitle_roots],
      subtitle_languages: [...from.subtitle_languages],
    }
  }

  /** 单个通知字段是否与已保存值等价（数组按内容比，cron 按归一后的五段比）。 */
  function sameNotifyField(saved: NotifySettings, key: keyof NotifySettings, value: unknown): boolean {
    const normalized = toNotifySettings({ ...saved, [key]: value })[key]
    return JSON.stringify(normalized ?? null) === JSON.stringify(saved[key] ?? null)
  }

  /**
   * 「保存修改」：严格按设计文档 §5 的顺序。
   *
   * **按冻结快照提交并对账**（FND-005 ①②）：提交的是点下按钮那一刻的值；保存等待期间用户
   * 又编辑的字段**不会**被当成已保存（老实现直接拿实时 `rule.value` / `hostConfig` 挪基准，
   * 用户的新改动从此再也提不上去）。返回 false 表示失败（调用方不需要再提示）。
   */
  async function save(): Promise<boolean> {
    if (saving.value) return false
    if (!dirty.value) return true
    saving.value = true
    const ruleSnapshot: RuleState | null = ruleDirty.value && rule.value ? { ...rule.value } : null
    const notifySnapshot: Partial<NotifySettings> = notifyDirty.value
      ? { ...notifyPatches.value }
      : {}
    const notifyBase: NotifySettings = { ...notifySettings.value }
    const hostSnapshot: HostConfigDraft | null = hostDirty.value ? toHostPayload(hostConfig) : null
    try {
      // 第 1 步：插件自管数据（默认规则 + 站点范围 + 通知设置合并提交到 POST /rule）。
      if (ruleSnapshot || Object.keys(notifySnapshot).length) {
        receipts.rule = '保存中'
        const rulePayload: Record<string, unknown> = {
          ...(ruleSnapshot ?? {}),
          ...notifySnapshot,
        }
        const res: any = await apiOf().post('plugin/rule', { rule: rulePayload })
        const payload = unwrap<any>(res) ?? {}
        if ((payload as any)?.success === false) {
          receipts.rule = '保存失败'
          t.error(str((payload as any)?.message) || '默认规则保存失败')
          return false
        }
        const savedRule = (payload as any)?.rule && typeof (payload as any).rule === 'object'
          ? ((payload as any).rule as Record<string, unknown>)
          : null
        if (ruleSnapshot) {
          // 对账：基准 = 服务端回执（归一化后的值）；保存期间又改过的草稿保持脏。
          const base = toRuleState(savedRule ?? ruleSnapshot)
          ruleBase.value = { ...base }
          if (rule.value && sameRule(rule.value, ruleSnapshot)) rule.value = { ...base }
        }
        if (Object.keys(notifySnapshot).length) {
          const savedNotify = toNotifySettings(savedRule ?? { ...notifyBase, ...notifySnapshot })
          notifySettings.value = savedNotify
          // 只清掉「已提交且与回执一致」的补丁键；保存期间的新改动继续保留。
          const pending: Partial<NotifySettings> = {}
          for (const key of NOTIFY_KEYS) {
            if (!(key in notifyPatches.value)) continue
            if (!sameNotifyField(savedNotify, key, notifyPatches.value[key])) {
              pending[key] = notifyPatches.value[key] as never
            }
          }
          notifyPatches.value = pending
        }
        receipts.rule = '已保存'
      }

      // 第 2 步：宿主配置（宿主接了 save 就交给宿主 PUT，没接就由调用方自己 PUT）。
      // 先提交、**成功之后**才挪基准：提交失败时「● 未保存」必须留着，否则用户以为存上了。
      if (hostSnapshot) {
        receipts.host = '保存中'
        await options.onSaveHost({ ...hostSnapshot })
        receipts.host = '已保存'
        hostBase.value = { ...hostSnapshot }
        // 保存期间没有新编辑 → 把草稿对齐到提交时的归一化值（去空白 / 夹取上限）；
        // 有新编辑 → 留着，继续脏。
        if (sameHost(toHostPayload(hostConfig), hostSnapshot)) {
          applyHostDraft(hostSnapshot)
        }
      }

      // 保存期间又改了东西：不能说成「已保存」，否则用户以为新改动也存上了（FND-005 ②）。
      t.success(dirty.value ? '已保存（保存期间的新改动尚未提交）' : '已保存')
      return true
    } catch (err) {
      // 第 1 步失败：只报错、不继续、弹窗不关（脏标记保留，改完再存）。
      if (receipts.rule === '保存中') receipts.rule = '保存失败'
      if (receipts.host === '保存中') receipts.host = '保存失败'
      t.error(`保存失败：${errorText(err)}`)
      return false
    } finally {
      saving.value = false
    }
  }

  function resetRule(): void {
    if (ruleBase.value) rule.value = { ...ruleBase.value }
  }

  /** 丢弃全部未保存改动（关闭弹窗/放弃编辑时用）。 */
  function reset(): void {
    resetRule()
    if (hostBase.value) applyHostDraft(hostBase.value)
    notifyPatches.value = {}
  }

  async function clearNotices(): Promise<boolean> {
    try {
      const res: any = await apiOf().delete?.('plugin/notices')
      const payload = unwrap<any>(res) ?? {}
      if ((payload as any)?.success === false) {
        t.warning(str((payload as any)?.message) || '清空通知失败')
        return false
      }
      notices.value = []
      t.success('通知已清空')
      return true
    } catch (err) {
      t.error(`清空通知失败：${errorText(err)}`)
      return false
    }
  }

  /** 清理缓存（返回体里带新的占用，但统一交给调用方再刷一次 `/bootstrap`）。 */
  async function cleanCache(): Promise<boolean> {
    if (cacheCleaning.value) return false
    cacheCleaning.value = true
    try {
      const res: any = await apiOf().post('plugin/cache/clean', {})
      const payload = unwrap<any>(res) ?? {}
      if ((payload as any)?.success === false) {
        t.warning(str((payload as any)?.message) || '清理缓存失败')
        return false
      }
      const freed = str((payload as any)?.freedText).trim()
      const message = str((payload as any)?.message).trim()
      if (typeof (payload as any)?.cacheSize === 'number') {
        cacheBytes.value = (payload as any).cacheSize
      }
      if ((payload as any)?.cacheSizeText !== undefined) {
        cacheText.value = str((payload as any)?.cacheSizeText)
      }
      t.success(message || (freed ? `缓存已清理，释放 ${freed}` : '缓存已清理'))
      return true
    } catch (err) {
      t.error(`清理缓存失败：${errorText(err)}`)
      return false
    } finally {
      cacheCleaning.value = false
    }
  }

  return {
    rule,
    hostConfig,
    notifyView,
    notifyMeta,
    notifyLoaded,
    notifyLoadError,
    sites,
    sitesLoaded,
    downloaders,
    notices,
    cacheText,
    cacheBytes,
    checkInfo,
    ruleDirty,
    receipts, connectionChanged,
    hostDirty,
    notifyDirty,
    dirty,
    enabledKnown,
    hostLoaded,
    saveButtonLabel,
    validation,
    loading,
    loaded,
    saving,
    noticeLoading,
    cacheCleaning,
    error,
    sectionDirty,
    load,
    ensureNotifyLoaded,
    loadNotify,
    patchNotify,
    testChannel,
    applyBootstrap,
    hydrateHost,
    save,
    reset,
    resetRule,
    loadNotices,
    reloadNotices,
    // `cleanNotices` 是 `clearNotices` 的对外名（0.9.1 起才进接口表：设置台「通知」栏的
    // 「清空通知」走的是 `Console.clearNotices`，它内部用 `store.clearNotices()`，不读这一项；
    // 保留导出只为将来别处要用时不必再改接口）。
    cleanNotices: clearNotices,
    cleanCache,
  }
}
