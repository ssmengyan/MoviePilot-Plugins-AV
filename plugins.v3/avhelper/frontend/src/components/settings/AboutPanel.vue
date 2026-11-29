<script setup lang="ts">
/**
 * 设置台 · 关于。静态信息 + 只读接口：版本号取 `plugin/page/<id>` 的 `plugin_version`，
 * 拿不到就显示 `—`（不编造）。数据根与 javdb 二进制路径取自宿主配置草稿，
 * 用户填了值就显示实际生效的那份，留空则标注默认容器路径。
 *
 * ⚠️ `props` 必须从 `defineProps()` 接出来才能在模板里用：不接的话模板里的
 * `props.xxx` 会被编译成 `_ctx.props.xxx`，而 setup 状态上没有 `props` 这个键，
 * 运行时直接 `Cannot read properties of undefined`（实测踩过）。
 */
import { computed } from 'vue'
import type { HostConfigDraft } from '../../composables/settingsModel'

const props = withDefaults(
  defineProps<{
    /** `plugin/page/<id>` 里的 `plugin_version`；空串 = 没取到。 */
    version: string
    /** 宿主传进来的插件实例 id（分身时是分身 id）。 */
    pluginId: string
    /** 分身共享的源插件 id；普通插件为空。 */
    sourcePluginId: string
    /** 宿主配置草稿（本栏只读 `data_root` 与 `javdb_bin`）。 */
    config?: HostConfigDraft | null
  }>(),
  { config: null },
)

const DASH = '—'

/** 后端 `paths.py` 的默认值：`data_root` 留空时用 `<PLUGIN_DATA_PATH>/AVHelper`。 */
const DEFAULT_DATA_ROOT = '/config/plugins/AVHelper'

/** 实际生效的数据根；`fallback` = 用户没填、走的是默认值。 */
const dataRoot = computed(() => {
  const text = String(props.config?.data_root || '').trim()
  return { value: text || DEFAULT_DATA_ROOT, fallback: !text }
})

/** 实际生效的 javdb 二进制路径；留空时是「数据根下自动下载 / 自动查找」那一份。 */
const javdbBin = computed(() => {
  const text = String(props.config?.javdb_bin || '').trim()
  return { value: text || `${dataRoot.value.value}/bin/javdb`, fallback: !text }
})
</script>

<template>
  <v-card variant="tonal" class="avh-panel">
    <v-card-item>
      <template #prepend>
        <v-icon icon="mdi-information-outline" color="primary" />
      </template>
      <v-card-title>关于</v-card-title>
      <v-card-subtitle>AVHelper · Vue 联邦渲染模式</v-card-subtitle>
    </v-card-item>

    <v-card-text>
      <v-list density="compact" class="pa-0">
        <v-list-item class="px-0">
          <v-list-item-title class="text-body-2">版本号</v-list-item-title>
          <template #append>
            <span class="text-body-2 font-weight-medium">{{ props.version || DASH }}</span>
          </template>
        </v-list-item>
        <v-list-item class="px-0">
          <v-list-item-title class="text-body-2">插件 ID</v-list-item-title>
          <template #append>
            <span class="text-body-2 font-weight-medium">{{ props.pluginId || DASH }}</span>
          </template>
        </v-list-item>
        <v-list-item v-if="props.sourcePluginId" class="px-0">
          <v-list-item-title class="text-body-2">源插件 ID（分身）</v-list-item-title>
          <template #append>
            <span class="text-body-2">{{ props.sourcePluginId }}</span>
          </template>
        </v-list-item>
        <v-list-item class="px-0">
          <v-list-item-title class="text-body-2">数据根</v-list-item-title>
          <template #append>
            <span class="text-body-2">
              <code>{{ dataRoot.value }}</code>
              <span v-if="dataRoot.fallback" class="text-caption text-medium-emphasis">（默认）</span>
            </span>
          </template>
        </v-list-item>
        <v-list-item class="px-0">
          <v-list-item-title class="text-body-2">javdb 二进制</v-list-item-title>
          <template #append>
            <span class="text-body-2">
              <code>{{ javdbBin.value }}</code>
              <span v-if="javdbBin.fallback" class="text-caption text-medium-emphasis">（自动下载 / 自动查找）</span>
            </span>
          </template>
        </v-list-item>
      </v-list>

      <v-divider class="my-3" />

      <p class="text-caption text-medium-emphasis mb-2">
        数据根里 SQLite 落在 <code>{{ dataRoot.value }}/meta/avhelper.db</code>，
        图片与 JSON 缓存同根。
      </p>
      <p class="text-caption text-medium-emphasis mb-0">
        版本号来自 <code>plugin/page/&lt;id&gt;</code> 的 <code>plugin_version</code>，取不到显示 <code>—</code>。
      </p>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.avh-panel {
  margin-bottom: 12px;
}
</style>
