/**
 * 候选行的稳定唯一键与下载载荷（FND-002）。
 *
 * 问题：同一个任务里同站常有多条候选（同名不同版本 / 4K / 字幕 / 被淘汰的那几条），
 * 老实现用 `任务id|站点` 当行 key、只把 `site` 发回去，后端按 `site` 取该站**第一条**
 * 合格候选 —— 点第 2 条永远下第 1 条，整站按钮还一起转圈。
 *
 * 现在：后端给每条候选一个 `cid`（= 落库时它在 `cands` 里的下标，`c0` / `c1`…，
 * 见 `tasks.candidate_key()`），前端按 `任务id|cid` 记行锁，并把 `cid` 一起发给
 * `POST /tasks/download`。**老任务**（本次改版之前落库）没有该字段，按当前数组下标回落
 * 成同一个形状；后端匹配时用的是同一个口径，两边必须一致。
 *
 * 为什么单开一个模块：`.vue` 在 node 环境（vitest）挂不上，唯一键与载荷的口径只能抽出来
 * 才测得到；`CandTable` 与两个视图都从这里取，别各自拼字符串。
 */

/** 候选里本模块要读的字段（`Candidate` 未登记 `cid`，按字典读，与 `aiUncensored` 同一手法）。 */
export interface CandidateKeySource {
  cid?: unknown
  site?: unknown
}

/** `CandTable` 发出的「下载」/「仍要下载」载荷（后端 `api_task_download` 的请求体）。 */
export interface CandDownloadPayload {
  /** 任务 id。 */
  taskId: string
  /** 站点名（`cid` 对得上时后端不靠它挑种，但提示文案与旧版回退还要用）。 */
  site: string
  /** `true` = 「仍要下载」，允许下载被规则淘汰的候选。 */
  force: boolean
  /** 用户点的那一行候选的唯一键：`c0` / `c1`…（后端优先按它匹配）。 */
  cid: string
}

/** 超时安全阀的载荷：哪一行的请求一直没结论（父组件只提示，不碰别的行）。 */
export interface CandTimeoutPayload {
  taskId: string
  site: string
  cid: string
}

/**
 * 一条候选的唯一键：优先用后端给的 `cid`，没有（老任务）就按下标回落成 `c{index}`。
 *
 * :param cand: 候选字典（模板里也可能传空对象）
 * :param index: 它在 `task.cands` 里的下标
 */
export function candidateKey(cand: CandidateKeySource | null | undefined, index: number): string {
  const explicit = String(cand?.cid ?? '').trim()
  return explicit || `c${index}`
}

/**
 * 行锁 key：`任务id|cid`。同站多候选各有各的锁，点一行只转那一行。
 *
 * 空 `cid` 不在预期内（`candidateKey()` 总会给出一个），仍然拼进去 —— 宁可锁不住，
 * 也不要退化成 `任务id|` 之外再叠一层站点名（那正是老 bug 的形状）。
 */
export function rowLockKey(taskId: string, cid: string): string {
  return `${String(taskId ?? '')}|${String(cid ?? '')}`
}

/** 组一份「下载」载荷（`cid` 由候选与下标算，视图不再自己拼）。 */
export function candDownloadPayload(
  taskId: string,
  cand: CandidateKeySource | null | undefined,
  index: number,
  force = false,
): CandDownloadPayload {
  return {
    taskId: String(taskId ?? ''),
    site: String(cand?.site ?? ''),
    force: !!force,
    cid: candidateKey(cand, index),
  }
}
