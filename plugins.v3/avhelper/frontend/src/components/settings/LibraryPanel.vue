<script setup lang="ts">
/**
 * 设置台 · 媒体库（Emby / Jellyfin 双协议）。
 *
 * 三块设置：
 * 1. **服务器类型**：`auto`（自动识别 / 复用 MoviePilot）/ `emby` / `jellyfin`；
 * 2. **地址与 API 密钥**：两栏都空 = 复用 MoviePilot「设置 → 媒体服务器」里已启用的一台；
 * 3. **目标媒体库筛选**：库名 / 库 ID / 路径前缀（逗号分隔）。留空 = 按库名与路径自动认专用库。
 *
 * 「读取媒体库」按钮拿**已保存**的连接参数调 `POST plugin/media-libraries`（安全批次一 M-2：
 * 密钥不进查询串，也不再由前端传 —— 后端只用已保存的那一份，且只允许探测已保存的地址）。
 * 因此用户改了地址或密钥后要先「保存修改」再点读取；返回的库清单渲染成可点的芯片，
 * 点一下把库名写进筛选（再点取消）。
 *
 * 数据归属：宿主配置，点「保存修改」时走 `onSaveHost`（宿主接 `save` 就由宿主 PUT）。
 */
import { computed, onMounted, ref } from 'vue'
import {
  libraryFilterTerms,
  subtitleRoot, validSubtitleRoot,
  str,
  toggleLibraryFilter,
  type HostConfigDraft,
  type MediaServerType,
} from '../../composables/settingsModel'
import { errorText, hostToast, unwrap, type HostToast, type PluginApi } from '../../composables/usePluginApi'

const props = defineProps<{
  connectionChanged?: boolean
  config: HostConfigDraft
  /** 跨栏校验提示（两栏只填一半）。 */
  validation: string
  /** 宿主请求器（壳已补插件实例 id）。 */
  api?: PluginApi | null
  /** 宿主 toast（`moviepilot:toast` 注入），拿不到时静默降级。 */
  toast?: unknown
}>()

const emit = defineEmits<{
  (event: 'patch', patch: Partial<HostConfigDraft>): void
}>()

const t = hostToast((props.toast ?? null) as HostToast | null)

const showKey = ref(false)
const probing = ref(false)
const probeError = ref('')

/** 一次探测回来的库清单（`POST /media-libraries` 的 `libraries`）。 */
interface LibraryRow {
  id?: string
  name?: string
  collectionType?: string
  locations?: string[]
  selected?: boolean
}

const libraries = ref<LibraryRow[]>([])
const probedType = ref('')
const probedAt = ref(false)
const inputRoot = ref('')
const rootPath = computed(() => subtitleRoot(inputRoot.value))
const roots = computed(() => props.config.subtitle_roots)
const status = ref(new Map<string, string>())
const choices = computed(() => {
  const paths = new Map<string, string>()
  for (const path of status.value.keys()) paths.set(path, '当前生效')
  for (const path of roots.value) if (!paths.has(path)) paths.set(path, '已选目录')
  for (const row of libraries.value) {
    if (!Array.isArray(row.locations)) continue
    for (const location of row.locations) {
      const path = subtitleRoot(str(location))
      if (path) paths.set(path, row.name || '媒体库')
    }
  }
  return [...paths].map(([path, name]) => ({ path, name }))
})
const checking = ref(false)
const checkError = ref('')
async function checkRoots() {
  if (!props.api || checking.value) return
  checking.value = true
  checkError.value = ''
  try {
    const result = unwrap<any>(await props.api.get('plugin/library/subtitles/roots'))
    if (!Array.isArray(result?.roots)) throw new Error('请稍后重试')
    status.value = new Map(result.roots.map((item: any) => [item.path, item.error]))
  } catch {
    status.value.clear()
    checkError.value = '暂时无法检查目录，请稍后重试'
  } finally {
    checking.value = false
  }
}
onMounted(checkRoots)

function toggleRoot(path: string) {
  const selected = roots.value.includes(path)
  if (!selected && !validSubtitleRoot(path)) return
  patch('subtitle_roots', selected ? roots.value.filter(item => item !== path) : [...roots.value, path])
}

