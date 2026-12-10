import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { a as accessibleLabel } from './a11y-e1dxR9Vy.js';
import { T as Thumb } from './Thumb-QDPQfNml.js';
import { s as safeUrl } from './safeUrl-DQNyFKuT.js';
import { a as seenBadge } from './filmMemory-bAgBG8op.js';
import { _ as _export_sfc } from './_plugin-vue_export-helper-pcqpp-6-.js';

const {defineComponent:_defineComponent} = await importShared('vue');

const {createVNode:_createVNode,openBlock:_openBlock,createElementBlock:_createElementBlock,createCommentVNode:_createCommentVNode,createElementVNode:_createElementVNode,toDisplayString:_toDisplayString,normalizeClass:_normalizeClass,renderSlot:_renderSlot,withModifiers:_withModifiers,Fragment:_Fragment,withKeys:_withKeys} = await importShared('vue');

const _hoisted_1 = ["title", "aria-label"];
const _hoisted_2 = { class: "avh-card__badges" };
const _hoisted_3 = { class: "avh-card__badges-group" };
const _hoisted_4 = {
  key: 0,
  class: "avh-badge avh-badge--cn"
};
const _hoisted_5 = {
  key: 1,
  class: "avh-badge avh-badge--uc"
};
const _hoisted_6 = {
  key: 2,
  class: "avh-badge avh-badge--new"
};
const _hoisted_7 = { class: "avh-card__badges-group avh-card__badges-group--state" };
const _hoisted_8 = {
  key: 0,
  class: "avh-badge avh-badge--lib"
};
const _hoisted_9 = ["title"];
const _hoisted_10 = {
  key: 2,
  class: "avh-badge avh-badge--ver"
};
const _hoisted_11 = {
  key: 0,
  class: "avh-card__overlay"
};
const _hoisted_12 = { class: "avh-card__meta" };
const _hoisted_13 = { class: "avh-card__num" };
const _hoisted_14 = { class: "avh-card__sub" };
const _hoisted_15 = { key: 0 };
const _hoisted_16 = { key: 1 };
const _hoisted_17 = { class: "avh-card__sub" };
const _hoisted_18 = ["title"];
const _hoisted_19 = ["href"];
const {computed} = await importShared('vue');
const _sfc_main = /* @__PURE__ */ _defineComponent({
  __name: "NumCard",
  props: {
    movie: {},
    pluginId: { default: "" },
    actorFavorited: { type: Boolean, default: false },
    mode: { default: "rank" },
    versionBadge: { default: "" }
  },
  emits: ["select", "hover"],
  setup(__props, { emit: __emit }) {
    const props = __props;
    const emit = __emit;
    const number = () => String(props.movie.number || "");
    const id = () => String(props.movie.id || "");
    const cardCover = () => String(props.movie.cover || props.movie.thumb || "");
    const library = () => props.mode === "library";
    const durationText = () => {
      const value = props.movie.duration;
      return value ? `${value}′` : "";
    };
    const addedText = () => {
      const day = String(props.movie.addedAt || "").slice(0, 10);
      return day ? `入库 ${day}` : "";
    };
    const fileName = () => String(props.movie.lib?.path || "").replace(/\\/g, "/").split("/").pop() || "";
    const actorLine = () => {
      const list = props.movie.actors;
      if (Array.isArray(list)) {
        const names = list.map((row) => String((row || {}).name || (row || {}).zh || "").trim()).filter(Boolean);
        if (names.length) return names.join(" / ");
      }
      return String(props.movie.actor || "") || "—";
    };
    const libBodyText = () => String(props.movie.title || "") || fileName();
    const watchUrl = () => safeUrl(props.movie.lib?.url);
    const stateBadge = computed(() => seenBadge(props.movie));
    function badgeClass(tone) {
      if (tone === "downloading") return "avh-badge--dlg";
      if (tone === "downloaded") return "avh-badge--dl";
      if (tone === "discarded") return "avh-badge--disc";
      if (tone === "emby_deleted") return "avh-badge--del";
      return "avh-badge--seen";
    }
    function selectCard() {
      emit("select", { number: number(), id: id() });
    }
    const cardLabel = computed(() => accessibleLabel("打开影片详情", number(), props.movie.title));
    const dimmed = computed(() => {
      if (props.movie.lib) return false;
      const badge = stateBadge.value;
      return !!badge && badge.tone !== "downloading";
    });
    return (_ctx, _cache) => {
      return _openBlock(), _createElementBlock("div", {
        class: _normalizeClass(["avh-card", { "avh-card--dim": dimmed.value }]),
        title: _ctx.movie.title || number(),
        role: "button",
        tabindex: "0",
        "aria-label": cardLabel.value,
        onClick: _cache[1] || (_cache[1] = ($event) => selectCard()),
        onKeydown: [
          _cache[2] || (_cache[2] = _withKeys(_withModifiers(($event) => selectCard(), ["self", "prevent"]), ["enter"])),
          _cache[3] || (_cache[3] = _withKeys(_withModifiers(($event) => selectCard(), ["self", "prevent"]), ["space"]))
        ],
        onMouseenter: _cache[4] || (_cache[4] = ($event) => emit("hover", { number: number(), id: id() }))
      }, [
        _createElementVNode("div", {
          class: _normalizeClass(["avh-card__thumb", { "avh-card__thumb--spread": !!_ctx.movie.cover }])
        }, [
          _createVNode(Thumb, {
            variant: "thumb",
            src: cardCover(),
            alt: number(),
            "plugin-id": _ctx.pluginId
          }, null, 8, ["src", "alt", "plugin-id"]),
          _createElementVNode("div", _hoisted_2, [
            _createElementVNode("div", _hoisted_3, [
              _ctx.movie.cnsub ? (_openBlock(), _createElementBlock("span", _hoisted_4, "中字")) : _createCommentVNode("", true),
              _ctx.movie.uncensored ? (_openBlock(), _createElementBlock("span", _hoisted_5, "破解")) : _createCommentVNode("", true),
              _ctx.actorFavorited ? (_openBlock(), _createElementBlock("span", _hoisted_6, "⭐已收藏演员")) : _createCommentVNode("", true)
            ]),
            _createElementVNode("div", _hoisted_7, [
              _ctx.movie.lib ? (_openBlock(), _createElementBlock("span", _hoisted_8, "✔已入库")) : _createCommentVNode("", true),
              stateBadge.value ? (_openBlock(), _createElementBlock("span", {
                key: 1,
                class: _normalizeClass(["avh-badge", badgeClass(stateBadge.value.tone)]),
                title: stateBadge.value.tooltip
              }, _toDisplayString(stateBadge.value.text), 11, _hoisted_9)) : _createCommentVNode("", true),
              _ctx.versionBadge ? (_openBlock(), _createElementBlock("span", _hoisted_10, _toDisplayString(_ctx.versionBadge), 1)) : _createCommentVNode("", true)
            ])
          ]),
          _ctx.$slots.overlay ? (_openBlock(), _createElementBlock("div", _hoisted_11, [
            _renderSlot(_ctx.$slots, "overlay", {}, void 0, true)
          ])) : _createCommentVNode("", true)
        ], 2),
        _createElementVNode("div", _hoisted_12, [
          _createElementVNode("div", _hoisted_13, _toDisplayString(number()), 1),
          _createElementVNode("div", _hoisted_14, [
            _createElementVNode("span", null, _toDisplayString(actorLine()), 1),
            library() ? (_openBlock(), _createElementBlock("span", _hoisted_15, _toDisplayString(addedText()), 1)) : (_openBlock(), _createElementBlock("span", _hoisted_16, "🧲 " + _toDisplayString(_ctx.movie.magnets || 0), 1))
          ]),
          _createElementVNode("div", _hoisted_17, [
            library() ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
              _createElementVNode("span", {
                title: String(_ctx.movie.lib?.path || "")
              }, _toDisplayString(libBodyText()), 9, _hoisted_18),
              watchUrl() ? (_openBlock(), _createElementBlock("a", {
                key: 0,
                class: "avh-card__watch",
                href: watchUrl(),
                target: "_blank",
                rel: "noopener",
                title: "在 Emby（MB）里观看",
                onClick: _cache[0] || (_cache[0] = _withModifiers(() => {
                }, ["stop"]))
              }, "▶ 观看", 8, _hoisted_19)) : _createCommentVNode("", true)
            ], 64)) : (_openBlock(), _createElementBlock(_Fragment, { key: 1 }, [
              _createElementVNode("span", null, _toDisplayString(_ctx.movie.date || ""), 1),
              _createElementVNode("span", null, _toDisplayString(durationText()), 1)
            ], 64))
          ])
        ])
      ], 42, _hoisted_1);
    };
  }
});

const NumCard = /* @__PURE__ */ _export_sfc(_sfc_main, [["__scopeId", "data-v-25817a60"]]);

export { NumCard as N };
