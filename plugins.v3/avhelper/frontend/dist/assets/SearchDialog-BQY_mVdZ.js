import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { A as ActorRow } from './ActorRow-Mann9q6d.js';
import { E as EmptyState } from './EmptyState-Bjwtkp8F.js';
import { E as ErrorState } from './ErrorState-BgZeG7NP.js';
import { T as Thumb } from './Thumb-DdV57qYO.js';
import { e as errorText } from './usePluginApi-BrvGqySZ.js';
import { a as seenBadge } from './filmMemory-bAgBG8op.js';
import { s as seedFromCard } from './detailSeed-PcdXsAPZ.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {ref: ref$1} = await importShared('vue');

function normalizeSearchPayload(raw) {
  const payload = raw && typeof raw === "object" && "data" in raw ? raw.data : raw;
  if (payload && typeof payload === "object" && payload.success === false) {
    throw new Error(String(payload.message || payload.detail || "搜索失败，请稍后重试"));
  }
  const movies = Array.isArray(payload?.movies) ? payload.movies.filter((item) => item && typeof item === "object") : [];
  const actors = Array.isArray(payload?.actors) ? payload.actors.filter((item) => item && typeof item === "object" && item.name).map((item) => ({
    name: String(item.name || ""),
    zh: String(item.zh || ""),
    avatar: String(item.avatar || "")
  })) : [];
  return { movies, actors };
}
function defaultErrorText(err) {
  const message = err?.message;
  return typeof message === "string" && message.trim() ? message.trim() : String(err ?? "请稍后重试");
}
function createSearchSession(options) {
  const keyword = ref$1("");
  const loading = ref$1(false);
  const error = ref$1("");
  const movies = ref$1([]);
  const actors = ref$1([]);
  const searched = ref$1(false);
  let seq = 0;
  async function run(raw) {
    const target = String(raw ?? "").trim();
    if (!target) return;
    const token = ++seq;
    keyword.value = target;
    loading.value = true;
    error.value = "";
    try {
      const payload = (options.parse || normalizeSearchPayload)(await options.load(target));
      if (token !== seq) return;
      movies.value = payload.movies;
      actors.value = payload.actors;
      searched.value = true;
      options.onResult?.(payload);
    } catch (err) {
      if (token !== seq) return;
      error.value = (options.describeError || defaultErrorText)(err);
    } finally {
      if (token === seq) loading.value = false;
    }
  }
  function reset() {
    seq += 1;
    loading.value = false;
    error.value = "";
    movies.value = [];
    actors.value = [];
    searched.value = false;
  }
  return { keyword, loading, error, movies, actors, searched, run, reset };
}

const {defineComponent:_defineComponent} = await importShared('vue');

const {toDisplayString:_toDisplayString,createElementVNode:_createElementVNode,resolveComponent:_resolveComponent,createVNode:_createVNode,withCtx:_withCtx,unref:_unref,openBlock:_openBlock,createElementBlock:_createElementBlock,createCommentVNode:_createCommentVNode,createBlock:_createBlock,renderList:_renderList,Fragment:_Fragment,normalizeClass:_normalizeClass,withModifiers:_withModifiers,withKeys:_withKeys,createTextVNode:_createTextVNode} = await importShared('vue');

