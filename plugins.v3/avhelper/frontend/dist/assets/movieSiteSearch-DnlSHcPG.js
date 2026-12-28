const MOVIE_SEARCH_PLACEHOLDER = "番号或关键词（如 MIDV-946）…";
const RULE_KEY_FIELDS = [
  "res",
  "mustCnsub",
  "versionFilter",
  "preferUncensored",
  "preferAiUncensored",
  "allow4k",
  "minSeeders",
  "btFallback",
  "btMode",
  "preferPtOverBt"
];
function flag(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  const text = String(value ?? "").trim().toLowerCase();
  return text === "true" || text === "1" || text === "on" || text === "yes";
}
function siteSearchResultKey(number, sites, rule) {
  const target = String(number ?? "").trim().toUpperCase();
  const scope = (Array.isArray(sites) ? sites : []).map((item) => String(item ?? "").trim()).filter(Boolean).sort();
  const source = rule && typeof rule === "object" ? rule : {};
  const fields = RULE_KEY_FIELDS.map((key) => {
    const value = source[key];
    if (key === "res" || key === "btMode" || key === "versionFilter") return `${key}=${String(value ?? "").trim()}`;
    if (key === "minSeeders") return `${key}=${Number.isFinite(Number(value)) ? Number(value) : 0}`;
    return `${key}=${flag(value) ? 1 : 0}`;
  });
  return [target, scope.join(","), fields.join("&")].join("|");
}
function toMovieSiteSearch(raw) {
  if (!raw || typeof raw !== "object") return null;
  const source = raw;
  const number = String(source.number ?? "").trim();
  if (!number) return null;
  const out = { number };
  const actor = String(source.actor ?? "").trim();
  const thumb = String(source.thumb ?? "").trim();
  if (actor) out.actor = actor;
  if (thumb) out.thumb = thumb;
  return out;
}

export { MOVIE_SEARCH_PLACEHOLDER as M, siteSearchResultKey as s, toMovieSiteSearch as t };
