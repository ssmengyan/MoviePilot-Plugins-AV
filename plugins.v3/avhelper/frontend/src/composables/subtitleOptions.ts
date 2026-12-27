import { apiMessage, unwrap, usePluginApi, type PluginApi } from './usePluginApi'

export interface SubtitleOption {
  id: string
  name: string
}

export interface ExternalSubtitleSource {
  type: string
  enabled: boolean
  name?: string
  searchUrl?: string
  fields?: string
}

export interface SubtitleSiteOption extends SubtitleOption {
  url: string
  description?: string
}

export interface SubtitleOptions {
  sites: string[]
  languages: string[]
  siteOptions: SubtitleSiteOption[]
  moviePilotSiteOptions: SubtitleSiteOption[]
  externalSourceTypes: SubtitleSiteOption[]
  languageOptions: SubtitleOption[]
}

export async function validateSubtitleSearchUrl(api: PluginApi, searchUrl: string): Promise<string> {
  const response = await usePluginApi(api, null).post('subtitles/validate-source', { searchUrl })
  const data = unwrap<{ searchUrl?: string }>(response)
  if (response?.success === false || typeof data?.searchUrl !== 'string' || !data.searchUrl) {
    throw new Error(apiMessage(response) || '无法校验搜索接口地址。')
  }
  return data.searchUrl
}

export function normalizeExternalSubtitleSources(raw: unknown, legacy: unknown): ExternalSubtitleSource[] {
  if (!Array.isArray(raw)) {
    return [{ type: 'subtitlecat', enabled: !Array.isArray(legacy) || legacy.includes('subtitlecat') }]
  }
  const sources = new Map<string, ExternalSubtitleSource>()
  for (const item of raw) {
    if (item && typeof item.type === 'string' && item.type && !sources.has(item.type)) {
      const source: ExternalSubtitleSource = { type: item.type, enabled: item.enabled !== false }
      if (item.type.startsWith('json-') && typeof item.name === 'string' && typeof item.searchUrl === 'string') {
        source.name = item.name
        source.searchUrl = item.searchUrl
        source.fields = typeof item.fields === 'string' ? item.fields : ''
      }
      sources.set(item.type, source)
    }
  }
  return [...sources.values()]
}

/** null 表示尚未手选。手选范围失效时保留空选择，等待用户重新选择。 */
export function refreshSubtitleScope(scope: string[] | null, active: string[]): string[] | null {
  return scope === null ? null : scope.filter(id => active.includes(id))
}

export async function loadSubtitleOptions(api: PluginApi): Promise<SubtitleOptions> {
  const response = await usePluginApi(api, null).getRaw('subtitles/options')
  const data = unwrap<SubtitleOptions>(response)
  if (response?.success === false || !Array.isArray(data?.siteOptions) || !Array.isArray(data?.sites)) {
    throw new Error(apiMessage(response) || '读取字幕选项失败')
  }
  return data
}