const _hoisted_1 = { class: "avh-search__title" };
const _hoisted_2 = {
  key: 0,
  class: "avh-search__loading"
};
const _hoisted_3 = { class: "avh-actors avh-search__actors" };
const _hoisted_4 = {
  key: 1,
  class: "avh-search__secttl avh-hint"
};
const _hoisted_5 = ["title", "aria-label", "onClick", "onKeydown"];
const _hoisted_6 = { class: "avh-searchrow__mini" };
const _hoisted_7 = { class: "avh-searchrow__main" };
const _hoisted_8 = { class: "avh-searchrow__num" };
const _hoisted_9 = { class: "avh-searchrow__sub avh-hint" };
const _hoisted_10 = {
  key: 0,
  class: "avh-tag avh-tag--on"
};
const _hoisted_11 = {
  key: 1,
  class: "avh-tag avh-tag--uc"
};
const _hoisted_12 = {
  key: 2,
  class: "avh-tag avh-tag--lib"
};
const _hoisted_13 = ["title"];
const _hoisted_14 = { class: "avh-searchrow__ttl avh-hint" };
const _hoisted_15 = {
  key: 2,
  class: "avh-hint"
};
const {computed,ref,watch} = await importShared('vue');
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "SearchDialog",
  props: {
    suspended: { type: Boolean },
    open: { type: Boolean, default: false },
    keyword: { default: "" },
    searchNonce: { default: 0 },
    pluginId: { default: "" },
    api: { default: null },
    store: {}
  },
  emits: ["close", "openMovie", "openActor"],
  setup(__props, { expose: __expose, emit: __emit }) {
    const props = __props;
    const emit = __emit;
    function describeError(err) {
      const status = Number(err?.response?.status || err?.status || 0);
      if (status) return `请求失败（HTTP ${status}）`;
      return errorText(err);
    }
    function stateTag(movie) {
      return seenBadge(movie);
    }
    function tagClass(tone) {
      if (tone === "downloading") return "avh-tag--dlg";
      if (tone === "downloaded") return "avh-tag--dl";
      if (tone === "discarded") return "avh-tag--disc";
      if (tone === "emby_deleted") return "avh-tag--del";
      return "avh-tag--seen";
    }
    const session = createSearchSession({
      load: (keyword) => {
        const api = props.api;
        if (!api || typeof api.get !== "function") throw new Error("宿主请求器不可用");
        return api.get("plugin/search", { params: { keyword } });
      },
      parse: normalizeSearchPayload,
      describeError,
      onResult: (payload) => preload(payload.movies)
    });
    const activeKeyword = session.keyword;
    const loading = session.loading;
    const error = session.error;
    const movies = computed(() => session.movies.value);
    const actors = computed(() => session.actors.value);
    const searched = session.searched;
    function isFavorited(name) {
      const target = String(name || "");
      const list = props.store?.favs?.value;
      return !!target && Array.isArray(list) && list.some((item) => String(item?.name || "") === target);
    }
    function aliasOf(name) {
      const key = String(name || "");
      const map = props.store?.aliases?.value;
      if (!key || !map) return "";
      return String(map[key] || "");
    }
    const title = computed(() => {
      const head = `搜索「${activeKeyword.value}」`;
      if (!searched.value) return head;
      const actorPart = actors.value.length ? ` / ${actors.value.length} 位演员` : "";
      return `${head} · ${movies.value.length} 部影片${actorPart}`;
    });
    function titleText(movie) {
      return String(movie.title || "").slice(0, 60);
    }
    function preload(list) {
      list.forEach((movie) => {
        const url = String(movie.thumb || "");
        if (!url) return;
        const image = new Image();
        image.decoding = "async";
        image.src = url;
      });
    }
    async function search(raw) {
      await session.run(raw);
    }
    function reset() {
      session.reset();
    }
    let savedNonce;
    let picked = -1;
    let offset = 0;
    const resultBody = ref(null);
    function restoreResult() {
      const panel = resultBody.value?.$el;
      if (!panel || picked < 0) return;
      panel.scrollTop = offset;
      panel.querySelectorAll(".avh-searchrow")[picked]?.focus({ preventScroll: true });
    }
    watch(
      () => [props.open, props.keyword, props.searchNonce],
      ([isOpen, kw]) => {
        if (!isOpen) {
          if (!props.suspended) reset();
          return;
        }
        const target = String(kw || "").trim();
        if (target && (savedNonce !== props.searchNonce || !activeKeyword.value)) {
          savedNonce = props.searchNonce;
          picked = -1;
          void search(target);
        }
      },
      { immediate: true }
    );
    function retry() {
      void search(activeKeyword.value);
    }
    function pickMovie(movie) {
      picked = movies.value.indexOf(movie);
      offset = resultBody.value?.$el.scrollTop || 0;
      emit("openMovie", {
        number: String(movie.number || ""),
        id: String(movie.id || ""),
        seed: seedFromCard(movie)
      });
    }
    function pickActor(name) {
      if (name) emit("openActor", name);
    }
    __expose({ search });
    return (_ctx, _cache) => {
      const _component_v_spacer = _resolveComponent("v-spacer");
      const _component_v_card_title = _resolveComponent("v-card-title");
      const _component_v_card_text = _resolveComponent("v-card-text");
      const _component_v_btn = _resolveComponent("v-btn");
      const _component_v_card_actions = _resolveComponent("v-card-actions");
      const _component_v_card = _resolveComponent("v-card");
      const _component_v_dialog = _resolveComponent("v-dialog");
      return _openBlock(), _createBlock(_component_v_dialog, {
        "model-value": _ctx.open,
        onAfterEnter: restoreResult,
        class: "avh-dialog",
        transition: "avh-dialog",
        "max-width": "920",
        scrollable: "",
        attach: "body",
        "onUpdate:modelValue": _cache[1] || (_cache[1] = (value) => {
          if (!value) emit("close");
        })
      }, {
        default: _withCtx(() => [
          _createVNode(_component_v_card, null, {
            default: _withCtx(() => [
              _createVNode(_component_v_card_title, { class: "d-flex align-center" }, {
                default: _withCtx(() => [
                  _createElementVNode("span", _hoisted_1, _toDisplayString(title.value), 1),
                  _createVNode(_component_v_spacer)
                ]),
                _: 1
              }),
              _createVNode(_component_v_card_text, {
                ref_key: "resultBody",
                ref: resultBody
              }, {
                default: _withCtx(() => [
                  _unref(loading) ? (_openBlock(), _createElementBlock("div", _hoisted_2, "正在搜索…")) : _unref(error) ? (_openBlock(), _createBlock(ErrorState, {
                    key: 1,
                    message: _unref(error),
                    retrying: _unref(loading),
                    onRetry: retry
                  }, null, 8, ["message", "retrying"])) : (_openBlock(), _createElementBlock(_Fragment, { key: 2 }, [
                    actors.value.length ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
                      _cache[2] || (_cache[2] = _createElementVNode("div", { class: "avh-search__secttl avh-hint" }, "演员", -1)),
                      _createElementVNode("div", _hoisted_3, [
                        (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(actors.value, (actor) => {
                          return _openBlock(), _createBlock(ActorRow, {
                            key: actor.name,
                            name: String(actor.name || ""),
                            zh: actor.zh || "",
                            avatar: actor.avatar || "",
                            "plugin-id": _ctx.pluginId,
                            favorited: isFavorited(String(actor.name || "")),
                            alias: aliasOf(String(actor.name || "")),
                            onSelect: pickActor
                          }, null, 8, ["name", "zh", "avatar", "plugin-id", "favorited", "alias"]);
                        }), 128))
                      ])
                    ], 64)) : _createCommentVNode("", true),
                    _unref(searched) ? (_openBlock(), _createElementBlock("div", _hoisted_4, "影片")) : _createCommentVNode("", true),
                    (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(movies.value, (movie, index) => {
                      return _openBlock(), _createElementBlock("div", {
                        key: `${movie.number}#${index}`,
                        class: "avh-searchrow",
                        title: movie.title || movie.number || "",
                        role: "button",
                        tabindex: "0",
                        "aria-label": `打开 ${movie.number || "影片"} 详情`,
                        onClick: ($event) => pickMovie(movie),
                        onKeydown: [
                          _withKeys(_withModifiers(($event) => pickMovie(movie), ["prevent"]), ["enter"]),
                          _withKeys(_withModifiers(($event) => pickMovie(movie), ["prevent"]), ["space"])
                        ]
                      }, [
                        _createElementVNode("div", _hoisted_6, [
                          _createVNode(Thumb, {
                            variant: "mini",
                            src: movie.thumb,
                            alt: String(movie.number || ""),
                            "plugin-id": _ctx.pluginId
                          }, null, 8, ["src", "alt", "plugin-id"])
                        ]),
                        _createElementVNode("div", _hoisted_7, [
                          _createElementVNode("div", _hoisted_8, _toDisplayString(movie.number), 1),
                          _createElementVNode("div", _hoisted_9, [
                            _createElementVNode("span", null, _toDisplayString(movie.actor || "—") + " · " + _toDisplayString(movie.date || "") + " · 🧲 " + _toDisplayString(movie.magnets || 0), 1),
                            movie.cnsub ? (_openBlock(), _createElementBlock("span", _hoisted_10, "中字")) : _createCommentVNode("", true),
                            movie.uncensored ? (_openBlock(), _createElementBlock("span", _hoisted_11, "破解")) : _createCommentVNode("", true),
                            movie.lib ? (_openBlock(), _createElementBlock("span", _hoisted_12, "已入库")) : _createCommentVNode("", true),
                            stateTag(movie) ? (_openBlock(), _createElementBlock("span", {
                              key: 3,
                              class: _normalizeClass(["avh-tag", tagClass(stateTag(movie)?.tone || "")]),
                              title: stateTag(movie)?.tooltip || ""
                            }, _toDisplayString(stateTag(movie)?.text || ""), 11, _hoisted_13)) : _createCommentVNode("", true)
                          ]),
                          _createElementVNode("div", _hoisted_14, _toDisplayString(titleText(movie)), 1)
                        ]),
                        _cache[3] || (_cache[3] = _createElementVNode("span", { class: "avh-hint" }, "查看 ›", -1))
                      ], 40, _hoisted_5);
                    }), 128)),
                    _unref(searched) && !movies.value.length ? (_openBlock(), _createElementBlock("div", _hoisted_15, "没有匹配的影片")) : _createCommentVNode("", true),
                    !_unref(searched) ? (_openBlock(), _createBlock(EmptyState, {
                      key: 3,
                      text: "输入番号或演员名后点「搜索」"
                    })) : _createCommentVNode("", true)
                  ], 64))
                ]),
                _: 1
              }, 512),
              _createVNode(_component_v_card_actions, null, {
                default: _withCtx(() => [
                  _createVNode(_component_v_spacer),
                  _createVNode(_component_v_btn, {
                    color: "error",
                    variant: "outlined",
                    onClick: _cache[0] || (_cache[0] = ($event) => emit("close"))
                  }, {
                    default: _withCtx(() => _cache[4] || (_cache[4] = [
                      _createTextVNode("关闭")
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
      }, 8, ["model-value"]);
    };
  }
});

const SearchDialog = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-033f7a23"]]);

export { SearchDialog as default };
