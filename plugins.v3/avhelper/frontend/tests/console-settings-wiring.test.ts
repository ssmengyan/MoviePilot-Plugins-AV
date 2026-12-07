/**
 * 设置窗口的**接线**契约（FND-005 ④⑤ + FND-006 的让位闸）。
 *
 * 这几条只能盯源码：`.vue` 在 node 环境挂不上（见 `vitest.config.ts`），而它们恰恰是
 * "状态机对不对"之外最容易回退的部分 —— 旧实现就是在 `loadDraft()` 返回**之前**把
 * `draftLoaded` 置了 true，以及用 `v-model` 直接开合弹窗（点遮罩绕过了未保存提示）。
 *
 * 行为断言在别处：草稿机的冻结快照/轮询/重试见 `settings-draft.test.ts`，
 * Esc 栈的顺序语义见 `esc-stack.test.ts`。
 */
import { describe, expect, it } from 'vitest'

import consoleSrc from '../src/components/Console.vue?raw'

describe('设置窗口：加载失败、关闭提示与保存对账（源码契约）', () => {
  it('draftLoaded 只由草稿层在加载成功后置位（不再"先置位再加载"）', () => {
    // 草稿层的成功标记
    expect(consoleSrc).toContain('loaded: draftLoaded')
    // 旧 bug：赋值语句 `draftLoaded = true` 出现在 load 之前
    expect(consoleSrc).not.toContain('draftLoaded = true')
    expect(consoleSrc).toContain('if (!draftLoaded.value && !draftInFlight)')
    expect(consoleSrc).toContain('await loadDraft()')
  })

  it('错误条带「重试」出口', () => {
    expect(consoleSrc).toContain('@click="retryDraft"')
    expect(consoleSrc).toContain('function retryDraft()')
  })

  it('关闭弹窗先检查未保存改动，确认后才 reset 并关闭', () => {
    expect(consoleSrc).toContain('async function closeSettings(force = false)')
    expect(consoleSrc).toContain('if (!force && (dirty.value || btSourcesDirty.value))')
    expect(consoleSrc).toContain('draft.reset()')
    expect(consoleSrc).toContain('resetBtSourcesDraft()')
  })

  it('Esc / 点遮罩 / 右上 × 都走 closeSettings（弹窗受控，不用 v-model 直接写状态）', () => {
    expect(consoleSrc).not.toContain('v-model="settingsOpen"')
    expect(consoleSrc).toContain(':model-value="settingsOpen"')
    expect(consoleSrc).toContain('@update:model-value="(value: any) => { if (!value) void closeSettings() }"')
    expect(consoleSrc).toContain('@click="closeSettings()"')
  })

  it('./Config 保存后读回对账，宿主没落库就抛错（不再无条件报「已保存」）', () => {
    expect(consoleSrc).toContain('confirmHostConfigSaved({')
    expect(consoleSrc).toContain("throw new Error('宿主没有确认这次保存")
    // 宿主配置的读回入口存在（对账用它）
    expect(consoleSrc).toContain('async function readHostConfig(')
  })

  it('设置窗口打开时挂 Esc 让位闸（详情抽屉那层不许吃掉这次按键）', () => {
    expect(consoleSrc).toContain('useEscBarrier(() => settingsOpen.value)')
  })
})
