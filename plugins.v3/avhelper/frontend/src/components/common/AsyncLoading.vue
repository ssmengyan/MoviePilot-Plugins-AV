<script setup lang="ts">
/**
 * 按需拆包组件的加载占位（`definePluginAsync` 的 `loadingComponent`）。
 *
 * 只在分包首次拉取超过 `delay`（150ms）时出现：网络快时不会闪一下；慢时用户至少看到
 * 转圈与「正在加载」，而不是一块空白。
 */
withDefaults(defineProps<{ text?: string }>(), { text: '正在加载…' })
</script>

<template>
  <div class="avh-async-loading" role="status" aria-live="polite">
    <v-progress-circular indeterminate size="24" color="primary" />
    <span class="avh-async-loading__text">{{ text }}</span>
  </div>
</template>

<style scoped>
.avh-async-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 28px 16px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.6);
}
</style>
