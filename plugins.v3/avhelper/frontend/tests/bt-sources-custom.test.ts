/**
 * v1.1.8：外部源「自定义 REST」的前端口径。
 *
 * 钉住五件事：
 * 1. `toBtSources()` 认第三种协议 `custom`，并把 `authHeader` / `authPrefix` /
 *    `headers` / `params` / `mapping` 都归一出来（旧配置缺这些键时是空表/空串）；
 * 2. URL 模板的占位符**不许进 scheme / host / userinfo**（与后端 `template_problem()` 同口径）；
 * 3. 请求头 / 查询参数 / 字段映射的字段级校验（与后端 `header_problem()` / `param_problem()` /
 *    `path_problem()` 同口径），并参与保存前拦截；
 * 4. 「填入常见模板」只覆盖协议与请求相关字段，不动名称 / API Key / 启停 / 优先级；
 * 5. 面板源码契约：主列表只多一个「高级设置」按钮，请求头表与映射表都在弹窗里。
 */
import { beforeEach, describe, expect, it } from 'vitest'

import {
  addBtSource,
  applyBtSources,
  btAdvancedIssueText,
  btAdvancedPatch,
  btAdvancedProblems,
  btIssuesText,
  btRows,
  btSourceIssues,
  btSourcesPayload,
  normalizeBtMapping,
  normalizeBtPairs,
  patchBtSource,
  resetBtSourcesModule,
} from '../src/composables/btSourcesDraft'
import { applyBtSourceTemplate, BT_SOURCE_TEMPLATES } from '../src/composables/btSourceTemplates'
import {
  blankBtSource,
  btHeaderIssue,
  btMappingPathIssue,
  btParamIssue,
  btSourceTemplateIssue,
  btSourceUrlOk,
  toBtSources,
  toBtSourceMapping,
} from '../src/composables/settingsModel'
import sitesPanelSrc from '../src/components/settings/SitesPanel.vue?raw'

const HOST = 'https://bt-api.example.test/search'
const KEY = 'test-key-123'

beforeEach(() => {
  resetBtSourcesModule()
})

describe('toBtSources：自定义 REST 与高级字段', () => {
  it('认 custom 协议并把高级字段归一出来', () => {
    const rows = toBtSources([{
      name: 'Avdb',
      protocol: 'CUSTOM',
      url: 'http://bt-api.example.test/api/v1/articles/torrents?keyword={code}',
      apikey: KEY,
      authHeader: 'X-API-Key',
      authPrefix: 'Token ',
      headers: [{ key: 'X-Custom', value: 'v' }, { key: '  ', value: 'dropped' }],
      params: [{ key: 'num', value: '20' }],
      mapping: { listPath: ' data.items ', title: 'name', unknown: 'ignored' },
    }])
    expect(rows).toHaveLength(1)
    const row = rows[0]!
    expect(row.protocol).toBe('custom')
    expect(row.authHeader).toBe('X-API-Key')
    expect(row.authPrefix).toBe('Token ')
    expect(row.headers).toEqual([{ key: 'X-Custom', value: 'v' }])
    expect(row.params).toEqual([{ key: 'num', value: '20' }])
    expect(row.mapping.listPath).toBe('data.items')
    expect(row.mapping.title).toBe('name')
    expect(Object.keys(row.mapping)).not.toContain('unknown')
  })

  it('旧配置缺高级字段时给空表 / 空串（零变化）', () => {
    const rows = toBtSources([{ name: 'Jackett', protocol: 'torznab', url: HOST }])
    const row = rows[0]!
    expect(row.authHeader).toBe('')
    expect(row.authPrefix).toBe('')
    expect(row.headers).toEqual([])
    expect(row.params).toEqual([])
    expect(row.mapping).toEqual(toBtSourceMapping({}))
  })

  it('占位符进了 host / userinfo 的条目直接丢弃（保存前拦截）', () => {
    const rows = toBtSources([
      { name: 'bad-host', url: 'http://{host}/api?k={code}' },
      { name: 'bad-user', url: 'https://{user}@bt.example.test/x' },
      { name: 'bad-port', url: 'http://bt.example.test:{port}/x' },
      { name: 'ok', url: 'https://bt.example.test/api?k={code}' },
    ])
    expect(rows.map(row => row.name)).toEqual(['ok'])
  })
})

