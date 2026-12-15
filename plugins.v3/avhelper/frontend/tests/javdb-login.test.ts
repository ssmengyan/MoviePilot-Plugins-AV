import { describe, expect, it, vi } from 'vitest'
import { createJavdbAuthChecker, parseJavdbAuthPayload, webCaptchaText } from '../src/composables/javdbAuth'
import { rankCache } from '../src/composables/discoverCache'
import type { PluginApi } from '../src/composables/usePluginApi'

const PASSWORD = 's3cr3t-Passw0rd'

function makeApi(post: ReturnType<typeof vi.fn>, get = vi.fn()): PluginApi {
  return { get, post } as unknown as PluginApi
}

describe('JavDB 账号登录（createJavdbAuthChecker().login）', () => {
  it('成功后把 state 置为 valid 并带上 checked_at', async () => {
    const post = vi.fn().mockResolvedValue({
      success: true,
      ok: true,
      logged_in: true,
      javdb_ready: true,
      checked_at: 1767225600,
      message: 'JavDB 登录成功',
      detail: 'login ok',
    })
    const checker = createJavdbAuthChecker(() => makeApi(post))

    const res = await checker.login('viewer@example.com', PASSWORD)

    expect(res.ok).toBe(true)
    expect(checker.state.value.status).toBe('valid')
    expect(checker.state.value.loggedIn).toBe(true)
    expect(checker.state.value.javdbReady).toBe(true)
    expect(checker.state.value.checkedAt).toBe(1767225600)
    expect(checker.state.value.message).toBe('JavDB 登录成功')
    expect(checker.loginError.value).toBe('')
    expect(post).toHaveBeenCalledWith('plugin/javdb/login', {
      username: 'viewer@example.com',
      password: PASSWORD,
    })
  })

  it('失败时保留 loginError 且不把状态当成有效', async () => {
    const post = vi.fn().mockResolvedValue({
      success: false,
      ok: false,
      logged_in: false,
      message: '账号或密码错误，或代理不可达',
      detail: 'auth failed',
    })
    const checker = createJavdbAuthChecker(() => makeApi(post))

    const res = await checker.login('viewer@example.com', PASSWORD)

    expect(res.ok).toBe(false)
    // 界面优先用后端给的 message（可操作中文），原始 detail 只作小字附注
    expect(checker.loginError.value).toBe('账号或密码错误，或代理不可达')
    expect(checker.state.value.detail).toBe('auth failed')
    expect(checker.state.value.status).toBe('invalid')
    expect(checker.state.value.loggedIn).toBe(false)
    // 密码绝不能出现在状态里
    expect(JSON.stringify(checker.state.value)).not.toContain(PASSWORD)
  })

  it('空账号 / 空密码在本地就被拦下，不发请求', async () => {
    const post = vi.fn()
    const checker = createJavdbAuthChecker(() => makeApi(post))

    const noUser = await checker.login('   ', PASSWORD)
    expect(noUser.ok).toBe(false)
    expect(checker.loginError.value).toBe('请填写账号和密码')

    const noPwd = await checker.login('viewer@example.com', '')
    expect(noPwd.ok).toBe(false)
    expect(checker.loginError.value).toBe('请填写账号和密码')

    expect(post).not.toHaveBeenCalled()
  })

  it('透传 autoRelogin 与 proxy 草稿（空代理不带字段）', async () => {
    const post = vi.fn().mockResolvedValue({ success: true, ok: true, logged_in: true })
    const checker = createJavdbAuthChecker(() => makeApi(post))

    await checker.login('viewer@example.com', PASSWORD, {
      autoRelogin: false,
      proxy: 'http://proxy.local:7890',
    })
    expect(post).toHaveBeenLastCalledWith('plugin/javdb/login', {
      username: 'viewer@example.com',
      password: PASSWORD,
      autoRelogin: false,
      proxy: 'http://proxy.local:7890',
    })

    await checker.login('viewer@example.com', PASSWORD, { proxy: '  ' })
    expect(post).toHaveBeenLastCalledWith('plugin/javdb/login', {
      username: 'viewer@example.com',
      password: PASSWORD,
    })

    await checker.login('viewer@example.com', PASSWORD)
    expect(post).toHaveBeenLastCalledWith('plugin/javdb/login', {
      username: 'viewer@example.com',
      password: PASSWORD,
    })
  })

  it('请求抛异常时转成可读中文提示', async () => {
    const post = vi.fn().mockRejectedValue(new Error('Network Error'))
    const checker = createJavdbAuthChecker(() => makeApi(post))

    const res = await checker.login('viewer@example.com', PASSWORD)

    expect(res.ok).toBe(false)
    expect(checker.loginError.value).toContain('Network Error')
    expect(checker.loggingIn.value).toBe(false)
  })

  it('并发点击只发一次请求（第二次直接返回提示）', async () => {
    let resolveFirst!: (val: unknown) => void
    const post = vi.fn().mockImplementationOnce(
      () => new Promise(resolve => {
        resolveFirst = resolve
      }),
    )
    const checker = createJavdbAuthChecker(() => makeApi(post))

    const first = checker.login('viewer@example.com', PASSWORD)
    const second = await checker.login('viewer@example.com', PASSWORD)
    expect(second.ok).toBe(false)
    expect(second.message).toContain('请稍候')
    expect(post).toHaveBeenCalledTimes(1)

    resolveFirst({ success: true, ok: true, logged_in: true, message: 'JavDB 登录成功' })
    expect((await first).ok).toBe(true)
    expect(checker.loggingIn.value).toBe(false)
  })

  it('宿主 api 不可用时给出明确提示而不是崩掉', async () => {
    const checker = createJavdbAuthChecker(() => null)
    const res = await checker.login('viewer@example.com', PASSWORD)
    expect(res.ok).toBe(false)
    expect(checker.loginError.value).toContain('宿主 api 不可用')
  })
})

