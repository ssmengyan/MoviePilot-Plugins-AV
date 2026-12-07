<script setup lang="ts">
/**
 * 番号卡片（封面 + 番号 + 演员 + 日期 + 时长 + 「中字/破解/已入库」标记 + 磁力数）。
 *
 * 对应老实现 `views/discover.js` 的 `card(mv)`（`app.css` 的 `.card` / `.thumb` /
 * `.badges` / `.badge.*` / `.meta`）。文案与标记顺序逐字对齐：
 * ```
 * <div class="card" data-num data-id>
 *   <div class="thumb">
 *     <img …><div class="noimg">番号</div>
 *     <div class="badges">
 *       [中字] [破解] [⭐已收藏演员] [✔已入库]
 *     </div>
 *   </div>
 *   <div class="meta">
 *     <div class="num">{番号}</div>
 *     <div class="sub"><span>{演员或 —}</span><span>🧲 {磁力数}</span></div>
 *     <div class="sub"><span>{日期}</span><span>{时长}′</span></div>
 *   </div>
 * </div>
 * ```
 * 差异：老实现用 `data-num`/`data-id` + `bindCards()` 绑点击与悬停预热详情，
 * Vue 里改成 `select` / `hover` 事件（`hover` 供详情预热用），字段与文案不变。
 *
 * 差异 2（下载历史契约 §5.2，老实现没有）：徽标末尾多一颗 `[✔已下载]`。
 * 上面那四颗的顺序**不动**（中字 → 破解 → ⭐已收藏演员 → ✔已入库），新徽标排在最后。
 * 只在 `downloaded && !lib` 时画：已经在 Emby 库里的片子看「✔已入库」就够了，
 * 两颗都画反而是同一件事说两遍（投放条件见模板里的注释）。
 *
 * 差异 3（2026-10-12 加，`mode="library"`）：给「已入库的番号」栏用的库卡片。
 * 那一栏的数据来自 Emby 库本身（`/library`），**没有** javdb 的磁力数 / 发行日 / 时长，
 * 照榜单那两行画就会是「🧲 0 · 空日期」。所以库模式换两行：
 * ```
 * 第二行：{演员或 —}              {入库 2026-10-09}
 * 第三行：{库内文件名，超长省略号}  [▶ 观看]（直达 Emby 观看地址的新标签页链接）
 * ```
 * 卡片本体在两种模式下**都是**"点开在线详情"，与发现榜单完全一致（用户对「已入库的番号」
 * 的要求就是"参考发现榜单的列表形式和功能逻辑"）；「观看」是卡片上多出来的一条直达路径，
 * 满足"点击可直接跳转到对应的 MB 观看地址"。
 *
 * 差异 4（P2-3）：徽标按语义分为两组 —— 左端只放介质属性（中字 / 破解 / ⭐已收藏演员），
 * 右端只放状态与多版本（✔已入库 / ⏬下载中 / ✔已下载 / 库页版本角标）。
 * 分组不改变各颗徽标的投放条件与组内先后顺序。右下角另有 `overlay` 插槽，
 * 由「已入库的番号」栏注入重刷元数据按钮。
 *
 * 差异 5（影片记忆 §5.2）：`!lib` 时的状态徽标改由 `filmMemory.seenBadge(movie)` 统一给出 ——
 * `⊘不收藏` / `✔曾下载` / `↺曾入库` / `✔已看过`（老载荷只有 `downloaded: true` 时仍画 `✔曾下载`），
 * 徽标带 `title` 悬停详情（日期 · 版本 · 备注）。曾下载 / 有记忆的卡片整张微降透明度（悬停恢复），
 * 让"没经历过"的片子在榜单上更跳得出来；在库的卡片不降。
 */
import { computed } from 'vue'
import { accessibleLabel } from '../../composables/a11y'
import Thumb from './Thumb.vue'
import { safeUrl } from '../../composables/safeUrl'
import { seenBadge, type SeenInfo } from '../../composables/filmMemory'

