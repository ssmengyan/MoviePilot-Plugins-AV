/**
 * 详情抽屉三态状态机（`src/composables/detailDrawerState.ts`）的状态迁移。
 *
 * 断言的是**形态与标记**，不是渲染结果：每个用例只做一串动作，然后检查
 * `mode` / `dockedSession` / `dockReason` / `isOpen` / `isDocked`。
 * 组件（`DetailDrawer.vue` / `Console.vue`）只读这些值决定画什么，所以锁住这里
 * 就等于锁住"抽屉什么时候展开、什么时候留侧签、什么时候彻底关掉"。
 */
import { describe, expect, it } from 'vitest'

import {
  createDetailDrawerState,
  normalizeDrawerNumber,
} from '../src/composables/detailDrawerState'

/** 条目一（列表卡片里常见的大写带连字符写法）。 */
const ITEM_001 = 'ITEM-001'
/** 条目二。 */
const ITEM_002 = 'ITEM-002'

/** 造一个已经展开 ITEM-001 的状态机（多数用例的共同起点）。 */
function openedState(number = ITEM_001) {
  const state = createDetailDrawerState()
  state.openMovie({ number })
  return state
}

describe('normalizeDrawerNumber（番号归一）', () => {
  it('去首尾空白并统一大写，只用于比较', () => {
    expect(normalizeDrawerNumber('  item-001 ')).toBe('ITEM-001')
    expect(normalizeDrawerNumber('ITEM-001')).toBe('ITEM-001')
    expect(normalizeDrawerNumber('')).toBe('')
    expect(normalizeDrawerNumber(undefined as unknown as string)).toBe('')
  })
})

describe('初始态', () => {
  it('默认是 closed，既不展开也不停靠', () => {
    const state = createDetailDrawerState()
    expect(state.mode.value).toBe('closed')
    expect(state.isOpen.value).toBe(false)
    expect(state.isDocked.value).toBe(false)
    expect(state.everOpened.value).toBe(false)
    expect(state.number.value).toBe('')
    expect(state.id.value).toBe('')
    expect(state.seed.value).toBeNull()
    expect(state.dockedSession.value).toBe(false)
    expect(state.dockReason.value).toBeNull()
  })
})

describe('openMovie（打开某一部）', () => {
  it('进入 open 并记录 number / id / seed，seed 补齐 number', () => {
    const state = createDetailDrawerState()
    const ok = state.openMovie({
      number: ` ${ITEM_001} `,
      id: '12345',
      seed: { title: '示例标题' },
    })
    expect(ok).toBe(true)
    expect(state.mode.value).toBe('open')
    expect(state.isOpen.value).toBe(true)
    expect(state.isDocked.value).toBe(false)
    expect(state.everOpened.value).toBe(true)
    expect(state.number.value).toBe(ITEM_001)
    expect(state.id.value).toBe('12345')
    expect(state.seed.value).toEqual({ title: '示例标题', number: ITEM_001 })
  })

  it('番号为空（含全空白）时忽略，状态一点不动', () => {
    const state = createDetailDrawerState()
    expect(state.openMovie({ number: '   ' })).toBe(false)
    expect(state.openMovie({})).toBe(false)
    expect(state.mode.value).toBe('closed')
    expect(state.everOpened.value).toBe(false)
    expect(state.number.value).toBe('')
    expect(state.seed.value).toBeNull()
  })

  it('不带 seed 时 seed 为 null（老调用方只给 number / id 也照常工作）', () => {
    const state = createDetailDrawerState()
    state.openMovie({ number: ITEM_001, id: '1' })
    expect(state.seed.value).toBeNull()
    expect(state.id.value).toBe('1')
  })
})

describe('dismissBackdropOrEsc（点遮罩 / 按 Esc）', () => {
  it('未进入往返会话时直接回到 closed，不留侧签', () => {
    const state = openedState()
    state.dismissBackdropOrEsc()
    expect(state.mode.value).toBe('closed')
    expect(state.isOpen.value).toBe(false)
    expect(state.isDocked.value).toBe(false)
    expect(state.dockedSession.value).toBe(false)
  })

  it('不在 open 态时调用不改动停靠状态', () => {
    const state = openedState()
    state.dockDrawer('manual')
    state.dismissBackdropOrEsc()
    expect(state.mode.value).toBe('docked')
    expect(state.dockedSession.value).toBe(true)
    expect(state.dockReason.value).toBe('manual')
  })
})

describe('dockDrawer / reopenDocked（收起成侧签与拉回来）', () => {
  it('dockDrawer() 默认按 manual 停靠并标记往返会话', () => {
    const state = openedState()
    state.dockDrawer()
    expect(state.mode.value).toBe('docked')
    expect(state.isDocked.value).toBe(true)
    expect(state.isOpen.value).toBe(false)
    expect(state.dockedSession.value).toBe(true)
    expect(state.dockReason.value).toBe('manual')
  })

  it('没有番号时停靠退化为 closed（不会出现无主侧签）', () => {
    const state = createDetailDrawerState()
    state.dockDrawer('manual')
    expect(state.mode.value).toBe('closed')
    expect(state.isDocked.value).toBe(false)
  })

  it('reopenDocked() 重新打开同一条并保留会话，此后 Esc 柔和退回停靠', () => {
    const state = openedState()
    state.dockDrawer('manual')
    expect(state.reopenDocked()).toBe(true)
    expect(state.mode.value).toBe('open')
    expect(state.number.value).toBe(ITEM_001)
    expect(state.dockedSession.value).toBe(true)
    expect(state.dockReason.value).toBe('manual')

    state.dismissBackdropOrEsc()
    expect(state.mode.value).toBe('docked')
    expect(state.isDocked.value).toBe(true)
    expect(state.dockedSession.value).toBe(true)
  })
})

