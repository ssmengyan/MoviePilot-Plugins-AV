<script setup lang="ts">
/**
 * 设置台 · 常规。
 *
 * 切到 `vue` 渲染模式后宿主不再画 `get_form()` 那套 JSON 配置表单，
 * `enabled` / `proxy` / `javdb_bin` / `data_root` 只能在设置台里改 —— 这一栏是它们唯一的入口。
 * 数据归属：宿主配置，点「保存修改」时走 `emit('save', config)`。
 */
import { computed, onMounted } from 'vue'
import { createJavdbAuthChecker } from '../../composables/javdbAuth'
import { epochSecondsToMs, formatMoment, type HostConfigDraft } from '../../composables/settingsModel'
import { hostToast, type PluginApi } from '../../composables/usePluginApi'

const props = withDefaults(
  defineProps<{
    config: HostConfigDraft
    enabledKnown: boolean
    api?: PluginApi | null
    toast?: unknown
  }>(),
  { api: null },
)

const emit = defineEmits<{
  /** 打补丁到宿主配置草稿（只传改动的字段）。 */
  (event: 'patch', patch: Partial<HostConfigDraft>): void
}>()

const t = hostToast(props.toast as any)
const { checking: authChecking, state: authState, check: checkAuth } = createJavdbAuthChecker(
  () => props.api,
  t,
)

/**
 * 登录态 chip 的颜色：Vuetify 只认主题色名，`default` 不是合法值（会渲染成未定义配色），
 * 未检测时不传 color，由组件自己的默认外观兜底。
 */
const authChipColor = computed(() => {
  if (authState.value.status === 'valid') return 'success'
  if (authState.value.status === 'error') return 'error'
  if (authState.value.status === 'invalid' || authState.value.status === 'unavailable') return 'warning'
  return undefined
})

const authChipText = computed(() => {
  switch (authState.value.status) {
    case 'valid':
      return '已登录'
    case 'invalid':
      return '未登录 / 已失效'
    case 'unavailable':
      return '未就绪'
    case 'error':
      return '检测失败'
    default:
      return '未检测'
  }
})

const authTimeText = computed(() => {
  const ms = epochSecondsToMs(authState.value.checkedAt)
  return ms ? formatMoment(ms) : ''
})

onMounted(() => {
  if (props.api && typeof props.api.get === 'function') {
    void checkAuth(false)
  }
})

function patch<K extends keyof HostConfigDraft>(key: K, value: HostConfigDraft[K]): void {
  emit('patch', { [key]: value } as Partial<HostConfigDraft>)
}
</script>

<template>
  <v-card variant="tonal" class="avh-panel">
    <v-card-item>
      <template #prepend>
        <v-icon icon="mdi-cog-outline" color="primary" />
      </template>
      <v-card-title>常规</v-card-title>
      <v-card-subtitle>插件开关、代理与路径 · 属于宿主插件配置</v-card-subtitle>
    </v-card-item>

    <v-card-text>
      <v-switch
        :model-value="props.config.enabled"
        color="primary"
        hide-details
        inset
        label="启用插件"
        class="mb-2"
        @update:model-value="(value: any) => patch('enabled', value === true)"
      />
      <p v-if="!props.enabledKnown" class="text-caption text-medium-emphasis mb-4">
        拿不到当前开关状态（<code>/bootstrap</code> 未返回 <code>enabled</code>），保存前请确认。
      </p>
      <p class="text-caption text-medium-emphasis mb-4">
        关闭后定时与手动订阅检查均不执行，界面仍可正常浏览。
      </p>

      <v-text-field
        :model-value="props.config.proxy"
        label="javdb 代理地址"
        placeholder="http://host:port"
        hint="javdb 子进程与站点请求走这个代理；站点自己开了代理时按站点配置走。留空 = 直连。"
        persistent-hint
        variant="outlined"
        density="comfortable"
        clearable
        class="mb-4"
        @update:model-value="(value: any) => patch('proxy', value ?? '')"
      />

      <v-text-field
        :model-value="props.config.javdb_bin"
        label="javdb 路径"
        placeholder="留空 = 自动下载 / 自动查找"
        hint="发现层依赖 javdb-cli 单文件二进制。留空时插件启动后自动下一份到数据目录；网络不通就手工放一份再填这里。"
        persistent-hint
        variant="outlined"
        density="comfortable"
        clearable
        class="mb-4"
        @update:model-value="(value: any) => patch('javdb_bin', value ?? '')"
      />

      <v-text-field
        :model-value="props.config.data_root"
        label="数据目录"
        placeholder="留空 = MP 插件数据目录（/config/plugins/AVHelper）"
        hint="SQLite 台账、JSON 缓存与图片缓存同根。改这里等于换一套数据，旧数据不会自动搬过去。"
        persistent-hint
        variant="outlined"
        density="comfortable"
        clearable
        @update:model-value="(value: any) => patch('data_root', value ?? '')"
      />

      <v-divider class="my-4" />

      <div class="avh-auth">
        <div class="avh-auth__main">
          <div class="avh-auth__head">
            <span class="text-subtitle-2">JavDB 登录态</span>
            <v-chip :color="authChipColor" variant="tonal" size="x-small" label>
              {{ authChipText }}
            </v-chip>
            <span v-if="authTimeText" class="text-caption text-medium-emphasis">
              检测于 {{ authTimeText }}
            </span>
          </div>
          <div class="text-caption text-medium-emphasis mt-1">
            {{ authState.message }}
          </div>
        </div>
        <v-btn
          variant="outlined"
          size="small"
          prepend-icon="mdi-shield-check-outline"
          :loading="authChecking"
          @click="checkAuth(true)"
        >检测登录态</v-btn>
      </div>

      <v-alert
        v-if="authState.status === 'invalid'"
        type="warning"
        variant="tonal"
        density="compact"
        class="text-caption mt-3"
      >
        JavDB 登录态已失效，榜单、搜索与选种会返回鉴权错误。请在容器内执行
        <code>javdb auth login</code> 完成登录后再点击「检测登录态」。
        <div v-if="authState.detail" class="mt-1 text-medium-emphasis">{{ authState.detail }}</div>
      </v-alert>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.avh-panel {
  margin-bottom: 12px;
}

.avh-auth {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.avh-auth__main {
  flex: 1 1 260px;
  min-width: 0;
}

.avh-auth__head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
</style>