/** 卡片数据：`/rankings` 的 `movies[]` 与 `/detail` 的 `movie` 同shape（后端 `_movie()`）。 */
export interface CardMovie {
  number?: string
  title?: string
  thumb?: string
  cover?: string
  date?: string
  /** 分钟数（后端是 int，0 表示没解析到）。 */
  duration?: number | string
  cnsub?: boolean
  uncensored?: boolean
  /** 磁力条数。 */
  magnets?: number
  actor?: string
  /** javdb 内部 id（打开详情时回传，能省一次跳转）。 */
  id?: string
  /** 已在 Emby 库中时是对象 `{id,name,path,url}`，否则没有该字段。 */
  lib?: { id?: string; name?: string; path?: string; url?: string } | null
  /**
   * 番号在下载台账里且已完成下载（后端 `_movie()` 的 `downloaded`，契约 §5.2）。
   *
   * 与 `lib` 的区别：`lib` = 此刻 Emby 库里真有这部片；`downloaded` = 下载台账里记过这个番号，
   * **文件可能已经被删**（台账不因文件消失而消失，这正是它存在的意义）。
   */
  downloaded?: boolean
  /**
   * 这个番号**此刻正在下载**（后端 `_movie()` 的 `downloading`，2026-10-15 加）。
   *
   * 与 `downloaded` 的区别：`downloading` = 队列里有活跃条目（还没下完）；
   * `downloaded` = 台账里已完成。两者互斥（下完那一刻队列条目就被摘走、台账接手），
   * 所以徽标可以按 `downloading → downloaded` 的顺序各画一颗、不会同时出现。
   */
  downloading?: boolean
  /**
   * 影片记忆投影（后端 `_movie().seen`，影片记忆 §4.1）：没经历过就没有这个字段。
   * 右上角状态徽标与悬停详情由 `filmMemory.seenBadge()` 据它生成。
   */
  seen?: SeenInfo | null
  /**
   * 读侧统一投影的演员数组（2026-10-15 加）：`{name, jp, zh, avatar}`，`name` 已是中文名。
   * 优先于上面那个单串 `actor`（见 `actorLine()`）。
   */
  actors?: Array<{ name?: string; jp?: string; zh?: string; avatar?: string }>
  /** 状态标签（投影口径：`{download, library}`）。 */
  states?: { download?: string; library?: string }
  /** 版本角标（投影口径，字符串数组）。 */
  versionTags?: string[]
  /**
   * 入库时间（Emby 的 `DateCreated`，本地时间写法；`/library` 的 `addedAt`）。
   * 只有库模式会画它，其它来源的卡片没有这个字段。
   */
  addedAt?: string
}

const props = withDefaults(
  defineProps<{
    movie: CardMovie
    /** 本插件实例 id（传给 Thumb 拼图片代理）。 */
    pluginId?: string
    /** 演员已在「我的演员」里：加一个 `⭐已收藏演员` 角标（老实现 `merged`）。 */
    actorFavorited?: boolean
    /**
     * 卡片形态：`rank` = 榜单/演员作品史/搜索（老实现原样），
     * `library` = 「已入库的番号」栏（见文件头差异 3）。默认 `rank`，别的调用方一行都不用改。
     */
    mode?: 'rank' | 'library'
    /**
     * 库页版本角标（`LibraryView.vue` 的 `versionBadgeOf()` 算好的成品串，如 `中字 2版本`）。
     * 徽标分区后它画在**右上角**，与状态徽标同一组；空串表示不画。
     */
    versionBadge?: string
  }>(),
  { pluginId: '', actorFavorited: false, mode: 'rank', versionBadge: '' },
)

const emit = defineEmits<{
  /** 点卡片：把番号与 javdb id 交出去（对应老 `openMovie(num, id)`）。 */
  (event: 'select', payload: { number: string; id: string }): void
  /** 鼠标进入卡片：供调用方预热详情（老 `bindCards` 的 `onmouseenter`）。 */
  (event: 'hover', payload: { number: string; id: string }): void
}>()

const number = () => String(props.movie.number || '')
const id = () => String(props.movie.id || '')

