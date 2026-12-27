<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import EmptyState from '../common/EmptyState.vue'
import ErrorState from '../common/ErrorState.vue'
import Thumb from '../common/Thumb.vue'
import { filledThumbs, queueThumb } from '../common/common'
import type { OpenMoviePayload } from '../../composables/detailSeed'
import { enterWithoutComposition } from '../../composables/ime'
import { MOVIE_SEARCH_PLACEHOLDER } from '../../composables/movieSiteSearch'
import { loadSubtitleOptions, refreshSubtitleScope, type SubtitleOptions } from '../../composables/subtitleOptions'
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
const languageSummary = computed(() => options.value?.languages.map(languageLabel).join('、') || '不限语言')

function toggleSite(id: string): void {
  scope.value = selectedSites.value.includes(id)
    ? selectedSites.value.filter(item => item !== id)
    : [...selectedSites.value, id]
}
let pendingOptions: Promise<void> | undefined

function loadOptions(): Promise<void> {
  pendingOptions ??= refreshOptions().finally(() => { pendingOptions = undefined })
  return pendingOptions
}

async function refreshOptions(): Promise<void> {
  optionError.value = ''
  try {
    options.value = await loadSubtitleOptions(props.api)
    scope.value = refreshSubtitleScope(scope.value, options.value.sites)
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
  (count, candidate) => count + candidate.languages.filter(item => item.path).length, 0,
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
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(2)} MB`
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
    if (id !== searchId || !options.value || optionError.value || noSites.value) return
    const api = usePluginApi(props.api, props.toast)
    const sites = selectedSites.value.join(',')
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
        prepend-inner-icon="mdi-subtitles-outline"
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
        class="avh-subtitle-search__submit"
        prepend-icon="mdi-magnify"
        :loading="searching"
        :disabled="!input.trim() || !options || !!optionError || noSites || searching"
        @click="search()"
      >搜索字幕</v-btn>
      <v-btn class="avh-subtitle-search__settings" variant="outlined" color="primary"
        size="small" title="字幕设置" aria-label="字幕设置" @click="emit('settings')">
        <v-icon icon="mdi-cog-outline" size="18" /><span class="ms-2">字幕设置</span>
      </v-btn>
    </div>

    <div v-if="options && !optionError" class="avh-subtitle-search__filters">
      <div v-if="enabledSites.length" class="avh-subtitle-search__sites" role="group" aria-label="搜索范围">
        <span>搜索范围</span>
        <button v-for="site in enabledSites" :key="site.id" type="button"
          :aria-pressed="selectedSites.includes(site.id)" :disabled="searching" @click="toggleSite(site.id)">
          <v-icon v-if="selectedSites.includes(site.id)" icon="mdi-check" size="14" />
          {{ site.name }}
        </button>
      </div>
      <span class="avh-subtitle-search__languages">
        <v-icon icon="mdi-translate" size="16" />{{ languageSummary }}
      </span>
    </div>
    <v-alert v-if="optionError" type="warning" variant="tonal" density="compact">
      {{ optionError }} <v-btn variant="text" size="small" @click="loadOptions">重试</v-btn>
    </v-alert>
    <v-alert v-if="noSites && !optionError" type="info" variant="tonal" density="compact">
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
        <span role="status">{{ scan.siteName }} · 已检查 {{ scan.checked }} / {{ scan.total }} 条来源</span>
        <v-progress-linear v-if="scan.cursor" :indeterminate="continuing === scan.site"
          :model-value="scan.checked / scan.total * 100" color="primary" rounded height="4" />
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
        部分站点只显示了前几条结果，试试更具体的关键词。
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
          <div class="avh-subtitle-search__summary">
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
              {{ result.candidates.length }} 个来源 · {{ subtitleCount }} 条可下载字幕
            </div>
          </div>
        </header>
        <div class="avh-subtitle-list" :aria-label="result.number + ' 的字幕'">
          <div class="avh-subtitle-list__labels" aria-hidden="true">
            <span>字幕来源</span>
            <div class="avh-subtitle-list__columns"><span>语言</span><span>大小</span><span>操作</span></div>
          </div>
          <section v-for="candidate in result.candidates" :key="candidate.id ?? candidate.site + candidate.url"
            class="avh-subtitle-list__group">
            <div class="avh-subtitle-list__source">
              <strong>{{ candidate.title }}</strong>
              <div class="avh-subtitle-list__meta">
                <a v-if="candidate.url" :href="candidate.url" target="_blank" rel="noopener noreferrer"
                  :aria-label="'打开 ' + candidate.siteName + ' 原网页'" title="打开原网页">
                  {{ candidate.siteName }} <v-icon icon="mdi-open-in-new" size="13" />
                </a>
                <span v-else>{{ candidate.siteName }}</span>
                <time v-if="candidate.uploadedAt" :datetime="candidate.uploadedAt.replace(' ', 'T')" title="字幕上传时间">
                  {{ formatSubtitleUploadTime(candidate.uploadedAt) }}
                </time>
              </div>
            </div>
            <div class="avh-subtitle-list__files">
              <div v-if="!candidate.languages.length" class="avh-subtitle-search__hint">语言列表暂不可用</div>
              <div v-for="(language, index) in candidate.languages" :key="language.path || index"
                class="avh-subtitle-list__file">
                <div>
                  <span class="avh-subtitle-list__language">{{ language.label || languageLabel(language.code) }}</span>
                  <small v-if="language.code !== 'und'">{{ language.code }}</small>
                  <div v-if="language.title && language.title !== candidate.title" class="avh-subtitle-search__hint">
                    {{ language.title }}
                  </div>
                </div>
                <span class="avh-subtitle-list__size" :title="language.sizeBytes ? language.sizeBytes + ' 字节' : undefined">
                  {{ sizeLabel(language.sizeBytes) }}
                </span>
                <v-btn v-if="language.path" color="primary" variant="tonal" size="small"
                  prepend-icon="mdi-download" :title="language.title"
                  :aria-label="'下载' + languageLabel(language.code) + '字幕 ' + (language.title || candidate.title)"
                  :disabled="!!downloading && downloading !== candidate.site + language.path"
                  :loading="downloading === candidate.site + language.path"
                  @click="download(candidate.site, language.path)">下载</v-btn>
                <span v-else class="avh-subtitle-search__hint">仅站内翻译</span>
              </div>
            </div>
          </section>
        </div>
      </article>
    </template>
    <EmptyState v-else-if="options && !searching && !searchError && !optionError && !noSites"
      text="输入番号或关键词搜索字幕" hint="也可以从影片详情直接搜索。下载的字幕会保存到当前设备。" />
  </section>
</template>

<style scoped>
.avh-subtitle-search {
  container: subtitles / inline-size;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  overflow-wrap: anywhere;
  min-width: 0;
  gap: 12px;
}

.avh-subtitle-search__toolbar {
  display: grid;
  align-items: center;
  grid-template-columns: minmax(0, 510px) auto 1fr;
  gap: 10px;
}

.avh-subtitle-search__input,
.avh-subtitle-search__summary {
  min-width: 0;
}

.avh-subtitle-search__input :deep(.v-field),
.avh-subtitle-search__toolbar .v-btn {
  border-radius: var(--avh-radius-md);
  letter-spacing: normal;
}

.avh-subtitle-search__settings {
  justify-self: end;
  border-color: var(--avh-border-hover);
}

.avh-subtitle-search .v-btn:is(.v-btn--variant-tonal, .v-btn--variant-outlined):not(.v-btn--disabled) {
  color: var(--avh-accent) !important;
  border-radius: var(--avh-radius-md);
  letter-spacing: normal;
}

.avh-subtitle-search__filters,
.avh-subtitle-search__sites,
.avh-subtitle-search__languages,
.avh-subtitle-search__scan {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  color: var(--avh-muted);
  font-size: 12px;
}

.avh-subtitle-search__filters {
  gap: 10px 20px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--avh-border);
}

.avh-subtitle-search__sites > span {
  margin-right: 4px;
}

.avh-subtitle-search__sites button {
  padding: 5px 10px;
  border-radius: 999px;
  border: 1px solid var(--avh-border);
  transition: border-color var(--avh-feedback), background-color var(--avh-feedback);
  overflow-wrap: anywhere;
}

.avh-subtitle-search__sites button:hover {
  border-color: var(--avh-border-hover);
}

.avh-subtitle-search__sites button[aria-pressed="true"] {
  border-color: var(--avh-border-hover);
  background: var(--avh-tint);
  color: var(--avh-accent);
  font-weight: 600;
}

.avh-subtitle-search__scan {
  gap: 8px 12px;
  font-variant-numeric: tabular-nums;
}

.avh-subtitle-search__scan .v-progress-linear {
  flex: 1 1 72px;
  max-width: 160px;
}

.avh-subtitle-search__results {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--avh-border);
  border-radius: var(--avh-radius-md);
  background: rgb(var(--v-theme-surface));
}

.avh-subtitle-search__head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
}

.avh-subtitle-search__poster {
  width: 48px;
  height: 64px;
  flex: none;
  border: 1px solid var(--avh-border);
  border-radius: var(--avh-radius-sm);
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

.avh-subtitle-list {
  --columns: minmax(0, 1fr) 86px 88px;
  --files: clamp(340px, 46%, 500px);
  font-size: 13px;
}

.avh-subtitle-list__labels,
.avh-subtitle-list__group,
.avh-subtitle-list__columns,
.avh-subtitle-list__file {
  display: grid;
  align-items: center;
  gap: 12px;
}

.avh-subtitle-list__labels,
.avh-subtitle-list__group {
  grid-template-columns: minmax(0, 1fr) var(--files);
  padding: 12px 16px;
  border-top: 1px solid var(--avh-border);
}

.avh-subtitle-list__labels {
  padding-block: 8px;
  background: var(--avh-surface-subtle);
  color: var(--avh-muted);
  font-size: 12px;
}

.avh-subtitle-list__columns {
  grid-template-columns: var(--columns);
}

.avh-subtitle-list__columns span:last-child {
  text-align: center;
}

.avh-subtitle-list__source strong {
  font-size: 13px;
  font-weight: 600;
}

.avh-subtitle-list__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin-top: 4px;
  font-size: 12px;
  color: var(--avh-muted);
}

.avh-subtitle-list__meta a {
  color: var(--avh-accent);
  text-decoration: none;
}

.avh-subtitle-list__meta a:hover {
  text-decoration: underline;
}

.avh-subtitle-list__file {
  grid-template-columns: var(--columns);
  min-height: 34px;
}

.avh-subtitle-list__file + .avh-subtitle-list__file {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--avh-border);
}

.avh-subtitle-list__language {
  font-weight: 500;
}

.avh-subtitle-list__file small {
  display: inline-block;
  margin-left: 6px;
  padding: 1px 5px;
  border-radius: var(--avh-radius-sm);
  background: var(--avh-tint);
  color: var(--avh-accent);
  font-size: 11px;
}

.avh-subtitle-list__size {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--avh-muted);
}

.avh-subtitle-list__file .v-btn {
  border-radius: var(--avh-radius-md);
  letter-spacing: normal;
}

.avh-subtitle-list__file > :last-child {
  text-align: center;
}

@media (hover: hover) {
  .avh-subtitle-list__group:hover {
    background: var(--avh-surface-subtle);
  }
}

@container subtitles (max-width: 670px) {
  .avh-subtitle-search__toolbar {
    grid-template-columns: minmax(0, 1fr) auto 40px;
    gap: 8px;
  }

  .avh-subtitle-search__settings {
    min-width: 40px;
    width: 40px;
  }

  .avh-subtitle-search__settings span,
  .avh-subtitle-search__input :deep(.v-field__prepend-inner) {
    display: none;
  }

  .avh-subtitle-search__toolbar .v-btn {
    min-height: 40px;
    padding-inline: 10px;
  }

  .avh-subtitle-search__submit :deep(.v-btn__prepend) {
    display: none;
  }

  .avh-subtitle-list__labels {
    display: none;
  }

  .avh-subtitle-list__group {
    grid-template-columns: minmax(0, 1fr);
    padding: 12px;
    gap: 10px;
  }

  .avh-subtitle-list__file {
    grid-template-columns: minmax(0, 1fr) auto 80px;
    gap: 8px;
  }

  .avh-subtitle-list__file .v-btn {
    min-height: 44px;
  }

  .avh-subtitle-list__file small {
    display: block;
    width: fit-content;
    margin: 3px 0 0;
  }

  .avh-subtitle-search__sites button {
    min-height: 36px;
  }

  .avh-subtitle-search__scan .v-progress-linear {
    order: 1;
    flex-basis: 100%;
    max-width: none;
  }
}

@container subtitles (max-width: 300px) {
  .avh-subtitle-search__submit {
    font-size: 12px;
    min-width: 0;
  }

  .avh-subtitle-search__input :deep(input) {
    font-size: 14px;
    padding-inline: 10px;
  }
}
</style>
