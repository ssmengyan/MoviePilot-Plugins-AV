function resolveApi(source) {
  const value = typeof source === "function" ? source() : source;
  return value && typeof value.get === "function" ? value : NOOP_API;
}
const NOOP_API = {
  get: () => Promise.reject(new Error("宿主 api 不可用")),
  post: () => Promise.reject(new Error("宿主 api 不可用"))
};
function noop() {
}
function unwrap(res) {
  if (res && typeof res === "object" && !Array.isArray(res) && "data" in res && "success" in res) {
    return res.data;
  }
  return res;
}
function apiMessage(res) {
  if (!res || typeof res !== "object") return "";
  for (const key of ["message", "detail", "msg", "error"]) {
    const value = res[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}
function errorText(err) {
  const fromPayload = apiMessage(err?.payload) || apiMessage(err?.response?.data);
  if (fromPayload) return fromPayload;
  const message = err?.message;
  return typeof message === "string" && message.trim() ? message.trim() : String(err ?? "未知错误");
}
function hostToast(toast) {
  return {
    success: typeof toast?.success === "function" ? toast.success.bind(toast) : noop,
    info: typeof toast?.info === "function" ? toast.info.bind(toast) : noop,
    warning: typeof toast?.warning === "function" ? toast.warning.bind(toast) : noop,
    error: typeof toast?.error === "function" ? toast.error.bind(toast) : noop
  };
}
function bindPluginApi(api, pluginId) {
  const id = String(pluginId || "").trim();
  if (!id) return api;
  const head = "plugin/";
  const prefix = `${head}${id}/`;
  function one(path) {
    if (typeof path !== "string") return path;
    if (!path.startsWith(head) || path.startsWith(prefix)) return path;
    return prefix + path.slice(head.length);
  }
  function oneConfig(config) {
    if (!config || typeof config !== "object") return config;
    const url = config.url;
    const next = one(url);
    return next === url ? config : { ...config, url: next };
  }
  const bound = {
    get: (url, config) => api.get(one(url), config),
    post: (url, data, config) => api.post(one(url), data, config)
  };
  if (api.put) {
    bound.put = (url, data, config) => api.put(one(url), data, config);
  }
  if (api.delete) {
    bound.delete = (url, config) => api.delete(one(url), config);
  }
  if (api.request) {
    bound.request = (config) => api.request(oneConfig(config));
  }
  return bound;
}
function usePluginApi(api, toast) {
  const t = hostToast(toast);
  async function get(path, config) {
    return unwrap(await api.get(`plugin/${path}`, config));
  }
  async function getRaw(path, config) {
    return await api.get(`plugin/${path}`, config);
  }
  async function post(path, data) {
    return await api.post(`plugin/${path}`, data);
  }
  return { get, getRaw, post, toast: t };
}

export { usePluginApi as a, apiMessage as b, bindPluginApi as c, errorText as e, hostToast as h, resolveApi as r, unwrap as u };
