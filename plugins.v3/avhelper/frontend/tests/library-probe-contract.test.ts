/**
 * 设置台「读取媒体库」的请求契约（安全批次一 M-2）。
 *
 * 为什么是源码扫描而不是挂载组件：前端单测不挂 `.vue`（`vitest.config.ts` 的口径，
 * 组件级交互回归走 `_tmp/fe-host/` 迷你宿主）。而这条回归要钉的恰恰是**请求形状** ——
 * 密钥绝不能回到 URL 或请求体里。源码就是那份形状的唯一落点，所以在这里断言它：
 *
 * 1. 探测走 `client.post('plugin/media-libraries', body)`（GET 已被后端移除，只会得到 405）；
 * 2. 请求体里只有 `server_type` / `host` / `library_filter`，**没有** `apikey`
 *    （后端只用已保存的密钥；前端一旦开始预填，H-2 的密钥外泄面就回来了）。
 */
import { describe, expect, it } from 'vitest'

import panelSource from '../src/components/settings/LibraryPanel.vue?raw'

function probeSource(): string {
  const start = panelSource.indexOf('async function probe')
  expect(start).toBeGreaterThan(-1)
  const end = panelSource.indexOf('</script>', start)
  return panelSource.slice(start, end)
}

describe('LibraryPanel · 读取媒体库请求契约', () => {
  it('探测走 POST，不再用 GET 带查询串', () => {
    const probe = probeSource()
    expect(probe).toContain("client.post('plugin/media-libraries'")
    expect(probe).not.toContain("client.get('plugin/media-libraries'")
    expect(probe).not.toContain('params')
  })

  it('请求体不带密钥：只用后端已保存的那一份', () => {
    const probe = probeSource()
    expect(probe).not.toContain('emby_apikey')
    expect(probe).not.toContain('apikey')
  })
})
