/**
 * 插件接口的响应信封解包与"列表请求"的统一落定（FND-004）。
 *
 * 后端这四条路（`GET/DELETE /downloads`、`GET/POST/DELETE /memory`）在**业务失败**时回的是
 * HTTP 200 + `{success:false, message}`（缺 key、记录不存在、状态非法……）。老实现直接读列表：
 * 于是"业务失败"被当成"空列表" —— 表格被清空、空表写进切栏快照、还弹一句绿色的「已移除记录」。
 *
 * 纪律：**先解包、后落定**。业务失败抛 `ApiBusinessError`（消息取后端给的那句），
 * `runListRequest()` 只在拿到回执之后才调 `apply()` / 写快照 —— 失败时旧表与旧快照原样保留，
 * 调用方只需 `catch` 后弹一条 warning。
 *
 * 为什么不塞进 `usePluginApi.ts`：那边是「请求器 + 通用 unwrap」，被所有视图共用；
 * 这一层是「插件列表端点的落定纪律」，只服务下载历史/影片记忆，放在自己的文件里便于单测，
 * 也不去动共享文件的既有语义。
 */
import { apiMessage, unwrap } from './usePluginApi'

/**
 * 业务失败（HTTP 200 + `success:false`）。
 *
 * 继承 `Error` 是为了让调用方沿用现有的 `try/catch` + `errorText(err)`：
 * `errorText()` 会先读 `payload.message`，所以后端那句原文不会被包装掉。
 */
export class ApiBusinessError extends Error {
  /** 原始回执（`errorText()` 从它的 `message` / `data.message` 取文案）。 */
  readonly payload: unknown

  constructor(message: string, payload: unknown = null) {
    super(message)
    this.name = 'ApiBusinessError'
    this.payload = payload
  }
}

/** 这一层对象是不是 `{success:false}` 回执；是就带上后端给的原因。 */
function businessFailure(value: unknown): { failed: boolean; message: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { failed: false, message: '' }
  }
  const record = value as Record<string, any>
  if (record.success === false) return { failed: true, message: apiMessage(record) }
  return { failed: false, message: '' }
}

/**
 * 解开插件响应信封：信封 / 裸数据都认（与 `unwrap()` 同一套容错），
 * 但 `success === false` 一律抛 `ApiBusinessError`。
 *
 * 两层都查：宿主若把信封套成 `{success:true, data:{success:false}}`（旧形态），
 * `unwrap()` 只看外层就漏了内层的业务失败。
 */
export function unwrapResult<T = any>(response: unknown): T {
  const outer = businessFailure(response)
  if (outer.failed) {
    throw new ApiBusinessError(outer.message || '操作失败（后端未给原因）', response)
  }
  const payload = unwrap<T>(response)
  const inner = businessFailure(payload)
  if (inner.failed) {
    throw new ApiBusinessError(inner.message || '操作失败（后端未给原因）', payload)
  }
  return payload
}

/** 切栏快照的最小接口（`sharedViewCache()` 的返回值天然满足）。 */
export interface ListSnapshotCache<T, C> {
  set(value: { items: T[]; counts: C | null }): void
  invalidate(): void
}

export interface ListRequestOptions<T, C> {
  /** 把回执解析成列表（`parseDownloadList` / `parseMemoryList`）。 */
  parse: (raw: unknown) => { items: T[]; counts: C | null }
  /**
   * 成功回执的落定点：**只有**请求与解包都成功才会被调用。
   *
   * 视图在这里写自己的响应式状态（`items` / `loaded` …）；失败时一个字都不写，
   * 于是旧表原样留在界面上。
   */
  apply: (parsed: { items: T[]; counts: C | null }) => void
  /** 切栏快照：成功才写（`refresh` 时先失效再写回）。失败一律不碰。 */
  cache?: ListSnapshotCache<T, C> | null
  /** `true` = 用户明确要求看最新（删记录 / 改记忆）：先 `invalidate()` 再 `set()`。 */
  refresh?: boolean
  /** 成功后的附加动作（如「忘掉记录」顺带失效下载台账快照）。**失败不调**。 */
  after?: () => void
}

/**
 * 发一次列表请求并落定：解包 → `apply` → `after` → 写快照。
 *
 * 失败时抛（`ApiBusinessError` 或网络/宿主异常），**不**调 `apply` / `after`、**不**写快照。
 *
 * :param request: 实际发请求的闭包（`() => client.get('plugin/downloads')`）
 */
export async function runListRequest<T, C>(
  request: () => Promise<unknown>,
  options: ListRequestOptions<T, C>,
): Promise<{ items: T[]; counts: C | null }> {
  const parsed = options.parse(unwrapResult(await request()))
  options.apply(parsed)
  if (options.after) options.after()
  if (options.cache) {
    if (options.refresh) options.cache.invalidate()
    options.cache.set({ items: parsed.items, counts: parsed.counts })
  }
  return parsed
}
