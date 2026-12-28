/**
 * 设置台的纯函数工具：后端字段归一、显示格式化、草稿等值比较。
 *
 * 单独成文件是为了不给 `useRuntimeInfo` 制造「运行时概况也要 import 设置台草稿」的耦合：
 * 右栏和设置台都要读同一批 `/bootstrap` 字段（`cacheSize*` / `check`），
 * 归一逻辑只能有一份，否则两边会各自解释字段。
 */
import { POLICY_MAX_PER_DAY, POLICY_MIN_INTERVAL_MIN } from './settingsPolicy'
import { normalizeExternalSubtitleSources, type ExternalSubtitleSource } from './subtitleOptions'

/** 后端 `POST/GET /rule` 的规则对象（字段名照抄后端，不许改名）。 */
export interface RuleState {
  /** 分辨率策略：`1080p` | `2160p`（4K 优先）| `only4k`（仅 4K）。 */
  res: string
  mustCnsub: boolean
  versionFilter: 'any' | 'uncensored' | 'ai'
  /** 破解 / 无码版优先（默认关）：同分辨率、同 PT/BT 档内，破解 / 无码版排在普通版之前
   * （后端 `scoring.py` 版本档）。 */
  preferUncensored: boolean
  /** AI 破解（`-LTX` / `-LXT` 等）优先（默认开）：同分辨率、同 PT/BT 档内的硬优先层，
   * 排在非 AI 破解候选之前；与 `preferUncensored` 互斥取一（后端 `scoring.py`）。 */
  preferAiUncensored: boolean
  allow4k: boolean
  minSeeders: number
  /** 搜索范围站点；空数组 = 全部已配置站点。 */
  sites: string[]
  /** 优先站点：先搜这些站，命中即停（顺序有意义）。 */
  prefSites: string[]
  btFallback: boolean
  /**
   * 外部 BT / 资源库源的检索时机：
   * `fallback` = 仅 PT 没有合格候选时兜底；`always` = 与 PT 同搜并合并展示。
   */
  btMode: 'fallback' | 'always'
  /** 排序时同为合格候选：PT 是否排在 BT 之前（默认开）。 */
  preferPtOverBt: boolean
  trigger: 'notify' | 'auto'
  maxPerDay: number
  minIntervalMin: number
  savePath: string
  category: string
  downloader: string
}

/** 站点条目（`/bootstrap` 的 `sites`，来自后端 `SiteSearcher.describe()`）。 */
export interface SiteOption {
  id?: string | number | null
  name: string
  adapter?: string
  adapterLabel?: string
}

/**
 * 下载器条目（`/bootstrap` 的 `downloaders`，来自后端 `TaskEngine.downloader_options()`）。
 *
 * 只包含宿主「设置 → 下载器」里**已启用**的项目；一台都没配时是空表 ——
 * 此时设置台的下拉框只剩「跟随 MoviePilot 默认下载器」那一项。
 */
export interface DownloaderOption {
  name: string
  type?: string
  default?: boolean
}

/** 单次投递覆盖（`delivery`）：三个键都可选，缺键/空串 = 这一次跟随已存规则。 */
export interface DeliveryOverride {
  downloader?: string
  savePath?: string
  category?: string
}

/** 外部 BT / 资源库源的协议类型（与后端 `btsources.PROTOCOLS` 同值）。 */
export type BtSourceProtocol = 'json' | 'torznab' | 'custom'

/** 自定义请求头 / 额外查询参数的一行（后端同名 `{key, value}`）。 */
export interface BtSourceKeyValue {
  key: string
  value: string
}

/**
 * 字段映射（v1.1.8，`custom` 协议的主力）：留空 = 走后端宽容自动识别。
 * `listPath` 是**纯键名 + 数组下标**的点路径（`data.items` / `result.0.list`），最多 6 层；
 * 后端 `btsources.pick_path()` 不执行任何表达式，前端也不许把它当 JS 解释。
 */
export interface BtSourceMapping {
  listPath: string
  title: string
  magnet: string
  downloadUrl: string
  hash: string
  size: string
  seeders: string
  pubdate: string
  pageUrl: string
}

/** 字段映射里可配置的键（顺序即弹窗里的字段顺序，与后端 `MAPPING_FIELDS` 同集合）。 */
export const BT_SOURCE_MAPPING_KEYS = [
  'listPath', 'title', 'magnet', 'downloadUrl', 'hash', 'size', 'seeders', 'pubdate', 'pageUrl',
] as const

