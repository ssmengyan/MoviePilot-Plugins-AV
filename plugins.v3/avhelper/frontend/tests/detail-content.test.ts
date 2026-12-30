import * as Vue from 'vue'
import { compile } from '@vue/compiler-dom'
import source from '../src/components/detail/DetailDrawer.vue?raw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useDetailContent } from '../src/composables/detailContent'

function setup(tags?: unknown, url?: string) {
  const movie = ref<Record<string, unknown>>({ content_tags: tags, javdb_url: url })
  const number = ref('A')
  const open = ref(true)
  return { movie, number, open, ...useDetailContent(movie, number, () => open.value) }
}

const url = 'https://jdforrepam.com/api/v1/movies/ttm3u8/preview/1/0/720p.m3u8?sign=test'
const href = 'https://javdb.com/v/Ab9'

function harness() {
  const tab = { close: vi.fn(), opener: {}, location: { replace: vi.fn() } }
  const popup = vi.fn((): typeof tab | null => tab)
  vi.stubGlobal('window', { open: popup })
  const movie = ref<Record<string, unknown>>({ has_trailer: true, id: 'Ab9', javdb_url: href })
  const number = ref('A')
  const open = ref(true)
  const request = vi.fn(async (_params: Record<string, string>): Promise<any> => ({ success: true, url }))
  const state = useDetailContent(movie, number, () => open.value, request)
  // 编译抽屉的真实行模板，节点事件沿用 Vue 原生绑定。
  const template = source.slice(source.indexOf('<div v-if="visibleTags'), source.indexOf('<div class="avh-acts">'))
  const render = new Function('Vue', compile(template, { prefixIdentifiers: true }).code)(Vue)
  const row = () => render(Vue.proxyRefs({ ...state, tagToggle: state.toggle, playTrailer: state.play,
    trailerBusy: state.busy, trailerFailure: state.failure }), [])
  return { ...state, movie, number, open, request, tab, popup, row }
}

afterEach(() => vi.unstubAllGlobals())

describe('点击获取预告片', () => {
  it('仅有预告片，原生按钮同步开窗并防止重复请求', async () => {
    const h = harness()
    const button = () => h.row().children.find((v: Vue.VNode) => v.type === 'button')
    expect(button().props.type).toBe('button')
    expect(h.row().children.some((v: Vue.VNode) => v.type === 'span')).toBe(false)
    const pending = button().props.onClick()
    expect(h.tab.opener).toBeNull()
    expect(h.popup.mock.invocationCallOrder[0]).toBeLessThan(h.request.mock.invocationCallOrder[0])
    expect(button().props).toMatchObject({ disabled: true, 'aria-busy': true })
    await h.play()
    await pending
    expect(h.request).toHaveBeenCalledTimes(1)
    expect(h.request).toHaveBeenCalledWith({ number: 'A', id: 'Ab9' })
    expect(h.tab.location.replace).toHaveBeenCalledWith(url)
    expect(h.tab.close).not.toHaveBeenCalled()
    expect(h.fallback.value).toBeNull()
  })

  it('只有站点链接或全空时隐藏，只有分类时不显示播放按钮', () => {
    const h = harness()
    for (const data of [{ javdb_url: href }, {}]) {
      h.movie.value = data
      expect(h.row().type).toBe(Vue.Comment)
    }
    h.movie.value = { content_tags: ['A'] }
    expect(h.row().children.some((v: Vue.VNode) => v.type === 'button')).toBe(false)
  })

  it('拦截弹窗后不请求，仅给手动降级', async () => {
    const h = harness()
    h.popup.mockReturnValue(null)
    await h.play()
    expect(h.request).not.toHaveBeenCalled()
    expect(h.failure.value).toContain('拦截')
    expect(h.fallback.value).toEqual({ href, target: '_blank', rel: 'noopener noreferrer' })
  })

  it.each([url.replace('https', 'http'), url.replace('.com', '.com.evil'), url + '&next=x',
    url.replace('jdfor', 'a@jdfor'), url.replace('.com', '.com:443'), 'javascript:x'])('拒绝非法链接 %s', async bad => {
    const h = harness()
    h.request.mockResolvedValue({ success: true, url: bad })
    await h.play()
    expect(h.tab.close).toHaveBeenCalled()
    expect(h.tab.location.replace).not.toHaveBeenCalled()
    expect(h.failure.value).toContain('校验')
  })

  it.each(['换片', '重开'])('%s 后旧响应无效', async action => {
    const h = harness()
    const pending = h.play()
    if (action === '换片') h.number.value = 'B'
    else { h.open.value = false; h.open.value = true }
    await pending
    expect(h.tab.close).toHaveBeenCalled()
    expect(h.tab.location.replace).not.toHaveBeenCalled()
    expect(h.failure.value).toBe('')
    expect(h.busy.value).toBe(false)
  })

  it('失败关闭并提供降级，骨架和错误重试在正文之外', async () => {
    const h = harness()
    h.request.mockResolvedValue({ data: { success: false, message: '暂无预告片' } })
    await h.play()
    expect(h.tab.close).toHaveBeenCalled()
    expect(h.failure.value).toBe('暂无预告片')
    expect(h.row().children.find((v: Vue.VNode) => v.type === 'a').props.href).toBe(href)
    expect(source).toMatch(/<template v-if="hasDetail">[^]*class="avh-content"[^]*<ErrorState\s+v-else-if="detailError"[^]*@retry="retryDetail"[^]*v-else/)
  })
})

