const SETTINGS_SECTIONS = [
  { key: "general", title: "常规", icon: "mdi-cog-outline" },
  { key: "sites", title: "搜索站点", icon: "mdi-web" },
  { key: "subtitles", title: "字幕", icon: "mdi-subtitles-outline" },
  { key: "rule", title: "下载规则", icon: "mdi-filter-cog" },
  { key: "notify", title: "通知", icon: "mdi-bell" },
  { key: "library", title: "媒体库", icon: "mdi-server" },
  { key: "runtime", title: "运行与缓存", icon: "mdi-database-cog" },
  { key: "about", title: "关于", icon: "mdi-information-outline" }
];
const DIRTY_GROUPS = {
  general: "host",
  sites: "rule",
  subtitles: "host",
  rule: "rule",
  notify: "notify",
  library: "host",
  runtime: "host",
  about: "none"
};
function boolOf(value, fallback) {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === 1 || value === "1") return true;
  if (value === "false" || value === 0 || value === "0") return false;
  return fallback;
}
const NOTIFY_DEFAULTS = {
  notifyPush: true,
  notifyChannels: [],
  notifyKinds: [],
  notifyCron: "30 9,14,21 * * *"
};
function normalizeCron(value) {
  const text = typeof value === "string" ? value : value === null || value === void 0 ? "" : String(value);
  return text.trim().split(/\s+/).filter(Boolean).join(" ");
}
function cronReady(value) {
  const text = normalizeCron(value);
  return Boolean(text) && text.split(" ").length === 5;
}
const NOTIFY_CHANNEL_FALLBACK = [
  { name: "Telegram", label: "Telegram" },
  { name: "微信", label: "微信" },
  { name: "飞书", label: "飞书" },
  { name: "Discord", label: "Discord" },
  { name: "Slack", label: "Slack" },
  { name: "钉钉", label: "钉钉" },
  { name: "QQ", label: "QQ" },
  { name: "SynologyChat", label: "SynologyChat" },
  { name: "VoceChat", label: "VoceChat" },
  { name: "WebPush", label: "WebPush" },
  { name: "Web", label: "Web" },
  { name: "WebAgent", label: "WebAgent" },
  { name: "微信ClawBot", label: "微信ClawBot" }
];
const NOTIFY_KIND_FALLBACK = [
  { name: "sub", label: "订阅命中（新片 / 番号命中开始搜索）" },
  { name: "download", label: "开始下载" },
  { name: "scrape", label: "入库通知（Emby 扫描入库）" },
  { name: "candidate", label: "发现候选、等待确认" }
];
function listOfText(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const item of value) {
    const text = String(item ?? "").trim();
    if (text && !out.includes(text)) out.push(text);
  }
  return out;
}
function toNotifySettings(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const cron = typeof src.notifyCron === "string" ? src.notifyCron.trim().split(/\s+/).join(" ") : "";
  return {
    notifyPush: boolOf(src.notifyPush, NOTIFY_DEFAULTS.notifyPush),
    notifyChannels: listOfText(src.notifyChannels),
    notifyKinds: listOfText(src.notifyKinds),
    notifyCron: cron && cron.split(" ").length === 5 ? cron : NOTIFY_DEFAULTS.notifyCron
  };
}
const NOTIFY_KEYS = [
  "notifyPush",
  "notifyChannels",
  "notifyKinds",
  "notifyCron"
];

export { DIRTY_GROUPS as D, NOTIFY_DEFAULTS as N, SETTINGS_SECTIONS as S, NOTIFY_KIND_FALLBACK as a, NOTIFY_CHANNEL_FALLBACK as b, cronReady as c, NOTIFY_KEYS as d, normalizeCron as n, toNotifySettings as t };