function addRoot() {
  if (!validSubtitleRoot(rootPath.value)) return
  if (!roots.value.includes(rootPath.value)) toggleRoot(rootPath.value)
  inputRoot.value = ''
}

const TYPE_ITEMS: Array<{ value: MediaServerType; label: string }> = [
  { value: 'auto', label: '自动识别（复用 MP）' },
  { value: 'emby', label: 'Emby' },
  { value: 'jellyfin', label: 'Jellyfin' },
]

/** 地址标签跟着类型走，免得用户不知道自己该填哪一种。 */
const hostLabel = computed(() => {
  const kind = props.config.media_server_type
  if (kind === 'jellyfin') return 'Jellyfin 地址'
  if (kind === 'emby') return 'Emby 地址'
  return '媒体服务器地址'
})

const keyLabel = computed(() => {
  const kind = props.config.media_server_type
  if (kind === 'jellyfin') return 'Jellyfin API 密钥'
  if (kind === 'emby') return 'Emby API 密钥'
  return '媒体服务器 API 密钥'
})

/** 当前筛选词条（与后端 `library_filter_terms()` 同一套分隔符）。 */
const filterTerms = computed(() => libraryFilterTerms(props.config.media_library_filter))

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

/** 这个库在当前筛选下是否算「已选中」（本地口径，点一下立刻可见）。 */
function isPicked(row: LibraryRow): boolean {
  const terms = filterTerms.value
  const ident = str(row.id).trim()
  const name = str(row.name).trim()
  if (!terms.length) return row.selected === true
  return terms.some(term => term === ident || term === name)
}

/** 点芯片：库名进出筛选串（有库 ID 时优先用 ID，换库名也不会失配）。 */
function toggle(row: LibraryRow): void {
  const term = str(row.id).trim() || str(row.name).trim()
  if (!term) return
  patch('media_library_filter', toggleLibraryFilter(props.config.media_library_filter, term))
}

/** 库路径摘要（只显示第一个路径，其余给 `+n`）。 */
function locationText(row: LibraryRow): string {
  const list = Array.isArray(row.locations) ? row.locations.filter(Boolean) : []
  if (!list.length) return '—'
  return list.length > 1 ? `${list[0]} +${list.length - 1}` : list[0]!
}

/** 「读取媒体库」：用**已保存**的地址与密钥实测一次（改完地址要先保存）。
 *
 * 请求体只带 `server_type` / `host` / `library_filter` —— **不传密钥**（后端只用已保存的
 * 那一份，否则就是把 Emby/Jellyfin 的 Key 交给调用方指定的主机）。`host` 是草稿值，
 * 后端会比对已保存的地址：不一致时回 400，界面把原因原样显示出来。
 */
async function probe(): Promise<void> {
  if (props.connectionChanged) return
  if (probing.value) return
  const client = props.api
  if (!client || typeof client.post !== 'function') {
    t.warning('宿主请求器不可用')
    return
  }
  probing.value = true
  probeError.value = ''
  try {
    const body = {
      server_type: props.config.media_server_type,
      host: str(props.config.emby_host).trim(),
      library_filter: str(props.config.media_library_filter).trim(),
    }
    const res: any = await client.post('plugin/media-libraries', body)
    const payload: any = unwrap<any>(res) || {}
    if (payload.success === false) {
      libraries.value = []
      probedAt.value = false
      probeError.value = str(payload.message) || '读取媒体库失败'
      t.warning(probeError.value)
      return
    }
    libraries.value = Array.isArray(payload.libraries) ? payload.libraries : []
    probedType.value = str(payload.serverType)
    probedAt.value = true
    if (!libraries.value.length) {
      t.warning(str(payload.message) || '没有读到媒体库')
      return
    }
    t.info(`读到 ${libraries.value.length} 个媒体库`)
  } catch (err) {
    libraries.value = []
    probedAt.value = false
    probeError.value = errorText(err)
    t.warning(`读取媒体库失败：${probeError.value}`)
  } finally {
    probing.value = false
  }
}
</script>

