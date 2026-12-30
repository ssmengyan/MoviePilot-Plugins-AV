const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./SitesPanel-B0XK7_XT.js","./__federation_fn_import-JrT3xvdd.js","./SitePickerDialog-APPyRafG.js","./_plugin-vue_export-helper-pcqpp-6-.js","./SitePickerDialog-BRdB1VRl.css","./settingsModel-Co03dH0l.js","./subtitleOptions-D1JIoFfZ.js","./usePluginApi-BrvGqySZ.js","./btSourcesDraft-CNJqAS7F.js","./SitesPanel-Ii8YhC3n.css","./SubtitlesPanel-DCMRVDem.js","./SubtitlesPanel-DEaiNGcN.css","./RulePanel-PutQ99xv.js","./RulePanel-Do9BEF6o.css","./NotifyPanel-BG8VCZjP.js","./noticesSeen-CXMnD16x.js","./panels-BLRG4rCo.js","./NotifyPanel-Bei7qMWz.css","./LibraryPanel-Ddy95xNB.js","./LibraryPanel-Dy9o8qgh.css","./RuntimePanel-Bke-YXUd.js","./RuntimePanel-Cd8Zuh2w.css","./AboutPanel-CUDI84jT.js","./AboutPanel-DHRSW6Pt.css","./ActorsView-bp1YPNgk.js","./ActorRow-Mann9q6d.js","./a11y-e1dxR9Vy.js","./actorName-Dwo9_xIK.js","./Thumb-DdV57qYO.js","./Thumb-BsBnkXhX.css","./ActorRow-JD89mG-L.css","./BackToTop-eioH5Qmq.js","./BackToTop-DCDMy48a.css","./EmptyState-Bjwtkp8F.js","./EmptyState-ChMJ0VyG.css","./ErrorState-BgZeG7NP.js","./ErrorState-BOFDCEZY.css","./PosterGridSkeleton-BM7SzNbl.js","./PosterGridSkeleton-Dmp6kI_R.css","./cssUrl-BPDSSGOV.js","./detailSeed-PcdXsAPZ.js","./prefetchDetail-rpwuFf2p.js","./cacheScope-Clc5Ia5R.js","./usePagedList-Bf5DtHlv.js","./filmMemory-bAgBG8op.js","./ActorsView-BhIG7vKg.css","./SubsView-CKEL0A90.js","./useHostDialogs-BAe2sF63.js","./settingsJump-CctRPjh8.js","./storeTypes-BHZWATPw.js","./SubsView-D-xosshP.css","./TasksView-D1ToDP2o.js","./CandTable-oThDTOkb.js","./common-C2AaNZCh.js","./safeUrl-DQNyFKuT.js","./CandTable-DEyIJiWV.css","./bottomToast-C087uttk.js","./downloadHistory-CjN2bPbL.js","./TasksView-GRHtsd0r.css","./DownloadsView-D2xfgFwX.js","./ime-SA9N_lJM.js","./viewCache-J_mr2x5m.js","./memorySync-BOsEXfUc.js","./discoverCache-Bgl4peF-.js","./ptSquareCache-Br2XFBlq.js","./DownloadsView-7IfPEkaT.css","./LibraryView-NQ0U7nvB.js","./NumCard-BJJxiOoH.js","./NumCard-eNn6bOhm.css","./libraryRefresh-DvEf7hub.js","./LibraryView-CnkNg-6E.css","./SiteSearchView-BxSIQXOL.js","./PtSquareView-4C188q0G.js","./asyncComponent-BhG1azQZ.js","./asyncComponent-Cbis9JiT.css","./PtSquareView-Tnxoh8Xv.css","./movieSiteSearch-DnlSHcPG.js","./SiteSearchView-CBqLgKGj.css","./SubtitleSearchView-CDoy7aN-.js","./SubtitleSearchView-DTBbUiyP.css","./DetailDrawer-BoL3Mh5g.js","./useEscLayer-DCD9d3z2.js","./DetailDrawer-DW8Vk7t1.css","./NotifyDrawer-DQNc_dTT.js","./NotifyDrawer-EmEyfFQw.css","./SearchDialog-BQY_mVdZ.js","./SearchDialog-Y53OXXbH.css"])))=>i.map(i=>d[i]);
import { d as definePluginAsync, _ as __vitePreload } from './asyncComponent-BhG1azQZ.js';
import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { e as errorText, r as resolveApi, h as hostToast, u as unwrap, c as bindPluginApi } from './usePluginApi-BrvGqySZ.js';
import { P as PENDING_TASK_STATE, t as toRule } from './storeTypes-BHZWATPw.js';
import { z as toCheckInfo, o as formatCheckTime, m as formatBytes, A as normalizeHostConfig, D as sameRule, E as sameHost, F as embyHalfFilled, s as str, q as toRuleState, G as toDownloaderOptions, R as RULE_FALLBACK, H as toImgConcurrencyText, J as toImgRateText, K as toCacheGbText, L as toMediaServerType, M as epochSecondsToMs, N as formatMoment } from './settingsModel-Co03dH0l.js';
import { N as NOTIFY_DEFAULTS, t as toNotifySettings, d as NOTIFY_KEYS, D as DIRTY_GROUPS, S as SETTINGS_SECTIONS } from './panels-BLRG4rCo.js';
import { c as btDirty, n as resetBtSourcesDraft } from './btSourcesDraft-CNJqAS7F.js';
import { u as useHostConfirm } from './useHostDialogs-BAe2sF63.js';
import { B as BackToTop, s as saveSectionScroll, r as restoreSectionScroll } from './BackToTop-eioH5Qmq.js';
import { e as enterWithoutComposition } from './ime-SA9N_lJM.js';
import { a as resetRanksAfterLogin, p as periodState, k as kindState, r as rankCache, b as rankRevision, c as prefetchCards, d as acceptRank, e as prefetchDetail } from './discoverCache-Bgl4peF-.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';
import { E as EmptyState } from './EmptyState-Bjwtkp8F.js';
import { E as ErrorState } from './ErrorState-BgZeG7NP.js';
import { N as NumCard } from './NumCard-BJJxiOoH.js';
import { P as PosterGridSkeleton } from './PosterGridSkeleton-BM7SzNbl.js';
import { r as requestSettingsSection, t as takePendingSettingsSection } from './settingsJump-CctRPjh8.js';
import { i as isSeenOrOwned } from './filmMemory-bAgBG8op.js';
import { c as clearBottomToasts, b as bottomToasts, d as dismissBottomToast } from './bottomToast-C087uttk.js';
import { c as configureNoticesScope, a as countUnread } from './noticesSeen-CXMnD16x.js';
import { t as toMovieSiteSearch } from './movieSiteSearch-DnlSHcPG.js';
import { b as setCacheScope, c as clearAllCaches } from './cacheScope-Clc5Ia5R.js';
import { h as clearDetailCache } from './prefetchDetail-rpwuFf2p.js';
import { a as useEscBarrier } from './useEscLayer-DCD9d3z2.js';

const brandUrl = "data:image/svg+xml,%3csvg%20xmlns='http://www.w3.org/2000/svg'%20width='512'%20height='512'%20viewBox='0%200%2036%2036'%3e%3cdefs%3e%3clinearGradient%20id='a'%20x1='0'%20y1='0'%20x2='.84'%20y2='1'%3e%3cstop%20stop-color='%239971ff'/%3e%3cstop%20offset='1'%20stop-color='%236033db'/%3e%3c/linearGradient%3e%3c/defs%3e%3crect%20width='36'%20height='36'%20rx='10'%20fill='url(%23a)'/%3e%3cg%20transform='translate(5%205)%20scale(.9285714)'%3e%3cpath%20d='M2%2023%2011%205h5L7%2023Z'%20fill='white'/%3e%3cpath%20d='m14.4%2015.4%203.1-6.2L24.6%2023h-6.1z'%20fill='%23e2d6ff'/%3e%3cpath%20d='m10%2023%203.3-6.1%203.1%206.1Z'%20fill='%23baa1ff'/%3e%3c/g%3e%3c/svg%3e";

const DEFAULT_MAX_WIDTH = "90rem";

const CONSOLE_EMIT_NAMES = ["save", "layout", "switch", "close", "action"];

function createLatestGate() {
  let seq = 0;
  return {
    start() {
      seq += 1;
      return seq;
    },
    accept(token) {
      return token === seq;
    },
    invalidate() {
      seq += 1;
    }
  };
}

