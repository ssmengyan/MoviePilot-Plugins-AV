import { importShared } from './__federation_fn_import-JrT3xvdd.js';

const {ref} = await importShared('vue');

const NOTICES_SEEN_KEY = "avhnext.settings.noticesSeen";
let scopeSuffix = "";
function storageKey() {
  return scopeSuffix ? `${NOTICES_SEEN_KEY}.${scopeSuffix}` : NOTICES_SEEN_KEY;
}
const seenAt = ref(readSeen());
function readSeen() {
  try {
    const scoped = localStorage.getItem(storageKey());
    if (scoped) return scoped;
    return scopeSuffix ? localStorage.getItem(NOTICES_SEEN_KEY) || "" : scoped || "";
  } catch {
    return "";
  }
}
function configureNoticesScope(pluginId) {
  const next = String(pluginId ?? "").trim();
  if (next === scopeSuffix) return;
  scopeSuffix = next;
  seenAt.value = readSeen();
}
function saveSeen() {
  try {
    localStorage.setItem(storageKey(), seenAt.value);
  } catch {
  }
}
function latestNoticeTime(notices, fallback = seenAt.value) {
  return (notices || []).reduce(
    (acc, item) => String(item?.time || "") > acc ? String(item?.time) : acc,
    fallback
  );
}
function countUnread(notices) {
  return (notices || []).filter((item) => String(item?.time || "") > seenAt.value).length;
}
function markNoticesSeen(notices) {
  const latest = latestNoticeTime(notices);
  if (latest === seenAt.value) return;
  seenAt.value = latest;
  saveSeen();
}

export { countUnread as a, configureNoticesScope as c, markNoticesSeen as m, seenAt as s };
