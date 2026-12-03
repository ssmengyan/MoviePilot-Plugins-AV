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

export interface JavdbLoginOptions {
  /** 是否顺手打开 javdb-cli 的 `auto_relogin`（Token 过期自动重登）。 */
  autoRelogin?: boolean
  /** 设置台里刚填、还没保存的代理草稿：带上它就能一次搞定首次配置。 */
  proxy?: string
}

/** 登录结果：`ok` 只看后端判定，`message` 是可以直接展示的中文文案。 */
export interface JavdbLoginResult {
  ok: boolean
  message: string
}

/**
 * JavDB 登录态检测器（`GET plugin/javdb/auth`）与账号登录（`POST plugin/javdb/login`）。
 *
 * - `check(false)`：优先读后端 60s 内存缓存（挂载时静默初始化用）；
 * - `check(true)`：强制实测（用户点「检测登录态」按钮时用，带 toast 反馈）；
 * - `login()`：账号密码登录，成功后直接把 `state` 改成有效，省掉再点一次检测。
 *
 * 密码只在这一个函数里短暂经过，**绝不写进 state / 日志 / 本地存储**，调用方拿到结果后
 * 应立即清空输入框。
 */
export function createJavdbAuthChecker(
  getApi: () => PluginApi | null | undefined,
  toast?: HostToast | null,
) {
  const checking = ref(false)
  const loggingIn = ref(false)
  const loginError = ref('')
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

  /**
   * 账号密码登录（`POST plugin/javdb/login`）。
   *
   * 空入参直接拦在本地（不浪费一次往返）；成功后立刻把 `state` 置为有效，并把后端回执里
   * 的 `checked_at` 一起收进来，界面上的「检测于 …」不必再手动刷新。
   */
  async function login(
    username: string,
    password: string,
    options: JavdbLoginOptions = {},
  ): Promise<JavdbLoginResult> {
    const user = String(username ?? '').trim()
    const pwd = String(password ?? '')
    if (!user || !pwd) {
      loginError.value = '请填写账号和密码'
      return { ok: false, message: loginError.value }
    }
    if (loggingIn.value) {
      return { ok: false, message: '登录请求进行中，请稍候' }
    }
    const client = getApi()
    if (!client || typeof client.post !== 'function') {
      loginError.value = '宿主 api 不可用，无法登录'
      return { ok: false, message: loginError.value }
    }
    loggingIn.value = true
    loginError.value = ''
    try {
      const body: Record<string, unknown> = { username: user, password: pwd }
      if (typeof options.autoRelogin === 'boolean') body.autoRelogin = options.autoRelogin
      const proxy = String(options.proxy ?? '').trim()
      if (proxy) body.proxy = proxy
      const res: any = await client.post('plugin/javdb/login', body)
      const payload = unwrap<any>(res)
      const src = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>
      const ok = src.success === true || src.ok === true
      const detail = String(src.detail ?? '').trim()
      const message = String(src.message ?? '').trim()
      if (ok) {
        const checkedNum = Number(src.checked_at)
        state.value = {
          status: 'valid',
          loggedIn: true,
          javdbReady: true,
          checkedAt: Number.isFinite(checkedNum) && checkedNum > 0 ? checkedNum : undefined,
          message: message || 'JavDB 登录成功',
          detail,
        }
        loginError.value = ''
        return { ok: true, message: state.value.message }
      }
      const text = detail || message || '登录失败：账号或密码错误，或代理不可达'
      loginError.value = text
      state.value = {
        status: state.value.status === 'unavailable' ? 'unavailable' : 'invalid',
        loggedIn: false,
        javdbReady: state.value.javdbReady,
        checkedAt: state.value.checkedAt,
        message: text,
        detail,
      }
      return { ok: false, message: text }
    } catch (err) {
      const text = `登录失败：${errorText(err)}`
      loginError.value = text
      return { ok: false, message: text }
    } finally {
      loggingIn.value = false
    }
  }

  return { checking, loggingIn, loginError, state, check, login }
}
