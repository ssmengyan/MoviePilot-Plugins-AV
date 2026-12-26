<script setup lang="ts">
/**
 * 顶栏搜索结果（老实现 `ui/views/search.js` 的 `doSearch` + `ui/index.html` 的 `#qInput`/`#qBtn`）。
 *
 * 老实现把结果开在一个 `wide` 弹窗里（`openModal('搜索「kw」', …, '<button class="danger">关闭</button>')`
 * + `$('#modal').classList.add('wide')`），这里等价地用一个 `v-dialog`（`max-width="920"` ≈ 老 `.modal.wide`）：
 *
 * | 老实现 | 这里 |
 * | --- | --- |
 * | 弹窗标题先 `搜索「kw」`，结果回来后改成 `搜索「kw」 · n 部影片` / `… · n 部影片 / m 位演员` | 同一句话、同一个出现时机（标题由 `title` 计算属性驱动） |
 * | 正文加载态 `loadingHtml('正在搜索…')` | 同一个 `.avh-search__loading`、同一句文案 |
 * | 失败 `errHtml(r.message \|\| '搜索失败，请稍后重试', 'id="sRetry"')` + 那颗「重试」重跑 `doSearch(kw)` | `ErrorState` 同一句文案 + `@retry` 重跑同一次搜索 |
 * | 演员区：`<div class="hint">演员</div>` + `.actors` 网格（头像 + 艺名 + 中文名），点一下 `closeAll(); openActor(name)` | 同一句话、同一个网格（`common/ActorRow.vue`，`:favorited` 与 `:alias` 由 `store` 派生），点一下 `emit('openActor')` |
 * | 影片区：`<div class="hint">影片</div>` + `.searchrow`（`mini` 封面、番号、`演员 · 日期 · 🧲 n` + 中字/破解/已入库 tag、标题截断 60 字、右侧「查看 ›」） | 同一字段、同一顺序、同一句「查看 ›」；点一下 `closeAll(); openMovie(num, id)` → `emit('openMovie')` |
 * | 没有影片时的兜底 `<div class="hint">没有匹配的影片</div>` | 同一句 |
 * | `preload(movies.map(x => x.thumb))`：把结果封面预热一遍 | 同（`new Image()` 预取，失败静默） |
 *
 * **图片纪律**：结果封面走 `common/Thumb.vue`（`referrerpolicy="no-referrer"` + 直连失败回落 `/img`），
 * 与老实现 `imgTag()` 的同一条链；老实现用的是 `mv.thumb`（列表缩略图），这里也用 `thumb`，
 * 不换 `cover`（详情页那张大图）。
 */
import { computed, ref, watch } from 'vue'
import ActorRow from '../common/ActorRow.vue'
import EmptyState from '../common/EmptyState.vue'
import ErrorState from '../common/ErrorState.vue'
import Thumb from '../common/Thumb.vue'
import { errorText, type PluginApi } from '../../composables/usePluginApi'
import type { FavActor } from '../../composables/storeTypes'
import type { PluginStore } from '../../composables/usePluginStore'
import { seenBadge, type SeenInfo } from '../../composables/filmMemory'
import { seedFromCard, type OpenMoviePayload } from '../../composables/detailSeed'
import { createSearchSession, normalizeSearchPayload } from '../../composables/searchSession'

const props = withDefaults(
  defineProps<{
    suspended?: boolean
    /** 弹窗是否打开（壳控制；老实现是 `$('#modal').classList.add('on')`）。 */
    open?: boolean
    /** 搜索关键词（props 声明式传入，适配 defineAsyncComponent 延迟挂载）。 */
    keyword?: string
    /** 搜索序号：同词重复搜索时由壳递增，配合 watch immediate 触发请求。 */
    searchNonce?: number
    /** 本插件实例 id：给 `Thumb` 拼图片代理地址用。 */
    pluginId?: string
    /** 宿主请求器：`GET plugin/search?keyword=` 走它。 */
    api?: PluginApi | null
    /** 数据台单一数据源：演员区的收藏态与备注从它读取（壳传入；缺失时按未收藏处理）。 */
    store?: PluginStore
  }>(),
  { open: false, keyword: '', searchNonce: 0, pluginId: '', api: null },
)

const emit = defineEmits<{
  /** 请求关闭弹窗。 */
  (event: 'close'): void
  /** 点影片行：`closeAll(); openMovie(number, id)` —— 由壳开详情抽屉。 */
  (event: 'openMovie', payload: OpenMoviePayload): void
  /** 点演员卡：`closeAll(); openActor(name)` —— 由壳切到「我的演员」栏。 */
  (event: 'openActor', name: string): void
}>()