const {computed: computed$6,ref: ref$7} = await importShared('vue');
const POLL_ACTIVE_MS = 15e3;
const POLL_IDLE_MS = 6e4;
function len(value) {
  return Array.isArray(value) ? value.length : null;
}
function useRuntimeInfo(api, gate = createLatestGate()) {
  const client = () => resolveApi(api);
  const data = ref$7(null);
  const error = ref$7("");
  const loading = ref$7(false);
  const updatedAt = ref$7("");
  const rev = ref$7("");
  let timer = null;
  let active = false;
  let pendingFresh = false;
  const overview = computed$6(() => {
    const d = data.value;
    const queue = Array.isArray(d?.queue) ? d?.queue : null;
    const tasks = Array.isArray(d?.tasks) ? d?.tasks : null;
    const check = toCheckInfo(d?.check);
    const cacheText = typeof d?.cacheSizeText === "string" ? d.cacheSizeText.trim() : "";
    const cacheBytes = Number.isFinite(Number(d?.cacheSize)) ? Number(d?.cacheSize) : null;
    return {
      enabled: typeof d?.enabled === "boolean" ? d.enabled : null,
      subs: len(d?.subs),
      // 只数 `await`：`submitting`（提交中的在途态）不算待确认，见 `PENDING_TASK_STATE`
      awaitTasks: tasks ? tasks.filter((item) => item?.state === PENDING_TASK_STATE).length : null,
      downloading: queue ? queue.filter(
        (item) => item?.state !== "done" && item?.state !== "failed" && item?.state !== "canceled"
      ).length : null,
      favorites: len(d?.favs),
      notices: len(d?.notices),
      // 两个字段都是后端本轮在补的：取不到就 `—`，不编造。
      cacheSize: cacheText || formatBytes(cacheBytes) || "—",
      nextCheck: formatCheckTime(check?.nextAt, "next"),
      check
    };
  });
  const recovery = computed$6(() => ({
    subs: Array.isArray(data.value?.subs) ? data.value?.subs ?? [] : [],
    tasks: Array.isArray(data.value?.tasks) ? data.value?.tasks ?? [] : [],
    queue: Array.isArray(data.value?.queue) ? data.value?.queue ?? [] : []
  }));
  function nextPollDelay() {
    const dl = overview.value.downloading;
    return typeof dl === "number" && dl > 0 ? POLL_ACTIVE_MS : POLL_IDLE_MS;
  }
  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }
  function scheduleNext() {
    clearTimer();
    if (!active) return;
    if (typeof document !== "undefined" && document.hidden) return;
    timer = setTimeout(() => {
      timer = null;
      if (!active) return;
      if (typeof document !== "undefined" && document.hidden) return;
      void refresh(false);
    }, nextPollDelay());
  }
  function nowText() {
    const now = /* @__PURE__ */ new Date();
    return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`;
  }
  async function refresh(fresh = false) {
    if (loading.value) {
      if (fresh) pendingFresh = true;
      return;
    }
    loading.value = true;
    let queuedFresh = false;
    const token = gate.start();
    try {
      const params = {};
      if (fresh) params.fresh = 1;
      else if (rev.value) params.rev = rev.value;
      const config = Object.keys(params).length ? { params } : void 0;
      const res = await client().get("plugin/bootstrap", config);
      if (!gate.accept(token)) return;
      const payload = res && typeof res === "object" && "data" in res && "success" in res ? res.data ?? {} : res ?? {};
      if (typeof payload.rev === "string" && payload.rev) {
        rev.value = payload.rev;
      }
      if (payload.unchanged !== true) {
        data.value = payload;
      }
      error.value = "";
      updatedAt.value = nowText();
    } catch (err) {
      error.value = errorText(err);
    } finally {
      loading.value = false;
      if (pendingFresh) {
        pendingFresh = false;
        queuedFresh = true;
        void refresh(true);
      }
      if (!queuedFresh) {
        scheduleNext();
      }
    }
  }
  function onVisibility() {
    if (typeof document !== "undefined" && !document.hidden) {
      clearTimer();
      void refresh(false);
    }
  }
  function start() {
    if (active) return;
    active = true;
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }
    void refresh(false);
  }
  function stop() {
    active = false;
    clearTimer();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", onVisibility);
    }
  }
  return { data, error, loading, updatedAt, rev, overview, recovery, refresh, start, stop };
}

const {computed: computed$5,reactive,ref: ref$6,shallowRef: shallowRef$1} = await importShared('vue');
function sameNotify(a, b) {
  return a.notifyPush === b.notifyPush && a.notifyCron === b.notifyCron && a.notifyChannels.length === b.notifyChannels.length && a.notifyChannels.every((item, index) => item === b.notifyChannels[index]) && a.notifyKinds.length === b.notifyKinds.length && a.notifyKinds.every((item, index) => item === b.notifyKinds[index]);
}
function cronTextOf(cron) {
  if (!cron || typeof cron !== "object") return "";
  const part = (value) => {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (Array.isArray(value) && value.length) return value.length > 1 ? value.join(",") : String(value[0]);
    return typeof value === "number" ? String(value) : "*";
  };
  return ["minute", "hour", "day", "month", "day_of_week"].map((key) => part(cron[key])).join(" ");
}
function useSettingsDraft(options) {
  const apiOf = () => resolveApi(options.api);
  const t = hostToast(options.toast);
  const rulePlain = ref$6(null);
  const rule = rulePlain;
  const hostConfig = reactive(normalizeHostConfig(options.initialConfig));
  const sites = ref$6([]);
  const sitesLoaded = ref$6(false);
  const downloaders = ref$6([]);
  const notices = ref$6([]);
  const cacheText = ref$6("");
  const cacheBytes = ref$6(null);
  const checkInfo = ref$6(null);
  const bootstrapEnabled = ref$6(null);
  const hostLoaded = ref$6(
    Boolean(options.initialConfig && Object.keys(options.initialConfig).length > 0)
  );
  const loading = ref$6(false);
  const loaded = ref$6(false);
  const saving = ref$6(false);
  const noticeLoading = ref$6(false);
  const cacheCleaning = ref$6(false);
  const error = ref$6("");
  const notifySettings = ref$6({ ...NOTIFY_DEFAULTS });
  const notifyPatches = ref$6({});
  const notifyView = computed$5(() => ({ ...notifySettings.value, ...notifyPatches.value }));
  const notifyMeta = ref$6(null);
  const notifyLoaded = ref$6(false);
  const notifyLoadError = ref$6("");
  const ruleBase = shallowRef$1(null);
  const hostBase = shallowRef$1(null);
  let hostHydrated = false;
  let ruleHydrated = false;
  function applyHostDraft(config) {
    Object.assign(hostConfig, {
      ...config,
      subtitle_mp_sites: [...config.subtitle_mp_sites],
      subtitle_external_sources: config.subtitle_external_sources.map((source) => ({ ...source })),
      subtitle_languages: [...config.subtitle_languages],
      subtitle_roots: [...config.subtitle_roots]
    });
  }
  function hydrateHostFromProps() {
    if (hostHydrated) return;
    hostHydrated = true;
    hostBase.value = normalizeHostConfig(options.initialConfig);
    applyHostDraft(hostBase.value);
  }
  hydrateHostFromProps();
  function hydrateHost(conf) {
    if (!conf || typeof conf !== "object") return;
    if (hostDirty.value) return;
    const next = normalizeHostConfig(conf);
    hostHydrated = true;
    applyHostDraft(next);
    hostBase.value = { ...next };
    hostLoaded.value = true;
  }
  function applyBootstrap(data) {
    if (!data || typeof data !== "object") return;
    if (Array.isArray(data.sites)) {
      sites.value = data.sites.map((item) => {
        const site = item || {};
        return {
          id: site.id ?? null,
          name: str(site.name),
          adapter: str(site.adapter) || void 0,
          adapterLabel: str(site.adapterLabel) || void 0
        };
      }).filter((item) => item.name);
      sitesLoaded.value = true;
    }
    if (Array.isArray(data.downloaders)) downloaders.value = toDownloaderOptions(data.downloaders);
    if (Array.isArray(data.notices)) notices.value = data.notices;
    const text = str(data.cacheSizeText).trim();
    const bytes = Number.isFinite(Number(data.cacheSize)) ? Number(data.cacheSize) : null;
    cacheBytes.value = bytes;
    cacheText.value = text || formatBytes(bytes);
    checkInfo.value = toCheckInfo(data.check);
    if (typeof data.enabled === "boolean") bootstrapEnabled.value = data.enabled;
    if (!ruleHydrated && !rule.value && !ruleDirty.value && data.defaultRule) {
      ruleHydrated = true;
      rule.value = toRuleState(data.defaultRule);
    }
    if (!hostLoaded.value && typeof data.enabled === "boolean" && !hostDirty.value) {
      hostBase.value = { ...hostBase.value ?? normalizeHostConfig(hostConfig), enabled: data.enabled };
      hostConfig.enabled = data.enabled;
    }
  }
  async function loadRule() {
    const res = await apiOf().get("plugin/rule");
    const payload = unwrap(res) ?? {};
    const raw = payload && typeof payload === "object" && "rule" in payload ? payload.rule : payload;
    const next = toRuleState(raw);
    if (ruleDirty.value) {
      ruleBase.value = { ...next };
      return;
    }
    rule.value = next;
    ruleBase.value = { ...next };
  }
  async function loadNotices() {
    noticeLoading.value = true;
    try {
      const res = await apiOf().get("plugin/notices");
      const payload = unwrap(res) ?? {};
      const list = Array.isArray(payload) ? payload : payload?.notices;
      notices.value = Array.isArray(list) ? list : [];
    } catch (err) {
      error.value = errorText(err);
      t.warning(`通知读取失败：${error.value}`);
    } finally {
      noticeLoading.value = false;
    }
  }
  async function reloadNotices() {
    await loadNotices();
  }
  async function load() {
    loading.value = true;
    error.value = "";
    let ok = false;
    try {
      await loadRule();
      ok = true;
    } catch (err) {
      error.value = errorText(err);
      if (!rule.value) {
        rule.value = { ...RULE_FALLBACK };
        ruleBase.value = { ...RULE_FALLBACK };
      }
    } finally {
      loading.value = false;
    }
    await loadNotices();
    if (ok) loaded.value = true;
    return ok;
  }
  function ensureNotifyLoaded() {
    if (notifyLoaded.value) return;
    void loadNotify();
  }
  async function loadNotify() {
    notifyLoadError.value = "";
    try {
      const res = await apiOf().get("plugin/notify");
      const payload = unwrap(res);
      const conf = payload && typeof payload === "object" ? payload.conf : null;
      notifySettings.value = toNotifySettings(conf);
      const channels = Array.isArray(payload?.channels) ? payload.channels : [];
      const kinds = Array.isArray(payload?.kinds) ? payload.kinds : [];
      notifyMeta.value = {
        channels: channels.map((row) => ({ name: String(row?.name || ""), label: String(row?.label || row?.name || "") })).filter((row) => row.name),
        kinds: kinds.map((row) => ({ name: String(row?.name || ""), label: String(row?.label || row?.name || "") })).filter((row) => row.name),
        cronText: cronTextOf(payload?.cron)
      };
      notifyLoaded.value = true;
    } catch (err) {
      notifySettings.value = { ...NOTIFY_DEFAULTS };
      notifyLoadError.value = errorText(err);
    }
  }
  function patchNotify(patch) {
    notifyPatches.value = { ...notifyPatches.value, ...patch };
  }
  async function testChannel(channel) {
    try {
      const res = await apiOf().post("plugin/notify/test", { channel });
      const payload = unwrap(res);
      if (payload && typeof payload === "object" && payload.success === false) {
        t.warning(str(payload.message) || `测试失败（${channel}）`);
        return;
      }
      t.info(str(payload?.message) || `已交给 MoviePilot 推送（${channel}）`);
      await reloadNotices();
    } catch (err) {
      t.warning(`测试失败（${channel}）：${errorText(err)}`);
    }
  }
  const ruleDirty = computed$5(() => !sameRule(rule.value, ruleBase.value));
  const hostDirty = computed$5(() => !sameHost(hostConfig, hostBase.value));
  const notifyDirty = computed$5(() => !sameNotify(notifyView.value, notifySettings.value));
  const dirty = computed$5(() => ruleDirty.value || hostDirty.value || notifyDirty.value);
  const receipts = reactive({ rule: "", host: "" });
  const connectionChanged = computed$5(() => (hostConfig.emby_host || "") !== (hostBase.value?.emby_host || "") || (hostConfig.emby_apikey || "") !== (hostBase.value?.emby_apikey || ""));
  const saveButtonLabel = computed$5(() => dirty.value ? "保存修改 ● 未保存" : "保存修改");
  const enabledKnown = computed$5(
    () => hostLoaded.value || typeof options.initialConfig?.enabled === "boolean" || bootstrapEnabled.value !== null
  );
  const validation = computed$5(() => embyHalfFilled(hostConfig));
  function sectionDirty(key) {
    const group = DIRTY_GROUPS[key] || "none";
    if (group === "rule") return ruleDirty.value || btDirty.value;
    if (group === "host") return hostDirty.value;
    if (group === "notify") return notifyDirty.value;
    if (group === "both") return dirty.value;
    return false;
  }
  function toHostPayload(from) {
    return {
      enabled: from.enabled,
      proxy: str(from.proxy).trim(),
      javdb_bin: str(from.javdb_bin).trim(),
      data_root: str(from.data_root).trim(),
      emby_host: str(from.emby_host).trim(),
      emby_apikey: str(from.emby_apikey).trim(),
      media_server_type: toMediaServerType(from.media_server_type),
      media_library_filter: str(from.media_library_filter).trim(),
      cache_max_gb: toCacheGbText(str(from.cache_max_gb).trim()),
      // 同理：`/img` 的两道闸也存「真正生效的那个数」，否则 GET 回来是空串，界面看不出当前口径。
      img_rate_limit: toImgRateText(str(from.img_rate_limit).trim()),
      img_concurrency: toImgConcurrencyText(str(from.img_concurrency).trim()),
      subtitle_mp_sites: [...from.subtitle_mp_sites],
      subtitle_external_sources: from.subtitle_external_sources.map((source) => ({ ...source })),
      subtitle_auto: from.subtitle_auto,
      subtitle_roots: [...from.subtitle_roots],
      subtitle_languages: [...from.subtitle_languages]
    };
  }
  function sameNotifyField(saved, key, value) {
    const normalized = toNotifySettings({ ...saved, [key]: value })[key];
    return JSON.stringify(normalized ?? null) === JSON.stringify(saved[key] ?? null);
  }
  async function save() {
    if (saving.value) return false;
    if (!dirty.value) return true;
    saving.value = true;
    const ruleSnapshot = ruleDirty.value && rule.value ? { ...rule.value } : null;
    const notifySnapshot = notifyDirty.value ? { ...notifyPatches.value } : {};
    const notifyBase = { ...notifySettings.value };
    const hostSnapshot = hostDirty.value ? toHostPayload(hostConfig) : null;
    try {
      if (ruleSnapshot || Object.keys(notifySnapshot).length) {
        receipts.rule = "保存中";
        const rulePayload = {
          ...ruleSnapshot ?? {},
          ...notifySnapshot
        };
        const res = await apiOf().post("plugin/rule", { rule: rulePayload });
        const payload = unwrap(res) ?? {};
        if (payload?.success === false) {
          receipts.rule = "保存失败";
          t.error(str(payload?.message) || "默认规则保存失败");
          return false;
        }
        const savedRule = payload?.rule && typeof payload.rule === "object" ? payload.rule : null;
        if (ruleSnapshot) {
          const base = toRuleState(savedRule ?? ruleSnapshot);
          ruleBase.value = { ...base };
          if (rule.value && sameRule(rule.value, ruleSnapshot)) rule.value = { ...base };
        }
        if (Object.keys(notifySnapshot).length) {
          const savedNotify = toNotifySettings(savedRule ?? { ...notifyBase, ...notifySnapshot });
          notifySettings.value = savedNotify;
          const pending = {};
          for (const key of NOTIFY_KEYS) {
            if (!(key in notifyPatches.value)) continue;
            if (!sameNotifyField(savedNotify, key, notifyPatches.value[key])) {
              pending[key] = notifyPatches.value[key];
            }
          }
          notifyPatches.value = pending;
        }
        receipts.rule = "已保存";
      }
      if (hostSnapshot) {
        receipts.host = "保存中";
        await options.onSaveHost({ ...hostSnapshot });
        receipts.host = "已保存";
        hostBase.value = { ...hostSnapshot };
        if (sameHost(toHostPayload(hostConfig), hostSnapshot)) {
          applyHostDraft(hostSnapshot);
        }
      }
      t.success(dirty.value ? "已保存（保存期间的新改动尚未提交）" : "已保存");
      return true;
    } catch (err) {
      if (receipts.rule === "保存中") receipts.rule = "保存失败";
      if (receipts.host === "保存中") receipts.host = "保存失败";
      t.error(`保存失败：${errorText(err)}`);
      return false;
    } finally {
      saving.value = false;
    }
  }
  function resetRule() {
    if (ruleBase.value) rule.value = { ...ruleBase.value };
  }
  function reset() {
    resetRule();
    if (hostBase.value) applyHostDraft(hostBase.value);
    notifyPatches.value = {};
  }
  async function clearNotices() {
    try {
      const res = await apiOf().delete?.("plugin/notices");
      const payload = unwrap(res) ?? {};
      if (payload?.success === false) {
        t.warning(str(payload?.message) || "清空通知失败");
        return false;
      }
      notices.value = [];
      t.success("通知已清空");
      return true;
    } catch (err) {
      t.error(`清空通知失败：${errorText(err)}`);
      return false;
    }
  }
  async function cleanCache() {
    if (cacheCleaning.value) return false;
    cacheCleaning.value = true;
    try {
      const res = await apiOf().post("plugin/cache/clean", {});
      const payload = unwrap(res) ?? {};
      if (payload?.success === false) {
        t.warning(str(payload?.message) || "清理缓存失败");
        return false;
      }
      const freed = str(payload?.freedText).trim();
      const message = str(payload?.message).trim();
      if (typeof payload?.cacheSize === "number") {
        cacheBytes.value = payload.cacheSize;
      }
      if (payload?.cacheSizeText !== void 0) {
        cacheText.value = str(payload?.cacheSizeText);
      }
      t.success(message || (freed ? `缓存已清理，释放 ${freed}` : "缓存已清理"));
      return true;
    } catch (err) {
      t.error(`清理缓存失败：${errorText(err)}`);
      return false;
    } finally {
      cacheCleaning.value = false;
    }
  }
  return {
    rule,
    hostConfig,
    notifyView,
    notifyMeta,
    notifyLoaded,
    notifyLoadError,
    sites,
    sitesLoaded,
    downloaders,
    notices,
    cacheText,
    cacheBytes,
    checkInfo,
    ruleDirty,
    receipts,
    connectionChanged,
    hostDirty,
    notifyDirty,
    dirty,
    enabledKnown,
    hostLoaded,
    saveButtonLabel,
    validation,
    loading,
    loaded,
    saving,
    noticeLoading,
    cacheCleaning,
    error,
    sectionDirty,
    load,
    ensureNotifyLoaded,
    loadNotify,
    patchNotify,
    testChannel,
    applyBootstrap,
    hydrateHost,
    save,
    reset,
    resetRule,
    loadNotices,
    reloadNotices,
    // `cleanNotices` 是 `clearNotices` 的对外名（0.9.1 起才进接口表：设置台「通知」栏的
    // 「清空通知」走的是 `Console.clearNotices`，它内部用 `store.clearNotices()`，不读这一项；
    // 保留导出只为将来别处要用时不必再改接口）。
    cleanNotices: clearNotices,
    cleanCache
  };
}

const {ref: ref$5} = await importShared('vue');
function webCaptchaText(value) {
  return value.normalize("NFKC").replace(/[^A-Za-z0-9]/g, "").slice(0, 5);
}
function parseJavdbAuthPayload(raw) {
  if (!raw || typeof raw !== "object") {
    return {
      status: "error",
      loggedIn: false,
      javdbReady: false,
      account: "",
      message: "未收到有效的登录态检测响应",
      detail: ""
    };
  }
  const src = raw;
  const checkedNum = Number(src.checked_at);
  const checkedAt = Number.isFinite(checkedNum) && checkedNum > 0 ? checkedNum : void 0;
  const detail = String(src.detail ?? "").trim();
  const message = String(src.message ?? "").trim();
  const account = String(src.username ?? src.account ?? "").trim();
  const reason = String(src.reason ?? "");
  if (src.success === false || reason === "upgrade_required") {
    return {
      status: "error",
      reason,
      loggedIn: false,
      javdbReady: src.javdb_ready === true,
      checkedAt,
      account: "",
      message: message || "检测登录态失败",
      detail
    };
  }
  if (src.javdb_ready === false) {
    return {
      status: "unavailable",
      loggedIn: false,
      javdbReady: false,
      checkedAt,
      account: "",
      message: message || "javdb 二进制尚未就绪",
      detail
    };
  }
  if (src.logged_in === true) {
    return {
      status: "valid",
      loggedIn: true,
      javdbReady: true,
      checkedAt,
      account,
      message: message || "JavDB 登录态有效",
      detail
    };
  }
  return {
    status: "invalid",
    loggedIn: false,
    javdbReady: true,
    checkedAt,
    account: "",
    message: message || "JavDB 登录已失效，请到设置台用图形验证码重新登录",
    detail
  };
}
function createJavdbAuthChecker(getApi, toast) {
  const checking = ref$5(false);
  const loggingIn = ref$5(false);
  const loginError = ref$5("");
  const captchaKey = ref$5("");
  const webCaptcha = ref$5(false);
  const captchaImage = ref$5("");
  const captchaExpiresAt = ref$5(0);
  const captchaLoading = ref$5(false);
  const captchaError = ref$5("");
  let captchaRevision = 0;
  let loginRevision = 0;
  const state = ref$5({
    status: "unknown",
    loggedIn: false,
    javdbReady: true,
    account: "",
    message: "尚未检测",
    detail: ""
  });
  async function check(fresh = false) {
    if (checking.value) return state.value;
    const client = getApi();
    if (!client || typeof client.get !== "function") {
      if (fresh) toast?.warning?.("宿主 api 不可用");
      return state.value;
    }
    checking.value = true;
    const revision = loginRevision;
    try {
      const res = await client.get(
        "plugin/javdb/auth",
        fresh ? { params: { fresh: 1 } } : void 0
      );
      const payload = unwrap(res);
      if (revision !== loginRevision) return state.value;
      const parsed = parseJavdbAuthPayload(payload);
      state.value = parsed;
      if (fresh) {
        if (parsed.status === "valid") toast?.success?.(parsed.message);
        else toast?.warning?.(parsed.message);
      }
      return parsed;
    } catch (err) {
      if (revision !== loginRevision) return state.value;
      const msg = errorText(err);
      const next = {
        status: "error",
        loggedIn: false,
        javdbReady: false,
        account: "",
        message: `检测登录态失败：${msg}`,
        detail: ""
      };
      state.value = next;
      if (fresh) toast?.warning?.(next.message);
      return next;
    } finally {
      checking.value = false;
    }
  }
  async function fetchCaptcha(proxy = "", source) {
    if (captchaLoading.value) return false;
    const client = getApi();
    if (!client || typeof client.post !== "function") {
      captchaError.value = "宿主 api 不可用，无法获取验证码";
      return false;
    }
    clearCaptcha();
    captchaLoading.value = true;
    const revision = captchaRevision;
    try {
      const body = {};
      if (source) body.source = source;
      const value = String(proxy ?? "").trim();
      if (value) body.proxy = value;
      const res = await client.post("plugin/javdb/captcha", body);
      if (revision !== captchaRevision) return false;
      const payload = unwrap(res);
      const src = payload && typeof payload === "object" ? payload : {};
      const image = String(src.image ?? "").trim();
      const key = String(src.captchaKey ?? src.captcha_key ?? "").trim();
      if (src.success === false || !image || !key) {
        captchaError.value = String(src.message ?? "").trim() || "取验证码失败：服务端没有返回图片";
        return false;
      }
      const ttl = Number(src.expiresIn ?? src.expires_in ?? 0);
      if (source && (src.source ?? "app") !== source) {
        captchaError.value = "验证码来源与登录方式不一致，请刷新插件后重试。";
        return false;
      }
      webCaptcha.value = src.source === "web";
      captchaKey.value = key;
      captchaImage.value = image;
      captchaExpiresAt.value = Date.now() + (Number.isFinite(ttl) && ttl > 0 ? ttl : 300) * 1e3;
      return true;
    } catch (err) {
      if (revision === captchaRevision) captchaError.value = `取验证码失败：${errorText(err)}`;
      return false;
    } finally {
      captchaLoading.value = false;
    }
  }
  function clearCaptcha() {
    captchaRevision++;
    captchaError.value = "";
    webCaptcha.value = false;
    captchaKey.value = "";
    captchaImage.value = "";
    captchaExpiresAt.value = 0;
  }
  function applySuccess(src, fallback) {
    loginRevision++;
    clearCaptcha();
    resetRanksAfterLogin();
    const checkedNum = Number(src.checked_at);
    state.value = {
      status: "valid",
      loggedIn: true,
      javdbReady: true,
      checkedAt: Number.isFinite(checkedNum) && checkedNum > 0 ? checkedNum : void 0,
      account: String(src.username ?? src.account ?? "").trim(),
      message: String(src.message ?? "").trim() || fallback,
      detail: String(src.detail ?? "").trim()
    };
    loginError.value = "";
    return state.value;
  }
  function applyFailure(src, fallback) {
    const detail = String(src.detail ?? "").trim();
    const message = String(src.message ?? "").trim();
    const text = message || detail || fallback;
    const reason = String(src.reason ?? "").trim();
    loginError.value = text;
    if (state.value.status !== "unknown") return { ok: false, reason, message: text };
    const failed = ["upgrade_required", "timeout", "network", "protocol", "web_denied", "rate_limited", "write_failed"].includes(reason);
    state.value = {
      status: failed ? "error" : "invalid",
      reason,
      loggedIn: false,
      javdbReady: state.value.javdbReady,
      checkedAt: state.value.checkedAt,
      account: "",
      message: text,
      detail
    };
    return { ok: false, reason, message: text };
  }
  async function login(username, password, options = {}) {
    const user = String(username ?? "").trim();
    const pwd = String(password ?? "");
    if (!user || !pwd) {
      loginError.value = "请填写账号和密码";
      return { ok: false, reason: "invalid_input", message: loginError.value };
    }
    if (loggingIn.value) {
      return { ok: false, reason: "busy", message: "登录请求进行中，请稍候" };
    }
    const client = getApi();
    if (!client || typeof client.post !== "function") {
      loginError.value = "宿主 api 不可用，无法登录";
      return { ok: false, reason: "error", message: loginError.value };
    }
    loggingIn.value = true;
    loginError.value = "";
    try {
      const body = { username: user, password: pwd };
      if (typeof options.autoRelogin === "boolean") body.autoRelogin = options.autoRelogin;
      const proxy = String(options.proxy ?? "").trim();
      if (proxy) body.proxy = proxy;
      const key = String(options.captchaKey ?? "").trim();
      const code = String(options.captcha ?? "").trim();
      if ((options.captchaKey !== void 0 || options.captcha !== void 0) && (!key || !code)) {
        loginError.value = "验证码不完整，请重新取图并填写验证码。";
        return { ok: false, reason: "invalid_captcha", message: loginError.value };
      }
      if (key && code) {
        body.captchaKey = key;
        body.captcha = code;
      }
      const res = await client.post("plugin/javdb/login", body);
      const payload = unwrap(res);
      const src = payload && typeof payload === "object" ? payload : {};
      if (src.success === true || src.ok === true) {
        const next = applySuccess(src, "JavDB 登录成功");
        return { ok: true, reason: "", message: next.message };
      }
      return applyFailure(src, "登录失败：检查账号密码与代理");
    } catch (err) {
      const text = `登录失败：${errorText(err)}`;
      loginError.value = text;
      return { ok: false, reason: "network", message: text };
    } finally {
      loggingIn.value = false;
    }
  }
  async function importToken(token, proxy = "") {
    const value = String(token ?? "").trim();
    if (!value) {
      loginError.value = "请粘贴 JavDB 登录 token";
      return { ok: false, reason: "invalid_input", message: loginError.value };
    }
    if (loggingIn.value) {
      return { ok: false, reason: "busy", message: "登录请求进行中，请稍候" };
    }
    const client = getApi();
    if (!client || typeof client.post !== "function") {
      loginError.value = "宿主 api 不可用，无法导入";
      return { ok: false, reason: "error", message: loginError.value };
    }
    loggingIn.value = true;
    loginError.value = "";
    try {
      const body = { token: value };
      const draft = String(proxy ?? "").trim();
      if (draft) body.proxy = draft;
      const res = await client.post("plugin/javdb/token", body);
      const payload = unwrap(res);
      const src = payload && typeof payload === "object" ? payload : {};
      if (src.success === true || src.ok === true) {
        const next = applySuccess(src, "JavDB 登录成功");
        return { ok: true, reason: "", message: next.message };
      }
      return applyFailure(src, "导入失败：token 无效或已过期");
    } catch (err) {
      const text = `导入失败：${errorText(err)}`;
      loginError.value = text;
      return { ok: false, reason: "network", message: text };
    } finally {
      loggingIn.value = false;
    }
  }
  return {
    checking,
    loggingIn,
    loginError,
    state,
    captchaKey,
    webCaptcha,
    captchaImage,
    captchaExpiresAt,
    captchaLoading,
    captchaError,
    check,
    login,
    importToken,
    fetchCaptcha,
    clearCaptcha
  };
}

const {defineComponent:_defineComponent$3} = await importShared('vue');

const {resolveComponent:_resolveComponent$3,createVNode:_createVNode$3,createTextVNode:_createTextVNode$2,withCtx:_withCtx$3,createElementVNode:_createElementVNode$3,toDisplayString:_toDisplayString$3,unref:_unref$2,openBlock:_openBlock$3,createElementBlock:_createElementBlock$3,createCommentVNode:_createCommentVNode$2,createBlock:_createBlock$3,withKeys:_withKeys$1,Fragment:_Fragment$3} = await importShared('vue');

const _hoisted_1$3 = { class: "avh-auth" };
const _hoisted_2$3 = { class: "avh-auth__main" };
const _hoisted_3$2 = { class: "avh-auth__head" };
const _hoisted_4$2 = {
  key: 0,
  class: "text-caption text-medium-emphasis"
};
const _hoisted_5$2 = {
  key: 1,
  class: "text-caption text-medium-emphasis"
};
const _hoisted_6$2 = { class: "text-caption text-medium-emphasis mt-1" };
const _hoisted_7$2 = {
  key: 0,
  class: "mt-1 text-medium-emphasis"
};
const _hoisted_8$2 = { class: "avh-login mt-4" };
const _hoisted_9$2 = { class: "avh-login__head" };
const _hoisted_10$2 = {
  key: 0,
  class: "avh-captcha mt-2"
};
const _hoisted_11$2 = { class: "avh-captcha__frame" };
const _hoisted_12$2 = ["src"];
const _hoisted_13$1 = {
  key: 1,
  class: "avh-captcha__empty text-caption text-medium-emphasis"
};
const _hoisted_14$1 = { class: "avh-captcha__side" };
const _hoisted_15$1 = { class: "avh-login__actions" };
const _hoisted_16$1 = {
  key: 0,
  class: "text-caption text-warning"
};
const _hoisted_17$1 = {
  key: 1,
  class: "text-caption text-medium-emphasis"
};
const _hoisted_18$1 = {
  key: 1,
  class: "text-caption text-medium-emphasis mt-2"
};
const _hoisted_19$1 = {
  key: 2,
  class: "text-caption text-medium-emphasis mt-2"
};
const _hoisted_20$1 = {
  key: 5,
  class: "text-caption text-medium-emphasis"
};
const _hoisted_21$1 = { class: "avh-login__actions mt-3" };
const _hoisted_22$1 = { class: "avh-login__actions mt-2" };
const _hoisted_23$1 = {
  key: 1,
  class: "avh-login__advanced mt-2"
};
const _hoisted_24$1 = { class: "avh-login__actions" };
const {computed: computed$4,onBeforeUnmount: onBeforeUnmount$2,onMounted: onMounted$2,ref: ref$4,watch: watch$2} = await importShared('vue');
const _sfc_main$3 = /* @__PURE__ */ _defineComponent$3({
  __name: "GeneralPanel",
  props: {
    config: {},
    enabledKnown: { type: Boolean },
    api: { default: null },
    toast: {}
  },
  emits: ["patch"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const t = hostToast(props.toast);
    const {
      checking: authChecking,
      loggingIn: authLoggingIn,
      loginError: authLoginError,
      state: authState,
      captchaKey: authCaptchaKey,
      webCaptcha,
      captchaImage: authCaptchaImage,
      captchaExpiresAt: authCaptchaExpiresAt,
      captchaLoading: authCaptchaLoading,
      captchaError: authCaptchaError,
      check: checkAuth,
      login: loginJavdb,
      importToken: importJavdbToken,
      fetchCaptcha: fetchJavdbCaptcha,
      clearCaptcha: clearJavdbCaptcha
    } = createJavdbAuthChecker(() => props.api, t);
    const loginFormOpen = ref$4(true);
    const loginUser = ref$4("");
    const loginPassword = ref$4("");
    const showPassword = ref$4(false);
    const autoRelogin = ref$4(false);
    const captchaCode = ref$4("");
    const loginMode = ref$4("web");
    const loginMethods = [
      { title: "官网验证码", value: "web" },
      { title: "App 验证码", value: "app" },
      { title: "命令行登录（高级）", value: "cli" }
    ];
    const cliMode = computed$4(() => loginMode.value === "cli");
    const tokenOpen = ref$4(false);
    const tokenInput = ref$4("");
    const now = ref$4(Date.now());
    let ticker = null;
    watch$2(authCaptchaExpiresAt, () => {
      now.value = Date.now();
    }, { flush: "sync" });
    const captchaRemaining = computed$4(() => {
      const left = authCaptchaExpiresAt.value - now.value;
      return left > 0 ? Math.ceil(left / 1e3) : 0;
    });
    const captchaExpired = computed$4(
      () => !!authCaptchaImage.value && authCaptchaExpiresAt.value > 0 && captchaRemaining.value <= 0
    );
    const captchaCountdown = computed$4(() => {
      const left = captchaRemaining.value;
      if (left <= 0) return "";
      const minutes = Math.floor(left / 60);
      const seconds = left % 60;
      return `${minutes}:${String(seconds).padStart(2, "0")} 后需换图`;
    });
    const canSubmitLogin = computed$4(() => {
      if (authLoggingIn.value || !loginUser.value.trim() || !loginPassword.value) return false;
      if (cliMode.value) return true;
      return !authCaptchaLoading.value && !!authCaptchaKey.value && !!authCaptchaImage.value && !captchaExpired.value && !!captchaCode.value.trim();
    });
    const loginFormVisible = computed$4(
      () => loginFormOpen.value || authState.value.status !== "valid"
    );
    function onLoginEnter(event) {
      enterWithoutComposition(event, () => void submitLogin());
    }
    async function refreshCaptcha() {
      if (authLoggingIn.value || authCaptchaLoading.value) return;
      clearJavdbCaptcha();
      captchaCode.value = "";
      if (loginMode.value !== "cli") await fetchJavdbCaptcha(String(props.config.proxy ?? "").trim(), loginMode.value);
    }
    watch$2(loginMode, () => {
      authLoginError.value = "";
      void refreshCaptcha();
    });
    watch$2(() => props.config.proxy, () => {
      clearJavdbCaptcha();
      captchaCode.value = "";
    });
    async function openLoginForm() {
      loginFormOpen.value = true;
      if (!cliMode.value && (!authCaptchaImage.value || captchaExpired.value)) await refreshCaptcha();
    }
    async function submitLogin() {
      if (authLoggingIn.value) return;
      now.value = Date.now();
      if (!loginUser.value.trim() || !loginPassword.value) {
        authLoginError.value = "请填写账号和密码";
        return;
      }
      const withCaptcha = !cliMode.value;
      if (withCaptcha && (!authCaptchaImage.value || !authCaptchaKey.value || authCaptchaLoading.value || captchaExpired.value)) {
        authLoginError.value = "请先获取有效的验证码图片。";
        return;
      }
      if (withCaptcha && !captchaCode.value.trim()) {
        authLoginError.value = "请输入图片上的验证码（看不清就点「换一张」）";
        return;
      }
      const res = await loginJavdb(loginUser.value, loginPassword.value, {
        autoRelogin: withCaptcha && webCaptcha.value ? void 0 : autoRelogin.value,
        // 上方代理刚填还没保存时，一并作为草稿代理传给后端，首次配置一次搞定
        proxy: String(props.config.proxy ?? "").trim(),
        ...withCaptcha ? { captchaKey: authCaptchaKey.value, captcha: captchaCode.value.trim() } : {}
      });
      loginPassword.value = "";
      showPassword.value = false;
      if (res.ok) {
        clearJavdbCaptcha();
        captchaCode.value = "";
        loginFormOpen.value = false;
        t.success(res.message || "JavDB 登录成功");
        return;
      }
      loginFormOpen.value = true;
      t.warning(res.message || "登录失败");
      if (!cliMode.value && res.reason !== "invalid_input" && res.reason !== "busy") {
        clearJavdbCaptcha();
        captchaCode.value = "";
        if (["invalid_captcha", "session_expired", "bad_credentials", "login_failed"].includes(res.reason)) await refreshCaptcha();
      }
    }
    async function submitToken() {
      const value = tokenInput.value.trim();
      if (!value) {
        authLoginError.value = "请粘贴 JavDB 登录 token";
        return;
      }
      const res = await importJavdbToken(value, String(props.config.proxy ?? "").trim());
      tokenInput.value = "";
      if (res.ok) {
        tokenOpen.value = false;
        loginFormOpen.value = false;
        t.success(res.message || "JavDB 登录成功");
        return;
      }
      t.warning(res.message || "导入失败");
    }
    const authChipColor = computed$4(() => {
      if (authState.value.status === "valid") return "success";
      if (authState.value.status === "error") return "error";
      if (authState.value.status === "invalid" || authState.value.status === "unavailable") return "warning";
      return void 0;
    });
    const authChipText = computed$4(() => {
      switch (authState.value.status) {
        case "valid":
          return "已登录";
        case "invalid":
          return "未登录 / 已失效";
        case "unavailable":
          return "未就绪";
        case "error":
          return "检测失败";
        default:
          return "未检测";
      }
    });
    const authTimeText = computed$4(() => {
      const ms = epochSecondsToMs(authState.value.checkedAt);
      return ms ? formatMoment(ms) : "";
    });
    const authAccountText = computed$4(() => authState.value.account || loginUser.value.trim());
    onMounted$2(() => {
      ticker = setInterval(() => {
        now.value = Date.now();
      }, 1e3);
      if (props.api && typeof props.api.get === "function") {
        void checkAuth(false).then((state) => {
          loginFormOpen.value = state.status !== "valid";
          if (loginFormOpen.value && !authCaptchaImage.value) void refreshCaptcha();
        });
      }
    });
    onBeforeUnmount$2(() => {
      if (ticker) clearInterval(ticker);
      ticker = null;
    });
    function patch(key, value) {
      emit("patch", { [key]: value });
    }
    return (_ctx, _cache) => {
      const _component_v_icon = _resolveComponent$3("v-icon");
      const _component_v_card_title = _resolveComponent$3("v-card-title");
      const _component_v_card_item = _resolveComponent$3("v-card-item");
      const _component_v_switch = _resolveComponent$3("v-switch");
      const _component_v_text_field = _resolveComponent$3("v-text-field");
      const _component_v_divider = _resolveComponent$3("v-divider");
      const _component_v_chip = _resolveComponent$3("v-chip");
      const _component_v_btn = _resolveComponent$3("v-btn");
      const _component_v_alert = _resolveComponent$3("v-alert");
      const _component_v_select = _resolveComponent$3("v-select");
      const _component_v_checkbox = _resolveComponent$3("v-checkbox");
      const _component_v_textarea = _resolveComponent$3("v-textarea");
      const _component_v_card_text = _resolveComponent$3("v-card-text");
      const _component_v_card = _resolveComponent$3("v-card");
      return _openBlock$3(), _createBlock$3(_component_v_card, {
        variant: "tonal",
        class: "avh-panel"
      }, {
        default: _withCtx$3(() => [
          _createVNode$3(_component_v_card_item, null, {
            prepend: _withCtx$3(() => [
              _createVNode$3(_component_v_icon, {
                icon: "mdi-cog-outline",
                color: "primary"
              })
            ]),
            default: _withCtx$3(() => [
              _createVNode$3(_component_v_card_title, null, {
                default: _withCtx$3(() => _cache[14] || (_cache[14] = [
                  _createTextVNode$2("常规")
                ])),
                _: 1
              })
            ]),
            _: 1
          }),
          _createVNode$3(_component_v_card_text, null, {
            default: _withCtx$3(() => [
              _createVNode$3(_component_v_switch, {
                "model-value": props.config.enabled,
                color: "primary",
                "hide-details": "",
                inset: "",
                label: "启用插件",
                class: "mb-2",
                "onUpdate:modelValue": _cache[0] || (_cache[0] = (value) => patch("enabled", value === true))
              }, null, 8, ["model-value"]),
              _cache[26] || (_cache[26] = _createElementVNode$3("p", { class: "text-caption text-medium-emphasis mb-4" }, " 关闭后定时与手动订阅检查均不执行，界面仍可正常浏览。 ", -1)),
              _createVNode$3(_component_v_text_field, {
                "model-value": props.config.proxy,
                label: "javdb 代理地址",
                placeholder: "http://host:port",
                hint: "留空直连",
                "persistent-hint": "",
                variant: "outlined",
                density: "comfortable",
                clearable: "",
                class: "mb-4",
                "onUpdate:modelValue": _cache[1] || (_cache[1] = (value) => patch("proxy", value ?? ""))
              }, null, 8, ["model-value"]),
              _createVNode$3(_component_v_text_field, {
                "model-value": props.config.javdb_bin,
                label: "javdb 路径",
                placeholder: "留空 = 自动下载 / 自动查找",
                hint: "留空自动查找",
                "persistent-hint": "",
                variant: "outlined",
                density: "comfortable",
                clearable: "",
                class: "mb-4",
                "onUpdate:modelValue": _cache[2] || (_cache[2] = (value) => patch("javdb_bin", value ?? ""))
              }, null, 8, ["model-value"]),
              _createVNode$3(_component_v_text_field, {
                "model-value": props.config.data_root,
                label: "数据目录",
                placeholder: "留空 = MP 插件数据目录（/config/plugins/AVHelper）",
                hint: "留空使用默认插件目录",
                "persistent-hint": "",
                variant: "outlined",
                density: "comfortable",
                clearable: "",
                "onUpdate:modelValue": _cache[3] || (_cache[3] = (value) => patch("data_root", value ?? ""))
              }, null, 8, ["model-value"]),
              _createVNode$3(_component_v_divider, { class: "my-4" }),
              _createElementVNode$3("div", _hoisted_1$3, [
                _createElementVNode$3("div", _hoisted_2$3, [
                  _createElementVNode$3("div", _hoisted_3$2, [
                    _cache[15] || (_cache[15] = _createElementVNode$3("span", { class: "text-subtitle-2" }, "JavDB 登录态", -1)),
                    _createVNode$3(_component_v_chip, {
                      color: authChipColor.value,
                      variant: "tonal",
                      size: "x-small",
                      label: ""
                    }, {
                      default: _withCtx$3(() => [
                        _createTextVNode$2(_toDisplayString$3(authChipText.value), 1)
                      ]),
                      _: 1
                    }, 8, ["color"]),
                    _unref$2(authState).status === "valid" && authAccountText.value ? (_openBlock$3(), _createElementBlock$3("span", _hoisted_4$2, " 账号 " + _toDisplayString$3(authAccountText.value), 1)) : _createCommentVNode$2("", true),
                    authTimeText.value ? (_openBlock$3(), _createElementBlock$3("span", _hoisted_5$2, " 检测于 " + _toDisplayString$3(authTimeText.value), 1)) : _createCommentVNode$2("", true)
                  ]),
                  _createElementVNode$3("div", _hoisted_6$2, _toDisplayString$3(_unref$2(authState).message), 1)
                ]),
                _createVNode$3(_component_v_btn, {
                  variant: "outlined",
                  size: "small",
                  "prepend-icon": "mdi-shield-check-outline",
                  loading: _unref$2(authChecking),
                  onClick: _cache[4] || (_cache[4] = ($event) => _unref$2(checkAuth)(true))
                }, {
                  default: _withCtx$3(() => _cache[16] || (_cache[16] = [
                    _createTextVNode$2("检测登录态")
                  ])),
                  _: 1
                }, 8, ["loading"])
              ]),
              _unref$2(authState).status === "invalid" ? (_openBlock$3(), _createBlock$3(_component_v_alert, {
                key: 0,
                type: "warning",
                variant: "tonal",
                density: "compact",
                class: "text-caption mt-3"
              }, {
                default: _withCtx$3(() => [
                  _cache[17] || (_cache[17] = _createTextVNode$2(" 部分榜单和搜索需要登录。请在下方填写账号、密码和图片中的验证码。 ")),
                  _unref$2(authState).detail ? (_openBlock$3(), _createElementBlock$3("div", _hoisted_7$2, _toDisplayString$3(_unref$2(authState).detail), 1)) : _createCommentVNode$2("", true)
                ]),
                _: 1
              })) : _createCommentVNode$2("", true),
              _createElementVNode$3("div", _hoisted_8$2, [
                _createElementVNode$3("div", _hoisted_9$2, [
                  _cache[19] || (_cache[19] = _createElementVNode$3("span", { class: "text-subtitle-2" }, "登录 JavDB", -1)),
                  _unref$2(authState).status === "valid" && !loginFormOpen.value ? (_openBlock$3(), _createBlock$3(_component_v_btn, {
                    key: 0,
                    variant: "text",
                    size: "x-small",
                    "prepend-icon": "mdi-account-switch-outline",
                    onClick: openLoginForm
                  }, {
                    default: _withCtx$3(() => _cache[18] || (_cache[18] = [
                      _createTextVNode$2("切换 / 重新登录账号")
                    ])),
                    _: 1
                  })) : _createCommentVNode$2("", true)
                ]),
                loginFormVisible.value ? (_openBlock$3(), _createElementBlock$3(_Fragment$3, { key: 0 }, [
                  _createVNode$3(_component_v_select, {
                    modelValue: loginMode.value,
                    "onUpdate:modelValue": _cache[5] || (_cache[5] = ($event) => loginMode.value = $event),
                    items: loginMethods,
                    label: "登录方式",
                    variant: "outlined",
                    density: "compact",
                    "hide-details": "",
                    class: "mt-2",
                    disabled: _unref$2(authLoggingIn) || _unref$2(authCaptchaLoading)
                  }, null, 8, ["modelValue", "disabled"]),
                  !cliMode.value ? (_openBlock$3(), _createElementBlock$3("div", _hoisted_10$2, [
                    _createElementVNode$3("div", _hoisted_11$2, [
                      _unref$2(authCaptchaImage) ? (_openBlock$3(), _createElementBlock$3("img", {
                        key: 0,
                        src: _unref$2(authCaptchaImage),
                        alt: "JavDB 登录验证码",
                        class: "avh-captcha__img",
                        title: "点图也能换一张",
                        onClick: refreshCaptcha
                      }, null, 8, _hoisted_12$2)) : (_openBlock$3(), _createElementBlock$3("div", _hoisted_13$1, _toDisplayString$3(_unref$2(authCaptchaLoading) ? "正在取验证码…" : "请获取验证码"), 1))
                    ]),
                    _createElementVNode$3("div", _hoisted_14$1, [
                      _createVNode$3(_component_v_text_field, {
                        "model-value": captchaCode.value,
                        "onUpdate:modelValue": _cache[6] || (_cache[6] = (value) => captchaCode.value = _unref$2(webCaptcha) ? _unref$2(webCaptchaText)(value || "") : value || ""),
                        label: "验证码",
                        placeholder: "请输入图片中的字符",
                        maxlength: _unref$2(webCaptcha) ? 5 : 8,
                        autocapitalize: "off",
                        spellcheck: "false",
                        autocomplete: "off",
                        variant: "outlined",
                        density: "comfortable",
                        "prepend-inner-icon": "mdi-image-text",
                        disabled: _unref$2(authLoggingIn) || !_unref$2(authCaptchaImage) || captchaExpired.value,
                        onKeyup: _withKeys$1(onLoginEnter, ["enter"])
                      }, null, 8, ["model-value", "maxlength", "disabled"]),
                      _createElementVNode$3("div", _hoisted_15$1, [
                        _createVNode$3(_component_v_btn, {
                          variant: "text",
                          size: "small",
                          "prepend-icon": "mdi-refresh",
                          loading: _unref$2(authCaptchaLoading),
                          disabled: _unref$2(authLoggingIn),
                          onClick: refreshCaptcha
                        }, {
                          default: _withCtx$3(() => [
                            _createTextVNode$2(_toDisplayString$3(_unref$2(authCaptchaImage) ? "换一张" : "获取验证码"), 1)
                          ]),
                          _: 1
                        }, 8, ["loading", "disabled"]),
                        captchaExpired.value ? (_openBlock$3(), _createElementBlock$3("span", _hoisted_16$1, "已过期，点「换一张」")) : captchaCountdown.value ? (_openBlock$3(), _createElementBlock$3("span", _hoisted_17$1, _toDisplayString$3(captchaCountdown.value), 1)) : _createCommentVNode$2("", true)
                      ])
                    ])
                  ])) : _createCommentVNode$2("", true),
                  loginMode.value === "web" ? (_openBlock$3(), _createElementBlock$3("p", _hoisted_18$1, " 登录后使用官网账号读取榜单、搜索和详情。仅保存网页会话，保留原 App 登录文件。 ")) : cliMode.value ? (_openBlock$3(), _createElementBlock$3("p", _hoisted_19$1, " 命令行登录不支持在此填写验证码。App 要求升级时请选择官网验证码。 ")) : _createCommentVNode$2("", true),
                  _unref$2(authCaptchaError) && !cliMode.value ? (_openBlock$3(), _createBlock$3(_component_v_alert, {
                    key: 3,
                    type: "warning",
                    variant: "tonal",
                    density: "compact",
                    class: "text-caption mt-2"
                  }, {
                    default: _withCtx$3(() => [
                      _createTextVNode$2(_toDisplayString$3(_unref$2(authCaptchaError)), 1)
                    ]),
                    _: 1
                  })) : _createCommentVNode$2("", true),
                  _createVNode$3(_component_v_text_field, {
                    modelValue: loginUser.value,
                    "onUpdate:modelValue": _cache[7] || (_cache[7] = ($event) => loginUser.value = $event),
                    label: "账号 / 邮箱",
                    placeholder: "JavDB 账号或邮箱",
                    autocomplete: "username",
                    variant: "outlined",
                    density: "comfortable",
                    clearable: "",
                    "prepend-inner-icon": "mdi-account-outline",
                    class: "mt-2",
                    disabled: _unref$2(authLoggingIn)
                  }, null, 8, ["modelValue", "disabled"]),
                  _createVNode$3(_component_v_text_field, {
                    modelValue: loginPassword.value,
                    "onUpdate:modelValue": _cache[8] || (_cache[8] = ($event) => loginPassword.value = $event),
                    label: "密码",
                    placeholder: "JavDB 密码",
                    autocomplete: "current-password",
                    variant: "outlined",
                    density: "comfortable",
                    "prepend-inner-icon": "mdi-lock-outline",
                    "append-inner-icon": showPassword.value ? "mdi-eye-off-outline" : "mdi-eye-outline",
                    type: showPassword.value ? "text" : "password",
                    disabled: _unref$2(authLoggingIn),
                    "onClick:appendInner": _cache[9] || (_cache[9] = ($event) => showPassword.value = !showPassword.value),
                    onKeyup: _withKeys$1(onLoginEnter, ["enter"])
                  }, null, 8, ["modelValue", "append-inner-icon", "type", "disabled"]),
                  loginMode.value !== "web" ? (_openBlock$3(), _createBlock$3(_component_v_checkbox, {
                    key: 4,
                    modelValue: autoRelogin.value,
                    "onUpdate:modelValue": _cache[10] || (_cache[10] = ($event) => autoRelogin.value = $event),
                    label: "Token 过期时自动重登（开启 javdb-cli auto_relogin）",
                    density: "compact",
                    "hide-details": "",
                    color: "primary",
                    class: "mt-1",
                    disabled: _unref$2(authLoggingIn)
                  }, null, 8, ["modelValue", "disabled"])) : _createCommentVNode$2("", true),
                  loginMode.value !== "web" ? (_openBlock$3(), _createElementBlock$3("div", _hoisted_20$1, " 默认关闭。需要验证码时，请手动登录。 ")) : _createCommentVNode$2("", true),
                  _createElementVNode$3("div", _hoisted_21$1, [
                    _createVNode$3(_component_v_btn, {
                      color: "primary",
                      variant: "flat",
                      "prepend-icon": "mdi-login-variant",
                      loading: _unref$2(authLoggingIn),
                      disabled: !canSubmitLogin.value,
                      onClick: submitLogin
                    }, {
                      default: _withCtx$3(() => _cache[20] || (_cache[20] = [
                        _createTextVNode$2("登录 JavDB")
                      ])),
                      _: 1
                    }, 8, ["loading", "disabled"]),
                    _unref$2(authState).status === "valid" ? (_openBlock$3(), _createBlock$3(_component_v_btn, {
                      key: 0,
                      variant: "text",
                      size: "small",
                      onClick: _cache[11] || (_cache[11] = ($event) => loginFormOpen.value = false)
                    }, {
                      default: _withCtx$3(() => _cache[21] || (_cache[21] = [
                        _createTextVNode$2("收起")
                      ])),
                      _: 1
                    })) : _createCommentVNode$2("", true)
                  ]),
                  _cache[22] || (_cache[22] = _createElementVNode$3("div", { class: "text-caption text-medium-emphasis mt-2" }, " 密码仅用于所选登录流程。App 登录使用 javdb-cli 凭据文件，网页登录不保存密码。 ", -1)),
                  _unref$2(authLoginError) ? (_openBlock$3(), _createBlock$3(_component_v_alert, {
                    key: 6,
                    type: "error",
                    variant: "tonal",
                    density: "compact",
                    class: "text-caption mt-2"
                  }, {
                    default: _withCtx$3(() => [
                      _createTextVNode$2(_toDisplayString$3(_unref$2(authLoginError)), 1)
                    ]),
                    _: 1
                  })) : _createCommentVNode$2("", true)
                ], 64)) : _createCommentVNode$2("", true),
                _createElementVNode$3("div", _hoisted_22$1, [
                  _createVNode$3(_component_v_btn, {
                    variant: "text",
                    size: "x-small",
                    "prepend-icon": tokenOpen.value ? "mdi-chevron-up" : "mdi-chevron-down",
                    onClick: _cache[12] || (_cache[12] = ($event) => tokenOpen.value = !tokenOpen.value)
                  }, {
                    default: _withCtx$3(() => _cache[23] || (_cache[23] = [
                      _createTextVNode$2("高级：粘贴 token 导入")
                    ])),
                    _: 1
                  }, 8, ["prepend-icon"])
                ]),
                tokenOpen.value ? (_openBlock$3(), _createElementBlock$3("div", _hoisted_23$1, [
                  _createVNode$3(_component_v_textarea, {
                    modelValue: tokenInput.value,
                    "onUpdate:modelValue": _cache[13] || (_cache[13] = ($event) => tokenInput.value = $event),
                    label: "JavDB token",
                    placeholder: "粘贴 auth.json 里的 token（JWT）",
                    rows: "2",
                    "auto-grow": "",
                    variant: "outlined",
                    density: "comfortable",
                    disabled: _unref$2(authLoggingIn)
                  }, null, 8, ["modelValue", "disabled"]),
                  _createElementVNode$3("div", _hoisted_24$1, [
                    _createVNode$3(_component_v_btn, {
                      size: "small",
                      variant: "flat",
                      "prepend-icon": "mdi-content-save-outline",
                      loading: _unref$2(authLoggingIn),
                      disabled: !tokenInput.value.trim(),
                      onClick: submitToken
                    }, {
                      default: _withCtx$3(() => _cache[24] || (_cache[24] = [
                        _createTextVNode$2("导入 token")
                      ])),
                      _: 1
                    }, 8, ["loading", "disabled"])
                  ]),
                  _cache[25] || (_cache[25] = _createElementVNode$3("div", { class: "text-caption text-medium-emphasis mt-1" }, [
                    _createTextVNode$2(" 一般用不到。导入后会立刻跑一次 "),
                    _createElementVNode$3("code", null, "javdb auth check"),
                    _createTextVNode$2(" 复核，失败会把登录态还原成导入前的样子。 ")
                  ], -1))
                ])) : _createCommentVNode$2("", true)
              ])
            ]),
            _: 1
          })
        ]),
        _: 1
      });
    };
  }
});

const GeneralPanel = /* @__PURE__ */ _export_sfc(_sfc_main$3, [["__scopeId", "data-v-9524fbd8"]]);

const {defineComponent:_defineComponent$2} = await importShared('vue');

const {createElementVNode:_createElementVNode$2,createTextVNode:_createTextVNode$1,resolveComponent:_resolveComponent$2,withCtx:_withCtx$2,createVNode:_createVNode$2,toDisplayString:_toDisplayString$2,openBlock:_openBlock$2,createBlock:_createBlock$2,createCommentVNode:_createCommentVNode$1,createElementBlock:_createElementBlock$2,renderList:_renderList$2,Fragment:_Fragment$2,normalizeClass:_normalizeClass$1,vModelCheckbox:_vModelCheckbox,withDirectives:_withDirectives$1} = await importShared('vue');

const _hoisted_1$2 = { class: "avh-discover" };
const _hoisted_2$2 = {
  key: 0,
  class: "avh-setup"
};
const _hoisted_3$1 = { class: "avh-discover__toolbar" };
const _hoisted_4$1 = { class: "avh-tabs" };
const _hoisted_5$1 = ["aria-pressed", "onClick"];
const _hoisted_6$1 = { class: "avh-tabs" };
const _hoisted_7$1 = ["aria-pressed", "onClick"];
const _hoisted_8$1 = {
  key: 0,
  class: "avh-discover__hint"
};
const _hoisted_9$1 = {
  key: 1,
  class: "avh-discover__hint"
};
const _hoisted_10$1 = {
  class: "avh-discover__hide",
  title: "隐藏已在库、曾下载或有影片记忆（看过 / 不收藏）的卡片"
};
const _hoisted_11$1 = {
  key: 3,
  class: "text-center"
};
const _hoisted_12$1 = {
  key: 4,
  class: "avh-discover__grid"
};
const {computed: computed$3,onMounted: onMounted$1,onUnmounted,ref: ref$3,watch: watch$1} = await importShared('vue');
const _sfc_main$2 = /* @__PURE__ */ _defineComponent$2({
  __name: "DiscoverView",
  props: {
    settingsOpen: { type: Boolean },
    bootstrap: {},
    store: {},
    pluginId: { default: "" },
    api: { default: null },
    toast: {}
  },
  emits: ["switch", "openMovie"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const t = hostToast(props.toast);
    const PERIOD_TABS = [
      { key: "day", name: "日榜" },
      { key: "week", name: "周榜" },
      { key: "month", name: "月榜" }
    ];
    const ZONE_TABS = [
      { key: "censored", name: "有码" },
      { key: "uncensored", name: "无码" },
      { key: "fc2", name: "FC2" }
    ];
    const period = computed$3(() => periodState.value);
    const kind = computed$3(() => kindState.value);
    function pickPeriod(key) {
      periodState.value = key;
    }
    function pickKind(key) {
      kindState.value = key;
    }
    const booted = computed$3(() => props.store.booted.value === true);
    const bootError = computed$3(() => String(props.store.error.value || ""));
    const rankKey = computed$3(() => `rank:${period.value}:${kind.value}`);
    const entry = computed$3(() => rankCache.get(rankKey.value) || null);
    const movies = computed$3(() => entry.value && entry.value.data || []);
    const rankError = computed$3(() => String(entry.value && entry.value.error || ""));
    const hideSeen = ref$3(false);
    const visibleMovies = computed$3(
      () => hideSeen.value ? movies.value.filter((mv) => !isSeenOrOwned(mv)) : movies.value
    );
    const inflight = ref$3(/* @__PURE__ */ new Map());
    const retrying = ref$3(false);
    const reloading = ref$3(false);
    async function loadRank(p, k, force) {
      const key = `rank:${p}:${k}`;
      const previous = rankCache.get(key);
      if (!force && previous && (!previous.recheckAt || previous.recheckAt > Date.now())) return;
      const revision = rankRevision.value;
      if (inflight.value.get(key) === revision) return;
      inflight.value.set(key, revision);
      const failed = (message) => {
        if (!force && previous?.data) {
          previous.recheckAt = Date.now() + 6e4;
          return;
        }
        if (!rankCache.get(key)?.data) rankCache.set(key, { error: message });
        t.warning(force ? "重新抓取失败" : "榜单抓取失败");
        t.info(message);
      };
      try {
        const res = await fetchRank(p, k, force);
        if (revision !== rankRevision.value) return;
        if (!res.ok) {
          failed(res.message || "抓取失败，请稍后重试");
          return;
        }
        acceptRank(key, res.movies, res.stale);
        if (force) t.success(`榜单已更新，共 ${res.movies.length} 条`);
      } catch (err) {
        if (revision === rankRevision.value) failed(`抓取失败，请稍后重试（${errorText(err)}）`);
      } finally {
        if (inflight.value.get(key) === revision) inflight.value.delete(key);
      }
    }
    function transportMessage(err) {
      const status2 = Number(err?.response?.status || err?.status || 0);
      if (status2) return `请求失败（HTTP ${status2}）`;
      return `网络请求失败：${errorText(err)}`;
    }
    async function fetchRank(p, k, fresh) {
      const api = props.api;
      if (!api || typeof api.get !== "function") return { ok: false, message: "宿主请求器不可用" };
      let raw;
      try {
        raw = await api.get("plugin/rankings", { params: { period: p, kind: k, ...fresh ? { fresh: 1 } : {} } });
      } catch (err) {
        return { ok: false, message: transportMessage(err) };
      }
      const payload = unwrap(raw);
      if (payload && typeof payload === "object" && payload.success === false) {
        return { ok: false, message: String(payload.message || payload.detail || "") };
      }
      const list = Array.isArray(payload?.movies) ? payload.movies : Array.isArray(payload?.data?.movies) ? payload.data.movies : null;
      if (!list) return { ok: false, message: "服务端没有返回有效榜单" };
      return { ok: true, movies: list, stale: !!(payload?.stale ?? payload?.data?.stale) };
    }
    async function ensureRank() {
      if (bootError.value || !booted.value) return;
      await loadRank(period.value, kind.value, false);
    }
    async function reloadRank() {
      if (reloading.value) return;
      reloading.value = true;
      const p = period.value;
      const k = kind.value;
      try {
        t.info("正在重新抓取榜单…");
        await loadRank(p, k, true);
      } finally {
        reloading.value = false;
      }
    }
    async function retryRank() {
      retrying.value = true;
      try {
        if (bootError.value && !rankCache.has(rankKey.value)) {
          await props.store.refresh();
          return;
        }
        await reloadRank();
      } finally {
        retrying.value = false;
      }
    }
    function isActorFaved(movie) {
      const actor = String(movie.actor || "");
      if (!actor) return false;
      return (props.store.favs.value || []).some((item) => item.name === actor);
    }
    function cardKey(movie, index) {
      return `${movie.number || ""}#${index}`;
    }
    function openCard(movie) {
      emit("openMovie", { number: String(movie.number || ""), id: String(movie.id || "") });
    }
    function hoverCard(movie) {
      prefetchDetail(props.api, movie.number, movie.id);
    }
    watch$1([booted, bootError, rankKey], () => void ensureRank(), { immediate: true });
    let refreshTimer;
    onMounted$1(() => {
      refreshTimer = setInterval(() => {
        if (!document.hidden && !props.settingsOpen && entry.value?.data) void ensureRank();
      }, 15e3);
    });
    onUnmounted(() => clearInterval(refreshTimer));
    watch$1(rankRevision, () => {
      if (booted.value && !bootError.value) void loadRank(period.value, kind.value, true);
    });
    const setup = createJavdbAuthChecker(() => props.api, t);
    const needsLogin = computed$3(() => ["invalid", "unavailable"].includes(setup.state.value.status));
    const connectionOpen = ref$3(false);
    const rankingOk = computed$3(() => !!entry.value?.data && !rankError.value);
    const status = computed$3(() => {
      const auth = setup.state.value.status;
      if (needsLogin.value) return auth === "invalid" ? "登录失效" : "客户端未就绪";
      if (rankingOk.value) return "可浏览";
      return auth === "valid" ? "账号正常，请重试榜单" : auth === "error" ? "连接异常" : "未检查";
    });
    const sourceStatus = computed$3(() => {
      if (!props.bootstrap) return "未检查";
      const sites = props.store.sites.value.length;
      const downloaders = props.store.downloaders.value.length;
      return [sites ? sites + " 个站点" : "未配置站点", downloaders ? downloaders + " 个下载器" : "未发现下载器"].join(" · ");
    });
    function repair(section) {
      requestSettingsSection(section);
      emit("switch");
    }
    watch$1(rankError, (message) => {
      if (message) {
        connectionOpen.value = true;
        void setup.check(false);
      }
    }, { immediate: true });
    watch$1(() => props.settingsOpen, async (open, previous) => {
      if (open || !previous || !rankError.value) return;
      const result = await setup.check(false);
      if (result.status === "valid") await retryRank();
    });
    watch$1(rankingOk, (ok) => {
      if (ok) connectionOpen.value = false;
    });
    watch$1(movies, (list) => prefetchCards(props.api, list), { immediate: true });
    return (_ctx, _cache) => {
      const _component_v_btn = _resolveComponent$2("v-btn");
      return _openBlock$2(), _createElementBlock$2("div", _hoisted_1$2, [
        connectionOpen.value ? (_openBlock$2(), _createElementBlock$2("div", _hoisted_2$2, [
          _createElementVNode$2("div", null, [
            _cache[8] || (_cache[8] = _createElementVNode$2("strong", null, "连接检查", -1)),
            _createVNode$2(_component_v_btn, {
              size: "small",
              variant: "text",
              onClick: _cache[0] || (_cache[0] = ($event) => connectionOpen.value = false)
            }, {
              default: _withCtx$2(() => _cache[7] || (_cache[7] = [
                _createTextVNode$1("收起")
              ])),
              _: 1
            })
          ]),
          _createElementVNode$2("div", null, [
            _cache[11] || (_cache[11] = _createElementVNode$2("b", null, "看榜单", -1)),
            _createElementVNode$2("span", null, _toDisplayString$2(status.value), 1),
            needsLogin.value ? (_openBlock$2(), _createBlock$2(_component_v_btn, {
              key: 0,
              size: "small",
              color: "primary",
              variant: "tonal",
              onClick: _cache[1] || (_cache[1] = ($event) => repair("general"))
            }, {
              default: _withCtx$2(() => _cache[9] || (_cache[9] = [
                _createTextVNode$1("前往常规")
              ])),
              _: 1
            })) : (_openBlock$2(), _createBlock$2(_component_v_btn, {
              key: 1,
              size: "small",
              variant: "tonal",
              loading: retrying.value,
              onClick: retryRank
            }, {
              default: _withCtx$2(() => _cache[10] || (_cache[10] = [
                _createTextVNode$1("重试榜单")
              ])),
              _: 1
            }, 8, ["loading"]))
          ]),
          _createElementVNode$2("div", null, [
            _cache[13] || (_cache[13] = _createElementVNode$2("b", null, "选种下载", -1)),
            _createElementVNode$2("span", null, _toDisplayString$2(sourceStatus.value), 1),
            _createVNode$2(_component_v_btn, {
              size: "small",
              variant: "text",
              onClick: _cache[2] || (_cache[2] = ($event) => repair("sites"))
            }, {
              default: _withCtx$2(() => _cache[12] || (_cache[12] = [
                _createTextVNode$1("站点设置")
              ])),
              _: 1
            })
          ]),
          _createElementVNode$2("div", null, [
            _cache[15] || (_cache[15] = _createElementVNode$2("b", null, "入库核对", -1)),
            _createElementVNode$2("span", null, _toDisplayString$2(_ctx.bootstrap?.libraryConfigured == null ? "未检查" : _ctx.bootstrap.libraryConfigured ? "已配置媒体库" : "可稍后配置，不影响浏览"), 1),
            _createVNode$2(_component_v_btn, {
              size: "small",
              variant: "text",
              onClick: _cache[3] || (_cache[3] = ($event) => repair("library"))
            }, {
              default: _withCtx$2(() => _cache[14] || (_cache[14] = [
                _createTextVNode$1("媒体库设置")
              ])),
              _: 1
            })
          ])
        ])) : bootError.value || rankError.value || booted.value ? (_openBlock$2(), _createElementBlock$2("button", {
          key: 1,
          type: "button",
          class: "avh-connection",
          onClick: _cache[4] || (_cache[4] = ($event) => connectionOpen.value = true)
        }, "连接检查")) : _createCommentVNode$1("", true),
        !booted.value && !bootError.value ? (_openBlock$2(), _createBlock$2(PosterGridSkeleton, {
          key: 2,
          count: 12
        })) : (_openBlock$2(), _createElementBlock$2(_Fragment$2, { key: 3 }, [
          _createElementVNode$2("div", _hoisted_3$1, [
            _createElementVNode$2("div", _hoisted_4$1, [
              (_openBlock$2(), _createElementBlock$2(_Fragment$2, null, _renderList$2(PERIOD_TABS, (item) => {
                return _createElementVNode$2("button", {
                  key: item.key,
                  class: _normalizeClass$1({ "avh-tabs__on": item.key === period.value }),
                  "aria-pressed": item.key === period.value,
                  onClick: ($event) => pickPeriod(item.key)
                }, _toDisplayString$2(item.name), 11, _hoisted_5$1);
              }), 64))
            ]),
            _createElementVNode$2("div", _hoisted_6$1, [
              (_openBlock$2(), _createElementBlock$2(_Fragment$2, null, _renderList$2(ZONE_TABS, (item) => {
                return _createElementVNode$2("button", {
                  key: item.key,
                  class: _normalizeClass$1({ "avh-tabs__on": item.key === kind.value }),
                  "aria-pressed": item.key === kind.value,
                  onClick: ($event) => pickKind(item.key)
                }, _toDisplayString$2(item.name), 11, _hoisted_7$1);
              }), 64))
            ]),
            !bootError.value && entry.value && entry.value.data ? (_openBlock$2(), _createElementBlock$2("span", _hoisted_8$1, [
              _createTextVNode$1(_toDisplayString$2(visibleMovies.value.length) + " 部", 1),
              hideSeen.value ? (_openBlock$2(), _createElementBlock$2(_Fragment$2, { key: 0 }, [
                _createTextVNode$1("（共 " + _toDisplayString$2(entry.value.data.length) + "，隐藏 " + _toDisplayString$2(movies.value.length - visibleMovies.value.length) + "）", 1)
              ], 64)) : _createCommentVNode$1("", true)
            ])) : _createCommentVNode$1("", true),
            entry.value?.stale ? (_openBlock$2(), _createElementBlock$2("span", _hoisted_9$1, "显示上次成功的榜单")) : _createCommentVNode$1("", true),
            _cache[18] || (_cache[18] = _createElementVNode$2("div", { class: "avh-discover__spacer" }, null, -1)),
            _createElementVNode$2("label", _hoisted_10$1, [
              _withDirectives$1(_createElementVNode$2("input", {
                "onUpdate:modelValue": _cache[5] || (_cache[5] = ($event) => hideSeen.value = $event),
                type: "checkbox",
                class: "avh-discover__hidebox"
              }, null, 512), [
                [_vModelCheckbox, hideSeen.value]
              ]),
              _cache[16] || (_cache[16] = _createTextVNode$1(" 隐藏已看/在库 "))
            ]),
            !bootError.value ? (_openBlock$2(), _createBlock$2(_component_v_btn, {
              key: 2,
              variant: "outlined",
              size: "small",
              loading: reloading.value,
              disabled: reloading.value || inflight.value.has(rankKey.value),
              onClick: reloadRank
            }, {
              default: _withCtx$2(() => _cache[17] || (_cache[17] = [
                _createTextVNode$1("↻ 重新抓取")
              ])),
              _: 1
            }, 8, ["loading", "disabled"])) : _createCommentVNode$1("", true)
          ]),
          bootError.value ? (_openBlock$2(), _createBlock$2(ErrorState, {
            key: 0,
            message: `插件状态读取失败：${bootError.value}（仍可尝试直接抓取榜单）`,
            retrying: retrying.value,
            onRetry: retryRank
          }, null, 8, ["message", "retrying"])) : (_openBlock$2(), _createElementBlock$2(_Fragment$2, { key: 1 }, [
            rankError.value ? (_openBlock$2(), _createBlock$2(ErrorState, {
              key: 0,
              message: rankError.value,
              retrying: retrying.value,
              onRetry: retryRank
            }, null, 8, ["message", "retrying"])) : !entry.value ? (_openBlock$2(), _createBlock$2(PosterGridSkeleton, {
              key: 1,
              count: 12
            })) : !movies.value.length ? (_openBlock$2(), _createBlock$2(EmptyState, {
              key: 2,
              text: "该榜单暂无数据，换个周期 / 分类试试"
            })) : !visibleMovies.value.length ? (_openBlock$2(), _createElementBlock$2("div", _hoisted_11$1, [
              _createVNode$2(EmptyState, { text: "这一档里的卡片都已看过或在库" }),
              _createVNode$2(_component_v_btn, {
                color: "primary",
                variant: "tonal",
                onClick: _cache[6] || (_cache[6] = ($event) => hideSeen.value = false)
              }, {
                default: _withCtx$2(() => _cache[19] || (_cache[19] = [
                  _createTextVNode$1("清除隐藏筛选")
                ])),
                _: 1
              })
            ])) : (_openBlock$2(), _createElementBlock$2("div", _hoisted_12$1, [
              (_openBlock$2(true), _createElementBlock$2(_Fragment$2, null, _renderList$2(visibleMovies.value, (movie, index) => {
                return _openBlock$2(), _createBlock$2(NumCard, {
                  key: cardKey(movie, index),
                  movie,
                  "plugin-id": _ctx.pluginId,
                  "actor-favorited": isActorFaved(movie),
                  onSelect: ($event) => openCard(movie),
                  onHover: ($event) => hoverCard(movie)
                }, null, 8, ["movie", "plugin-id", "actor-favorited", "onSelect", "onHover"]);
              }), 128))
            ]))
          ], 64))
        ], 64)),
        _createVNode$2(BackToTop)
      ]);
    };
  }
});

