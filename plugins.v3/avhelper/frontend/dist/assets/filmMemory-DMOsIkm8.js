const SEEN_LABEL = {
  discarded: "⊘不收藏",
  downloaded: "✔曾下载",
  emby_deleted: "↺曾入库",
  seen: "✔已看过"
};
const SEEN_PHRASE = {
  discarded: "已标为不收藏",
  downloaded: "曾下载（未入库）",
  emby_deleted: "曾入库，现已从库里删除",
  seen: "已看过"
};
function seenBadge(movie) {
  if (!movie || movie.lib) return null;
  if (movie.downloading) {
    return { text: "⏬下载中", tone: "downloading", tooltip: "这个番号正在下载" };
  }
  const seen = movie.seen;
  const status = seen && typeof seen === "object" ? String(seen.status || "") : "";
  if (status in SEEN_LABEL) {
    return {
      text: SEEN_LABEL[status],
      tone: status,
      tooltip: seenTooltip(seen)
    };
  }
  if (movie.downloaded) {
    return { text: SEEN_LABEL.downloaded, tone: "downloaded", tooltip: "这个番号曾下载过（未入库）" };
  }
  return null;
}
function seenTooltip(seen) {
  if (!seen || typeof seen !== "object") return "";
  const status = String(seen.status || "");
  if (!(status in SEEN_PHRASE)) return "";
  const parts = [];
  const date = String(seen.date || "").trim();
  parts.push(date ? `${date} ${SEEN_PHRASE[status]}` : SEEN_PHRASE[status]);
  const version = String(seen.version || "").trim();
  if (version) parts.push(version);
  const note = String(seen.note || "").trim();
  if (note) parts.push(`备注：${note}`);
  return parts.join(" · ");
}
function memoryStatusText(row) {
  if (!row) return "";
  if (row.status === "discarded" || row.seen?.status === "discarded") return SEEN_LABEL.discarded;
  if (row.lib) return "✔在库";
  const status = row.seen?.status;
  if (status && status in SEEN_LABEL) return SEEN_LABEL[status];
  if (row.deletedAt) return SEEN_LABEL.emby_deleted;
  return SEEN_LABEL.seen;
}
function memoryStatusTone(row) {
  if (!row) return void 0;
  if (row.status === "discarded" || row.seen?.status === "discarded") return "error";
  if (row.lib) return "success";
  const status = row.seen?.status;
  if (status === "emby_deleted" || !status && row.deletedAt) return "secondary";
  if (status === "downloaded") return "info";
  return void 0;
}
function memoryResponse(raw) {
  const obj = raw;
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
  if ("data" in obj && !("seen" in obj) && !("items" in obj)) {
    const inner = obj.data;
    return inner && typeof inner === "object" && !Array.isArray(inner) ? inner : {};
  }
  return obj;
}
function isSeenOrOwned(movie) {
  if (!movie) return false;
  if (movie.lib) return true;
  if (movie.downloaded || movie.downloading) return true;
  const seen = movie.seen;
  return !!(seen && typeof seen === "object" && String(seen.status || ""));
}
function shouldConfirmDuplicate(movie) {
  if (!movie) return false;
  if (movie.lib || String((movie.states || {}).library || "") === "in_library") return false;
  return !!movie.downloaded || !!movie.seen?.status;
}
function duplicateConfirmMessage(number, seen, downloaded) {
  const head = `「${String(number || "").trim()}」`;
  const detail = seenTooltip(seen);
  const lines = [];
  if (detail) {
    lines.push(`${head}${detail.startsWith(SEEN_PHRASE.discarded) ? "" : " "}${detail}`);
  } else if (downloaded) {
    lines.push(`${head} 曾下载过（文件可能已删除，所以此刻不在库里）`);
  } else {
    return "";
  }
  lines.push("要再下一次吗？洗版 / 重温不受影响，确认后照常提交下载。");
  return lines.join("\n");
}
function parseMemoryList(response) {
  if (Array.isArray(response)) return { items: response, counts: null };
  const raw = memoryResponse(response);
  let items = Array.isArray(raw) ? raw : null;
  let counts = null;
  const countOf = (value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const src = value;
    const keys = ["total", "inLibrary", "deleted", "discarded"];
    if (!keys.some((k) => typeof src[k] === "number")) return null;
    const out = { total: 0, inLibrary: 0, deleted: 0, discarded: 0 };
    keys.forEach((k) => {
      if (typeof src[k] === "number") out[k] = src[k];
    });
    return out;
  };
  counts = countOf(raw?.counts);
  if (!items) items = Array.isArray(raw?.items) ? raw.items : null;
  if (!items) items = Array.isArray(raw?.data) ? raw.data : null;
  if (!items) items = Array.isArray(raw?.data?.items) ? raw.data.items : null;
  if (!counts) counts = countOf(raw?.data?.counts);
  return { items: items || [], counts };
}
function memoryMatches(row, filter) {
  if (filter === "all") return true;
  if (filter === "inLibrary") return !!row?.lib;
  const status = row?.seen?.status || "";
  if (status) {
    if (filter === "discarded") return status === "discarded";
    if (filter === "deleted") return status === "emby_deleted";
    if (filter === "downloaded") return status === "downloaded";
    return false;
  }
  if (filter === "discarded") return row?.status === "discarded";
  if (filter === "deleted") return !!row?.deletedAt;
  if (filter === "downloaded") return (row?.sources || []).includes("plugin") && !row?.deletedAt;
  return false;
}
function memoryQueryHit(row, text, normKey) {
  const needle = String(text || "").trim().toLowerCase();
  if (!needle) return true;
  const key = normKey(needle);
  const number = normKey(row?.number || row?.key);
  const hay = [
    row?.title || "",
    row?.actor || "",
    row?.note || "",
    ...(row?.actors || []).map((a) => String((a || {}).name || (a || {}).zh || ""))
  ].join("\n").toLowerCase();
  return !!key && number.includes(key) || hay.includes(needle);
}

export { shouldConfirmDuplicate as a, memoryQueryHit as b, memoryStatusText as c, duplicateConfirmMessage as d, memoryStatusTone as e, memoryResponse as f, seenTooltip as g, isSeenOrOwned as i, memoryMatches as m, parseMemoryList as p, seenBadge as s };
