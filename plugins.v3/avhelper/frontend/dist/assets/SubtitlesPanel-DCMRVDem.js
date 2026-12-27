import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { S as SitePickerDialog } from './SitePickerDialog-APPyRafG.js';
import { v as validateSubtitleSearchUrl, l as loadSubtitleOptions } from './subtitleOptions-D1JIoFfZ.js';
import { e as errorText } from './usePluginApi-BrvGqySZ.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {resolveComponent:_resolveComponent,openBlock:_openBlock,createBlock:_createBlock,createCommentVNode:_createCommentVNode,toDisplayString:_toDisplayString,createTextVNode:_createTextVNode,withCtx:_withCtx,createVNode:_createVNode,createElementVNode:_createElementVNode,renderList:_renderList,Fragment:_Fragment,createElementBlock:_createElementBlock,mergeProps:_mergeProps,withModifiers:_withModifiers} = await importShared('vue');

const _hoisted_1 = {
  class: "avh-languages",
  role: "group",
  "aria-label": "偏好语言"
};
const _hoisted_2 = ["aria-pressed", "disabled"];
const _hoisted_3 = ["aria-pressed", "disabled", "onClick"];
const _hoisted_4 = { class: "d-flex flex-column ga-2" };
const _hoisted_5 = { class: "external-source__info" };
const _hoisted_6 = { class: "font-weight-medium" };
const _hoisted_7 = { class: "avh-source-type" };
const _hoisted_8 = {
  key: 0,
  class: "avh-subtitle-note"
};
const _hoisted_9 = { class: "external-source__actions" };
const _hoisted_10 = { class: "custom-source-form__field" };
const _hoisted_11 = {
  class: "custom-source-form__section",
  "aria-labelledby": "subtitle-source-fields-title"
};
const _hoisted_12 = { class: "custom-source-form__mapping" };
const _hoisted_13 = { class: "custom-source-form__optional-content" };
const _hoisted_14 = { class: "custom-source-form__mapping" };
const {computed,onMounted,ref} = await importShared('vue');
const urlExample = "https://example.com/subtitles?q={number}";
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "SubtitlesPanel",
  props: {
    api: {},
    config: {},
    disabled: { type: Boolean }
  },
  emits: ["patch"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const options = ref();
    const error = ref("");
    const loading = ref(false);
    const pickOpen = ref(false);
    const customOpen = ref(false);
    const resultFields = [
      { key: "results", label: "结果列表", defaultPath: "", example: "data.items" },
      { key: "title", label: "字幕标题", defaultPath: "title" },
      { key: "language", label: "语言", defaultPath: "language" },
      { key: "download", label: "下载地址", defaultPath: "downloadUrl" }
    ];
    const optionalFields = [
      { key: "size", label: "文件大小（字节）", defaultPath: "sizeBytes" },
      { key: "page", label: "原网页地址", defaultPath: "url" },
      { key: "uploadedAt", label: "上传时间", defaultPath: "uploadedAt" },
      { key: "filename", label: "文件名", defaultPath: "filename" }
    ];
    const mappingFields = [...resultFields, ...optionalFields];
    const defaultPaths = Object.fromEntries(mappingFields.map((field) => [field.key, field.defaultPath]));
    const custom = ref({ type: "", name: "", searchUrl: "" });
    const fieldPaths = ref({});
    const optionalFieldGroup = ref();
    const customError = ref("");
    const searchUrlError = ref("");
    const validatingUrl = ref(false);
    const nativeSites = computed(() => options.value?.moviePilotSiteOptions ?? []);
    const selectedNative = computed(() => props.config.subtitle_mp_sites.filter(
      (id) => nativeSites.value.some((site) => site.id === id)
    ));
    const selectedNames = computed(() => nativeSites.value.filter((site) => selectedNative.value.includes(site.id)).map((site) => site.name).join("、"));
    const externalTypes = computed(() => options.value?.externalSourceTypes ?? []);
    const externalRows = computed(() => props.config.subtitle_external_sources.map((source) => ({
      ...source,
      name: source.name || externalTypes.value.find((type) => type.id === source.type)?.name || source.type,
      url: source.searchUrl?.match(/^https:\/\/[^/?#]+/)?.[0] || externalTypes.value.find((type) => type.id === source.type)?.url
    })));
    const configuredTypes = computed(() => new Set(props.config.subtitle_external_sources.map((source) => source.type)));
    function toggleLanguage(id) {
      const current = props.config.subtitle_languages;
      emit("patch", { subtitle_languages: current.includes(id) ? current.filter((code) => code !== id) : [...current, id] });
    }
    function addSource(type) {
      if (configuredTypes.value.has(type)) return;
      emit("patch", { subtitle_external_sources: [...props.config.subtitle_external_sources, { type, enabled: true }] });
    }
    function enableSource(type, enabled) {
      emit("patch", {
        subtitle_external_sources: props.config.subtitle_external_sources.map((source) => source.type === type ? { ...source, enabled } : source)
      });
    }
    function removeSource(type) {
      emit("patch", {
        subtitle_external_sources: props.config.subtitle_external_sources.filter((source) => source.type !== type)
      });
    }
    function editCustom(source) {
      custom.value = {
        type: source?.type ?? "",
        name: source?.name ?? "",
        searchUrl: source?.searchUrl ?? ""
      };
      fieldPaths.value = source ? { ...defaultPaths } : {};
      customError.value = "";
      searchUrlError.value = "";
      try {
        const saved = JSON.parse(source?.fields?.trim() || "{}");
        for (const field of mappingFields) {
          const path = saved?.[field.key];
          if (typeof path === "string") fieldPaths.value[field.key] = path;
        }
      } catch {
        customError.value = "无法读取已保存的字段映射，请核对后再保存。";
      }
      if (optionalFieldGroup.value) optionalFieldGroup.value.open = false;
      customOpen.value = true;
    }
    async function saveCustom() {
      if (validatingUrl.value || props.disabled) return;
      customError.value = "";
      searchUrlError.value = "";
      const name = custom.value.name.trim();
      const existing = custom.value.type;
      if (!name || name.length > 80 || !existing && props.config.subtitle_external_sources.length >= 24) {
        customError.value = "填写 1 到 80 个字符的名称，最多可配置 24 个外部源。";
        return;
      }
      const mapping = {};
      for (const field of mappingFields) {
        const path = fieldPaths.value[field.key]?.trim() ?? "";
        if (!path && (field.key === "title" || field.key === "language" || field.key === "download")) {
          continue;
        }
        if (path && !/^[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)*$/u.test(path)) {
          if (optionalFieldGroup.value && optionalFields.some((item) => item.key === field.key)) {
            optionalFieldGroup.value.open = true;
          }
          customError.value = `「${field.label}」的路径格式有误，嵌套字段用点号连接，例如 data.items。`;
          return;
        }
        if (path !== field.defaultPath) mapping[field.key] = path;
      }
      const fields = Object.keys(mapping).length ? JSON.stringify(mapping) : "";
      if (fields.length > 1e3) {
        customError.value = "字段映射太长，请缩短字段路径。";
        return;
      }
      let searchUrl;
      validatingUrl.value = true;
      try {
        searchUrl = await validateSubtitleSearchUrl(props.api, custom.value.searchUrl);
      } catch (error2) {
        searchUrlError.value = errorText(error2);
        return;
      } finally {
        validatingUrl.value = false;
      }
      if (!customOpen.value || props.disabled) return;
      const type = existing || "json-" + Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, "0")).join("");
      const enabled = props.config.subtitle_external_sources.find((source2) => source2.type === type)?.enabled ?? true;
      const source = { type, enabled, name, searchUrl, fields };
      emit("patch", { subtitle_external_sources: existing ? props.config.subtitle_external_sources.map((item) => item.type === type ? source : item) : [...props.config.subtitle_external_sources, source] });
      customOpen.value = false;
    }
    async function load() {
      loading.value = true;
      error.value = "";
      try {
        options.value = await loadSubtitleOptions(props.api);
      } catch (cause) {
        error.value = errorText(cause);
      } finally {
        loading.value = false;
      }
    }
    onMounted(load);
    return (_ctx, _cache) => {
      const _component_v_progress_linear = _resolveComponent("v-progress-linear");
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_alert = _resolveComponent("v-alert");
      const _component_v_icon = _resolveComponent("v-icon");
      const _component_v_card_title = _resolveComponent("v-card-title");
      const _component_v_card_item = _resolveComponent("v-card-item");
      const _component_v_switch = _resolveComponent("v-switch");
      const _component_v_card_text = _resolveComponent("v-card-text");
      const _component_v_card = _resolveComponent("v-card");
      const _component_v_list_item = _resolveComponent("v-list-item");
      const _component_v_list = _resolveComponent("v-list");
      const _component_v_menu = _resolveComponent("v-menu");
      const _component_v_card_actions = _resolveComponent("v-card-actions");
      const _component_v_divider = _resolveComponent("v-divider");
      const _component_v_text_field = _resolveComponent("v-text-field");
      const _component_v_form = _resolveComponent("v-form");
      const _component_v_dialog = _resolveComponent("v-dialog");
      return _openBlock(), _createElementBlock(_Fragment, null, [
        loading.value ? (_openBlock(), _createBlock(_component_v_progress_linear, {
          key: 0,
          indeterminate: "",
          color: "primary",
          class: "mb-4"
        })) : _createCommentVNode("", true),
        error.value ? (_openBlock(), _createBlock(_component_v_alert, {
          key: 1,
          type: "error",
          variant: "tonal"
        }, {
          default: _withCtx(() => [
            _createTextVNode(_toDisplayString(error.value) + " ", 1),
            _createVNode(_component_v_btn, {
              variant: "text",
              onClick: load
            }, {
              default: _withCtx(() => _cache[11] || (_cache[11] = [
                _createTextVNode("重试")
              ])),
              _: 1
            })
          ]),
          _: 1
        })) : _createCommentVNode("", true),
        options.value ? (_openBlock(), _createElementBlock(_Fragment, { key: 2 }, [
          _createVNode(_component_v_card, {
            variant: "tonal",
            class: "avh-panel"
          }, {
            default: _withCtx(() => [
              _createVNode(_component_v_card_item, null, {
                prepend: _withCtx(() => [
                  _createVNode(_component_v_icon, {
                    icon: "mdi-translate",
                    color: "primary"
                  })
                ]),
                default: _withCtx(() => [
                  _createVNode(_component_v_card_title, null, {
                    default: _withCtx(() => _cache[12] || (_cache[12] = [
                      _createTextVNode("偏好语言")
                    ])),
                    _: 1
                  })
                ]),
                _: 1
              }),
              _createVNode(_component_v_card_text, null, {
                default: _withCtx(() => [
                  _createElementVNode("div", _hoisted_1, [
                    _createElementVNode("button", {
                      type: "button",
                      "aria-pressed": !_ctx.config.subtitle_languages.length,
                      disabled: _ctx.disabled,
                      onClick: _cache[0] || (_cache[0] = ($event) => emit("patch", { subtitle_languages: [] }))
                    }, "不限", 8, _hoisted_2),
                    (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(options.value.languageOptions, (language) => {
                      return _openBlock(), _createElementBlock("button", {
                        key: language.id,
                        type: "button",
                        "aria-pressed": _ctx.config.subtitle_languages.includes(language.id),
                        disabled: _ctx.disabled,
                        onClick: ($event) => toggleLanguage(language.id)
                      }, [
                        _ctx.config.subtitle_languages.includes(language.id) ? (_openBlock(), _createBlock(_component_v_icon, {
                          key: 0,
                          icon: "mdi-check",
                          size: "14"
                        })) : _createCommentVNode("", true),
                        _createTextVNode(" " + _toDisplayString(language.name), 1)
                      ], 8, _hoisted_3);
                    }), 128))
                  ]),
                  _cache[13] || (_cache[13] = _createElementVNode("div", { class: "avh-subtitle-note mt-2" }, "可多选。选择「不限」会显示所有支持的语言。", -1)),
                  _createVNode(_component_v_switch, {
                    "model-value": _ctx.config.subtitle_auto,
                    disabled: _ctx.disabled,
                    color: "primary",
                    "hide-details": "",
                    label: "新片下载完成后自动补字幕",
                    "onUpdate:modelValue": _cache[1] || (_cache[1] = ($event) => emit("patch", { subtitle_auto: !!$event }))
                  }, null, 8, ["model-value", "disabled"]),
                  _cache[14] || (_cache[14] = _createElementVNode("div", { class: "avh-subtitle-note" }, "影片入库后，若没有字幕轨、外挂或中字标签，按偏好语言搜索并保存一份同名外挂。已有影片可在「已入库」手动补字幕。", -1))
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
                    icon: "mdi-web",
                    color: "primary"
                  })
                ]),
                default: _withCtx(() => [
                  _createVNode(_component_v_card_title, null, {
                    default: _withCtx(() => _cache[15] || (_cache[15] = [
                      _createTextVNode("MoviePilot 字幕站点")
                    ])),
                    _: 1
                  })
                ]),
                _: 1
              }),
              _createVNode(_component_v_card_text, { class: "avh-subtitle-sites" }, {
                default: _withCtx(() => [
                  _createElementVNode("div", null, [
                    _createElementVNode("div", null, _toDisplayString(selectedNames.value || (nativeSites.value.length ? "未选择站点" : "暂无可用的字幕站点")), 1),
                    _cache[16] || (_cache[16] = _createElementVNode("div", { class: "avh-subtitle-note mt-1" }, "沿用 MoviePilot 的登录信息，只搜索已勾选的站点。", -1))
                  ]),
                  _createVNode(_component_v_btn, {
                    color: "primary",
                    variant: "tonal",
                    "prepend-icon": "mdi-checkbox-multiple-marked-outline",
                    disabled: _ctx.disabled || !nativeSites.value.length && !_ctx.config.subtitle_mp_sites.length,
                    onClick: _cache[2] || (_cache[2] = ($event) => pickOpen.value = true)
                  }, {
                    default: _withCtx(() => _cache[17] || (_cache[17] = [
                      _createTextVNode("选择站点")
                    ])),
                    _: 1
                  }, 8, ["disabled"])
                ]),
                _: 1
              })
            ]),
            _: 1
          }),
          _createVNode(SitePickerDialog, {
            modelValue: pickOpen.value,
            "onUpdate:modelValue": _cache[3] || (_cache[3] = ($event) => pickOpen.value = $event),
            options: nativeSites.value,
            selected: selectedNative.value,
            hint: "勾选要搜索的 MoviePilot 站点。",
            onConfirm: _cache[4] || (_cache[4] = ($event) => emit("patch", { subtitle_mp_sites: $event }))
          }, null, 8, ["modelValue", "options", "selected"]),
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
                    default: _withCtx(() => _cache[18] || (_cache[18] = [
                      _createTextVNode("外部字幕源")
                    ])),
                    _: 1
                  })
                ]),
                _: 1
              }),
              externalRows.value.length ? (_openBlock(), _createBlock(_component_v_card_text, { key: 0 }, {
                default: _withCtx(() => [
                  _createElementVNode("div", _hoisted_4, [
                    (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(externalRows.value, (source) => {
                      return _openBlock(), _createElementBlock("div", {
                        key: source.type,
                        class: "external-source"
                      }, [
                        _createElementVNode("div", _hoisted_5, [
                          _createElementVNode("div", _hoisted_6, [
                            _createTextVNode(_toDisplayString(source.name) + " ", 1),
                            _createElementVNode("span", _hoisted_7, _toDisplayString(source.searchUrl ? "JSON" : "内置"), 1)
                          ]),
                          source.url ? (_openBlock(), _createElementBlock("div", _hoisted_8, _toDisplayString(source.url), 1)) : _createCommentVNode("", true)
                        ]),
                        _createElementVNode("div", _hoisted_9, [
                          _createVNode(_component_v_switch, {
                            inset: "",
                            "model-value": source.enabled,
                            "aria-label": `启用 ${source.name}`,
                            disabled: _ctx.disabled,
                            color: "primary",
                            density: "compact",
                            "hide-details": "",
                            "onUpdate:modelValue": ($event) => enableSource(source.type, $event === true)
                          }, null, 8, ["model-value", "aria-label", "disabled", "onUpdate:modelValue"]),
                          source.searchUrl ? (_openBlock(), _createBlock(_component_v_btn, {
                            key: 0,
                            icon: "mdi-pencil-outline",
                            title: "编辑字幕源",
                            size: "small",
                            variant: "text",
                            disabled: _ctx.disabled,
                            "aria-label": `编辑 ${source.name}`,
                            onClick: ($event) => editCustom(source)
                          }, null, 8, ["disabled", "aria-label", "onClick"])) : _createCommentVNode("", true),
                          _createVNode(_component_v_btn, {
                            icon: "mdi-delete-outline",
                            size: "small",
                            variant: "text",
                            disabled: _ctx.disabled,
                            "aria-label": `移除 ${source.name}`,
                            title: "移除来源",
                            onClick: ($event) => removeSource(source.type)
                          }, null, 8, ["disabled", "aria-label", "onClick"])
                        ])
                      ]);
                    }), 128))
                  ])
                ]),
                _: 1
              })) : (_openBlock(), _createBlock(_component_v_card_text, { key: 1 }, {
                default: _withCtx(() => _cache[19] || (_cache[19] = [
                  _createTextVNode("未添加外部字幕源。")
                ])),
                _: 1
              })),
              _createVNode(_component_v_card_actions, { class: "avh-source-footer" }, {
                default: _withCtx(() => [
                  _createVNode(_component_v_menu, null, {
                    activator: _withCtx(({ props: menuProps }) => [
                      _createVNode(_component_v_btn, _mergeProps(menuProps, {
                        color: "primary",
                        variant: "tonal",
                        "prepend-icon": "mdi-plus",
                        slim: false,
                        disabled: _ctx.disabled
                      }), {
                        default: _withCtx(() => _cache[20] || (_cache[20] = [
                          _createTextVNode(" 添加字幕源 ")
                        ])),
                        _: 2
                      }, 1040, ["disabled"])
                    ]),
                    default: _withCtx(() => [
                      _createVNode(_component_v_list, null, {
                        default: _withCtx(() => [
                          (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(externalTypes.value, (type) => {
                            return _openBlock(), _createBlock(_component_v_list_item, {
                              key: type.id,
                              title: type.name,
                              subtitle: configuredTypes.value.has(type.id) ? "已添加" : void 0,
                              disabled: configuredTypes.value.has(type.id),
                              onClick: ($event) => addSource(type.id)
                            }, null, 8, ["title", "subtitle", "disabled", "onClick"]);
                          }), 128)),
                          _createVNode(_component_v_list_item, {
                            title: "自定义 JSON 接口",
                            onClick: _cache[5] || (_cache[5] = ($event) => editCustom())
                          })
                        ]),
                        _: 1
                      })
                    ]),
                    _: 1
                  }),
                  _cache[21] || (_cache[21] = _createElementVNode("span", { class: "avh-subtitle-note" }, "点击顶部「保存修改」后生效。", -1))
                ]),
                _: 1
              })
            ]),
            _: 1
          }),
          _createVNode(_component_v_dialog, {
            modelValue: customOpen.value,
            "onUpdate:modelValue": _cache[10] || (_cache[10] = ($event) => customOpen.value = $event),
            persistent: validatingUrl.value,
            "max-width": "640",
            scrollable: "",
            attach: "body",
            class: "avh-dialog",
            transition: "avh-dialog"
          }, {
            default: _withCtx(() => [
              _createVNode(_component_v_card, null, {
                default: _withCtx(() => [
                  _createVNode(_component_v_card_item, null, {
                    prepend: _withCtx(() => [
                      _createVNode(_component_v_icon, {
                        icon: "mdi-code-json",
                        color: "primary"
                      })
                    ]),
                    default: _withCtx(() => [
                      _createVNode(_component_v_card_title, null, {
                        default: _withCtx(() => [
                          _createTextVNode(_toDisplayString(custom.value.type ? "编辑字幕源" : "添加自定义字幕源"), 1)
                        ]),
                        _: 1
                      })
                    ]),
                    _: 1
                  }),
                  _createVNode(_component_v_divider),
                  _createVNode(_component_v_card_text, null, {
                    default: _withCtx(() => [
                      _createVNode(_component_v_form, {
                        id: "avh-subtitle-source-form",
                        class: "custom-source-form",
                        disabled: validatingUrl.value || _ctx.disabled,
                        onSubmit: _withModifiers(saveCustom, ["prevent"])
                      }, {
                        default: _withCtx(() => [
                          _createVNode(_component_v_text_field, {
                            modelValue: custom.value.name,
                            "onUpdate:modelValue": _cache[6] || (_cache[6] = ($event) => custom.value.name = $event),
                            label: "名称",
                            "mobile-layout": false,
                            variant: "outlined",
                            maxlength: "80",
                            density: "comfortable",
                            "hide-details": ""
                          }, null, 8, ["modelValue"]),
                          _createElementVNode("div", _hoisted_10, [
                            _createVNode(_component_v_text_field, {
                              modelValue: custom.value.searchUrl,
                              "onUpdate:modelValue": [
                                _cache[7] || (_cache[7] = ($event) => custom.value.searchUrl = $event),
                                _cache[8] || (_cache[8] = ($event) => searchUrlError.value = "")
                              ],
                              label: "搜索接口",
                              "mobile-layout": false,
                              placeholder: urlExample,
                              variant: "outlined",
                              density: "comfortable",
                              "hide-details": !searchUrlError.value,
                              "error-messages": searchUrlError.value,
                              "aria-describedby": "subtitle-source-url-hint"
                            }, null, 8, ["modelValue", "hide-details", "error-messages"]),
                            _cache[22] || (_cache[22] = _createElementVNode("p", {
                              id: "subtitle-source-url-hint",
                              class: "custom-source-form__hint text-caption text-medium-emphasis"
                            }, " 使用公网 HTTPS 接口，用 {number} 代入搜索词。下载地址须与接口同域。 ", -1))
                          ]),
                          _createElementVNode("section", _hoisted_11, [
                            _cache[25] || (_cache[25] = _createElementVNode("div", { class: "custom-source-form__intro" }, [
                              _createElementVNode("h3", {
                                id: "subtitle-source-fields-title",
                                class: "text-subtitle-2"
                              }, "字段映射"),
                              _createElementVNode("p", {
                                id: "subtitle-source-fields-hint",
                                class: "custom-source-form__hint text-caption text-medium-emphasis"
                              }, " 嵌套字段用点号连接。结果列表留空时读取顶层数组，其余留空时使用灰色提示中的字段名。 ")
                            ], -1)),
                            _createElementVNode("div", _hoisted_12, [
                              (_openBlock(), _createElementBlock(_Fragment, null, _renderList(resultFields, (field) => {
                                return _createVNode(_component_v_text_field, {
                                  key: field.key,
                                  "mobile-layout": false,
                                  modelValue: fieldPaths.value[field.key],
                                  "onUpdate:modelValue": ($event) => fieldPaths.value[field.key] = $event,
                                  label: field.label,
                                  placeholder: "example" in field ? field.example : field.defaultPath,
                                  variant: "outlined",
                                  density: "comfortable",
                                  "hide-details": "",
                                  "persistent-placeholder": "",
                                  autocomplete: "off",
                                  "aria-describedby": "subtitle-source-fields-hint"
                                }, null, 8, ["modelValue", "onUpdate:modelValue", "label", "placeholder"]);
                              }), 64))
                            ]),
                            _createElementVNode("details", {
                              ref_key: "optionalFieldGroup",
                              ref: optionalFieldGroup,
                              class: "custom-source-form__optional"
                            }, [
                              _cache[24] || (_cache[24] = _createElementVNode("summary", { class: "text-subtitle-2 custom-source-form__summary" }, "可选字段", -1)),
                              _createElementVNode("div", _hoisted_13, [
                                _cache[23] || (_cache[23] = _createElementVNode("p", {
                                  id: "subtitle-source-optional-hint",
                                  class: "custom-source-form__hint text-caption text-medium-emphasis"
                                }, " 灰色文字是字段名示例，留空则不读取该字段。 ", -1)),
                                _createElementVNode("div", _hoisted_14, [
                                  (_openBlock(), _createElementBlock(_Fragment, null, _renderList(optionalFields, (field) => {
                                    return _createVNode(_component_v_text_field, {
                                      key: field.key,
                                      "mobile-layout": false,
                                      modelValue: fieldPaths.value[field.key],
                                      "onUpdate:modelValue": ($event) => fieldPaths.value[field.key] = $event,
                                      label: field.label,
                                      variant: "outlined",
                                      placeholder: field.defaultPath,
                                      density: "comfortable",
                                      "hide-details": "",
                                      "persistent-placeholder": "",
                                      autocomplete: "off",
                                      "aria-describedby": "subtitle-source-optional-hint"
                                    }, null, 8, ["modelValue", "onUpdate:modelValue", "label", "placeholder"]);
                                  }), 64))
                                ])
                              ])
                            ], 512)
                          ]),
                          customError.value ? (_openBlock(), _createBlock(_component_v_alert, {
                            key: 0,
                            type: "error",
                            variant: "tonal"
                          }, {
                            default: _withCtx(() => [
                              _createTextVNode(_toDisplayString(customError.value), 1)
                            ]),
                            _: 1
                          })) : _createCommentVNode("", true)
                        ]),
                        _: 1
                      }, 8, ["disabled"])
                    ]),
                    _: 1
                  }),
                  _createVNode(_component_v_divider),
                  _createVNode(_component_v_card_actions, { class: "justify-end" }, {
                    default: _withCtx(() => [
                      _createVNode(_component_v_btn, {
                        variant: "text",
                        disabled: validatingUrl.value,
                        onClick: _cache[9] || (_cache[9] = ($event) => customOpen.value = false)
                      }, {
                        default: _withCtx(() => _cache[26] || (_cache[26] = [
                          _createTextVNode("取消")
                        ])),
                        _: 1
                      }, 8, ["disabled"]),
                      _createVNode(_component_v_btn, {
                        type: "submit",
                        form: "avh-subtitle-source-form",
                        color: "primary",
                        variant: "flat",
                        disabled: _ctx.disabled,
                        loading: validatingUrl.value
                      }, {
                        default: _withCtx(() => _cache[27] || (_cache[27] = [
                          _createTextVNode("确定")
                        ])),
                        _: 1
                      }, 8, ["disabled", "loading"])
                    ]),
                    _: 1
                  })
                ]),
                _: 1
              })
            ]),
            _: 1
          }, 8, ["modelValue", "persistent"])
        ], 64)) : _createCommentVNode("", true)
      ], 64);
    };
  }
});

const SubtitlesPanel = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-ff53f20b"]]);

export { SubtitlesPanel as default };