const DiscoverView = /* @__PURE__ */ _export_sfc(_sfc_main$2, [["__scopeId", "data-v-8c3acd1a"]]);

const {defineComponent:_defineComponent$1} = await importShared('vue');

const {unref:_unref$1,renderList:_renderList$1,Fragment:_Fragment$1,openBlock:_openBlock$1,createElementBlock:_createElementBlock$1,resolveComponent:_resolveComponent$1,createVNode:_createVNode$1,toDisplayString:_toDisplayString$1,createElementVNode:_createElementVNode$1,withCtx:_withCtx$1,createBlock:_createBlock$1,Teleport:_Teleport} = await importShared('vue');

const _hoisted_1$1 = {
  class: "avh-bottomtoast",
  "data-avh": "bottom-toast",
  "aria-live": "polite",
  "aria-atomic": "false"
};
const _hoisted_2$1 = { class: "avh-bottomtoast__text" };
const {onBeforeUnmount: onBeforeUnmount$1} = await importShared('vue');
const _sfc_main$1 = /* @__PURE__ */ _defineComponent$1({
  __name: "BottomToast",
  setup(__props) {
    onBeforeUnmount$1(clearBottomToasts);
    const COLORS = {
      success: "success",
      info: "info",
      warning: "warning",
      error: "error"
    };
    const ICONS = {
      success: "mdi-check-circle",
      info: "mdi-information",
      warning: "mdi-alert-circle",
      error: "mdi-close-circle"
    };
    function colorOf(item) {
      return COLORS[item.level] || "info";
    }
    function iconOf(item) {
      return ICONS[item.level] || "mdi-information";
    }
    return (_ctx, _cache) => {
      const _component_v_icon = _resolveComponent$1("v-icon");
      const _component_v_btn = _resolveComponent$1("v-btn");
      const _component_v_card = _resolveComponent$1("v-card");
      return _openBlock$1(), _createBlock$1(_Teleport, { to: "body" }, [
        _createElementVNode$1("div", _hoisted_1$1, [
          (_openBlock$1(true), _createElementBlock$1(_Fragment$1, null, _renderList$1(_unref$1(bottomToasts), (item) => {
            return _openBlock$1(), _createBlock$1(_component_v_card, {
              key: item.id,
              class: "avh-bottomtoast__item",
              color: colorOf(item),
              variant: "flat",
              elevation: "8"
            }, {
              default: _withCtx$1(() => [
                _createVNode$1(_component_v_icon, {
                  icon: iconOf(item),
                  size: "small"
                }, null, 8, ["icon"]),
                _createElementVNode$1("span", _hoisted_2$1, _toDisplayString$1(item.text), 1),
                _createVNode$1(_component_v_btn, {
                  icon: "mdi-close",
                  size: "x-small",
                  variant: "text",
                  title: "收起这条提示",
                  "aria-label": "收起这条提示",
                  onClick: ($event) => _unref$1(dismissBottomToast)(item.id)
                }, null, 8, ["onClick"])
              ]),
              _: 2
            }, 1032, ["color"]);
          }), 128))
        ])
      ]);
    };
  }
});

