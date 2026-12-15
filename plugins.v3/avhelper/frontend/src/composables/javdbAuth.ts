import { ref } from 'vue'
import { errorText, unwrap, type HostToast, type PluginApi } from './usePluginApi'
import { resetRanksAfterLogin } from './discoverCache'

/** 官网表单接受最多 5 个英文字母或数字。全角输入与官网使用相同的归一化规则。 */
export function webCaptchaText(value: string): string {
  return value.normalize('NFKC').replace(/[^A-Za-z0-9]/g, '').slice(0, 5)
}

export type JavdbAuthStatus = 'unknown' | 'valid' | 'invalid' | 'unavailable' | 'error'

export interface JavdbAuthState {
  status: JavdbAuthStatus
  reason?: string
  loggedIn: boolean
  javdbReady: boolean
  checkedAt?: number
  /** 已登录账号（后端从 `javdb auth check` 的 `ok\t<id>\t<name>` 或登录回执里解析）。 */
  account: string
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
      account: '',
      message: '未收到有效的登录态检测响应',
      detail: '',
    }
  }
  const src = raw as Record<string, unknown>
  const checkedNum = Number(src.checked_at)
  const checkedAt = Number.isFinite(checkedNum) && checkedNum > 0 ? checkedNum : undefined
  const detail = String(src.detail ?? '').trim()
  const message = String(src.message ?? '').trim()
  const account = String(src.username ?? src.account ?? '').trim()

  const reason = String(src.reason ?? '')
  if (src.success === false || reason === 'upgrade_required') {
    return {
      status: 'error',
      reason,
      loggedIn: false,
      javdbReady: src.javdb_ready === true,
      checkedAt,
      account: '',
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
      account: '',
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
      account,
      message: message || 'JavDB 登录态有效',
      detail,
    }
  }
  return {
    status: 'invalid',
    loggedIn: false,
    javdbReady: true,
    checkedAt,
    account: '',
    message: message || 'JavDB 登录已失效，请到设置台用图形验证码重新登录',
    detail,
  }
}

export interface JavdbLoginOptions {
  /** 是否顺手打开 javdb-cli 的 `auto_relogin`（Token 过期自动重登）：默认关，见面板说明。 */
  autoRelogin?: boolean
  /** 设置台里刚填、还没保存的代理草稿：带上它就能一次搞定首次配置。 */
  proxy?: string
  /** 图形验证码的 key（`POST plugin/javdb/captcha` 的 `captchaKey`）。 */
  captchaKey?: string
  /** 用户看图填的验证码。 */
  captcha?: string
}

/** 登录结果：`ok` 只看后端判定，`message` 是可以直接展示的中文文案。 */
export interface JavdbLoginResult {
  ok: boolean
  /** 失败分档：invalid_captcha / upgrade_required / bad_credentials / network / write_failed … */
  reason: string
  message: string
}

