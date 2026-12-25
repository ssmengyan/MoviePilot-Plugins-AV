<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import EmptyState from '../common/EmptyState.vue'
import ErrorState from '../common/ErrorState.vue'
import Thumb from '../common/Thumb.vue'
import { filledThumbs, queueThumb } from '../common/common'
import type { OpenMoviePayload } from '../../composables/detailSeed'
import { enterWithoutComposition } from '../../composables/ime'
import { MOVIE_SEARCH_PLACEHOLDER } from '../../composables/movieSiteSearch'
import { loadSubtitleOptions, type SubtitleOptions } from '../../composables/subtitleOptions'
import { formatSubtitleUploadTime } from '../../composables/subtitleTime'
import {
  apiMessage,
  errorText,
  unwrap,
  usePluginApi,
  type HostToast,
  type PluginApi,
} from '../../composables/usePluginApi'

interface Language {
  code: string
  path: string
  label?: string
  title?: string
  sizeBytes?: number
}

interface Candidate {
  id?: string
  title: string
  url: string
  site: string
  siteName: string
  languages: Language[]
  unavailable?: boolean
  uploadedAt?: string
}

interface SearchScan {
  site: string
  siteName: string
  checked: number
  total: number
  cursor?: string
}

interface SearchResult {
  number: string
  isNumber?: boolean
  movieNumber?: string
  candidates: Candidate[]
  truncated: boolean
  scans?: SearchScan[]
  errors?: Array<{ site: string; name: string; error: string }>
}

interface SubtitleFile {
  filename: string
  content: string
}

const props = defineProps<{
  api: PluginApi
  toast?: HostToast | null
  pluginId: string
  searchRequest: { number: string; thumb?: string } | null
  active: boolean
}>()

const emit = defineEmits<{
  (event: 'searchConsumed'): void
  (event: 'settings'): void
  (event: 'openMovie', payload: OpenMoviePayload): void
}>()
const options = ref<SubtitleOptions>()
const optionError = ref('')
const scope = ref<string[] | null>(null)
const enabledSites = computed(() => options.value?.siteOptions.filter(site => options.value?.sites.includes(site.id)) ?? [])
const selectedSites = computed(() => scope.value ?? enabledSites.value.map(site => site.id))
const labels = computed(() => Object.fromEntries(options.value?.languageOptions.map(language => [language.id, language.name]) ?? []))
const noSites = computed(() => !!options.value && selectedSites.value.length === 0)
let pendingOptions: Promise<void> | undefined

function loadOptions(): Promise<void> {
  pendingOptions ??= refreshOptions().finally(() => { pendingOptions = undefined })
  return pendingOptions
}

async function refreshOptions(): Promise<void> {
  optionError.value = ''
  try {
    options.value = await loadSubtitleOptions(props.api)
    if (scope.value?.length) {
      const activeSites = options.value.sites
      const remaining = scope.value.filter(site => activeSites.includes(site))
      scope.value = remaining.length ? remaining : null
    }
  } catch (error) {
    optionError.value = errorText(error)
  }
}

function languageLabel(code: string): string {
  return labels.value[code] ?? ({ zh: '中文（未注明简繁）', und: '未标注语言' }[code] || code)
}

function onSearchEnter(event: KeyboardEvent): void {
  enterWithoutComposition(event, () => { if (!searching.value) void search() })
}
const input = ref('')
const result = ref<SearchResult | null>(null)
const movieNumber = computed(() => result.value?.isNumber === false
  ? '' : result.value?.movieNumber || result.value?.number || '')
const canOpenMovie = computed(() => !!movieNumber.value)
const suppliedThumb = ref('')
const resultThumb = computed(() => suppliedThumb.value
  || filledThumbs.value[movieNumber.value] || '')
const subtitleCount = computed(() => result.value?.candidates.reduce(
  (count, candidate) => count + candidate.languages.length, 0,
) ?? 0)
const hasUncheckedResults = computed(() => result.value?.scans?.some(scan => !!scan.cursor) ?? false)
const searching = ref(false)
const continuing = ref('')
const continueError = ref('')
const downloading = ref('')
const searchError = ref('')
const downloadError = ref('')
let searchId = 0

