<script setup lang="ts">
/**
 * 设置台 · 媒体库。
 *
 * Emby 地址 / API 密钥：**两栏都空 = 复用 MoviePilot「设置 → 媒体服务器」**里配置的 Emby
 * （后端 `__init__.py` 的 `_emby()` 就是这个回退逻辑）。数据归属：宿主配置，
 * 点「保存修改」时走 `emit('save', config)`，宿主负责 `PUT plugin/<id>`。
 *
 * 这一栏的值会随宿主配置保存，插件用它来判断番号是否已入库（打「已入库」标记）。
 */
import { ref } from 'vue'
import type { HostConfigDraft } from '../../composables/settingsModel'

const props = defineProps<{
  config: HostConfigDraft
  /** 跨栏校验提示（两栏只填一半）。 */
  validation: string
}>()

const emit = defineEmits<{
  (event: 'patch', patch: Partial<HostConfigDraft>): void
}>()

const showKey = ref(false)

function patch<K extends keyof HostConfigDraft>(key: K, value: HostConfigDraft[K]): void {
  emit('patch', { [key]: value } as Partial<HostConfigDraft>)
}

/** 三态判定：两栏都空 = 复用宿主配置；只填一栏 = 半填，界面出警告条。 */
function mode(): 'reuse' | 'own' | 'half' {
  const host = (props.config.emby_host || '').trim()
  const key = (props.config.emby_apikey || '').trim()
  if (!host && !key) return 'reuse'
  if (host && key) return 'own'
  return 'half'
}
</script>

<template>
  <v-card variant="tonal" class="avh-panel">
    <v-card-item>
      <template #prepend>
        <v-icon icon="mdi-server" color="primary" />
      </template>
      <v-card-title>媒体库</v-card-title>
    </v-card-item>

    <v-card-text>
      <v-alert
        v-if="mode() === 'half'"
        type="warning"
        variant="tonal"
        density="compact"
        class="text-caption mb-4"
      >
        {{ props.validation || 'Emby 地址与 API 密钥需要一起填写，只填一项会继续使用 MoviePilot 的媒体服务器。' }}
      </v-alert>

      <v-text-field
        :model-value="props.config.emby_host"
        label="Emby 地址"
        placeholder="留空复用 MoviePilot 媒体服务器"
        variant="outlined"
        density="comfortable"
        clearable
        class="mb-4"
        @update:model-value="(value: any) => patch('emby_host', value ?? '')"
      />

      <v-text-field
        :model-value="props.config.emby_apikey"
        :type="showKey ? 'text' : 'password'"
        label="Emby API 密钥"
        placeholder="留空复用 MoviePilot 媒体服务器"
        variant="outlined"
        density="comfortable"
        clearable
        :append-inner-icon="showKey ? 'mdi-eye-off' : 'mdi-eye'"
        @click:append-inner="showKey = !showKey"
        @update:model-value="(value: any) => patch('emby_apikey', value ?? '')"
      />
    </v-card-text>
  </v-card>
</template>

<style scoped>
.avh-panel {
  margin-bottom: 12px;
}
</style>