/**
 * 卡片封面图源：优先 javdb 的大图档 `cover`，没有才退回小竖图 `thumb`（方案 B，2026-10-13）。
 *
 * 为什么换：卡片盒子是 3:4、列宽约 188px，而 `thumb` 实测只有 147×200 / 约 11 KB ——
 * 1× 屏就已经放大 1.28×，125%/150%/200% 缩放的屏上要放大 1.6–2.6 倍，糊是必然的。
 * `cover` 是 800×538 / 约 150 KB 的**封套展开图**（封底 | 书脊 | 封面），配盒子上的
 * `object-fit: cover` + `object-position: 100%`（贴右，见 `Thumb.vue`）取回的是最右边那段封面，
 * 约 377×538，2× 屏下几乎 1:1，清晰度约是原来的 2.7 倍 —— 画面与老实现那张竖图同源，只是更清楚。
 * 盒子比例同时要收到 377/538，否则窗口比封面宽、左边会啃到折痕，见下面的样式注释。
 *
 * 代价（用户 2026-10-13 明确选定此方案，知道并接受）：单图流量从约 11 KB 涨到约 150 KB
 * （60 张首屏约 9 MB，之后走浏览器 30 天缓存 + NAS 图片缓存，只付一次）。
 * 横向只看得到右侧那半幅（封底那半幅不显示）—— 这正是要的效果。
 *
 * 退回分支不是摆设：「已入库的番号」栏的行来自 Emby（`emby.library_rows()` 只有 `thumb`）。
 * 演员作品史（`ActorsView` 的 `.avh-film`）2026-10-21 起也走这条口径：它自己那套模板原先用
 * `variant="film"` 的 `contain`，现在换成同一份 `cover 优先、thumb 兜底` + 377/538 盒子。
 * 后端 `_movie()` 两个字段都给（`cover` 缺时用 `_big_cover()` 从 `covers/` 目录推）。
 */
const cardCover = () => String(props.movie.cover || props.movie.thumb || '')

/** 是不是库模式（「已入库的番号」栏）。 */
const library = () => props.mode === 'library'

/** 时长：老实现 `mv.duration ? esc(mv.duration) + '′' : ''`（0 与空串都不显示）。 */
const durationText = () => {
  const value = props.movie.duration
  return value ? `${value}′` : ''
}

/** 入库时间：只画到日（`2026-10-05 12:34:56` → `入库 2026-10-05`）；拿不到就不画这一段。 */
const addedText = () => {
  const day = String(props.movie.addedAt || '').slice(0, 10)
  return day ? `入库 ${day}` : ''
}

/** 库内文件名：`/media/9kg/avi/IPZZ-961.mp4` → `IPZZ-961.mp4`（两种斜杠都认）。 */
const fileName = () => String(props.movie.lib?.path || '').replace(/\\/g, '/').split('/').pop() || ''

/**
 * 演员那一行（2026-10-15 改）：读侧统一投影的 `actors[]` **优先**，没有才退回单个 `actor` 串。
 *
 * 为什么要改：用户诉求「既然从 Emby 库获取资源，应同步获取并显示正确的演员名字」。
 * `actors[]` 是投影口径（`name` 已是中文名，且同一部片能列出多位演员），而老的 `movie.actor`
 * 只是本地「番号→演员」索引里的一个字符串（榜单场景下通常只有第一位、库场景下常常是空的）。
 * 两个都没有就画 `—`，不猜。
 */
const actorLine = () => {
  const list = props.movie.actors
  if (Array.isArray(list)) {
    const names = list
      .map(row => String((row || {}).name || (row || {}).zh || '').trim())
      .filter(Boolean)
    if (names.length) return names.join(' / ')
  }
  return String(props.movie.actor || '') || '—'
}

/** 库卡片正文：影片标题优先，取不到才退回库内文件名（见模板里的说明）。 */
const libBodyText = () => String(props.movie.title || '') || fileName()