function openResultMovie(): void {
  if (!movieNumber.value) return
  emit('openMovie', { number: movieNumber.value, id: '' })
}

function sizeLabel(bytes?: number): string {
  if (!bytes) return '—'
  if (bytes < 1024) return `${bytes} B`
  return `${(bytes / 1024).toFixed(2)} KB`
}

async function search(thumb = ''): Promise<void> {
  const number = input.value.trim()
  if (!number) return
  const id = ++searchId
  searching.value = true
  searchError.value = ''
  continuing.value = ''
  continueError.value = ''
  downloadError.value = ''
  result.value = null
  try {
    await pendingOptions
    if (id !== searchId || noSites.value) return
    const api = usePluginApi(props.api, props.toast)
    const sites = scope.value?.join(',')
    const response = await api.getRaw('subtitles/search', { params: { number, sites } })
    const data = unwrap<SearchResult>(response)
    if (response?.success === false || !Array.isArray(data?.candidates)) {
      throw new Error(apiMessage(response) || '字幕搜索失败')
    }
    if (id === searchId) {
      suppliedThumb.value = thumb
      result.value = data
      if (!thumb && movieNumber.value && data.candidates.length) queueThumb(props.api, movieNumber.value)
    }
  } catch (error) {
    if (id === searchId) searchError.value = errorText(error)
  } finally {
    if (id === searchId) searching.value = false
  }
}

async function continueSearch(scan: SearchScan): Promise<void> {
  const current = result.value
  if (!current || !scan.cursor || continuing.value || searching.value) return
  const id = searchId
  continuing.value = scan.site
  continueError.value = ''
  try {
    const api = usePluginApi(props.api, props.toast)
    const response = await api.post('subtitles/continue', { site: scan.site, cursor: scan.cursor })
    const data = unwrap<SearchResult>(response)
    const nextScan = data?.scans?.find(item => item.site === scan.site)
    if (response?.success === false || !nextScan || !Array.isArray(data?.candidates)) {
      throw new Error(apiMessage(response) || '继续检查失败')
    }
    if (id !== searchId) return
    result.value = {
      ...current,
      candidates: [...current.candidates, ...data.candidates],
      scans: current.scans?.map(item => item.site === scan.site ? nextScan : item),
    }
    if (!current.candidates.length && data.candidates.length && movieNumber.value && !suppliedThumb.value) {
      queueThumb(props.api, movieNumber.value)
    }
  } catch (error) {
    if (id === searchId) continueError.value = errorText(error)
  } finally {
    if (id === searchId) continuing.value = ''
  }
}

