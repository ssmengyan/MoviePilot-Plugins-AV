/**
 * 全局搜索弹层的**请求会话**（FND-014）。
 *
 * 以前 `SearchDialog.vue` 的 `search()` 直接写 `movies` / `actors` / `loading` / `error`：
 * 连续换关键词、或关掉弹窗再用新词打开时，**旧的慢响应回来会覆盖新结果**（甚至把
 * `loading` 提前关掉）。用户看到的是"结果和输入框里的词对不上"，点下去就下错片。
 *
 * 这里把状态与请求绑在一起，只认**最后一次发起**的那次查询：
 * - `run(kw)` 递增序号，响应落地与 `finally` 都校验 `token === seq`；
 * - `reset()`（关闭弹窗）也递增序号 —— 在飞的响应直接作废，不会把已清空的结果填回来。
 *
 * 纯逻辑，不碰 DOM，`tests/search-session.test.ts` 用受控的 deferred 直接验证乱序返回。
 */
import { ref, type Ref } from 'vue'

/** 搜索结果里的演员（弹窗只画三个字段）。 */
export interface SearchActor {
  name: string
  zh: string
  avatar: string
}

/** 结果行：后端 `_movie()` 的形状，弹窗只挑着画。 */
export type SearchMovie = Record<string, any>

/** 归一后的结果集。 */
export interface SearchPayload {
  movies: SearchMovie[]
  actors: SearchActor[]
}

/**
 * 后端载荷归一：信封/裸数据两种形状都认，业务失败折成一条可展示的错误。
 *
 * :throws Error: `{success:false}` 时抛出后端那句 message（调用方原样展示）
 */
export function normalizeSearchPayload(raw: unknown): SearchPayload {
  const payload: any =
    raw && typeof raw === 'object' && 'data' in (raw as Record<string, unknown>)
      ? (raw as Record<string, any>).data
      : raw
  if (payload && typeof payload === 'object' && payload.success === false) {
    throw new Error(String(payload.message || payload.detail || '搜索失败，请稍后重试'))
  }
  const movies: SearchMovie[] = Array.isArray(payload?.movies)
    ? payload.movies.filter((item: any) => item && typeof item === 'object')
    : []
  const actors: SearchActor[] = Array.isArray(payload?.actors)
    ? payload.actors
        .filter((item: any) => item && typeof item === 'object' && item.name)
        .map((item: any) => ({
          name: String(item.name || ''),
          zh: String(item.zh || ''),
          avatar: String(item.avatar || ''),
        }))
    : []
  return { movies, actors }
}

export interface SearchSessionOptions {
  /** 发一次请求（可以抛异常）。 */
  load: (keyword: string) => Promise<unknown>
  /** 取一次载荷时把响应归一；默认 `normalizeSearchPayload`（业务失败抛错）。 */
  parse?: (raw: unknown) => SearchPayload
  /** 异常 → 一句人话（默认取 `err.message`）。 */
  describeError?: (err: unknown) => string
  /** 成功拿到结果后的副作用（封面预热等）。 */
  onResult?: (payload: SearchPayload) => void
}

export interface SearchSession {
  /** 最后一次发起的关键词（标题用）。 */
  keyword: Ref<string>
  loading: Ref<boolean>
  error: Ref<string>
  movies: Ref<SearchMovie[]>
  actors: Ref<SearchActor[]>
  /** 有没有成功搜过一次（区分"没搜过"与"搜到 0 部"）。 */
  searched: Ref<boolean>
  /** 发起一次搜索；空关键词是空操作。 */
  run: (keyword: unknown) => Promise<void>
  /** 关闭弹窗 / 换会话：清结果，并作废所有在飞响应。 */
  reset: () => void
}

function defaultErrorText(err: unknown): string {
  const message = (err as any)?.message
  return typeof message === 'string' && message.trim() ? message.trim() : String(err ?? '请稍后重试')
}

/** 造一个搜索会话（每个弹窗实例一个）。 */
export function createSearchSession(options: SearchSessionOptions): SearchSession {
  const keyword = ref('')
  const loading = ref(false)
  const error = ref('')
  const movies = ref<SearchMovie[]>([])
  const actors = ref<SearchActor[]>([])
  const searched = ref(false)

  /** 请求序号：只认最新一次（关闭 / 重开也递增，旧响应整份丢弃）。 */
  let seq = 0

  async function run(raw: unknown): Promise<void> {
    const target = String(raw ?? '').trim()
    if (!target) return
    const token = ++seq
    keyword.value = target
    loading.value = true
    error.value = ''
    try {
      const payload = (options.parse || normalizeSearchPayload)(await options.load(target))
      if (token !== seq) return
      movies.value = payload.movies
      actors.value = payload.actors
      searched.value = true
      options.onResult?.(payload)
    } catch (err) {
      if (token !== seq) return
      error.value = (options.describeError || defaultErrorText)(err)
    } finally {
      if (token === seq) loading.value = false
    }
  }

  function reset(): void {
    seq += 1
    loading.value = false
    error.value = ''
    movies.value = []
    actors.value = []
    searched.value = false
  }

  return { keyword, loading, error, movies, actors, searched, run, reset }
}