describe('btSourceTemplateIssue：占位符只许在路径与查询参数里', () => {
  it('主机名 / 端口 / userinfo / 协议头一律拒', () => {
    expect(btSourceTemplateIssue('http://{host}/api')).toContain('主机名')
    expect(btSourceTemplateIssue('https://user:pass@{host}/api')).toContain('主机名') // sensitive-ok：反例夹具（SSRF 要挡的正是这种写法）
    expect(btSourceTemplateIssue('http://bt.example.test:{port}/x')).toContain('主机名')
    expect(btSourceTemplateIssue('{scheme}://bt.example.test/x')).toContain('协议头')
  })

  it('路径与查询串里的占位符没问题', () => {
    expect(btSourceTemplateIssue('https://bt.example.test/{code}?k={keyword}')).toBe('')
    expect(btSourceTemplateIssue('https://bt.example.test/api?query={q}&x=1')).toBe('')
    expect(btSourceTemplateIssue('')).toBe('')
  })
})

describe('请求头 / 查询参数 / 字段路径的字段级校验', () => {
  it('请求头名称、危险头、CRLF 都拦下', () => {
    expect(btHeaderIssue('X-API-Key', 'v')).toBe('')
    expect(btHeaderIssue('', 'v')).toContain('不能为空')
    expect(btHeaderIssue('Bad Name', 'v')).toContain('只能含字母')
    expect(btHeaderIssue('Host', 'evil.test')).toContain('不允许覆盖')
    expect(btHeaderIssue('X-Bad', 'a\r\nB: c')).toContain('换行')
    expect(btHeaderIssue('X-Bad', 'a\u0000b')).toContain('换行')
  })

  it('查询参数名不能含分隔符，值不能换行', () => {
    expect(btParamIssue('num', '20')).toBe('')
    expect(btParamIssue('bad&name', '1')).toContain('非法字符')
    expect(btParamIssue('num', 'a\nb')).toContain('换行')
  })

  it('字段路径最多 6 层且只认键名 / 下标', () => {
    expect(btMappingPathIssue('data.items')).toBe('')
    expect(btMappingPathIssue('files.0.url')).toBe('')
    expect(btMappingPathIssue('a.b.c.d.e.f')).toBe('')
    expect(btMappingPathIssue('a.b.c.d.e.f.g')).toContain('6 层')
    expect(btMappingPathIssue('data..items')).toContain('空段')
    expect(btMappingPathIssue('data[0]')).toContain('只认纯键名')
  })
})

describe('btSourceIssues：高级设置参与保存前拦截', () => {
  it('请求头注入 / 映射超层 / 鉴权头非法都会阻止保存', () => {
    applyBtSources([{
      name: 'Avdb', protocol: 'custom', url: 'https://bt.example.test/api?k={code}',
      apikey: KEY,
      headers: [{ key: 'X-Bad', value: 'a\nb' }],
      params: [{ key: 'bad&name', value: '1' }],
      mapping: { listPath: 'a.b.c.d.e.f.g' },
      authHeader: 'Bad Header',
    }])
    const issues = btSourceIssues()
    expect(issues).toHaveLength(1)
    const issue = issues[0]!
    expect(issue.advanced).toContain('请求头')
    expect(issue.advanced).toContain('查询参数')
    expect(issue.advanced).toContain('字段映射')
    expect(issue.advanced).toContain('鉴权头名')

    const text = btIssuesText(issues)
    expect(text).toContain('未保存')
    expect(text).toContain('请求头')
  })

  it('高级设置没问题时不拦截', () => {
    applyBtSources([{
      name: 'Avdb', protocol: 'custom', url: 'https://bt.example.test/api?k={code}',
      headers: [{ key: 'X-Custom', value: 'v' }],
      params: [{ key: 'num', value: '20' }],
      mapping: { listPath: 'data.items', downloadUrl: 'files.0.url' },
    }])
    expect(btSourceIssues()).toEqual([])
  })

  it('btAdvancedIssueText 给一句可读文案', () => {
    const row = {
      ...blankBtSource(),
      headers: [{ key: 'Host', value: 'evil.test' }],
    }
    expect(btAdvancedProblems(row)).toHaveLength(1)
    expect(btAdvancedIssueText(row)).toContain('高级设置有 1 项不合法')
    expect(btAdvancedIssueText(blankBtSource())).toBe('')
  })
})