async function download(site: string, path: string): Promise<void> {
  if (downloading.value) return
  const id = searchId
  downloading.value = site + path
  downloadError.value = ''
  try {
    const api = usePluginApi(props.api, props.toast)
    const response = await api.post('subtitles/download', { site, path })
    const file = unwrap<SubtitleFile>(response)
    if (response?.success === false || !file?.filename || !file?.content) {
      throw new Error(apiMessage(response) || '字幕下载失败')
    }
    const bytes = Uint8Array.from(atob(file.content), char => char.charCodeAt(0))
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/x-subrip' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = file.filename
    document.body.appendChild(anchor)
    try {
      anchor.click()
    } finally {
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
  } catch (error) {
    if (id === searchId) downloadError.value = errorText(error)
  } finally {
    downloading.value = ''
  }
}

watch(() => props.active, active => { if (active) void loadOptions() }, { immediate: true })

watch(() => props.searchRequest, request => {
  if (!request) return
  input.value = request.number
  emit('searchConsumed')
  void search(request.thumb)
}, { immediate: true })
</script>

<template>
  <section class="avh-subtitle-search">
    <div class="avh-subtitle-search__toolbar">
      <v-text-field
        v-model="input"
        class="avh-subtitle-search__input"
        aria-label="番号或关键词"
        :placeholder="MOVIE_SEARCH_PLACEHOLDER"
        autocomplete="off"
        maxlength="120"
        density="compact"
        variant="outlined"
        hide-details
        :disabled="searching"
        @keydown.enter="onSearchEnter"
      />
      <v-btn
        color="primary"
        variant="flat"
        prepend-icon="mdi-magnify"
        :loading="searching"
        :disabled="!input.trim() || noSites || searching"
        @click="search()"
      >搜索字幕</v-btn>
    </div>

    <div class="avh-subtitle-search__toolbar">
      <v-select
        v-if="enabledSites.length"
        :model-value="selectedSites"
        :items="enabledSites"
        item-title="name"
        item-value="id"
        label="搜索范围"
        multiple
        chips
        density="compact"
        variant="outlined"
        hide-details
        :disabled="searching"
        @update:model-value="scope = $event.length === enabledSites.length ? null : $event"
      />
      <v-btn variant="text" size="small" prepend-icon="mdi-cog-outline" @click="emit('settings')">字幕设置</v-btn>
    </div>
    <v-alert v-if="optionError" type="warning" variant="tonal" density="compact">
      {{ optionError }} <v-btn variant="text" size="small" @click="loadOptions">重试</v-btn>
    </v-alert>
    <v-alert v-if="noSites" type="info" variant="tonal" density="compact">
      {{ enabledSites.length ? '请选择至少一个字幕站点。' : '请在字幕设置中启用搜索站点。' }}
    </v-alert>
    <v-progress-linear v-if="searching" indeterminate color="primary" />
    <ErrorState v-if="searchError" :message="searchError" @retry="search()" />
    <v-alert v-if="downloadError" type="error" variant="tonal">{{ downloadError }}</v-alert>

    <template v-if="result">
      <v-alert v-for="error in result.errors" :key="error.site" type="warning" variant="tonal" density="compact">
        {{ error.name }} · {{ error.error }}
      </v-alert>
      <div v-for="scan in result.scans" :key="scan.site" class="avh-subtitle-search__scan">
        <span role="status">{{ scan.siteName }} 已检查 {{ scan.checked }} / {{ scan.total }} 条来源</span>
        <v-btn
          v-if="scan.cursor"
          color="primary"
          variant="tonal"
          size="small"
          :loading="continuing === scan.site"
          :disabled="searching || !!continuing"
          @click="continueSearch(scan)"
        >继续检查</v-btn>
      </div>
      <v-alert v-if="continueError" type="error" variant="tonal">{{ continueError }}</v-alert>
      <v-alert v-if="result.truncated" type="info" variant="tonal" density="compact">
        部分站点仅检查前几条匹配。
      </v-alert>
      <EmptyState
        v-if="!result.candidates.length"
        :text="hasUncheckedResults ? '已检查的来源中暂无匹配字幕，还有结果未检查。'
          : '没有找到 ' + result.number + ' 的匹配字幕'"
      />
      <article v-else class="avh-subtitle-search__results">
        <header class="avh-subtitle-search__head">
          <Thumb
            v-if="resultThumb"
            class="avh-subtitle-search__poster"
            :class="{ 'avh-subtitle-search__poster--open': canOpenMovie }"
            variant="tposter"
            :src="resultThumb"
            :plugin-id="pluginId"
            :role="canOpenMovie ? 'button' : undefined"
            :tabindex="canOpenMovie ? 0 : undefined"
            :title="canOpenMovie ? '打开影片详情' : undefined"
            :aria-label="canOpenMovie ? `打开 ${result.number} 详情` : undefined"
            alt=""
            @click="openResultMovie"
            @keydown.enter.self.prevent="openResultMovie"
            @keydown.space.self.prevent="openResultMovie"
          />
          <div v-else class="avh-subtitle-search__poster avh-subtitle-search__placeholder" aria-hidden="true">
            <v-icon icon="mdi-movie-open-outline" size="22" />
          </div>
          <div>
            <h3 class="avh-subtitle-search__number">
              <button
                v-if="canOpenMovie"
                type="button"
                class="avh-subtitle-search__open"
                title="打开影片详情"
                :aria-label="`打开 ${result.number} 详情`"
                @click="openResultMovie"
              >{{ result.number }}</button>
              <template v-else>{{ result.number }}</template>
            </h3>
            <div class="avh-subtitle-search__hint">
              搜到 {{ result.candidates.length }} 个来源 · {{ subtitleCount }} 条字幕
            </div>
          </div>
        </header>
        <div class="avh-subtitle-search__scroll">
          <table class="avh-subtitle-search__table" :aria-label="`${result.number} 的字幕`">
            <thead>
              <tr>
                <th scope="col">站点</th>
                <th scope="col">地址</th>
                <th scope="col">语言代码</th>
                <th scope="col">语言</th>
                <th scope="col">大小</th>
                <th scope="col" class="avh-subtitle-search__action">操作</th>
              </tr>
            </thead>
            <tbody v-for="candidate in result.candidates" :key="candidate.id ?? candidate.site + candidate.url">
              <tr v-for="(language, index) in candidate.languages.length ? candidate.languages : [null]" :key="index">
                <th v-if="index === 0" scope="rowgroup" :rowspan="candidate.languages.length || 1" class="avh-subtitle-search__source">
                  {{ candidate.siteName }}
                </th>
                <td v-if="index === 0" :rowspan="candidate.languages.length || 1" class="avh-subtitle-search__source-page">
                  <a v-if="candidate.url" class="avh-subtitle-search__original" :href="candidate.url" target="_blank" rel="noopener noreferrer">原网页</a>
                  <span v-else>—</span>
                </td>
                <td>
                  <span v-if="language" class="avh-subtitle-search__mark">{{ language.code }}</span>
                  <span v-else class="avh-subtitle-search__hint">—</span>
                </td>
                <td>
                  {{ language ? (language.label || languageLabel(language.code)) : '语言列表暂不可用' }}
                  <span v-if="language && !language.path" class="avh-subtitle-search__hint avh-subtitle-search__availability">仅站内翻译</span>
                </td>
                <td class="avh-subtitle-search__size" :title="language?.sizeBytes ? `${language.sizeBytes} 字节` : undefined">
                  {{ sizeLabel(language?.sizeBytes) }}
                </td>
                <td class="avh-subtitle-search__action">
                  <v-btn
                    v-if="language?.path"
                    class="avh-subtitle-search__download"
                    color="primary"
                    variant="outlined"
                    size="small"
                    rounded="pill"
                    :title="language.title"
                    :aria-label="`下载${languageLabel(language.code)}字幕${language.title ? ' ' + language.title : ''}`"
                    :disabled="!!downloading && downloading !== candidate.site + language.path"
                    :loading="downloading === candidate.site + language.path"
                    @click="download(candidate.site, language.path)"
                  >下载</v-btn>
                </td>
              </tr>
              <tr class="avh-subtitle-search__source-note">
                <td colspan="6">
                  <div class="avh-subtitle-search__note-content avh-subtitle-search__hint">
                    <span>{{ candidate.title }}</span>
                    <time v-if="candidate.uploadedAt" :datetime="candidate.uploadedAt.replace(' ', 'T')" title="字幕上传时间">
                      {{ formatSubtitleUploadTime(candidate.uploadedAt) }}
                    </time>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </article>
    </template>
    <EmptyState v-else-if="!searching && !searchError && !noSites" text="输入番号或关键词后点「搜索字幕」" />
  </section>
</template>

<style scoped>
.avh-subtitle-search {
  display: grid;
  min-width: 0;
  gap: 12px;
}

.avh-subtitle-search__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.avh-subtitle-search__toolbar :is(.v-text-field, .v-select) {
  flex: 1 1 14rem;
  max-width: 26rem;
}

.avh-subtitle-search__input :deep(.v-field) {
  border-radius: var(--avh-radius-md);
}

.avh-subtitle-search__scan {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  color: var(--avh-muted);
  font-size: 12px;
}

.avh-subtitle-search__results {
  min-width: 0;
  overflow: hidden;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 10px;
  background: rgb(var(--v-theme-surface));
}

.avh-subtitle-search__head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}

