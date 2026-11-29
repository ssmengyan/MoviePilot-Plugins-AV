import { defineConfig } from 'vitest/config'

/**
 * 前端单测（0.9.3 D2）。
 *
 * 以纯函数与状态逻辑为主（`normKey`、`settingsModel` 的归一化、A4 的序号闸、`safeUrl`）；
 * 组件级回归走 `createRenderer` 自建宿主节点树（见 `tests/async-component.test.ts`），
 * 不依赖 DOM 与 jsdom。真实宿主里的回归仍走 `_tmp/fe-host/` 的迷你宿主 + Playwright
 * （见 `docs/agent/testing.md`）。
 *
 * 不挂载 `.vue`：node 环境下单文件组件会被按 SSR 方式编译，因此组件用例对加载态与错误态
 * 用最小替身（`vi.mock`），只校验边界组件对外的契约。
 */
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
})