const BottomToast = /* @__PURE__ */ _export_sfc(_sfc_main$1, [["__scopeId", "data-v-0c7f397f"]]);

const {computed: computed$2,ref: ref$2,shallowRef} = await importShared('vue');
function textOf(value) {
  if (!value || typeof value !== "object") return "";
  const record = value;
  for (const key of ["message", "detail", "msg"]) {
    const text = record[key];
    if (typeof text === "string" && text.trim()) return text.trim();
  }
  return "";
}
function listOf(value) {
  return Array.isArray(value) ? value : null;
}
function mapOf(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const out = {};
  Object.keys(value).forEach((key) => {
    out[key] = String(value[key] ?? "");
  });
  return out;
}
function usePluginStore(api) {
  const client = () => resolveApi(api);
  const enabled = ref$2(true);
  const sites = ref$2([]);
  const downloaders = ref$2([]);
  const favs = ref$2([]);
  const aliases = ref$2({});
  const subs = ref$2([]);
  const known = shallowRef(/* @__PURE__ */ new Set());
  const notices = ref$2([]);
  const checkSummary = ref$2();
  const unverified = ref$2({});
  const destination = ref$2({ page: "", id: "" });
  const tasks = ref$2([]);
  const queue = ref$2([]);
  const rule = ref$2(toRule(null));
  const ruleRaw = ref$2(toRule(null));
  const loading = ref$2(false);
  const error = ref$2("");
  const updatedAt = ref$2("");
  const booted = ref$2(false);
  let lastRev = "";
  const busy = ref$2({});
  const gate = createLatestGate();
  const awaitTasks = computed$2(
    () => tasks.value.filter((item) => item.state === PENDING_TASK_STATE).length
  );
  const downloading = computed$2(
    () => queue.value.filter((item) => item.state !== "done" && item.state !== "failed" && item.state !== "canceled").length
  );
  async function guarded(key, run) {
    if (busy.value[key]) {
      return { ok: false, kind: "busy", message: "上一次操作还在进行中，请稍候" };
    }
    busy.value = { ...busy.value, [key]: true };
    try {
      return await run();
    } finally {
      const next = { ...busy.value };
      delete next[key];
      busy.value = next;
    }
  }
  async function send(method, path, body, query) {
    try {
      let raw;
      if (method === "get") {
        const config = query && Object.keys(query).length ? { params: query } : void 0;
        raw = await client().get(`plugin/${path}`, config);
      } else if (method === "post") {
        raw = await client().post(`plugin/${path}`, body === void 0 ? {} : body);
      } else {
        if (typeof client().delete !== "function") {
          return { ok: false, message: "宿主请求器不支持 DELETE，无法执行该操作" };
        }
        const config = query && Object.keys(query).length ? { params: query } : void 0;
        raw = await client().delete(`plugin/${path}`, config);
      }
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        const record = raw;
        if (record.success === false) {
          return { ok: false, message: textOf(record) || "接口返回失败", uncertain: record.receipt === "unknown" };
        }
        return { ok: true, res: record };
      }
      return { ok: true, res: { data: raw } };
    } catch (err) {
      return { ok: false, message: textOf(err?.payload) || errorText(err), uncertain: true };
    }
  }
  function syncLists(res) {
    if ("checkSummary" in res) checkSummary.value = res.checkSummary;
    const nextSubs = listOf(res.subs);
    if (nextSubs) subs.value = nextSubs;
    const nextTasks = listOf(res.tasks);
    if (nextTasks) tasks.value = nextTasks;
    const nextQueue = listOf(res.queue);
    if (nextQueue) queue.value = nextQueue;
  }
  function applyActionSnapshot(res) {
    gate.invalidate();
    syncLists(res);
  }
  function beginWrite() {
    gate.invalidate();
  }
  function prependNotices(incoming) {
    const items = listOf(incoming);
    if (!items?.length) return;
    notices.value = [...items, ...notices.value];
  }
  async function ensureSites() {
    if (sites.value.length) return true;
    const outcome = await send("get", "sites");
    if (!outcome.ok) return false;
    const payload = outcome.res.data ?? outcome.res;
    const list = listOf(payload.sites) || listOf(payload) || [];
    if (list.length) sites.value = list;
    return sites.value.length > 0;
  }
  async function hydrate(payload) {
    const envelope = payload && typeof payload === "object" && "data" in payload ? payload : null;
    if (envelope && envelope.success === false) {
      error.value = textOf(envelope) || "bootstrap 失败";
      return false;
    }
    const data = (envelope ? envelope.data : payload) || {};
    if (typeof data.rev === "string" && data.rev) lastRev = data.rev;
    if (data.unchanged === true) {
      error.value = "";
      return true;
    }
    if (typeof data.enabled === "boolean") enabled.value = data.enabled;
    const nextSites = listOf(data.sites);
    if (nextSites?.length) sites.value = nextSites;
    if (Array.isArray(data.downloaders)) downloaders.value = data.downloaders;
    const nextFavs = listOf(data.favs);
    if (nextFavs) favs.value = nextFavs;
    if ("checkSummary" in data) checkSummary.value = data.checkSummary;
    const nextSubs = listOf(data.subs);
    if (nextSubs) subs.value = nextSubs;
    const nextTasks = listOf(data.tasks);
    if (nextTasks) tasks.value = nextTasks;
    const nextQueue = listOf(data.queue);
    if (nextQueue) queue.value = nextQueue;
    const nextNotices = listOf(data.notices);
    if (nextNotices) notices.value = nextNotices;
    const nextKnown = listOf(data.known);
    if (nextKnown) known.value = new Set(nextKnown.map((item) => String(item)));
    const nextAliases = mapOf(data.aliases);
    if (nextAliases) aliases.value = nextAliases;
    if (data.defaultRule && typeof data.defaultRule === "object") {
      ruleRaw.value = data.defaultRule;
      rule.value = toRule(data.defaultRule);
    }
    await ensureSites();
    error.value = "";
    booted.value = true;
    const now = /* @__PURE__ */ new Date();
    updatedAt.value = [now.getHours(), now.getMinutes(), now.getSeconds()].map((part) => String(part).padStart(2, "0")).join(":");
    return true;
  }
  async function refresh(fresh = false) {
    if (loading.value) return false;
    loading.value = true;
    const token = gate.start();
    try {
      const query = fresh ? { fresh: 1 } : lastRev ? { rev: lastRev } : void 0;
      const outcome = await send("get", "bootstrap", void 0, query);
      if (!outcome.ok) {
        error.value = outcome.message || "bootstrap 失败";
        return false;
      }
      if (!gate.accept(token)) return true;
      return await hydrate(outcome.res);
    } finally {
      loading.value = false;
    }
  }
  function runCheck(name = "") {
    return guarded("check", async () => {
      const outcome = await send("post", "check", name ? { name } : {});
      if (!outcome.ok) return { ok: false, kind: "error", message: outcome.message };
      const payload = outcome.res.data ?? outcome.res;
      applyActionSnapshot(outcome.res);
      prependNotices(payload.notices);
      const limited = payload.limited === true;
      return {
        ok: true,
        kind: limited ? "limited" : "ok",
        limited,
        message: payload.message || (limited ? "距上次检查不足间隔，已跳过" : "检查完成"),
        data: payload
      };
    });
  }
  function subscribeAndSearch(name, kind = "number", actor = "", rule2) {
    return guarded(`subscribe-search:${kind}:${String(name ?? "").trim()}`, async () => {
      const target = String(name ?? "").trim();
      if (!target) return { ok: false, kind: "error", message: "订阅参数不完整" };
      const body = { type: kind, name: target };
      if (kind === "number" && actor) body.actor = actor;
      const effective = rule2 && typeof rule2 === "object" ? rule2 : ruleRaw.value;
      if (effective && typeof effective === "object") body.rule = effective;
      beginWrite();
      const created = await send("post", "subs", body);
      if (!created.ok) return { ok: false, kind: "error", message: created.message };
      if (created.res.success !== true) {
        return { ok: false, kind: "error", message: textOf(created.res) || "请稍后重试" };
      }
      const nextSubs = listOf(created.res.subs);
      if (nextSubs) subs.value = nextSubs;
      const check = await send("post", "check", { name: target });
      if (!check.ok) {
        return {
          ok: true,
          kind: "partial",
          message: `已订阅 ${target}，但这次检查没跑成：${check.message}`,
          data: { subscribed: true, checked: false, limited: false }
        };
      }
      const payload = check.res.data ?? check.res;
      applyActionSnapshot(check.res);
      prependNotices(payload.notices);
      const limited = payload.limited === true;
      return {
        ok: true,
        kind: limited ? "limited" : "ok",
        limited,
        message: limited ? `已订阅 ${target}；这次检查被限流（${payload.message || "距上次检查不足间隔"}），等下一次订阅检查` : `已订阅 ${target} 并检查了一次：${payload.message || "检查完成"}`,
        data: { subscribed: true, checked: !limited, limited }
      };
    });
  }
  function unsubscribe(kindOrId) {
    return guarded("unsubscribe", async () => {
      const raw = String(kindOrId ?? "").trim();
      if (!raw) return { ok: false, kind: "error", message: "这条订阅缺少 id，无法删除" };
      let id = raw;
      if (!/^\d+$/.test(raw)) {
        const hit = subs.value.find((item) => String(item.name ?? "") === raw);
        if (!hit || hit.id === void 0 || hit.id === null || !/^\d+$/.test(String(hit.id))) {
          return { ok: false, kind: "error", message: `找不到订阅「${raw}」的 id，无法删除` };
        }
        id = String(hit.id);
      }
      beginWrite();
      const outcome = await send("delete", "subs", void 0, { id });
      if (!outcome.ok) return { ok: false, kind: "error", message: outcome.message };
      if (outcome.res.success !== true) {
        return { ok: false, kind: "error", message: textOf(outcome.res) || "请稍后重试" };
      }
      subs.value = subs.value.filter((item) => String(item.id ?? "") !== id);
      gate.invalidate();
      return { ok: true, kind: "ok", message: textOf(outcome.res) || "已取消订阅" };
    });
  }
  function addFav(name, zh = "", avatar = "") {
    return guarded("fav", async () => {
      const target = String(name ?? "").trim();
      if (!target) return { ok: false, kind: "error", message: "缺少演员名" };
      const hit = favs.value.find((item) => item.name === target);
      if (hit) return { ok: true, kind: "ok", message: "已收藏", data: hit };
      beginWrite();
      const outcome = await send("post", "favs", { name: target, zh: zh || "", avatar: avatar || "" });
      if (!outcome.ok) return { ok: false, kind: "error", message: outcome.message };
      if (outcome.res.success !== true) {
        return { ok: false, kind: "error", message: textOf(outcome.res) || "请稍后重试" };
      }
      const entry = { name: target, zh: zh || "", avatar: avatar || "" };
      if (!favs.value.some((item) => item.name === target)) favs.value = [...favs.value, entry];
      gate.invalidate();
      return {
        ok: true,
        kind: "ok",
        message: textOf(outcome.res) || `已收藏 ${target}`,
        data: entry
      };
    });
  }
  function delFav(name) {
    return guarded("fav", async () => {
      const target = String(name ?? "").trim();
      if (!target) return { ok: false, kind: "error", message: "缺少演员名" };
      beginWrite();
      const outcome = await send("delete", "favs", void 0, { name: target });
      if (!outcome.ok) return { ok: false, kind: "error", message: outcome.message };
      if (outcome.res.success !== true) {
        return { ok: false, kind: "error", message: textOf(outcome.res) || "请稍后重试" };
      }
      favs.value = favs.value.filter((item) => item.name !== target);
      gate.invalidate();
      return {
        ok: true,
        kind: "ok",
        message: textOf(outcome.res) || `已取消收藏 ${target}`
      };
    });
  }
  function setAlias(name, alias) {
    return guarded("alias", async () => {
      const target = String(name ?? "").trim();
      if (!target) return { ok: false, kind: "error", message: "缺少演员名" };
      const text = String(alias ?? "").trim();
      beginWrite();
      const outcome = await send("post", "aliases", { name: target, alias: text });
      if (!outcome.ok) return { ok: false, kind: "error", message: outcome.message };
      if (outcome.res.success !== true) {
        return { ok: false, kind: "error", message: textOf(outcome.res) || "请稍后重试" };
      }
      const next = { ...aliases.value };
      if (text) next[target] = text;
      else delete next[target];
      aliases.value = next;
      gate.invalidate();
      const synced = mapOf(outcome.res.aliases);
      if (synced) aliases.value = synced;
      return {
        ok: true,
        kind: "ok",
        message: textOf(outcome.res) || (text ? `已保存备注 ${text}` : `已清除备注 ${target}`),
        data: aliases.value
      };
    });
  }
  function subscribeNumber(name, kind = "number", actor = "", rule2) {
    const target = String(name ?? "").trim();
    return guarded(`subscribe:${kind}:${target}`, async () => {
      if (!target) return { ok: false, kind: "error", message: "订阅参数不完整" };
      const body = { type: kind, name: target };
      if (kind === "number" && actor) body.actor = actor;
      if (rule2 && typeof rule2 === "object") body.rule = rule2;
      beginWrite();
      const outcome = await send("post", "subs", body);
      if (!outcome.ok) return { ok: false, kind: "error", message: outcome.message };
      if (outcome.res.success !== true) {
        return { ok: false, kind: "error", message: textOf(outcome.res) || "请稍后重试" };
      }
      const nextSubs = listOf(outcome.res.subs);
      if (nextSubs) subs.value = nextSubs;
      gate.invalidate();
      return {
        ok: true,
        kind: "ok",
        message: textOf(outcome.res) || `已订阅 ${target}`
      };
    });
  }
  function searchKeyword(keyword, sites2, extra = {}) {
    return guarded("search", async () => {
      const target = String(keyword ?? "").trim();
      if (!target) return { ok: false, kind: "error", message: "先输入番号或关键词" };
      const body = { keyword: target };
      if (sites2 && sites2.length) body.sites = sites2.slice();
      if (extra.actor) body.actor = extra.actor;
      if (extra.thumb) body.thumb = extra.thumb;
      const outcome = await send("post", "tasks/search", body);
      if (!outcome.ok) return { ok: false, kind: "error", message: outcome.message };
      const task = outcome.res.task ?? outcome.res;
      const cands = listOf(task.cands) || [];
      return {
        ok: true,
        kind: "ok",
        message: textOf(outcome.res) || `搜到 ${cands.length} 个候选`,
        data: task
      };
    });
  }
  function upsertTask(task) {
    if (!task || typeof task !== "object") return false;
    const record = task;
    if (record.id === void 0 || record.id === null || String(record.id) === "") return false;
    beginWrite();
    tasks.value = [
      record,
      ...tasks.value.filter((item) => String(item.id ?? "") !== String(record.id))
    ];
    gate.invalidate();
    return true;
  }
  function acquireMovie(number, extra = {}) {
    return guarded("acquire", async () => {
      const target = String(number ?? "").trim();
      if (!target) return { ok: false, kind: "error", message: "缺少番号" };
      const body = { number: target };
      if (extra.actor) body.actor = extra.actor;
      if (extra.thumb) body.thumb = extra.thumb;
      beginWrite();
      const outcome = await send("post", "tasks/acquire", body);
      if (!outcome.ok) {
        return { ok: false, kind: outcome.uncertain ? "unknown" : "error", message: outcome.message };
      }
      if (outcome.res.success !== true) {
        return { ok: false, kind: "error", message: textOf(outcome.res) || "请稍后重试" };
      }
      const payload = outcome.res.data ?? outcome.res;
      const nextQueue = listOf(outcome.res.queue);
      if (nextQueue) queue.value = nextQueue;
      const task = payload.task;
      if (task && typeof task === "object" && task.id) {
        tasks.value = [
          task,
          ...tasks.value.filter((item) => String(item.id ?? "") !== String(task.id))
        ];
      }
      gate.invalidate();
      return {
        ok: true,
        kind: "ok",
        message: textOf(outcome.res) || "",
        data: payload
      };
    });
  }
  function startDownload(taskId, site, force = false, cid = "") {
    const id = String(taskId ?? "").trim();
    const mine = String(cid ?? "").trim();
    return guarded(`download:${id}|${mine || String(site ?? "")}`, async () => {
      if (unverified.value[id] || tasks.value.some((t) => t.id === id && t.receipt === "unknown")) {
        return { ok: false, kind: "unknown", message: "请先核对下载状态" };
      }
      if (!id) return { ok: false, kind: "error", message: "缺少任务 id" };
      const body = { id, site: site || "" };
      if (mine) body.cid = mine;
      if (force) body.force = true;
      const outcome = await send("post", "tasks/download", body);
      if (!outcome.ok) {
        if (outcome.uncertain) unverified.value[id] = true;
        return { ok: false, kind: outcome.uncertain ? "unknown" : "error", message: outcome.message };
      }
      if (outcome.res.success !== true) {
        return { ok: false, kind: "error", message: textOf(outcome.res) || "请稍后重试" };
      }
      const payload = outcome.res.data ?? outcome.res;
      gate.invalidate();
      const nextQueue = listOf(outcome.res.queue);
      if (nextQueue) queue.value = nextQueue;
      const notice = outcome.res.notice ?? (outcome.res.id ? outcome.res : null);
      if (notice && (notice.body || notice.title)) prependNotices([notice]);
      tasks.value = tasks.value.map(
        (item) => String(item.id ?? "") === id ? { ...item, state: "pushed" } : item
      );
      return {
        ok: true,
        kind: "ok",
        message: textOf(outcome.res) || "已提交下载",
        data: payload
      };
    });
  }
  function downloadMagnet(hash, name = "", number = "") {
    const digest = String(hash ?? "").trim();
    return guarded(`magnet:${digest}`, async () => {
      if (!digest) return { ok: false, kind: "error", message: "缺少磁力 Hash" };
      const body = { hash: digest, name: name || "" };
      if (number) body.number = number;
      const outcome = await send("post", "magnet-download", body);
      if (!outcome.ok) return { ok: false, kind: "error", message: outcome.message };
      if (outcome.res.success !== true) {
        return { ok: false, kind: "error", message: textOf(outcome.res) || "请检查下载器配置" };
      }
      gate.invalidate();
      const nextQueue = listOf(outcome.res.queue);
      if (nextQueue) queue.value = nextQueue;
      if (number) known.value = /* @__PURE__ */ new Set([...known.value, String(number)]);
      return {
        ok: true,
        kind: "ok",
        message: textOf(outcome.res) || "已提交下载",
        data: outcome.res.data ?? outcome.res
      };
    });
  }
  function cancelTask(taskId) {
    const id = String(taskId ?? "").trim();
    return guarded(`cancel:${id}`, async () => {
      if (!id) return { ok: false, kind: "error", message: "这条任务缺少 id，无法取消" };
      const outcome = await send("post", "tasks/cancel", { id });
      if (!outcome.ok) return { ok: false, kind: "error", message: outcome.message };
      if (outcome.res.success !== true) {
        return { ok: false, kind: "error", message: textOf(outcome.res) || "请稍后重试" };
      }
      gate.invalidate();
      const nextTasks = listOf(outcome.res.tasks);
      if (nextTasks) tasks.value = nextTasks;
      const nextQueue = listOf(outcome.res.queue);
      if (nextQueue) queue.value = nextQueue;
      return {
        ok: true,
        kind: "ok",
        message: textOf(outcome.res) || "已取消任务",
        data: outcome.res
      };
    });
  }
  function cancelDownload(rowId) {
    const id = String(rowId ?? "").trim();
    return guarded(`qcancel:${id}`, async () => {
      if (!id) return { ok: false, kind: "error", message: "这条下载缺少 id，无法取消" };
      const outcome = await send("post", "queue/cancel", { id });
      if (!outcome.ok) return { ok: false, kind: "error", message: outcome.message };
      if (outcome.res.success !== true) {
        return { ok: false, kind: "error", message: textOf(outcome.res) || "请稍后重试" };
      }
      applyActionSnapshot(outcome.res);
      return {
        ok: true,
        kind: "ok",
        message: textOf(outcome.res) || "已取消下载",
        data: outcome.res
      };
    });
  }
  function returnDownload(rowId) {
    const id = String(rowId ?? "").trim();
    return guarded(`qreturn:${id}`, async () => {
      if (!id) return { ok: false, kind: "error", message: "这条下载缺少 id" };
      const outcome = await send("post", "queue/return", { id });
      if (!outcome.ok) return { ok: false, kind: "error", message: outcome.message };
      if (outcome.res.success !== true) {
        return { ok: false, kind: "error", message: textOf(outcome.res) || "请稍后重试" };
      }
      applyActionSnapshot(outcome.res);
      return {
        ok: true,
        kind: "ok",
        message: textOf(outcome.res) || "已放回任务列表",
        data: outcome.res
      };
    });
  }
  function discardDownload(rowId, unsubscribe2 = true) {
    const id = String(rowId ?? "").trim();
    return guarded(`qdiscard:${id}`, async () => {
      if (!id) return { ok: false, kind: "error", message: "这条下载缺少 id" };
      const outcome = await send("post", "queue/discard", { id, unsubscribe: !!unsubscribe2 });
      if (!outcome.ok) return { ok: false, kind: "error", message: outcome.message };
      if (outcome.res.success !== true) {
        return { ok: false, kind: "error", message: textOf(outcome.res) || "请稍后重试" };
      }
      applyActionSnapshot(outcome.res);
      return {
        ok: true,
        kind: "ok",
        message: textOf(outcome.res) || "已彻底取消",
        data: outcome.res
      };
    });
  }
  function dropDownloadRow(rowId) {
    const id = String(rowId ?? "").trim();
    return guarded(`qdrop:${id}`, async () => {
      if (!id) return { ok: false, kind: "error", message: "这条下载缺少 id" };
      const outcome = await send("delete", "queue", void 0, { id });
      if (!outcome.ok) return { ok: false, kind: "error", message: outcome.message };
      if (outcome.res.success !== true) {
        return { ok: false, kind: "error", message: textOf(outcome.res) || "请稍后重试" };
      }
      applyActionSnapshot(outcome.res);
      return {
        ok: true,
        kind: "ok",
        message: textOf(outcome.res) || "已移出下载列表",
        data: outcome.res
      };
    });
  }
  function clearNotices() {
    return guarded("clearNotices", async () => {
      beginWrite();
      const outcome = await send("delete", "notices");
      if (!outcome.ok) return { ok: false, kind: "error", message: outcome.message };
      if (outcome.res.success !== true) {
        return { ok: false, kind: "error", message: textOf(outcome.res) || "请稍后重试" };
      }
      const nextNotices = listOf(outcome.res.notices);
      notices.value = nextNotices ?? [];
      gate.invalidate();
      return { ok: true, kind: "ok", message: textOf(outcome.res) || "通知已清空" };
    });
  }
  function saveRule(next) {
    return guarded("saveRule", async () => {
      if (!next || typeof next !== "object") {
        return { ok: false, kind: "error", message: "规则内容为空" };
      }
      beginWrite();
      const outcome = await send("post", "rule", { rule: next });
      if (!outcome.ok) return { ok: false, kind: "error", message: outcome.message };
      if (outcome.res.success !== true) {
        return { ok: false, kind: "error", message: textOf(outcome.res) || "请稍后重试" };
      }
      const saved = outcome.res.rule ?? next;
      ruleRaw.value = saved;
      rule.value = toRule(saved);
      gate.invalidate();
      return {
        ok: true,
        kind: "ok",
        message: textOf(outcome.res) || "默认规则已保存",
        data: rule.value
      };
    });
  }
  async function refreshTasks(silent = true) {
    const token = gate.start();
    const outcome = await send("get", "tasks");
    if (!outcome.ok) {
      if (!silent) error.value = outcome.message;
      return false;
    }
    if (!gate.accept(token)) return true;
    syncLists(outcome.res);
    return true;
  }
  return {
    // 状态
    checkSummary,
    unverified,
    destination,
    enabled,
    sites,
    downloaders,
    favs,
    aliases,
    subs,
    known,
    notices,
    tasks,
    queue,
    rule,
    ruleRaw,
    loading,
    error,
    updatedAt,
    booted,
    busy,
    // 派生
    awaitTasks,
    downloading,
    /**
     * 快照序号闸（FND-003）：壳的 `/bootstrap` 轮询与 store 自己发的读取共用同一张闸。
     *
     * `useRuntimeInfo(api, store.gate)` 在每次请求前取票、响应回来时只认最新那张 ——
     * 这样轮询迟到的旧快照不会绕过这里的 `hydrate` 把写操作结果回滚。
     */
    gate,
    // 动作
    refresh,
    /** 用壳已经拉到的 `/bootstrap` 载荷灌状态（不发请求，S6 站点搜索视图靠它拿 `rule.sites`）。 */
    hydrate,
    refreshTasks,
    ensureSites,
    runCheck,
    unsubscribe,
    addFav,
    delFav,
    setAlias,
    subscribeNumber,
    subscribeAndSearch,
    searchKeyword,
    upsertTask,
    acquireMovie,
    startDownload,
    cancelTask,
    cancelDownload,
    returnDownload,
    discardDownload,
    dropDownloadRow,
    downloadMagnet,
    clearNotices,
    saveRule
  };
}