<template>
  <v-card variant="tonal" class="avh-panel">
    <v-card-item>
      <template #prepend>
        <v-icon icon="mdi-server" color="primary" />
      </template>
      <v-card-title>媒体库</v-card-title>
      <v-card-subtitle class="text-caption">
        支持 Emby 与 Jellyfin；留空则复用 MoviePilot 已启用的媒体服务器。
      </v-card-subtitle>
    </v-card-item>

    <v-card-text>
      <v-alert
        v-if="mode() === 'half'"
        type="warning"
        variant="tonal"
        density="compact"
        class="text-caption mb-4"
      >
        {{ props.validation || '媒体服务器地址与 API 密钥需要一起填写，只填一项会继续使用 MoviePilot 的媒体服务器。' }}
      </v-alert>

      <div class="text-caption text-medium-emphasis mb-1">服务器类型</div>
      <v-btn-toggle
        :model-value="props.config.media_server_type"
        mandatory
        density="comfortable"
        variant="outlined"
        color="primary"
        class="mb-4"
        @update:model-value="(value: any) => value && patch('media_server_type', value)"
      >
        <v-btn v-for="item in TYPE_ITEMS" :key="item.value" :value="item.value">
          {{ item.label }}
        </v-btn>
      </v-btn-toggle>

      <div class="avh-grid">
        <v-text-field
          :model-value="props.config.emby_host"
          :label="hostLabel"
          placeholder="留空自动复用 MoviePilot 已启用的媒体服务器"
          variant="outlined"
          density="comfortable"
          clearable
          class="mb-4"
          @update:model-value="(value: any) => patch('emby_host', value ?? '')"
        />

        <v-text-field
          :model-value="props.config.emby_apikey"
          :type="showKey ? 'text' : 'password'"
          :label="keyLabel"
          placeholder="留空自动复用 MoviePilot 已启用的媒体服务器"
          variant="outlined"
          density="comfortable"
          clearable
          :append-inner-icon="showKey ? 'mdi-eye-off' : 'mdi-eye'"
          @click:append-inner="showKey = !showKey"
          @update:model-value="(value: any) => patch('emby_apikey', value ?? '')"
        />
      </div>

      <div class="text-caption text-medium-emphasis mb-1">目标媒体库筛选</div>
      <div class="avh-filter">
        <v-text-field
          :model-value="props.config.media_library_filter"
          placeholder="留空自动识别专用库；可填库名、库 ID 或路径前缀（逗号分隔）"
          hint="填了就只索引命中的库；一个都不命中时不会退回全部电影库"
          persistent-hint
          variant="outlined"
          density="comfortable"
          clearable
          @update:model-value="(value: any) => patch('media_library_filter', value ?? '')"
        />
        <v-btn
          variant="tonal"
          color="primary"
          prepend-icon="mdi-magnify-scan"
          :loading="probing"
          :disabled="connectionChanged"
          @click="probe"
        >读取媒体库</v-btn>
      </div>

      <div class="text-caption text-medium-emphasis mt-1">
        读取用的是 <strong>已保存</strong> 的地址与密钥；改了地址或密钥请先点「保存修改」。
      </div>

      <div v-if="connectionChanged" role="status" class="text-warning">连接信息已修改，请先保存，再读取媒体库。</div>
      <div v-if="probeError" class="text-caption text-warning mt-2">{{ probeError }}</div>

      <div v-if="libraries.length" class="avh-libs mt-3">
        <div class="avh-libs__head text-caption text-medium-emphasis">
          检测到 {{ libraries.length }} 个库<template v-if="probedType">（{{ probedType }}）</template>，点一下切换是否索引
        </div>
        <div class="avh-libs__list">
          <button
            v-for="(row, index) in libraries"
            :key="str(row.id) || String(index)"
            type="button"
            class="avh-lib"
            :class="{ 'avh-lib--on': isPicked(row) }"
            @click="toggle(row)"
          >
            <span class="avh-lib__name">{{ str(row.name) || '(未命名库)' }}</span>
            <span class="avh-lib__meta">{{ locationText(row) }}</span>
          </button>
        </div>
      </div>

      <div v-else-if="probedAt" class="text-caption text-medium-emphasis mt-3">
        没有读到媒体库：请检查地址、密钥与类型。
      </div>
    </v-card-text>
  </v-card>

  <v-card variant="tonal" class="avh-panel">
    <v-card-item>
      <template #prepend><v-icon icon="mdi-folder-key-outline" color="primary" /></template>
      <v-card-title>补字幕允许目录</v-card-title>
    </v-card-item>
    <v-card-text>
      <div>勾选媒体库路径或手动添加 MoviePilot 容器内的目录。字幕保存在影片旁，下载和洗版删旧设置保持不变。</div>
      <div class="avh-root-tools my-3">
        <v-btn size="small" color="primary" variant="tonal" :loading="probing"
          :disabled="connectionChanged" @click="probe">读取媒体库目录</v-btn>
        <v-btn size="small" variant="text" :loading="checking" @click="checkRoots">检查已保存目录</v-btn>
      </div>
      <div class="text-caption mb-1" :class="roots.length ? 'text-primary' : 'text-medium-emphasis'" role="status">
        {{ roots.length ? '保存后仅允许以下勾选的 ' + roots.length + ' 个目录' : '未勾选时沿用默认媒体目录和下载规则的保存目录。' }}
      </div>
      <div v-if="checkError" class="text-caption text-warning">{{ checkError }}</div>
      <label v-for="{ path, name } in choices" :key="path" class="avh-root">
        <input type="checkbox" :checked="roots.includes(path)" :aria-label="'允许补字幕 ' + path"
          :disabled="!validSubtitleRoot(path) && !roots.includes(path)" @change="toggleRoot(path)" />
        <span class="avh-root__path">
          <strong>{{ path }}</strong>
          <span class="d-block text-caption text-medium-emphasis">{{ name }}
            <span v-if="!validSubtitleRoot(path)" class="text-warning"> · 请填写具体的容器内目录</span>
            <span v-else-if="status.has(path)" :class="status.get(path) ? 'text-warning' : 'text-primary'">
              · {{ status.get(path) || '可读写' }}
            </span>
            <span v-else-if="roots.includes(path)" class="text-primary"> · 保存后检查权限</span>
          </span>
        </span>
      </label>
      <div class="avh-root-tools mt-3">
        <v-text-field v-model="inputRoot" label="手动添加目录" placeholder="/data/media/av"
          :error-messages="inputRoot.trim() && !validSubtitleRoot(rootPath) ? '请输入具体的绝对路径，不能使用根目录或上级路径' : ''"
          hide-details="auto" variant="outlined" density="compact" @keydown.enter.prevent="addRoot" />
        <v-btn variant="tonal" color="primary" :disabled="!validSubtitleRoot(rootPath) || roots.includes(rootPath)"
          @click="addRoot">添加</v-btn>
      </div>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.avh-root-tools, .avh-root { display: flex; gap: 8px; align-items: center; }