.avh-subtitle-search__poster {
  width: 48px;
  height: 64px;
  flex: none;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 6px;
}

.avh-subtitle-search__poster--open {
  cursor: pointer;
  transition: border-color 0.18s var(--avh-ease);
}

.avh-subtitle-search__poster--open:is(:hover, :focus-visible) {
  border-color: var(--avh-border-hover);
}

.avh-subtitle-search__placeholder {
  display: grid;
  place-items: center;
  color: var(--avh-muted);
  background: var(--avh-surface-subtle);
}

.avh-subtitle-search__number {
  margin: 0 0 3px;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.2px;
}

.avh-subtitle-search__open {
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  cursor: pointer;
  transition: color 0.18s var(--avh-ease);
}

.avh-subtitle-search__open:is(:hover, :focus-visible) {
  color: rgb(var(--v-theme-primary));
}

.avh-subtitle-search__hint {
  color: var(--avh-muted);
  font-size: 11.5px;
}

.avh-subtitle-search__scroll {
  overflow-x: auto;
}

.avh-subtitle-search__table {
  width: 100%;
  min-width: 330px;
  table-layout: fixed;
  border-collapse: collapse;
  font-size: 12px;
}

.avh-subtitle-search__table :is(th, td) {
  padding: 8px;
  text-align: left;
}

