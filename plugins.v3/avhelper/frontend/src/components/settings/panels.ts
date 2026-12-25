/**
 * 设置台栏目清单（设计文档 §4）。
 *
 * 单独一个 `.ts` 而不写在 `Console.vue` 里：`useSettingsDraft` 也要用它判断
 * 「该栏目是否持有草稿字段」（`dirtyMarker`），两处必须同一份来源。
 */
export interface SectionItem {
  key: string
  title: string
  icon: string
}

/**
 * 设置台栏目与导航顺序。
 */
export const SETTINGS_SECTIONS: SectionItem[] = [
  { key: 'general', title: '常规', icon: 'mdi-cog-outline' },
  { key: 'sites', title: '搜索站点', icon: 'mdi-web' },
  { key: 'subtitles', title: '字幕', icon: 'mdi-subtitles-outline' },
  { key: 'rule', title: '下载规则', icon: 'mdi-filter-cog' },
  { key: 'notify', title: '通知', icon: 'mdi-bell' },
  { key: 'library', title: '媒体库', icon: 'mdi-server' },
  { key: 'runtime', title: '运行与缓存', icon: 'mdi-database-cog' },
  { key: 'about', title: '关于', icon: 'mdi-information-outline' },
]

/**
 * 设置台各栏目「算不算脏」的归属组（`useSettingsDraft.sectionDirty()` 唯一真值）。
 * （「运行与缓存」0.6.3 起有宿主配置字段 `cache_max_gb`，归 `host` 组。）
 */
export const DIRTY_GROUPS: Record<string, 'none' | 'rule' | 'host' | 'notify' | 'both'> = {
  general: 'host',
  sites: 'rule',
  subtitles: 'host',
  rule: 'rule',
  notify: 'notify',
  library: 'host',
  runtime: 'host',
  about: 'none',
}

function boolOf(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value
  if (value === 'true' || value === 1 || value === '1') return true
  if (value === 'false' || value === 0 || value === '0') return false
  return fallback
}

// ---------------------------------------------------------------------------
// 通知（0.9.1，推送渠道 / 分类 / 时间表）
// ---------------------------------------------------------------------------

/**
 * 「通知」栏的设置形状（4 个键，其余两项是只读展示，不进草稿）。
 *
 * **存哪**：与「下载规则」同一份 kv —— `POST /rule`（后端 `merge_rule()` 原样保留未知键）。
 *
 * 语义：
 * - `notifyPush`：推送总开关。关掉 = 通知只进插件收件箱，一个渠道都不发；
 * - `notifyChannels`：发到**哪几个渠道**（空数组 = 不过滤 = 推给 MoviePilot 配置过的全部渠道）；
 * - `notifyKinds`：推**哪些通知**（空数组 = 业务通知全推，含 `*` = 全推）；
 * - `notifyCron`：订阅检查时间表（标准 5 段 cron，默认 `30 9,14,21 * * *`）。
 */
export interface NotifySettings {
  notifyPush: boolean
  notifyChannels: string[]
  notifyKinds: string[]
  notifyCron: string
}

/** 默认值（后端 `notify_conf()` 拿不到键时按同一份兜底；面板文案与它一一对应）。 */
export const NOTIFY_DEFAULTS: NotifySettings = {
  notifyPush: true,
  notifyChannels: [],
  notifyKinds: [],
  notifyCron: '30 9,14,21 * * *',
}

/**
 * CRON 归一：去首尾空白、把连续空白压成一个空格；**空串保持空串**。
 *
 * 为什么要单独一个函数（FND-007）：面板输入框允许"清空 → 重新输入"这个中间态，
 * 旧实现一拿到空串就回填默认值，用户永远改不了这条表达式。
 */
export function normalizeCron(value: unknown): string {
  const text = typeof value === 'string'
    ? value
    : value === null || value === undefined
      ? ''
      : String(value)
  return text.trim().split(/\s+/).filter(Boolean).join(' ')
}

/** 是否是「可以提交」的 5 段 cron（只查段数；值域由后端 `pick_cron()` 兜底）。 */
export function cronReady(value: unknown): boolean {
  const text = normalizeCron(value)
  return Boolean(text) && text.split(' ').length === 5
}

/** 内置渠道表（后端 `notify.CHANNELS` 的镜像；`GET /notify` 拿不到时面板用它先画）。 */
export const NOTIFY_CHANNEL_FALLBACK: Array<{ name: string; label: string }> = [
  { name: 'Telegram', label: 'Telegram' },
  { name: '微信', label: '微信' },
  { name: '飞书', label: '飞书' },
  { name: 'Discord', label: 'Discord' },
  { name: 'Slack', label: 'Slack' },
  { name: '钉钉', label: '钉钉' },
  { name: 'QQ', label: 'QQ' },
  { name: 'SynologyChat', label: 'SynologyChat' },
  { name: 'VoceChat', label: 'VoceChat' },
  { name: 'WebPush', label: 'WebPush' },
  { name: 'Web', label: 'Web' },
  { name: 'WebAgent', label: 'WebAgent' },
  { name: '微信ClawBot', label: '微信ClawBot' },
]

/** 推送分类（后端 `notify.PUSH_KINDS` 的镜像）。 */
export const NOTIFY_KIND_FALLBACK: Array<{ name: string; label: string }> = [
  { name: 'sub', label: '订阅命中（新片 / 番号命中开始搜索）' },
  { name: 'download', label: '开始下载' },
  { name: 'scrape', label: '入库通知（Emby 扫描入库）' },
  { name: 'candidate', label: '发现候选、等待确认' },
]

function listOfText(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const item of value) {
    const text = String(item ?? '').trim()
    if (text && !out.includes(text)) out.push(text)
  }
  return out
}

/**
 * 任意形状（`GET /notify` 的 `conf`、`GET /rule` 的原始 dict、老后端、缺键）→ `NotifySettings`。
 * 认不出的值回落默认，**不抛错**。cron 这里只做「5 段」这一层粗判，
 * 真正的合法性由后端 `pick_cron()` 兜底（写坏了会被夹回默认值）。
 */
export function toNotifySettings(raw: unknown): NotifySettings {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const cron = typeof src.notifyCron === 'string' ? src.notifyCron.trim().split(/\s+/).join(' ') : ''
  return {
    notifyPush: boolOf(src.notifyPush, NOTIFY_DEFAULTS.notifyPush),
    notifyChannels: listOfText(src.notifyChannels),
    notifyKinds: listOfText(src.notifyKinds),
    notifyCron: cron && cron.split(' ').length === 5 ? cron : NOTIFY_DEFAULTS.notifyCron,
  }
}

/** 只有这几个键属于通知栏（决定「这一栏脏了没有」与提交哪些字段）。 */
export const NOTIFY_KEYS: (keyof NotifySettings)[] = [
  'notifyPush',
  'notifyChannels',
  'notifyKinds',
  'notifyCron',
]
