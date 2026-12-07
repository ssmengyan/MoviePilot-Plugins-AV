<script setup lang="ts">
/**
 * 演员行 / 演员卡（头像 + 艺名 + 中文名 + 收藏态）。
 *
 * 对应老实现 `views/actors.js` 的**两处同一结构**：
 * 1. `renderActors()` 的「我的演员」卡片 —— 右上角「已订阅」徽标（仅已开启新片订阅的演员）、
 *    点击进作品史；
 * 2. `openActorPicker()` 的「从演员榜挑选」卡片 —— 无徽标、点击就地加收藏，
 *    已收藏的换成 `<span class="tag on">✓ 已收藏</span>`。
 *
 * DOM/文案对照（老实现）：
 * ```
 * <div class="actor">
 *   <div class="star">⭐</div>
 *   <div class="av"><img …><div class="noimg">名字</div></div>
 *   <div class="nm">{name}</div><div class="zh">{zh}</div>
 *   <div style="margin-top:6px"><span class="tag">➕ 收藏</span></div>   <!-- 仅挑选态 -->
 * </div>
 * ```
 * 差异：老实现用 `data-n`/`data-av`/`data-zh` + 事件委托，Vue 里改成 props + emit，
 * 行为（点卡片 = 打开作品史 / 加收藏）不变。星标仍由 `favorited` 驱动，供搜索结果这类
 * "从别处看演员"的调用点标出已收藏；收藏网格不传 `favorited`（那里每张卡都是已收藏，
 * 星标不携带信息），改由 `subscribed` 驱动右上角的「已订阅」徽标。
 * 挑选弹窗的 `✓ 已收藏` 标签维持原样。
 *
 * 三个互不顶替的显示项（老实现的 `/ zh` 斜杠后缀已取消）：
 * 主位 = `zh || name`；辅位 = 仅当 `zh` 非空且与原名不同时另画一行原名（同名为空串）；
 * 附加行 = 备注（有才画），**永不占用主位**。
 */
import { computed } from 'vue'
import { accessibleLabel } from '../../composables/a11y'
import { splitActorName } from '../../composables/actorName'
import Thumb from './Thumb.vue'

const props = withDefaults(
  defineProps<{
    /** 艺名（后端 `name`）。 */
    name: string
    /** 中文名（后端 `zh`，可能为空）。 */
    zh?: string
    /**
     * 自定义备注（后端 `/aliases` 的 `{演员原名: 备注}` 查出来的，不是后端字段）。
     * 非空时在卡片下方**独立另起一行**显示（比辅位更小更浅）；**永不占用主位**。
     */
    alias?: string
    /** 头像地址（后端 `avatar`，通常是插件图片代理地址）。 */
    avatar?: string
    /** 本插件实例 id（传给 Thumb 拼图片代理）。 */
    pluginId?: string
    /** 已收藏：非挑选态下显示右上角 `⭐`（收藏网格不传它）；挑选态换成「✓ 已收藏」标签。 */
    favorited?: boolean
    /**
     * 已开启新片订阅：收藏卡右上角显示「已订阅」徽标。
     * 只作用于非挑选态的卡片；挑选态维持 `favorited` 的标签口径。
     */
    subscribed?: boolean
    /** 挑选态（演员榜弹窗：可点「➕ 收藏」）；否则是「我的演员」卡片。 */
    picker?: boolean
    /** 就地加收藏正在飞（挑选态：禁用并转圈）。 */
    adding?: boolean
  }>(),
  {
    zh: '',
    alias: '',
    avatar: '',
    pluginId: '',
    favorited: false,
    subscribed: false,
    picker: false,
    adding: false,
  },
)

const emit = defineEmits<{
  /** 点卡片：`picker` 时是"加入收藏"，否则是"打开作品史"。 */
  (event: 'select', name: string): void
  /** 挑选态点「➕ 收藏」（与 select 同一个动作，分开是为了后续想加二次确认时不改调用点）。 */
  (event: 'add', name: string): void
}>()

/**
 * 主位与辅位名称：判据在 `composables/actorName.ts`（与详情抽屉、演员档案同一份）。
 * 辅位为空串时容器仍保留占位（见 `.avh-actor__zh` 的 `min-height` 与 `line-height`），
 * 使同一行的卡片高度严格一致。
 */
const names = computed(() => splitActorName(props.name, props.zh))

/** 可访问名：演员主名 + （收藏页/挑选页的不同动作）。 */
const actorLabel = computed(() =>
  accessibleLabel(props.picker ? '收藏演员' : '查看演员作品', names.value.primary),
)