const CAPTCHA_GIF = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='

describe('官网登录与榜单', () => {
  it('用官网表单规则处理全角字符、空格和长度', () => {
    expect(webCaptchaText('ａ Ｂ-1２c9')).toBe('aB12c')
  })

  it('明确选择官网，切换代理后忽略之前的图片', async () => {
    const post = vi.fn().mockResolvedValue({ success: true, source: 'web', captchaKey: 'web:one', image: CAPTCHA_GIF })
    const checker = createJavdbAuthChecker(() => makeApi(post))
    const old = checker.fetchCaptcha('http://draft', 'web')
    expect(post).toHaveBeenCalledWith('plugin/javdb/captcha', { source: 'web', proxy: 'http://draft' })
    checker.clearCaptcha()
    expect(await old).toBe(false)
    expect(checker.captchaKey.value).toBe('')
    expect(await checker.fetchCaptcha('', 'app')).toBe(false)
    expect(await checker.fetchCaptcha('', 'web')).toBe(true)
    expect(checker.webCaptcha.value).toBe(true)
  })

  it('提交失败不覆盖检测结果，成功后清除登录之前的榜单错误', async () => {
    const get = vi.fn().mockResolvedValue({ success: false, reason: 'upgrade_required', javdb_ready: true })
    const post = vi.fn().mockResolvedValueOnce({ success: false, reason: 'session_expired', message: '登录页面过期' })
      .mockResolvedValueOnce({ success: true, source: 'web', logged_in: true })
    const checker = createJavdbAuthChecker(() => makeApi(post, get))
    const key = 'rank:week:fc2'
    rankCache.set(key, { error: '需要登录' })
    await checker.check()
    await checker.login('viewer', PASSWORD, { captchaKey: 'web:one', captcha: 'abcde' })
    expect(checker.state.value.reason).toBe('upgrade_required')
    expect(checker.loginError.value).toBe('登录页面过期')
    expect(rankCache.has(key)).toBe(true)
    await checker.login('viewer', PASSWORD, { captchaKey: 'web:two', captcha: 'xyzab' })
    expect(rankCache.has(key)).toBe(false)
    expect(checker.state.value.status).toBe('valid')
  })
})

