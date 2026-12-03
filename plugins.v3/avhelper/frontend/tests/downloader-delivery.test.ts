/**
 * 下载投递三件（下载器 / 保存目录 / 分类）的前端口径（v1.1.0 §1，Issue #4）。
 *
 * 钉住三件事：
 * 1. `toDownloaderOptions()` 只留 `name` 非空的项、去重保序、`default` 归一成布尔；
 * 2. `toRuleState()` 对分类是**三态**：缺键 / `null` 回落默认分类，显式空串原样保留
 *    （与后端 `merge_rule()` 严格同口径，否则「清空分类」保存后又被顶回默认值）；
 * 3. `sameRule()` 把三件都算进脏检查（少算一项 = 改完不提示未保存、保存按钮不亮）。
 */
import { describe, expect, it, vi } from 'vitest'

import {
  RULE_FALLBACK,
  sameRule,
  str,
  toDownloaderOptions,
  toRuleState,
} from '../src/composables/settingsModel'
import { useSettingsDraft } from '../src/composables/useSettingsDraft'
import type { PluginApi } from '../src/composables/usePluginApi'

function makeApi(overrides: Partial<PluginApi> = {}): PluginApi {
  return {
    get: vi.fn(async () => ({ success: true })) as any,
    post: vi.fn(async () => ({ success: true })) as any,
    ...overrides,
  }
}

describe('toDownloaderOptions', () => {
  it('非数组一律给空清单（后端没上线该字段时不会画出脏数据）', () => {
    for (const value of [null, undefined, 'qb', 7, {}]) {
      expect(toDownloaderOptions(value)).toEqual([])
    }
  })

  it('只留 name 非空的项，去掉首尾空白并去重保序', () => {
    const raw = [
      { name: ' qb-main ', type: 'qbittorrent', default: true },
      { name: 'qb-main', type: 'qbittorrent', default: false },
      { name: '   ' },
      null,
      'qb',
      { name: 'tr-backup', type: '' },
    ]
    expect(toDownloaderOptions(raw)).toEqual([
      { name: 'qb-main', type: 'qbittorrent', default: true },
      { name: 'tr-backup' },
    ])
  })

  it('default 只认严格的 true（字符串 "true" 当未标记默认）', () => {
    expect(toDownloaderOptions([{ name: 'a', default: 'true' }])).toEqual([{ name: 'a' }])
    expect(toDownloaderOptions([{ name: 'b', default: true }])).toEqual([{ name: 'b', default: true }])
  })
})

describe('toRuleState 的分类三态', () => {
  it('缺键 / null 回落默认分类', () => {
    expect(toRuleState({}).category).toBe(RULE_FALLBACK.category)
    expect(toRuleState({ category: null }).category).toBe(RULE_FALLBACK.category)
    expect(toRuleState(null).category).toBe(RULE_FALLBACK.category)
  })

  it('显式空串保留（用户主动清空分类，不许被顶回默认值）', () => {
    expect(toRuleState({ category: '' }).category).toBe('')
    expect(toRuleState({ category: '   ' }).category).toBe('')
  })

  it('其它值去首尾空白', () => {
    expect(toRuleState({ category: '  avx  ' }).category).toBe('avx')
  })

  it('保存目录与下载器同样去首尾空白，空串保留', () => {
    const rule = toRuleState({ savePath: ' /data/media/custom ', downloader: ' qb-main ' })
    expect(rule.savePath).toBe('/data/media/custom')
    expect(rule.downloader).toBe('qb-main')
    const cleared = toRuleState({ savePath: '', downloader: '' })
    expect(cleared.savePath).toBe('')
    expect(cleared.downloader).toBe('')
  })
})

describe('sameRule 对三件的脏检查', () => {
  const base = toRuleState({})

  it('原样等于默认规则时判干净', () => {
    expect(sameRule(toRuleState({}), base)).toBe(true)
  })

  it('下载器 / 保存目录 / 分类任一变化都算脏', () => {
    expect(sameRule({ ...base, downloader: 'qb-main' }, base)).toBe(false)
    expect(sameRule({ ...base, savePath: '/data/media/custom' }, base)).toBe(false)
    expect(sameRule({ ...base, category: 'avx' }, base)).toBe(false)
  })

  it('空分类与默认分类是两个不同的值（不能当等值跳过保存）', () => {
    const cleared = toRuleState({ category: '' })
    expect(cleared.category).toBe('')
    expect(sameRule(cleared, base)).toBe(false)
    expect(sameRule(toRuleState({ category: '' }), base)).toBe(false)
  })
})

describe('useSettingsDraft 的下载器清单', () => {
  it('applyBootstrap 收到数组就更新，收到非数组保持原值', () => {
    const draft = useSettingsDraft({ api: makeApi(), onSaveHost: vi.fn() })
    expect(draft.downloaders.value).toEqual([])

    draft.applyBootstrap({
      success: true,
      downloaders: [
        { name: 'qb-main', type: 'qbittorrent', default: true },
        { name: '', type: 'qbittorrent' },
      ],
    } as any)
    expect(draft.downloaders.value).toEqual([
      { name: 'qb-main', type: 'qbittorrent', default: true },
    ])

    // 后端这一轮没带该字段：不动已有清单（避免轮询间隙把下拉框清空）
    draft.applyBootstrap({ success: true } as any)
    expect(draft.downloaders.value).toEqual([
      { name: 'qb-main', type: 'qbittorrent', default: true },
    ])

    // 一台都没配：空表照收（旧值必须清掉）
    draft.applyBootstrap({ success: true, downloaders: [] } as any)
    expect(draft.downloaders.value).toEqual([])
  })

  it('下载器清单与规则草稿的默认值无关（不影响脏标记）', () => {
    const draft = useSettingsDraft({ api: makeApi(), onSaveHost: vi.fn() })
    draft.applyBootstrap({ downloaders: [{ name: 'qb-main' }] } as any)
    expect(draft.ruleDirty.value).toBe(false)
    expect(draft.dirty.value).toBe(false)
    expect(str(draft.rule.value?.downloader)).toBe('')
  })
})
