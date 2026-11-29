import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { u as unwrap, e as errorText } from './usePluginApi-BjaE5nzs.js';

const {ref} = await importShared('vue');
function createLibraryRefresher(getApi, toast) {
  const refreshingIds = ref({});
  function isRefreshing(id) {
    const key = String(id ?? "").trim();
    return !!key && !!refreshingIds.value[key];
  }
  async function refreshItem(id, replace = false) {
    const itemId = String(id ?? "").trim();
    if (!itemId) {
      toast?.warning?.("缺少 Emby 条目 ID，无法重刷元数据");
      return false;
    }
    if (refreshingIds.value[itemId]) return false;
    const client = getApi();
    if (!client || typeof client.post !== "function") {
      toast?.warning?.("宿主 api 不可用");
      return false;
    }
    refreshingIds.value = { ...refreshingIds.value, [itemId]: true };
    try {
      const body = replace ? { id: itemId, replace: true } : { id: itemId };
      const res = await client.post("plugin/library/refresh", body);
      const payload = unwrap(res);
      if (payload && typeof payload === "object" && payload.success === false) {
        toast?.warning?.(String(payload.message || "重刷元数据失败"));
        return false;
      }
      toast?.success?.(String(payload?.message || "已通知 Emby 重刷元数据"));
      return true;
    } catch (err) {
      toast?.warning?.(`重刷元数据失败：${errorText(err)}`);
      return false;
    } finally {
      const next = { ...refreshingIds.value };
      delete next[itemId];
      refreshingIds.value = next;
    }
  }
  return { refreshingIds, isRefreshing, refreshItem };
}

export { createLibraryRefresher as c };
