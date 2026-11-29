import { parse } from '@vue/compiler-sfc'
import { describe, expect, it, vi } from 'vitest'
import { createLibraryRefresher } from '../src/composables/libraryRefresh'
import { createJavdbAuthChecker, parseJavdbAuthPayload } from '../src/composables/javdbAuth'
import type { PluginApi } from '../src/composables/usePluginApi'
import searchDialogSrc from '../src/components/detail/SearchDialog.vue?raw'
import consoleSrc from '../src/components/Console.vue?raw'
import numCardSrc from '../src/components/common/NumCard.vue?raw'

describe('Library 元数据重刷（createLibraryRefresher）', () => {
  it('按 itemId 防重入，不同 itemId 可并发，失败后释放锁并提示 warning', async () => {
    let resolveFirst!: (val: unknown) => void
    const firstPromise = new Promise(resolve => {
      resolveFirst = resolve
    })
    const post = vi
      .fn()
      .mockImplementationOnce(() => firstPromise)
      .mockResolvedValueOnce({ success: false, message: 'Emby HTTP 500' })
      .mockResolvedValueOnce({ success: true, message: '已通知 Emby 重刷元数据' })

    const toast = { success: vi.fn(), warning: vi.fn() }
    const api: PluginApi = { get: vi.fn(), post }
    const refresher = createLibraryRefresher(() => api, toast)

    // 同一条目并发点击应被拦截
    const p1 = refresher.refreshItem('1001')
    expect(refresher.isRefreshing('1001')).toBe(true)
    expect(await refresher.refreshItem('1001')).toBe(false)
    expect(post).toHaveBeenCalledTimes(1)

    // 不同条目互不阻塞
    const ok2 = await refresher.refreshItem('1002')
    expect(ok2).toBe(false)
    expect(toast.warning).toHaveBeenCalledWith('Emby HTTP 500')
    expect(refresher.isRefreshing('1002')).toBe(false)

    // 第一条完成释放锁
    resolveFirst({ success: true, message: '已通知 Emby 重刷元数据' })
    expect(await p1).toBe(true)
    expect(refresher.isRefreshing('1001')).toBe(false)
    expect(toast.success).toHaveBeenCalledWith('已通知 Emby 重刷元数据')
    expect(post).toHaveBeenCalledWith('plugin/library/refresh', { id: '1001' })

    // 失败后可重试
    expect(await refresher.refreshItem('1002')).toBe(true)
  })
})

describe('JavDB 登录态检测（createJavdbAuthChecker）', () => {
  it('parseJavdbAuthPayload 正确区分有效 / 失效 / 未就绪 / 失败', () => {
    expect(parseJavdbAuthPayload({ success: true, logged_in: true, javdb_ready: true }).status).toBe('valid')
    expect(parseJavdbAuthPayload({ success: true, logged_in: false, javdb_ready: true }).status).toBe('invalid')
    expect(parseJavdbAuthPayload({ success: true, logged_in: false, javdb_ready: false }).status).toBe('unavailable')
    expect(parseJavdbAuthPayload({ success: false, message: '超时' }).status).toBe('error')
  })

  it('手动检测携带 ?fresh=1，静默检测不带参数', async () => {
    const get = vi
      .fn()
      .mockResolvedValueOnce({ success: true, logged_in: false, javdb_ready: true, message: '请登录' })
      .mockResolvedValueOnce({ success: true, logged_in: true, javdb_ready: true, message: '已登录' })
    const toast = { success: vi.fn(), warning: vi.fn() }
    const checker = createJavdbAuthChecker(() => ({ get, post: vi.fn() }), toast)

    const silent = await checker.check(false)
    expect(get).toHaveBeenNthCalledWith(1, 'plugin/javdb/auth', undefined)
    expect(silent.status).toBe('invalid')
    expect(toast.warning).not.toHaveBeenCalled()

    const manual = await checker.check(true)
    expect(get).toHaveBeenNthCalledWith(2, 'plugin/javdb/auth', { params: { fresh: 1 } })
    expect(manual.status).toBe('valid')
    expect(toast.success).toHaveBeenCalledWith('已登录')
  })
})

describe('前端 SFC 契约与红线守卫', () => {
  it('SearchDialog 使用 props :keyword + :search-nonce 与 immediate watch，Console 不再通过 ref 调用 search', () => {
    const searchSfc = parse(searchDialogSrc).descriptor
    expect(searchSfc.scriptSetup?.content).toContain('keyword?: string')
    expect(searchSfc.scriptSetup?.content).toContain('searchNonce?: number')
    expect(searchSfc.scriptSetup?.content).toContain('immediate: true')

    expect(consoleSrc).not.toContain('searchDialog.value')
    expect(consoleSrc).toContain(':keyword="searchKeyword"')
    expect(consoleSrc).toContain(':search-nonce="searchNonce"')
    expect(consoleSrc).toContain('defineAsyncComponent')
    expect(consoleSrc).not.toContain('sectionDirtyEx')
  })

  it('NumCard 模板与状态类型不再包含 states.scrape / unscraped 与「未刮」角标', () => {
    const numCard = parse(numCardSrc).descriptor
    const templateNoComments = (numCard.template?.content || '').replace(/<!--[\s\S]*?-->/g, '')
    expect(templateNoComments).not.toContain('unscraped')
    expect(templateNoComments).not.toContain('未刮')
    expect(templateNoComments).not.toContain('states?.scrape')
    expect(numCard.scriptSetup?.content).not.toContain('unscraped')
    expect(numCard.scriptSetup?.content).not.toContain('scrape?:')
    expect(numCard.styles.map(s => s.content).join('\n')).not.toContain('avh-badge--unscraped')
  })
})