/** 结果里的影片（后端 `api_search` 的 `movies[]`，即 `_movie()` 的形状）。 */
interface SearchMovie {
  number?: string
  id?: string
  title?: string
  /** 列表缩略图（老实现用它，不是 `cover`）。 */
  thumb?: string
  actor?: string
  date?: string
  /** 磁力条数（0 也照画 `🧲 0`）。 */
  magnets?: number
  cnsub?: boolean
  uncensored?: boolean
  /** 已入库（Emby 命中）。 */
  lib?: unknown
  /** 台账里已完成下载（文件可能已删）；老载荷只有这两个布尔。 */
  downloaded?: boolean
  downloading?: boolean
  /** 影片记忆投影（影片记忆 §5.2）：标签文案与悬停提示由 `filmMemory.seenBadge()` 给。 */
  seen?: SeenInfo | null
}

/** 请求失败 → 一句人话（老 `apiGet` 的两种文案）。 */
function describeError(err: unknown): string {
  const status = Number((err as any)?.response?.status || (err as any)?.status || 0)
  if (status) return `请求失败（HTTP ${status}）`
  return errorText(err)
}

/** 结果行的状态标签（`!lib` 才有）：`{text, tone, tooltip}`，兼容老载荷。 */
function stateTag(movie: SearchMovie) {
  return seenBadge(movie)
}

/** 标签语义色 → `.avh-tag--*` 样式类。 */
function tagClass(tone: string): string {
  if (tone === 'downloading') return 'avh-tag--dlg'
  if (tone === 'downloaded') return 'avh-tag--dl'
  if (tone === 'discarded') return 'avh-tag--disc'
  if (tone === 'emby_deleted') return 'avh-tag--del'
  return 'avh-tag--seen'
}

/**
 * 搜索会话（FND-014）：状态与请求序号绑在一起，只认最后一次查询。
 *
 * 以前的 `search()` 直接写下面这些 ref：连续换关键词、或关掉弹窗再用新词打开时，
 * 旧的慢响应回来会覆盖新结果（甚至提前把 `loading` 关掉），用户看到的搜索结果与
 * 输入框里的词对不上。现在放在 `composables/searchSession.ts`，关闭即作废在飞响应。
 */
const session = createSearchSession({
  load: (keyword) => {
    const api = props.api
    if (!api || typeof api.get !== 'function') throw new Error('宿主请求器不可用')
    return api.get('plugin/search', { params: { keyword } })
  },
  parse: normalizeSearchPayload,
  describeError,
  onResult: payload => preload(payload.movies as SearchMovie[]),
})

/** 搜索关键词（老实现每次进函数时 `kw.trim()`）。 */
const activeKeyword = session.keyword
const loading = session.loading
/** 失败文案（老 `errHtml(r.message || '搜索失败，请稍后重试', …)`）。 */
const error = session.error
const movies = computed<SearchMovie[]>(() => session.movies.value as SearchMovie[])
const actors = computed<FavActor[]>(() => session.actors.value as unknown as FavActor[])
/** 有没有搜过（老实现靠 `#modalBody` 的内容判断；这里显式记一笔，好区分"没搜过"与"搜到 0 部"）。 */
const searched = session.searched

/**
 * 演员是否已收藏：按原名精确匹配 `store.favs`，与 `ActorsView.vue::findFav` 同一口径。
 * 壳没有传入 store 时一律按未收藏处理，不阻断搜索结果的渲染。
 */
function isFavorited(name: string): boolean {
  const target = String(name || '')
  const list = props.store?.favs?.value
  return !!target && Array.isArray(list) && list.some(item => String(item?.name || '') === target)
}

/** 演员备注：`store.aliases` 按原名查询；后端只回非空项，查不到就是没有备注。 */
function aliasOf(name: string): string {
  const key = String(name || '')
  const map = props.store?.aliases?.value
  if (!key || !map) return ''
  return String(map[key] || '')
}

/** 老实现那句标题：先 `搜索「kw」`，结果回来再补计数。 */
const title = computed(() => {
  const head = `搜索「${activeKeyword.value}」`
  if (!searched.value) return head
  const actorPart = actors.value.length ? ` / ${actors.value.length} 位演员` : ''
  return `${head} · ${movies.value.length} 部影片${actorPart}`
})

/** 老实现：只有 >60 字才截断（`(mv.title || '').slice(0, 60)` 是无条件 slice，这里照抄）。 */
function titleText(movie: SearchMovie): string {
  return String(movie.title || '').slice(0, 60)
}

/** 把结果封面预热一遍（老 `preload(movies.map(x => x.thumb))`）。 */
function preload(list: SearchMovie[]): void {
  list.forEach(movie => {
    const url = String(movie.thumb || '')
    if (!url) return
    const image = new Image()
    image.decoding = 'async'
    image.src = url
  })
}

