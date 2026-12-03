/**
 * 外部 BT / 资源库源与多源优先级的前端口径（v1.1.0 阶段三）。
 *
 * 钉住三件事：
 * 1. `RuleState` 的两个新字段（`btMode` / `preferPtOverBt`）归一与脏检查；
 * 2. `toBtSources()` 的归一：名称必填、地址必须 http(s)、协议只认两种、priority/id 缺省；
 * 3. `blankBtSource()` 给「+ 添加」的默认形状（地址留空，不会立刻生效）。
 */
import { describe, expect, it } from 'vitest'

import {
  RULE_FALLBACK,
  blankBtSource,
  btSourceUrlOk,
  sameRule,
  toBtSources,
  toRuleState,
} from '../src/composables/settingsModel'

describe('toRuleState 的外部 BT 字段', () => {
  it('缺键回落默认值', () => {
    const rule = toRuleState({})
    expect(rule.btMode).toBe(RULE_FALLBACK.btMode)
    expect(rule.btMode).toBe('fallback')
    expect(rule.preferPtOverBt).toBe(true)
  })

  it('btMode 只认 always，其余一律 fallback', () => {
    expect(toRuleState({ btMode: 'always' }).btMode).toBe('always')
    expect(toRuleState({ btMode: 'ALWAYS' }).btMode).toBe('fallback')
    expect(toRuleState({ btMode: 'fallback' }).btMode).toBe('fallback')
    expect(toRuleState({ btMode: '' }).btMode).toBe('fallback')
  })

  it('preferPtOverBt 支持字符串布尔', () => {
    for (const value of [false, '0', 'off', 'no', 'none']) {
      expect(toRuleState({ preferPtOverBt: value }).preferPtOverBt).toBe(false)
    }
    for (const value of [true, '1', 'on', 'yes', undefined, null]) {
      expect(toRuleState({ preferPtOverBt: value }).preferPtOverBt).toBe(true)
    }
  })
})

describe('sameRule 对两个新字段的脏检查', () => {
  const base = toRuleState({})

  it('原值相同判干净', () => {
    expect(sameRule(toRuleState({}), base)).toBe(true)
  })

  it('btMode 或 preferPtOverBt 变化都算脏', () => {
    expect(sameRule({ ...base, btMode: 'always' }, base)).toBe(false)
    expect(sameRule({ ...base, preferPtOverBt: false }, base)).toBe(false)
  })
})

describe('btSourceUrlOk', () => {
  it('只认 http / https 且要有主机名', () => {
    expect(btSourceUrlOk('https://bt-api.example.test/search')).toBe(true)
    expect(btSourceUrlOk('http://198.51.100.20:9117/torznab')).toBe(true)
    expect(btSourceUrlOk('file:///etc/passwd')).toBe(false)
    expect(btSourceUrlOk('ftp://example.test/x')).toBe(false)
    expect(btSourceUrlOk('bt-api.example.test/search')).toBe(false)
    expect(btSourceUrlOk('')).toBe(false)
    expect(btSourceUrlOk(undefined)).toBe(false)
  })
})

describe('toBtSources', () => {
  it('非数组给空清单', () => {
    expect(toBtSources(null)).toEqual([])
    expect(toBtSources('x')).toEqual([])
    expect(toBtSources({})).toEqual([])
  })

  it('字段归一：协议、启停、优先级、校验开关', () => {
    const rows = toBtSources([
      { name: ' Jackett ', protocol: 'TORZNAB', url: 'http://198.51.100.20:9117/x',
        apikey: ' k ', enabled: 'false', priority: '7', verifySsl: '0' },
      { name: 'AVDB', url: 'https://bt-api.example.test/search', protocol: 'rss' },
    ])
    expect(rows[0]).toMatchObject({
      name: 'Jackett', protocol: 'torznab', apikey: 'k', enabled: false,
      priority: 7, verifySsl: false,
    })
    expect(rows[1].protocol).toBe('json')
    expect(rows[1].priority).toBe(2)      // 缺省按列表顺序
    expect(rows[1].enabled).toBe(true)
    expect(rows[1].verifySsl).toBe(true)
    expect(rows.every(row => row.id)).toBe(true)
  })

  it('名称空 / 地址非法的条目被丢弃', () => {
    const rows = toBtSources([
      { name: '', url: 'https://bt-api.example.test/search' },
      { name: 'bad', url: 'file:///etc/passwd' },
      { name: 'ok', url: 'https://bt-api.example.test/search' },
    ])
    assertNames(rows.map(row => row.name), ['ok'])
  })

  it('id 去重且稳定', () => {
    const raw = [
      { name: 'Jackett', url: 'http://198.51.100.20:9117/x' },
      { name: 'Jackett', url: 'http://198.51.100.20:9117/x' },
    ]
    const first = toBtSources(raw).map(row => row.id)
    const again = toBtSources(raw).map(row => row.id)
    expect(first).toEqual(again)
    expect(new Set(first).size).toBe(2)
  })

  it('保留 /bootstrap 摘要里的 hasApikey', () => {
    const rows = toBtSources([{ name: 'a', url: 'https://x.example.test/', hasApikey: true }])
    expect(rows[0].hasApikey).toBe(true)
  })
})

describe('blankBtSource', () => {
  it('默认是一条未启用的地址空行，但协议与校验开关就绪', () => {
    const row = blankBtSource(3)
    expect(row.name).toBe('')
    expect(row.url).toBe('')
    expect(row.protocol).toBe('json')
    expect(row.priority).toBe(3)
    expect(row.enabled).toBe(true)
    expect(row.verifySsl).toBe(true)
  })
})

/** 小工具：避免 vitest 的相等断言在中文数组上给出难读的 diff 文案。 */
function assertNames(actual: string[], expected: string[]): void {
  expect(actual.length).toBe(expected.length)
  expected.forEach((name, index) => expect(actual[index]).toBe(name))
}
