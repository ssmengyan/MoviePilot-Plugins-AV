import * as Vue from 'vue'
import ts from 'typescript'
import { createDetailPrefetcher } from '../src/composables/prefetchDetail'
import { cachedDetail, putDetail, dropDetail } from '../src/composables/detailCache'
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

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('官网详情与刷新', () => {
  it('晚到的普通预热不能覆盖手动刷新写回的详情', async () => {
    const get = vi.fn().mockResolvedValue({ movie: { content_tags: ['旧'] } })
    const prefetch = createDetailPrefetcher(() => ({ get } as any))
    prefetch.enqueue('WEB-123')
    expect(get).toHaveBeenCalledWith('plugin/detail', expect.objectContaining({ params: { number: 'WEB-123' } }))
    putDetail('WEB-123', { movie: { content_tags: ['新'] } })
    await vi.waitFor(() => expect(prefetch.idle()).toBe(true))
    expect(cachedDetail('WEB-123')?.data.movie.content_tags).toEqual(['新'])
    dropDetail('WEB-123')
  })

  it('官网即使误带视频标记，也只显示校验后的站点链接', async () => {
    const h = harness()
    h.movie.value = { web_detail: true, javdb_url: href, has_trailer: true }
    expect(h.row().children.find((v: Vue.VNode) => v.type === 'a').props).toMatchObject({
      href, rel: 'noopener noreferrer', target: '_blank',
    })
    await h.play()
    expect(h.popup).not.toHaveBeenCalled()
    expect(h.request).not.toHaveBeenCalled()
    h.movie.value = { web_detail: true, javdb_url: 'https://javdb.com.evil/v/A' }
    expect(h.row().type).toBe(Vue.Comment)
  })

  it('刷新和重试强制取数，普通请求不带 force，换片后只写原片缓存', async () => {
    const h = harness()
    const get = vi.fn().mockResolvedValue({ success: true, movie: { web_detail: true, content_tags: ['新'] } })
    const putDetail = vi.fn((key, data) => { if (key === h.number.value) h.movie.value = data.movie })
    const part = (start: string, end: string) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)))
    const code = part('async function fetchDetail(', '/**\n * 写') +
      part('async function retryDetail()', '/**\n * 标题栏「站点搜索」') +
      part('async function reloadDetail()', '/**')
    const run = new Function('props', 'activeNumber', 'putDetail', 'ref', 'nextTick', [
      'const lastNumber="A", lastId=ref("Ab9"), retrying=ref(false), fetchingNumbers=new Set()',
      'const noop=()=>{}, dropLong=noop, resetLongLoad=noop, loadLong=noop, scrollTopIfFresh=noop, dropDetail=noop, cachedDetail=noop',
      ts.transpile(code, { target: ts.ScriptTarget.ESNext }),
      'return { fetchDetail, retryDetail, reloadDetail }',
    ].join('\n'))
    const api = run({ api: { get } }, h.number, putDetail, ref, Vue.nextTick)
    await api.fetchDetail()
    expect(get).toHaveBeenLastCalledWith('plugin/detail', { params: { number: 'A', id: 'Ab9' } })
    await api.retryDetail()
    expect(get.mock.calls[1][1].params.force).toBe('1')
    h.movie.value = {}
    await api.reloadDetail()
    expect(get.mock.calls[2][1].params.force).toBe('1')
    expect(h.visibleTags.value).toEqual(['新'])
    const pending = api.reloadDetail()
    h.number.value = 'B'
    h.movie.value = {}
    await pending
    expect(putDetail.mock.calls[3][0]).toBe('A')
    expect(h.visibleTags.value).toEqual([])
  })
})

describe('点击获取预告片', () => {
  it('抽屉实际绑定从按钮事件调用 props.api.get', async () => {
    const h = harness()
    const get = vi.fn().mockResolvedValue({ data: { success: true, url } })
    const binding = source.slice(source.indexOf('const { visibleTags,'), source.indexOf('const actors = computed'))
    const setupRow = new Function('movie', 'activeNumber', 'props', 'useDetailContent',
      binding + 'return { visibleTags, tagToggle, toggleLabel, hasTrailer, trailerBusy, trailerFailure, fallback, playTrailer }')
    const state = setupRow(h.movie, h.number, { open: true, api: { get } }, useDetailContent)
    const template = source.slice(source.indexOf('<div v-if="visibleTags'), source.indexOf('<div class="avh-acts">'))
    const render = new Function('Vue', compile(template, { prefixIdentifiers: true }).code)(Vue)
    const row = render(Vue.proxyRefs(state), [])
    await row.children.find((v: Vue.VNode) => v.type === 'button').props.onClick()
    expect(get).toHaveBeenCalledWith('plugin/detail/trailer', { params: { number: 'A', id: 'Ab9' } })
    expect(h.tab.location.replace).toHaveBeenCalledWith(url)
  })

  it('同番号刷新不取消请求，官网提示保留', async () => {
    const h = harness()
    const pending = h.play()
    h.movie.value = { ...h.movie.value }
    expect(h.busy.value).toBe(true)
    expect(h.tab.close).not.toHaveBeenCalled()
    await pending
    expect(h.tab.location.replace).toHaveBeenCalledWith(url)
    const message = '当前为官网模式，暂不支持获取预告片'
    h.request.mockResolvedValue({ success: false, message })
    await h.play()
    h.movie.value = { ...h.movie.value }
    expect(h.failure.value).toBe(message)
    expect(h.fallback.value?.href).toBe(href)
  })

  it('20 秒兜底关闭窗口，忽略迟到的成功结果', async () => {
    vi.useFakeTimers()
    const h = harness()
    let finish!: (value: unknown) => void
    h.request.mockReturnValue(new Promise(resolve => { finish = resolve }))
    const pending = h.play()
    await vi.advanceTimersByTimeAsync(19_999)
    expect(h.busy.value).toBe(true)
    expect(h.tab.close).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await pending
    expect(h.tab.close).toHaveBeenCalledTimes(1)
    expect(h.busy.value).toBe(false)
    expect(h.failure.value).toBe('预告片获取超时，请稍后重试')
    finish({ success: true, url })
    await vi.runAllTimersAsync()
    expect(h.tab.location.replace).not.toHaveBeenCalled()
  })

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
