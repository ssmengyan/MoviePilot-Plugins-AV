<script setup lang="ts">
/**
 * 海报网格骨架屏（P2-3）。
 *
 * 用途：发现榜单、演员作品史、已入库番号三处在首屏加载期间显示占位卡，
 * 使加载态与数据到位后的网格保持同一列宽与同一行高，避免由一行文字直接跳变为整屏网格。
 *
 * 尺寸口径：
 * - 列宽和间距跟随海报墙的主题变量，演员作品史单独传入 216px；
 * - 封面占位盒使用 `aspect-ratio: 377 / 538`，与 `NumCard` 的封套展开图裁切比例同值；
 * - 文字区预留正文高度，PT 广场通过变量额外预留操作行。
 *
 * 颜色全部由 `--v-theme-*` 派生；脉冲动画只改变透明度，不触发重排。
 */
const props = withDefaults(
  defineProps<{
    /** 占位卡数量（默认 12，与真实网格首屏两到三行的数量相当）。 */
    count?: number
    /** 网格列的最小宽度（px），与调用方真实网格的 `minmax()` 保持一致。 */
    minWidth?: number
  }>(),
  { count: 12 },
)
</script>

<template>
  <div
    class="avh-poster-skeleton"
    :style="props.minWidth ? { '--avh-poster-min': props.minWidth + 'px' } : undefined"
    role="status"
    aria-live="polite"
    aria-label="正在加载海报"
  >
    <div v-for="index in props.count" :key="index" class="avh-poster-skeleton__card">
      <div class="avh-poster-skeleton__cover" />
      <div class="avh-poster-skeleton__meta">
        <div class="avh-poster-skeleton__line avh-poster-skeleton__line--title" />
        <div class="avh-poster-skeleton__line" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.avh-poster-skeleton {
  display: grid;
  gap: var(--avh-grid-gap);
  grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--avh-poster-min)), 1fr));
}

.avh-poster-skeleton__card {
  overflow: hidden;
  border: 1px solid var(--avh-border);
  border-radius: var(--avh-radius-md);
  background: rgb(var(--v-theme-surface));
}

.avh-poster-skeleton__cover {
  aspect-ratio: 377 / 538;
  background: rgba(var(--v-theme-on-surface), 0.08);
  animation: avh-skeleton-pulse 2s ease-in-out infinite;
}

.avh-poster-skeleton__meta {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 10px;
  min-height: var(--avh-card-meta);
}

.avh-poster-skeleton__line {
  height: 10px;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  animation: avh-skeleton-pulse 2s ease-in-out infinite;
}

.avh-poster-skeleton__line--title {
  width: 62%;
  height: 12px;
}

/* 柔和脉冲：透明度 0.35 ↔ 0.7，周期 2s，无限循环 */
@keyframes avh-skeleton-pulse {
  0%,
  100% {
    opacity: 0.35;
  }

  50% {
    opacity: 0.7;
  }
}

/* 用户请求减少动效时保留静态占位，停止脉冲 */
@media (prefers-reduced-motion: reduce) {
  .avh-poster-skeleton__cover,
  .avh-poster-skeleton__line {
    opacity: 0.5;
    animation: none;
  }
}
</style>
