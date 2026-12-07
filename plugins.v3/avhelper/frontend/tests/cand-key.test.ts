/**
 * 候选行唯一键（FND-002 前端一半）。
 *
 * 用户症状：同一个站点常有多条候选（同名不同版本 / 4K / 字幕 / 被淘汰的那几条），
 * 点第 2 条「下载」却永远下第 1 条，而且整站所有行一起转圈。
 *
 * 口径：行锁与请求载荷都用后端的候选键 `cid`（`c0`/`c1`…，老任务按下标回落），
 * 不再用站点名。这里锁住三件事：
 * 1. 同站三条候选得到三个**不同**的行 key 与三个不同的 `cid`；
 * 2. 载荷带 `cid`、淘汰行带 `force`；
 * 3. `CandTable` / 两个视图 / store 的闸门真的用了这套键（源码契约，`.vue` 在 node 环境挂不上）。
 */

import { parse } from '@vue/compiler-sfc'
import { describe, expect, it } from 'vitest'
import { candDownloadPayload, candidateKey, rowLockKey } from '../src/composables/candKey'
import candTableSrc from '../src/components/common/CandTable.vue?raw'
import tasksViewSrc from '../src/components/views/TasksView.vue?raw'
import siteSearchSrc from '../src/components/views/SiteSearchView.vue?raw'
import storeSrc from '../src/composables/usePluginStore.ts?raw'

/** 同站三条：合格 A、合格 4K B、淘汰 C（后端给 `cid` 的那种新任务）。 */
const THREE = [
  { site: '馒头', cid: 'c0', res: '1080p', pass: true },
  { site: '馒头', cid: 'c1', res: '2160p', pass: true },
  { site: '馒头', cid: 'c2', res: '1080p', pass: false },
]

/** 老任务：落库时还没有 `cid` 字段。 */
const THREE_OLD = THREE.map(({ cid: _cid, ...rest }) => rest)

describe('候选键（candidateKey / rowLockKey）', () => {
  it('同站三条候选：行 key 与 cid 两两不同（老实现按站点算，三条共用一个 key）', () => {
    const keys = THREE.map((cand, index) => rowLockKey('t123', candidateKey(cand, index)))
    const cids = THREE.map((cand, index) => candidateKey(cand, index))
    expect(cids).toEqual(['c0', 'c1', 'c2'])
    expect(keys).toEqual(['t123|c0', 't123|c1', 't123|c2'])
    expect(new Set(keys).size).toBe(3)
  })

  it('老任务没有 cid：按数组下标回落成同一个形状', () => {
    expect(THREE_OLD.map((cand, index) => candidateKey(cand, index))).toEqual(['c0', 'c1', 'c2'])
  })

  it('后端给的 cid 优先（不按下标重算）', () => {
    expect(candidateKey({ cid: 'x9' }, 3)).toBe('x9')
    expect(candidateKey({}, 0)).toBe('c0')
    expect(candidateKey(null, 2)).toBe('c2')
  })
})

describe('下载载荷（candDownloadPayload）', () => {
  it('点第二条带第二条的 cid，淘汰行带 force', () => {
    expect(candDownloadPayload('t123', THREE[1], 1)).toEqual({
      taskId: 't123',
      site: '馒头',
      force: false,
      cid: 'c1',
    })
    expect(candDownloadPayload('t123', THREE[2], 2, true)).toEqual({
      taskId: 't123',
      site: '馒头',
      force: true,
      cid: 'c2',
    })
  })
})

describe('CandTable / 视图 / store 的键口径（源码契约）', () => {
  const candTable = parse(candTableSrc).descriptor
  const script = candTable.scriptSetup?.content || ''
  const template = candTable.template?.content || ''

  it('CandTable 的行 key、行锁、载荷都用候选键', () => {
    expect(script).toContain("from '../../composables/candKey'")
    expect(script).toContain('candDownloadPayload(taskId.value, cand, index, !isPass(cand))')
    expect(script).toContain('rowLockKey(taskId.value, candidateKey(cand, index))')
    // 老写法（按站点拼 key）必须消失
    expect(script).not.toContain('`${taskId.value}|${String(cand.site || \'\')}`')
    // 模板：转圈 / 点击都要带当前行下标（否则同站多行共用一个 key）
    expect(template).toContain('pending[lockKey(row.cand, row.index)]')
    expect(template).toContain('onDownload(row.cand, row.index)')
  })

  it('两个视图都把 cid 透传给 store 与 clearRow', () => {
    for (const src of [tasksViewSrc, siteSearchSrc]) {
      expect(src).toContain(
        'startDownload(payload.taskId, payload.site, payload.force, payload.cid)',
      )
      expect(src).toContain('clearRow(payload.taskId, payload.cid)')
      expect(src).toContain("type { CandDownloadPayload")
    }
  })

  it('store 的闸门按行（任务 + 候选键）分，请求体带 cid', () => {
    expect(storeSrc).toContain('const mine = String(cid ?? \'\').trim()')
    expect(storeSrc).toContain('`download:${id}|${mine || String(site ?? \'\')}`')
    expect(storeSrc).toContain('if (mine) body.cid = mine')
    // 老实现：整站一个 key（点一行锁死整站）
    expect(storeSrc).not.toContain('`download:${id}|${String(site ?? \'\')}`')
  })
})
