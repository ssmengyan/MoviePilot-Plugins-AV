import { describe, expect, it, vi } from 'vitest'
import { createJavdbAuthChecker } from '../src/composables/javdbAuth'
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
    expect(checker.loginError.value).toBe('auth failed')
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