/** 外部 BT / 资源库源（`GET /bt-sources` 的形状；`/bootstrap` 的摘要不含 `apikey`）。 */
export interface BtSourceItem {
  id: string
  name: string
  protocol: BtSourceProtocol
  url: string
  apikey: string
  /** 鉴权目标头（空 = 后端默认 `X-API-Key`；`Authorization` 时默认前缀 `Bearer `）。 */
  authHeader: string
  /** 鉴权头值的前缀（如 `Bearer ` / `Token `）；留空由后端按上面那条规则给默认。 */
  authPrefix: string
  /** 自定义请求头（名称 / 值在保存前逐行校验，危险头与 CRLF 一律拦下）。 */
  headers: BtSourceKeyValue[]
  /** 额外查询参数（值里可以写 `{code}`，统一走 urlencode）。 */
  params: BtSourceKeyValue[]
  /** 字段映射（全部可选）。 */
  mapping: BtSourceMapping
  enabled: boolean
  priority: number
  verifySsl: boolean
  /** `/bootstrap` 摘要给的「有没有配密钥」；`GET /bt-sources` 会直接带 `apikey` 原文。 */
  hasApikey?: boolean
}

/** 地址合法性：与后端 `btsources.valid_url()` 同口径（只认 http/https 且要有主机名）。 */
export function btSourceUrlOk(value: unknown): boolean {
  const text = str(value).trim()
  if (!text) return false
  try {
    const parsed = new URL(text)
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname)
  } catch {
    return false
  }
}

