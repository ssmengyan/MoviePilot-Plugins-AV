function splitActorName(name, zh) {
  const rawName = String(name ?? "").trim();
  const rawZh = String(zh ?? "").trim();
  if (!rawZh) return { primary: rawName, secondary: "" };
  if (rawZh === rawName) return { primary: rawZh, secondary: "" };
  return { primary: rawZh, secondary: rawName };
}

export { splitActorName as s };