function onSelect(): void {
  if (props.picker && props.favorited) return
  if (props.picker) {
    emit('add', props.name)
    return
  }
  emit('select', props.name)
}
</script>

<template>
  <div
    class="avh-actor"
    :class="{ 'avh-actor--picker': picker, 'avh-actor--faved': picker && favorited }"
    :title="name"
    role="button"
    tabindex="0"
    :aria-label="actorLabel"
    :aria-disabled="picker && favorited ? 'true' : undefined"
    @click="onSelect"
    @keydown.enter.prevent="onSelect"
    @keydown.space.prevent="onSelect"
  >
    <div v-if="!picker && favorited" class="avh-actor__star">⭐</div>
    <div v-if="!picker && subscribed" class="avh-actor__sub">已订阅</div>
    <Thumb
      class="avh-actor__av"
      variant="av"
      :src="avatar"
      :alt="name"
      :plugin-id="pluginId"
    />
    <!-- 主位（大字）：有中文名就上中文名，没有才退回原名 —— 备注永远进不来 -->
    <div class="avh-actor__nm">{{ names.primary }}</div>
    <!-- 辅位（小字）：中文名与原名不同才另画一行；同名时为空串，容器常驻以保持卡片等高 -->
    <div class="avh-actor__zh">{{ names.secondary }}</div>
    <!-- 附加行：备注独立成行（更小更浅），有才画 —— 空行会把没备注的卡片撑高，网格里两种卡片就对不齐了 -->
    <div v-if="alias" class="avh-actor__alias">{{ alias }}</div>
    <div v-if="picker" class="avh-actor__tag">
      <span class="avh-tag" :class="favorited ? 'avh-tag--on' : ''">
        {{ favorited ? '✓ 已收藏' : '➕ 收藏' }}
      </span>
    </div>
  </div>
</template>

<style scoped>
/* 对齐 `app.css` 的 `.actor`（网格由父级 `.actors` 提供，这里只画卡片本身） */
.avh-actor {
  position: relative;
  padding: 12px 10px;
  text-align: center;
  cursor: pointer;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 10px;
  background: rgb(var(--v-theme-surface));
  transition: 0.15s;
}

.avh-actor:hover {
  border-color: rgb(var(--v-theme-secondary));
  transform: translateY(-2px);
}

/* 已收藏星标：只在"从别处看演员"的调用点画（搜索结果里标出已收藏），
   收藏网格不传 `favorited`，因此那里只有「已订阅」徽标 */
.avh-actor__star {
  position: absolute;
  right: 8px;
  top: 8px;
  font-size: 14px;
}

/* 「已订阅」徽标：只给已开启新片订阅的演员，贴在卡片右上角（收藏网格不再画星标） */
.avh-actor__sub {
  position: absolute;
  right: 8px;
  top: 8px;
  padding: 1px 6px;
  font-size: 10px;
  font-weight: 500;
  line-height: 1.6;
  color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.14);
  border: 1px solid rgba(var(--v-theme-primary), 0.45);
  border-radius: var(--avh-radius-sm);
}

.avh-actor__av {
  width: 76px;
  height: 76px;
  margin: 0 auto 8px;
  border-radius: 50%;
  overflow: hidden;
  border: 2px solid rgba(var(--v-theme-on-surface), 0.12);
}

.avh-actor__nm {
  font-size: 13px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.avh-actor__zh {
  min-height: 16px;
  line-height: 16px;
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

/* 备注：与 `zh` 同一档字号/颜色（用户要求「浅色、小字体」），长备注按卡片宽度截断 */
.avh-actor__alias {
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.5);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.avh-actor__tag {
  margin-top: 6px;
}

/* `.tag` / `.tag.on` 的等价样式（老 `app.css` 同名规则） */
.avh-tag {
  display: inline-block;
  margin-right: 4px;
  padding: 1px 6px;
  font-size: 10.5px;
  border-radius: 4px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.avh-tag--on {
  border-color: rgba(var(--v-theme-success), 0.45);
  background: rgba(var(--v-theme-success), 0.18);
  color: rgb(var(--v-theme-on-surface));
}

/* 已收藏的挑选卡：不再有可点感（老实现 `cursor:default` + 解绑 onclick） */
.avh-actor--faved {
  cursor: default;
}

.avh-actor--faved:hover {
  transform: none;
  border-color: rgba(var(--v-theme-on-surface), 0.12);
}

.avh-actor--picker {
  cursor: pointer;
}
</style>