.avh-subtitle-search__table thead th {
  background: var(--avh-surface-subtle);
  color: var(--avh-muted);
  border-bottom: 1px solid var(--avh-border);
  font-weight: 600;
}

.avh-subtitle-search__table thead th:nth-child(2) { width: 18%; }
.avh-subtitle-search__table thead th:nth-child(3) { width: 20%; }
.avh-subtitle-search__table thead th:nth-child(4) { width: 19%; }
.avh-subtitle-search__table thead th:nth-child(5) { width: 15%; }
.avh-subtitle-search__table thead th:last-child { width: 76px; }

.avh-subtitle-search__table tbody + tbody {
  border-top: 1px solid var(--avh-border);
}

.avh-subtitle-search__table tbody tr + tr:not(.avh-subtitle-search__source-note) {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.065);
}

.avh-subtitle-search__source {
  font-weight: 500;
  overflow-wrap: anywhere;
}

.avh-subtitle-search__source,
.avh-subtitle-search__source-page {
  vertical-align: middle;
}

.avh-subtitle-search__mark {
  display: inline-block;
  padding: 1px 6px;
  border: 1px solid rgba(var(--v-theme-primary), 0.5);
  border-radius: 4px;
  background: rgba(var(--v-theme-primary), 0.22);
  color: rgb(var(--v-theme-on-surface));
  font-size: 10.5px;
  white-space: nowrap;
}

.avh-subtitle-search__source-note td {
  padding-top: 0;
}

.avh-subtitle-search__note-content {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  overflow-wrap: anywhere;
}

.avh-subtitle-search__note-content time {
  flex-shrink: 0;
  white-space: nowrap;
}

.avh-subtitle-search__availability {
  display: block;
}

.avh-subtitle-search__size {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.avh-subtitle-search__table .avh-subtitle-search__action {
  text-align: right;
  white-space: nowrap;
}

.avh-subtitle-search__original {
  color: rgb(var(--v-theme-primary));
  text-decoration: none;
  white-space: nowrap;
}

.avh-subtitle-search__original:hover {
  text-decoration: underline;
}

.avh-subtitle-search__download.v-btn--variant-outlined {
  border-color: var(--avh-border);
  letter-spacing: normal;
}

@media (max-width: 480px) {
  .avh-subtitle-search__table { min-width: 310px; font-size: 11px; }
  .avh-subtitle-search__table :is(th, td) { padding-inline: 4px; }
  .avh-subtitle-search__table thead th:nth-child(2) { width: 50px; }
  .avh-subtitle-search__table thead th:nth-child(3) { width: 52px; }
  .avh-subtitle-search__table thead th:nth-child(4) { width: 55px; }
  .avh-subtitle-search__table thead th:nth-child(5) { width: 57px; }
  .avh-subtitle-search__table thead th:last-child { width: 54px; }
  .avh-subtitle-search__mark { padding-inline: 4px; }
  .avh-subtitle-search__download { min-width: 46px; padding-inline: 8px; }
}
</style>