describe('填入常见模板', () => {
  it('Avdb 模板铺出 custom + X-API-Key + 参数 + 映射，且不动名称与密钥', () => {
    const base = {
      ...blankBtSource(4),
      name: '我的 Avdb',
      apikey: KEY,
      verifySsl: false,
    }
    const row = applyBtSourceTemplate(base, 'avdb')
    expect(row.protocol).toBe('custom')
    expect(row.url).toContain('articles/torrents?keyword={code}')
    expect(row.authHeader).toBe('X-API-Key')
    expect(row.params).toEqual([{ key: 'num', value: '20' }])
    expect(row.mapping.listPath).toBe('data.items')
    expect(row.mapping.downloadUrl).toBe('download_url')
    expect(row.name).toBe('我的 Avdb')
    expect(row.apikey).toBe(KEY)
    expect(row.priority).toBe(4)
    expect(row.verifySsl).toBe(false)
  })

  it('深层嵌套模板示范数组下标路径', () => {
    const row = applyBtSourceTemplate(blankBtSource(), 'nested')
    expect(row.protocol).toBe('custom')
    expect(row.mapping.listPath).toBe('data.list')
    expect(row.mapping.downloadUrl).toBe('files.0.url')
  })

  it('Torznab 模板不配请求头（apikey 走查询参数）', () => {
    const row = applyBtSourceTemplate(blankBtSource(), 'torznab')
    expect(row.protocol).toBe('torznab')
    expect(row.authHeader).toBe('')
    expect(row.headers).toEqual([])
    expect(row.url).toContain('torznab')
  })

  it('每个模板的 URL 都过得了模板校验，且 key 唯一', () => {
    const keys = BT_SOURCE_TEMPLATES.map(item => item.key)
    expect(new Set(keys).size).toBe(keys.length)
    for (const template of BT_SOURCE_TEMPLATES) {
      expect(btSourceTemplateIssue(template.patch.url)).toBe('')
      // 模板里的 HOST 是给人改的主机名占位，不是 `{}` 占位符
      expect(btSourceUrlOk(template.patch.url.replace('HOST', 'bt.example.test'))).toBe(true)
    }
  })

  it('未知模板原样复制（不炸）', () => {
    const row = applyBtSourceTemplate(blankBtSource(), 'nope')
    expect(row.protocol).toBe('json')
  })
})

describe('高级设置的归一工具', () => {
  it('normalizeBtPairs 丢掉空名称行', () => {
    expect(normalizeBtPairs([
      { key: ' a ', value: 1 }, { key: '', value: 'x' }, { key: 'b' },
    ])).toEqual([{ key: 'a', value: '1' }, { key: 'b', value: '' }])
  })

  it('normalizeBtMapping 去空白且只留已知键', () => {
    expect(normalizeBtMapping({ listPath: ' data.items ', size: '  ', nope: 'x' }))
      .toMatchObject({ listPath: 'data.items', size: '' })
  })

  it('btAdvancedPatch 只归一弹窗能改的字段，不动名称 / 密钥 / 优先级', () => {
    const row = {
      ...blankBtSource(3),
      name: 'Avdb',
      apikey: KEY,
      url: '  https://bt.example.test/api?k={code}  ',
      authHeader: ' X-API-Key ',
      authPrefix: 'Bearer ',
      headers: [{ key: ' X-A ', value: '1' }, { key: '', value: 'dropped' }],
      params: [{ key: 'num', value: '20' }],
      mapping: { ...toBtSourceMapping({}), listPath: ' data.items ' },
      verifySsl: false,
    }
    const patch = btAdvancedPatch(row)
    expect(patch.url).toBe('https://bt.example.test/api?k={code}')
    expect(patch.authHeader).toBe('X-API-Key')
    expect(patch.headers).toEqual([{ key: 'X-A', value: '1' }])
    expect(patch.params).toEqual([{ key: 'num', value: '20' }])
    expect(patch.mapping?.listPath).toBe('data.items')
    expect(patch.verifySsl).toBe(false)
    expect('name' in patch).toBe(false)
    expect('apikey' in patch).toBe(false)
    expect('priority' in patch).toBe(false)
  })
})

