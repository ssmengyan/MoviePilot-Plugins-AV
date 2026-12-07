/**
 * FND-015：栏目滚动位置记忆的两条边界。
 *
 * 用假 `window` / `document` / `requestAnimationFrame`（node 环境没有 DOM）直接跑
 * 真实实现里的 `saveSectionScroll()` / `restoreSectionScroll()`：
 * 1. 切向**没访问过**的栏目必须归零（共享滚动容器不能停在上一个栏目的偏移）；
 * 2. 快速 A → B → C 时，B 没跑完的逐帧还原必须被取消，最终停在 C 的位置。
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  __resetSectionScroll,
  forgetSectionScroll,
  restoreSectionScroll,
  saveSectionScroll,
} from '../src/composables/sectionScroll'

interface FakeWindow {
  scrollY: number
  maxScroll: number
  scrollTo: (x: number, y: number) => void
  requestAnimationFrame: (cb: () => void) => number
  cancelAnimationFrame: (id: number) => void
  getComputedStyle: () => { overflowY: string }
}

let fakeWindow: FakeWindow
let callbacks: Map<number, () => void>
let nextId: number

/** 跑一帧：取出当前排队的全部回调依次执行（回压里再排的留到下一帧）。 */
function flushFrame(): void {
  const batch = [...callbacks.entries()]
  callbacks.clear()
  batch.forEach(([, cb]) => cb())
}

function flushAll(rounds = 8): void {
  for (let i = 0; i < rounds; i += 1) {
    if (!callbacks.size) return
    flushFrame()
  }
}

beforeEach(() => {
  callbacks = new Map()
  nextId = 0
  fakeWindow = {
    scrollY: 0,
    maxScroll: Number.POSITIVE_INFINITY,
    scrollTo(_x: number, y: number): void {
      fakeWindow.scrollY = Math.max(0, Math.min(y, fakeWindow.maxScroll))
    },
    requestAnimationFrame(cb: () => void): number {
      nextId += 1
      callbacks.set(nextId, cb)
      return nextId
    },
    cancelAnimationFrame(id: number): void {
      callbacks.delete(id)
    },
    getComputedStyle: () => ({ overflowY: 'visible' }),
  }
  vi.stubGlobal('window', fakeWindow)
  vi.stubGlobal('document', {
    body: {},
    documentElement: { scrollTop: 0 },
  })
  __resetSectionScroll()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('saveSectionScroll', () => {
  it('记下当前位置；回到顶部时删掉记忆', () => {
    fakeWindow.scrollY = 640
    saveSectionScroll('discover', null)
    fakeWindow.scrollY = 0
    saveSectionScroll('discover', null)

    // 记忆被删掉后，切回这一栏应该回到顶部（下面 restore 会用 0 写一次）
    restoreSectionScroll('discover', null)
    expect(fakeWindow.scrollY).toBe(0)
  })

  it('空 key 是空操作', () => {
    fakeWindow.scrollY = 100
    saveSectionScroll('', null)
    restoreSectionScroll('', null)
    expect(fakeWindow.scrollY).toBe(0)
  })
})

describe('restoreSectionScroll', () => {
  it('没访问过的栏目：立即归零，不停在上一个栏目的偏移', () => {
    fakeWindow.scrollY = 900          // 当前还停在别的栏目滚到的地方
    restoreSectionScroll('library', null)

    expect(fakeWindow.scrollY).toBe(0)
    expect(callbacks.size).toBe(0)    // 归零是同步最终位置，不排队
  })

  it('访问过的栏目：还原到记录的位置', () => {
    fakeWindow.scrollY = 420
    saveSectionScroll('history', null)

    fakeWindow.scrollY = 0
    restoreSectionScroll('history', null)
    flushAll()

    expect(fakeWindow.scrollY).toBe(420)
    expect(callbacks.size).toBe(0)
  })

  it('内容还没铺满导致被夹小：逐帧重试补上，帧用完就停', () => {
    fakeWindow.scrollY = 1200
    saveSectionScroll('pt', null)

    fakeWindow.scrollY = 0
    fakeWindow.maxScroll = 300        // 第一帧只够滚到 300
    restoreSectionScroll('pt', null, 2)
    flushFrame()
    expect(fakeWindow.scrollY).toBe(300)
    expect(callbacks.size).toBe(1)    // 还差 900，继续补

    fakeWindow.maxScroll = 1200       // 图片/补图之后高度够了
    flushAll()
    expect(fakeWindow.scrollY).toBe(1200)
    expect(callbacks.size).toBe(0)
  })

  it('快速 A → B → C：B 未跑完的帧被取消，最终停在 C（不跳回 B）', () => {
    fakeWindow.scrollY = 200
    saveSectionScroll('b', null)
    fakeWindow.scrollY = 350
    saveSectionScroll('c', null)

    fakeWindow.scrollY = 0
    restoreSectionScroll('b', null)   // 先切到 B：排了一帧
    expect(callbacks.size).toBe(1)
    restoreSectionScroll('c', null)   // 立刻又切到 C：B 的那一帧必须作废

    flushAll()
    expect(fakeWindow.scrollY).toBe(350)
    expect(callbacks.size).toBe(0)    // 没有遗留帧（否则它还会把位置写回 200）
  })

  it('forgetSectionScroll 之后再切回来：归零', () => {
    fakeWindow.scrollY = 500
    saveSectionScroll('actors', null)
    forgetSectionScroll('actors')

    fakeWindow.scrollY = 500
    restoreSectionScroll('actors', null)
    expect(fakeWindow.scrollY).toBe(0)
  })
})
