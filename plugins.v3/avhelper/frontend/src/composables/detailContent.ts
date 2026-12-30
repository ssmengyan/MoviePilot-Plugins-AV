import { computed, ref, watch, type Ref } from 'vue'
import { safeUrl } from './safeUrl'

export function useDetailContent(movie: Ref<Record<string, unknown>>, number: Ref<string>, open: () => boolean) {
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
  return { visibleTags, siteLink, toggle, toggleLabel }
}
