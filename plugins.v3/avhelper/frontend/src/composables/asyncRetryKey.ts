/**
 * 异步组件错误态的重试通道（`injection key`）。
 *
 * 单独成文件是为了避开循环导入：`asyncComponent.ts` 要导入错误态组件，错误态组件又要
 * 取这个 key —— 放在 `asyncComponent.ts` 里会形成 `asyncComponent → AsyncLoadError →
 * asyncComponent` 的环。
 */
export const ASYNC_RETRY_KEY = Symbol('avh-async-retry')