describe('草稿载荷带高级字段', () => {
  it('保存载荷包含 headers/params/mapping/authHeader/authPrefix', () => {
    applyBtSources([{ name: 'Avdb', protocol: 'custom', url: HOST }])
    const uid = btRows.value[0]!.uid
    patchBtSource(uid, {
      authHeader: 'Authorization',
      authPrefix: 'Token ',
      headers: [{ key: 'X-A', value: '1' }],
      params: [{ key: 'num', value: '20' }],
      mapping: { ...toBtSourceMapping({}), listPath: 'data.items' },
    })
    const payload = btSourcesPayload()
    expect(payload[0]).toMatchObject({
      authHeader: 'Authorization',
      authPrefix: 'Token ',
      headers: [{ key: 'X-A', value: '1' }],
      params: [{ key: 'num', value: '20' }],
    })
    expect(payload[0]!.mapping.listPath).toBe('data.items')
    expect(Object.keys(payload[0]!)).not.toContain('uid')
  })

  it('新加的行默认没有高级配置（留空 = 自动识别）', () => {
    addBtSource()
    const row = btRows.value[0]!
    expect(row.headers).toEqual([])
    expect(row.params).toEqual([])
    expect(row.mapping.listPath).toBe('')
  })
})

describe('SitesPanel 源码契约（主列表精简 + 高级弹窗）', () => {
  // 只取 `<template>` 里「高级设置弹窗」之前的那段 = 主列表区域：
  // 请求头 / 映射表绝不能出现在这里（`SitesPanel.vue` 的防堆砌约定）
  const templateOnly = sitesPanelSrc.split('<template>')[1] || ''
  const mainList = templateOnly.split('高级设置（v1.1.8）')[0] || ''

  it('主列表只多一个「高级设置」按钮，不把表格铺开', () => {
    expect(sitesPanelSrc).toContain('aria-label="高级设置"')
    expect(sitesPanelSrc).toContain('openAdvanced(row.uid)')
    expect(mainList).not.toContain('advDraft.headers')
    expect(mainList).not.toContain('MAPPING_FIELDS')
    expect(mainList).not.toContain('请求头（')
  })

  it('弹窗里有模板下拉、请求头表、参数表、证书开关与映射折叠区', () => {
    expect(sitesPanelSrc).toContain('填入常见模板')
    expect(sitesPanelSrc).toContain('fillTemplate')
    expect(sitesPanelSrc).toContain('advDraft.headers')
    expect(sitesPanelSrc).toContain('advDraft.params')
    expect(sitesPanelSrc).toContain('advDraft.verifySsl')
    expect(sitesPanelSrc).toContain('advMappingOpen')
    expect(sitesPanelSrc).toContain('MAPPING_FIELDS')
  })

  it('应用前先校验模板与高级项，且草稿是深拷贝', () => {
    expect(sitesPanelSrc).toContain('btSourceTemplateIssue(url)')
    expect(sitesPanelSrc).toContain('btAdvancedIssueText(row)')
    expect(sitesPanelSrc).toContain('btAdvancedPatch(row)')
    expect(sitesPanelSrc).toContain('cloneBtRow')
  })

  it('占位符提示与 Torznab 的 API Key 文案已纠正', () => {
    expect(sitesPanelSrc).toContain('不写占位符才默认追加 ?q=')
    expect(sitesPanelSrc).toContain('随查询参数 apikey 发送')
    expect(sitesPanelSrc).not.toContain('只随请求头发送，不进日志')
  })

  it('探活的「命中但一条都下不了」按警告色画（不是绿字）', () => {
    expect(sitesPanelSrc).toContain('!btTest[row.uid]!.warn')
    expect(sitesPanelSrc).toContain('payload.warn === true')
  })

  it('三协议都在协议下拉里', () => {
    expect(sitesPanelSrc).toContain("value: 'custom', title: '自定义 REST'")
  })
})
