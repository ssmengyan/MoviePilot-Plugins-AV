<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import SitePickerDialog from './SitePickerDialog.vue'
import type { HostConfigDraft } from '../../composables/settingsModel'
import { loadSubtitleOptions, validateSubtitleSearchUrl, type ExternalSubtitleSource, type SubtitleOptions } from '../../composables/subtitleOptions'
import { errorText, type PluginApi } from '../../composables/usePluginApi'

type SubtitleConfig = Pick<HostConfigDraft, 'subtitle_mp_sites' | 'subtitle_external_sources' | 'subtitle_languages' | 'subtitle_auto'>
const props = defineProps<{ api: PluginApi; config: SubtitleConfig; disabled: boolean }>()
const emit = defineEmits<{ (event: 'patch', value: Partial<SubtitleConfig>): void }>()
const options = ref<SubtitleOptions>()
const error = ref('')
const loading = ref(false)
const pickOpen = ref(false)
const customOpen = ref(false)
const resultFields = [
  { key: 'results', label: '结果列表', defaultPath: '', example: 'data.items' },
  { key: 'title', label: '字幕标题', defaultPath: 'title' },
  { key: 'language', label: '语言', defaultPath: 'language' },
  { key: 'download', label: '下载地址', defaultPath: 'downloadUrl' },
] as const
const optionalFields = [
  { key: 'size', label: '文件大小（字节）', defaultPath: 'sizeBytes' },
  { key: 'page', label: '原网页地址', defaultPath: 'url' },
  { key: 'uploadedAt', label: '上传时间', defaultPath: 'uploadedAt' },
  { key: 'filename', label: '文件名', defaultPath: 'filename' },
] as const
const mappingFields = [...resultFields, ...optionalFields]
const defaultPaths = Object.fromEntries(mappingFields.map(field => [field.key, field.defaultPath]))
const custom = ref({ type: '', name: '', searchUrl: '' })
const fieldPaths = ref<Record<string, string>>({})
const optionalFieldGroup = ref<HTMLDetailsElement>()
const customError = ref('')
const searchUrlError = ref('')
const validatingUrl = ref(false)
const urlExample = 'https://example.com/subtitles?q={number}'
const nativeSites = computed(() => options.value?.moviePilotSiteOptions ?? [])
const selectedNative = computed(() => props.config.subtitle_mp_sites.filter(id =>
  nativeSites.value.some(site => site.id === id),
))
const selectedNames = computed(() => nativeSites.value
  .filter(site => selectedNative.value.includes(site.id))
  .map(site => site.name).join('、'))
