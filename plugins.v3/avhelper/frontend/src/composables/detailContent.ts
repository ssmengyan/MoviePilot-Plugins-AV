import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { safeUrl } from './safeUrl'

// 与后端 _preview_url 保持一致，禁止任意查询参数、端口和重定向地址。
const preview = /^https:\/\/jdforrepam\.com\/api\/v1\/movies\/ttm3u8\/preview\/[0-9]+\/[0-9]+\/[0-9]{3,4}p\.m3u8(?:\?sign=[A-Za-z0-9._~+=-]{1,1024})?$/
const timeoutMessage = '预告片获取超时，请稍后重试'
const messages = new Set([timeoutMessage, '当前为官网模式，暂不支持获取预告片',
  '番号或影片 ID 无效', '请求过频，请稍后重试', '预告片抓取失败，请稍后重试',
  '影片信息不匹配，请刷新详情', '暂无预告片', '预告片链接校验未通过', '预告片抓取超时，请稍后重试'])

export function useDetailContent(movie: Ref<Record<string, unknown>>, number: Ref<string>, open: () => boolean,
  request?: (params: Record<string, string>) => Promise<any>) {
  const expanded = ref(false)
  watch([number, open], () => { expanded.value = false }, { flush: 'sync' })
  const tags = computed(() => {
    const raw = movie.value.content_tags
    return Array.isArray(raw) ? raw.filter((t): t is string => typeof t === 'string' && !!t.trim()) : []
  })
  const siteLink = computed(() => {
    const raw = movie.value.javdb_url
    if (typeof raw !== 'string' || safeUrl(raw) !== raw || !/^https:\/\/javdb\.com\/v\/[A-Za-z0-9]+$/.test(raw)) return null
    return { href: raw, target: '_blank', rel: 'noopener noreferrer' }
  })
  const visibleTags = computed(() => expanded.value ? tags.value : tags.value.slice(0, 4))
  const toggle = computed(() => tags.value.length > 4 ? {
    type: 'button' as const,
    'aria-expanded': expanded.value,
    onClick: () => { expanded.value = !expanded.value },
  } : null)
  const toggleLabel = computed(() => expanded.value ? '收起' : '+' + (tags.value.length - 4) + ' 展开')
  const hasTrailer = computed(() => movie.value.web_detail !== true && movie.value.has_trailer === true)
  const busy = ref(false)
  const failure = ref('')
  const fallback = computed(() => (movie.value.web_detail === true || failure.value) ? siteLink.value : null)
  let pending: Window | null = null
  let generation = 0
  function reset() {
    generation++
    pending?.close()
    pending = null
    busy.value = false
    failure.value = ''
  }
  watch([number, open], reset, { flush: 'sync' })
  onScopeDispose(reset, true)

  async function play() {
    if (!open() || !hasTrailer.value || busy.value || !request) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const token = ++generation
    busy.value = true
    failure.value = ''
    try {
      const tab = window.open('about:blank', '_blank')
      if (!tab) {
        failure.value = '浏览器已拦截新窗口，请允许弹窗后重试'
        return
      }
      pending = tab
      tab.opener = null
      const params: Record<string, string> = { number: number.value }
      if (typeof movie.value.id === 'string' && /^[A-Za-z0-9]{1,64}$/.test(movie.value.id)) params.id = movie.value.id
      const timeout = new Promise(resolve => {
        timer = setTimeout(() => resolve({ success: false, message: timeoutMessage }), 20_000)
      })
      const raw = await Promise.race([request(params), timeout])
      if (token !== generation) return
      const data = raw?.data ?? raw
      if (data?.success !== true) {
        failure.value = messages.has(data?.message) ? data.message : '预告片抓取失败，请稍后重试'
      } else if (typeof data.url !== 'string' || safeUrl(data.url) !== data.url || !preview.test(data.url)) {
        failure.value = '预告片链接校验未通过'
      } else if (tab.closed) {
        failure.value = '预告片窗口已关闭'
      } else {
        tab.location.replace(data.url)
        pending = null
      }
    } catch {
      if (token === generation) failure.value = '无法打开预告片，请稍后重试'
    } finally {
      clearTimeout(timer)
      if (token === generation) {
        pending?.close()
        pending = null
        busy.value = false
      }
    }
  }
  return { visibleTags, siteLink, toggle, toggleLabel, hasTrailer, busy, failure, fallback, play }
}
