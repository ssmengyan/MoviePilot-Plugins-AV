/**
 * FND-016：四个列表视图的边界修复。
 *
 * 可跑的部分是抽出来的纯函数（LibraryView 的搜索与失败落点、重刷后的延迟重读）；
 * 其余三处是模板/流程结构，用源码守卫锁住（组件在 node 环境不挂载）。
 */

import { describe, expect, it } from 'vitest'
import { parse } from '@vue/compiler-sfc'
import {
  LIBRARY_REFRESH_SETTLE_MS,
  filterLibraryItems,
  matchesSubtitles, subtitleLabel, type SubtitleVersion,
  libraryErrorState,
  matchLibraryItem,
  scheduleAfterRefresh,
} from '../src/composables/libraryFilter'
import actorsViewSrc from '../src/components/views/ActorsView.vue?raw'
import discoverViewSrc from '../src/components/views/DiscoverView.vue?raw'
import libraryViewSrc from '../src/components/views/LibraryView.vue?raw'
import ptSquareViewSrc from '../src/components/views/PtSquareView.vue?raw'

describe('按媒体源筛选字幕', () => {
  const plain: SubtitleVersion = { itemId: '10', sourceId: '1', path: 'a.mp4', streamsKnown: true }
  const soft: SubtitleVersion = { ...plain, sourceId: '2', subtitles: ['embedded', 'external'] }
  it('同一影片有字幕和缺字幕的版本可以分别找到', () => {
    expect(matchesSubtitles([plain, soft], 'missing')).toBe(true)
    expect(matchesSubtitles([plain, soft], 'present')).toBe(true)
    expect(matchesSubtitles([soft], 'missing')).toBe(false)
    expect(matchesSubtitles([soft], 'external')).toBe(true)
    expect(subtitleLabel(soft)).toBe('内封 · 外挂')
  })
  it('标签与轨道分开，缺少轨道信息不判为缺字幕', () => {
    const tagged: SubtitleVersion = { ...plain, subtitles: ['tagged'] }
    expect(matchesSubtitles([tagged], 'tagged')).toBe(true)
    expect(matchesSubtitles([tagged], 'embedded')).toBe(false)
    expect(matchesSubtitles([{ ...plain, streamsKnown: false }], 'missing')).toBe(false)
    expect(matchesSubtitles(undefined, 'unknown')).toBe(true)
  })
})

describe('LibraryView 本地搜索：番号归一 + actors[] 演员名', () => {
  const items = [
    {
      number: 'IPZZ-961',
      title: '某部片名',
      actor: '',
      actors: [{ name: '河北彩花', zh: '河北彩花', jp: '河北彩花' }],
    },
    { number: 'SSIS-001', title: 'Another Title', actor: '三上悠亚' },
  ]

  it('番号写法归一：ipzz961 / ipzz-961 / IPZZ00961 都能命中', () => {
    expect(filterLibraryItems(items, 'ipzz961').map(item => item.number)).toEqual(['IPZZ-961'])
    expect(filterLibraryItems(items, 'IPZZ-00961').map(item => item.number)).toEqual(['IPZZ-961'])
  })

  it('演员名查 actors[]（卡片展示用它，item.actor 为空）', () => {
    expect(filterLibraryItems(items, '河北彩花').map(item => item.number)).toEqual(['IPZZ-961'])
    expect(filterLibraryItems(items, '彩花').map(item => item.number)).toEqual(['IPZZ-961'])
  })

  it('老载荷的单串 actor 仍然命中；标题大小写不敏感', () => {
    expect(filterLibraryItems(items, '三上').map(item => item.number)).toEqual(['SSIS-001'])
    expect(filterLibraryItems(items, 'another title').map(item => item.number)).toEqual(['SSIS-001'])
  })

  it('空搜索词原样返回同一份列表；非法行不命中', () => {
    expect(filterLibraryItems(items, '   ')).toBe(items)
    expect(matchLibraryItem(null as any, 'x')).toBe(false)
    expect(matchLibraryItem({ number: '', actors: [] }, 'x')).toBe(false)
  })
})