/** Emby 观看地址（`lib.url`，只认 http(s)，见 `safeUrl`）；没有就整颗「观看」不画。 */
const watchUrl = () => safeUrl(props.movie.lib?.url)

/** 状态徽标（影片记忆 §5.2）：`!lib` 才有；文案、语义色、悬停详情都由 `filmMemory` 给。 */
const stateBadge = computed(() => seenBadge(props.movie))

/** 徽标语义色 → 本组件的样式类（`downloaded` 复用既有 `--dl`，`downloading` 复用 `--dlg`）。 */
function badgeClass(tone: string): string {
  if (tone === 'downloading') return 'avh-badge--dlg'
  if (tone === 'downloaded') return 'avh-badge--dl'
  if (tone === 'discarded') return 'avh-badge--disc'
  if (tone === 'emby_deleted') return 'avh-badge--del'
  return 'avh-badge--seen'
}

/** 点卡片 / 键盘激活（Enter、Space）：同一条"打开详情"的路径。 */
function selectCard(): void {
  emit('select', { number: number(), id: id() })
}

/** 可访问名：图标 + 番号 + 片名（读屏器读得出一张卡片是什么）。 */
const cardLabel = computed(() => accessibleLabel('打开影片详情', number(), props.movie.title))

/** 降噪：不在库、但曾下载 / 有记忆的卡片整张微降透明度（悬停恢复 1）。 */
const dimmed = computed(() => {
  if (props.movie.lib) return false
  const badge = stateBadge.value
  return !!badge && badge.tone !== 'downloading'
})
</script>

<template>
  <div
    class="avh-card"
    :class="{ 'avh-card--dim': dimmed }"
    :title="movie.title || number()"
    role="button"
    tabindex="0"
    :aria-label="cardLabel"
    @click="selectCard()"
    @keydown.enter.self.prevent="selectCard()"
    @keydown.space.self.prevent="selectCard()"
    @mouseenter="emit('hover', { number: number(), id: id() })"
  >
    <div class="avh-card__thumb" :class="{ 'avh-card__thumb--spread': !!movie.cover }">
      <Thumb variant="thumb" :src="cardCover()" :alt="number()" :plugin-id="pluginId" />
      <!--
        徽标分区（P2-3）：左端只放介质属性，右端只放状态与多版本。
        两组同处一行、各贴一端，窄卡片上按组内换行，不会互相压盖封面主体。
      -->
      <div class="avh-card__badges">
        <div class="avh-card__badges-group">
          <span v-if="movie.cnsub" class="avh-badge avh-badge--cn">中字</span>
          <span v-if="movie.uncensored" class="avh-badge avh-badge--uc">破解</span>
          <span v-if="actorFavorited" class="avh-badge avh-badge--new">⭐已收藏演员</span>
        </div>
        <div class="avh-card__badges-group avh-card__badges-group--state">
          <span v-if="movie.lib" class="avh-badge avh-badge--lib">✔已入库</span>
          <!--
            状态徽标（影片记忆 §5.2）：`!lib` 才画，由 `filmMemory.seenBadge()` 统一给文案 / 语义色 / 悬停详情：
            ⏬下载中（优先）→ ⊘不收藏 / ✔曾下载 / ↺曾入库 / ✔已看过；老载荷只有 `downloaded:true` 也认。
            曾实现是两颗各写各的条件，现在收在一处，改口径只动 `composables/filmMemory.ts`。
          -->
          <span
            v-if="stateBadge"
            class="avh-badge"
            :class="badgeClass(stateBadge.tone)"
            :title="stateBadge.tooltip"
          >{{ stateBadge.text }}</span>
          <!-- 库页版本角标（v4.1 §9.2-6）：成品串由 `LibraryView.vue` 算出后传入，空串不渲染 -->
          <span v-if="versionBadge" class="avh-badge avh-badge--ver">{{ versionBadge }}</span>
        </div>
      </div>
      <!--
        右下角操作位：库页的「重刷元数据」按钮经 `overlay` 插槽注入。
        桌面端悬停卡片或键盘聚焦时浮现，触屏设备常驻半透明显示（见下方样式）。
      -->
      <div v-if="$slots.overlay" class="avh-card__overlay">
        <slot name="overlay" />
      </div>
    </div>
    <div class="avh-card__meta">
      <div class="avh-card__num">{{ number() }}</div>
      <div class="avh-card__sub">
        <span>{{ actorLine() }}</span>
        <!-- 库模式第二行右侧是入库时间；榜单模式下仍是磁力条数（老实现口径，一颗都不改） -->
        <span v-if="library()">{{ addedText() }}</span>
        <span v-else>🧲 {{ movie.magnets || 0 }}</span>
      </div>
      <div class="avh-card__sub">
        <template v-if="library()">
          <!--
            库模式正文行（2026-10-15 改）：**显示影片标题**，不再显示库内文件名。
            用户原话：「标题和封面显示有问题：当前似乎套用了 Emby 数据，但 Emby 未刮削出数据时
            显示异常」。根因是这一格画的是 Emby 的 `Name` 派生的文件名（没刮削时就是
            `ipzz00961.mp4` 这种），而标题只在悬停 tooltip 里。现在 `title` 由读侧统一投影
            给出（与榜单/历史/下载页同一个值），文件名退到 tooltip —— 判"是不是同一部片"
            照样不用点进去（`lib.path` 全文仍在 `title` 属性里）。
            取不到标题才退回文件名（宁可显示得朴素，也不要空一行）。
          -->
          <span :title="String(movie.lib?.path || '')">{{ libBodyText() }}</span>
          <!--
            「▶ 观看」：直达媒体服务器观看地址（`lib.url`，与详情页那颗「打开」链接同一个地址）。
            用 `<a target="_blank">` 而不是 `window.open`：中键/右键新标签页、悬停看地址、
            弹窗拦截器都按标准链接处理；`@click.stop` 保证不会连带触发卡片的"点开详情"。
          -->
          <a
            v-if="watchUrl()"
            class="avh-card__watch"
            :href="watchUrl()"
            target="_blank"
            rel="noopener"
            title="在 Emby（MB）里观看"
            @click.stop
          >▶ 观看</a>
        </template>
        <template v-else>
          <span>{{ movie.date || '' }}</span>
          <span>{{ durationText() }}</span>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 对齐 `app.css` 的 `.card`（网格列由父级 `.grid` 提供） */
