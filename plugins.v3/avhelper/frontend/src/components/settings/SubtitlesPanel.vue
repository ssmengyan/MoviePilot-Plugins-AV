<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import SitePickerDialog from './SitePickerDialog.vue'
import type { HostConfigDraft } from '../../composables/settingsModel'
import { loadSubtitleOptions, validateSubtitleSearchUrl, type ExternalSubtitleSource, type SubtitleOptions } from '../../composables/subtitleOptions'
import { errorText, type PluginApi } from '../../composables/usePluginApi'

type SubtitleConfig = Pick<HostConfigDraft, 'subtitle_mp_sites' | 'subtitle_external_sources' | 'subtitle_languages'>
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
    <v-card variant="outlined" class="mb-4">
      <v-card-title>
        <v-icon icon="mdi-web" color="primary" class="me-2" />
        MoviePilot 字幕站点
      </v-card-title>
      <v-card-text class="d-flex align-center justify-space-between flex-wrap ga-2">
        <span>{{ selectedNames || (nativeSites.length ? '未选择站点' : 'MoviePilot 暂无可用的字幕站点。') }}</span>
        <v-btn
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

    <v-card variant="outlined" class="mb-4">
      <v-card-title>
        <v-icon icon="mdi-power-cycle" color="primary" class="me-2" />
        外部字幕源
      </v-card-title>
      <v-card-text v-if="externalRows.length">
        <div class="d-flex flex-column ga-2">
          <div v-for="source in externalRows" :key="source.type" class="external-source">
            <div class="external-source__info">
              <div class="font-weight-medium">{{ source.name }}</div>
              <div v-if="source.url" class="text-caption text-medium-emphasis">{{ source.url }}</div>
            </div>
            <div class="external-source__actions">
              <v-switch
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
      <v-card-actions>
        <v-menu>
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="tonal" prepend-icon="mdi-plus" :slim="false" :disabled="disabled">
              添加源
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
      </v-card-actions>
    </v-card>

    <v-dialog v-model="customOpen" :persistent="validatingUrl" max-width="640" scrollable attach="body">
      <v-form :disabled="validatingUrl || disabled" @submit.prevent="saveCustom">
        <v-card :title="custom.type ? '编辑字幕源' : '添加自定义字幕源'">
          <v-card-text class="custom-source-form">
            <v-text-field v-model="custom.name" label="名称" variant="outlined" maxlength="80"
              density="comfortable" hide-details />
            <div class="custom-source-form__field">
              <v-text-field v-model="custom.searchUrl" label="搜索接口" :placeholder="urlExample" variant="outlined"
                density="comfortable" :hide-details="!searchUrlError" :error-messages="searchUrlError"
                aria-describedby="subtitle-source-url-hint" @update:model-value="searchUrlError = ''" />
              <p id="subtitle-source-url-hint" class="custom-source-form__hint text-caption text-medium-emphasis">
                用 {number} 代入搜索词。接口返回 JSON，下载地址与接口同域。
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
                <v-text-field v-for="field in resultFields" :key="field.key"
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
                    <v-text-field v-for="field in optionalFields" :key="field.key"
                      v-model="fieldPaths[field.key]" :label="field.label" variant="outlined"
                      :placeholder="field.defaultPath" density="comfortable" hide-details persistent-placeholder
                      autocomplete="off" aria-describedby="subtitle-source-optional-hint" />
                  </div>
                </div>
              </details>
            </section>
            <v-alert v-if="customError" type="error" variant="tonal">{{ customError }}</v-alert>
          </v-card-text>
          <v-card-actions class="justify-end">
            <v-btn variant="text" :disabled="validatingUrl" @click="customOpen = false">取消</v-btn>
            <v-btn type="submit" color="primary" variant="flat" :disabled="disabled" :loading="validatingUrl">确定</v-btn>
          </v-card-actions>
        </v-card>
      </v-form>
    </v-dialog>

    <v-card variant="outlined">
      <v-card-title>偏好语言</v-card-title>
      <v-card-text>
        <v-select
          :model-value="config.subtitle_languages"
          :items="options.languageOptions"
          item-title="name"
          item-value="id"
          label="字幕语言"
          :disabled="disabled"
          multiple
          chips
          closable-chips
          variant="outlined"
          density="compact"
          hint="搜索只显示所选语言。清空后显示全部支持的语言。"
          persistent-hint
          @update:model-value="(value: string[]) => emit('patch', { subtitle_languages: value })"
        />
      </v-card-text>
    </v-card>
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
}

.custom-source-form__field {
  gap: 8px;
}

.custom-source-form__hint {
  padding-inline: 16px;
}

.custom-source-form__section,
.custom-source-form__optional {
  padding-top: 16px;
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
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

.external-source {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
}

.external-source__info {
  min-width: 0;
  overflow-wrap: anywhere;
}

.external-source__actions {
  display: flex;
  align-items: center;
  flex: 0 0 auto;
  gap: 16px;
}
</style>
