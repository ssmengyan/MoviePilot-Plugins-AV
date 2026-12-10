/**
 * 外部源的「填入常见模板」（v1.1.8）。
 *
 * 为什么只有**前端**预设、没有后端内置适配器：`btsources.py` 的设计原则是不写易失效的
 * 站点专用协议（自建库改一行字段名就废）。预设只做「把常见形状预先填进表单」——
 * 用户仍可逐字改动，后端始终只认 `json` / `torznab` / `custom` 三种通用协议。
 *
 * 模板里的 `HOST` 不是占位符（不会有大括号），必须由用户改成真实主机；URL 里的 `{code}`
 * 才是关键词占位符。`applyBtSourceTemplate()` 只覆盖协议与请求相关的字段，**不动**
 * 名称 / API Key / 启停 / 优先级 / 证书开关 —— 换模板不该把用户填好的密钥冲掉。
 */
import {
  blankBtSourceMapping,
  type BtSourceItem,
  type BtSourceKeyValue,
  type BtSourceMapping,
  type BtSourceProtocol,
} from './settingsModel'

/** 一个预设：只描述「协议 + 地址 + 鉴权 + 参数 + 映射」，其余字段保持原样。 */
export interface BtSourceTemplate {
  key: string
  label: string
  /** 选中后显示在弹窗里的一行说明（讲清楚这个模板假设了什么）。 */
  hint: string
  patch: {
    protocol: BtSourceProtocol
    url: string
    authHeader?: string
    authPrefix?: string
    headers?: BtSourceKeyValue[]
    params?: BtSourceKeyValue[]
    mapping?: Partial<BtSourceMapping>
  }
}

export const BT_SOURCE_TEMPLATES: BtSourceTemplate[] = [
  {
    key: 'torznab',
    label: 'Jackett / Prowlarr（Torznab）',
    hint: '标准 Torznab：API Key 走查询参数 apikey，不用配请求头；把 HOST 与端口改成你的索引器地址。',
    patch: {
      protocol: 'torznab',
      url: 'http://HOST:9117/api/v2.0/indexers/all/results/torznab',
    },
  },
  {
    key: 'json',
    label: '通用 JSON API',
    hint: '返回一个列表，或 items / results / data 里的列表；把 HOST 改成你的地址，{code} 会被替换成番号。',
    patch: {
      protocol: 'json',
      url: 'https://HOST/api/search?keyword={code}',
      authHeader: 'X-API-Key',
    },
  },
  {
    key: 'avdb',
    label: 'Avdb 自建 REST',
    hint: 'GET /api/v1/articles/torrents?keyword={code}，X-API-Key 鉴权；列表在 data.items，种子地址在 download_url（字段名不同就改映射）。',
    patch: {
      protocol: 'custom',
      url: 'http://HOST:8000/api/v1/articles/torrents?keyword={code}',
      authHeader: 'X-API-Key',
      params: [{ key: 'num', value: '20' }],
      mapping: {
        listPath: 'data.items',
        title: 'title',
        magnet: 'magnet',
        downloadUrl: 'download_url',
        hash: 'info_hash',
        size: 'size',
        seeders: 'seeders',
        pubdate: 'published_at',
        pageUrl: 'detail_url',
      },
    },
  },
  {
    key: 'nested',
    label: '自建 REST（深层嵌套）',
    hint: '列表在 data.list、下载地址在 files.0.url 这种嵌套结构：靠「字段映射」按点路径取值，最多 6 层。',
    patch: {
      protocol: 'custom',
      url: 'https://HOST/api/v1/search?q={code}',
      authHeader: 'X-API-Key',
      mapping: {
        listPath: 'data.list',
        title: 'name',
        magnet: 'magnet',
        downloadUrl: 'files.0.url',
        size: 'file_size',
        seeders: 'seed_count',
        pubdate: 'published_at',
        pageUrl: 'detail_url',
      },
    },
  },
]

/** 按 key 取模板（取不到回 `undefined`）。 */
export function btSourceTemplate(key: string): BtSourceTemplate | undefined {
  return BT_SOURCE_TEMPLATES.find(item => item.key === key)
}

/** 把模板铺到一行草稿上（返回新对象；不认识的 key 原样复制一行）。 */
export function applyBtSourceTemplate(row: BtSourceItem, key: string): BtSourceItem {
  const template = btSourceTemplate(key)
  if (!template) return { ...row }
  const patch = template.patch
  return {
    ...row,
    protocol: patch.protocol,
    url: patch.url,
    authHeader: patch.authHeader || '',
    authPrefix: patch.authPrefix || '',
    headers: (patch.headers || []).map(item => ({ ...item })),
    params: (patch.params || []).map(item => ({ ...item })),
    mapping: { ...blankBtSourceMapping(), ...(patch.mapping || {}) },
  }
}
