/**
 * FND-007：外部 BT 源草稿（稳定 uid / 字段级校验 / 参与 `sectionDirty('sites')`）
 * 与通知 CRON 输入框（本地文本与归一化分开，允许空中间态）。
 *
 * 组件的模板在 node 环境挂不上，所以把两处**真正会出错的状态逻辑**抽到了
 * `composables/btSourcesDraft.ts` 与 `composables/cronInput.ts`，这里直接对它们断言；
 * 模板接线（字段标红、`row.uid` 作 key）另有源码契约兜底。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'

import {
  addBtSource,
  applyBtSources,
  btDirty,
  btIssuesText,
  btRows,
  btSourceIssues,
  btSourcesPayload,
  moveBtSource,
  patchBtSource,
  removeBtSource,
  resetBtSourcesModule,
} from '../src/composables/btSourcesDraft'
import { useCronInput } from '../src/composables/cronInput'
import { useSettingsDraft } from '../src/composables/useSettingsDraft'
import { cronReady, normalizeCron } from '../src/components/settings/panels'
import sitesPanelSrc from '../src/components/settings/SitesPanel.vue?raw'
import notifyPanelSrc from '../src/components/settings/NotifyPanel.vue?raw'

const TWO = [
  { name: 'Jackett', url: 'https://jackett.example.test/api', protocol: 'json', priority: 1, enabled: true },
  { name: 'Prowlarr', url: 'https://prowlarr.example.test/1/api', protocol: 'torznab', priority: 2, enabled: false },
]

beforeEach(() => {
  resetBtSourcesModule()
})

describe('外部 BT 源：字段级校验（FND-007）', () => {
  it('空名称 / 非法地址逐行给出原因与行号，不再静默过滤', () => {
    // 非法行来自用户编辑（清空名称、把地址改成 ftp、点了「添加源」还没填）——
    // 服务端回包（`applyBtSources`）本身是归一过的，不会带非法行。
    applyBtSources(TWO)
    const [first, second] = btRows.value
    patchBtSource(first!.uid, { name: '   ' })
    patchBtSource(second!.uid, { url: 'ftp://bad.example.test/x' })
    addBtSource()

    const issues = btSourceIssues()
    expect(issues).toHaveLength(3)
    expect(issues[0]).toEqual({
      uid: btRows.value[0]!.uid, line: 1, name: '名称不能为空', url: '', advanced: '',
    })
    expect(issues[1]!.line).toBe(2)
    expect(issues[1]!.url).toContain('http:// 或 https://')
    expect(issues[2]!.name).toBe('名称不能为空')
    expect(issues[2]!.url).toBe('地址不能为空')

    const text = btIssuesText(issues)
    expect(text).toContain('有 3 行外部源不合法')
    expect(text).toContain('第 1 行：名称不能为空')
    expect(text).toContain('第 2 行：地址必须是 http:// 或 https:// 且有主机名')
  })

  it('全部合法时没有拦截文案', () => {
    applyBtSources(TWO)
    expect(btSourceIssues()).toEqual([])
    expect(btIssuesText([])).toBe('')
  })
})

describe('外部 BT 源：稳定 uid 与脏标记', () => {
  it('提交载荷不带前端专用的 uid；加载完不脏，改一下就脏', () => {
    applyBtSources(TWO)
    expect(btDirty.value).toBe(false)
    const payload = btSourcesPayload()
    expect(payload).toHaveLength(2)
    expect(Object.keys(payload[0]!)).not.toContain('uid')
    expect(payload.map(item => item.name)).toEqual(['Jackett', 'Prowlarr'])

    const first = btRows.value[0]!.uid
    patchBtSource(first, { name: 'Jackett 2' })
    expect(btDirty.value).toBe(true)
  })

  it('删掉第 1 行后，第 2 行的 uid 不变（测试态不会串到别的源上）', () => {
    applyBtSources(TWO)
    const [first, second] = btRows.value.map(row => row.uid)
    expect(first).not.toBe(second)

    removeBtSource(first!)
    expect(btRows.value).toHaveLength(1)
    expect(btRows.value[0]!.uid).toBe(second)
    expect(btRows.value[0]!.name).toBe('Prowlarr')

    // 用 uid 改这一行，别的（已删的）行不受影响
    patchBtSource(second!, { name: 'Prowlarr 改' })
    expect(btRows.value.map(row => row.name)).toEqual(['Prowlarr 改'])
  })

  it('上下移之后 uid 跟着行走（顺序变了，身份没变）', () => {
    applyBtSources(TWO)
    const ids = btRows.value.map(row => row.uid)
    moveBtSource(ids[1]!, -1)
    expect(btRows.value.map(row => row.uid)).toEqual([ids[1], ids[0]])
    expect(btRows.value.map(row => row.name)).toEqual(['Prowlarr', 'Jackett'])
    expect(btRows.value.map(row => row.priority)).toEqual([1, 2])
  })

  it('新加的行有独立 uid；「丢弃未保存改动」回到上次落库那份', async () => {
    const { resetBtSourcesDraft } = await import('../src/composables/btSourcesDraft')
    applyBtSources(TWO)
    const before = btRows.value.map(row => row.uid)
    const added = addBtSource()
    expect(btRows.value).toHaveLength(3)
    expect(before).not.toContain(added)
    expect(btDirty.value).toBe(true)

    resetBtSourcesDraft()
    expect(btRows.value).toHaveLength(2)
    expect(btDirty.value).toBe(false)
  })

  it("未保存的外部源算进 sectionDirty('sites')，但不点亮顶条「保存修改」", async () => {
    const api = {
      get: vi.fn(async () => ({ success: true, rule: { res: '1080p', minSeeders: 3 } })),
      post: vi.fn(async () => ({ success: true })),
    } as any
    const draft = useSettingsDraft({
      api,
      initialConfig: { enabled: true, proxy: '', cache_max_gb: '1' },
      onSaveHost: vi.fn(),
    })
    await draft.load()
    expect(draft.sectionDirty('sites')).toBe(false)

    addBtSource()
    expect(draft.sectionDirty('sites')).toBe(true)
    expect(draft.dirty.value).toBe(false)   // 顶条保存不提交外部源，不能点亮它
  })
})

describe('通知 CRON：本地输入与归一化分开（FND-007）', () => {
  it('归一/可提交判据：空串不是「可提交」，压空白后剩 5 段才算', () => {
    expect(normalizeCron(' 0   */6 * * * ')).toBe('0 */6 * * *')
    expect(normalizeCron('')).toBe('')
    expect(cronReady('')).toBe(false)
    expect(cronReady('0 */2')).toBe(false)
    expect(cronReady('0 */6 * * *')).toBe(true)
  })

  it('清空输入框保持空串（不回填默认值），失焦时恢复草稿当前值', () => {
    const patches: string[] = []
    const cron = useCronInput({ current: () => '0 */2 * * *', patch: value => patches.push(value) })

    cron.focus()
    cron.input('')
    expect(cron.text.value).toBe('')
    expect(patches).toEqual([])              // 清空不触发 patch，也就不会被回填

    cron.blur()
    expect(cron.text.value).toBe('0 */2 * * *')
    expect(patches).toEqual([])              // 当成「取消这次编辑」，不误伤已有时间表
  })

  it('输入满 5 段就推进草稿；写了一半失焦则回落默认值', () => {
    const patches: string[] = []
    const cron = useCronInput({ current: () => '0 */2 * * *', patch: value => patches.push(value) })

    cron.focus()
    cron.input('0 */6 * * *')
    expect(patches).toEqual(['0 */6 * * *'])

    cron.input('0 */6 * *')
    expect(patches).toEqual(['0 */6 * * *'])
    cron.blur()
    expect(cron.text.value).toBe('30 9,14,21 * * *')
    expect(patches).toEqual(['0 */6 * * *', '30 9,14,21 * * *'])
  })

  it('草稿从别处变化时同步输入框，但正在输入时不抢光标', async () => {
    const current = ref('30 9,14,21 * * *')
    const cron = useCronInput({ current: () => current.value, patch: () => {} })

    current.value = '0 3 * * *'
    await nextTick()
    expect(cron.text.value).toBe('0 3 * * *')

    cron.focus()
    cron.input('0 */6 *')
    current.value = '0 3 * * *'
    await nextTick()
    expect(cron.text.value).toBe('0 */6 *')   // 聚焦期间不回填
  })
})

describe('面板接线（源码契约）', () => {
  it('SitesPanel：行 key 用稳定 uid、字段级标红、保存前先校验', () => {
    expect(sitesPanelSrc).toContain(':key="row.uid"')
    expect(sitesPanelSrc).toContain('nameError(row.uid)')
    expect(sitesPanelSrc).toContain('urlError(row.uid)')
    expect(sitesPanelSrc).toContain('const issues = btSourceIssues()')
    expect(sitesPanelSrc).toContain('btIssuesText(issues)')
    expect(sitesPanelSrc).not.toContain('draft-${index}')
  })

  it('NotifyPanel：输入框走本地文本机，失焦才归一', () => {
    expect(notifyPanelSrc).toContain('useCronInput(')
    expect(notifyPanelSrc).toContain('@blur="cron.blur"')
    expect(notifyPanelSrc).not.toContain("patch({ notifyCron: text || NOTIFY_DEFAULTS.notifyCron })")
  })
})
