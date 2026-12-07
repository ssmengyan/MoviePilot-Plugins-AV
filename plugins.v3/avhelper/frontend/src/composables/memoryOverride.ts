/**
 * 影片记忆的**就地覆盖表**（FND-013 修复的一部分）。
 *
 * 详情抽屉标记 / 忘掉记忆后不重拉详情，而是把返回的 `seen` 写进一张覆盖表，
 * 由 `currentSeen` 优先读它。以前这张表的键来自 `movie.number`（详情载荷里的番号），
 * 读却用 `props.number`（打开抽屉时传进来的番号）—— 两个写法不同的同一个番号
 * （`ipx-001` / `IPX-001` / 带空格）就永远读不到刚写进去的那条，
 * 症状是"标完不收藏，徽标还停在原状态"。
 *
 * 这里把键统一成后端同一套 `normKey()`（去分隔符、大写、抹数字段前导零），
 * 写与读必然落在同一个键上；后端收到的 `number` 仍然是原始写法，不受影响。
 */
import { ref, type Ref } from 'vue'
import { normKey } from './downloadHistory'
import type { SeenInfo } from './filmMemory'

export interface MemoryOverride {
  /** 归一后的番号 → `seen`（`null` = 已忘掉记录）。 */
  values: Ref<Record<string, SeenInfo | null>>
  /** 归一后的键（空番号返回空串）。 */
  keyOf: (number: unknown) => string
  /** 有没有覆盖；返回 `undefined` 表示"没写过"，与写入 `null`（已忘掉）区分。 */
  get: (number: unknown) => SeenInfo | null | undefined
  has: (number: unknown) => boolean
  /** 是不是"已忘掉"（写入过 `null`）。 */
  isForgotten: (number: unknown) => boolean
  /** 写入一条覆盖（`seen=null` 表示忘掉）。 */
  apply: (number: unknown, seen: SeenInfo | null) => void
}

/** 归一化一个番号；`normKey` 把纯符号串抹成空串时退回原文（别把键抹没了）。 */
export function memoryKeyOf(number: unknown): string {
  return normKey(number) || String(number ?? '').trim()
}

/** 造一份覆盖表（每个详情抽屉实例一份，换片互不影响）。 */
export function createMemoryOverride(): MemoryOverride {
  const values = ref<Record<string, SeenInfo | null>>({})

  function keyOf(number: unknown): string {
    return memoryKeyOf(number)
  }

  function has(number: unknown): boolean {
    const key = keyOf(number)
    return !!key && Object.prototype.hasOwnProperty.call(values.value, key)
  }

  return {
    values,
    keyOf,
    has,
    get(number: unknown): SeenInfo | null | undefined {
      const key = keyOf(number)
      if (!key || !Object.prototype.hasOwnProperty.call(values.value, key)) return undefined
      return values.value[key]
    },
    isForgotten(number: unknown): boolean {
      return has(number) && values.value[keyOf(number)] === null
    },
    apply(number: unknown, seen: SeenInfo | null): void {
      const key = keyOf(number)
      if (!key) return
      values.value = { ...values.value, [key]: seen }
    },
  }
}
