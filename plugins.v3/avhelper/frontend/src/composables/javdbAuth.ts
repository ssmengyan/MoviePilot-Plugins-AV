import { ref } from 'vue'
import { errorText, unwrap, type HostToast, type PluginApi } from './usePluginApi'

export type JavdbAuthStatus = 'unknown' | 'valid' | 'invalid' | 'unavailable' | 'error'

export interface JavdbAuthState {
  status: JavdbAuthStatus
  loggedIn: boolean
  javdbReady: boolean
  checkedAt?: number
  message: string
  detail: string
}

/** 解析 `GET / POST plugin/javdb/auth` 返回体。 */
export function parseJavdbAuthPayload(raw: unknown): JavdbAuthState {
  if (!raw || typeof raw !== 'object') {
    return {
      status: 'error',
      loggedIn: false,
      javdbReady: false,
      message: '未收到有效的登录态检测响应',
      detail: '',
    }
  }
  const src = raw as Record<string, unknown>
  const checkedNum = Number(src.checked_at)
  const checkedAt = Number.isFinite(checkedNum) && checkedNum > 0 ? checkedNum : undefined
  const detail = String(src.detail ?? '').trim()
  const message = String(src.message ?? '').trim()

  if (src.success === false) {
    return {
      status: 'error',
      loggedIn: false,
      javdbReady: src.javdb_ready === true,
      checkedAt,
      message: message || '检测登录态失败',
      detail,
    }
  }
  if (src.javdb_ready === false) {
    return {
      status: 'unavailable',
      loggedIn: false,
      javdbReady: false,
      checkedAt,
      message: message || 'javdb 二进制尚未就绪',
      detail,
    }
  }
  if (src.logged_in === true) {
    return {
      status: 'valid',
      loggedIn: true,
      javdbReady: true,
      checkedAt,
      message: message || 'JavDB 登录态有效',
      detail,
    }
  }
  return {
    status: 'invalid',
    loggedIn: false,
    javdbReady: true,
    checkedAt,
    message: message || 'JavDB 登录态已失效，请在容器内执行 javdb auth login',
    detail,
  }
}

/**
 * JavDB 登录态检测器（`GET plugin/javdb/auth`）。
 *
 * - `fresh=false`：优先读后端 60s 内存缓存（挂载时静默初始化用）；
 * - `fresh=true`：强制实测（用户点「检测登录态」按钮时用，带 toast 反馈）。
 */
export function createJavdbAuthChecker(
  getApi: () => PluginApi | null | undefined,
  toast?: HostToast | null,
) {
  const checking = ref(false)
  const state = ref<JavdbAuthState>({
    status: 'unknown',
    loggedIn: false,
    javdbReady: true,
    message: '尚未检测',
    detail: '',
  })

  async function check(fresh = false): Promise<JavdbAuthState> {
    if (checking.value) return state.value
    const client = getApi()
    if (!client || typeof client.get !== 'function') {
      if (fresh) toast?.warning?.('宿主 api 不可用')
      return state.value
    }
    checking.value = true
    try {
      const res: any = await client.get(
        'plugin/javdb/auth',
        fresh ? { params: { fresh: 1 } } : undefined,
      )
      const payload = unwrap<any>(res)
      const parsed = parseJavdbAuthPayload(payload)
      state.value = parsed
      if (fresh) {
        if (parsed.status === 'valid') toast?.success?.(parsed.message)
        else toast?.warning?.(parsed.message)
      }
      return parsed
    } catch (err) {
      const msg = errorText(err)
      const next: JavdbAuthState = {
        status: 'error',
        loggedIn: false,
        javdbReady: false,
        message: `检测登录态失败：${msg}`,
        detail: '',
      }
      state.value = next
      if (fresh) toast?.warning?.(next.message)
      return next
    } finally {
      checking.value = false
    }
  }

  return { checking, state, check }
}
