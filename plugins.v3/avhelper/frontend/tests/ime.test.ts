/**
 * FND-009：输入法组合态（IME）守卫与备注弹窗的 Enter 语义。
 *
 * 纯判定走 `composables/ime.ts`（直接构造事件对象）；六处输入框与两处备注弹窗
 * 用源码守卫锁住 —— 组件在 node 环境不挂载，但"Enter 绑的是哪个处理函数"是模板字面量。
 */

import { describe, expect, it } from 'vitest'
import { parse } from '@vue/compiler-sfc'
import { enterWithoutComposition, isComposing, isPlainEnter } from '../src/composables/ime'
import consoleSrc from '../src/components/Console.vue?raw'
import generalPanelSrc from '../src/components/settings/GeneralPanel.vue?raw'
import ptSquareSrc from '../src/components/views/PtSquareView.vue?raw'
import siteSearchSrc from '../src/components/views/SiteSearchView.vue?raw'
import historySrc from '../src/components/views/HistoryView.vue?raw'
import detailDrawerSrc from '../src/components/detail/DetailDrawer.vue?raw'

function sfc(src: string) {
  const descriptor = parse(src).descriptor
  return {
    script: descriptor.scriptSetup?.content || '',
    template: descriptor.template?.content || '',
  }
}

describe('IME 判定', () => {
  it('isComposing：规范字段与 keyCode 229 都认', () => {
    expect(isComposing({ isComposing: true })).toBe(true)
    expect(isComposing({ keyCode: 229 })).toBe(true)
    expect(isComposing({ isComposing: false, keyCode: 13 })).toBe(false)
    expect(isComposing(null)).toBe(false)
  })

  it('isPlainEnter / enterWithoutComposition：组合态与非 Enter 都不放行', () => {
    const run = () => {
      calls += 1
    }
    let calls = 0

    enterWithoutComposition({ key: 'Enter', isComposing: true }, run)
    enterWithoutComposition({ key: 'Enter', keyCode: 229 }, run)
    enterWithoutComposition({ key: 'a' }, run)
    expect(calls).toBe(0)

    enterWithoutComposition({ key: 'Enter' }, run)
    expect(calls).toBe(1)
    // 老写法（只有 keyCode）也放行
    expect(isPlainEnter({ keyCode: 13 })).toBe(true)
    enterWithoutComposition({ keyCode: 13 }, run)
    expect(calls).toBe(2)
  })
})

describe('六处输入框：Enter 都经过组合态守卫', () => {
  it('Console 顶栏搜索', () => {
    const { script, template } = sfc(consoleSrc)
    expect(template).toContain('@keydown.enter="onSearchEnter"')
    expect(script).toContain('enterWithoutComposition(event, runSearch)')
  })

  it('GeneralPanel 登录密码框', () => {
    const { script, template } = sfc(generalPanelSrc)
    expect(template).toContain('@keyup.enter="onLoginEnter"')
    expect(script).toContain('enterWithoutComposition(event, () => void submitLogin())')
  })

  it('PtSquareView 站内关键词', () => {
    const { script, template } = sfc(ptSquareSrc)
    expect(template).toContain('@keydown.enter="onKeywordEnter"')
    expect(script).toContain('enterWithoutComposition(event, applyKeyword)')
  })

  it('SiteSearchView 站点搜索关键词', () => {
    const { script, template } = sfc(siteSearchSrc)
    expect(template).toContain('@keydown.enter="onSearchEnter"')
    expect(script).toContain('enterWithoutComposition(event, () => void doSearch(true))')
  })
})

describe('两处备注弹窗：Enter 只存备注、保持状态', () => {
  it('HistoryView：Enter 不再硬编码 seen，按行当前状态保存', () => {
    const { script, template } = sfc(historySrc)
    expect(template).toContain('@keydown.enter="onNoteEnter"')
    expect(template).not.toContain("@keydown.enter=\"noteTarget && saveMemory(noteTarget, 'seen', true)\"")
    expect(script).toContain("String(row.status || '') === 'discarded' ? 'discarded' : 'seen'")
    // 两颗按钮仍保留明确语义（用户点按钮就是要换状态）
    expect(template).toContain("saveMemory(noteTarget, 'seen', true)")
    expect(template).toContain("saveMemory(noteTarget, 'discarded', true)")
  })

  it('DetailDrawer：Enter 不再反转状态，按当前 seen 状态保存', () => {
    const { script, template } = sfc(detailDrawerSrc)
    expect(template).toContain('@keydown.enter="onMemoryNoteEnter"')
    expect(template).not.toContain("@keydown.enter=\"submitMemory(markedDiscarded ? 'seen' : 'discarded')\"")
    expect(script).toContain("currentSeen.value?.status === 'discarded' ? 'discarded' : 'seen'")
    expect(script).toContain('await submitMemory(currentMemoryStatus())')
  })
})
