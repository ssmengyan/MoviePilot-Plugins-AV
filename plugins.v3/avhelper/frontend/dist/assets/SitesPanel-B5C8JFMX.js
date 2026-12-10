import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { q as blankBtSourceMapping, b as blankBtSource, B as BT_SOURCE_MAPPING_KEYS, s as str, d as btSourceTemplateIssue, e as btSourceUrlOk } from './settingsModel-DKX4m2mQ.js';
import { b as btLoadError, l as loadBtSources, a as btLoading, r as rows, c as btDirty, d as addBtSource, e as removeBtSource, m as moveBtSource, p as patchBtSource, f as btAdvancedIssueText, n as normalizeBtMapping, g as normalizeBtPairs, h as btSourceIssues, i as btIssuesText, j as btSourcesPayload, k as applyBtSources } from './btSourcesDraft-DpWQkuK-.js';
import { h as hostToast, u as unwrap, e as errorText } from './usePluginApi-BloxvG9w.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const BT_SOURCE_TEMPLATES = [
  {
    key: "torznab",
    label: "Jackett / Prowlarr（Torznab）",
    hint: "标准 Torznab：API Key 走查询参数 apikey，不用配请求头；把 HOST 与端口改成你的索引器地址。",
    patch: {
      protocol: "torznab",
      url: "http://HOST:9117/api/v2.0/indexers/all/results/torznab"
    }
  },
  {
    key: "json",
    label: "通用 JSON API",
    hint: "返回一个列表，或 items / results / data 里的列表；把 HOST 改成你的地址，{code} 会被替换成番号。",
    patch: {
      protocol: "json",
      url: "https://HOST/api/search?keyword={code}",
      authHeader: "X-API-Key"
    }
  },
  {
    key: "avdb",
    label: "Avdb 自建 REST",
    hint: "GET /api/v1/articles/torrents?keyword={code}，X-API-Key 鉴权；列表在 data.items，种子地址在 download_url（字段名不同就改映射）。",
    patch: {
      protocol: "custom",
      url: "http://HOST:8000/api/v1/articles/torrents?keyword={code}",
      authHeader: "X-API-Key",
      params: [{ key: "num", value: "20" }],
      mapping: {
        listPath: "data.items",
        title: "title",
        magnet: "magnet",
        downloadUrl: "download_url",
        hash: "info_hash",
        size: "size",
        seeders: "seeders",
        pubdate: "published_at",
        pageUrl: "detail_url"
      }
    }
  },
  {
    key: "nested",
    label: "自建 REST（深层嵌套）",
    hint: "列表在 data.list、下载地址在 files.0.url 这种嵌套结构：靠「字段映射」按点路径取值，最多 6 层。",
    patch: {
      protocol: "custom",
      url: "https://HOST/api/v1/search?q={code}",
      authHeader: "X-API-Key",
      mapping: {
        listPath: "data.list",
        title: "name",
        magnet: "magnet",
        downloadUrl: "files.0.url",
        size: "file_size",
        seeders: "seed_count",
        pubdate: "published_at",
        pageUrl: "detail_url"
      }
    }
  }
];
function btSourceTemplate(key) {
  return BT_SOURCE_TEMPLATES.find((item) => item.key === key);
}
function applyBtSourceTemplate(row, key) {
  const template = btSourceTemplate(key);
  if (!template) return { ...row };
  const patch = template.patch;
  return {
    ...row,
    protocol: patch.protocol,
    url: patch.url,
    authHeader: patch.authHeader || "",
    authPrefix: patch.authPrefix || "",
    headers: (patch.headers || []).map((item) => ({ ...item })),
    params: (patch.params || []).map((item) => ({ ...item })),
    mapping: { ...blankBtSourceMapping(), ...patch.mapping || {} }
  };
}

const {defineComponent:_defineComponent} = await importShared('vue');

const {resolveComponent:_resolveComponent,createVNode:_createVNode,createTextVNode:_createTextVNode,withCtx:_withCtx,createElementVNode:_createElementVNode,toDisplayString:_toDisplayString,openBlock:_openBlock,createBlock:_createBlock,createCommentVNode:_createCommentVNode,unref:_unref,createElementBlock:_createElementBlock,renderList:_renderList,Fragment:_Fragment,normalizeClass:_normalizeClass} = await importShared('vue');

