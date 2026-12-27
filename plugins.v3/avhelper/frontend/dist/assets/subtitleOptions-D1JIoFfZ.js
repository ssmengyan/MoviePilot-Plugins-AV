import { a as usePluginApi, u as unwrap, b as apiMessage } from './usePluginApi-BrvGqySZ.js';

async function validateSubtitleSearchUrl(api, searchUrl) {
  const response = await usePluginApi(api, null).post("subtitles/validate-source", { searchUrl });
  const data = unwrap(response);
  if (response?.success === false || typeof data?.searchUrl !== "string" || !data.searchUrl) {
    throw new Error(apiMessage(response) || "无法校验搜索接口地址。");
  }
  return data.searchUrl;
}
function normalizeExternalSubtitleSources(raw, legacy) {
  if (!Array.isArray(raw)) {
    return [{ type: "subtitlecat", enabled: !Array.isArray(legacy) || legacy.includes("subtitlecat") }];
  }
  const sources = /* @__PURE__ */ new Map();
  for (const item of raw) {
    if (item && typeof item.type === "string" && item.type && !sources.has(item.type)) {
      const source = { type: item.type, enabled: item.enabled !== false };
      if (item.type.startsWith("json-") && typeof item.name === "string" && typeof item.searchUrl === "string") {
        source.name = item.name;
        source.searchUrl = item.searchUrl;
        source.fields = typeof item.fields === "string" ? item.fields : "";
      }
      sources.set(item.type, source);
    }
  }
  return [...sources.values()];
}
function refreshSubtitleScope(scope, active) {
  return scope === null ? null : scope.filter((id) => active.includes(id));
}
async function loadSubtitleOptions(api) {
  const response = await usePluginApi(api, null).getRaw("subtitles/options");
  const data = unwrap(response);
  if (response?.success === false || !Array.isArray(data?.siteOptions) || !Array.isArray(data?.sites)) {
    throw new Error(apiMessage(response) || "读取字幕选项失败");
  }
  return data;
}

export { loadSubtitleOptions as l, normalizeExternalSubtitleSources as n, refreshSubtitleScope as r, validateSubtitleSearchUrl as v };
