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

it('桌面侧栏和手机菜单共享的分组包含全部数据栏目，每栏只出现一次且有图标', () => {
  const sections = consoleSrc.match(/const DATA_SECTIONS\b[\s\S]*?\n\]/)?.[0] ?? ''
  const groups = consoleSrc.match(/const navGroups\b[\s\S]*?\n\]/)?.[0] ?? ''
  const icons = consoleSrc.match(/const navIcons\b[\s\S]*?\n\}/)?.[0] ?? ''
  const keys = Array.from(sections.matchAll(/key: '(\w+)'/g), match => match[1]!)
  const grouped = Array.from(groups.matchAll(/keys: \[([^\]]+)\]/g))
    .flatMap(row => Array.from(row[1]!.matchAll(/'(\w+)'/g), match => match[1]!))
  expect(keys).toContain('subtitles')
  expect(grouped.sort()).toEqual(keys.sort())
  for (const key of keys) expect(icons).toContain(key + ': ')
})

describe('宽表可横向滚动，操作列不再被裁切', () => {
  it('CandTable 宽屏使用表格，窄屏切换为可操作的选种卡', () => {
    expect(candTable).toContain('@container cand (max-width: 791px)')
    expect(candTable).toContain('.has-choices .avh-cand__table { display: none; }')
    expect(candTable).toContain('.avh-mobile-list { display: block; }')
    expect(candTable).toContain('下载此版')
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

  it('双行顶栏覆盖 Vuetify 内联高度，设置按钮释放 block 默认宽度', () => {
    const mobile = consoleSrc.slice(consoleSrc.indexOf('@media (max-width: 768px)'))
    expect(mobile).toMatch(/\.avh-topbar :deep\(\.v-toolbar__content\)\s*\{[^}]*height: auto !important/)
    expect(mobile).toMatch(/\.avh-nav__switch[^{}]*\{[^}]*min-width: 0/)
  })

  it('设置正文的父容器在窄屏占满剩余高度，避免正文收缩为零', () => {
    const mobile = consoleSrc.slice(consoleSrc.indexOf('@media (max-width: 768px)'))
    expect(mobile).toMatch(/\.avh-settings__body\s*\{[^}]*flex: 1 1 auto/)
  })

  it('写死的 min-height: 520px 改为 min(520px, 86vh)', () => {
    expect(consoleSrc).toContain('min-height: min(520px, 86vh)')
    expect(consoleSrc).not.toContain('min-height: 520px;')
  })
})

describe('骨架屏与真实海报墙在同一宽度换列', () => {
  const skeleton = source('components/common/PosterGridSkeleton.vue')
  const grid = (css: string, name: string) => {
    const block = css.split('.' + name + ' {')[1]?.split('}')[0] || ''
    return ['gap', 'grid-template-columns'].map(prop =>
      block.match(new RegExp(prop + ': ([^;]+);'))?.[1],
    )
  }

  it.each(['Discover', 'Library', 'PtSquare'])('%s 的列宽和间距与骨架一致', view => {
    const expected = grid(skeleton, 'avh-poster-skeleton')
    expect(expected[0]).toBe('var(--avh-grid-gap)')
    expect(expected[1]).toContain('var(--avh-poster-min)')
    const name = view === 'PtSquare' ? 'pt' : view.toLowerCase()
    expect(grid(source('components/views/' + view + 'View.vue'), 'avh-' + name + '__grid')).toEqual(expected)
  })
})

describe('头部与搜索框不横向溢出', () => {
  it('详情抽屉头部可换行，标题可收缩', () => {
    expect(drawer).toMatch(/\.avh-detail__head \{[^}]*flex-wrap: wrap/)
    expect(drawer).toMatch(/\.avh-detail__title \{[^}]*min-width: 0/)
  })

  it('320px 视口下站点搜索、演员资料与详情的最小宽度受父容器约束', () => {
    const siteSearch = source('components/views/SiteSearchView.vue')
    expect(siteSearch).toMatch(/\.avh-sitesearch__input \{[^}]*min-width: min\(280px, 100%\)/)
    expect(actors).toMatch(/\.avh-profile__main \{[^}]*min-width: min\(240px, 100%\)/)
    expect(drawer).toMatch(/\.avh-hero__info \{[^}]*min-width: min\(260px, 100%\)/)
  })

  it('演员页搜索框有 max-width: 100% 且可收缩', () => {
    expect(actors).toMatch(/\.avh-actors__search \{[^}]*max-width: 100%/)
    expect(actors).toMatch(/\.avh-actors__search \{[^}]*flex: 0 1 300px/)
  })
})