/**
 * 搜一次（老 `doSearch(kw)`）：
 * `GET plugin/search?keyword=` → `{movies, actors}`。
 *
 * 业务失败与传输失败折成同一句提示（老实现那两条分支的最后落点都是 `errHtml`）；
 * 乱序返回由会话里的请求序号拦住（只认最后一次，FND-014）。
 */
async function search(raw: string): Promise<void> {
  await session.run(raw)
}

/** 弹窗关闭：老 `closeAll()` 会把 `#modal` 的 wide 与内容一起收起；这里把结果清掉，下次重搜。 */
function reset(): void {
  session.reset()
}

let savedNonce: number | undefined
let picked = -1
let offset = 0
const resultBody = ref<{ $el: HTMLElement } | null>(null)
function restoreResult() {
  const panel = resultBody.value?.$el
  if (!panel || picked < 0) return
  panel.scrollTop = offset
  panel.querySelectorAll<HTMLElement>('.avh-searchrow')[picked]?.focus({ preventScroll: true })
}
watch(
  () => [props.open, props.keyword, props.searchNonce] as const,
  ([isOpen, kw]) => {
    if (!isOpen) {
      if (!props.suspended) reset()
      return
    }
    const target = String(kw || '').trim()
    if (target && (savedNonce !== props.searchNonce || !activeKeyword.value)) {
      savedNonce = props.searchNonce
      picked = -1
      void search(target)
    }
  },
  { immediate: true },
)

/** 错误态「重试」：老 `#sRetry` → `doSearch(kw)`。 */
function retry(): void {
  void search(activeKeyword.value)
}

function pickMovie(movie: SearchMovie): void {
  picked = movies.value.indexOf(movie)
  offset = resultBody.value?.$el.scrollTop || 0
  // 结果行现成的缩略图 / 片名 / 演员 / 发行日当种子摘要：抽屉首帧就有内容（阶段五 05）
  emit('openMovie', {
    number: String(movie.number || ''),
    id: String(movie.id || ''),
    seed: seedFromCard(movie),
  })
}

function pickActor(name: string): void {
  if (name) emit('openActor', name)
}

defineExpose({ search })
</script>

<template>
  <v-dialog
    :model-value="open"
    @after-enter="restoreResult"
    class="avh-dialog"
    transition="avh-dialog"
    max-width="920"
    scrollable
    attach="body"
    @update:model-value="(value: boolean) => { if (!value) emit('close') }"
  >
    <v-card>
      <v-card-title class="d-flex align-center">
        <span class="avh-search__title">{{ title }}</span>
        <v-spacer />
      </v-card-title>

      <v-card-text ref="resultBody">
        <div v-if="loading" class="avh-search__loading">正在搜索…</div>

        <ErrorState v-else-if="error" :message="error" :retrying="loading" @retry="retry" />

        <template v-else>
          <!-- 演员区（老实现：`<div class="hint">演员</div>` + `.actors` 网格） -->
          <template v-if="actors.length">
            <div class="avh-search__secttl avh-hint">演员</div>
            <div class="avh-actors avh-search__actors">
              <ActorRow
                v-for="actor in actors"
                :key="actor.name"
                :name="String(actor.name || '')"
                :zh="actor.zh || ''"
                :avatar="actor.avatar || ''"
                :plugin-id="pluginId"
                :favorited="isFavorited(String(actor.name || ''))"
                :alias="aliasOf(String(actor.name || ''))"
                @select="pickActor"
              />
            </div>
          </template>

          <!-- 影片区（老实现：`.searchrow`） -->
          <div v-if="searched" class="avh-search__secttl avh-hint">影片</div>
          <div
            v-for="(movie, index) in movies"
            :key="`${movie.number}#${index}`"
            class="avh-searchrow"
            :title="movie.title || movie.number || ''"
            role="button"
            tabindex="0"
            :aria-label="`打开 ${movie.number || '影片'} 详情`"
            @click="pickMovie(movie)"
            @keydown.enter.prevent="pickMovie(movie)"
            @keydown.space.prevent="pickMovie(movie)"
          >
            <div class="avh-searchrow__mini">
              <Thumb variant="mini" :src="movie.thumb" :alt="String(movie.number || '')" :plugin-id="pluginId" />
            </div>
            <div class="avh-searchrow__main">
              <div class="avh-searchrow__num">{{ movie.number }}</div>
              <div class="avh-searchrow__sub avh-hint">
                <span>{{ movie.actor || '—' }} · {{ movie.date || '' }} · 🧲 {{ movie.magnets || 0 }}</span>
                <span v-if="movie.cnsub" class="avh-tag avh-tag--on">中字</span>
                <span v-if="movie.uncensored" class="avh-tag avh-tag--uc">破解</span>
                <span v-if="movie.lib" class="avh-tag avh-tag--lib">已入库</span>
                <!-- 状态标签（影片记忆 §5.2）：⏬下载中 / ⊘不收藏 / ✔曾下载 / ↺曾入库 / ✔已看过，悬停给日期·版本·备注 -->
                <span
                  v-if="stateTag(movie)"
                  class="avh-tag"
                  :class="tagClass(stateTag(movie)?.tone || '')"
                  :title="stateTag(movie)?.tooltip || ''"
                >{{ stateTag(movie)?.text || '' }}</span>
              </div>
              <div class="avh-searchrow__ttl avh-hint">{{ titleText(movie) }}</div>
            </div>
            <span class="avh-hint">查看 ›</span>
          </div>
          <div v-if="searched && !movies.length" class="avh-hint">没有匹配的影片</div>

          <EmptyState v-if="!searched" text="输入番号或演员名后点「搜索」" />
        </template>
      </v-card-text>

      <v-card-actions>
        <v-spacer />
        <v-btn color="error" variant="outlined" @click="emit('close')">关闭</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.avh-hint {
  font-size: 12px;
  color: var(--avh-muted);
}

