/**
 * FND-010：两处对比度修复的静态守卫。
 *
 * 精确对比度比值要在宿主亮/暗两套主题下截图实测（`--v-theme-*` 是运行期注入的），
 * 本地只能锁住**判据**：前景/底色必须来自不同通道（不能同源叠色）、淘汰行不能整行降透明度。
 */

import { describe, expect, it } from 'vitest'
// @ts-expect-error 前端工程没装 @types/node；vitest 跑在 node 里，这里只读文本
import { readFileSync } from 'node:fs'

const ptSquareCss = readFileSync(
  new URL('../src/components/views/PtSquareView.vue', import.meta.url),
  'utf8',
)
const candTableCss = readFileSync(
  new URL('../src/components/common/CandTable.vue', import.meta.url),
  'utf8',
)

/** 取出一个 CSS 规则块（从选择器到第一个 `}`）。 */
function ruleBlock(source: string, selector: string): string {
  const start = source.indexOf(selector)
  expect(start).toBeGreaterThanOrEqual(0)
  const end = source.indexOf('}', start)
  return source.slice(start, end + 1)
}

describe('PT 广场「✔已看过」徽标：前景与底色不同通道', () => {
  const block = ruleBlock(ptSquareCss, '.avh-pt__badge--seen {')

  it('底色改用 surface（不再用 on-surface 与前景同源）', () => {
    expect(block).toContain('background: rgba(var(--v-theme-surface)')
    expect(block).not.toContain('rgba(var(--v-theme-on-surface), 0.55)')
  })

  it('前景仍是 on-surface 且补了描边（边界不靠底色深浅猜）', () => {
    expect(block).toContain('color: rgb(var(--v-theme-on-surface))')
    expect(block).toContain('border-color: rgba(var(--v-theme-on-surface)')
  })
})

describe('海报墙的已看状态', () => {
  const card = readFileSync(new URL('../src/components/common/NumCard.vue', import.meta.url), 'utf8')

  it('已看过徽标保持独立的前景和背景通道', () => {
    const block = ruleBlock(card, '.avh-badge--seen {')
    expect(block).toContain('color: rgb(var(--v-theme-on-surface))')
    expect(block).toContain('background: rgba(var(--v-theme-surface)')
  })

  it('仅降低封面图片的不透明度，编号、徽标和操作保持原有对比度', () => {
    expect(card).not.toMatch(/\.avh-card--dim\s*\{[^}]*opacity:/)
    expect(card).toMatch(/\.avh-card--dim[^{}]*\.avh-thumb\)[^{]*\{[^}]*opacity:\s*0\./)
  })
})

describe('候选表淘汰行：只弱化文字，操作按钮保持全对比度', () => {
  it('不再出现整行 opacity: 0.42', () => {
    expect(candTableCss).not.toMatch(/^\s*opacity:\s*0\.42/m)
  })

  it('tr.dead td 用 72% on-surface 的弱化文字色', () => {
    const block = ruleBlock(candTableCss, '.avh-cand__table tr.dead td {')
    expect(block).toContain('color: rgba(var(--v-theme-on-surface), 0.72)')
    expect(block).not.toContain('opacity')
  })

  it('操作列（td.avh-cand__act）显式恢复全对比度', () => {
    expect(candTableCss).toContain('.avh-cand__table tr.dead td.avh-cand__act')
    expect(candTableCss).toContain('td.avh-cand__act :deep(.v-btn)')
    expect(candTableCss).toContain('opacity: 1')
  })
})