.avh-card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  cursor: pointer;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 10px;
  background: rgb(var(--v-theme-surface));
  transition:
    transform 0.28s var(--avh-ease),
    box-shadow 0.28s var(--avh-ease),
    border-color 0.2s ease;
}

/* 悬停：上浮 3px + 卡片阴影 + 主色描边，封面另做微缩放（见 `.avh-card__thumb`） */
.avh-card:hover {
  border-color: var(--avh-border-hover);
  transform: translateY(-3px);
  box-shadow: var(--avh-card-hover-shadow);
}

/* `.thumb`：3:4 竖版封面 + 渐变底（缺图时不至于一片死黑） */
.avh-card__thumb {
  position: relative;
  aspect-ratio: 3 / 4;
  overflow: hidden;
}

/*
 * 图源是 javdb 的「封套展开图」时，盒子比例必须是 **377 / 538**（≈0.7007），不是 3:4、也不是 5:7。
 *
 * 展开图的真实结构是 **封底 | 书脊 | 封面** 三段（2026-10-13 用"整列竖直边缘"检测 61 张量出来的）：
 *   封底 [0, 419]　折痕 [419, 422]　封面 [423, 800]　（800 宽那档；840×568 那档同比例：
 *   折痕 [438, 441]、封面 [442, 840]）
 * 折痕是图像高度上的一条整竖线、宽度稳定 **4px**（61 张里绝大多数都是 [419,422]），
 * 印刷上它是书脊与封面的折边——所以它会显示成卡片左边的一条亮/彩色竖条。
 *
 * 裁切窗口宽由盒子比例决定（窗口宽 = 图高 × 盒子比例），窗口又贴右，所以窗口左缘 = 800 - 窗口宽：
 *   - 3:4   → 左缘 397 → 露出 22px 封底（用户第一次反馈）
 *   - 5:7   → 左缘 416 → 啃进折痕 6px（用户第二次反馈"还是有一点点"）
 *   - 380/538 → 左缘 420 → 还剩 2px 折痕
 *   - 377/538 → 左缘 423 → **正好在折痕右侧**，封面完整、左边干净
 *
 * 为什么不能只靠"和竖图比对"定这个数：那条 MAE 曲线很平（无偏匹配下 ±5px 只差 4–8），
 * argmin 落在 416（封面宽 385），但折痕本身有 4px 宽，416 仍在折痕里。
 * 竖直线检测 + 折痕宽度才是能定到 423 的证据；代价是左侧少显示封面最外缘的 7–8px（约 2%）。
 *
 * 只在真有 `cover` 时才收窄：「已入库的番号」栏的行只有 147×200 竖图（比例 0.735，
 * 比 0.7007 宽），照这个盒子会被横向裁掉左边约 9px，没必要为一个不存在的书脊付这个代价。
 */
