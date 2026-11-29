import {
  computed,
  defineAsyncComponent,
  defineComponent,
  h,
  provide,
  ref,
  type Component,
} from 'vue'
import AsyncLoading from '../components/common/AsyncLoading.vue'
import AsyncLoadError from '../components/common/AsyncLoadError.vue'
import { ASYNC_RETRY_KEY } from './asyncRetryKey'

/**
 * 按需拆包组件的外层边界（替代裸 `defineAsyncComponent`）。
 *
 * 裸写法的两个缺陷：① 分包加载失败时静默渲染成空白，没有占位也没有错误提示；② Vue 的
 * 异步包装器把失败结果缓存住，后续点击只更新属性、不再调用加载器 —— 详情抽屉、顶栏搜索、
 * 通知抽屉这三个由 `*EverOpened` 常驻挂载的弹层，一次失败即在整个页面生命周期内无法打开。
 *
 * 这里做三件事：
 * - `delay: 150` 的轻量加载占位（`AsyncLoading.vue`）；
 * - `errorComponent`（`AsyncLoadError.vue`）给出可照做的提示；
 * - 失败态下点「重试」递增 `attempt`，**重新创建异步组件定义并换挂载键**，加载器因此
 *   必然再跑一次（Vue 只在实例首次 setup 时调用加载器，换定义才会重建实例）。
 *
 * `onError` 里的自动重试只覆盖偶发网络中断：连续三次失败后交给错误态，避免无限重试。
 */
export function definePluginAsync(loader: () => Promise<Component>): Component {
  return defineComponent({
    name: 'AvhAsyncBoundary',
    // 属性由下面显式转发给内层组件；开着自动继承会把同一批属性应用两次。
    inheritAttrs: false,
    setup(_, { attrs }) {
      const attempt = ref(0)
      provide(ASYNC_RETRY_KEY, () => {
        attempt.value += 1
      })

      const inner = computed<Component>(() => defineAsyncComponent({
        loader,
        delay: 150,
        timeout: 30000,
        loadingComponent: AsyncLoading,
        errorComponent: AsyncLoadError,
        onError(_error, retry, fail, attempts) {
          if (attempts <= 3) retry()
          else fail()
        },
      }))

      return () => h(inner.value, { ...attrs, key: attempt.value })
    },
  })
}
