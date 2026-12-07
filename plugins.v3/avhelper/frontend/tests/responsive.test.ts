/**
 * FND-011：窄屏与小视口的结构性修复（可静态验证的部分）。
 *
 * 本地**不能**验证四档视口下的真实视觉重叠（需要真机/浏览器实拍），这里锁住的是
 * "结构上给了出口"：宽表有横向滚动容器与最小宽度、移动端保留报错与刷新入口、
 * 头部可换行、搜索框不会横向溢出、定高不再写死撑破矮视口。
 */

import { describe, expect, it } from 'vitest'
// @ts-expect-error 前端工程没装 @types/node；vitest 跑在 node 里，这里只读文本
import { readFileSync } from 'node:fs'

function source(relative: string): string {
  return readFileSync(new URL(`../src/${relative}`, import.meta.url), 'utf8')
}

const candTable = source('components/common/CandTable.vue')
const history = source('components/views/HistoryView.vue')
const consoleSrc = source('components/Console.vue')
const drawer = source('components/detail/DetailDrawer.vue')
const actors = source('components/views/ActorsView.vue')

describe('宽表可横向滚动，操作列不再被裁切', () => {
  it('CandTable 的 table 包在 overflow-x:auto 的容器里，并保底 792px', () => {
    expect(candTable).toContain('<div class="avh-cand__scroll">')
    expect(candTable).toContain('.avh-cand__scroll {')
    expect(candTable).toMatch(/\.avh-cand__scroll \{[^}]*overflow-x: auto/)
    expect(candTable).toMatch(/\.avh-cand__table \{[^}]*min-width: 792px/)
  })

  it('HistoryView 的外框改为横向滚动，两张宽表各有下限（记忆页更宽）', () => {
    expect(history).toMatch(/\.avh-history__tablewrap \{[^}]*overflow-x: auto/)
    expect(history).toMatch(/\.avh-history__table \{[^}]*min-width: 1024px/)
    expect(history).toMatch(/\.avh-history__table--memory \{[^}]*min-width: 1280px/)
    // 记忆页两张表（加载态 + 列表）都要带修饰类
    expect(history.match(/avh-history__table avh-history__table--memory/g)?.length).toBe(2)
  })
})

describe('Console 窄屏：报错与刷新入口仍可达', () => {
  it('≤768px 折叠概况的同时提供只在小屏显示的状态条', () => {
    expect(consoleSrc).toContain('class="avh-mobilenote"')
    expect(consoleSrc).toMatch(/@media \(max-width: 768px\)[\s\S]*\.avh-mobilenote \{\s*display: flex/)
    expect(consoleSrc).toMatch(/\.avh-mobilenote \{\s*display: none/)
  })

  it('状态条带刷新按钮与报错文案（与概况卡片同一动作、同一口径）', () => {
    const block = consoleSrc.slice(consoleSrc.indexOf('class="avh-mobilenote"') - 400)
    expect(block).toContain('{{ runtimeError || \'正在读取运行概况…\' }}')
    expect(block).toContain('aria-label="刷新运行概况"')
  })

  it('设置七栏在窄屏改横向滚动，不再纵向堆叠挤占内容区', () => {
    expect(consoleSrc).toMatch(/\.avh-settings__nav \{[^}]*overflow-x: auto/)
    expect(consoleSrc).toContain('.avh-settings__nav :deep(.v-list-item)')
  })

  it('写死的 min-height: 520px 改为 min(520px, 86vh)', () => {
    expect(consoleSrc).toContain('min-height: min(520px, 86vh)')
    expect(consoleSrc).not.toContain('min-height: 520px;')
  })
})

describe('头部与搜索框不横向溢出', () => {
  it('详情抽屉头部可换行，标题可收缩', () => {
    expect(drawer).toMatch(/\.avh-detail__head \{[^}]*flex-wrap: wrap/)
    expect(drawer).toMatch(/\.avh-detail__title \{[^}]*min-width: 0/)
  })

  it('演员页搜索框有 max-width: 100% 且可收缩', () => {
    expect(actors).toMatch(/\.avh-actors__search \{[^}]*max-width: 100%/)
    expect(actors).toMatch(/\.avh-actors__search \{[^}]*flex: 0 1 300px/)
  })
})
