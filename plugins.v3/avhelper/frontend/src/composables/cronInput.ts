/**
 * 「通知 · 时间频率（CRON）」输入框的状态机（FND-007）。
 *
 * 旧实现在输入框的 `@update:model-value` 里直接把值归一后写进草稿：用户一清空，
 * 归一结果就是空串，于是回填默认值 —— 想"清空再重敲"根本做不到。
 *
 * 现在的口径（与任务的验收要求一一对应）：
 * - **本地文本与归一化分开**：`text` 是输入框里原样的文本，允许空串 / 打了一半的中间态；
 * - 只有**可提交的 5 段**才推进草稿（`patch`）；空串/半截值只留在 `text`；
 * - 失焦时：合法 → 归一后推进草稿；**空串 → 恢复草稿当前值**（当成取消这次编辑，不误伤
 *   一条自定义时间表）；非空但非法 → 回落默认值并推进草稿（与后端 `pick_cron()` 同口径）；
 * - 草稿从别处变化（保存、重置、`/notify` 重读）时，归一后与输入框相同就不动（不抢光标），
 *   输入框正被聚焦时也不回填。
 *
 * 抽成 composable 而不留在组件里：组件在 node 环境挂不上，这段状态机却是验收的重点。
 */
import { computed, ref, watch, type ComputedRef, type Ref } from 'vue'

import { NOTIFY_DEFAULTS, cronReady, normalizeCron } from '../components/settings/panels'

export interface CronInputOptions {
  /** 草稿里当前生效的 cron（`view.notifyCron`）。 */
  current: () => string
  /** 把一次"可提交"的修改推进草稿。 */
  patch: (cron: string) => void
}

export interface CronInput {
  /** 输入框里的本地文本。 */
  text: Ref<string>
  /** 是否是可提交的 5 段（空串不算"错"，只是还没写完）。 */
  valid: ComputedRef<boolean>
  /** 要不要现在就标红（用户摸过、非空、段数不对）。 */
  error: ComputedRef<boolean>
  /** 输入框 `@update:model-value`。 */
  input: (value: unknown) => void
  focus: () => void
  blur: () => void
  /** 预置按钮（点一下填进去，可直接保存）。 */
  apply: (value: string) => void
}

export function useCronInput(options: CronInputOptions): CronInput {
  const text = ref(normalizeCron(options.current()) || NOTIFY_DEFAULTS.notifyCron)
  const editing = ref(false)
  const touched = ref(false)

  watch(
    () => options.current(),
    (value) => {
      if (normalizeCron(text.value) === value) return
      if (editing.value) return
      text.value = value
    },
  )

  const valid = computed(() => cronReady(text.value))
  const error = computed(
    () => touched.value && Boolean(normalizeCron(text.value)) && !valid.value,
  )

  function input(value: unknown): void {
    touched.value = true
    text.value = String(value ?? '')
    // 只把「能提交的值」推进草稿：空串 / 半截值不变成一次 patch（否则又会被回填）。
    if (cronReady(text.value)) options.patch(normalizeCron(text.value))
  }

  function focus(): void {
    editing.value = true
  }

  function blur(): void {
    editing.value = false
    const value = normalizeCron(text.value)
    if (cronReady(value)) {
      text.value = value
      options.patch(value)
      return
    }
    if (!value) {
      // 清空后直接离开：当成「取消这次编辑」，恢复草稿里当前生效的值。
      text.value = normalizeCron(options.current()) || NOTIFY_DEFAULTS.notifyCron
      return
    }
    // 写了一半的非法值：失焦回落到默认值（与后端 pick_cron() 的兜底同一口径）。
    text.value = NOTIFY_DEFAULTS.notifyCron
    options.patch(NOTIFY_DEFAULTS.notifyCron)
  }

  function apply(value: string): void {
    text.value = normalizeCron(value)
    options.patch(text.value)
  }

  return { text, valid, error, input, focus, blur, apply }
}