const _hoisted_1 = { class: "avh-row" };
const _hoisted_2 = { class: "avh-row-main" };
const _hoisted_3 = { class: "avh-scope text-body-1" };
const _hoisted_4 = { class: "avh-scope text-body-2" };
const _hoisted_5 = { class: "avh-row-actions" };
const _hoisted_6 = {
  key: 0,
  class: "text-caption text-medium-emphasis mb-2"
};
const _hoisted_7 = { class: "avh-bt__head" };
const _hoisted_8 = {
  key: 0,
  class: "text-caption text-warning mt-1"
};
const _hoisted_9 = {
  key: 1,
  class: "avh-bt__meta"
};
const _hoisted_10 = { class: "avh-bt__fields" };
const _hoisted_11 = {
  key: 2,
  class: "text-caption avh-bt__result"
};
const _hoisted_12 = {
  key: 1,
  class: "text-caption text-medium-emphasis mb-2"
};
const _hoisted_13 = {
  key: 2,
  class: "text-caption text-warning mb-2"
};
const _hoisted_14 = { class: "avh-bt__actions" };
const _hoisted_15 = { class: "text-caption text-medium-emphasis ms-2" };
const _hoisted_16 = { class: "avh-adv__template" };
const _hoisted_17 = { class: "avh-adv__meta text-caption text-medium-emphasis mt-3" };
const _hoisted_18 = { class: "avh-adv__grid" };
const _hoisted_19 = { class: "avh-adv__section" };
const _hoisted_20 = { class: "avh-adv__head" };
const _hoisted_21 = { class: "text-subtitle-2" };
const _hoisted_22 = { class: "avh-adv__section" };
const _hoisted_23 = { class: "avh-adv__head" };
const _hoisted_24 = { class: "text-subtitle-2" };
const _hoisted_25 = { class: "avh-adv__section" };
const _hoisted_26 = { class: "avh-adv__section" };
const _hoisted_27 = { class: "avh-adv__head" };
const _hoisted_28 = { class: "text-subtitle-2" };
const _hoisted_29 = {
  key: 0,
  class: "avh-adv__grid"
};
const _hoisted_30 = {
  key: 1,
  class: "text-caption text-warning mt-3"
};
const _hoisted_31 = { class: "d-flex align-center mb-2" };
const _hoisted_32 = { class: "text-caption text-medium-emphasis" };
const _hoisted_33 = { class: "avh-list" };
const _hoisted_34 = { class: "text-caption text-medium-emphasis" };
const _hoisted_35 = {
  key: 0,
  class: "text-caption text-medium-emphasis pa-2"
};
const _hoisted_36 = { class: "text-caption text-medium-emphasis mb-1" };
const _hoisted_37 = { class: "text-caption text-medium-emphasis avh-idx" };
const _hoisted_38 = { class: "avh-chips" };
const _hoisted_39 = {
  key: 0,
  class: "text-caption text-medium-emphasis"
};
const {computed,onMounted,ref} = await importShared('vue');
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "SitesPanel",
  props: {
    sites: {},
    prefSites: {},
    options: {},
    loaded: { type: Boolean },
    api: {},
    toast: {}
  },
  emits: ["update:sites", "update:prefSites"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const scopeText = computed(
      () => props.sites.length ? props.sites.join("、") : "全部站点"
    );
    const prefText = computed(
      () => props.prefSites.length ? props.prefSites.join(" › ") : "未设置（按站点清单顺序）"
    );
    const t = hostToast(props.toast ?? null);
    const btSources = rows;
    const btSaving = ref(false);
    const btSaveError = ref("");
    const btIssues = ref([]);
    const btTesting = ref({});
    const btTest = ref({});
    const PROTOCOL_ITEMS = [
      { value: "json", title: "JSON API" },
      { value: "torznab", title: "Torznab" },
      { value: "custom", title: "自定义 REST" }
    ];
    const AUTH_HEADER_CHOICES = ["X-API-Key", "Authorization"];
    const TEMPLATE_ITEMS = BT_SOURCE_TEMPLATES.map((item) => ({ value: item.key, title: item.label }));
    function urlHint(row) {
      if (row.protocol === "torznab") return "标准 Torznab 地址，检索时会补 t=search&q=；API Key 走查询参数 apikey";
      if (row.protocol === "custom") return "URL 模板：{code} / {keyword} / {q} 等价；额外参数与字段映射在「高级设置」里";
      return "支持 {code} / {keyword} 占位符；不写占位符才默认追加 ?q=";
    }
    function apikeyPlaceholder(row) {
      if (row.protocol === "torznab") return "随查询参数 apikey 发送，不进日志";
      const header = str(row.authHeader).trim() || "X-API-Key";
      return `只随鉴权头 ${header} 发送，不进日志`;
    }
    function advancedSummary(row) {
      const parts = [];
      if (row.headers.length) parts.push(`请求头 ${row.headers.length}`);
      if (row.params.length) parts.push(`参数 ${row.params.length}`);
      const mapped = BT_SOURCE_MAPPING_KEYS.filter((key) => str(row.mapping[key]).trim()).length;
      if (mapped) parts.push(`映射 ${mapped} 项`);
      return parts.length ? `高级：${parts.join(" · ")}` : "";
    }
    const btError = computed(() => btSaveError.value || btLoadError.value);
    const btIssueMap = computed(() => {
      const map = {};
      for (const issue of btIssues.value) map[issue.uid] = issue;
      return map;
    });
    function nameError(uid) {
      return btIssueMap.value[uid]?.name || "";
    }
    function urlError(uid) {
      return btIssueMap.value[uid]?.url || "";
    }
    function advancedError(uid) {
      return btIssueMap.value[uid]?.advanced || "";
    }
    function dropIssue(uid) {
      if (!btIssues.value.some((issue) => issue.uid === uid)) return;
      btIssues.value = btIssues.value.filter((issue) => issue.uid !== uid);
    }
    function addBtSource$1() {
      btSaveError.value = "";
      addBtSource();
    }
    function removeBtSource$1(uid) {
      removeBtSource(uid);
      dropIssue(uid);
      const testing = { ...btTesting.value };
      delete testing[uid];
      btTesting.value = testing;
      const result = { ...btTest.value };
      delete result[uid];
      btTest.value = result;
    }
    function moveBtSource$1(uid, delta) {
      moveBtSource(uid, delta);
    }
    function patchBtSource$1(uid, patch) {
      patchBtSource(uid, patch);
      dropIssue(uid);
    }
    async function testBtSource(uid) {
      const client = props.api;
      const row = btSources.value.find((item) => item.uid === uid);
      if (!row || !client || typeof client.post !== "function") return;
      const { uid: _uid, ...source } = row;
      btTesting.value = { ...btTesting.value, [uid]: true };
      try {
        const payload = unwrap(
          await client.post("plugin/bt-sources/test", { source })
        ) || {};
        const detail = str(payload.message).trim();
        if (payload.ok) {
          btTest.value = {
            ...btTest.value,
            // 后端现在会给「有效可下载 N 条」与字段映射告警，直接用它的文案
            [uid]: {
              ok: true,
              text: detail || `连通正常 · ${str(payload.count)} 条 · ${str(payload.elapsedMs)} ms`
            }
          };
        } else {
          btTest.value = {
            ...btTest.value,
            [uid]: { ok: false, text: str(payload.message) || "测试失败" }
          };
        }
      } catch (err) {
        btTest.value = { ...btTest.value, [uid]: { ok: false, text: errorText(err) } };
      } finally {
        const next = { ...btTesting.value };
        delete next[uid];
        btTesting.value = next;
      }
    }
    const advOpen = ref(false);
    const advUid = ref("");
    const advDraft = ref(blankBtSource());
    const advError = ref("");
    const advTemplate = ref("");
    const advMappingOpen = ref(false);
    const advTemplateHint = computed(() => {
      const found = BT_SOURCE_TEMPLATES.find((item) => item.key === advTemplate.value);
      return found ? found.hint : "";
    });
    const advMappedCount = computed(
      () => BT_SOURCE_MAPPING_KEYS.filter((key) => str(advDraft.value.mapping[key]).trim()).length
    );
    const MAPPING_FIELDS = [
      { key: "listPath", label: "列表路径", hint: "如 data.items / result.rows（最多 6 层）" },
      { key: "title", label: "标题", hint: "如 title / name" },
      { key: "magnet", label: "磁力", hint: "如 magnet / magnet_url" },
      { key: "downloadUrl", label: "种子直链", hint: "如 download_url / files.0.url" },
      { key: "hash", label: "Info Hash", hint: "如 info_hash（40 位十六进制）" },
      { key: "size", label: "体积", hint: "如 size / file_size" },
      { key: "seeders", label: "做种", hint: "如 seeders / seed_count" },
      { key: "pubdate", label: "发布时间", hint: "如 published_at / pubdate" },
      { key: "pageUrl", label: "详情页", hint: "如 detail_url / page_url" }
    ];
    function cloneBtRow(row) {
      return {
        id: row.id,
        name: row.name,
        protocol: row.protocol,
        url: row.url,
        apikey: row.apikey,
        authHeader: row.authHeader,
        authPrefix: row.authPrefix,
        headers: row.headers.map((item) => ({ key: item.key, value: item.value })),
        params: row.params.map((item) => ({ key: item.key, value: item.value })),
        mapping: { ...row.mapping },
        enabled: row.enabled,
        priority: row.priority,
        verifySsl: row.verifySsl
      };
    }
    function openAdvanced(uid) {
      const row = btSources.value.find((item) => item.uid === uid);
      if (!row) return;
      advUid.value = uid;
      advDraft.value = cloneBtRow(row);
      advError.value = "";
      advTemplate.value = "";
      advMappingOpen.value = false;
      advOpen.value = true;
    }
    function addHeaderRow() {
      advDraft.value.headers.push({ key: "", value: "" });
    }
    function removeHeaderRow(index) {
      advDraft.value.headers.splice(index, 1);
    }
    function addParamRow() {
      advDraft.value.params.push({ key: "", value: "" });
    }
    function removeParamRow(index) {
      advDraft.value.params.splice(index, 1);
    }
    function fillTemplate() {
      if (!advTemplate.value) return;
      advDraft.value = applyBtSourceTemplate(advDraft.value, advTemplate.value);
      advError.value = "";
    }
    function applyAdvanced() {
      const row = advDraft.value;
      const url = str(row.url).trim();
      const templateIssue = btSourceTemplateIssue(url);
      if (!url) advError.value = "接口地址不能为空";
      else if (templateIssue) advError.value = templateIssue;
      else if (!btSourceUrlOk(url)) advError.value = "地址必须是 http:// 或 https:// 且有主机名";
      else advError.value = btAdvancedIssueText(row);
      if (advError.value) return;
      patchBtSource(advUid.value, {
        protocol: row.protocol,
        url,
        authHeader: str(row.authHeader).trim(),
        authPrefix: str(row.authPrefix),
        headers: normalizeBtPairs(row.headers),
        params: normalizeBtPairs(row.params),
        mapping: normalizeBtMapping(row.mapping),
        verifySsl: row.verifySsl
      });
      dropIssue(advUid.value);
      advOpen.value = false;
    }
    async function saveBtSources() {
      const client = props.api;
      if (!client || typeof client.post !== "function") {
        t.warning("宿主请求器不可用");
        return;
      }
      const issues = btSourceIssues();
      btIssues.value = issues;
      if (issues.length) {
        btSaveError.value = btIssuesText(issues);
        t.warning(btSaveError.value);
        return;
      }
      btSaving.value = true;
      btSaveError.value = "";
      try {
        const payload = unwrap(
          await client.post("plugin/bt-sources", { sources: btSourcesPayload() })
        ) || {};
        if (payload.success === false) {
          btSaveError.value = str(payload.message) || "保存失败";
          t.warning(btSaveError.value);
          return;
        }
        applyBtSources(payload.sources);
        btIssues.value = [];
        btTesting.value = {};
        btTest.value = {};
        t.success(str(payload.message) || "外部源已保存");
      } catch (err) {
        btSaveError.value = errorText(err);
        t.warning(`保存失败：${btSaveError.value}`);
      } finally {
        btSaving.value = false;
      }
    }
    onMounted(() => {
      void loadBtSources(props.api);
    });
    const pickOpen = ref(false);
    const pickQuery = ref("");
    const pickDraft = ref([]);
    const filteredOptions = computed(() => {
      const keyword = pickQuery.value.trim().toLowerCase();
      const list = props.options.filter((item) => item.name);
      if (!keyword) return list;
      return list.filter(
        (item) => `${item.name} ${item.adapter || ""} ${item.adapterLabel || ""}`.toLowerCase().includes(keyword)
      );
    });
    function openPick() {
      pickDraft.value = [...props.sites];
      pickQuery.value = "";
      pickOpen.value = true;
    }
    function pickToggle(name) {
      const index = pickDraft.value.indexOf(name);
      if (index >= 0) pickDraft.value.splice(index, 1);
      else pickDraft.value.push(name);
    }
    function pickAll() {
      const names = filteredOptions.value.map((item) => item.name);
      pickDraft.value = Array.from(/* @__PURE__ */ new Set([...pickDraft.value, ...names]));
    }
    function pickNone() {
      const names = new Set(filteredOptions.value.map((item) => item.name));
      pickDraft.value = pickDraft.value.filter((name) => !names.has(name));
    }
    function pickConfirm() {
      const order = new Map(props.options.map((item, index) => [item.name, index]));
      emit("update:sites", [...pickDraft.value].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)));
      pickOpen.value = false;
    }
    const prefOpen = ref(false);
    const prefDraft = ref([]);
    const prefCandidates = computed(
      () => props.options.filter((item) => item.name && !prefDraft.value.includes(item.name))
    );
    function openPref() {
      prefDraft.value = [...props.prefSites];
      prefOpen.value = true;
    }
    function prefAdd(name) {
      if (!prefDraft.value.includes(name)) prefDraft.value.push(name);
    }
    function prefRemove(index) {
      prefDraft.value.splice(index, 1);
    }
    function prefMove(index, delta) {
      const target = index + delta;
      if (target < 0 || target >= prefDraft.value.length) return;
      const next = [...prefDraft.value];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      prefDraft.value = next;
    }
    function prefConfirm() {
      emit("update:prefSites", [...prefDraft.value]);
      prefOpen.value = false;
    }
    return (_ctx, _cache) => {
      const _component_v_icon = _resolveComponent("v-icon");
      const _component_v_card_title = _resolveComponent("v-card-title");
      const _component_v_card_item = _resolveComponent("v-card-item");
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_alert = _resolveComponent("v-alert");
      const _component_v_card_text = _resolveComponent("v-card-text");
      const _component_v_card = _resolveComponent("v-card");
      const _component_v_card_subtitle = _resolveComponent("v-card-subtitle");
      const _component_v_switch = _resolveComponent("v-switch");
      const _component_v_text_field = _resolveComponent("v-text-field");
      const _component_v_select = _resolveComponent("v-select");
      const _component_v_chip = _resolveComponent("v-chip");
      const _component_v_spacer = _resolveComponent("v-spacer");
      const _component_v_divider = _resolveComponent("v-divider");
      const _component_v_combobox = _resolveComponent("v-combobox");
      const _component_v_card_actions = _resolveComponent("v-card-actions");
      const _component_v_dialog = _resolveComponent("v-dialog");
      const _component_v_checkbox = _resolveComponent("v-checkbox");
      const _component_v_list_item_title = _resolveComponent("v-list-item-title");
      const _component_v_list_item = _resolveComponent("v-list-item");
      const _component_v_list = _resolveComponent("v-list");
      return _openBlock(), _createElementBlock(_Fragment, null, [
        _createVNode(_component_v_card, {
          variant: "tonal",
          class: "avh-panel"
        }, {
          default: _withCtx(() => [
            _createVNode(_component_v_card_item, null, {
              prepend: _withCtx(() => [
                _createVNode(_component_v_icon, {
                  icon: "mdi-web",
                  color: "primary"
                })
              ]),
              default: _withCtx(() => [
                _createVNode(_component_v_card_title, null, {
                  default: _withCtx(() => _cache[13] || (_cache[13] = [
                    _createTextVNode("搜索站点")
                  ])),
                  _: 1
                })
              ]),
              _: 1
            }),
            _createVNode(_component_v_card_text, null, {
              default: _withCtx(() => [
                _createElementVNode("div", _hoisted_1, [
                  _createElementVNode("div", _hoisted_2, [
                    _cache[14] || (_cache[14] = _createElementVNode("div", { class: "text-caption text-medium-emphasis mb-1" }, "当前搜索范围", -1)),
                    _createElementVNode("div", _hoisted_3, _toDisplayString(scopeText.value), 1),
                    _cache[15] || (_cache[15] = _createElementVNode("div", { class: "text-caption text-medium-emphasis mt-3 mb-1" }, "优先站点", -1)),
                    _createElementVNode("div", _hoisted_4, _toDisplayString(prefText.value), 1)
                  ]),
                  _createElementVNode("div", _hoisted_5, [
                    _createVNode(_component_v_btn, {
                      color: "primary",
                      variant: "tonal",
                      "prepend-icon": "mdi-checkbox-multiple-marked-outline",
                      class: "mb-2",
                      onClick: openPick
                    }, {
                      default: _withCtx(() => _cache[16] || (_cache[16] = [
                        _createTextVNode("选择站点")
                      ])),
                      _: 1
                    }),
                    _createVNode(_component_v_btn, {
                      color: "primary",
                      variant: "tonal",
                      "prepend-icon": "mdi-sort",
                      onClick: openPref
                    }, {
                      default: _withCtx(() => _cache[17] || (_cache[17] = [
                        _createTextVNode("优先站点")
                      ])),
                      _: 1
                    })
                  ])
                ]),
                _ctx.loaded && !_ctx.options.length ? (_openBlock(), _createBlock(_component_v_alert, {
                  key: 0,
                  type: "warning",
                  variant: "tonal",
                  density: "compact",
                  class: "mt-3 text-caption"
                }, {
                  default: _withCtx(() => _cache[18] || (_cache[18] = [
                    _createTextVNode("没有读到任何站点（MoviePilot 站点目录为空或读取失败），下面两个按钮打开也没有内容可选。")
                  ])),
                  _: 1
                })) : _createCommentVNode("", true)
              ]),
              _: 1
            })
          ]),
          _: 1
        }),
        _createVNode(_component_v_card, {
          variant: "tonal",
          class: "avh-panel"
        }, {
          default: _withCtx(() => [
            _createVNode(_component_v_card_item, null, {
              prepend: _withCtx(() => [
                _createVNode(_component_v_icon, {
                  icon: "mdi-radar",
                  color: "primary"
                })
              ]),
              default: _withCtx(() => [
                _createVNode(_component_v_card_title, null, {
                  default: _withCtx(() => _cache[19] || (_cache[19] = [
                    _createTextVNode("外部 BT / 资源库接口")
                  ])),
                  _: 1
                }),
                _createVNode(_component_v_card_subtitle, { class: "text-caption" }, {
                  default: _withCtx(() => _cache[20] || (_cache[20] = [
                    _createTextVNode(" 支持 JSON API / Torznab / 自定义 REST（v1.1.8）；请求头、查询参数与字段映射在「高级设置」里，本组配置单独保存。 ")
                  ])),
                  _: 1
                })
              ]),
              _: 1
            }),
            _createVNode(_component_v_card_text, null, {
              default: _withCtx(() => [
                _unref(btLoading) ? (_openBlock(), _createElementBlock("div", _hoisted_6, "正在读取…")) : _createCommentVNode("", true),
                (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(_unref(btSources), (row, index) => {
                  return _openBlock(), _createElementBlock("div", {
                    key: row.uid,
                    class: "avh-bt"
                  }, [
                    _createElementVNode("div", _hoisted_7, [
                      _createVNode(_component_v_switch, {
                        "model-value": row.enabled,
                        color: "primary",
                        density: "compact",
                        "hide-details": "",
                        inset: "",
                        class: "avh-bt__switch",
                        "onUpdate:modelValue": (value) => patchBtSource$1(row.uid, { enabled: value === true })
                      }, null, 8, ["model-value", "onUpdate:modelValue"]),
                      _createVNode(_component_v_text_field, {
                        "model-value": row.name,
                        label: "名称",
                        placeholder: "如 Jackett",
                        variant: "outlined",
                        density: "compact",
                        error: !!nameError(row.uid),
                        "error-messages": nameError(row.uid) ? [nameError(row.uid)] : [],
                        class: "avh-bt__name",
                        "onUpdate:modelValue": (value) => patchBtSource$1(row.uid, { name: value ?? "" })
                      }, null, 8, ["model-value", "error", "error-messages", "onUpdate:modelValue"]),
                      _createVNode(_component_v_select, {
                        "model-value": row.protocol,
                        items: PROTOCOL_ITEMS,
                        label: "协议",
                        variant: "outlined",
                        density: "compact",
                        "hide-details": "",
                        class: "avh-bt__proto",
                        "onUpdate:modelValue": (value) => patchBtSource$1(row.uid, { protocol: value || "json" })
                      }, null, 8, ["model-value", "onUpdate:modelValue"]),
                      _createVNode(_component_v_text_field, {
                        "model-value": String(row.priority),
                        type: "number",
                        min: "1",
                        label: "优先级",
                        variant: "outlined",
                        density: "compact",
                        "hide-details": "",
                        class: "avh-bt__prio",
                        "onUpdate:modelValue": (value) => patchBtSource$1(row.uid, { priority: Number(value) || index + 1 })
                      }, null, 8, ["model-value", "onUpdate:modelValue"]),
                      _createVNode(_component_v_btn, {
                        icon: "mdi-arrow-up",
                        size: "small",
                        variant: "text",
                        title: "上移",
                        "aria-label": "上移",
                        disabled: index === 0,
                        onClick: ($event) => moveBtSource$1(row.uid, -1)
                      }, null, 8, ["disabled", "onClick"]),
                      _createVNode(_component_v_btn, {
                        icon: "mdi-arrow-down",
                        size: "small",
                        variant: "text",
                        title: "下移",
                        "aria-label": "下移",
                        disabled: index === _unref(btSources).length - 1,
                        onClick: ($event) => moveBtSource$1(row.uid, 1)
                      }, null, 8, ["disabled", "onClick"]),
                      _createVNode(_component_v_btn, {
                        icon: "mdi-tune-variant",
                        size: "small",
                        variant: "text",
                        title: "高级设置",
                        "aria-label": "高级设置",
                        onClick: ($event) => openAdvanced(row.uid)
                      }, null, 8, ["onClick"]),
                      _createVNode(_component_v_btn, {
                        size: "small",
                        variant: "tonal",
                        "prepend-icon": "mdi-lan-connect",
                        loading: !!btTesting.value[row.uid],
                        onClick: ($event) => testBtSource(row.uid)
                      }, {
                        default: _withCtx(() => _cache[21] || (_cache[21] = [
                          _createTextVNode("测试连通")
                        ])),
                        _: 2
                      }, 1032, ["loading", "onClick"]),
                      _createVNode(_component_v_btn, {
                        icon: "mdi-delete",
                        size: "small",
                        variant: "text",
                        title: "删除",
                        "aria-label": "删除",
                        onClick: ($event) => removeBtSource$1(row.uid)
                      }, null, 8, ["onClick"])
                    ]),
                    advancedError(row.uid) ? (_openBlock(), _createElementBlock("div", _hoisted_8, _toDisplayString(advancedError(row.uid)), 1)) : _createCommentVNode("", true),
                    advancedSummary(row) || !row.verifySsl ? (_openBlock(), _createElementBlock("div", _hoisted_9, [
                      advancedSummary(row) ? (_openBlock(), _createBlock(_component_v_chip, {
                        key: 0,
                        size: "x-small",
                        variant: "tonal",
                        "prepend-icon": "mdi-tune-variant"
                      }, {
                        default: _withCtx(() => [
                          _createTextVNode(_toDisplayString(advancedSummary(row)), 1)
                        ]),
                        _: 2
                      }, 1024)) : _createCommentVNode("", true),
                      !row.verifySsl ? (_openBlock(), _createBlock(_component_v_chip, {
                        key: 1,
                        size: "x-small",
                        variant: "tonal",
                        color: "warning",
                        "prepend-icon": "mdi-shield-off-outline"
                      }, {
                        default: _withCtx(() => _cache[22] || (_cache[22] = [
                          _createTextVNode("不校验证书")
                        ])),
                        _: 1
                      })) : _createCommentVNode("", true)
                    ])) : _createCommentVNode("", true),
                    _createElementVNode("div", _hoisted_10, [
                      _createVNode(_component_v_text_field, {
                        "model-value": row.url,
                        label: "接口地址",
                        placeholder: "https://bt-api.example.test/search 或 Torznab 地址",
                        variant: "outlined",
                        density: "compact",
                        error: !!urlError(row.uid),
                        "error-messages": urlError(row.uid) ? [urlError(row.uid)] : [],
                        hint: urlHint(row),
                        "persistent-hint": "",
                        "onUpdate:modelValue": (value) => patchBtSource$1(row.uid, { url: value ?? "" })
                      }, null, 8, ["model-value", "error", "error-messages", "hint", "onUpdate:modelValue"]),
                      _createVNode(_component_v_text_field, {
                        "model-value": row.apikey,
                        type: "password",
                        label: "API Key（可选）",
                        placeholder: apikeyPlaceholder(row),
                        variant: "outlined",
                        density: "compact",
                        "hide-details": "",
                        "onUpdate:modelValue": (value) => patchBtSource$1(row.uid, { apikey: value ?? "" })
                      }, null, 8, ["model-value", "placeholder", "onUpdate:modelValue"])
                    ]),
                    btTest.value[row.uid] ? (_openBlock(), _createElementBlock("div", _hoisted_11, [
                      _createElementVNode("span", {
                        class: _normalizeClass(btTest.value[row.uid].ok ? "text-success" : "text-warning")
                      }, _toDisplayString(btTest.value[row.uid].text), 3)
                    ])) : _createCommentVNode("", true)
                  ]);
                }), 128)),
                !_unref(btSources).length && !_unref(btLoading) ? (_openBlock(), _createElementBlock("div", _hoisted_12, " 还没有配置外部源。未配置时搜种行为与以前完全一致（不会发出任何外部请求）。 ")) : _createCommentVNode("", true),
                btError.value ? (_openBlock(), _createElementBlock("div", _hoisted_13, _toDisplayString(btError.value), 1)) : _createCommentVNode("", true),
                _createElementVNode("div", _hoisted_14, [
                  _createVNode(_component_v_btn, {
                    variant: "tonal",
                    "prepend-icon": "mdi-plus",
                    onClick: addBtSource$1
                  }, {
                    default: _withCtx(() => _cache[23] || (_cache[23] = [
                      _createTextVNode("添加源")
                    ])),
                    _: 1
                  }),
                  _createVNode(_component_v_spacer),
                  _createVNode(_component_v_btn, {
                    color: "primary",
                    variant: "flat",
                    "prepend-icon": "mdi-content-save",
                    loading: btSaving.value,
                    disabled: !_unref(btDirty),
                    onClick: saveBtSources
                  }, {
                    default: _withCtx(() => _cache[24] || (_cache[24] = [
                      _createTextVNode("保存外部源")
                    ])),
                    _: 1
                  }, 8, ["loading", "disabled"])
                ])
              ]),
              _: 1
            })
          ]),
          _: 1
        }),
        _createVNode(_component_v_dialog, {
          modelValue: advOpen.value,
          "onUpdate:modelValue": _cache[7] || (_cache[7] = ($event) => advOpen.value = $event),
          "max-width": "880",
          scrollable: "",
          attach: "body"
        }, {
          default: _withCtx(() => [
            _createVNode(_component_v_card, null, {
              default: _withCtx(() => [
                _createVNode(_component_v_card_title, { class: "d-flex align-center" }, {
                  default: _withCtx(() => [
                    _createVNode(_component_v_icon, {
                      icon: "mdi-tune-variant",
                      color: "primary",
                      class: "me-2"
                    }),
                    _cache[25] || (_cache[25] = _createTextVNode(" 高级设置 ")),
                    _createElementVNode("span", _hoisted_15, _toDisplayString(advDraft.value.name || "外部源"), 1)
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_subtitle, { class: "text-caption" }, {
                  default: _withCtx(() => _cache[26] || (_cache[26] = [
                    _createTextVNode(" 全部可选：留空就走自动识别。占位符 {code} / {keyword} / {q} 等价，只允许出现在路径与查询参数里。 ")
                  ])),
                  _: 1
                }),
                _createVNode(_component_v_card_text, null, {
                  default: _withCtx(() => [
                    _createElementVNode("div", _hoisted_16, [
                      _createVNode(_component_v_select, {
                        modelValue: advTemplate.value,
                        "onUpdate:modelValue": _cache[0] || (_cache[0] = ($event) => advTemplate.value = $event),
                        items: _unref(TEMPLATE_ITEMS),
                        label: "填入常见模板",
                        variant: "outlined",
                        density: "compact",
                        "hide-details": "",
                        class: "avh-adv__select"
                      }, null, 8, ["modelValue", "items"]),
                      _createVNode(_component_v_btn, {
                        variant: "tonal",
                        disabled: !advTemplate.value,
                        onClick: fillTemplate
                      }, {
                        default: _withCtx(() => _cache[27] || (_cache[27] = [
                          _createTextVNode("填入")
                        ])),
                        _: 1
                      }, 8, ["disabled"])
                    ]),
                    advTemplateHint.value ? (_openBlock(), _createBlock(_component_v_alert, {
                      key: 0,
                      type: "info",
                      variant: "tonal",
                      density: "compact",
                      class: "text-caption mt-2"
                    }, {
                      default: _withCtx(() => [
                        _createTextVNode(_toDisplayString(advTemplateHint.value), 1)
                      ]),
                      _: 1
                    })) : _createCommentVNode("", true),
                    _createElementVNode("div", _hoisted_17, [
                      _createElementVNode("div", null, " 协议：" + _toDisplayString(advDraft.value.protocol === "custom" ? "自定义 REST" : advDraft.value.protocol === "torznab" ? "Torznab" : "JSON API"), 1)
                    ]),
                    _createVNode(_component_v_text_field, {
                      modelValue: advDraft.value.url,
                      "onUpdate:modelValue": _cache[1] || (_cache[1] = ($event) => advDraft.value.url = $event),
                      label: "接口地址（支持 {code} / {keyword} 占位符）",
                      placeholder: "https://HOST/api/search?keyword={code}",
                      variant: "outlined",
                      density: "compact",
                      "persistent-hint": "",
                      hint: "占位符只许出现在路径与查询参数里，不能进主机名 / 端口 / 用户信息"
                    }, null, 8, ["modelValue"]),
                    _createVNode(_component_v_divider, { class: "my-3" }),
                    _cache[33] || (_cache[33] = _createElementVNode("div", { class: "text-subtitle-2 mb-1" }, "鉴权", -1)),
                    _createElementVNode("div", _hoisted_18, [
                      _createVNode(_component_v_combobox, {
                        modelValue: advDraft.value.authHeader,
                        "onUpdate:modelValue": _cache[2] || (_cache[2] = ($event) => advDraft.value.authHeader = $event),
                        items: AUTH_HEADER_CHOICES,
                        label: "API Key 写进哪个头",
                        placeholder: "留空 = X-API-Key",
                        variant: "outlined",
                        density: "compact",
                        "persistent-hint": "",
                        hint: "只写这一个头；填 Authorization 时默认带 Bearer 前缀"
                      }, null, 8, ["modelValue"]),
                      _createVNode(_component_v_text_field, {
                        modelValue: advDraft.value.authPrefix,
                        "onUpdate:modelValue": _cache[3] || (_cache[3] = ($event) => advDraft.value.authPrefix = $event),
                        label: "鉴权头前缀（可选）",
                        placeholder: "如 Bearer 或 Token",
                        variant: "outlined",
                        density: "compact",
                        "hide-details": ""
                      }, null, 8, ["modelValue"])
                    ]),
                    _createElementVNode("div", _hoisted_19, [
                      _createElementVNode("div", _hoisted_20, [
                        _createElementVNode("span", _hoisted_21, "请求头（" + _toDisplayString(advDraft.value.headers.length) + "）", 1),
                        _createVNode(_component_v_btn, {
                          size: "small",
                          variant: "text",
                          "prepend-icon": "mdi-plus",
                          onClick: addHeaderRow
                        }, {
                          default: _withCtx(() => _cache[28] || (_cache[28] = [
                            _createTextVNode("添加")
                          ])),
                          _: 1
                        })
                      ]),
                      (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(advDraft.value.headers, (item, index) => {
                        return _openBlock(), _createElementBlock("div", {
                          key: `h-${index}`,
                          class: "avh-adv__kv"
                        }, [
                          _createVNode(_component_v_text_field, {
                            modelValue: item.key,
                            "onUpdate:modelValue": ($event) => item.key = $event,
                            label: "名称",
                            placeholder: "X-Custom",
                            variant: "outlined",
                            density: "compact",
                            "hide-details": ""
                          }, null, 8, ["modelValue", "onUpdate:modelValue"]),
                          _createVNode(_component_v_text_field, {
                            modelValue: item.value,
                            "onUpdate:modelValue": ($event) => item.value = $event,
                            label: "值",
                            placeholder: "值（日志里一律 ***）",
                            variant: "outlined",
                            density: "compact",
                            "hide-details": ""
                          }, null, 8, ["modelValue", "onUpdate:modelValue"]),
                          _createVNode(_component_v_btn, {
                            icon: "mdi-delete",
                            size: "small",
                            variant: "text",
                            title: "删除请求头",
                            "aria-label": "删除请求头",
                            onClick: ($event) => removeHeaderRow(index)
                          }, null, 8, ["onClick"])
                        ]);
                      }), 128)),
                      _cache[29] || (_cache[29] = _createElementVNode("div", { class: "text-caption text-medium-emphasis" }, " 名称只能含字母、数字与连字符；不能覆盖 Host / Content-Length 等危险头，值里不能有换行。 ", -1))
                    ]),
                    _createElementVNode("div", _hoisted_22, [
                      _createElementVNode("div", _hoisted_23, [
                        _createElementVNode("span", _hoisted_24, "查询参数（" + _toDisplayString(advDraft.value.params.length) + "）", 1),
                        _createVNode(_component_v_btn, {
                          size: "small",
                          variant: "text",
                          "prepend-icon": "mdi-plus",
                          onClick: addParamRow
                        }, {
                          default: _withCtx(() => _cache[30] || (_cache[30] = [
                            _createTextVNode("添加")
                          ])),
                          _: 1
                        })
                      ]),
                      (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(advDraft.value.params, (item, index) => {
                        return _openBlock(), _createElementBlock("div", {
                          key: `p-${index}`,
                          class: "avh-adv__kv"
                        }, [
                          _createVNode(_component_v_text_field, {
                            modelValue: item.key,
                            "onUpdate:modelValue": ($event) => item.key = $event,
                            label: "名称",
                            placeholder: "num",
                            variant: "outlined",
                            density: "compact",
                            "hide-details": ""
                          }, null, 8, ["modelValue", "onUpdate:modelValue"]),
                          _createVNode(_component_v_text_field, {
                            modelValue: item.value,
                            "onUpdate:modelValue": ($event) => item.value = $event,
                            label: "值",
                            placeholder: "20 或 {code}",
                            variant: "outlined",
                            density: "compact",
                            "hide-details": ""
                          }, null, 8, ["modelValue", "onUpdate:modelValue"]),
                          _createVNode(_component_v_btn, {
                            icon: "mdi-delete",
                            size: "small",
                            variant: "text",
                            title: "删除查询参数",
                            "aria-label": "删除查询参数",
                            onClick: ($event) => removeParamRow(index)
                          }, null, 8, ["onClick"])
                        ]);
                      }), 128)),
                      _cache[31] || (_cache[31] = _createElementVNode("div", { class: "text-caption text-medium-emphasis" }, " 值可以写占位符，统一走 urlencode；主列表地址里写过的参数不用重复填。 ", -1))
                    ]),
                    _createElementVNode("div", _hoisted_25, [
                      _createVNode(_component_v_switch, {
                        modelValue: advDraft.value.verifySsl,
                        "onUpdate:modelValue": _cache[4] || (_cache[4] = ($event) => advDraft.value.verifySsl = $event),
                        color: "primary",
                        density: "compact",
                        "hide-details": "",
                        label: "校验 HTTPS 证书（只有自签证书的内网源才需要关）"
                      }, null, 8, ["modelValue"])
                    ]),
                    _createElementVNode("div", _hoisted_26, [
                      _createElementVNode("div", _hoisted_27, [
                        _createElementVNode("span", _hoisted_28, "字段映射（" + _toDisplayString(advMappedCount.value) + " 项，全部可选）", 1),
                        _createVNode(_component_v_btn, {
                          size: "small",
                          variant: "text",
                          "prepend-icon": advMappingOpen.value ? "mdi-chevron-up" : "mdi-chevron-down",
                          onClick: _cache[5] || (_cache[5] = ($event) => advMappingOpen.value = !advMappingOpen.value)
                        }, {
                          default: _withCtx(() => [
                            _createTextVNode(_toDisplayString(advMappingOpen.value ? "收起" : "展开"), 1)
                          ]),
                          _: 1
                        }, 8, ["prepend-icon"])
                      ]),
                      advMappingOpen.value ? (_openBlock(), _createElementBlock("div", _hoisted_29, [
                        (_openBlock(), _createElementBlock(_Fragment, null, _renderList(MAPPING_FIELDS, (field) => {
                          return _createVNode(_component_v_text_field, {
                            key: field.key,
                            modelValue: advDraft.value.mapping[field.key],
                            "onUpdate:modelValue": ($event) => advDraft.value.mapping[field.key] = $event,
                            label: field.label,
                            placeholder: field.hint,
                            variant: "outlined",
                            density: "compact",
                            "hide-details": ""
                          }, null, 8, ["modelValue", "onUpdate:modelValue", "label", "placeholder"]);
                        }), 64))
                      ])) : _createCommentVNode("", true),
                      _cache[32] || (_cache[32] = _createElementVNode("div", { class: "text-caption text-medium-emphasis" }, " 留空的字段走自动识别（title / name、magnet、download_url 等）；路径只认纯键名与数组下标，最多 6 层。 ", -1))
                    ]),
                    advError.value ? (_openBlock(), _createElementBlock("div", _hoisted_30, _toDisplayString(advError.value), 1)) : _createCommentVNode("", true)
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_actions, null, {
                  default: _withCtx(() => [
                    _createVNode(_component_v_spacer),
                    _createVNode(_component_v_btn, {
                      variant: "text",
                      onClick: _cache[6] || (_cache[6] = ($event) => advOpen.value = false)
                    }, {
                      default: _withCtx(() => _cache[34] || (_cache[34] = [
                        _createTextVNode("取消")
                      ])),
                      _: 1
                    }),
                    _createVNode(_component_v_btn, {
                      color: "primary",
                      variant: "flat",
                      onClick: applyAdvanced
                    }, {
                      default: _withCtx(() => _cache[35] || (_cache[35] = [
                        _createTextVNode("应用")
                      ])),
                      _: 1
                    })
                  ]),
                  _: 1
                })
              ]),
              _: 1
            })
          ]),
          _: 1
        }, 8, ["modelValue"]),
        _createVNode(_component_v_dialog, {
          modelValue: pickOpen.value,
          "onUpdate:modelValue": _cache[10] || (_cache[10] = ($event) => pickOpen.value = $event),
          "max-width": "640",
          scrollable: "",
          attach: "body"
        }, {
          default: _withCtx(() => [
            _createVNode(_component_v_card, null, {
              default: _withCtx(() => [
                _createVNode(_component_v_card_title, { class: "d-flex align-center" }, {
                  default: _withCtx(() => [
                    _createVNode(_component_v_icon, {
                      icon: "mdi-checkbox-multiple-marked-outline",
                      color: "primary",
                      class: "me-2"
                    }),
                    _cache[36] || (_cache[36] = _createTextVNode(" 选择站点 "))
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_subtitle, null, {
                  default: _withCtx(() => [
                    _createTextVNode("不勾任何站点 = 搜索全部已配置站点（" + _toDisplayString(props.options.length) + " 个）", 1)
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_text, null, {
                  default: _withCtx(() => [
                    _createVNode(_component_v_text_field, {
                      modelValue: pickQuery.value,
                      "onUpdate:modelValue": _cache[8] || (_cache[8] = ($event) => pickQuery.value = $event),
                      label: "按名字筛选",
                      "prepend-inner-icon": "mdi-magnify",
                      variant: "outlined",
                      density: "compact",
                      clearable: "",
                      "hide-details": "",
                      class: "mb-3"
                    }, null, 8, ["modelValue"]),
                    _createElementVNode("div", _hoisted_31, [
                      _createVNode(_component_v_btn, {
                        size: "small",
                        variant: "text",
                        onClick: pickAll
                      }, {
                        default: _withCtx(() => _cache[37] || (_cache[37] = [
                          _createTextVNode("全选（当前筛选）")
                        ])),
                        _: 1
                      }),
                      _createVNode(_component_v_btn, {
                        size: "small",
                        variant: "text",
                        onClick: pickNone
                      }, {
                        default: _withCtx(() => _cache[38] || (_cache[38] = [
                          _createTextVNode("全不选（当前筛选）")
                        ])),
                        _: 1
                      }),
                      _createVNode(_component_v_spacer),
                      _createElementVNode("span", _hoisted_32, "已选 " + _toDisplayString(pickDraft.value.length), 1)
                    ]),
                    _createVNode(_component_v_divider, { class: "mb-1" }),
                    _createElementVNode("div", _hoisted_33, [
                      (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(filteredOptions.value, (item) => {
                        return _openBlock(), _createBlock(_component_v_checkbox, {
                          key: item.name,
                          "model-value": pickDraft.value.includes(item.name),
                          label: item.name,
                          density: "compact",
                          "hide-details": "",
                          color: "primary",
                          "onUpdate:modelValue": () => pickToggle(item.name)
                        }, {
                          append: _withCtx(() => [
                            _createElementVNode("span", _hoisted_34, _toDisplayString(item.adapterLabel || item.adapter || ""), 1)
                          ]),
                          _: 2
                        }, 1032, ["model-value", "label", "onUpdate:modelValue"]);
                      }), 128)),
                      !filteredOptions.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_35, " 没有匹配的站点。 ")) : _createCommentVNode("", true)
                    ])
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_actions, null, {
                  default: _withCtx(() => [
                    _createVNode(_component_v_spacer),
                    _createVNode(_component_v_btn, {
                      variant: "text",
                      onClick: _cache[9] || (_cache[9] = ($event) => pickOpen.value = false)
                    }, {
                      default: _withCtx(() => _cache[39] || (_cache[39] = [
                        _createTextVNode("取消")
                      ])),
                      _: 1
                    }),
                    _createVNode(_component_v_btn, {
                      color: "primary",
                      variant: "flat",
                      onClick: pickConfirm
                    }, {
                      default: _withCtx(() => _cache[40] || (_cache[40] = [
                        _createTextVNode("确定")
                      ])),
                      _: 1
                    })
                  ]),
                  _: 1
                })
              ]),
              _: 1
            })
          ]),
          _: 1
        }, 8, ["modelValue"]),
        _createVNode(_component_v_dialog, {
          modelValue: prefOpen.value,
          "onUpdate:modelValue": _cache[12] || (_cache[12] = ($event) => prefOpen.value = $event),
          "max-width": "640",
          scrollable: "",
          attach: "body"
        }, {
          default: _withCtx(() => [
            _createVNode(_component_v_card, null, {
              default: _withCtx(() => [
                _createVNode(_component_v_card_title, { class: "d-flex align-center" }, {
                  default: _withCtx(() => [
                    _createVNode(_component_v_icon, {
                      icon: "mdi-sort",
                      color: "primary",
                      class: "me-2"
                    }),
                    _cache[41] || (_cache[41] = _createTextVNode(" 优先站点 "))
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_subtitle, null, {
                  default: _withCtx(() => _cache[42] || (_cache[42] = [
                    _createTextVNode("先搜这些站，命中即停 —— 顺序就是搜索顺序")
                  ])),
                  _: 1
                }),
                _createVNode(_component_v_card_text, null, {
                  default: _withCtx(() => [
                    _createElementVNode("div", _hoisted_36, "优先顺序（" + _toDisplayString(prefDraft.value.length) + "）", 1),
                    _createVNode(_component_v_list, {
                      density: "compact",
                      class: "avh-list mb-3"
                    }, {
                      default: _withCtx(() => [
                        (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(prefDraft.value, (name, index) => {
                          return _openBlock(), _createBlock(_component_v_list_item, {
                            key: `${name}:${index}`
                          }, {
                            prepend: _withCtx(() => [
                              _createElementVNode("span", _hoisted_37, _toDisplayString(index + 1), 1)
                            ]),
                            append: _withCtx(() => [
                              _createVNode(_component_v_btn, {
                                icon: "mdi-arrow-up",
                                size: "x-small",
                                variant: "text",
                                disabled: index === 0,
                                onClick: ($event) => prefMove(index, -1)
                              }, null, 8, ["disabled", "onClick"]),
                              _createVNode(_component_v_btn, {
                                icon: "mdi-arrow-down",
                                size: "x-small",
                                variant: "text",
                                disabled: index === prefDraft.value.length - 1,
                                onClick: ($event) => prefMove(index, 1)
                              }, null, 8, ["disabled", "onClick"]),
                              _createVNode(_component_v_btn, {
                                icon: "mdi-close",
                                size: "x-small",
                                variant: "text",
                                onClick: ($event) => prefRemove(index)
                              }, null, 8, ["onClick"])
                            ]),
                            default: _withCtx(() => [
                              _createVNode(_component_v_list_item_title, null, {
                                default: _withCtx(() => [
                                  _createTextVNode(_toDisplayString(name), 1)
                                ]),
                                _: 2
                              }, 1024)
                            ]),
                            _: 2
                          }, 1024);
                        }), 128)),
                        !prefDraft.value.length ? (_openBlock(), _createBlock(_component_v_list_item, { key: 0 }, {
                          default: _withCtx(() => [
                            _createVNode(_component_v_list_item_title, { class: "text-caption text-medium-emphasis" }, {
                              default: _withCtx(() => _cache[43] || (_cache[43] = [
                                _createTextVNode(" 还没有优先站点：按下面的候选加进来。 ")
                              ])),
                              _: 1
                            })
                          ]),
                          _: 1
                        })) : _createCommentVNode("", true)
                      ]),
                      _: 1
                    }),
                    _createVNode(_component_v_divider, { class: "mb-2" }),
                    _cache[44] || (_cache[44] = _createElementVNode("div", { class: "text-caption text-medium-emphasis mb-1" }, "候选站点（点击加入优先顺序）", -1)),
                    _createElementVNode("div", _hoisted_38, [
                      (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(prefCandidates.value, (item) => {
                        return _openBlock(), _createBlock(_component_v_chip, {
                          key: item.name,
                          size: "small",
                          variant: "tonal",
                          "prepend-icon": "mdi-plus",
                          onClick: ($event) => prefAdd(item.name)
                        }, {
                          default: _withCtx(() => [
                            _createTextVNode(_toDisplayString(item.name), 1)
                          ]),
                          _: 2
                        }, 1032, ["onClick"]);
                      }), 128)),
                      !prefCandidates.value.length ? (_openBlock(), _createElementBlock("span", _hoisted_39, " 全部站点都已在优先列表里。 ")) : _createCommentVNode("", true)
                    ])
                  ]),
                  _: 1
                }),
                _createVNode(_component_v_card_actions, null, {
                  default: _withCtx(() => [
                    _createVNode(_component_v_spacer),
                    _createVNode(_component_v_btn, {
                      variant: "text",
                      onClick: _cache[11] || (_cache[11] = ($event) => prefOpen.value = false)
                    }, {
                      default: _withCtx(() => _cache[45] || (_cache[45] = [
                        _createTextVNode("取消")
                      ])),
                      _: 1
                    }),
                    _createVNode(_component_v_btn, {
                      color: "primary",
                      variant: "flat",
                      onClick: prefConfirm
                    }, {
                      default: _withCtx(() => _cache[46] || (_cache[46] = [
                        _createTextVNode("确定")
                      ])),
                      _: 1
                    })
                  ]),
                  _: 1
                })
              ]),
              _: 1
            })
          ]),
          _: 1
        }, 8, ["modelValue"])
      ], 64);
    };
  }
});

const SitesPanel = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-94421ce2"]]);

export { SitesPanel as default };
