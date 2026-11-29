import { importShared } from './__federation_fn_import-JrT3xvdd.js';

const {ref} = await importShared('vue');

const NOTICES_SEEN_KEY = "avhnext.settings.noticesSeen";
const seenAt = ref(readSeen());
function readSeen() {
  try {
    return localStorage.getItem(NOTICES_SEEN_KEY) || "";
  } catch {
    return "";
  }
}
function saveSeen() {
  try {
    localStorage.setItem(NOTICES_SEEN_KEY, seenAt.value);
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

export { countUnread as c, markNoticesSeen as m, seenAt as s };
