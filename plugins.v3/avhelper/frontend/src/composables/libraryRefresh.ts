import { ref } from 'vue'
import { errorText, unwrap, type HostToast, type PluginApi } from './usePluginApi'

/**
 * 通知 Emby 重刷单条媒体元数据（`POST plugin/library/refresh`）。
 *
 * 按 `itemId` 维护在途集合（`refreshingIds`），同一条目防重入，不同条目可并发。
 * `LibraryView.vue` 与 `DetailDrawer.vue` 共用同一份实现。
 */
export function createLibraryRefresher(
  getApi: () => PluginApi | null | undefined,
  toast?: HostToast | null,
) {
  const refreshingIds = ref<Record<string, boolean>>({})

  function isRefreshing(id: unknown): boolean {
    const key = String(id ?? '').trim()
    return !!key && !!refreshingIds.value[key]
  }

  async function refreshItem(id: unknown, replace = false): Promise<boolean> {
    const itemId = String(id ?? '').trim()
    if (!itemId) {
      toast?.warning?.('缺少 Emby 条目 ID，无法重刷元数据')
      return false
    }
    if (refreshingIds.value[itemId]) return false
    const client = getApi()
    if (!client || typeof client.post !== 'function') {
      toast?.warning?.('宿主 api 不可用')
      return false
    }
    refreshingIds.value = { ...refreshingIds.value, [itemId]: true }
    try {
      const body: Record<string, unknown> = replace ? { id: itemId, replace: true } : { id: itemId }
      const res: any = await client.post('plugin/library/refresh', body)
      const payload: any = unwrap<any>(res)
      if (payload && typeof payload === 'object' && payload.success === false) {
        toast?.warning?.(String(payload.message || '重刷元数据失败'))
        return false
      }
      toast?.success?.(String(payload?.message || '已通知 Emby 重刷元数据'))
      return true
    } catch (err) {
      toast?.warning?.(`重刷元数据失败：${errorText(err)}`)
      return false
    } finally {
      const next = { ...refreshingIds.value }
      delete next[itemId]
      refreshingIds.value = next
    }
  }

  return { refreshingIds, isRefreshing, refreshItem }
}