.avh-card__thumb.avh-card__thumb--spread {
  aspect-ratio: 377 / 538;
}

/*
 * 让内层 `Thumb` 撑满这个盒子（3:4 或 `--spread` 的 5:7）。
 *
 * 老实现的 `.thumb img{width:100%;height:100%;object-fit:cover}` 与
 * `.thumb .noimg{position:absolute;inset:0;...}` 都挂在**同一个**封面容器上；
 * 通用件 `Thumb` 自己不带高度（形态由使用方决定），不补这一条就会出现两个偏差：
 *   1. 封面按自身比例渲染（竖图 2:3 比盒子高、横图 3:2 比盒子矮），
 *      `object-fit:cover` 形同虚设 —— 老实现是"永远铺满盒子并裁切"；
 *   2. 缺图时 `.noimg` 是 `inset:0` 的绝对定位盒，父级零高 → 番号占位**看不见**
 *      （老实现会把番号画在封面位置上）。
 */
.avh-card__thumb :deep(.avh-thumb) {
  height: 100%;
  transition: transform 0.28s var(--avh-ease);
}

/*
 * 封面微缩放：等比放大 1.025，裁切比例不变（`object-position: 100% 50%` 的贴右取景仍成立），
 * 缩放范围由 `.avh-card__thumb` 的 `overflow: hidden` 裁掉，因此不会溢出卡片圆角。
 */
.avh-card:hover .avh-card__thumb :deep(.avh-thumb) {
  transform: scale(1.025);
}

/* 徽标行：铺满封面宽度，左组贴左、右组贴右，中间留出封面主体 */
.avh-card__badges {
  position: absolute;
  top: 6px;
  left: 6px;
  right: 6px;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 4px;
}

.avh-card__badges-group {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
}

/* 右组：状态与多版本徽标（✔已入库 / ⏬下载中 / ✔已下载 / 库页版本角标） */
.avh-card__badges-group--state {
  justify-content: flex-end;
  text-align: right;
}

/*
 * 右下角操作位（库页的重刷元数据按钮注入于此）。
 * 桌面端：悬停卡片或按钮获得键盘焦点时浮现；触屏设备没有悬停态，常驻半透明显示。
 * 正在刷新时由使用方给容器加状态类并覆盖为常显（见 `LibraryView.vue`）。
 */
.avh-card__overlay {
  position: absolute;
  right: 8px;
  bottom: 8px;
  z-index: 2;
  opacity: 0;
  transform: translateY(4px);
  transition:
    opacity 0.2s ease,
    transform 0.28s var(--avh-ease);
}

.avh-card:hover .avh-card__overlay,
.avh-card__overlay:focus-within {
  opacity: 1;
  transform: none;
}

@media (hover: none) {
  .avh-card__overlay {
    opacity: 0.55;
    transform: none;
  }
}

