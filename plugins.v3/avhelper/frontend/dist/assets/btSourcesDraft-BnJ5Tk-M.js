import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { t as toBtSources, b as blankBtSource, s as str, a as btSourceUrlOk } from './settingsModel-B1OP95K8.js';
import { u as unwrap, e as errorText } from './usePluginApi-BloxvG9w.js';

const {computed,ref} = await importShared('vue');
let uidSeq = 0;
function nextUid() {
  uidSeq += 1;
  return `bt-${uidSeq}`;
}
const rows = ref([]);
const savedJson = ref("[]");
const loaded = ref(false);
const loading = ref(false);
const loadError = ref("");
function toPayload(list) {
  return list.map((row) => ({
    id: row.id,
    name: row.name,
    protocol: row.protocol,
    url: row.url,
    apikey: row.apikey,
    enabled: row.enabled,
    priority: row.priority,
    verifySsl: row.verifySsl
  }));
}
function freshRows(raw) {
  return toBtSources(raw).map((row) => ({ ...row, uid: nextUid() }));
}
function applyBtSources(raw) {
  rows.value = freshRows(raw);
  savedJson.value = JSON.stringify(toPayload(rows.value));
  loaded.value = true;
  loadError.value = "";
}
function resetBtSourcesDraft() {
  let raw = [];
  try {
    raw = JSON.parse(savedJson.value);
  } catch {
    raw = [];
  }
  rows.value = freshRows(raw);
}
function addBtSource() {
  const row = { ...blankBtSource(rows.value.length + 1), uid: nextUid() };
  rows.value = [...rows.value, row];
  return row.uid;
}
function removeBtSource(uid) {
  rows.value = rows.value.filter((row) => row.uid !== uid);
}
function moveBtSource(uid, delta) {
  const index = rows.value.findIndex((row2) => row2.uid === uid);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= rows.value.length) return;
  const list = [...rows.value];
  const [row] = list.splice(index, 1);
  if (!row) return;
  list.splice(target, 0, row);
  rows.value = list.map((item, i) => ({ ...item, priority: i + 1 }));
}
function patchBtSource(uid, patch) {
  rows.value = rows.value.map((row) => row.uid === uid ? { ...row, ...patch } : row);
}
function btSourcesPayload() {
  return toPayload(rows.value);
}
function btSourceIssues(list = rows.value) {
  const issues = [];
  list.forEach((row, index) => {
    const name = str(row.name).trim();
    const url = str(row.url).trim();
    const issue = {
      uid: row.uid,
      line: index + 1,
      name: name ? "" : "名称不能为空",
      url: url ? btSourceUrlOk(url) ? "" : "地址必须是 http:// 或 https:// 且有主机名" : "地址不能为空"
    };
    if (issue.name || issue.url) issues.push(issue);
  });
  return issues;
}
function btIssuesText(issues) {
  if (!issues.length) return "";
  const parts = issues.map((issue) => {
    const why = [issue.name, issue.url].filter(Boolean).join("；");
    return `第 ${issue.line} 行${why ? `：${why}` : ""}`;
  });
  return `有 ${issues.length} 行外部源不合法，未保存。${parts.join("；")}`;
}
const btDirty = computed(
  () => JSON.stringify(btSourcesPayload()) !== savedJson.value
);
const btLoading = loading;
const btLoadError = loadError;
async function loadBtSources(api, force = false) {
  if (!api || typeof api.get !== "function") return;
  if (loaded.value && !force) return;
  loading.value = true;
  loadError.value = "";
  try {
    const payload = unwrap(await api.get("plugin/bt-sources")) || {};
    applyBtSources(payload.sources);
  } catch (err) {
    loadError.value = errorText(err);
  } finally {
    loading.value = false;
  }
}

export { btLoading as a, btLoadError as b, btDirty as c, addBtSource as d, removeBtSource as e, btSourceIssues as f, btIssuesText as g, btSourcesPayload as h, applyBtSources as i, resetBtSourcesDraft as j, loadBtSources as l, moveBtSource as m, patchBtSource as p, rows as r };