.avh-search__title {
  font-size: 16px;
  font-weight: 600;
}

/* 老 `.loading` */
.avh-search__loading {
  padding: 44px 20px;
  text-align: center;
  font-size: 13px;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

/* 老实现的内联 `margin-bottom:8px` / `margin-bottom:16px` */
.avh-search__secttl {
  margin-bottom: 8px;
}

/* 老实现把弹窗里的演员网格收窄到 110px（主界面是 136px） */
.avh-search__actors {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  margin-bottom: 16px;
}

/* 老 `.searchrow` */
.avh-searchrow {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 9px 12px;
  margin-bottom: 8px;
  cursor: pointer;
  border: 1px solid var(--avh-border);
  border-radius: var(--avh-radius-md);
  background: var(--avh-surface-subtle);
  transition: border-color var(--avh-feedback), background-color var(--avh-feedback);
}

.avh-searchrow:hover {
  border-color: var(--avh-border-hover);
  background: var(--avh-tint);
}

/* 老 `.searchrow .mini`：74×100 竖版小图 */
.avh-searchrow__mini {
  width: 74px;
  height: 100px;
  flex: none;
  overflow: hidden;
  border-radius: 6px;
}

.avh-searchrow__mini :deep(.avh-thumb) {
  height: 100%;
}

.avh-searchrow__main {
  flex: 1;
  min-width: 0;
}

.avh-searchrow__num {
  font-weight: 700;
}

.avh-searchrow__sub {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  align-items: center;
  margin-top: 3px;
}

.avh-searchrow__ttl {
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* `.tag` / `.tag.on` / `.tag.uc` / `.tag.lib` 的等价样式（老 `app.css` 同名规则） */
.avh-tag {
  display: inline-block;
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

.avh-tag--uc {
  border-color: rgba(var(--v-theme-secondary), 0.5);
  background: rgba(var(--v-theme-secondary), 0.3);
  color: rgb(var(--v-theme-on-surface));
}

.avh-tag--lib {
  border-color: rgba(var(--v-theme-primary), 0.5);
  background: rgba(var(--v-theme-primary), 0.22);
  color: rgb(var(--v-theme-on-surface));
}

/* 影片记忆的五个状态标签（影片记忆 §5.2）：语义色与 `NumCard` 的徽标同一套 */
.avh-tag--dlg {
  border-color: rgba(var(--v-theme-warning), 0.5);
  background: rgba(var(--v-theme-warning), 0.22);
  color: rgb(var(--v-theme-on-surface));
}

.avh-tag--dl {
  border-color: rgba(var(--v-theme-info), 0.5);
  background: rgba(var(--v-theme-info), 0.2);
  color: rgb(var(--v-theme-on-surface));
}

.avh-tag--seen {
  border-color: rgba(var(--v-theme-on-surface), 0.28);
  background: rgba(var(--v-theme-on-surface), 0.08);
  color: rgb(var(--v-theme-on-surface));
}

.avh-tag--del {
  border-color: rgba(var(--v-theme-secondary), 0.5);
  background: rgba(var(--v-theme-secondary), 0.2);
  color: rgb(var(--v-theme-on-surface));
}

.avh-tag--disc {
  border-color: rgba(var(--v-theme-error), 0.5);
  background: rgba(var(--v-theme-error), 0.16);
  color: rgb(var(--v-theme-on-surface));
}
</style>