describe('JavDB 图形验证码（fetchCaptcha / 带码登录 / token 导入）', () => {
  it('升级拒绝为检测失败，官网取图不产生登录成功或失效状态', async () => {
    const post = vi.fn().mockResolvedValue({ success: true, source: 'web', captchaKey: 'web:once', image: CAPTCHA_GIF })
    const get = vi.fn().mockResolvedValue({ success: false, logged_in: false, javdb_ready: true, reason: 'upgrade_required' })
    const checker = createJavdbAuthChecker(() => makeApi(post, get))
    expect((await checker.check()).status).toBe('error')
    expect(await checker.fetchCaptcha()).toBe(true)
    expect(checker.webCaptcha.value).toBe(true)
    expect(checker.state.value.status).toBe('error')
    checker.clearCaptcha()
    expect(checker.webCaptcha.value).toBe(false)
    expect(checker.captchaKey.value).toBe('')
    expect(checker.captchaExpiresAt.value).toBe(0)
  })

  it('提交不完整的验证码时不发送密码，切换账号失败保留已验证的会话', async () => {
    const get = vi.fn().mockResolvedValue({ success: true, logged_in: true, username: 'saved' })
    const post = vi.fn().mockResolvedValue({ success: false, reason: 'network', message: '网络故障' })
    const checker = createJavdbAuthChecker(() => makeApi(post, get))
    await checker.check()
    await checker.login('new', PASSWORD, { captchaKey: '', captcha: 'abc' })
    expect(post).not.toHaveBeenCalled()
    await checker.login('new', PASSWORD, { captchaKey: 'web:once', captcha: 'abc' })
    expect(checker.loginError.value).toBe('网络故障')
    expect(checker.state.value.account).toBe('saved')
    expect(checker.state.value.status).toBe('valid')
  })

  it('取图成功：image 与 key 都进内存，图片缺失时什么都不渲染', async () => {
    const post = vi.fn().mockResolvedValue({
      success: true,
      captchaKey: 'k-123',
      image: CAPTCHA_GIF,
      expiresIn: 300,
    })
    const checker = createJavdbAuthChecker(() => makeApi(post))

    const ok = await checker.fetchCaptcha('http://proxy.local:7890')
    expect(ok).toBe(true)
    expect(checker.captchaKey.value).toBe('k-123')
    expect(checker.captchaImage.value).toBe(CAPTCHA_GIF)
    expect(checker.captchaExpiresAt.value).toBeGreaterThan(Date.now())
    // 代理草稿随请求走；密码/验证码不写进任何 query
    expect(post).toHaveBeenLastCalledWith('plugin/javdb/captcha', {
      proxy: 'http://proxy.local:7890',
    })

    // 服务端没给 image（协议异常）→ 清空，不渲染 <img>
    post.mockResolvedValueOnce({ success: true, captchaKey: 'k-2' })
    const missing = await checker.fetchCaptcha()
    expect(missing).toBe(false)
    expect(checker.captchaImage.value).toBe('')
    expect(checker.captchaKey.value).toBe('')
    expect(checker.captchaError.value).toContain('没有返回图片')
  })

  it('取图失败：把后端 message 原样交给面板，并清掉旧 key', async () => {
    const post = vi.fn().mockResolvedValue({
      success: false,
      reason: 'network',
      message: '连不上 JavDB：检查代理与网络后重试',
      detail: 'URLError: timed out',
    })
    const checker = createJavdbAuthChecker(() => makeApi(post))

    const ok = await checker.fetchCaptcha()
    expect(ok).toBe(false)
    expect(checker.captchaKey.value).toBe('')
    expect(checker.captchaImage.value).toBe('')
    expect(checker.captchaError.value).toContain('连不上 JavDB')
  })

  it('带码登录：captchaKey / captcha 一起提交，成功后记下账号', async () => {
    const post = vi.fn().mockResolvedValue({
      success: true,
      ok: true,
      logged_in: true,
      checked_at: 1767225600,
      username: 'ssmengyan',
      message: 'JavDB 登录成功',
    })
    const checker = createJavdbAuthChecker(() => makeApi(post))

    const res = await checker.login('viewer@example.com', PASSWORD, {
      autoRelogin: false,
      captchaKey: 'k-123',
      captcha: 'abcd',
    })

    expect(res.ok).toBe(true)
    expect(post).toHaveBeenLastCalledWith('plugin/javdb/login', {
      username: 'viewer@example.com',
      password: PASSWORD,
      autoRelogin: false,
      captchaKey: 'k-123',
      captcha: 'abcd',
    })
    expect(checker.state.value.account).toBe('ssmengyan')
    expect(checker.state.value.checkedAt).toBe(1767225600)
  })

  it('验证码错误：结果带 reason，面板据此换图', async () => {
    const post = vi.fn().mockResolvedValue({
      success: false,
      ok: false,
      logged_in: false,
      reason: 'invalid_captcha',
      message: '验证码错误或已过期，点「换一张」重新取图后再登录。',
      detail: 'InvalidCaptcha: 验证码错误，请重新输入',
    })
    const checker = createJavdbAuthChecker(() => makeApi(post))

    const res = await checker.login('viewer@example.com', PASSWORD, {
      captchaKey: 'k-old',
      captcha: 'zzzz',
    })
    expect(res.ok).toBe(false)
    expect(res.reason).toBe('invalid_captcha')
    expect(res.message).toContain('换一张')
    expect(checker.state.value.status).toBe('invalid')
    expect(JSON.stringify(checker.state.value)).not.toContain(PASSWORD)
  })

  it('token 导入：只发 token 与代理草稿，成功后更新账号', async () => {
    const post = vi.fn().mockResolvedValue({
      success: true,
      ok: true,
      logged_in: true,
      username: 'ssmengyan',
      message: 'JavDB 登录成功',
    })
    const checker = createJavdbAuthChecker(() => makeApi(post))
    const token = 'aaa.bbb.ccc'

    const res = await checker.importToken(`  ${token}  `, '')
    expect(res.ok).toBe(true)
    expect(post).toHaveBeenLastCalledWith('plugin/javdb/token', { token })
    expect(checker.state.value.account).toBe('ssmengyan')
    expect(checker.loginError.value).toBe('')
  })

  it('token 为空时本地拦下，不发请求', async () => {
    const post = vi.fn()
    const checker = createJavdbAuthChecker(() => makeApi(post))
    const res = await checker.importToken('   ')
    expect(res.ok).toBe(false)
    expect(checker.loginError.value).toContain('请粘贴')
    expect(post).not.toHaveBeenCalled()
  })
})

describe('parseJavdbAuthPayload 的账号字段', () => {
  it('已登录时把 username 带进 state.account', () => {
    const state = parseJavdbAuthPayload({
      success: true,
      logged_in: true,
      javdb_ready: true,
      username: 'ssmengyan',
      message: 'JavDB 已登录',
    })
    expect(state.account).toBe('ssmengyan')
  })

  it('未登录时 account 为空（不残留上一个账号）', () => {
    const state = parseJavdbAuthPayload({ success: true, logged_in: false })
    expect(state.account).toBe('')
    expect(state.status).toBe('invalid')
  })
})
