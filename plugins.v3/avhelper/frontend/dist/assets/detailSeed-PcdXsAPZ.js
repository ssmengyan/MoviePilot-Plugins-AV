function text(value) {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}
function seedFromCard(card) {
  const row = card && typeof card === "object" ? card : {};
  const seed = {};
  const number = text(row.number);
  if (number) seed.number = number;
  const id = text(row.id);
  if (id) seed.id = id;
  const title = text(row.title);
  if (title) seed.title = title;
  const cover = text(row.cover);
  if (cover) seed.cover = cover;
  const thumb = text(row.thumb);
  if (thumb) seed.thumb = thumb;
  const actor = text(row.actor);
  if (actor) seed.actor = actor;
  const date = text(row.date);
  if (date) seed.date = date;
  if (row.lib && typeof row.lib === "object") seed.lib = row.lib;
  return seed;
}
function mergeSeed(base, override) {
  const out = { ...base || {} };
  const next = override || {};
  for (const key of Object.keys(next)) {
    const value = next[key];
    if (value === void 0 || value === null) continue;
    if (typeof value === "string" && !value.trim()) continue;
    out[key] = value;
  }
  return out;
}

export { mergeSeed as m, seedFromCard as s };
