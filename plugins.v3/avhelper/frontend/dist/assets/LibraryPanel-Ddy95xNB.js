import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { i as subtitleRoot, l as libraryFilterTerms, s as str, v as validSubtitleRoot, j as toggleLibraryFilter } from './settingsModel-Co03dH0l.js';
import { h as hostToast, u as unwrap, e as errorText } from './usePluginApi-BrvGqySZ.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {resolveComponent:_resolveComponent,createVNode:_createVNode,createTextVNode:_createTextVNode,withCtx:_withCtx,toDisplayString:_toDisplayString,openBlock:_openBlock,createBlock:_createBlock,createCommentVNode:_createCommentVNode,createElementVNode:_createElementVNode,renderList:_renderList,Fragment:_Fragment,createElementBlock:_createElementBlock,unref:_unref,normalizeClass:_normalizeClass,withModifiers:_withModifiers,withKeys:_withKeys} = await importShared('vue');

const _hoisted_1 = { class: "avh-grid" };
const _hoisted_2 = { class: "avh-filter" };
const _hoisted_3 = {
  key: 1,
  role: "status",
  class: "text-warning"
};
const _hoisted_4 = {
  key: 2,
  class: "text-caption text-warning mt-2"
};
const _hoisted_5 = {
  key: 3,
  class: "avh-libs mt-3"
};
const _hoisted_6 = { class: "avh-libs__head text-caption text-medium-emphasis" };
const _hoisted_7 = { class: "avh-libs__list" };
const _hoisted_8 = ["onClick"];
const _hoisted_9 = { class: "avh-lib__name" };
const _hoisted_10 = { class: "avh-lib__meta" };
const _hoisted_11 = {
  key: 4,
  class: "text-caption text-medium-emphasis mt-3"
};
const _hoisted_12 = { class: "avh-root-tools my-3" };
const _hoisted_13 = {
  key: 0,
  class: "text-caption text-warning"
};
const _hoisted_14 = ["checked", "aria-label", "disabled", "onChange"];
const _hoisted_15 = { class: "avh-root__path" };
const _hoisted_16 = { class: "d-block text-caption text-medium-emphasis" };
const _hoisted_17 = {
  key: 0,
  class: "text-warning"
};
const _hoisted_18 = {
  key: 2,
  class: "text-primary"
};
const _hoisted_19 = { class: "avh-root-tools mt-3" };
const {computed,onMounted,ref} = await importShared('vue');
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "LibraryPanel",
  props: {
    connectionChanged: { type: Boolean },
    config: {},
    validation: {},
    api: {},
    toast: {}
  },
  emits: ["patch"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const t = hostToast(props.toast ?? null);
    const showKey = ref(false);
    const probing = ref(false);
    const probeError = ref("");
    const libraries = ref([]);
    const probedType = ref("");
    const probedAt = ref(false);
    const inputRoot = ref("");
    const rootPath = computed(() => subtitleRoot(inputRoot.value));
    const roots = computed(() => props.config.subtitle_roots);
    const status = ref(/* @__PURE__ */ new Map());
    const choices = computed(() => {
      const paths = /* @__PURE__ */ new Map();
      for (const path of status.value.keys()) paths.set(path, "当前生效");
      for (const path of roots.value) if (!paths.has(path)) paths.set(path, "已选目录");
      for (const row of libraries.value) {
        if (!Array.isArray(row.locations)) continue;
        for (const location of row.locations) {
          const path = subtitleRoot(str(location));
          if (path) paths.set(path, row.name || "媒体库");
        }
      }
      return [...paths].map(([path, name]) => ({ path, name }));
    });
    const checking = ref(false);
    const checkError = ref("");
    async function checkRoots() {
      if (!props.api || checking.value) return;
      checking.value = true;
      checkError.value = "";
      try {
        const result = unwrap(await props.api.get("plugin/library/subtitles/roots"));
        if (!Array.isArray(result?.roots)) throw new Error("请稍后重试");
        status.value = new Map(result.roots.map((item) => [item.path, item.error]));
      } catch {
        status.value.clear();
        checkError.value = "暂时无法检查目录，请稍后重试";
      } finally {
        checking.value = false;
      }
    }
    onMounted(checkRoots);
    function toggleRoot(path) {
      const selected = roots.value.includes(path);
      if (!selected && !validSubtitleRoot(path)) return;
      patch("subtitle_roots", selected ? roots.value.filter((item) => item !== path) : [...roots.value, path]);
    }
    function addRoot() {
      if (!validSubtitleRoot(rootPath.value)) return;
      if (!roots.value.includes(rootPath.value)) toggleRoot(rootPath.value);
      inputRoot.value = "";
    }
    const TYPE_ITEMS = [
      { value: "auto", label: "自动识别（复用 MP）" },
      { value: "emby", label: "Emby" },
      { value: "jellyfin", label: "Jellyfin" }
    ];
    const hostLabel = computed(() => {
      const kind = props.config.media_server_type;
      if (kind === "jellyfin") return "Jellyfin 地址";
      if (kind === "emby") return "Emby 地址";
      return "媒体服务器地址";
    });
    const keyLabel = computed(() => {
      const kind = props.config.media_server_type;
      if (kind === "jellyfin") return "Jellyfin API 密钥";
      if (kind === "emby") return "Emby API 密钥";
      return "媒体服务器 API 密钥";
    });
    const filterTerms = computed(() => libraryFilterTerms(props.config.media_library_filter));
    function patch(key, value) {
      emit("patch", { [key]: value });
    }
    function mode() {
      const host = (props.config.emby_host || "").trim();
      const key = (props.config.emby_apikey || "").trim();
      if (!host && !key) return "reuse";
      if (host && key) return "own";
      return "half";
    }
    function isPicked(row) {
      const terms = filterTerms.value;
      const ident = str(row.id).trim();
      const name = str(row.name).trim();
      if (!terms.length) return row.selected === true;
      return terms.some((term) => term === ident || term === name);
    }
    function toggle(row) {
      const term = str(row.id).trim() || str(row.name).trim();
      if (!term) return;
      patch("media_library_filter", toggleLibraryFilter(props.config.media_library_filter, term));
    }
    function locationText(row) {
      const list = Array.isArray(row.locations) ? row.locations.filter(Boolean) : [];
      if (!list.length) return "—";
      return list.length > 1 ? `${list[0]} +${list.length - 1}` : list[0];
    }
    async function probe() {
      if (props.connectionChanged) return;
      if (probing.value) return;
      const client = props.api;
      if (!client || typeof client.post !== "function") {
        t.warning("宿主请求器不可用");
        return;
      }
      probing.value = true;
      probeError.value = "";
      try {
        const body = {
          server_type: props.config.media_server_type,
          host: str(props.config.emby_host).trim(),
          library_filter: str(props.config.media_library_filter).trim()
        };
        const res = await client.post("plugin/media-libraries", body);
        const payload = unwrap(res) || {};
        if (payload.success === false) {
          libraries.value = [];
          probedAt.value = false;
          probeError.value = str(payload.message) || "读取媒体库失败";
          t.warning(probeError.value);
          return;
        }
        libraries.value = Array.isArray(payload.libraries) ? payload.libraries : [];
        probedType.value = str(payload.serverType);
        probedAt.value = true;
        if (!libraries.value.length) {
          t.warning(str(payload.message) || "没有读到媒体库");
          return;
        }
        t.info(`读到 ${libraries.value.length} 个媒体库`);
      } catch (err) {
        libraries.value = [];
        probedAt.value = false;
        probeError.value = errorText(err);
        t.warning(`读取媒体库失败：${probeError.value}`);
      } finally {
        probing.value = false;
      }
    }
    return (_ctx, _cache) => {
      const _component_v_icon = _resolveComponent("v-icon");
      const _component_v_card_title = _resolveComponent("v-card-title");
      const _component_v_card_subtitle = _resolveComponent("v-card-subtitle");
      const _component_v_card_item = _resolveComponent("v-card-item");
      const _component_v_alert = _resolveComponent("v-alert");
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_btn_toggle = _resolveComponent("v-btn-toggle");
      const _component_v_text_field = _resolveComponent("v-text-field");
      const _component_v_card_text = _resolveComponent("v-card-text");
      const _component_v_card = _resolveComponent("v-card");
      return _openBlock(), _createElementBlock(_Fragment, null, [
        _createVNode(_component_v_card, {
          variant: "tonal",
          class: "avh-panel"
        }, {
          default: _withCtx(() => [
            _createVNode(_component_v_card_item, null, {
              prepend: _withCtx(() => [
                _createVNode(_component_v_icon, {
                  icon: "mdi-server",
                  color: "primary"
                })
              ]),
              default: _withCtx(() => [
                _createVNode(_component_v_card_title, null, {
                  default: _withCtx(() => _cache[6] || (_cache[6] = [
                    _createTextVNode("媒体库")
                  ])),
                  _: 1
                }),
                _createVNode(_component_v_card_subtitle, { class: "text-caption" }, {
                  default: _withCtx(() => _cache[7] || (_cache[7] = [
                    _createTextVNode(" 支持 Emby 与 Jellyfin；留空则复用 MoviePilot 已启用的媒体服务器。 ")
                  ])),
                  _: 1
                })
              ]),
              _: 1
            }),
            _createVNode(_component_v_card_text, null, {
              default: _withCtx(() => [
                mode() === "half" ? (_openBlock(), _createBlock(_component_v_alert, {
                  key: 0,
                  type: "warning",
                  variant: "tonal",
                  density: "compact",
                  class: "text-caption mb-4"
                }, {
                  default: _withCtx(() => [
                    _createTextVNode(_toDisplayString(props.validation || "媒体服务器地址与 API 密钥需要一起填写，只填一项会继续使用 MoviePilot 的媒体服务器。"), 1)
                  ]),
                  _: 1
                })) : _createCommentVNode("", true),
                _cache[10] || (_cache[10] = _createElementVNode("div", { class: "text-caption text-medium-emphasis mb-1" }, "服务器类型", -1)),
                _createVNode(_component_v_btn_toggle, {
                  "model-value": props.config.media_server_type,
                  mandatory: "",
                  density: "comfortable",
                  variant: "outlined",
                  color: "primary",
                  class: "mb-4",
                  "onUpdate:modelValue": _cache[0] || (_cache[0] = (value) => value && patch("media_server_type", value))
                }, {
                  default: _withCtx(() => [
                    (_openBlock(), _createElementBlock(_Fragment, null, _renderList(TYPE_ITEMS, (item) => {
                      return _createVNode(_component_v_btn, {
                        key: item.value,
                        value: item.value
                      }, {
                        default: _withCtx(() => [
                          _createTextVNode(_toDisplayString(item.label), 1)
                        ]),
                        _: 2
                      }, 1032, ["value"]);
                    }), 64))
                  ]),
                  _: 1
                }, 8, ["model-value"]),
                _createElementVNode("div", _hoisted_1, [
                  _createVNode(_component_v_text_field, {
                    "model-value": props.config.emby_host,
                    label: hostLabel.value,
                    placeholder: "留空自动复用 MoviePilot 已启用的媒体服务器",
                    variant: "outlined",
                    density: "comfortable",
                    clearable: "",
                    class: "mb-4",
                    "onUpdate:modelValue": _cache[1] || (_cache[1] = (value) => patch("emby_host", value ?? ""))
                  }, null, 8, ["model-value", "label"]),
                  _createVNode(_component_v_text_field, {
                    "model-value": props.config.emby_apikey,
                    type: showKey.value ? "text" : "password",
                    label: keyLabel.value,
                    placeholder: "留空自动复用 MoviePilot 已启用的媒体服务器",
                    variant: "outlined",
                    density: "comfortable",
                    clearable: "",
                    "append-inner-icon": showKey.value ? "mdi-eye-off" : "mdi-eye",
                    "onClick:appendInner": _cache[2] || (_cache[2] = ($event) => showKey.value = !showKey.value),
                    "onUpdate:modelValue": _cache[3] || (_cache[3] = (value) => patch("emby_apikey", value ?? ""))
                  }, null, 8, ["model-value", "type", "label", "append-inner-icon"])
                ]),
                _cache[11] || (_cache[11] = _createElementVNode("div", { class: "text-caption text-medium-emphasis mb-1" }, "目标媒体库筛选", -1)),
                _createElementVNode("div", _hoisted_2, [
                  _createVNode(_component_v_text_field, {
                    "model-value": props.config.media_library_filter,
                    placeholder: "留空自动识别专用库；可填库名、库 ID 或路径前缀（逗号分隔）",
                    hint: "填了就只索引命中的库；一个都不命中时不会退回全部电影库",
                    "persistent-hint": "",
                    variant: "outlined",
                    density: "comfortable",
                    clearable: "",
                    "onUpdate:modelValue": _cache[4] || (_cache[4] = (value) => patch("media_library_filter", value ?? ""))
                  }, null, 8, ["model-value"]),
                  _createVNode(_component_v_btn, {
                    variant: "tonal",
                    color: "primary",
                    "prepend-icon": "mdi-magnify-scan",
                    loading: probing.value,
                    disabled: _ctx.connectionChanged,
                    onClick: probe
                  }, {
                    default: _withCtx(() => _cache[8] || (_cache[8] = [
                      _createTextVNode("读取媒体库")
                    ])),
                    _: 1
                  }, 8, ["loading", "disabled"])
                ]),
                _cache[12] || (_cache[12] = _createElementVNode("div", { class: "text-caption text-medium-emphasis mt-1" }, [
                  _createTextVNode(" 读取用的是 "),
                  _createElementVNode("strong", null, "已保存"),
                  _createTextVNode(" 的地址与密钥；改了地址或密钥请先点「保存修改」。 ")
                ], -1)),
                _ctx.connectionChanged ? (_openBlock(), _createElementBlock("div", _hoisted_3, "连接信息已修改，请先保存，再读取媒体库。")) : _createCommentVNode("", true),
                probeError.value ? (_openBlock(), _createElementBlock("div", _hoisted_4, _toDisplayString(probeError.value), 1)) : _createCommentVNode("", true),
                libraries.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_5, [
                  _createElementVNode("div", _hoisted_6, [
                    _createTextVNode(" 检测到 " + _toDisplayString(libraries.value.length) + " 个库", 1),
                    probedType.value ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
                      _createTextVNode("（" + _toDisplayString(probedType.value) + "）", 1)
                    ], 64)) : _createCommentVNode("", true),
                    _cache[9] || (_cache[9] = _createTextVNode("，点一下切换是否索引 "))
                  ]),
                  _createElementVNode("div", _hoisted_7, [
                    (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(libraries.value, (row, index) => {
                      return _openBlock(), _createElementBlock("button", {
                        key: _unref(str)(row.id) || String(index),
                        type: "button",
                        class: _normalizeClass(["avh-lib", { "avh-lib--on": isPicked(row) }]),
                        onClick: ($event) => toggle(row)
                      }, [
                        _createElementVNode("span", _hoisted_9, _toDisplayString(_unref(str)(row.name) || "(未命名库)"), 1),
                        _createElementVNode("span", _hoisted_10, _toDisplayString(locationText(row)), 1)
                      ], 10, _hoisted_8);
                    }), 128))
                  ])
                ])) : probedAt.value ? (_openBlock(), _createElementBlock("div", _hoisted_11, " 没有读到媒体库：请检查地址、密钥与类型。 ")) : _createCommentVNode("", true)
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
                  icon: "mdi-folder-key-outline",
                  color: "primary"
                })
              ]),
              default: _withCtx(() => [
                _createVNode(_component_v_card_title, null, {
                  default: _withCtx(() => _cache[13] || (_cache[13] = [
                    _createTextVNode("补字幕允许目录")
                  ])),
                  _: 1
                })
              ]),
              _: 1
            }),
            _createVNode(_component_v_card_text, null, {
              default: _withCtx(() => [
                _cache[17] || (_cache[17] = _createElementVNode("div", null, "勾选媒体库路径或手动添加 MoviePilot 容器内的目录。字幕保存在影片旁，下载和洗版删旧设置保持不变。", -1)),
                _createElementVNode("div", _hoisted_12, [
                  _createVNode(_component_v_btn, {
                    size: "small",
                    color: "primary",
                    variant: "tonal",
                    loading: probing.value,
                    disabled: _ctx.connectionChanged,
                    onClick: probe
                  }, {
                    default: _withCtx(() => _cache[14] || (_cache[14] = [
                      _createTextVNode("读取媒体库目录")
                    ])),
                    _: 1
                  }, 8, ["loading", "disabled"]),
                  _createVNode(_component_v_btn, {
                    size: "small",
                    variant: "text",
                    loading: checking.value,
                    onClick: checkRoots
                  }, {
                    default: _withCtx(() => _cache[15] || (_cache[15] = [
                      _createTextVNode("检查已保存目录")
                    ])),
                    _: 1
                  }, 8, ["loading"])
                ]),
                _createElementVNode("div", {
                  class: _normalizeClass(["text-caption mb-1", roots.value.length ? "text-primary" : "text-medium-emphasis"]),
                  role: "status"
                }, _toDisplayString(roots.value.length ? "保存后仅允许以下勾选的 " + roots.value.length + " 个目录" : "未勾选时沿用默认媒体目录和下载规则的保存目录。"), 3),
                checkError.value ? (_openBlock(), _createElementBlock("div", _hoisted_13, _toDisplayString(checkError.value), 1)) : _createCommentVNode("", true),
                (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(choices.value, ({ path, name }) => {
                  return _openBlock(), _createElementBlock("label", {
                    key: path,
                    class: "avh-root"
                  }, [
                    _createElementVNode("input", {
                      type: "checkbox",
                      checked: roots.value.includes(path),
                      "aria-label": "允许补字幕 " + path,
                      disabled: !_unref(validSubtitleRoot)(path) && !roots.value.includes(path),
                      onChange: ($event) => toggleRoot(path)
                    }, null, 40, _hoisted_14),
                    _createElementVNode("span", _hoisted_15, [
                      _createElementVNode("strong", null, _toDisplayString(path), 1),
                      _createElementVNode("span", _hoisted_16, [
                        _createTextVNode(_toDisplayString(name) + " ", 1),
                        !_unref(validSubtitleRoot)(path) ? (_openBlock(), _createElementBlock("span", _hoisted_17, " · 请填写具体的容器内目录")) : status.value.has(path) ? (_openBlock(), _createElementBlock("span", {
                          key: 1,
                          class: _normalizeClass(status.value.get(path) ? "text-warning" : "text-primary")
                        }, " · " + _toDisplayString(status.value.get(path) || "可读写"), 3)) : roots.value.includes(path) ? (_openBlock(), _createElementBlock("span", _hoisted_18, " · 保存后检查权限")) : _createCommentVNode("", true)
                      ])
                    ])
                  ]);
                }), 128)),
                _createElementVNode("div", _hoisted_19, [
                  _createVNode(_component_v_text_field, {
                    modelValue: inputRoot.value,
                    "onUpdate:modelValue": _cache[5] || (_cache[5] = ($event) => inputRoot.value = $event),
                    label: "手动添加目录",
                    placeholder: "/data/media/av",
                    "error-messages": inputRoot.value.trim() && !_unref(validSubtitleRoot)(rootPath.value) ? "请输入具体的绝对路径，不能使用根目录或上级路径" : "",
                    "hide-details": "auto",
                    variant: "outlined",
                    density: "compact",
                    onKeydown: _withKeys(_withModifiers(addRoot, ["prevent"]), ["enter"])
                  }, null, 8, ["modelValue", "error-messages", "onKeydown"]),
                  _createVNode(_component_v_btn, {
                    variant: "tonal",
                    color: "primary",
                    disabled: !_unref(validSubtitleRoot)(rootPath.value) || roots.value.includes(rootPath.value),
                    onClick: addRoot
                  }, {
                    default: _withCtx(() => _cache[16] || (_cache[16] = [
                      _createTextVNode("添加")
                    ])),
                    _: 1
                  }, 8, ["disabled"])
                ])
              ]),
              _: 1
            })
          ]),
          _: 1
        })
      ], 64);
    };
  }
});

const LibraryPanel = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-0dd68134"]]);

export { LibraryPanel as default };
