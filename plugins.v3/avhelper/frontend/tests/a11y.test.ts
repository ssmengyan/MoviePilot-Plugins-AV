/**
 * FND-008：键盘可访问性、ARIA 语义、图标按钮可访问名与减弱动效。
 *
 * 本地能验证的只有**可静态确定**的部分：纯判定函数的行为、以及各组件模板里
 * `role`/`tabindex`/键盘事件/`aria-label`/`aria-pressed` 是否真的挂上了。
 * 读屏器实测与四档视口实拍**没有**在本地做（见报告「留给真机验收的清单」）。
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { parse } from '@vue/compiler-sfc'
import {
  ACTIVATION_KEYS,
  accessibleLabel,
  activateOnKey,
  isActivationKey,
  prefersReducedMotion,
  scrollBehavior,
} from '../src/composables/a11y'
// @ts-expect-error 前端工程没装 @types/node；vitest 跑在 node 里，这里只需要读一个文本文件
import { readFileSync } from 'node:fs'

/** `?raw` 在 vitest 里对纯 CSS 返回空串（只对 SFC 稳定），直接读源文件。 */
const tokensCss = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8')
import numCardSrc from '../src/components/common/NumCard.vue?raw'
import actorRowSrc from '../src/components/common/ActorRow.vue?raw'
import candTableSrc from '../src/components/common/CandTable.vue?raw'
import bottomToastSrc from '../src/components/common/BottomToast.vue?raw'
import backToTopSrc from '../src/components/common/BackToTop.vue?raw'
import ptSquareSrc from '../src/components/views/PtSquareView.vue?raw'
import actorsSrc from '../src/components/views/ActorsView.vue?raw'
import subsSrc from '../src/components/views/SubsView.vue?raw'
import downloadsSrc from '../src/components/views/DownloadsView.vue?raw'
import historySrc from '../src/components/views/HistoryView.vue?raw'
import discoverSrc from '../src/components/views/DiscoverView.vue?raw'
import siteSearchSrc from '../src/components/views/SiteSearchView.vue?raw'
import searchDialogSrc from '../src/components/detail/SearchDialog.vue?raw'
import detailDrawerSrc from '../src/components/detail/DetailDrawer.vue?raw'
import lightboxSrc from '../src/components/detail/Lightbox.vue?raw'
import sitesPanelSrc from '../src/components/settings/SitesPanel.vue?raw'
import consoleSrc from '../src/components/Console.vue?raw'

function sfc(src: string) {
  const descriptor = parse(src).descriptor
  return {
    script: descriptor.scriptSetup?.content || '',
    template: descriptor.template?.content || '',
  }
}

