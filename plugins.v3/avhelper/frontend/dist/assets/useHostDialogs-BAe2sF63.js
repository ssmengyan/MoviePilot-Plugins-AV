import { importShared } from './__federation_fn_import-JrT3xvdd.js';

const {inject} = await importShared('vue');

function useHostConfirm() {
  const injected = inject("moviepilot:confirm", null);
  return async function confirm(options) {
    if (typeof injected === "function") {
      const result = await injected(options);
      return result === true;
    }
    const text = [options?.title, options?.content].filter(Boolean).join("\n\n");
    return typeof window !== "undefined" && typeof window.confirm === "function" ? window.confirm(text || "确认继续？") : false;
  };
}

export { useHostConfirm as u };