describe('LibraryView 刷新失败：有旧数据只提示，没数据才进错误态', () => {
  it('有卡片墙时保留列表 + warning', () => {
    expect(libraryErrorState(true, '网络请求失败：timeout')).toEqual({
      error: '',
      warning: '网络请求失败：timeout',
    })
  })

  it('没有旧数据时才换成 ErrorState', () => {
    expect(libraryErrorState(false, 'Emby 未连接')).toEqual({
      error: 'Emby 未连接',
      warning: '',
    })
    expect(libraryErrorState(false, '   ')).toEqual({ error: '请稍后重试', warning: '' })
  })
})

describe('重刷元数据之后等 Emby 扫完再读', () => {
  it('默认延迟是一个正数窗口，到点才执行重读', () => {
    expect(LIBRARY_REFRESH_SETTLE_MS).toBeGreaterThan(0)
    let fire: (() => void) | null = null
    let capturedMs = 0
    let ran = 0
    scheduleAfterRefresh(() => {
      ran += 1
    }, undefined, (callback, ms) => {
      fire = callback
      capturedMs = ms
      return 1
    })
    expect(capturedMs).toBe(LIBRARY_REFRESH_SETTLE_MS)
    expect(ran).toBe(0) // 还没到点
    fire!()
    expect(ran).toBe(1)
  })
})

describe('源码守卫：其余三处结构修复', () => {
  const actors = parse(actorsViewSrc).descriptor
  const discover = parse(discoverViewSrc).descriptor
  const pt = parse(ptSquareViewSrc).descriptor
  const template = (d: typeof actors): string => d.template?.content || ''
  const script = (d: typeof actors): string => d.scriptSetup?.content || ''

  it('ActorsView：加载更多不在列表 v-if 里，筛空也能继续翻页', () => {
    const tpl = template(actors).replace(/<!--[\s\S]*?-->/g, '')
    expect(tpl).toContain('<EmptyState v-if="!list.length" :text="filmsEmptyText" />')
    expect(tpl).not.toContain('<EmptyState v-else :text="filmsEmptyText" />')
    // morebar 与 `<template v-if="list.length">` 平级：在 `</template>` 之后、EmptyState 附近
    const filmsEnd = tpl.indexOf('</template>')
    const morebar = tpl.indexOf('<div v-if="hasMore" class="avh-morebar">')
    expect(morebar).toBeGreaterThan(filmsEnd)
    expect(script(actors)).toContain('const filteredEmpty = computed(() => movies.value.length > 0 && list.value.length === 0)')
    expect(script(actors)).toContain('「隐藏已看/在库」筛掉了')
  })

  it('DiscoverView：「重新抓取」有忙碌守卫与 loading，计数按过滤后显示', () => {
    expect(script(discover)).toContain('const reloading = ref(false)')
    expect(script(discover)).toContain('if (reloading.value) return')
    expect(template(discover)).toContain(':loading="reloading"')
    expect(template(discover)).toContain('{{ visibleMovies.length }} 部')
    expect(template(discover)).toContain('共 {{ entry.data.length }}')
  })

  it('PtSquareView：clearable 绑 @click:clear 且 reload 重置已提交集合', () => {
    expect(template(pt)).toContain('@click:clear="clearKeyword"')
    expect(script(pt)).toContain('function clearKeyword(): void')
    expect(script(pt)).toContain('squareFilter.keyword = \'\'')
    // reload 里重置，不是每次渲染都清
    const reload = script(pt).slice(script(pt).indexOf('async function reload()'))
    expect(reload.slice(0, 400)).toContain('resetPtSubmitted()')
  })

  it('LibraryView：搜索走 filterLibraryItems，失败不再无条件换 ErrorState', () => {
    expect(script(parse(libraryViewSrc).descriptor)).toContain('filterLibraryItems(items.value, query.value)')
    expect(script(parse(libraryViewSrc).descriptor)).toContain('libraryErrorState(items.value.length > 0')
    expect(template(parse(libraryViewSrc).descriptor)).toContain('v-if="warning && !error"')
  })
})