/** 一次键盘事件的替身（只需要 `key` 与 `preventDefault`）。 */
function keyEvent(key: string) {
  return { key, preventDefault: vi.fn() } as unknown as KeyboardEvent
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('activateOnKey / isActivationKey', () => {
  it('只认 Enter 与 Space（含老写法 Spacebar），其余按键不触发也不拦截', () => {
    expect([...ACTIVATION_KEYS]).toEqual(['Enter', ' ', 'Spacebar'])
    for (const key of ['Enter', ' ', 'Spacebar']) {
      const event = keyEvent(key)
      const run = vi.fn()
      activateOnKey(event, run)
      expect(run).toHaveBeenCalledTimes(1)
      expect((event.preventDefault as any)).toHaveBeenCalledTimes(1)
    }
    for (const key of ['a', 'Escape', 'ArrowRight', 'Tab']) {
      const event = keyEvent(key)
      const run = vi.fn()
      activateOnKey(event, run)
      expect(run).not.toHaveBeenCalled()
      expect((event.preventDefault as any)).not.toHaveBeenCalled()
      expect(isActivationKey({ key })).toBe(false)
    }
  })

  it('空事件是空操作', () => {
    expect(() => activateOnKey(null, () => {})).not.toThrow()
    expect(isActivationKey(undefined)).toBe(false)
  })

  it('accessibleLabel 去掉空段、用「·」分隔', () => {
    expect(accessibleLabel('打开影片详情', 'IPX-001', '片名', '', null)).toBe('打开影片详情 · IPX-001 · 片名')
    expect(accessibleLabel()).toBe('')
  })
})

describe('减弱动效', () => {
  it('matchMedia 命中时 scrollBehavior 用 auto，否则 smooth', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, media: '(prefers-reduced-motion: reduce)' }))
    expect(prefersReducedMotion()).toBe(true)
    expect(scrollBehavior()).toBe('auto')

    vi.stubGlobal('matchMedia', () => ({ matches: false, media: '(prefers-reduced-motion: reduce)' }))
    expect(prefersReducedMotion()).toBe(false)
    expect(scrollBehavior()).toBe('smooth')
  })

  it('matchMedia 缺失或抛错时按"不要求减弱"处理（不能因此白屏）', () => {
    vi.stubGlobal('matchMedia', undefined)
    expect(prefersReducedMotion()).toBe(false)
    vi.stubGlobal('matchMedia', () => {
      throw new Error('not allowed')
    })
    expect(prefersReducedMotion()).toBe(false)
  })

  it('BackToTop 的滚动行为走 scrollBehavior()，不再写死 smooth', () => {
    const { script } = sfc(backToTopSrc)
    expect(script).toContain('behavior: scrollBehavior()')
    expect(script).not.toContain("behavior: 'smooth'")
  })
})

describe('全局样式：焦点环、减弱动效、读屏工具类', () => {
  it(':focus-visible 有主色 outline，且覆盖 Teleport 出去的提示层', () => {
    expect(tokensCss).toContain(':focus-visible')
    expect(tokensCss).toContain('outline: 2px solid rgb(var(--v-theme-primary))')
    expect(tokensCss).toContain("[data-avh='bottom-toast']")
  })

  it('@media (prefers-reduced-motion: reduce) 收起动画与过渡', () => {
    expect(tokensCss).toContain('@media (prefers-reduced-motion: reduce)')
    expect(tokensCss).toContain('animation-duration: 0.001ms !important')
    expect(tokensCss).toContain('transition-duration: 0.001ms !important')
  })

  it('提供 .avh-sr-only 工具类', () => {
    expect(tokensCss).toContain('.avh-sr-only')
    expect(tokensCss).toContain('clip: rect(0, 0, 0, 0)')
  })
})