const externalTypes = computed(() => options.value?.externalSourceTypes ?? [])
const externalRows = computed(() => props.config.subtitle_external_sources.map(source => ({
  ...source,
  name: source.name || externalTypes.value.find(type => type.id === source.type)?.name || source.type,
  url: source.searchUrl?.match(/^https:\/\/[^/?#]+/)?.[0] || externalTypes.value.find(type => type.id === source.type)?.url,
})))
const configuredTypes = computed(() => new Set(props.config.subtitle_external_sources.map(source => source.type)))

function toggleLanguage(id: string): void {
  const current = props.config.subtitle_languages
  emit('patch', { subtitle_languages: current.includes(id)
    ? current.filter(code => code !== id)
    : [...current, id] })
}

function addSource(type: string): void {
  if (configuredTypes.value.has(type)) return
  emit('patch', { subtitle_external_sources: [...props.config.subtitle_external_sources, { type, enabled: true }] })
}

function enableSource(type: string, enabled: boolean): void {
  emit('patch', {
    subtitle_external_sources: props.config.subtitle_external_sources.map(source =>
      source.type === type ? { ...source, enabled } : source),
  })
}

function removeSource(type: string): void {
  emit('patch', {
    subtitle_external_sources: props.config.subtitle_external_sources.filter(source => source.type !== type),
  })
}

function editCustom(source?: ExternalSubtitleSource): void {
  custom.value = { type: source?.type ?? '', name: source?.name ?? '',
    searchUrl: source?.searchUrl ?? '' }
  fieldPaths.value = source ? { ...defaultPaths } : {}
  customError.value = ''
  searchUrlError.value = ''
  try {
    const saved = JSON.parse(source?.fields?.trim() || '{}')
    for (const field of mappingFields) {
      const path = saved?.[field.key]
      if (typeof path === 'string') fieldPaths.value[field.key] = path
    }
  } catch {
    customError.value = '无法读取已保存的字段映射，请核对后再保存。'
  }
  if (optionalFieldGroup.value) optionalFieldGroup.value.open = false
  customOpen.value = true
}

async function saveCustom(): Promise<void> {
  if (validatingUrl.value || props.disabled) return
  customError.value = ''
  searchUrlError.value = ''
  const name = custom.value.name.trim()
  const existing = custom.value.type
  if (!name || name.length > 80 || (!existing && props.config.subtitle_external_sources.length >= 24)) {
    customError.value = '填写 1 到 80 个字符的名称，最多可配置 24 个外部源。'
    return
  }
  const mapping: Record<string, string> = {}
  for (const field of mappingFields) {
    const path = fieldPaths.value[field.key]?.trim() ?? ''
    if (!path && (field.key === 'title' || field.key === 'language' || field.key === 'download')) {
      continue
    }
    if (path && !/^[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)*$/u.test(path)) {
      if (optionalFieldGroup.value && optionalFields.some(item => item.key === field.key)) {
        optionalFieldGroup.value.open = true
      }
      customError.value = `「${field.label}」的路径格式有误，嵌套字段用点号连接，例如 data.items。`
      return
    }
    if (path !== field.defaultPath) mapping[field.key] = path
  }
  const fields = Object.keys(mapping).length ? JSON.stringify(mapping) : ''
  if (fields.length > 1000) {
    customError.value = '字段映射太长，请缩短字段路径。'
    return
  }
  let searchUrl: string
  validatingUrl.value = true
  try {
    searchUrl = await validateSubtitleSearchUrl(props.api, custom.value.searchUrl)
  } catch (error) {
    searchUrlError.value = errorText(error)
    return
  } finally {
    validatingUrl.value = false
  }
  if (!customOpen.value || props.disabled) return
  const type = existing || 'json-' + Array.from(crypto.getRandomValues(new Uint8Array(8)), byte =>
    byte.toString(16).padStart(2, '0')).join('')
  const enabled = props.config.subtitle_external_sources.find(source => source.type === type)?.enabled ?? true
  const source = { type, enabled, name, searchUrl, fields }
  emit('patch', { subtitle_external_sources: existing
    ? props.config.subtitle_external_sources.map(item => item.type === type ? source : item)
    : [...props.config.subtitle_external_sources, source] })
  customOpen.value = false
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    options.value = await loadSubtitleOptions(props.api)
  } catch (cause) {
    error.value = errorText(cause)
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-4" />
  <v-alert v-if="error" type="error" variant="tonal">
    {{ error }} <v-btn variant="text" @click="load">重试</v-btn>
  </v-alert>
  <template v-if="options">
    <v-card variant="tonal" class="avh-panel">
      <v-card-item>
        <template #prepend><v-icon icon="mdi-translate" color="primary" /></template>
        <v-card-title>偏好语言</v-card-title>
      </v-card-item>
      <v-card-text>
        <div class="avh-languages" role="group" aria-label="偏好语言">
          <button type="button" :aria-pressed="!config.subtitle_languages.length" :disabled="disabled"
            @click="emit('patch', { subtitle_languages: [] })">不限</button>
          <button v-for="language in options.languageOptions" :key="language.id" type="button"
            :aria-pressed="config.subtitle_languages.includes(language.id)" :disabled="disabled"
            @click="toggleLanguage(language.id)">
            <v-icon v-if="config.subtitle_languages.includes(language.id)" icon="mdi-check" size="14" />
            {{ language.name }}
          </button>
        </div>
        <div class="avh-subtitle-note mt-2">可多选。选择「不限」会显示所有支持的语言。</div>
        <v-switch
          :model-value="config.subtitle_auto" :disabled="disabled" color="primary" hide-details
          label="新片下载完成后自动补字幕"
          @update:model-value="emit('patch', { subtitle_auto: !!$event })"
        />
        <div class="avh-subtitle-note">影片入库后，若没有字幕轨、外挂或中字标签，按偏好语言搜索并保存一份同名外挂。已有影片可在「已入库」手动补字幕。</div>
      </v-card-text>
    </v-card>

    <v-card variant="tonal" class="avh-panel">
      <v-card-item>
        <template #prepend><v-icon icon="mdi-web" color="primary" /></template>
        <v-card-title>MoviePilot 字幕站点</v-card-title>
      </v-card-item>
      <v-card-text class="avh-subtitle-sites">
        <div>
          <div>{{ selectedNames || (nativeSites.length ? '未选择站点' : '暂无可用的字幕站点') }}</div>
          <div class="avh-subtitle-note mt-1">沿用 MoviePilot 的登录信息，只搜索已勾选的站点。</div>
        </div>
        <v-btn
          color="primary"
          variant="tonal"
          prepend-icon="mdi-checkbox-multiple-marked-outline"
          :disabled="disabled || (!nativeSites.length && !config.subtitle_mp_sites.length)"
          @click="pickOpen = true"
        >选择站点</v-btn>
      </v-card-text>
    </v-card>
    <SitePickerDialog
      v-model="pickOpen"
      :options="nativeSites"
      :selected="selectedNative"
      hint="勾选要搜索的 MoviePilot 站点。"
      @confirm="emit('patch', { subtitle_mp_sites: $event })"
    />

    <v-card variant="tonal" class="avh-panel">
      <v-card-item>
        <template #prepend><v-icon icon="mdi-radar" color="primary" /></template>
        <v-card-title>外部字幕源</v-card-title>
      </v-card-item>
      <v-card-text v-if="externalRows.length">
        <div class="d-flex flex-column ga-2">
          <div v-for="source in externalRows" :key="source.type" class="external-source">
            <div class="external-source__info">
              <div class="font-weight-medium">{{ source.name }}
                <span class="avh-source-type">{{ source.searchUrl ? 'JSON' : '内置' }}</span>
              </div>
              <div v-if="source.url" class="avh-subtitle-note">{{ source.url }}</div>
            </div>
            <div class="external-source__actions">
              <v-switch
                inset
                :model-value="source.enabled"
                :aria-label="`启用 ${source.name}`"
                :disabled="disabled"
                color="primary"
                density="compact"
                hide-details
                @update:model-value="enableSource(source.type, $event === true)"
              />
              <v-btn
                v-if="source.searchUrl"
                icon="mdi-pencil-outline"
                title="编辑字幕源"
                size="small"
                variant="text"
                :disabled="disabled"
                :aria-label="`编辑 ${source.name}`"
                @click="editCustom(source)"
              />
              <v-btn
                icon="mdi-delete-outline"
                size="small"
                variant="text"
                :disabled="disabled"
                :aria-label="`移除 ${source.name}`"
                title="移除来源"
                @click="removeSource(source.type)"
              />
            </div>
          </div>
        </div>
      </v-card-text>
      <v-card-text v-else>未添加外部字幕源。</v-card-text>
      <v-card-actions class="avh-source-footer">
        <v-menu>
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" color="primary" variant="tonal" prepend-icon="mdi-plus" :slim="false" :disabled="disabled">
              添加字幕源
            </v-btn>
          </template>
          <v-list>
            <v-list-item
              v-for="type in externalTypes"
              :key="type.id"
              :title="type.name"
              :subtitle="configuredTypes.has(type.id) ? '已添加' : undefined"
              :disabled="configuredTypes.has(type.id)"
              @click="addSource(type.id)"
            />
            <v-list-item title="自定义 JSON 接口" @click="editCustom()" />
          </v-list>
        </v-menu>
        <span class="avh-subtitle-note">点击顶部「保存修改」后生效。</span>
      </v-card-actions>
    </v-card>

    <v-dialog v-model="customOpen" :persistent="validatingUrl" max-width="640" scrollable attach="body"
      class="avh-dialog" transition="avh-dialog">
      <v-card>
        <v-card-item>
          <template #prepend><v-icon icon="mdi-code-json" color="primary" /></template>
          <v-card-title>{{ custom.type ? '编辑字幕源' : '添加自定义字幕源' }}</v-card-title>
        </v-card-item>
        <v-divider />
        <v-card-text>
          <v-form id="avh-subtitle-source-form" class="custom-source-form"
            :disabled="validatingUrl || disabled" @submit.prevent="saveCustom">
            <v-text-field v-model="custom.name" label="名称" :mobile-layout="false" variant="outlined" maxlength="80"
              density="comfortable" hide-details />
            <div class="custom-source-form__field">
              <v-text-field v-model="custom.searchUrl" label="搜索接口" :mobile-layout="false" :placeholder="urlExample" variant="outlined"
                density="comfortable" :hide-details="!searchUrlError" :error-messages="searchUrlError"
                aria-describedby="subtitle-source-url-hint" @update:model-value="searchUrlError = ''" />
              <p id="subtitle-source-url-hint" class="custom-source-form__hint text-caption text-medium-emphasis">
                使用公网 HTTPS 接口，用 {number} 代入搜索词。下载地址须与接口同域。
              </p>
            </div>
            <section class="custom-source-form__section" aria-labelledby="subtitle-source-fields-title">
              <div class="custom-source-form__intro">
                <h3 id="subtitle-source-fields-title" class="text-subtitle-2">字段映射</h3>
                <p id="subtitle-source-fields-hint" class="custom-source-form__hint text-caption text-medium-emphasis">
                  嵌套字段用点号连接。结果列表留空时读取顶层数组，其余留空时使用灰色提示中的字段名。
                </p>
              </div>
              <div class="custom-source-form__mapping">
                <v-text-field v-for="field in resultFields" :key="field.key" :mobile-layout="false"
                  v-model="fieldPaths[field.key]" :label="field.label"
                  :placeholder="'example' in field ? field.example : field.defaultPath"
                  variant="outlined" density="comfortable" hide-details persistent-placeholder autocomplete="off"
                  aria-describedby="subtitle-source-fields-hint" />
              </div>
              <details ref="optionalFieldGroup" class="custom-source-form__optional">
                <summary class="text-subtitle-2 custom-source-form__summary">可选字段</summary>
                <div class="custom-source-form__optional-content">
                  <p id="subtitle-source-optional-hint" class="custom-source-form__hint text-caption text-medium-emphasis">
                    灰色文字是字段名示例，留空则不读取该字段。
                  </p>
                  <div class="custom-source-form__mapping">
                    <v-text-field v-for="field in optionalFields" :key="field.key" :mobile-layout="false"
                      v-model="fieldPaths[field.key]" :label="field.label" variant="outlined"
                      :placeholder="field.defaultPath" density="comfortable" hide-details persistent-placeholder
                      autocomplete="off" aria-describedby="subtitle-source-optional-hint" />
                  </div>
                </div>
              </details>
            </section>
            <v-alert v-if="customError" type="error" variant="tonal">{{ customError }}</v-alert>
          </v-form>
        </v-card-text>
        <v-divider />
        <v-card-actions class="justify-end">
          <v-btn variant="text" :disabled="validatingUrl" @click="customOpen = false">取消</v-btn>
          <v-btn type="submit" form="avh-subtitle-source-form" color="primary" variant="flat"
            :disabled="disabled" :loading="validatingUrl">确定</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

  </template>
</template>

<style scoped>
.custom-source-form,
.custom-source-form__field,
.custom-source-form__section,
.custom-source-form__intro,
.custom-source-form__optional-content {
  display: grid;
  min-width: 0;
}

.custom-source-form {
  gap: 16px;
  padding-top: 10px;
}

.custom-source-form__field {
  gap: 8px;
}

.custom-source-form__hint {
  overflow-wrap: anywhere;
}

.custom-source-form__section,
.custom-source-form__optional {
  padding-top: 16px;
  border-top: 1px solid var(--avh-border);
}

.custom-source-form__section,
.custom-source-form__optional-content {
  gap: 14px;
}

.custom-source-form__intro {
  gap: 4px;
}

.custom-source-form__optional-content {
  padding-top: 8px;
}

.custom-source-form__mapping {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));
  gap: 16px;
}

.custom-source-form__summary {
  cursor: pointer;
  min-height: 32px;
  align-content: center;
}

.avh-panel {
  margin-bottom: 12px;
}

.avh-panel .v-btn.v-btn--variant-tonal:not(.v-btn--disabled) {
  color: var(--avh-accent) !important;
  border-radius: var(--avh-radius-md);
  letter-spacing: normal;
}

.avh-panel :deep(.v-card-title) {
  white-space: normal;
}

.avh-languages,
.avh-subtitle-sites,
.avh-source-footer {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 14px;
}

.avh-languages {
  gap: 6px;
}

.avh-languages button {
  padding: 5px 12px;
  font-size: 13px;
  border-radius: 999px;
  border: 1px solid var(--avh-border) !important;
  color: var(--avh-muted);
  transition: border-color var(--avh-feedback), background-color var(--avh-feedback);
}

.avh-languages button:hover,
.avh-languages button[aria-pressed="true"] {
  border-color: var(--avh-border-hover) !important;
}

.avh-languages button[aria-pressed="true"],
.avh-source-type {
  color: var(--avh-accent);
  background: var(--avh-tint) !important;
  font-weight: 600;
}

.avh-languages button:disabled {
  opacity: 0.6;
}

.avh-subtitle-sites > div {
  flex: 1 1 250px;
  overflow-wrap: anywhere;
}

.avh-subtitle-note {
  color: var(--avh-muted);
  font-size: 12px;
  line-height: 1.65;
}

.avh-source-footer {
  padding: 0 16px 16px;
  min-height: 0;
}

.avh-source-type {
  padding: 2px 6px;
  margin-left: 4px;
  font-size: 11px;
  border-radius: var(--avh-radius-sm);
}

.external-source {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--avh-border);
  border-radius: var(--avh-radius-md);
  background: rgb(var(--v-theme-surface));
}

.external-source__info {
  min-width: 0;
  overflow-wrap: anywhere;
}

.external-source__actions {
  display: flex;
  align-items: center;
  flex: 0 0 auto;
  gap: 6px;
}

.external-source__actions :deep(.v-switch) {
  flex: none;
}

@media (max-width: 600px) {
  .avh-languages button {
    min-height: 38px;
  }

  .external-source {
    flex-wrap: wrap;
  }

  .external-source__actions {
    margin-left: auto;
  }

  .avh-source-footer {
    padding-inline: 12px;
  }

  .custom-source-form__mapping {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
