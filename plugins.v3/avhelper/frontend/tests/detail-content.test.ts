import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { useDetailContent } from '../src/composables/detailContent'

function setup(tags?: unknown, url?: string) {
  const movie = ref<Record<string, unknown>>({ content_tags: tags, javdb_url: url })
  const number = ref('A')
  const open = ref(true)
  return { movie, number, open, ...useDetailContent(movie, number, () => open.value) }
}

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