describe('可点击卡片/行：role + tabindex + Enter/Space', () => {
  const cases: Array<[string, string, string[]]> = [
    ['NumCard 卡片', numCardSrc, ['selectCard()']],
    ['ActorRow 卡片', actorRowSrc, ['onSelect']],
    ['PT 广场卡片', ptSquareSrc, ['openCard(card)']],
    ['演员作品卡', actorsSrc, ['openFilm(mv)']],
    ['候选表番号', candTableSrc, ['openMovie']],
    ['下载页番号', downloadsSrc, ['openMovie(item)']],
    ['历史页番号', historySrc, ['openMovie(item)', 'openMemoryMovie(row)']],
    ['搜索弹窗结果行', searchDialogSrc, ['pickMovie(movie)']],
    ['站点搜索范围行', siteSearchSrc, ['onScopeClick']],
    ['详情预览图', detailDrawerSrc, ['openShot(index)']],
    ['详情演员胶囊', detailDrawerSrc, ['pickActor(actor.name)']],
  ]

  it.each(cases)('%s：role="button" + tabindex="0" + 键盘处理', (_name, src, handlers) => {
    const { template } = sfc(src)
    expect(template).toContain('role="button"')
    expect(template).toContain('tabindex="0"')
    for (const handler of handlers) {
      // 卡片里若还有别的可交互元素（按钮 / 链接），用 `.self` 只认卡片自身的按键
      const enter = template.includes(`@keydown.enter.prevent="${handler}"`)
        || template.includes(`@keydown.enter.self.prevent="${handler}"`)
      const space = template.includes(`@keydown.space.prevent="${handler}"`)
        || template.includes(`@keydown.space.self.prevent="${handler}"`)
      expect(enter).toBe(true)
      expect(space).toBe(true)
    }
  })

  it('卡片里还有别的可交互元素时，键盘激活用 .self（子按钮/链接的 Enter 不连带打开卡片）', () => {
    for (const [name, src] of [
      ['NumCard（overlay 重刷按钮 + ▶ 观看链接）', numCardSrc],
      ['PT 广场卡片（下载按钮）', ptSquareSrc],
      ['历史记忆页番号格（直达 Emby 链接）', historySrc],
      // 1.1.7：预览图格内多了一颗「↻ 重试」按钮，在它上面按 Enter 只能重试，不能开灯箱
      ['详情预览图（格内 ↻ 重试按钮）', detailDrawerSrc],
    ] as const) {
      const { template } = sfc(src)
      expect(template, name).toContain('@keydown.enter.self.prevent=')
      expect(template, name).toContain('@keydown.space.self.prevent=')
    }
  })

  it('订阅名只有演员/番号类型才可点，且按类型给出不同的可访问名', () => {
    const { template } = sfc(subsSrc)
    expect(template).toContain("sub.type === 'actor' || sub.type === 'number' ? 'button' : undefined")
    expect(template).toContain('打开 ${sub.name} 的作品史')
  })

  it('灯箱的上一张/下一张/关闭是可聚焦按钮，且整体是模态对话框', () => {
    const { template } = sfc(lightboxSrc)
    expect(template).toContain('role="dialog"')
    expect(template).toContain('aria-modal="true"')
    expect(template.match(/tabindex="0"/g)?.length ?? 0).toBeGreaterThanOrEqual(3)
    expect(template).toContain('@keydown.enter.prevent="step(-1)"')
    expect(template).toContain('@keydown.enter.prevent="close"')
  })
})

describe('选中态与图标按钮的可访问名', () => {
  it('页签/胶囊用 aria-pressed 表达选中态（自定义按钮不是原生 tab）', () => {
    expect(sfc(discoverSrc).template.match(/aria-pressed=/g)?.length ?? 0).toBeGreaterThanOrEqual(2)
    expect(sfc(ptSquareSrc).template.match(/aria-pressed=/g)?.length ?? 0).toBeGreaterThanOrEqual(4)
    expect(sfc(actorsSrc).template.match(/aria-pressed=/g)?.length ?? 0).toBeGreaterThanOrEqual(3)
    expect(sfc(downloadsSrc).template).toContain(':aria-pressed="item.key === tab"')
    expect(sfc(historySrc).template).toContain(':aria-pressed="memoryFilter === item.key"')
  })

  it('纯图标按钮有 aria-label（Console / SitesPanel / BottomToast）', () => {
    expect(sfc(consoleSrc).template).toContain('aria-label="刷新运行概况"')
    expect(sfc(consoleSrc).template).toContain('aria-label="关闭设置（回到数据台）"')
    const sites = sfc(sitesPanelSrc).template
    for (const label of ['上移', '下移', '删除']) {
      expect(sites).toContain(`aria-label="${label}"`)
    }
    expect(sfc(bottomToastSrc).template).toContain('aria-label="收起这条提示"')
  })

  it('卡片与结果行有可读的可访问名（不是只有 title）', () => {
    expect(sfc(numCardSrc).script).toContain('accessibleLabel(\'打开影片详情\'')
    expect(sfc(actorRowSrc).script).toContain("accessibleLabel(props.picker ? '收藏演员' : '查看演员作品'")
    expect(sfc(detailDrawerSrc).template).toContain('aria-label="查看封面大图"')
    expect(sfc(detailDrawerSrc).template).toContain('aria-label="查看长缩略图大图"')
  })
})