.avh-root-tools { flex-wrap: wrap; }
.avh-root-tools .v-input { flex: 1 1 210px; }
.avh-root { padding: 8px 4px; cursor: pointer; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .1); }
.avh-root input { appearance: auto; flex: 0 0 18px; width: 18px; height: 18px; margin-inline-end: 6px; accent-color: rgb(var(--v-theme-primary)); }
.avh-root__path { min-width: 0; overflow-wrap: anywhere; }
.avh-panel {
  margin-bottom: 12px;
}

.avh-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 12px 16px;
}

/* 筛选串 + 「读取媒体库」按钮：窄屏自然折行 */
.avh-filter {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
}

.avh-filter > :first-child {
  flex: 1 1 320px;
  min-width: 0;
}

.avh-libs__head {
  margin-bottom: 6px;
}

.avh-libs__list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* 库芯片：未选 = 描边；已选 = 主色填充。颜色全部走主题语义色。 */
.avh-lib {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-width: 320px;
  padding: 6px 10px;
  text-align: left;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.18);
  border-radius: 8px;
  background: transparent;
  cursor: pointer;
}

.avh-lib--on {
  border-color: rgba(var(--v-theme-primary), 0.6);
  background: rgba(var(--v-theme-primary), 0.16);
}

.avh-lib__name {
  font-size: 12.5px;
  font-weight: 600;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.avh-lib__meta {
  font-size: 11.5px;
  color: rgba(var(--v-theme-on-surface), 0.55);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
</style>