/** 一张验证码图：`image` 是 data URI，`key` 提交登录时原样带回。 */
export interface JavdbCaptcha {
  key: string
  image: string
  /** 过期时刻（毫秒时间戳；后端给 300 秒）。 */
  expiresAt: number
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
  const captchaKey = ref('')
  const webCaptcha = ref(false)
  const captchaImage = ref('')
  const captchaExpiresAt = ref(0)
  const captchaLoading = ref(false)
  const captchaError = ref('')
  let captchaRevision = 0
  let loginRevision = 0
  const state = ref<JavdbAuthState>({
    status: 'unknown',
    loggedIn: false,
    javdbReady: true,
    account: '',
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
    const revision = loginRevision
    try {
      const res: any = await client.get(
        'plugin/javdb/auth',
        fresh ? { params: { fresh: 1 } } : undefined,
      )
      const payload = unwrap<any>(res)
      if (revision !== loginRevision) return state.value
      const parsed = parseJavdbAuthPayload(payload)
      state.value = parsed
      if (fresh) {
        if (parsed.status === 'valid') toast?.success?.(parsed.message)
        else toast?.warning?.(parsed.message)
      }
      return parsed
    } catch (err) {
      if (revision !== loginRevision) return state.value
      const msg = errorText(err)
      const next: JavdbAuthState = {
        status: 'error',
        loggedIn: false,
        javdbReady: false,
        account: '',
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
   * 取一张图形验证码（`POST plugin/javdb/captcha`）。
   *
   * 图片只在内存里以 data URI 形式过一下，**不缓存、不落本地存储**；`image` 缺失时什么都不渲染
   * （避免把「破图」当成可用的验证码）。空 `proxy` 不带字段（后端用自己的配置）。
   */
  async function fetchCaptcha(proxy = '', source?: 'web' | 'app'): Promise<boolean> {
    if (captchaLoading.value) return false
    const client = getApi()
    if (!client || typeof client.post !== 'function') {
      captchaError.value = '宿主 api 不可用，无法获取验证码'
      return false
    }
    clearCaptcha()
    captchaLoading.value = true
    const revision = captchaRevision
    try {
      const body: Record<string, unknown> = {}
      if (source) body.source = source
      const value = String(proxy ?? '').trim()
      if (value) body.proxy = value
      const res: any = await client.post('plugin/javdb/captcha', body)
      if (revision !== captchaRevision) return false
      const payload = unwrap<any>(res)
      const src = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>
      const image = String(src.image ?? '').trim()
      const key = String(src.captchaKey ?? src.captcha_key ?? '').trim()
      if (src.success === false || !image || !key) {
        captchaError.value = String(src.message ?? '').trim() || '取验证码失败：服务端没有返回图片'
        return false
      }
      const ttl = Number(src.expiresIn ?? src.expires_in ?? 0)
      if (source && (src.source ?? 'app') !== source) {
        captchaError.value = '验证码来源与登录方式不一致，请刷新插件后重试。'
        return false
      }
      webCaptcha.value = src.source === 'web'
      captchaKey.value = key
      captchaImage.value = image
      captchaExpiresAt.value = Date.now() + (Number.isFinite(ttl) && ttl > 0 ? ttl : 300) * 1000
      return true
    } catch (err) {
      if (revision === captchaRevision) captchaError.value = `取验证码失败：${errorText(err)}`
      return false
    } finally {
      captchaLoading.value = false
    }
  }

  /** 清掉当前验证码（登录用过 / 失败后要换图时调）。 */
  function clearCaptcha(): void {
    captchaRevision++
    captchaError.value = ''
    webCaptcha.value = false
    captchaKey.value = ''
    captchaImage.value = ''
    captchaExpiresAt.value = 0
  }

  /** 把一次成功结果写入 state（登录 / 导入 token 共用），返回新的 state。 */
  function applySuccess(src: Record<string, unknown>, fallback: string): JavdbAuthState {
    loginRevision++
    clearCaptcha()
    resetRanksAfterLogin()
    const checkedNum = Number(src.checked_at)
    state.value = {
      status: 'valid',
      loggedIn: true,
      javdbReady: true,
      checkedAt: Number.isFinite(checkedNum) && checkedNum > 0 ? checkedNum : undefined,
      account: String(src.username ?? src.account ?? '').trim(),
      message: String(src.message ?? '').trim() || fallback,
      detail: String(src.detail ?? '').trim(),
    }
    loginError.value = ''
    return state.value
  }

  /** 把一次失败写入 state：`message` 是后端给的可操作文案，`detail` 是脱敏后的原始原因。 */
  function applyFailure(src: Record<string, unknown>, fallback: string): JavdbLoginResult {
    const detail = String(src.detail ?? '').trim()
    const message = String(src.message ?? '').trim()
    const text = message || detail || fallback
    const reason = String(src.reason ?? '').trim()
    loginError.value = text
    // 本次提交的错误只显示在表单内，不覆盖已检测到的会话状态。
    if (state.value.status !== 'unknown') return { ok: false, reason, message: text }
    const failed = ['upgrade_required', 'timeout', 'network', 'protocol', 'web_denied', 'rate_limited', 'write_failed'].includes(reason)
    state.value = {
      status: failed ? 'error' : 'invalid',
      reason,
      loggedIn: false,
      javdbReady: state.value.javdbReady,
      checkedAt: state.value.checkedAt,
      account: '',
      message: text,
      detail,
    }
    return { ok: false, reason, message: text }
  }

  /**
   * 登录 JavDB（`POST plugin/javdb/login`）。
   *
   * 带 `captchaKey` / `captcha` 时走两步验证码登录；两个都不带时是旧的命令行登录（回退分支）。
   * 空入参直接拦在本地（不浪费一次往返）；成功后把 `state` 置为有效并带上账号与 `checked_at`。
   * 密码只在这个函数里短暂经过，**绝不写进 state / 日志 / 本地存储**，调用方拿到结果后
   * 应立即清空输入框。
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
      return { ok: false, reason: 'invalid_input', message: loginError.value }
    }
    if (loggingIn.value) {
      return { ok: false, reason: 'busy', message: '登录请求进行中，请稍候' }
    }
    const client = getApi()
    if (!client || typeof client.post !== 'function') {
      loginError.value = '宿主 api 不可用，无法登录'
      return { ok: false, reason: 'error', message: loginError.value }
    }
    loggingIn.value = true
    loginError.value = ''
    try {
      const body: Record<string, unknown> = { username: user, password: pwd }
      if (typeof options.autoRelogin === 'boolean') body.autoRelogin = options.autoRelogin
      const proxy = String(options.proxy ?? '').trim()
      if (proxy) body.proxy = proxy
      const key = String(options.captchaKey ?? '').trim()
      const code = String(options.captcha ?? '').trim()
      if ((options.captchaKey !== undefined || options.captcha !== undefined) && (!key || !code)) {
        loginError.value = '验证码不完整，请重新取图并填写验证码。'
        return { ok: false, reason: 'invalid_captcha', message: loginError.value }
      }
      if (key && code) {
        body.captchaKey = key
        body.captcha = code
      }
      const res: any = await client.post('plugin/javdb/login', body)
      const payload = unwrap<any>(res)
      const src = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>
      if (src.success === true || src.ok === true) {
        const next = applySuccess(src, 'JavDB 登录成功')
        return { ok: true, reason: '', message: next.message }
      }
      return applyFailure(src, '登录失败：检查账号密码与代理')
    } catch (err) {
      const text = `登录失败：${errorText(err)}`
      loginError.value = text
      return { ok: false, reason: 'network', message: text }
    } finally {
      loggingIn.value = false
    }
  }

  /**
   * 高级回退：粘贴 token 导入（`POST plugin/javdb/token`，与验证码登录共用写盘器与复核）。
   * token 只在这一次请求里出现，不写 state / 本地存储。
   */
  async function importToken(token: string, proxy = ''): Promise<JavdbLoginResult> {
    const value = String(token ?? '').trim()
    if (!value) {
      loginError.value = '请粘贴 JavDB 登录 token'
      return { ok: false, reason: 'invalid_input', message: loginError.value }
    }
    if (loggingIn.value) {
      return { ok: false, reason: 'busy', message: '登录请求进行中，请稍候' }
    }
    const client = getApi()
    if (!client || typeof client.post !== 'function') {
      loginError.value = '宿主 api 不可用，无法导入'
      return { ok: false, reason: 'error', message: loginError.value }
    }
    loggingIn.value = true
    loginError.value = ''
    try {
      const body: Record<string, unknown> = { token: value }
      const draft = String(proxy ?? '').trim()
      if (draft) body.proxy = draft
      const res: any = await client.post('plugin/javdb/token', body)
      const payload = unwrap<any>(res)
      const src = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>
      if (src.success === true || src.ok === true) {
        const next = applySuccess(src, 'JavDB 登录成功')
        return { ok: true, reason: '', message: next.message }
      }
      return applyFailure(src, '导入失败：token 无效或已过期')
    } catch (err) {
      const text = `导入失败：${errorText(err)}`
      loginError.value = text
      return { ok: false, reason: 'network', message: text }
    } finally {
      loggingIn.value = false
    }
  }

  return {
    checking,
    loggingIn,
    loginError,
    state,
    captchaKey,
    webCaptcha,
    captchaImage,
    captchaExpiresAt,
    captchaLoading,
    captchaError,
    check,
    login,
    importToken,
    fetchCaptcha,
    clearCaptcha,
  }
}