const {computed: computed$1,ref: ref$1} = await importShared('vue');

function normalizeDrawerNumber(value) {
  return String(value ?? "").trim().toUpperCase();
}
function createDetailDrawerState() {
  const mode = ref$1("closed");
  const everOpened = ref$1(false);
  const number = ref$1("");
  const id = ref$1("");
  const seed = ref$1(null);
  const dockedSession = ref$1(false);
  const dockReason = ref$1(null);
  const isOpen = computed$1(() => mode.value === "open");
  const isDocked = computed$1(() => mode.value === "docked" && !!number.value);
  function openMovie(payload) {
    const raw = String(payload?.number ?? "").trim();
    if (!raw) return false;
    if (normalizeDrawerNumber(raw) !== normalizeDrawerNumber(number.value)) {
      dockedSession.value = false;
      dockReason.value = null;
    }
    number.value = raw;
    id.value = String(payload?.id || "");
    const incoming = payload?.seed;
    seed.value = incoming && typeof incoming === "object" ? { ...incoming, number: raw } : null;
    everOpened.value = true;
    mode.value = "open";
    return true;
  }
  function dockDrawer(reason = "manual") {
    if (!number.value) {
      mode.value = "closed";
      return;
    }
    mode.value = "docked";
    dockedSession.value = true;
    dockReason.value = reason;
  }
  function reopenDocked() {
    if (mode.value !== "docked" || !number.value) return false;
    everOpened.value = true;
    mode.value = "open";
    return true;
  }
  function dismissBackdropOrEsc() {
    if (mode.value !== "open") return;
    if (dockedSession.value && !!number.value) {
      mode.value = "docked";
      return;
    }
    closeDrawer();
  }
  function closeDrawer() {
    mode.value = "closed";
    dockedSession.value = false;
    dockReason.value = null;
  }
  function onSiteSearchStarted(keyword) {
    if (mode.value !== "docked" || dockReason.value !== "site_search") return;
    const next = normalizeDrawerNumber(keyword);
    if (!next) return;
    if (next !== normalizeDrawerNumber(number.value)) closeDrawer();
  }
  return {
    mode,
    everOpened,
    number,
    id,
    seed,
    dockedSession,
    dockReason,
    isOpen,
    isDocked,
    openMovie,
    dockDrawer,
    reopenDocked,
    dismissBackdropOrEsc,
    closeDrawer,
    onSiteSearchStarted
  };
}