describe('closeDrawer（右上角 × 与侧签上的小 ×）', () => {
  it('硬关闭并清掉往返会话与停靠原因', () => {
    const state = openedState()
    state.dockDrawer('site_search')
    state.reopenDocked()
    state.closeDrawer()
    expect(state.mode.value).toBe('closed')
    expect(state.isOpen.value).toBe(false)
    expect(state.isDocked.value).toBe(false)
    expect(state.dockedSession.value).toBe(false)
    expect(state.dockReason.value).toBeNull()
  })

  it('彻底关闭之后 reopenDocked() 不会把旧详情误拉起', () => {
    const state = openedState()
    state.dockDrawer('manual')
    state.closeDrawer()
    expect(state.reopenDocked()).toBe(false)
    expect(state.mode.value).toBe('closed')
    expect(state.isOpen.value).toBe(false)
    expect(state.isDocked.value).toBe(false)
  })

  it('reopenDocked() 只在 docked 态生效（open 态返回 false 且不改形态）', () => {
    const state = openedState()
    expect(state.reopenDocked()).toBe(false)
    expect(state.mode.value).toBe('open')
  })
})

describe('换片与归一比较', () => {
  it('切到新编号会重置往返会话，再 Esc 就是彻底关闭', () => {
    const state = openedState()
    state.dockDrawer('manual')
    state.reopenDocked()
    expect(state.dockedSession.value).toBe(true)

    state.openMovie({ number: ITEM_002 })
    expect(state.number.value).toBe(ITEM_002)
    expect(state.dockedSession.value).toBe(false)
    expect(state.dockReason.value).toBeNull()

    state.dismissBackdropOrEsc()
    expect(state.mode.value).toBe('closed')
    expect(state.isDocked.value).toBe(false)
  })

  it('同一编号以不同大小写 / 首尾空格重开不误清空会话', () => {
    const state = openedState()
    state.dockDrawer('manual')
    state.reopenDocked()

    state.openMovie({ number: ` item-001 ` })
    expect(state.number.value).toBe('item-001')
    expect(state.dockedSession.value).toBe(true)
    expect(state.dockReason.value).toBe('manual')

    state.dismissBackdropOrEsc()
    expect(state.mode.value).toBe('docked')
  })
})

describe('onSiteSearchStarted（站点搜索换词）', () => {
  it('site_search 停靠态下收到同一编号（含大小写 / 空格差异）保持停靠', () => {
    const state = openedState()
    state.dockDrawer('site_search')
    state.onSiteSearchStarted(' item-001 ')
    expect(state.mode.value).toBe('docked')
    expect(state.dockReason.value).toBe('site_search')
  })

  it('site_search 停靠态下收到不同编号自动转为 closed（消除错片）', () => {
    const state = openedState()
    state.dockDrawer('site_search')
    state.onSiteSearchStarted(ITEM_002)
    expect(state.mode.value).toBe('closed')
    expect(state.isDocked.value).toBe(false)
    expect(state.dockedSession.value).toBe(false)
    expect(state.dockReason.value).toBeNull()
  })

  it('关键词为空时不做任何清理（输入框被清空不算换了片）', () => {
    const state = openedState()
    state.dockDrawer('site_search')
    state.onSiteSearchStarted('   ')
    expect(state.mode.value).toBe('docked')
  })

  it('manual 停靠态下收到不同编号不自动清除（尊重用户主动暂存）', () => {
    const state = openedState()
    state.dockDrawer('manual')
    state.onSiteSearchStarted(ITEM_002)
    expect(state.mode.value).toBe('docked')
    expect(state.dockReason.value).toBe('manual')
  })

  it('actor 停靠态下收到不同编号不自动清除（跨栏引用的往返入口要留着）', () => {
    const state = openedState()
    state.dockDrawer('actor')
    state.onSiteSearchStarted(ITEM_002)
    expect(state.mode.value).toBe('docked')
    expect(state.dockReason.value).toBe('actor')
  })

  it('不在停靠态时不做任何事（open / closed 都不受影响）', () => {
    const opened = openedState()
    opened.onSiteSearchStarted(ITEM_002)
    expect(opened.mode.value).toBe('open')
    expect(opened.number.value).toBe(ITEM_001)

    const closed = createDetailDrawerState()
    closed.onSiteSearchStarted(ITEM_002)
    expect(closed.mode.value).toBe('closed')
    expect(closed.isDocked.value).toBe(false)
  })
})
