import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { E as EmptyState } from './EmptyState-Bjwtkp8F.js';
import { E as ErrorState } from './ErrorState-BgZeG7NP.js';
import { T as Thumb } from './Thumb-DdV57qYO.js';
import { f as filledThumbs, a as queueThumb } from './common-C2AaNZCh.js';
import { e as enterWithoutComposition } from './ime-SA9N_lJM.js';
import { M as MOVIE_SEARCH_PLACEHOLDER } from './movieSiteSearch-DnlSHcPG.js';
import { l as loadSubtitleOptions, r as refreshSubtitleScope } from './subtitleOptions-D1JIoFfZ.js';
import { e as errorText, a as usePluginApi, u as unwrap, b as apiMessage } from './usePluginApi-BrvGqySZ.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

function formatSubtitleUploadTime(value) {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.\d{1,6})?(Z|[+-]\d{2}:\d{2})?$/.exec(value);
  if (!match) return "";
  const [, day, time, offset] = match;
  if (!offset) return `${day} ${time}`;
  const date = /* @__PURE__ */ new Date(`${day}T${time}${offset}`);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part) => String(part).padStart(2, "0");
  const localDay = `${String(date.getFullYear()).padStart(4, "0")}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const localTime = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  return `${localDay} ${localTime}`;
}

const {defineComponent:_defineComponent} = await importShared('vue');

const {unref:_unref,resolveComponent:_resolveComponent,withKeys:_withKeys,createVNode:_createVNode,createTextVNode:_createTextVNode,withCtx:_withCtx,createElementVNode:_createElementVNode,renderList:_renderList,Fragment:_Fragment,openBlock:_openBlock,createElementBlock:_createElementBlock,createBlock:_createBlock,createCommentVNode:_createCommentVNode,toDisplayString:_toDisplayString,withModifiers:_withModifiers,normalizeClass:_normalizeClass} = await importShared('vue');

const _hoisted_1 = { class: "avh-subtitle-search" };
const _hoisted_2 = { class: "avh-subtitle-search__toolbar" };
const _hoisted_3 = {
  key: 0,
  class: "avh-subtitle-search__filters"
};
const _hoisted_4 = {
  key: 0,
  class: "avh-subtitle-search__sites",
  role: "group",
  "aria-label": "搜索范围"
};
const _hoisted_5 = ["aria-pressed", "disabled", "onClick"];
const _hoisted_6 = { class: "avh-subtitle-search__languages" };
const _hoisted_7 = { role: "status" };
const _hoisted_8 = {
  key: 3,
  class: "avh-subtitle-search__results"
};
const _hoisted_9 = { class: "avh-subtitle-search__head" };
const _hoisted_10 = {
  key: 1,
  class: "avh-subtitle-search__poster avh-subtitle-search__placeholder",
  "aria-hidden": "true"
};
const _hoisted_11 = { class: "avh-subtitle-search__summary" };
const _hoisted_12 = { class: "avh-subtitle-search__number" };
const _hoisted_13 = ["aria-label"];
const _hoisted_14 = { class: "avh-subtitle-search__hint" };
const _hoisted_15 = ["aria-label"];
const _hoisted_16 = { class: "avh-subtitle-list__source" };
const _hoisted_17 = { class: "avh-subtitle-list__meta" };
const _hoisted_18 = ["href", "aria-label"];
const _hoisted_19 = { key: 1 };
const _hoisted_20 = ["datetime"];
const _hoisted_21 = { class: "avh-subtitle-list__files" };
const _hoisted_22 = {
  key: 0,
  class: "avh-subtitle-search__hint"
};
const _hoisted_23 = { class: "avh-subtitle-list__language" };
const _hoisted_24 = { key: 0 };
const _hoisted_25 = {
  key: 1,
  class: "avh-subtitle-search__hint"
};
const _hoisted_26 = ["title"];
const _hoisted_27 = {
  key: 1,
  class: "avh-subtitle-search__hint"
};
const {computed,ref,watch} = await importShared('vue');
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "SubtitleSearchView",
  props: {
    api: {},
    toast: {},
    pluginId: {},
    searchRequest: {},
    active: { type: Boolean }
  },
  emits: ["searchConsumed", "settings", "openMovie"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const options = ref();
    const optionError = ref("");
    const scope = ref(null);
    const enabledSites = computed(() => options.value?.siteOptions.filter((site) => options.value?.sites.includes(site.id)) ?? []);
    const selectedSites = computed(() => scope.value ?? enabledSites.value.map((site) => site.id));
    const labels = computed(() => Object.fromEntries(options.value?.languageOptions.map((language) => [language.id, language.name]) ?? []));
    const noSites = computed(() => !!options.value && selectedSites.value.length === 0);
    const languageSummary = computed(() => options.value?.languages.map(languageLabel).join("、") || "不限语言");
    function toggleSite(id) {
      scope.value = selectedSites.value.includes(id) ? selectedSites.value.filter((item) => item !== id) : [...selectedSites.value, id];
    }
    let pendingOptions;
    function loadOptions() {
      pendingOptions ??= refreshOptions().finally(() => {
        pendingOptions = void 0;
      });
      return pendingOptions;
    }
    async function refreshOptions() {
      optionError.value = "";
      try {
        options.value = await loadSubtitleOptions(props.api);
        scope.value = refreshSubtitleScope(scope.value, options.value.sites);
      } catch (error) {
        optionError.value = errorText(error);
      }
    }
    function languageLabel(code) {
      return labels.value[code] ?? ({ zh: "中文（未注明简繁）", und: "未标注语言" }[code] || code);
    }
    function onSearchEnter(event) {
      enterWithoutComposition(event, () => {
        if (!searching.value) void search();
      });
    }
    const input = ref("");
    const result = ref(null);
    const movieNumber = computed(() => result.value?.isNumber === false ? "" : result.value?.movieNumber || result.value?.number || "");
    const canOpenMovie = computed(() => !!movieNumber.value);
    const suppliedThumb = ref("");
    const resultThumb = computed(() => suppliedThumb.value || filledThumbs.value[movieNumber.value] || "");
    const subtitleCount = computed(() => result.value?.candidates.reduce(
      (count, candidate) => count + candidate.languages.filter((item) => item.path).length,
      0
    ) ?? 0);
    const hasUncheckedResults = computed(() => result.value?.scans?.some((scan) => !!scan.cursor) ?? false);
    const searching = ref(false);
    const continuing = ref("");
    const continueError = ref("");
    const downloading = ref("");
    const searchError = ref("");
    const downloadError = ref("");
    let searchId = 0;
    function openResultMovie() {
      if (!movieNumber.value) return;
      emit("openMovie", { number: movieNumber.value, id: "" });
    }
    function sizeLabel(bytes) {
      if (!bytes) return "—";
      if (bytes < 1024) return `${bytes} B`;
      if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(2)} MB`;
      return `${(bytes / 1024).toFixed(2)} KB`;
    }
    async function search(thumb = "") {
      const number = input.value.trim();
      if (!number) return;
      const id = ++searchId;
      searching.value = true;
      searchError.value = "";
      continuing.value = "";
      continueError.value = "";
      downloadError.value = "";
      result.value = null;
      try {
        await pendingOptions;
        if (id !== searchId || !options.value || optionError.value || noSites.value) return;
        const api = usePluginApi(props.api, props.toast);
        const sites = selectedSites.value.join(",");
        const response = await api.getRaw("subtitles/search", { params: { number, sites } });
        const data = unwrap(response);
        if (response?.success === false || !Array.isArray(data?.candidates)) {
          throw new Error(apiMessage(response) || "字幕搜索失败");
        }
        if (id === searchId) {
          suppliedThumb.value = thumb;
          result.value = data;
          if (!thumb && movieNumber.value && data.candidates.length) queueThumb(props.api, movieNumber.value);
        }
      } catch (error) {
        if (id === searchId) searchError.value = errorText(error);
      } finally {
        if (id === searchId) searching.value = false;
      }
    }
    async function continueSearch(scan) {
      const current = result.value;
      if (!current || !scan.cursor || continuing.value || searching.value) return;
      const id = searchId;
      continuing.value = scan.site;
      continueError.value = "";
      try {
        const api = usePluginApi(props.api, props.toast);
        const response = await api.post("subtitles/continue", { site: scan.site, cursor: scan.cursor });
        const data = unwrap(response);
        const nextScan = data?.scans?.find((item) => item.site === scan.site);
        if (response?.success === false || !nextScan || !Array.isArray(data?.candidates)) {
          throw new Error(apiMessage(response) || "继续检查失败");
        }
        if (id !== searchId) return;
        result.value = {
          ...current,
          candidates: [...current.candidates, ...data.candidates],
          scans: current.scans?.map((item) => item.site === scan.site ? nextScan : item)
        };
        if (!current.candidates.length && data.candidates.length && movieNumber.value && !suppliedThumb.value) {
          queueThumb(props.api, movieNumber.value);
        }
      } catch (error) {
        if (id === searchId) continueError.value = errorText(error);
      } finally {
        if (id === searchId) continuing.value = "";
      }
    }
    async function download(site, path) {
      if (downloading.value) return;
      const id = searchId;
      downloading.value = site + path;
      downloadError.value = "";
      try {
        const api = usePluginApi(props.api, props.toast);
        const response = await api.post("subtitles/download", { site, path });
        const file = unwrap(response);
        if (response?.success === false || !file?.filename || !file?.content) {
          throw new Error(apiMessage(response) || "字幕下载失败");
        }
        const bytes = Uint8Array.from(atob(file.content), (char) => char.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: "application/x-subrip" }));
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = file.filename;
        document.body.appendChild(anchor);
        try {
          anchor.click();
        } finally {
          anchor.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 1e3);
        }
      } catch (error) {
        if (id === searchId) downloadError.value = errorText(error);
      } finally {
        downloading.value = "";
      }
    }
    watch(() => props.active, (active) => {
      if (active) void loadOptions();
    }, { immediate: true });
    watch(() => props.searchRequest, (request) => {
      if (!request) return;
      input.value = request.number;
      emit("searchConsumed");
      void search(request.thumb);
    }, { immediate: true });
    return (_ctx, _cache) => {
      const _component_v_text_field = _resolveComponent("v-text-field");
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_icon = _resolveComponent("v-icon");
      const _component_v_alert = _resolveComponent("v-alert");
      const _component_v_progress_linear = _resolveComponent("v-progress-linear");
      return _openBlock(), _createElementBlock("section", _hoisted_1, [
        _createElementVNode("div", _hoisted_2, [
          _createVNode(_component_v_text_field, {
            modelValue: input.value,
            "onUpdate:modelValue": _cache[0] || (_cache[0] = ($event) => input.value = $event),
            class: "avh-subtitle-search__input",
            "prepend-inner-icon": "mdi-subtitles-outline",
            "aria-label": "番号或关键词",
            placeholder: _unref(MOVIE_SEARCH_PLACEHOLDER),
            autocomplete: "off",
            maxlength: "120",
            density: "compact",
            variant: "outlined",
            "hide-details": "",
            disabled: searching.value,
            onKeydown: _withKeys(onSearchEnter, ["enter"])
          }, null, 8, ["modelValue", "placeholder", "disabled"]),
          _createVNode(_component_v_btn, {
            color: "primary",
            variant: "flat",
            class: "avh-subtitle-search__submit",
            "prepend-icon": "mdi-magnify",
            loading: searching.value,
            disabled: !input.value.trim() || !options.value || !!optionError.value || noSites.value || searching.value,
            onClick: _cache[1] || (_cache[1] = ($event) => search())
          }, {
            default: _withCtx(() => _cache[4] || (_cache[4] = [
              _createTextVNode("搜索字幕")
            ])),
            _: 1
          }, 8, ["loading", "disabled"]),
          _createVNode(_component_v_btn, {
            class: "avh-subtitle-search__settings",
            variant: "outlined",
            color: "primary",
            size: "small",
            title: "字幕设置",
            "aria-label": "字幕设置",
            onClick: _cache[2] || (_cache[2] = ($event) => emit("settings"))
          }, {
            default: _withCtx(() => [
              _createVNode(_component_v_icon, {
                icon: "mdi-cog-outline",
                size: "18"
              }),
              _cache[5] || (_cache[5] = _createElementVNode("span", { class: "ms-2" }, "字幕设置", -1))
            ]),
            _: 1
          })
        ]),
        options.value && !optionError.value ? (_openBlock(), _createElementBlock("div", _hoisted_3, [
          enabledSites.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_4, [
            _cache[6] || (_cache[6] = _createElementVNode("span", null, "搜索范围", -1)),
            (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(enabledSites.value, (site) => {
              return _openBlock(), _createElementBlock("button", {
                key: site.id,
                type: "button",
                "aria-pressed": selectedSites.value.includes(site.id),
                disabled: searching.value,
                onClick: ($event) => toggleSite(site.id)
              }, [
                selectedSites.value.includes(site.id) ? (_openBlock(), _createBlock(_component_v_icon, {
                  key: 0,
                  icon: "mdi-check",
                  size: "14"
                })) : _createCommentVNode("", true),
                _createTextVNode(" " + _toDisplayString(site.name), 1)
              ], 8, _hoisted_5);
            }), 128))
          ])) : _createCommentVNode("", true),
          _createElementVNode("span", _hoisted_6, [
            _createVNode(_component_v_icon, {
              icon: "mdi-translate",
              size: "16"
            }),
            _createTextVNode(_toDisplayString(languageSummary.value), 1)
          ])
        ])) : _createCommentVNode("", true),
        optionError.value ? (_openBlock(), _createBlock(_component_v_alert, {
          key: 1,
          type: "warning",
          variant: "tonal",
          density: "compact"
        }, {
          default: _withCtx(() => [
            _createTextVNode(_toDisplayString(optionError.value) + " ", 1),
            _createVNode(_component_v_btn, {
              variant: "text",
              size: "small",
              onClick: loadOptions
            }, {
              default: _withCtx(() => _cache[7] || (_cache[7] = [
                _createTextVNode("重试")
              ])),
              _: 1
            })
          ]),
          _: 1
        })) : _createCommentVNode("", true),
        noSites.value && !optionError.value ? (_openBlock(), _createBlock(_component_v_alert, {
          key: 2,
          type: "info",
          variant: "tonal",
          density: "compact"
        }, {
          default: _withCtx(() => [
            _createTextVNode(_toDisplayString(enabledSites.value.length ? "请选择至少一个字幕站点。" : "请在字幕设置中启用搜索站点。"), 1)
          ]),
          _: 1
        })) : _createCommentVNode("", true),
        searching.value ? (_openBlock(), _createBlock(_component_v_progress_linear, {
          key: 3,
          indeterminate: "",
          color: "primary"
        })) : _createCommentVNode("", true),
        searchError.value ? (_openBlock(), _createBlock(ErrorState, {
          key: 4,
          message: searchError.value,
          onRetry: _cache[3] || (_cache[3] = ($event) => search())
        }, null, 8, ["message"])) : _createCommentVNode("", true),
        downloadError.value ? (_openBlock(), _createBlock(_component_v_alert, {
          key: 5,
          type: "error",
          variant: "tonal"
        }, {
          default: _withCtx(() => [
            _createTextVNode(_toDisplayString(downloadError.value), 1)
          ]),
          _: 1
        })) : _createCommentVNode("", true),
        result.value ? (_openBlock(), _createElementBlock(_Fragment, { key: 6 }, [
          (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(result.value.errors, (error) => {
            return _openBlock(), _createBlock(_component_v_alert, {
              key: error.site,
              type: "warning",
              variant: "tonal",
              density: "compact"
            }, {
              default: _withCtx(() => [
                _createTextVNode(_toDisplayString(error.name) + " · " + _toDisplayString(error.error), 1)
              ]),
              _: 2
            }, 1024);
          }), 128)),
          (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(result.value.scans, (scan) => {
            return _openBlock(), _createElementBlock("div", {
              key: scan.site,
              class: "avh-subtitle-search__scan"
            }, [
              _createElementVNode("span", _hoisted_7, _toDisplayString(scan.siteName) + " · 已检查 " + _toDisplayString(scan.checked) + " / " + _toDisplayString(scan.total) + " 条来源", 1),
              scan.cursor ? (_openBlock(), _createBlock(_component_v_progress_linear, {
                key: 0,
                indeterminate: continuing.value === scan.site,
                "model-value": scan.checked / scan.total * 100,
                color: "primary",
                rounded: "",
                height: "4"
              }, null, 8, ["indeterminate", "model-value"])) : _createCommentVNode("", true),
              scan.cursor ? (_openBlock(), _createBlock(_component_v_btn, {
                key: 1,
                color: "primary",
                variant: "tonal",
                size: "small",
                loading: continuing.value === scan.site,
                disabled: searching.value || !!continuing.value,
                onClick: ($event) => continueSearch(scan)
              }, {
                default: _withCtx(() => _cache[8] || (_cache[8] = [
                  _createTextVNode("继续检查")
                ])),
                _: 2
              }, 1032, ["loading", "disabled", "onClick"])) : _createCommentVNode("", true)
            ]);
          }), 128)),
          continueError.value ? (_openBlock(), _createBlock(_component_v_alert, {
            key: 0,
            type: "error",
            variant: "tonal"
          }, {
            default: _withCtx(() => [
              _createTextVNode(_toDisplayString(continueError.value), 1)
            ]),
            _: 1
          })) : _createCommentVNode("", true),
          result.value.truncated ? (_openBlock(), _createBlock(_component_v_alert, {
            key: 1,
            type: "info",
            variant: "tonal",
            density: "compact"
          }, {
            default: _withCtx(() => _cache[9] || (_cache[9] = [
              _createTextVNode(" 部分站点只显示了前几条结果，试试更具体的关键词。 ")
            ])),
            _: 1
          })) : _createCommentVNode("", true),
          !result.value.candidates.length ? (_openBlock(), _createBlock(EmptyState, {
            key: 2,
            text: hasUncheckedResults.value ? "已检查的来源中暂无匹配字幕，还有结果未检查。" : "没有找到 " + result.value.number + " 的匹配字幕"
          }, null, 8, ["text"])) : (_openBlock(), _createElementBlock("article", _hoisted_8, [
            _createElementVNode("header", _hoisted_9, [
              resultThumb.value ? (_openBlock(), _createBlock(Thumb, {
                key: 0,
                class: _normalizeClass(["avh-subtitle-search__poster", { "avh-subtitle-search__poster--open": canOpenMovie.value }]),
                variant: "tposter",
                src: resultThumb.value,
                "plugin-id": _ctx.pluginId,
                role: canOpenMovie.value ? "button" : void 0,
                tabindex: canOpenMovie.value ? 0 : void 0,
                title: canOpenMovie.value ? "打开影片详情" : void 0,
                "aria-label": canOpenMovie.value ? `打开 ${result.value.number} 详情` : void 0,
                alt: "",
                onClick: openResultMovie,
                onKeydown: [
                  _withKeys(_withModifiers(openResultMovie, ["self", "prevent"]), ["enter"]),
                  _withKeys(_withModifiers(openResultMovie, ["self", "prevent"]), ["space"])
                ]
              }, null, 8, ["class", "src", "plugin-id", "role", "tabindex", "title", "aria-label", "onKeydown"])) : (_openBlock(), _createElementBlock("div", _hoisted_10, [
                _createVNode(_component_v_icon, {
                  icon: "mdi-movie-open-outline",
                  size: "22"
                })
              ])),
              _createElementVNode("div", _hoisted_11, [
                _createElementVNode("h3", _hoisted_12, [
                  canOpenMovie.value ? (_openBlock(), _createElementBlock("button", {
                    key: 0,
                    type: "button",
                    class: "avh-subtitle-search__open",
                    title: "打开影片详情",
                    "aria-label": `打开 ${result.value.number} 详情`,
                    onClick: openResultMovie
                  }, _toDisplayString(result.value.number), 9, _hoisted_13)) : (_openBlock(), _createElementBlock(_Fragment, { key: 1 }, [
                    _createTextVNode(_toDisplayString(result.value.number), 1)
                  ], 64))
                ]),
                _createElementVNode("div", _hoisted_14, _toDisplayString(result.value.candidates.length) + " 个来源 · " + _toDisplayString(subtitleCount.value) + " 条可下载字幕 ", 1)
              ])
            ]),
            _createElementVNode("div", {
              class: "avh-subtitle-list",
              "aria-label": result.value.number + " 的字幕"
            }, [
              _cache[11] || (_cache[11] = _createElementVNode("div", {
                class: "avh-subtitle-list__labels",
                "aria-hidden": "true"
              }, [
                _createElementVNode("span", null, "字幕来源"),
                _createElementVNode("div", { class: "avh-subtitle-list__columns" }, [
                  _createElementVNode("span", null, "语言"),
                  _createElementVNode("span", null, "大小"),
                  _createElementVNode("span", null, "操作")
                ])
              ], -1)),
              (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(result.value.candidates, (candidate) => {
                return _openBlock(), _createElementBlock("section", {
                  key: candidate.id ?? candidate.site + candidate.url,
                  class: "avh-subtitle-list__group"
                }, [
                  _createElementVNode("div", _hoisted_16, [
                    _createElementVNode("strong", null, _toDisplayString(candidate.title), 1),
                    _createElementVNode("div", _hoisted_17, [
                      candidate.url ? (_openBlock(), _createElementBlock("a", {
                        key: 0,
                        href: candidate.url,
                        target: "_blank",
                        rel: "noopener noreferrer",
                        "aria-label": "打开 " + candidate.siteName + " 原网页",
                        title: "打开原网页"
                      }, [
                        _createTextVNode(_toDisplayString(candidate.siteName) + " ", 1),
                        _createVNode(_component_v_icon, {
                          icon: "mdi-open-in-new",
                          size: "13"
                        })
                      ], 8, _hoisted_18)) : (_openBlock(), _createElementBlock("span", _hoisted_19, _toDisplayString(candidate.siteName), 1)),
                      candidate.uploadedAt ? (_openBlock(), _createElementBlock("time", {
                        key: 2,
                        datetime: candidate.uploadedAt.replace(" ", "T"),
                        title: "字幕上传时间"
                      }, _toDisplayString(_unref(formatSubtitleUploadTime)(candidate.uploadedAt)), 9, _hoisted_20)) : _createCommentVNode("", true)
                    ])
                  ]),
                  _createElementVNode("div", _hoisted_21, [
                    !candidate.languages.length ? (_openBlock(), _createElementBlock("div", _hoisted_22, "语言列表暂不可用")) : _createCommentVNode("", true),
                    (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(candidate.languages, (language, index) => {
                      return _openBlock(), _createElementBlock("div", {
                        key: language.path || index,
                        class: "avh-subtitle-list__file"
                      }, [
                        _createElementVNode("div", null, [
                          _createElementVNode("span", _hoisted_23, _toDisplayString(language.label || languageLabel(language.code)), 1),
                          language.code !== "und" ? (_openBlock(), _createElementBlock("small", _hoisted_24, _toDisplayString(language.code), 1)) : _createCommentVNode("", true),
                          language.title && language.title !== candidate.title ? (_openBlock(), _createElementBlock("div", _hoisted_25, _toDisplayString(language.title), 1)) : _createCommentVNode("", true)
                        ]),
                        _createElementVNode("span", {
                          class: "avh-subtitle-list__size",
                          title: language.sizeBytes ? language.sizeBytes + " 字节" : void 0
                        }, _toDisplayString(sizeLabel(language.sizeBytes)), 9, _hoisted_26),
                        language.path ? (_openBlock(), _createBlock(_component_v_btn, {
                          key: 0,
                          color: "primary",
                          variant: "tonal",
                          size: "small",
                          "prepend-icon": "mdi-download",
                          title: language.title,
                          "aria-label": "下载" + languageLabel(language.code) + "字幕 " + (language.title || candidate.title),
                          disabled: !!downloading.value && downloading.value !== candidate.site + language.path,
                          loading: downloading.value === candidate.site + language.path,
                          onClick: ($event) => download(candidate.site, language.path)
                        }, {
                          default: _withCtx(() => _cache[10] || (_cache[10] = [
                            _createTextVNode("下载")
                          ])),
                          _: 2
                        }, 1032, ["title", "aria-label", "disabled", "loading", "onClick"])) : (_openBlock(), _createElementBlock("span", _hoisted_27, "仅站内翻译"))
                      ]);
                    }), 128))
                  ])
                ]);
              }), 128))
            ], 8, _hoisted_15)
          ]))
        ], 64)) : options.value && !searching.value && !searchError.value && !optionError.value && !noSites.value ? (_openBlock(), _createBlock(EmptyState, {
          key: 7,
          text: "输入番号或关键词搜索字幕",
          hint: "也可以从影片详情直接搜索。下载的字幕会保存到当前设备。"
        })) : _createCommentVNode("", true)
      ]);
    };
  }
});

const SubtitleSearchView = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-91abea01"]]);

export { SubtitleSearchView as default };