async function confirmHostConfigSaved(options) {
  const attempts = Math.max(1, options.attempts ?? 3);
  const delayMs = Math.max(0, options.delayMs ?? 150);
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const expected = normalizeHostConfig(options.submitted);
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt > 0) await sleep(delayMs);
    let conf = null;
    try {
      conf = await options.read();
    } catch {
      conf = null;
    }
    if (conf && sameHost(normalizeHostConfig(conf), expected)) return true;
  }
  return false;
}

const {defineComponent:_defineComponent} = await importShared('vue');

const {unref:_unref,createElementVNode:_createElementVNode,toDisplayString:_toDisplayString,openBlock:_openBlock,createElementBlock:_createElementBlock,createCommentVNode:_createCommentVNode,createTextVNode:_createTextVNode,resolveComponent:_resolveComponent,withCtx:_withCtx,createBlock:_createBlock,createVNode:_createVNode,withKeys:_withKeys,renderList:_renderList,Fragment:_Fragment,normalizeClass:_normalizeClass,normalizeStyle:_normalizeStyle,vShow:_vShow,withDirectives:_withDirectives,resolveDynamicComponent:_resolveDynamicComponent,withModifiers:_withModifiers} = await importShared('vue');

const _hoisted_1 = { class: "avh-console" };
const _hoisted_2 = { class: "avh-topbar__left" };
const _hoisted_3 = ["src"];
const _hoisted_4 = {
  key: 0,
  class: "text-caption text-medium-emphasis"
};
const _hoisted_5 = { class: "avh-searchbox" };
const _hoisted_6 = { class: "avh-topbar__right" };
const _hoisted_7 = {
  key: 0,
  class: "avh-bellbadge"
};
const _hoisted_8 = { class: "avh-body" };
const _hoisted_9 = { class: "avh-nav" };
const _hoisted_10 = { class: "avh-chooser" };
const _hoisted_11 = {
  class: "avh-nav-icon",
  viewBox: "0 0 24 24",
  "aria-hidden": "true"
};
const _hoisted_12 = ["d"];
const _hoisted_13 = ["value"];
const _hoisted_14 = ["label"];
const _hoisted_15 = ["value"];
const _hoisted_16 = { class: "avh-nav__scroll" };
const _hoisted_17 = {
  class: "avh-nav-icon",
  viewBox: "0 0 24 24",
  "aria-hidden": "true"
};
const _hoisted_18 = ["d"];
const _hoisted_19 = { class: "avh-overview__row" };
const _hoisted_20 = { class: "avh-overview__value" };
const _hoisted_21 = {
  key: 0,
  class: "avh-cachebar"
};
const _hoisted_22 = { class: "avh-overview__row" };
const _hoisted_23 = { class: "avh-overview__value" };
const _hoisted_24 = { class: "avh-overview__row" };
const _hoisted_25 = { class: "avh-overview__value" };
const _hoisted_26 = { class: "avh-mobilenote__text" };
const _hoisted_27 = ["src"];
const _hoisted_28 = {
  key: 0,
  class: "avh-save-state"
};
const _hoisted_29 = {
  class: "avh-receipts",
  role: "status"
};
const _hoisted_30 = { class: "avh-settings__body" };
const _hoisted_31 = { class: "avh-settings__nav" };
const _hoisted_32 = { class: "avh-settings__head" };
const _hoisted_33 = { class: "avh-settings__title" };
const _hoisted_34 = {
  key: 0,
  class: "avh-settings__hint"
};
const _hoisted_35 = {
  key: 0,
  class: "avh-detail-tab-docked"
};
const _hoisted_36 = ["title"];
const {computed,inject,nextTick,onBeforeUnmount,onMounted,ref,watch} = await importShared('vue');
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "Console",
  props: {
    initialConfig: { default: () => ({}) },
    api: { default: () => ({
      get: () => Promise.reject(new Error("宿主 api 不可用")),
      post: () => Promise.reject(new Error("宿主 api 不可用"))
    }) },
    pluginId: { default: "" },
    sourcePluginId: { default: "" },
    nativeSubscribe: { type: [Function, null], default: null },
    show_switch: { type: Boolean, default: true },
    mode: { default: "data" }
  },
  emits: CONSOLE_EMIT_NAMES,
  setup(__props, { emit: __emit }) {
    const SitesPanel = definePluginAsync(() => __vitePreload(() => import('./SitesPanel-B0XK7_XT.js'),true?__vite__mapDeps([0,1,2,3,4,5,6,7,8,9]):void 0,import.meta.url));
    const SubtitlesPanel = definePluginAsync(() => __vitePreload(() => import('./SubtitlesPanel-DCMRVDem.js'),true?__vite__mapDeps([10,1,2,3,4,6,7,11]):void 0,import.meta.url));
    const RulePanel = definePluginAsync(() => __vitePreload(() => import('./RulePanel-PutQ99xv.js'),true?__vite__mapDeps([12,1,5,6,7,3,13]):void 0,import.meta.url));
    const NotifyPanel = definePluginAsync(() => __vitePreload(() => import('./NotifyPanel-BG8VCZjP.js'),true?__vite__mapDeps([14,1,15,16,3,17]):void 0,import.meta.url));
    const LibraryPanel = definePluginAsync(() => __vitePreload(() => import('./LibraryPanel-Ddy95xNB.js'),true?__vite__mapDeps([18,1,5,6,7,3,19]):void 0,import.meta.url));
    const RuntimePanel = definePluginAsync(() => __vitePreload(() => import('./RuntimePanel-Bke-YXUd.js'),true?__vite__mapDeps([20,1,5,6,7,3,21]):void 0,import.meta.url));
    const AboutPanel = definePluginAsync(() => __vitePreload(() => import('./AboutPanel-CUDI84jT.js'),true?__vite__mapDeps([22,1,3,23]):void 0,import.meta.url));
    const ActorsView = definePluginAsync(() => __vitePreload(() => import('./ActorsView-bp1YPNgk.js'),true?__vite__mapDeps([24,1,25,26,27,28,3,29,30,31,32,33,34,35,36,37,38,7,39,40,41,42,43,44,45]):void 0,import.meta.url));
    const SubsView = definePluginAsync(() => __vitePreload(() => import('./SubsView-CKEL0A90.js'),true?__vite__mapDeps([46,1,12,5,6,7,3,13,33,34,47,48,49,50]):void 0,import.meta.url));
    const TasksView = definePluginAsync(() => __vitePreload(() => import('./TasksView-D1ToDP2o.js'),true?__vite__mapDeps([51,1,52,28,3,29,53,42,54,44,55,33,34,56,7,57,47,49,58]):void 0,import.meta.url));
    const DownloadsView = definePluginAsync(() => __vitePreload(() => import('./DownloadsView-D2xfgFwX.js'),true?__vite__mapDeps([59,1,33,3,34,28,29,35,36,7,47,40,60,61,42,62,41,63,64,57,43,54,44,53,56,65]):void 0,import.meta.url));
    const LibraryView = definePluginAsync(() => __vitePreload(() => import('./LibraryView-NQ0U7nvB.js'),true?__vite__mapDeps([66,1,57,7,3,48,33,34,35,36,67,26,28,29,54,44,68,37,38,41,42,69,40,61,43,70]):void 0,import.meta.url));
    const SiteSearchView = definePluginAsync(() => __vitePreload(() => import('./SiteSearchView-BxSIQXOL.js'),true?__vite__mapDeps([71,1,72,73,3,35,36,74,31,26,32,33,34,37,38,28,29,53,42,56,7,60,44,40,47,64,75,52,54,55,48,49,76,77]):void 0,import.meta.url));
    const SubtitleSearchView = definePluginAsync(() => __vitePreload(() => import('./SubtitleSearchView-CDoy7aN-.js'),true?__vite__mapDeps([78,1,33,3,34,35,36,28,29,53,42,60,76,6,7,79]):void 0,import.meta.url));
    const PtSquareView = definePluginAsync(() => __vitePreload(() => import('./PtSquareView-4C188q0G.js'),true?__vite__mapDeps([72,73,1,3,35,36,74,31,26,32,33,34,37,38,28,29,53,42,56,7,60,44,40,47,64,75]):void 0,import.meta.url));
    const DetailDrawer = definePluginAsync(() => __vitePreload(() => import('./DetailDrawer-BoL3Mh5g.js'),true?__vite__mapDeps([80,1,33,3,34,35,36,28,29,81,7,27,69,57,56,39,54,41,42,63,60,62,64,61,40,44,47,82]):void 0,import.meta.url));
    const NotifyDrawer = definePluginAsync(() => __vitePreload(() => import('./NotifyDrawer-DQNc_dTT.js'),true?__vite__mapDeps([83,1,33,3,34,28,29,81,47,15,49,84]):void 0,import.meta.url));
    const SearchDialog = definePluginAsync(() => __vitePreload(() => import('./SearchDialog-BQY_mVdZ.js'),true?__vite__mapDeps([85,1,25,26,27,28,3,29,30,33,34,35,36,7,44,40,86]):void 0,import.meta.url));
    const props = __props;
    const emit = __emit;
    const navIcons = {
      discover: "M3 19V5m0 14h18M6 14l5-6 4 4 6-8",
      ptsquare: "M12 2a10 10 0 1 0 .01 20A10 10 0 0 0 12 2ZM16 8l-2 6-6 2 2-6z",
      actors: "M9 3a4 4 0 1 0 .01 8A4 4 0 0 0 9 3ZM2 21v-2q0-5 7-5h2m7-3 1.5 3.2L23 15l-2.5 2.5.5 3.5-3-1.6-3 1.6.5-3.5L13 15l3.5-.8z",
      subs: "M5 17a2 2 0 1 1 0 4 2 2 0 1 1 0-4M3 10a11 11 0 0 1 11 11M3 3a18 18 0 0 1 18 18",
      tasks: "M9 6h12M9 12h12M9 18h12M2 6l1.5 1.5L6 4.8M2 12l1.5 1.5L6 10.8M2 18l1.5 1.5L6 16.8",
      downloads: "M12 3v12m-5-5 5 5 5-5M3 16v4h18v-4",
      library: "M4 3h4v18H4zM11 3h3v18h-3zM17 4l4 16",
      sitesearch: "M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14m5 12 6 6-6 6",
      subtitles: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM6.5 11h2m3 0h6m-11 4h6m3 0h2"
    };
    const DATA_SECTIONS = [
      { key: "discover", title: "发现榜单", icon: "mdi-chart-line" },
      // 「PT 广场」（方案 §4.1）：站点成人区的当页种子按番号聚合成卡片墙，卡片上直接下单。
      { key: "ptsquare", title: "PT 广场", icon: "mdi-compass-rose" },
      { key: "actors", title: "我的演员", icon: "mdi-account-star" },
      { key: "subs", title: "订阅", icon: "mdi-rss" },
      { key: "tasks", title: "任务", icon: "mdi-clipboard-list" },
      // 「下载」内部有两个页签（下载中 / 下载历史，2026-10-12 融合）：完成的番号落到台账后
      // 由同栏的「下载历史」页签兜底（删了文件也还在），所以左栏不再单列「下载历史」。
      { key: "downloads", title: "下载", icon: "mdi-download" },
      // 「已入库的番号」（2026-10-12 加）：Emby 库里**此刻**的片子，实时口径，删了就不在其中。
      // 与「下载历史」分工明确：这一栏答"库里有什么"，那一栏答"插件下过什么"。
      { key: "library", title: "已入库的番号", icon: "mdi-library-shelves" },
      { key: "sitesearch", title: "站点搜索", icon: "mdi-magnify" },
      { key: "subtitles", title: "字幕搜索", icon: "mdi-subtitles-outline" }
    ];
    const pluginId = computed(() => props.pluginId || props.sourcePluginId || "");
    const NATIVE_VIEWS = {
      discover: DiscoverView,
      ptsquare: PtSquareView,
      sitesearch: SiteSearchView,
      subtitles: SubtitleSearchView,
      downloads: DownloadsView,
      library: LibraryView,
      tasks: TasksView,
      subs: SubsView,
      actors: ActorsView
    };
    const framePluginId = computed(() => props.pluginId || props.sourcePluginId || "");
    const section = ref(DATA_SECTIONS[0].key);
    const settingsSection = ref(SETTINGS_SECTIONS[0].key);
    const contentEl = ref(null);
    const siteSearchVisited = ref(section.value === "sitesearch");
    const siteSearchRequest = ref(null);
    const subtitleSearchVisited = ref(false);
    const subtitleSearchRequest = ref(null);
    watch(section, (next, prev) => {
      if (!prev || prev === next) return;
      saveSectionScroll(pluginId.value + "/" + prev, contentEl.value);
      void nextTick(() => restoreSectionScroll(pluginId.value + "/" + next, contentEl.value));
    });
    watch(section, (value) => {
      if (value === "sitesearch") siteSearchVisited.value = true;
      if (value === "downloads") downloadsVisited.value = true;
      if (value === "subtitles") subtitleSearchVisited.value = true;
    }, { flush: "sync" });
    const settingsOpen = ref(props.mode === "settings");
    useEscBarrier(() => settingsOpen.value);
    const version = ref("");
    const noticeClearing = ref(false);
    const drawerState = createDetailDrawerState();
    const searchOpen = ref(false);
    const resumeResults = ref(false);
    const downloadsVisited = ref(false);
    watch(drawerState.isOpen, (open) => {
      if (!open && resumeResults.value) {
        if (!drawerState.isDocked.value) searchOpen.value = true;
        resumeResults.value = false;
      }
    });
    const searchEverOpened = ref(false);
    const searchKeyword = ref("");
    const searchNonce = ref(0);
    const query = ref("");
    const actorFocus = ref("");
    const actorNonce = ref(0);
    const notifyOpen = ref(false);
    const notifyEverOpened = ref(false);
    function notifyUnread() {
      return Math.max(countUnread(store.notices.value), countUnread(draftNotices.value));
    }
    function openNotify() {
      if (drawerState.isOpen.value) drawerState.dismissBackdropOrEsc();
      searchOpen.value = false;
      notifyEverOpened.value = true;
      notifyOpen.value = true;
    }
    async function clearNoticesFromDrawer() {
      noticeClearing.value = true;
      try {
        const result = await store.clearNotices();
        if (!result.ok) {
          toast.warning(result.message || "清空通知失败");
          return;
        }
        draftNotices.value = [];
        toast.success(result.message || "通知已清空");
        await refreshRuntime();
      } finally {
        noticeClearing.value = false;
      }
    }
    const settingsEntry = computed(() => props.mode === "settings");
    const activeSetting = computed(
      () => SETTINGS_SECTIONS.find((item) => item.key === settingsSection.value) || SETTINGS_SECTIONS[0]
    );
    const SETTINGS_HINTS = {
      general: "启用、代理与路径",
      sites: "搜索范围",
      subtitles: "偏好语言与字幕来源",
      rule: "打分与淘汰",
      notify: "推送与时间表",
      library: "Emby / Jellyfin 媒体库",
      runtime: "缓存与运行状态",
      about: "版本与仓库"
    };
    const activeSettingHint = computed(() => SETTINGS_HINTS[activeSetting.value.key] || "");
    const sectionHasPanel = computed(() => SETTINGS_SECTIONS.some((item) => item.key === settingsSection.value));
    const nativeView = computed(() => NATIVE_VIEWS[section.value] || null);
    const injectedToast = inject("moviepilot:toast", null);
    const toast = hostToast(injectedToast);
    const confirm = useHostConfirm();
    const FALLBACK_API = {
      get: () => Promise.reject(new Error("宿主 api 不可用")),
      post: () => Promise.reject(new Error("宿主 api 不可用"))
    };
    function rawApi() {
      return props.api && typeof props.api.get === "function" ? props.api : FALLBACK_API;
    }
    const boundApi = computed(() => bindPluginApi(rawApi(), pluginId.value));
    function currentApi() {
      return boundApi.value;
    }
    setCacheScope(pluginId.value);
    configureNoticesScope(pluginId.value);
    watch(pluginId, (value) => {
      resumeResults.value = searchOpen.value = false;
      query.value = searchKeyword.value = "";
      setCacheScope(value);
      configureNoticesScope(value);
    });
    const store = usePluginStore(currentApi);
    watch(store.destination, ({ page, id }) => {
      if (!["tasks", "downloads", "sitesearch", "history"].includes(page)) return;
      if (drawerState.isOpen.value) drawerState.dockDrawer("manual");
      if (page === "sitesearch") siteSearchRequest.value = { number: id, prefillOnly: true };
      section.value = page === "history" ? "downloads" : page;
      void nextTick(() => {
        if (contentEl.value) contentEl.value.scrollTop = 0;
      });
    });
    const runtime = useRuntimeInfo(currentApi, store.gate);
    const { data: bootstrap, overview, updatedAt, error: runtimeError, loading: runtimeLoading, refresh: refreshRuntime } = runtime;
    watch(
      bootstrap,
      (payload) => {
        if (payload) store.hydrate(payload);
      },
      { immediate: true }
    );
    const navBadges = computed(() => ({
      actors: { count: store.favs.value.length, warn: false },
      subs: { count: store.subs.value.length, warn: false },
      tasks: { count: store.awaitTasks.value, warn: true },
      downloads: { count: store.downloading.value, warn: false }
    }));
    const dataSections = computed(
      () => DATA_SECTIONS.map((item) => ({ ...item, badge: navBadges.value[item.key] ?? null }))
    );
    function goSection(key) {
      section.value = key;
    }
    const cachePercent = computed(() => {
      const data = bootstrap.value;
      if (!data) return null;
      const used = Number(data.cacheSize);
      const limit = Number(data.cacheLimit);
      if (!Number.isFinite(used) || !Number.isFinite(limit) || limit <= 0) return null;
      return Math.min(100, Math.max(0, Math.round(used / limit * 100)));
    });
    const cacheLimitText = computed(() => String(bootstrap.value?.cacheLimitText || "—"));
    const sourceReceipt = ref("");
    function savedState(label, changed) {
      if (label === "保存中") return label;
      return changed ? label === "保存失败" || label === "请检查配置" ? label : "待保存" : label === "已保存" ? label : "未更改";
    }
    const draft = useSettingsDraft({
      api: currentApi,
      initialConfig: props.initialConfig,
      toast: injectedToast,
      // 第 2 步（宿主配置）由 `saveHostConfig` 按入口选路：宿主接 save 就交给宿主，不接就自己 PUT。
      onSaveHost: saveHostConfig
    });
    const {
      rule: ruleDraft,
      hostConfig,
      notifyView,
      notifyMeta,
      notifyLoadError,
      sites,
      sitesLoaded,
      /** 宿主已启用的下载器（`/bootstrap.downloaders`）；设置台「下载规则」栏的下拉框用它。 */
      downloaders: downloaderOptions,
      /**
       * ⚠️ 解构出来的名字**不能叫 `notices`**：本文件还 import 了一份同名的
       * `composables/noticesSeen`（里面是 `noticesSeen.ts` 的已读位点那套），解构会把那份
       * **整个遮蔽**掉 —— `notifyUnread()` 读到的就不是收件箱了（2026-10-27 实际踩过）。
       */
      notices: draftNotices,
      cacheText,
      cacheBytes,
      checkInfo,
      dirty,
      enabledKnown,
      hostLoaded,
      saveButtonLabel,
      validation,
      loading: draftLoading,
      /** 草稿是否**成功**加载过（`/rule` 读到）；失败时保持 false，重开设置窗会再试。 */
      loaded: draftLoaded,
      saving: draftSaving,
      noticeLoading,
      /** 重新读一次收件箱（`GET /notices`）：通知栏「刷新」与「测试渠道」之后用。 */
      reloadNotices,
      cacheCleaning,
      error: draftError,
      sectionDirty,
      load: loadDraft,
      ensureNotifyLoaded,
      patchNotify,
      testChannel,
      applyBootstrap,
      hydrateHost,
      save: saveDraft,
      cleanCache: cleanCacheDraft
    } = draft;
    watch(bootstrap, (value) => applyBootstrap(value), { immediate: true });
    const navGroups = computed(() => [
      { title: "发现", keys: ["discover", "ptsquare", "sitesearch", "subtitles"] },
      { title: "关注", keys: ["actors", "subs"] },
      { title: "管理", keys: ["tasks", "downloads", "library"] }
    ].map((group) => ({ ...group, items: group.keys.map((key) => dataSections.value.find((i) => i.key === key)) })));
    function choosePage(event) {
      const item = dataSections.value.find((i) => i.key === event.target.value);
      if (item) pick(item);
    }
    const activeNavKey = computed(() => `data:${section.value}`);
    const ruleView = computed(() => ruleDraft.value);
    function patchRule(patch) {
      const current = ruleDraft.value;
      if (!current) return;
      ruleDraft.value = { ...current, ...patch };
    }
    function pick(item) {
      missingTarget.value = "";
      store.destination.value = { page: "", id: "" };
      section.value = item.key;
    }
    function pickSetting(item) {
      settingsSection.value = item.key;
      ensureSectionReady(item.key);
    }
    function ensureSectionReady(key) {
      if (key === "notify") ensureNotifyLoaded();
    }
    function onOpenMovie(payload) {
      const number = String(payload?.number || "");
      if (!number) return;
      drawerState.openMovie({
        number,
        id: String(payload?.id || ""),
        seed: payload?.seed && typeof payload.seed === "object" ? payload.seed : null
      });
    }
    function openSiteSearchFromDetail(movie) {
      const request = toMovieSiteSearch(movie);
      if (!request) return;
      drawerState.dockDrawer("site_search");
      searchOpen.value = false;
      notifyOpen.value = false;
      siteSearchRequest.value = { ...request };
      section.value = "sitesearch";
    }
    function consumeSiteSearch() {
      siteSearchRequest.value = null;
    }
    function openSubtitleSearchFromDetail(movie) {
      drawerState.dockDrawer("manual");
      searchOpen.value = false;
      notifyOpen.value = false;
      subtitleSearchRequest.value = movie;
      section.value = "subtitles";
    }
    function consumeSubtitleSearch() {
      subtitleSearchRequest.value = null;
    }
    const showDockedDetailTab = computed(
      () => !!framePluginId.value && drawerState.isDocked.value && !settingsOpen.value && !searchOpen.value && !notifyOpen.value
    );
    const showExpandedDetailTab = computed(
      () => !!framePluginId.value && drawerState.isOpen.value && !settingsOpen.value && !searchOpen.value && !notifyOpen.value
    );
    function openActorFromDetail(name) {
      const target = String(name || "");
      if (!target) return;
      drawerState.dockDrawer("actor");
      searchOpen.value = false;
      actorFocus.value = target;
      actorNonce.value += 1;
      section.value = "actors";
    }
    function openActorFromOverlay(name) {
      const target = String(name || "");
      if (!target) return;
      if (drawerState.isOpen.value) drawerState.dismissBackdropOrEsc();
      searchOpen.value = false;
      actorFocus.value = target;
      actorNonce.value += 1;
      section.value = "actors";
    }
    function onSearchEnter(event) {
      enterWithoutComposition(event, runSearch);
    }
    function runSearch() {
      const kw = String(query.value || "").trim();
      if (!kw) return;
      searchEverOpened.value = true;
      searchKeyword.value = kw;
      searchNonce.value += 1;
      searchOpen.value = true;
    }
    function onSearchPickMovie(payload) {
      resumeResults.value = true;
      searchOpen.value = false;
      onOpenMovie(payload);
    }
    async function loadVersion() {
      if (!framePluginId.value) return;
      try {
        const res = await rawApi().get(`plugin/page/${framePluginId.value}`);
        const payload = res && typeof res === "object" && "data" in res ? res.data : res;
        const value = payload?.plugin_version;
        if (typeof value === "string" && value) {
          version.value = value;
          return;
        }
      } catch {
      }
      try {
        const remotes = await rawApi().get("plugin/remotes?token=moviepilot");
        const list = Array.isArray(remotes) ? remotes : remotes?.data ?? [];
        const mine = (Array.isArray(list) ? list : []).find(
          (item) => String(item?.id || "").toLowerCase() === framePluginId.value.toLowerCase()
        );
        const matched = /[?&]v=([^&]+)/.exec(String(mine?.url || ""));
        if (matched) version.value = decodeURIComponent(matched[1]);
      } catch {
      }
    }
    function messageOf(res) {
      if (!res || typeof res !== "object") return "";
      for (const key of ["message", "detail", "msg"]) {
        const value = res[key];
        if (typeof value === "string" && value.trim()) return value.trim();
      }
      return "";
    }
    async function saveAll() {
      if (draftSaving.value) return;
      const ok = await saveDraft();
      if (!ok) return;
      emit("action");
      await refreshRuntime();
    }
    async function cleanCache() {
      const ok = await confirm({
        type: "warn",
        title: "清理缓存",
        content: "将删除插件缓存目录里的图片与 JSON 缓存（不影响已下载的媒体、不删数据库）。确认继续？",
        confirmText: "清理",
        cancelText: "取消"
      });
      if (!ok) return;
      const done = await cleanCacheDraft();
      if (!done) return;
      clearAllCaches();
      clearDetailCache();
      await refreshRuntime(true);
    }
    async function clearNotices() {
      const ok = await confirm({
        type: "warn",
        title: "清空通知",
        content: `将清空全部 ${draftNotices.value.length} 条通知，且无法恢复。确认继续？`,
        confirmText: "清空",
        cancelText: "取消"
      });
      if (!ok) return;
      noticeClearing.value = true;
      try {
        const result = await store.clearNotices();
        if (!result.ok) {
          toast.warning(result.message || "清空通知失败");
          return;
        }
        draftNotices.value = [];
        await refreshRuntime();
      } finally {
        noticeClearing.value = false;
      }
    }
    function closePanel() {
      emit("close");
    }
    function openSubtitleSettings() {
      openSettings();
      settingsSection.value = "subtitles";
    }
    const settingsContent = ref(null);
    let focusLogin = false;
    function showLogin() {
      if (!focusLogin) return;
      focusLogin = false;
      const panel = settingsContent.value;
      const login = panel?.querySelector(".avh-auth");
      if (panel && login) panel.scrollTop += login.getBoundingClientRect().top - panel.getBoundingClientRect().top - 54;
    }
    const missingTarget = ref("");
    function locateNotice(target) {
      if (target === "settings:general") {
        notifyOpen.value = false;
        openSettings();
        settingsSection.value = "general";
        focusLogin = true;
        return;
      }
      const match = /^(tasks|downloads):([\w.-]+)$/.exec(target);
      if (!match) return;
      const [, page, id] = match;
      const exists = page === "tasks" ? store.tasks.value.some((task) => task.id === id && task.state === "await") : store.queue.value.some((item) => item.id === id && !["failed", "done", "canceled"].includes(item.state || ""));
      notifyOpen.value = false;
      missingTarget.value = exists ? "" : "该目标已处理或暂不可用";
      store.destination.value = { page, id: exists ? id : "" };
    }
    function openSettings() {
      applyPendingSection();
      ensureDraft();
      settingsOpen.value = true;
    }
    let draftInFlight = false;
    function ensureDraft() {
      if (!draftLoaded.value && !draftInFlight) {
        draftInFlight = true;
        void (async () => {
          try {
            await loadDraft();
          } finally {
            draftInFlight = false;
          }
        })();
      }
      if (!hostLoaded.value) void loadHostConfig();
    }
    function retryDraft() {
      ensureDraft();
    }
    async function loadHostConfig() {
      if (hostLoaded.value) return;
      const api = rawApi();
      if (!api.get || !pluginId.value) return;
      try {
        const res = await api.get(`plugin/${pluginId.value}`, { feedback: "silent" });
        const payload = res && typeof res === "object" && "data" in res ? res.data : res;
        hydrateHost(payload);
      } catch {
      }
    }
    let closingSettings = false;
    async function closeSettings(force = false) {
      if (!settingsOpen.value || closingSettings) return;
      if (!force && (dirty.value || btDirty.value)) {
        closingSettings = true;
        try {
          const ok = await confirm({
            type: "warn",
            title: "有未保存的设置",
            content: "关闭设置窗口会丢弃这次还没保存的改动（默认规则 / 宿主配置 / 通知 / 外部 BT 源）。确认关闭？",
            confirmText: "丢弃并关闭",
            cancelText: "继续编辑"
          });
          if (!ok) return;
        } finally {
          closingSettings = false;
        }
      }
      draft.reset();
      resetBtSourcesDraft();
      settingsOpen.value = false;
    }
    async function saveHostConfig(config) {
      if (!hostLoaded.value) {
        throw new Error("尚未读到插件配置，本次未提交宿主配置（请关掉设置窗口重开一次再保存）");
      }
      if (!pluginId.value) {
        throw new Error("缺少插件实例 id，无法保存宿主配置");
      }
      if (settingsEntry.value) {
        emit("save", { ...config });
        const confirmed = await confirmHostConfigSaved({
          submitted: config,
          read: () => readHostConfig(),
          // 宿主 PUT 与 `save` 事件同一拍发出，第一次读常常还是旧值：给两次补读（最多 ~400ms）。
          attempts: 3,
          delayMs: 200
        });
        if (!confirmed) {
          throw new Error("宿主没有确认这次保存：读回来的插件配置仍是旧值，请重试或检查宿主日志");
        }
        return;
      }
      const api = rawApi();
      if (!api.put) {
        throw new Error("宿主不支持保存插件配置（缺少 PUT 能力）");
      }
      const res = await api.put(`plugin/${pluginId.value}`, config, { feedback: "silent" });
      const payload = res && typeof res === "object" && "data" in res ? res.data : res;
      if (payload?.success === false) {
        throw new Error(messageOf(payload) || "插件配置保存失败");
      }
    }
    async function readHostConfig() {
      const api = rawApi();
      if (!api.get || !pluginId.value) return null;
      try {
        const res = await api.get(`plugin/${pluginId.value}`, { feedback: "silent" });
        const payload = res && typeof res === "object" && "data" in res ? res.data : res;
        return payload && typeof payload === "object" ? payload : null;
      } catch {
        return null;
      }
    }
    watch(
      () => props.mode,
      (mode) => {
        if (mode === "settings") openSettings();
        else void closeSettings(true);
      }
    );
    function applyPendingSection() {
      const pending = takePendingSettingsSection();
      focusLogin = pending === "general";
      if (pending && SETTINGS_SECTIONS.some((item) => item.key === pending)) {
        settingsSection.value = pending;
        ensureSectionReady(pending);
      } else if (pending) {
        settingsSection.value = SETTINGS_SECTIONS[0].key;
      }
    }
    onMounted(() => {
      emit("layout", { maxWidth: DEFAULT_MAX_WIDTH });
      runtime.start();
      void loadVersion();
      if (props.mode === "settings") {
        openSettings();
      }
    });
    onBeforeUnmount(() => {
      runtime.stop();
    });
    return (_ctx, _cache) => {
      const _component_v_chip = _resolveComponent("v-chip");
      const _component_v_toolbar_title = _resolveComponent("v-toolbar-title");
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_text_field = _resolveComponent("v-text-field");
      const _component_v_icon = _resolveComponent("v-icon");
      const _component_v_toolbar = _resolveComponent("v-toolbar");
      const _component_v_divider = _resolveComponent("v-divider");
      const _component_v_list_subheader = _resolveComponent("v-list-subheader");
      const _component_v_list_item = _resolveComponent("v-list-item");
      const _component_v_list = _resolveComponent("v-list");
      const _component_v_card_title = _resolveComponent("v-card-title");
      const _component_v_card_item = _resolveComponent("v-card-item");
      const _component_v_card_subtitle = _resolveComponent("v-card-subtitle");
      const _component_v_alert = _resolveComponent("v-alert");
      const _component_v_card_text = _resolveComponent("v-card-text");
      const _component_v_card = _resolveComponent("v-card");
      const _component_v_spacer = _resolveComponent("v-spacer");
      const _component_v_skeleton_loader = _resolveComponent("v-skeleton-loader");
      const _component_v_dialog = _resolveComponent("v-dialog");
      return _openBlock(), _createElementBlock("div", _hoisted_1, [
        _createVNode(_component_v_toolbar, {
          density: "comfortable",
          color: "surface",
          class: "avh-topbar"
        }, {
          default: _withCtx(() => [
            _createElementVNode("div", _hoisted_2, [
              _createElementVNode("img", {
                class: "avh-brand ms-2",
                src: _unref(brandUrl),
                width: "31",
                height: "31",
                alt: ""
              }, null, 8, _hoisted_3),
              _createVNode(_component_v_toolbar_title, { class: "avh-title" }, {
                default: _withCtx(() => [
                  _cache[29] || (_cache[29] = _createElementVNode("span", { class: "text-h6" }, "AV 资源助手", -1)),
                  version.value ? (_openBlock(), _createElementBlock("span", _hoisted_4, "v" + _toDisplayString(version.value), 1)) : _createCommentVNode("", true),
                  _unref(overview).enabled === false ? (_openBlock(), _createBlock(_component_v_chip, {
                    key: 1,
                    size: "x-small",
                    color: "warning",
                    variant: "tonal"
                  }, {
                    default: _withCtx(() => _cache[28] || (_cache[28] = [
                      _createTextVNode("已停用")
                    ])),
                    _: 1
                  })) : _createCommentVNode("", true)
                ]),
                _: 1
              })
            ]),
            _createElementVNode("div", _hoisted_5, [
              _createVNode(_component_v_text_field, {
                modelValue: query.value,
                "onUpdate:modelValue": _cache[0] || (_cache[0] = ($event) => query.value = $event),
                density: "compact",
                variant: "outlined",
                "hide-details": "",
                "single-line": "",
                clearable: "",
                autocomplete: "off",
                "prepend-inner-icon": "mdi-magnify",
                placeholder: "搜索番号 / 演员（如 SSIS-001）…",
                class: "avh-searchbox__input",
                onKeydown: _withKeys(onSearchEnter, ["enter"])
              }, {
                "append-inner": _withCtx(() => [
                  _createVNode(_component_v_btn, {
                    color: "primary",
                    variant: "flat",
                    size: "x-small",
                    class: "avh-searchbox__btn",
                    onClick: runSearch
                  }, {
                    default: _withCtx(() => _cache[30] || (_cache[30] = [
                      _createTextVNode("搜索")
                    ])),
                    _: 1
                  })
                ]),
                _: 1
              }, 8, ["modelValue"])
            ]),
            _createElementVNode("div", _hoisted_6, [
              _createVNode(_component_v_btn, {
                variant: "text",
                class: "avh-bell",
                title: "通知",
                icon: "",
                onClick: openNotify
              }, {
                default: _withCtx(() => [
                  _createVNode(_component_v_icon, { icon: "mdi-bell-outline" }),
                  notifyUnread() > 0 ? (_openBlock(), _createElementBlock("span", _hoisted_7, _toDisplayString(notifyUnread()), 1)) : _createCommentVNode("", true)
                ]),
                _: 1
              }),
              _createVNode(_component_v_btn, {
                variant: "text",
                "prepend-icon": "mdi-close",
                class: "me-2",
                onClick: closePanel
              }, {
                default: _withCtx(() => _cache[31] || (_cache[31] = [
                  _createTextVNode("关闭")
                ])),
                _: 1
              })
            ])
          ]),
          _: 1
        }),
        _createVNode(_component_v_divider),
        _createElementVNode("div", _hoisted_8, [
          _createElementVNode("nav", _hoisted_9, [
            _createElementVNode("label", _hoisted_10, [
              (_openBlock(), _createElementBlock("svg", _hoisted_11, [
                _createElementVNode("path", {
                  d: navIcons[section.value]
                }, null, 8, _hoisted_12)
              ])),
              _createElementVNode("select", {
                value: section.value,
                "aria-label": "切换栏目",
                onChange: choosePage
              }, [
                (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(navGroups.value, (group) => {
                  return _openBlock(), _createElementBlock("optgroup", {
                    key: group.title,
                    label: group.title
                  }, [
                    (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(group.items, (item) => {
                      return _openBlock(), _createElementBlock("option", {
                        key: item.key,
                        value: item.key
                      }, _toDisplayString(item.title) + _toDisplayString(item.badge?.count ? " · " + item.badge.count : ""), 9, _hoisted_15);
                    }), 128))
                  ], 8, _hoisted_14);
                }), 128))
              ], 40, _hoisted_13)
            ]),
            _createElementVNode("div", _hoisted_16, [
              _createVNode(_component_v_list, {
                density: "compact",
                nav: "",
                selected: [activeNavKey.value],
                mandatory: ""
              }, {
                default: _withCtx(() => [
                  (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(navGroups.value, (group) => {
                    return _openBlock(), _createElementBlock(_Fragment, {
                      key: group.title
                    }, [
                      _createVNode(_component_v_list_subheader, null, {
                        default: _withCtx(() => [
                          _createTextVNode(_toDisplayString(group.title), 1)
                        ]),
                        _: 2
                      }, 1024),
                      (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(group.items, (item) => {
                        return _openBlock(), _createBlock(_component_v_list_item, {
                          key: item.key,
                          value: `data:${item.key}`,
                          title: item.title,
                          onClick: ($event) => pick(item)
                        }, {
                          prepend: _withCtx(() => [
                            (_openBlock(), _createElementBlock("svg", _hoisted_17, [
                              _createElementVNode("path", {
                                d: navIcons[item.key]
                              }, null, 8, _hoisted_18)
                            ]))
                          ]),
                          append: _withCtx(() => [
                            item.badge ? (_openBlock(), _createElementBlock("span", {
                              key: 0,
                              class: _normalizeClass(["avh-pill", { "avh-pill--warn": item.badge.warn, "avh-pill--zero": item.badge.count === 0 }])
                            }, _toDisplayString(item.badge.count), 3)) : _createCommentVNode("", true)
                          ]),
                          _: 2
                        }, 1032, ["value", "title", "onClick"]);
                      }), 128))
                    ], 64);
                  }), 128))
                ]),
                _: 1
              }, 8, ["selected"]),
              _createVNode(_component_v_card, {
                variant: "outlined",
                class: "avh-overview mt-2"
              }, {
                default: _withCtx(() => [
                  _createVNode(_component_v_card_item, null, {
                    prepend: _withCtx(() => [
                      _createVNode(_component_v_icon, {
                        icon: "mdi-gauge",
                        color: "primary"
                      })
                    ]),
                    append: _withCtx(() => [
                      _createVNode(_component_v_btn, {
                        icon: "mdi-refresh",
                        size: "x-small",
                        variant: "text",
                        title: "刷新运行概况",
                        "aria-label": "刷新运行概况",
                        loading: _unref(runtimeLoading),
                        onClick: _cache[1] || (_cache[1] = ($event) => _unref(refreshRuntime)(true))
                      }, null, 8, ["loading"])
                    ]),
                    default: _withCtx(() => [
                      _createVNode(_component_v_card_title, { class: "text-body-2 font-weight-medium" }, {
                        default: _withCtx(() => _cache[32] || (_cache[32] = [
                          _createTextVNode("运行概况")
                        ])),
                        _: 1
                      })
                    ]),
                    _: 1
                  }),
                  _unref(updatedAt) ? (_openBlock(), _createBlock(_component_v_card_subtitle, {
                    key: 0,
                    class: "text-caption"
                  }, {
                    default: _withCtx(() => [
                      _createTextVNode("更新于 " + _toDisplayString(_unref(updatedAt)), 1)
                    ]),
                    _: 1
                  })) : _createCommentVNode("", true),
                  _createVNode(_component_v_card_text, null, {
                    default: _withCtx(() => [
                      _createElementVNode("div", _hoisted_19, [
                        _cache[33] || (_cache[33] = _createElementVNode("span", null, "缓存占用", -1)),
                        _createElementVNode("span", _hoisted_20, [
                          _createTextVNode(_toDisplayString(_unref(overview).cacheSize), 1),
                          cacheLimitText.value !== "—" ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
                            _createTextVNode(" / " + _toDisplayString(cacheLimitText.value), 1)
                          ], 64)) : _createCommentVNode("", true)
                        ])
                      ]),
                      cachePercent.value !== null ? (_openBlock(), _createElementBlock("div", _hoisted_21, [
                        _createElementVNode("span", {
                          class: "avh-cachebar__fill",
                          style: _normalizeStyle({ width: cachePercent.value + "%" })
                        }, null, 4)
                      ])) : _createCommentVNode("", true),
                      _createElementVNode("div", _hoisted_22, [
                        _cache[34] || (_cache[34] = _createElementVNode("span", null, "最早可检查", -1)),
                        _createElementVNode("span", _hoisted_23, _toDisplayString(_unref(overview).nextCheck), 1)
                      ]),
                      _createElementVNode("div", _hoisted_24, [
                        _cache[35] || (_cache[35] = _createElementVNode("span", null, "计划触发", -1)),
                        _createElementVNode("span", _hoisted_25, _toDisplayString(_unref(bootstrap)?.check?.scheduled || "未知"), 1)
                      ]),
                      _unref(runtimeError) ? (_openBlock(), _createBlock(_component_v_alert, {
                        key: 1,
                        type: "warning",
                        variant: "tonal",
                        density: "compact",
                        class: "mt-2 text-caption"
                      }, {
                        default: _withCtx(() => [
                          _createTextVNode(_toDisplayString(_unref(runtimeError)), 1)
                        ]),
                        _: 1
                      })) : _createCommentVNode("", true)
                    ]),
                    _: 1
                  })
                ]),
                _: 1
              })
            ]),
            _createVNode(_component_v_btn, {
              block: "",
              size: "small",
              variant: "text",
              "prepend-icon": "mdi-cog-outline",
              class: "avh-nav__switch",
              onClick: openSettings
            }, {
              default: _withCtx(() => _cache[36] || (_cache[36] = [
                _createTextVNode("打开设置")
              ])),
              _: 1
            })
          ]),
          _createVNode(_component_v_divider, { vertical: "" }),
          _createElementVNode("section", {
            ref_key: "contentEl",
            ref: contentEl,
            class: "avh-content"
          }, [
            missingTarget.value ? (_openBlock(), _createBlock(_component_v_alert, {
              key: 0,
              variant: "tonal",
              density: "compact",
              closable: "",
              "onClick:close": _cache[3] || (_cache[3] = ($event) => missingTarget.value = "")
            }, {
              default: _withCtx(() => [
                _createTextVNode(_toDisplayString(missingTarget.value) + " ", 1),
                _createVNode(_component_v_btn, {
                  size: "small",
                  variant: "text",
                  onClick: _cache[2] || (_cache[2] = ($event) => {
                    missingTarget.value = "";
                    goSection("tasks");
                  })
                }, {
                  default: _withCtx(() => _cache[37] || (_cache[37] = [
                    _createTextVNode("返回任务列表")
                  ])),
                  _: 1
                })
              ]),
              _: 1
            })) : _createCommentVNode("", true),
            _unref(runtimeError) || _unref(runtimeLoading) ? (_openBlock(), _createElementBlock("div", {
              key: 1,
              class: _normalizeClass(["avh-mobilenote", { "avh-mobilenote--error": !!_unref(runtimeError) }]),
              role: "status"
            }, [
              _createVNode(_component_v_icon, {
                icon: _unref(runtimeError) ? "mdi-alert-circle-outline" : "mdi-progress-clock",
                size: "16"
              }, null, 8, ["icon"]),
              _createElementVNode("span", _hoisted_26, _toDisplayString(_unref(runtimeError) || "正在读取运行概况…"), 1),
              _createVNode(_component_v_btn, {
                icon: "mdi-refresh",
                size: "x-small",
                variant: "text",
                "aria-label": "刷新运行概况",
                loading: _unref(runtimeLoading),
                onClick: _cache[4] || (_cache[4] = ($event) => _unref(refreshRuntime)(true))
              }, null, 8, ["loading"])
            ], 2)) : _createCommentVNode("", true),
            siteSearchVisited.value && framePluginId.value ? _withDirectives((_openBlock(), _createBlock(_unref(SiteSearchView), {
              key: 2,
              store: _unref(store),
              "plugin-id": framePluginId.value,
              api: currentApi(),
              toast: _unref(injectedToast),
              "search-request": siteSearchRequest.value,
              onSearchConsumed: consumeSiteSearch,
              onSearchStarted: _unref(drawerState).onSiteSearchStarted,
              onSwitch: openSettings,
              onRefreshSide: _cache[5] || (_cache[5] = ($event) => _unref(refreshRuntime)(true)),
              onOpenMovie,
              onOpenActor: openActorFromOverlay
            }, null, 8, ["store", "plugin-id", "api", "toast", "search-request", "onSearchStarted"])), [
              [_vShow, section.value === "sitesearch"]
            ]) : _createCommentVNode("", true),
            subtitleSearchVisited.value && framePluginId.value ? _withDirectives((_openBlock(), _createBlock(_unref(SubtitleSearchView), {
              key: 3,
              api: currentApi(),
              toast: _unref(injectedToast),
              "search-request": subtitleSearchRequest.value,
              "plugin-id": framePluginId.value,
              active: section.value === "subtitles" && !settingsOpen.value,
              onSearchConsumed: consumeSubtitleSearch,
              onSettings: openSubtitleSettings,
              onOpenMovie
            }, null, 8, ["api", "toast", "search-request", "plugin-id", "active"])), [
              [_vShow, section.value === "subtitles"]
            ]) : _createCommentVNode("", true),
            downloadsVisited.value && framePluginId.value ? _withDirectives((_openBlock(), _createBlock(_unref(DownloadsView), {
              key: "queue-" + framePluginId.value,
              visible: section.value === "downloads",
              store: _unref(store),
              "plugin-id": framePluginId.value,
              api: currentApi(),
              toast: _unref(injectedToast),
              onRefreshSide: _cache[6] || (_cache[6] = ($event) => _unref(refreshRuntime)(true)),
              onOpenMovie,
              onOpenActor: openActorFromOverlay
            }, null, 8, ["visible", "store", "plugin-id", "api", "toast"])), [
              [_vShow, section.value === "downloads"]
            ]) : _createCommentVNode("", true),
            framePluginId.value ? _withDirectives((_openBlock(), _createBlock(DiscoverView, {
              key: "discover-" + framePluginId.value,
              "settings-open": settingsOpen.value,
              bootstrap: _unref(bootstrap),
              store: _unref(store),
              "plugin-id": framePluginId.value,
              api: currentApi(),
              toast: _unref(injectedToast),
              onSwitch: openSettings,
              onOpenMovie,
              onOpenActor: openActorFromOverlay
            }, null, 8, ["settings-open", "bootstrap", "store", "plugin-id", "api", "toast"])), [
              [_vShow, section.value === "discover"]
            ]) : _createCommentVNode("", true),
            nativeView.value && framePluginId.value && !["sitesearch", "downloads", "discover", "subtitles"].includes(section.value) ? (_openBlock(), _createBlock(_resolveDynamicComponent(nativeView.value), {
              key: section.value === "actors" ? `actors:${actorNonce.value}` : section.value,
              store: _unref(store),
              "plugin-id": framePluginId.value,
              api: currentApi(),
              toast: _unref(injectedToast),
              "focus-actor": section.value === "actors" ? actorFocus.value : "",
              onSwitch: openSettings,
              onRefreshSide: _cache[7] || (_cache[7] = ($event) => _unref(refreshRuntime)(true)),
              onOpenMovie,
              onOpenActor: openActorFromOverlay
            }, null, 40, ["store", "plugin-id", "api", "toast", "focus-actor"])) : !framePluginId.value || !nativeView.value ? (_openBlock(), _createBlock(_component_v_alert, {
              key: 7,
              type: "warning",
              variant: "tonal"
            }, {
              default: _withCtx(() => [
                _createTextVNode(_toDisplayString(framePluginId.value ? "这一栏还没有原生视图（旧的内嵌应用已下线），请升级插件或把栏目切回去。" : "宿主没有传入 pluginId，界面无法定位自己所属的插件实例。"), 1)
              ]),
              _: 1
            })) : _createCommentVNode("", true)
          ], 512)
        ]),
        _createVNode(_component_v_dialog, {
          "model-value": settingsOpen.value,
          onAfterEnter: showLogin,
          class: "avh-dialog",
          transition: "avh-dialog",
          "max-width": "1120",
          scrollable: "",
          "onUpdate:modelValue": _cache[19] || (_cache[19] = (value) => {
            if (!value) void closeSettings();
          })
        }, {
          default: _withCtx(() => [
            _createVNode(_component_v_card, { class: "avh-settings" }, {
              default: _withCtx(() => [
                _createVNode(_component_v_toolbar, {
                  density: "comfortable",
                  color: "surface",
                  class: "avh-settings__bar"
                }, {
                  default: _withCtx(() => [
                    _createElementVNode("img", {
                      class: "avh-brand ms-2",
                      src: _unref(brandUrl),
                      width: "29",
                      height: "29",
                      alt: ""
                    }, null, 8, _hoisted_27),
                    _createVNode(_component_v_toolbar_title, { class: "text-h6" }, {
                      default: _withCtx(() => _cache[38] || (_cache[38] = [
                        _createTextVNode("设置")
                      ])),
                      _: 1
                    }),
                    _createVNode(_component_v_spacer),
                    _createVNode(_component_v_btn, {
                      color: _unref(dirty) ? "warning" : "primary",
                      variant: _unref(dirty) ? "flat" : "tonal",
                      "prepend-icon": "mdi-content-save",
                      loading: _unref(draftSaving),
                      disabled: _unref(draftLoading),
                      class: "me-2",
                      onClick: saveAll,
                      "aria-label": _unref(saveButtonLabel)
                    }, {
                      default: _withCtx(() => [
                        _cache[39] || (_cache[39] = _createTextVNode("保存修改")),
                        _unref(dirty) ? (_openBlock(), _createElementBlock("span", _hoisted_28, " ● 未保存")) : _createCommentVNode("", true)
                      ]),
                      _: 1
                    }, 8, ["color", "variant", "loading", "disabled", "aria-label"]),
                    _createVNode(_component_v_btn, {
                      variant: "text",
                      icon: "mdi-close",
                      title: "关闭设置（回到数据台）",
                      "aria-label": "关闭设置（回到数据台）",
                      class: "me-2",
                      onClick: _cache[8] || (_cache[8] = ($event) => closeSettings())
                    })
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_divider),
                _createElementVNode("div", _hoisted_29, [
                  _createElementVNode("span", null, "规则与通知 · " + _toDisplayString(savedState(_unref(draft).receipts.rule, _unref(draft).ruleDirty.value || _unref(draft).notifyDirty.value)), 1),
                  _createElementVNode("span", null, "宿主配置 · " + _toDisplayString(savedState(_unref(draft).receipts.host, _unref(draft).hostDirty.value)), 1),
                  _createElementVNode("button", {
                    type: "button",
                    onClick: _cache[9] || (_cache[9] = ($event) => settingsSection.value = "sites")
                  }, "外部 BT 源 · " + _toDisplayString(savedState(sourceReceipt.value, _unref(btDirty))) + "（单独保存）", 1),
                  _unref(dirty) && [_unref(draft).receipts.host, _unref(draft).receipts.rule].includes("保存失败") ? (_openBlock(), _createBlock(_component_v_btn, {
                    key: 0,
                    variant: "tonal",
                    color: "warning",
                    size: "small",
                    loading: _unref(draftSaving),
                    onClick: saveAll
                  }, {
                    default: _withCtx(() => _cache[40] || (_cache[40] = [
                      _createTextVNode("重试未保存项")
                    ])),
                    _: 1
                  }, 8, ["loading"])) : _createCommentVNode("", true)
                ]),
                _createElementVNode("div", _hoisted_30, [
                  _createElementVNode("nav", _hoisted_31, [
                    _createVNode(_component_v_list, {
                      density: "compact",
                      nav: "",
                      selected: [settingsSection.value],
                      mandatory: ""
                    }, {
                      default: _withCtx(() => [
                        (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(_unref(SETTINGS_SECTIONS), (item) => {
                          return _openBlock(), _createBlock(_component_v_list_item, {
                            key: item.key,
                            value: item.key,
                            "prepend-icon": item.icon,
                            title: item.title,
                            onClick: ($event) => pickSetting(item)
                          }, {
                            append: _withCtx(() => [
                              _unref(sectionDirty)(item.key) ? (_openBlock(), _createBlock(_component_v_icon, {
                                key: 0,
                                icon: "mdi-circle",
                                size: "8",
                                color: "warning",
                                title: "本栏有未保存改动"
                              })) : _createCommentVNode("", true)
                            ]),
                            _: 2
                          }, 1032, ["value", "prepend-icon", "title", "onClick"]);
                        }), 128))
                      ]),
                      _: 1
                    }, 8, ["selected"])
                  ]),
                  _createVNode(_component_v_divider, { vertical: "" }),
                  _createElementVNode("section", {
                    ref_key: "settingsContent",
                    ref: settingsContent,
                    class: "avh-settings__content"
                  }, [
                    _unref(draftError) ? (_openBlock(), _createBlock(_component_v_alert, {
                      key: 0,
                      type: "warning",
                      variant: "tonal",
                      density: "compact",
                      class: "text-caption mb-3"
                    }, {
                      default: _withCtx(() => [
                        _createTextVNode(_toDisplayString(_unref(draftError)) + " ", 1),
                        _createVNode(_component_v_btn, {
                          size: "small",
                          variant: "text",
                          color: "warning",
                          "prepend-icon": "mdi-refresh",
                          loading: _unref(draftLoading),
                          class: "ms-2",
                          onClick: retryDraft
                        }, {
                          default: _withCtx(() => _cache[41] || (_cache[41] = [
                            _createTextVNode("重试")
                          ])),
                          _: 1
                        }, 8, ["loading"])
                      ]),
                      _: 1
                    })) : _createCommentVNode("", true),
                    _createElementVNode("div", _hoisted_32, [
                      _createVNode(_component_v_icon, {
                        icon: activeSetting.value.icon,
                        size: "18",
                        color: "primary"
                      }, null, 8, ["icon"]),
                      _createElementVNode("span", _hoisted_33, _toDisplayString(activeSetting.value.title), 1),
                      activeSettingHint.value ? (_openBlock(), _createElementBlock("span", _hoisted_34, _toDisplayString(activeSettingHint.value), 1)) : _createCommentVNode("", true)
                    ]),
                    _unref(draftLoading) && !ruleView.value ? (_openBlock(), _createBlock(_component_v_skeleton_loader, {
                      key: 1,
                      type: "article",
                      class: "mb-3"
                    })) : _createCommentVNode("", true),
                    settingsSection.value === "general" ? (_openBlock(), _createBlock(GeneralPanel, {
                      key: 2,
                      config: _unref(hostConfig),
                      "enabled-known": _unref(enabledKnown),
                      api: currentApi(),
                      toast: _unref(injectedToast),
                      onPatch: _cache[10] || (_cache[10] = (patch) => Object.assign(_unref(hostConfig), patch))
                    }, null, 8, ["config", "enabled-known", "api", "toast"])) : settingsSection.value === "sites" ? (_openBlock(), _createBlock(_unref(SitesPanel), {
                      key: 3,
                      onSaveStatus: _cache[11] || (_cache[11] = ($event) => sourceReceipt.value = $event),
                      sites: ruleView.value?.sites || [],
                      "pref-sites": ruleView.value?.prefSites || [],
                      options: _unref(sites),
                      loaded: _unref(sitesLoaded),
                      api: currentApi(),
                      toast: _unref(injectedToast),
                      "onUpdate:sites": _cache[12] || (_cache[12] = (value) => patchRule({ sites: value })),
                      "onUpdate:prefSites": _cache[13] || (_cache[13] = (value) => patchRule({ prefSites: value }))
                    }, null, 8, ["sites", "pref-sites", "options", "loaded", "api", "toast"])) : settingsSection.value === "subtitles" ? (_openBlock(), _createBlock(_unref(SubtitlesPanel), {
                      key: 4,
                      api: currentApi(),
                      config: _unref(hostConfig),
                      disabled: !_unref(hostLoaded) || _unref(draftSaving),
                      onPatch: _cache[14] || (_cache[14] = (patch) => Object.assign(_unref(hostConfig), patch))
                    }, null, 8, ["api", "config", "disabled"])) : settingsSection.value === "rule" && ruleView.value ? (_openBlock(), _createBlock(_unref(RulePanel), {
                      key: 5,
                      rule: ruleView.value,
                      "policy-min-interval": _unref(checkInfo)?.minIntervalMin || 0,
                      "site-scope-count": ruleView.value.sites.length,
                      "site-options": _unref(sites),
                      "sites-loaded": _unref(sitesLoaded),
                      "downloader-options": _unref(downloaderOptions),
                      onPatch: patchRule
                    }, null, 8, ["rule", "policy-min-interval", "site-scope-count", "site-options", "sites-loaded", "downloader-options"])) : settingsSection.value === "notify" ? (_openBlock(), _createBlock(_unref(NotifyPanel), {
                      key: 6,
                      settings: _unref(notifyView),
                      channels: _unref(notifyMeta)?.channels,
                      kinds: _unref(notifyMeta)?.kinds,
                      "cron-text": _unref(notifyMeta)?.cronText || "",
                      "load-error": _unref(notifyLoadError),
                      notices: _unref(draftNotices),
                      loading: _unref(noticeLoading),
                      clearing: noticeClearing.value,
                      onPatch: _unref(patchNotify),
                      onTestChannel: _unref(testChannel),
                      onClear: clearNotices,
                      onReload: _cache[15] || (_cache[15] = () => _unref(reloadNotices)())
                    }, null, 8, ["settings", "channels", "kinds", "cron-text", "load-error", "notices", "loading", "clearing", "onPatch", "onTestChannel"])) : settingsSection.value === "library" ? (_openBlock(), _createBlock(_unref(LibraryPanel), {
                      key: 7,
                      "connection-changed": _unref(draft).connectionChanged.value,
                      config: _unref(hostConfig),
                      validation: _unref(validation),
                      api: currentApi(),
                      toast: _unref(injectedToast),
                      onPatch: _cache[16] || (_cache[16] = (patch) => Object.assign(_unref(hostConfig), patch))
                    }, null, 8, ["connection-changed", "config", "validation", "api", "toast"])) : settingsSection.value === "runtime" ? (_openBlock(), _createBlock(_unref(RuntimePanel), {
                      key: 8,
                      config: _unref(hostConfig),
                      "cache-text": _unref(cacheText),
                      "cache-bytes": _unref(cacheBytes),
                      check: _unref(checkInfo),
                      cleaning: _unref(cacheCleaning),
                      loading: _unref(runtimeLoading),
                      onPatch: _cache[17] || (_cache[17] = (patch) => Object.assign(_unref(hostConfig), patch)),
                      onClean: cleanCache,
                      onRefresh: _cache[18] || (_cache[18] = ($event) => _unref(refreshRuntime)(true))
                    }, null, 8, ["config", "cache-text", "cache-bytes", "check", "cleaning", "loading"])) : settingsSection.value === "about" ? (_openBlock(), _createBlock(_unref(AboutPanel), {
                      key: 9,
                      version: version.value,
                      "plugin-id": props.pluginId,
                      "source-plugin-id": props.sourcePluginId,
                      config: _unref(hostConfig)
                    }, null, 8, ["version", "plugin-id", "source-plugin-id", "config"])) : !sectionHasPanel.value ? (_openBlock(), _createBlock(_component_v_alert, {
                      key: 10,
                      type: "warning",
                      variant: "tonal",
                      density: "compact",
                      class: "text-caption mb-3"
                    }, {
                      default: _withCtx(() => [
                        _createTextVNode(" 本栏「" + _toDisplayString(activeSetting.value.title) + "」没有可显示的内容（0.9.1 的兜底提示）： 这个栏目在这个版本里没有对应的面板。请点左栏其它栏目，或把插件升到最新版。 ", 1)
                      ]),
                      _: 1
                    })) : _createCommentVNode("", true)
                  ], 512)
                ])
              ]),
              _: 1
            })
          ]),
          _: 1
        }, 8, ["model-value"]),
        showDockedDetailTab.value ? (_openBlock(), _createElementBlock("div", _hoisted_35, [
          _createElementVNode("button", {
            type: "button",
            class: "avh-detail-tab-docked__open",
            title: "展开影片详情 · " + _unref(drawerState).number.value,
            "aria-label": "展开影片详情",
            "aria-expanded": "false",
            onClick: _cache[20] || (_cache[20] = ($event) => _unref(drawerState).reopenDocked())
          }, [
            _createVNode(_component_v_icon, {
              icon: "mdi-chevron-left",
              size: "16"
            }),
            _cache[42] || (_cache[42] = _createElementVNode("span", { class: "avh-detail-tab-docked__text" }, "影片详情", -1))
          ], 8, _hoisted_36),
          _createElementVNode("button", {
            type: "button",
            class: "avh-detail-tab-docked__close",
            title: "关闭侧签",
            "aria-label": "关闭侧签",
            onClick: _cache[21] || (_cache[21] = _withModifiers(($event) => _unref(drawerState).closeDrawer(), ["stop"]))
          }, [
            _createVNode(_component_v_icon, {
              icon: "mdi-close",
              size: "12"
            })
          ])
        ])) : _createCommentVNode("", true),
        framePluginId.value && _unref(drawerState).everOpened.value ? (_openBlock(), _createBlock(_unref(DetailDrawer), {
          key: 1,
          open: _unref(drawerState).isOpen.value,
          number: _unref(drawerState).number.value,
          id: _unref(drawerState).id.value,
          "seed-movie": _unref(drawerState).seed.value,
          store: _unref(store),
          "plugin-id": framePluginId.value,
          api: currentApi(),
          toast: _unref(injectedToast),
          "show-tab": showExpandedDetailTab.value,
          onClose: _cache[22] || (_cache[22] = ($event) => _unref(drawerState).closeDrawer()),
          onDismiss: _cache[23] || (_cache[23] = ($event) => _unref(drawerState).dismissBackdropOrEsc()),
          onDock: _cache[24] || (_cache[24] = ($event) => _unref(drawerState).dockDrawer("manual")),
          onOpenActor: openActorFromDetail,
          onRefreshSide: _cache[25] || (_cache[25] = ($event) => _unref(refreshRuntime)(true)),
          onSiteSearch: openSiteSearchFromDetail,
          onSubtitleSearch: openSubtitleSearchFromDetail
        }, null, 8, ["open", "number", "id", "seed-movie", "store", "plugin-id", "api", "toast", "show-tab"])) : _createCommentVNode("", true),
        framePluginId.value && searchEverOpened.value ? (_openBlock(), _createBlock(_unref(SearchDialog), {
          key: framePluginId.value,
          suspended: resumeResults.value,
          open: searchOpen.value,
          keyword: searchKeyword.value,
          "search-nonce": searchNonce.value,
          store: _unref(store),
          "plugin-id": framePluginId.value,
          api: currentApi(),
          onClose: _cache[26] || (_cache[26] = ($event) => searchOpen.value = false),
          onOpenMovie: onSearchPickMovie,
          onOpenActor: openActorFromOverlay
        }, null, 8, ["suspended", "open", "keyword", "search-nonce", "store", "plugin-id", "api"])) : _createCommentVNode("", true),
        notifyEverOpened.value ? (_openBlock(), _createBlock(_unref(NotifyDrawer), {
          key: 3,
          open: notifyOpen.value,
          notices: _unref(store).notices.value,
          "plugin-id": framePluginId.value,
          clearing: noticeClearing.value,
          onClose: _cache[27] || (_cache[27] = ($event) => notifyOpen.value = false),
          onLocate: locateNotice,
          onClear: clearNoticesFromDrawer
        }, null, 8, ["open", "notices", "plugin-id", "clearing"])) : _createCommentVNode("", true),
        _createVNode(BottomToast)
      ]);
    };
  }
});

const Console = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-e61eaf04"]]);

export { CONSOLE_EMIT_NAMES as C, Console as a };