describe('详情分类与站点入口', () => {
  it.each([0, 1, 4, 5])('无片商评分、%i 项', n => {
    const tags = Array.from({ length: n }, (_, i) => String(i).repeat(80))
    const row = setup(tags)
    expect(row.visibleTags.value).toEqual(tags.slice(0, 4))
    expect(Boolean(row.toggle.value)).toBe(n > 4)
    expect(row.siteLink.value).toBeNull()
  })

  it('原生键盘按钮的展开状态随换片和重开重置', () => {
    const row = setup(['A', 'B', 'C', 'D', 'E'])
    expect(row.toggle.value).toMatchObject({ type: 'button', 'aria-expanded': false })
    expect(row.toggleLabel.value).toBe('+1 展开')
    const click = () => row.toggle.value!.onClick()
    click()
    expect(row.visibleTags.value).toHaveLength(5)
    expect(row.toggle.value!['aria-expanded']).toBe(true)
    expect(row.toggleLabel.value).toBe('收起')
    click()
    expect(row.visibleTags.value).toHaveLength(4)
    click()
    row.number.value = 'B'
    expect(row.visibleTags.value).toHaveLength(4)
    click()
    row.open.value = false
    row.open.value = true
    expect(row.visibleTags.value).toHaveLength(4)
    row.movie.value = {}
    expect(row.visibleTags.value).toEqual([])
    expect(row.toggle.value).toBeNull()
  })

  it('仅站点页和空态', () => {
    const href = 'https://javdb.com/v/Ab9'
    const row = setup(undefined, href)
    expect(row.visibleTags.value).toEqual([])
    expect(row.siteLink.value).toEqual({ href, target: '_blank', rel: 'noopener noreferrer' })
    row.movie.value = { content_tags: [null, ' ', 1] }
    expect(row.siteLink.value).toBeNull()
    expect(row.visibleTags.value).toEqual([])
  })

  it.each(['http://javdb.com/v/a', 'javascript:alert(1)', 'https://javdb.com.evil/v/a',
    'https://user@javdb.com/v/a', 'https://javdb.com:443/v/a', 'https://javdb.com/v/a?sign=expired',
    'https://javdb.com/v/a#x', 'https://javdb.com/v/../redirect', 'https://javdb.com/v/a%2Fb',
    'https://javdb.com/v/a?next=https://example.org'])('拒绝 %s', url => {
    expect(setup([], url).siteLink.value).toBeNull()
  })
})