/** `scheme://` 后面那段（authority = 主机名 + 端口 + userinfo），模板占位符不得出现在这里。 */
const URL_AUTHORITY = /^[a-zA-Z][\w+.\-]*:\/\/([^/?#]*)/

/**
 * URL 模板的问题（空串 = 没问题）：占位符**只许出现在路径与查询参数**里。
 *
 * 与后端 `btsources.template_problem()` 同口径：这是防「关键词改写目标主机」的第一道闸，
 * 后端渲染后还会再断言一次 `scheme`/`netloc` 与模板逐字相同（第二道）。
 */
export function btSourceTemplateIssue(value: unknown): string {
  const text = str(value).trim()
  if (!text) return ''
  const scheme = text.includes('://') ? text.slice(0, text.indexOf('://')) : ''
  if (scheme && /[{}]/.test(scheme)) {
    return '模板占位符不能出现在协议头里'
  }
  const authority = URL_AUTHORITY.exec(text)
  if (authority && /[{}]/.test(authority[1] || '')) {
    return '模板占位符不能出现在主机名 / 端口 / 用户信息里（只允许放在路径与查询参数中）'
  }
  return ''
}

/** 禁止被自定义请求头覆盖的危险头（与后端 `FORBIDDEN_HEADERS` 同集合）。 */
export const BT_SOURCE_FORBIDDEN_HEADERS = [
  'host', 'content-length', 'transfer-encoding', 'connection', 'proxy-authorization',
]

const HEADER_NAME = /^[A-Za-z0-9-]+$/

/** 一行自定义请求头的问题（空串 = 没问题）；与后端 `header_problem()` 同口径。 */
export function btHeaderIssue(key: unknown, value: unknown): string {
  const name = str(key).trim()
  if (!name) return '请求头名称不能为空'
  if (!HEADER_NAME.test(name)) return '请求头名称只能含字母、数字与连字符'
  if (BT_SOURCE_FORBIDDEN_HEADERS.includes(name.toLowerCase())) {
    return `请求头 ${name} 不允许覆盖（危险头）`
  }
  const body = str(value)
  if (/[\r\n\u0000]/.test(body)) return `请求头 ${name} 的值不能含换行或空字符`
  if (body.length > 1024) return `请求头 ${name} 的值过长`
  return ''
}

/** 一行查询参数的问题（空串 = 没问题）；值里的占位符由后端统一 urlencode。 */
export function btParamIssue(key: unknown, value: unknown): string {
  const name = str(key).trim()
  if (!name) return '查询参数名不能为空'
  if (/[\r\n\u0000&=?#]/.test(name)) return `查询参数名「${name.slice(0, 24)}」含非法字符`
  if (name.length > 64) return '查询参数名过长'
  const body = str(value)
  if (/[\r\n\u0000]/.test(body)) return `查询参数 ${name} 的值不能含换行或空字符`
  if (body.length > 512) return `查询参数 ${name} 的值过长`
  return ''
}

/** 字段路径的问题（空串 = 没问题）：纯键名 / 数组下标，最多 6 层，不执行任何表达式。 */
export function btMappingPathIssue(value: unknown): string {
  const text = str(value).trim()
  if (!text) return ''
  const parts = text.split('.')
  if (parts.length > 6) return `字段路径 ${text.slice(0, 40)} 超过 6 层`
  for (const part of parts) {
    if (!part.trim()) return `字段路径 ${text.slice(0, 40)} 含空段`
    if (part.trim() !== part || /[{}]/.test(part)) return `字段路径 ${text.slice(0, 40)} 含非法字符`
    if (!/^(\d+|[A-Za-z0-9_-]+)$/.test(part)) return `字段路径 ${text.slice(0, 40)} 只认纯键名与数组下标`
  }
  return ''
}

/** 空的字段映射（新建行与「清空」共用一份形状）。 */
export function blankBtSourceMapping(): BtSourceMapping {
  return {
    listPath: '', title: '', magnet: '', downloadUrl: '', hash: '',
    size: '', seeders: '', pubdate: '', pageUrl: '',
  }
}

/** 字段映射归一：只留已知键、去空白（空白 = 用自动识别）。 */
export function toBtSourceMapping(raw: unknown): BtSourceMapping {
  const row = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const out = blankBtSourceMapping()
  for (const key of BT_SOURCE_MAPPING_KEYS) out[key] = str(row[key]).trim()
  return out
}

/** 键值表归一：丢掉名称空掉的行，值转成字符串（重名 / 非法行由 `btSourceIssues` 拦）。 */
export function toBtSourcePairs(raw: unknown): BtSourceKeyValue[] {
  if (!Array.isArray(raw)) return []
  const out: BtSourceKeyValue[] = []
  for (const item of raw) {
    const row = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
    const key = str(row.key ?? row.name).trim()
    if (!key) continue
    out.push({ key, value: str(row.value) })
  }
  return out
}

/** 名称/地址 → 稳定短 ID（前端只用于列表 key；后端会再归一一次）。 */
function sourceKey(name: string, url: string, index: number): string {
  const base = (name || url)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base.slice(0, 24) || `src${index + 1}`
}

/** `/bt-sources` 的归一：名称必填、地址必须是 http(s)、协议只认三种、priority 缺省按下标。 */
export function toBtSources(raw: unknown): BtSourceItem[] {
  if (!Array.isArray(raw)) return []
  const out: BtSourceItem[] = []
  const used = new Set<string>()
  raw.forEach((item, index) => {
    const row = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
    const name = str(row.name).trim()
    const url = str(row.url).trim()
    if (!name || !btSourceUrlOk(url) || btSourceTemplateIssue(url)) return
    const protocol: BtSourceProtocol = str(row.protocol).trim().toLowerCase() === 'torznab'
      ? 'torznab'
      : str(row.protocol).trim().toLowerCase() === 'custom'
        ? 'custom'
        : 'json'
    let id = str(row.id).trim() || sourceKey(name, url, index)
    let suffix = 2
    const baseId = id
    while (used.has(id)) {
      id = `${baseId}-${suffix}`
      suffix += 1
    }
    used.add(id)
    const parsedPriority = Number.parseInt(str(row.priority), 10)
    out.push({
      id,
      name,
      protocol,
      url,
      apikey: str(row.apikey).trim(),
      authHeader: str(row.authHeader).trim(),
      authPrefix: str(row.authPrefix),
      headers: toBtSourcePairs(row.headers),
      params: toBtSourcePairs(row.params),
      mapping: toBtSourceMapping(row.mapping),
      enabled: pickBool(row.enabled, true),
      priority: Number.isFinite(parsedPriority) ? parsedPriority : index + 1,
      verifySsl: pickBool(row.verifySsl, true),
      ...(typeof row.hasApikey === 'boolean' ? { hasApikey: row.hasApikey } : {}),
    })
  })
  return out
}

/** 新建一条空白源（界面「+ 添加」用；地址留空时不会提交生效）。 */
export function blankBtSource(priority = 1): BtSourceItem {
  return {
    id: '',
    name: '',
    protocol: 'json',
    url: '',
    apikey: '',
    authHeader: '',
    authPrefix: '',
    headers: [],
    params: [],
    mapping: blankBtSourceMapping(),
    enabled: true,
    priority,
    verifySsl: true,
  }
}

/** `/bootstrap.downloaders` 归一：只留 `name` 非空的项，去重保序，`default` 归一成布尔。 */
export function toDownloaderOptions(raw: unknown): DownloaderOption[] {
  if (!Array.isArray(raw)) return []
  const out: DownloaderOption[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    const row = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
    const name = str(row.name).trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    const option: DownloaderOption = { name }
    const type = str(row.type).trim()
    if (type) option.type = type
    if (row.default === true) option.default = true
    out.push(option)
  }
  return out
}

/** 通知条目（`GET /notices`）。 */
export interface NoticeItem {
  target?: string
  kind?: string
  title?: string
  type?: string
  body?: string
  meta?: string
  image?: string
  time?: string
}

/** 媒体服务器协议类型（`auto` = 复用 MoviePilot / 自动识别，默认值）。 */
export type MediaServerType = 'auto' | 'emby' | 'jellyfin'

/** 协议类型的取值表（与后端 `emby.SERVER_TYPES` 同序同值）。 */
export const MEDIA_SERVER_TYPES: MediaServerType[] = ['auto', 'emby', 'jellyfin']

/** 把任意输入归一成 `MediaServerType`（认不出回 `auto`，与后端同口径）。 */
export function toMediaServerType(value: unknown): MediaServerType {
  const text = str(value).trim().toLowerCase()
  return text === 'emby' || text === 'jellyfin' ? text : 'auto'
}

/** 库筛选串的分隔符：半角/全角逗号、顿号、分号、换行（与后端 `library_filter_terms()` 同口径）。 */
const LIBRARY_FILTER_SPLIT = /[,，、;；\n\r]+/

/** 库筛选串 → 词条清单（去空白、去空项、保序）。 */
export function libraryFilterTerms(value: unknown): string[] {
  return str(value)
    .split(LIBRARY_FILTER_SPLIT)
    .map(item => item.trim())
    .filter(Boolean)
}

/** 词条清单 → 库筛选串（用全角逗号拼接，与界面提示一致）。 */
export function toLibraryFilter(terms: string[]): string {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of terms || []) {
    const term = str(raw).trim()
    if (!term || seen.has(term)) continue
    seen.add(term)
    out.push(term)
  }
  return out.join('，')
}

/** 勾选/取消一个词条（返回新的筛选串；库面板的「芯片」点击走这里）。 */
export function toggleLibraryFilter(value: unknown, term: unknown): string {
  const target = str(term).trim()
  if (!target) return str(value)
  const terms = libraryFilterTerms(value)
  const index = terms.indexOf(target)
  if (index >= 0) terms.splice(index, 1)
  else terms.push(target)
  return toLibraryFilter(terms)
}

/** 保存语义第 2 步要交给宿主的那份配置。 */
export interface HostConfigDraft {
  enabled: boolean
  proxy: string
  /** javdb 二进制路径；留空 = 自动下载 / 自动查找（见插件 `paths.py`）。 */
  javdb_bin: string
  /** 数据根（SQLite / JSON 缓存 / 图片缓存同根）；留空 = MoviePilot 插件数据目录
   *  `<PLUGIN_DATA_PATH>/AVHelper`（默认 `/config/plugins/AVHelper`）。 */
  data_root: string
  /** 媒体服务器地址（Emby / Jellyfin 共用一栏，类型由 `media_server_type` 决定）。 */
  emby_host: string
  emby_apikey: string
  /** 媒体服务器协议：`auto` 复用 MoviePilot / 自动识别；`emby` / `jellyfin` 显式指定。 */
  media_server_type: MediaServerType
  /** 目标媒体库筛选（库名 / 库 ID / 路径前缀，逗号分隔；空串 = 自动识别专用库）。 */
  media_library_filter: string
  /**
   * 缓存上限（GB，0.6.3 加）。**草稿里存字符串**：它是输入框的直接形态
   * （用户会把整格删空、会打到「1.」这种中间态），转成数字再回填会让光标乱跳；
   * 归一与夹取由 `toCacheGbText()` 负责，后端 `paths.cache_limit_gb()` 还会再夹一道。
   */
  cache_max_gb: string
  /**
   * `/img` 的每 IP 限速（次/秒，M-4 方案 c）。同样是输入框字符串，由 `toImgRateText()` 归一，
   * 后端 `imgproxy.rate_of()` 再夹一道；留空 = 20。
   */
  img_rate_limit: string
  /** `/img` 的全局同时回源上限（默认 8）。归一在 `toImgConcurrencyText()`，后端 `imgproxy.concurrency_of()`。 */
  img_concurrency: string
  subtitle_mp_sites: string[]
  subtitle_external_sources: ExternalSubtitleSource[]
  subtitle_languages: string[]
  subtitle_auto: boolean
  subtitle_roots: string[]
}

/** `/bootstrap` 里用得到的字段（`cacheSize*` 与 `check` 是后端正在补的，取不到就 `—`）。 */
export interface BootstrapLike {
  rev?: string
  unchanged?: boolean
  enabled?: boolean
  sites?: unknown
  /** 宿主已启用的下载器清单（后端 `TaskEngine.downloader_options()`）。 */
  downloaders?: unknown
  defaultRule?: unknown
  notices?: unknown
  cacheSize?: unknown
  cacheSizeText?: unknown
  check?: unknown
}

/**
 * 限流只读展示用的 `check` 字段。
 *
 * **后端给的是 epoch 秒**（S5 补充裁决，与后端 S1b 对齐），
 * `toCheckInfo()` 负责把它换算成 **epoch 毫秒**再放进这里 —— 因为界面统一用
 * `Date` 格式化（毫秒），不换算就会把 2026 年显示成 1970 年。
 * `0` 是有语义的哨兵值：`nextAt: 0` = 现在就允许检查、`lastCheck: 0` = 从未检查。
 */
export interface CheckInfo {
  scheduled?: string
  allowed?: boolean
  reason?: string
  /** 下次可检查的时间点（**epoch 毫秒**，由后端秒值 ×1000）；`0` = 现在可检查。 */
  nextAt?: number
  checkedToday?: number
  /** 上次检查时间（**epoch 毫秒**，由后端秒值 ×1000）；`0` = 从未检查。 */
  lastCheck?: number
  maxPerDay?: number
  minIntervalMin?: number
}

/** 后端 `DEFAULT_RULE` 的镜像：`/rule` 拿不到时的兜底，不编造额外字段。 */
export const RULE_FALLBACK: RuleState = {
  res: '1080p',
  mustCnsub: false,
  versionFilter: 'any',
  preferUncensored: false,
  preferAiUncensored: true,
  allow4k: true,
  minSeeders: 3,
  sites: [],
  prefSites: ['馒头', 'Rousi'],
  btFallback: true,
  btMode: 'fallback',
  preferPtOverBt: true,
  trigger: 'notify',
  maxPerDay: 6,
  minIntervalMin: POLICY_MIN_INTERVAL_MIN,
  savePath: '',
  category: 'avi',
  downloader: '',
}

export function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : value === null || value === undefined ? fallback : String(value)
}

/**
 * 缓存上限（GB）的取值口径**必须与后端 `paths.cache_limit_gb()` 一模一样**，
 * 否则界面显示 1G、后端实际按别的数淘汰（0.6.3 加）：
 * 默认 1G；空/非数字/≤0 一律回落 1G（**不是「不限制」**：后端拿它当字节上限，
 * 归零会把缓存目录清空）；上下夹到 [0.1, 4096]。
 */
export const CACHE_MAX_GB_FALLBACK = 1
export const CACHE_MAX_GB_MIN = 0.1
export const CACHE_MAX_GB_MAX = 4096

/** 归一成输入框里的文本（`1` / `2.5`；非法值给出兜底 1）。 */
export function toCacheGbText(value: unknown): string {
  if (typeof value === 'string' && !value.trim()) return String(CACHE_MAX_GB_FALLBACK)
  const parsed = typeof value === 'number' ? value : Number.parseFloat(str(value))
  if (!Number.isFinite(parsed) || parsed <= 0) return String(CACHE_MAX_GB_FALLBACK)
  const clamped = Math.min(Math.max(parsed, CACHE_MAX_GB_MIN), CACHE_MAX_GB_MAX)
  // 去掉浮点尾巴（0.30000000000000004 这种），最多留三位小数
  return String(Number(clamped.toFixed(3)))
}

/** 归一后的数值形态（界面算「已用 / 上限」占比时用）。 */
export function toCacheGb(value: unknown): number {
  return Number.parseFloat(toCacheGbText(value))
}

/**
 * `/img` 两个闸门参数的取值口径**必须与后端 `imgproxy.rate_of()` / `concurrency_of()` 一致**
 * （M-4 方案 c）：空/非数字/≤0 一律回落默认（**不是「不限制」**：填 0 等于把限流关掉），
 * 越界夹到区间。改这里时后端那两行要同时看一下。
 */
export const IMG_RATE_FALLBACK = 20
export const IMG_RATE_MIN = 1
export const IMG_RATE_MAX = 200
export const IMG_CONCURRENCY_FALLBACK = 8
export const IMG_CONCURRENCY_MIN = 1
export const IMG_CONCURRENCY_MAX = 32

/** 正整数的归一：空/非数字/≤0 → 兜底值，越界夹到区间，去小数尾巴。 */
function toIntText(value: unknown, fallback: number, min: number, max: number): string {
  if (typeof value === 'string' && !value.trim()) return String(fallback)
  const parsed = typeof value === 'number' ? value : Number.parseFloat(str(value))
  if (!Number.isFinite(parsed) || parsed <= 0) return String(fallback)
  return String(Math.round(Math.min(Math.max(parsed, min), max)))
}

/** 每 IP 限速（次/秒）的输入框文本。 */
export function toImgRateText(value: unknown): string {
  return toIntText(value, IMG_RATE_FALLBACK, IMG_RATE_MIN, IMG_RATE_MAX)
}

/** 全局同时回源上限的输入框文本。 */
export function toImgConcurrencyText(value: unknown): string {
  return toIntText(value, IMG_CONCURRENCY_FALLBACK, IMG_CONCURRENCY_MIN, IMG_CONCURRENCY_MAX)
}

function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.map(item => str(item)).filter(Boolean) : []
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

/**
 * 开关归一：与后端 `projection.pick_bool()` 同口径。
 *
 * `null` / `undefined` / 空串（缺键）回落 `fallback`；布尔原样返回；数字按真假；
 * 文本只认 `false` / `0` / `off` / `no` / `none` 与 `true` / `1` / `on` / `yes`，
 * 其余无法识别的文本同样回落 `fallback`。
 */
export function pickBool(value: unknown, fallback: boolean): boolean {
  if (value === null || value === undefined || value === '') return fallback
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  const text = String(value).trim().toLowerCase()
  if (text === 'false' || text === '0' || text === 'off' || text === 'no' || text === 'none') return false
  if (text === 'true' || text === '1' || text === 'on' || text === 'yes') return true
  return fallback
}

/**
 * 数字归一：非数字回落兜底；`floor` 为真时取整（整数型字段）。
 * `min` 用来挡住负数（如「做种数下限」不该是负的）。
 */
function num(value: unknown, fallback: number, floor = false, min: number | null = null): number {
  let parsed = typeof value === 'number' ? value : Number.parseFloat(str(value))
  if (!Number.isFinite(parsed)) return fallback
  if (floor) parsed = Math.floor(parsed)
  if (min !== null && parsed < min) return min
  return parsed
}

export const versionOptions = {
  any: '不限',
  prefer: '破解/无码优先',
  uncensored: '仅破解/无码',
  ai: '仅 AI 破解',
} as const

export function versionChoice(rule: RuleState): keyof typeof versionOptions {
  return rule.versionFilter === 'any' && rule.preferUncensored ? 'prefer' : rule.versionFilter
}

export function versionPatch(key: keyof typeof versionOptions): Partial<RuleState> {
  return { versionFilter: key === 'prefer' ? 'any' : key, preferUncensored: key === 'prefer' }
}

/** 把任意形状的规则对象补全成 `RuleState`。 */
export function toRuleState(raw: unknown): RuleState {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const res = str(src.res, RULE_FALLBACK.res)
  return {
    res: res === '2160p' || res === 'only4k' || res === '1080p' ? res : RULE_FALLBACK.res,
    mustCnsub: bool(src.mustCnsub, RULE_FALLBACK.mustCnsub),
    versionFilter: src.versionFilter === 'uncensored' || src.versionFilter === 'ai' ? src.versionFilter : 'any',
    preferUncensored: src.versionFilter !== 'uncensored' && src.versionFilter !== 'ai' &&
      pickBool(src.preferUncensored, RULE_FALLBACK.preferUncensored),
    // 缺键回落 `true`（后端 `DEFAULT_RULE` 同值）；`false` / `'0'` / `'off'` 这类字符串布尔
    // 也必须归到关闭，否则老配置里存成 `"0"` 的开关会在界面上显示成打开。
    preferAiUncensored: pickBool(src.preferAiUncensored, RULE_FALLBACK.preferAiUncensored),
    allow4k: bool(src.allow4k, RULE_FALLBACK.allow4k),
    minSeeders: num(src.minSeeders, RULE_FALLBACK.minSeeders, true, 0),
    // 「缺这个键」与「用户清空了列表」是两回事（0.9.3 D2 的测试查出来的）：
    // 前者要回落后端 `DEFAULT_RULE` 的默认值（`馒头` / `Rousi`，否则界面显示"无优先站"
    // 而后端实际按两个优先站打分），后者必须保留空数组。
    sites: Array.isArray(src.sites) ? strList(src.sites) : RULE_FALLBACK.sites,
    prefSites: Array.isArray(src.prefSites) ? strList(src.prefSites) : RULE_FALLBACK.prefSites,
    btFallback: bool(src.btFallback, RULE_FALLBACK.btFallback),
    // `btMode` 只认 `always`，其余一律 `fallback`（与后端 `merge_rule()` 同口径）
    btMode: str(src.btMode) === 'always' ? 'always' : 'fallback',
    preferPtOverBt: pickBool(src.preferPtOverBt, RULE_FALLBACK.preferPtOverBt),
    trigger: str(src.trigger) === 'auto' ? 'auto' : 'notify',
    // 限流参数不由界面放宽：每日上限封顶政策值 6（后端 `merge_rule()` 还会再夹一道），
    // 间隔拿不到就把政策固定值原样带回去。
    maxPerDay: Math.min(num(src.maxPerDay, RULE_FALLBACK.maxPerDay, true, 1), POLICY_MAX_PER_DAY),
    minIntervalMin: Math.max(num(src.minIntervalMin, RULE_FALLBACK.minIntervalMin, true, 1),
                             POLICY_MIN_INTERVAL_MIN),
    savePath: str(src.savePath, RULE_FALLBACK.savePath).trim(),
    // `category` 是**三态**字段，与后端 `merge_rule()` 同一口径：
    //   缺键 / `null` → 默认分类；显式空串（用户主动清空）→ 原样保留；其余去首尾空白。
    // 写成 `str(src.category, fallback)` 不够：空串虽已保留，但不会被去空白，
    // 且「用户清空」与「后端旧字段缺失」在两边解释不一致（v1.1.0 §1）。
    category:
      typeof src.category === 'string'
        ? src.category.trim()
        : src.category === null || src.category === undefined
          ? RULE_FALLBACK.category
          : str(src.category).trim(),
    downloader: str(src.downloader, RULE_FALLBACK.downloader).trim(),
  }
}

/**
 * 归一 `check` 字段；后端还没上线该字段时返回 `null`（界面显示 `—`）。
 * 只要任何一项有值就当拿到了，缺的项由调用方单独显示 `—`。
 */
export function toCheckInfo(raw: unknown): CheckInfo | null {
  if (!raw || typeof raw !== 'object') return null
  const src = raw as Record<string, unknown>
  const info: CheckInfo = {
    allowed: typeof src.allowed === 'boolean' ? src.allowed : undefined,
    reason: str(src.reason) || undefined,
    nextAt: epochSecondsToMs(src.nextAt),
    ...(src.scheduled ? { scheduled: str(src.scheduled) } : {}),
    checkedToday: Number.isFinite(Number(src.checkedToday)) ? Number(src.checkedToday) : undefined,
    lastCheck: epochSecondsToMs(src.lastCheck),
    maxPerDay: Number.isFinite(Number(src.maxPerDay)) ? Number(src.maxPerDay) : undefined,
    minIntervalMin: Number.isFinite(Number(src.minIntervalMin)) ? Number(src.minIntervalMin) : undefined,
  }
  const known = Object.values(info).some(value => value !== undefined)
  return known ? info : null
}

/**
 * 后端 epoch **秒** → 界面统一的 epoch **毫秒**。
 *
 * 非数字/负值一律当作「没给」（`undefined`），但 **`0` 是合法哨兵值**
 * （`nextAt: 0` = 现在可检查、`lastCheck: 0` = 从未检查），必须原样保留成 `0`。
 * 已经是毫秒量级的输入（>1e12，防止后端哪天改口径）不再乘 1000。
 */
export function epochSecondsToMs(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined
  const parsed = typeof value === 'number' ? value : Number.parseFloat(str(value))
  if (!Number.isFinite(parsed) || parsed < 0) return undefined
  return parsed > 1e12 ? Math.floor(parsed) : Math.floor(parsed * 1000)
}

/** 字节数 → 可读体积（后端 `cacheSizeText` 拿不到时的兜底换算）。 */
export function formatBytes(value: unknown): string {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(str(value))
  if (!Number.isFinite(parsed) || parsed < 0) return ''
  if (parsed < 1024) return `${Math.round(parsed)} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let size = parsed / 1024
  let index = 0
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024
    index += 1
  }
  return `${size >= 100 ? Math.round(size) : size.toFixed(1)} ${units[index]}`
}

/**
 * 时间 → `MM-DD HH:mm`。
 *
 * 兼容三种输入：数字时间戳（毫秒）、纯数字字符串（`check` 换算后的毫秒值走这条）、
 * 以及 `YYYY-MM-DD HH:mm[:ss]` 文本。拿不到或非法则返回空串，调用方显示 `—`。
 *
 * ⚠️ 纯数字字符串必须自己 `Number()` 再进 `Date`：`new Date("1791611460000")`
 * 在 V8 里是 **Invalid Date**（它按日期文本解析），实测会把 2026 年的一条时间
 * 原样显示成 `1791611460000`。
 */
export function formatMoment(value: unknown): string {
  let date: Date
  if (typeof value === 'number') {
    date = new Date(value)
  } else {
    const text = str(value).trim()
    if (!text) return ''
    date = /^\d+$/.test(text) ? new Date(Number(text)) : new Date(text.includes('T') ? text : text.replace(' ', 'T'))
    if (Number.isNaN(date.getTime())) return text
  }
  if (Number.isNaN(date.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * `check` 的时间字段（**epoch 毫秒**，已是 `toCheckInfo` 换算后的值）→ 可读文本，
 * 并把 `0` 的语义翻出来：
 * - `nextAt`：`0` = 现在就允许检查 →「现在可检查」；`undefined` = 字段没给 →「—」。
 * - `lastCheck`：`0` = 从未检查 →「从未检查」；`undefined` = 字段没给 →「—」。
 */
export function formatCheckTime(value: number | undefined, kind: 'next' | 'last'): string {
  if (value === undefined) return '—'
  if (value <= 0) return kind === 'next' ? '现在可检查' : '从未检查'
  return formatMoment(value) || '—'
}

/** 等值比较：草稿与原始快照的字段一一对上才算干净。 */
function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    const left = Array.isArray(a) ? a.map(item => str(item)) : []
    const right = Array.isArray(b) ? b.map(item => str(item)) : []
    return left.length === right.length && left.every((item, index) => item === right[index])
  }
  return a === b
}

/** 规则是否与快照一致（字段集合取自 `RULE_FALLBACK`，新增字段会自动被覆盖到）。 */
export function sameRule(a: RuleState | null, b: RuleState | null): boolean {
  if (!a || !b) return a === b
  return (Object.keys(RULE_FALLBACK) as (keyof RuleState)[]).every(key => sameValue(a[key], b[key]))
}

function sameSubtitleSources(a: ExternalSubtitleSource[], b: ExternalSubtitleSource[]): boolean {
  return a.length === b.length && a.every((source, index) => {
    const saved = b[index]!
    return source.type === saved.type && source.enabled === saved.enabled &&
      source.name === saved.name && source.searchUrl === saved.searchUrl && source.fields === saved.fields
  })
}

/** 宿主配置是否与快照一致。 */
export function sameHost(a: HostConfigDraft | null, b: HostConfigDraft | null): boolean {
  if (!a || !b) return a === b
  return (
    a.enabled === b.enabled &&
    a.proxy === b.proxy &&
    a.javdb_bin === b.javdb_bin &&
    a.data_root === b.data_root &&
    a.emby_host === b.emby_host &&
    a.emby_apikey === b.emby_apikey &&
    a.media_server_type === b.media_server_type &&
    a.media_library_filter === b.media_library_filter &&
    a.cache_max_gb === b.cache_max_gb &&
    a.img_rate_limit === b.img_rate_limit &&
    a.img_concurrency === b.img_concurrency &&
    sameValue(a.subtitle_mp_sites, b.subtitle_mp_sites) &&
    sameSubtitleSources(a.subtitle_external_sources, b.subtitle_external_sources) &&
    a.subtitle_auto === b.subtitle_auto &&
    sameValue(a.subtitle_roots, b.subtitle_roots) &&
    sameValue(a.subtitle_languages, b.subtitle_languages)
  )
}

export function subtitleRoot(value: string): string {
  const path = value.trim().replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/media\//i, '/media/')
  return path === '/' ? path : path.replace(/\/$/, '')
}

export function validSubtitleRoot(path: string): boolean {
  return /^\/[^/]/.test(path) && !/[\x00-\x1f]/.test(path) && !path.split('/').some(p => p === '.' || p === '..') &&
    !/^\/(app|config|moviepilot|etc|proc|sys|dev|usr|boot|run)(\/|$)/.test(path)
}

function configSelection(value: unknown, defaults: string[]): string[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((item): item is string => typeof item === 'string' && !!item))]
    : defaults
}

/**
 * 任意形状（宿主 `get_form()` 的 model、`GET plugin/<id>` 的回包、草稿）→ 归一后的宿主配置。
 *
 * 三种来源必须用**同一份**归一（FND-005）：草稿初始化、`hydrateHost()` 补基准、
 * `/Config` 保存后的读回对账（`hostConfigSync.ts`）。各处各写一份就会"看上去一样、比不对"。
 */
export function normalizeHostConfig(raw: unknown): HostConfigDraft {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    enabled: src.enabled === true,
    proxy: str(src.proxy),
    javdb_bin: str(src.javdb_bin),
    data_root: str(src.data_root),
    emby_host: str(src.emby_host),
    emby_apikey: str(src.emby_apikey),
    media_server_type: toMediaServerType(src.media_server_type),
    media_library_filter: str(src.media_library_filter).trim(),
    cache_max_gb: toCacheGbText(src.cache_max_gb),
    // `/img` 两道闸（M-4 方案 c）：与 `HostConfigDraft` / `sameHost` 同一份归一，
    // 否则草稿初始化/hydrate/读回对账三处都拿不到这两个字段（合并时补上）。
    img_rate_limit: toImgRateText(src.img_rate_limit),
    img_concurrency: toImgConcurrencyText(src.img_concurrency),
    subtitle_mp_sites: configSelection(src.subtitle_mp_sites, []).filter(id => /^mp:[1-9]\d*$/.test(id)),
    subtitle_external_sources: normalizeExternalSubtitleSources(src.subtitle_external_sources, src.subtitle_sites),
    subtitle_auto: src.subtitle_auto !== false,
    subtitle_roots: [...new Set(strList(src.subtitle_roots).map(subtitleRoot).filter(Boolean))],
    subtitle_languages: configSelection(src.subtitle_languages, ['zh-CN', 'zh-TW']),
  }
}

/**
 * 两栏「媒体服务器地址 / API 密钥」只填一半不是错误配置，但会让人以为生效了，
 * 保存前给一句提示；空串表示没问题。
 */
export function embyHalfFilled(config: HostConfigDraft | null | undefined): string {
  const host = str(config?.emby_host).trim()
  const key = str(config?.emby_apikey).trim()
  if ((host && !key) || (!host && key)) {
    return '媒体服务器地址与 API 密钥要一起填；两栏都留空 = 复用 MoviePilot「设置 → 媒体服务器」。'
  }
  return ''
}
