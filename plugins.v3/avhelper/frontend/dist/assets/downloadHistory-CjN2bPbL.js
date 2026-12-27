function asItems(value) {
  return Array.isArray(value) ? value : null;
}
function asCounts(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value;
  const keys = ["total", "inLibrary", "missing"];
  if (!keys.some((k) => typeof raw[k] === "number")) return null;
  const counts = {};
  keys.forEach((k) => {
    if (typeof raw[k] === "number") counts[k] = raw[k];
  });
  return counts;
}
function parseDownloadList(response) {
  const raw = response;
  let items = asItems(raw);
  let counts = asCounts(raw?.counts);
  if (!items) items = asItems(raw?.items);
  if (!items) items = asItems(raw?.data);
  if (!items) items = asItems(raw?.data?.items);
  if (!counts) counts = asCounts(raw?.data?.counts);
  return { items: items || [], counts };
}
function normKey(value) {
  const raw = String(value ?? "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  if (!raw) return "";
  return raw.replace(/0*(\d+)/g, (_, digits) => String(parseInt(digits, 10)));
}
const IMPORT_GRACE_H = 48;
function parseTimeMs(text) {
  const value = String(text ?? "").trim();
  if (!value) return NaN;
  const direct = Date.parse(value);
  if (!Number.isNaN(direct)) return direct;
  const spaced = Date.parse(value.replace(" ", "T"));
  return Number.isNaN(spaced) ? NaN : spaced;
}
function withinGrace(completedAt, now = Date.now(), graceHours = IMPORT_GRACE_H) {
  const stamp = parseTimeMs(completedAt);
  if (Number.isNaN(stamp)) return false;
  return now - stamp < graceHours * 3600 * 1e3;
}
function inLibrary(item) {
  const lib = item?.lib;
  return !!lib && typeof lib === "object";
}
function recordKey(item, index) {
  const explicit = String(item?.key || "").trim();
  if (explicit) return explicit;
  const number = normKey(item?.number);
  if (number) return number;
  return `#${index}`;
}
function displayNumber(item) {
  const number = String(item?.number || "").trim();
  if (number) return number;
  return String(item?.key || "").trim();
}
function completedText(item) {
  const raw = String(item?.completedAt || item?.createdAt || "").trim();
  return raw || "—";
}
function sizeLabel(item) {
  const text = String(item?.sizeText || "").trim();
  return text || "—";
}
function filterRecords(items, query, onlyMissing) {
  const text = String(query || "").trim().toLowerCase();
  const key = normKey(text);
  return (items || []).filter((item) => {
    if (!item) return false;
    if (onlyMissing && (item.libraryUnknown || inLibrary(item))) return false;
    if (!text) return true;
    const number = normKey(item.number || item.key);
    const title = String(item.title || "").toLowerCase();
    const actor = String(item.actor || "").toLowerCase();
    return !!key && number.includes(key) || title.includes(text) || actor.includes(text);
  });
}

export { completedText as c, displayNumber as d, filterRecords as f, inLibrary as i, normKey as n, parseDownloadList as p, recordKey as r, sizeLabel as s, withinGrace as w };