/* `.badge` 系列：底色走主题语义色 + 半透明，不写死深色值 */
.avh-badge {
  padding: 1px 6px;
  font-size: 10px;
  font-weight: 500;
  border-radius: 4px;
  color: #fff;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(0, 0, 0, 0.55);
  /* 毛玻璃：底色半透明 + 6px 模糊，叠在封面上仍保持文字可读 */
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  /* 微弱内发光描边 */
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
}

.avh-badge--cn {
  background: rgba(var(--v-theme-success), 0.78);
}

.avh-badge--uc {
  background: rgba(var(--v-theme-secondary), 0.78);
}

.avh-badge--new {
  background: rgba(var(--v-theme-warning), 0.78);
}

.avh-badge--lib {
  background: rgba(var(--v-theme-primary), 0.78);
}

/*
 * 「已下载」为什么**不复用** `--lib` 的 `primary`：
 * 两颗徽标虽然互斥（`downloaded && !lib`），但说的是两件事 —— `primary` 那颗＝此刻真的在 Emby 库里，
 * 这颗＝下载台账里记过（文件可能已删）。同色会让人扫一眼分不清看到的是哪一颗，
 * 而"库里没有、但下载过"恰恰是最需要一眼认出来的情形（防重复下载）。
 * 取 `info`：与 `primary` 同属冷色、明度接近，落在同一批卡片上既不抢眼又能区分；
 * 其余四颗已占用 success / secondary / warning / primary，`info` 是唯一没被用掉的语义色。
 */
.avh-badge--dl {
  background: rgba(var(--v-theme-info), 0.78);
}

/*
 * 「下载中」（2026-10-15）：取 `warning`（暖色）—— 与 `--lib`(primary) / `--dl`(info) 两颗冷色
 * 一眼分开。"还在下"是个**进行时**状态，用暖色比冷色更符合直觉，也与下载页那根进度条的主色同族。
 */
.avh-badge--dlg {
  background: rgba(var(--v-theme-warning), 0.82);
}

/*
 * 影片记忆的三颗（影片记忆 §5.2）：`--seen`（✔已看过）取 `on-surface` 的中性灰 —— 它是"经历过"
 * 里最轻的一档；`--del`（↺曾入库）取 `secondary` 的淡一档，与 `--dl`(info) 冷色同族但更沉；
 * `--disc`（⊘不收藏）取 `error` 的柔化版 —— 用户自己标的，一眼要认得出但不必刺眼。
 */
.avh-badge--seen {
  background: rgba(var(--v-theme-on-surface), 0.55);
}

.avh-badge--del {
  background: rgba(var(--v-theme-secondary), 0.72);
}

.avh-badge--disc {
  background: rgba(var(--v-theme-error), 0.68);
}

/* 降噪：曾下载 / 有记忆的卡片微降透明度，悬停恢复 1（与 `.avh-card:hover` 的上浮叠加，不另写过渡） */
.avh-card--dim {
  opacity: 0.72;
}

.avh-card--dim:hover {
  opacity: 1;
}

/* 库页版本角标（v4.1 §9.2-6）：与 `--uc` 同族但更淡，避免与「中字」徽标混淆 */
.avh-badge--ver {
  background: rgba(var(--v-theme-secondary), 0.62);
}

.avh-card__meta {
  padding: 8px 9px 10px;
}

.avh-card__num {
  font-size: 13px;
  font-weight: 700;
}

.avh-card__sub {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  margin-top: 3px;
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.avh-card__sub span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/*
 * 「▶ 观看」（库模式）：一颗小链接，样式走主色、不抢番号与徽标的注意力。
 * 它**不**继承 `.avh-card__sub span` 的省略号（那条只管 `span`）：链接要整体可见、
 * 不许被压缩，所以 `flex: none`；文件名那一格才吃剩余宽度。
 */
.avh-card__watch {
  flex: none;
  font-size: 11px;
  color: rgb(var(--v-theme-primary));
  text-decoration: none;
  white-space: nowrap;
}

.avh-card__watch:hover {
  text-decoration: underline;
}
</style>
