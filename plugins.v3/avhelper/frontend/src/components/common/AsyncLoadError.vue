<script setup lang="ts">
/**
 * 按需拆包组件加载失败的错误态（`definePluginAsync` 的 `errorComponent`）。
 *
 * 复用 `ErrorState.vue` 的告警外观，另加一条「重试」出口：点击后由边界组件重建异步组件
 * 定义并重新调用加载器。宿主的组件缓存不会替我们重试，没有这条出口时三个常驻弹层
 * （详情抽屉 / 顶栏搜索 / 通知抽屉）一次加载失败就在整个页面生命周期内打不开。
 */
import { inject } from 'vue'
import ErrorState from './ErrorState.vue'
import { ASYNC_RETRY_KEY } from '../../composables/asyncRetryKey'

/** Vue 会向 `errorComponent` 传入 `error`；声明成可选，宿主不传时同样渲染。 */
defineProps<{ error?: unknown }>()

const retry = inject<() => void>(ASYNC_RETRY_KEY, () => {})
</script>

<template>
  <ErrorState
    message="组件模块加载失败（可能插件刚完成更新），请点击重试或刷新页面"
    retry-text="重试"
    @retry="retry"
  />
</template>
