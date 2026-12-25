import { a as usePluginApi, u as unwrap, b as apiMessage } from './usePluginApi-BrvGqySZ.js';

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
async function loadSubtitleOptions(api) {
  const response = await usePluginApi(api, null).getRaw("subtitles/options");
  const data = unwrap(response);
  if (response?.success === false || !Array.isArray(data?.siteOptions)) {
    throw new Error(apiMessage(response) || "读取字幕选项失败");
  }
  return data;
}

export { loadSubtitleOptions as l, normalizeExternalSubtitleSources as n };
