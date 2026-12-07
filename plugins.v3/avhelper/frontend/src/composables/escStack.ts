/**
 * 浮层 Escape 栈（FND-006）。
 *
 * 问题：详情抽屉、剧照灯箱、通知抽屉、备注弹窗**各自**在 `document` 上注册了
 * `keydown`（捕获阶段）监听。灯箱与抽屉同时开着时，一次 Esc 先被灯箱关掉，
 * 事件继续传给抽屉 —— 抽屉看到 `isOpen()` 已经是 `false` 了，于是把详情也关了：
 * 一次按键关两层。备注弹窗同理（`memoryDialog` 没被检查）。
 *
 * 规则：**一次 Esc 只关最上层**。实现成一个显式栈，而不是在每处手写"先看灯箱、再看
 * 备注弹窗、再看宿主确认框"的顺序判断（那种写法每加一层要改所有组件）。
 *
 * 语义：
 * - 谁**自己**是浮层，谁在打开时 `push` 一层、关闭时 `pop`；后打开的在上面；
 * - `document` 上只有一个捕获监听（栈非空时才挂），它只交给**栈顶**；
 * - 栈顶处理完就 `preventDefault + stopImmediatePropagation`，Vuetify 的
 *   `v-overlay`（浮层元素上的冒泡监听）与其它组件的监听都收不到这次按键；
 * - 顶层返回 `'pass'` 表示"这次 Esc 归宿主自己的模态框（如宿主确认弹窗），别管我，
 *   也别往下传" —— 栈既不消费事件，也不叫醒下层。
 * - `barrier`（`pushEscBarrier`）：由壳在"宿主自己画的模态框盖在所有浮层之上"时挂上
 *   （设置窗口），此时整张栈让位，Esc 交回 Vuetify 处理它自己的弹窗。
 *
 * 为什么必须 `stopImmediatePropagation`（而不是只 `preventDefault`）：同一个
 * `keydown` 会按注册顺序触发**所有** document 监听，只 preventDefault 挡不住下一个人。
 */

/** `keydown` 事件里用得到的那点形状（便于单测直接构造假事件）。 */
export interface EscKeyEvent {
  key: string
  preventDefault?: () => void
  stopImmediatePropagation?: () => void
}

/**
 * 栈顶的处置：
 * - `'consume'` / `undefined` / `true`：这次 Esc 已处理，事件到此为止（**不**再问下层）；
 * - `'pass'`：栈不消费，也不阻断传播（交给宿主自己的模态框，比如原生确认框）。
 */
export type EscVerdict = 'consume' | 'pass' | void | boolean

export type EscLayerHandler = (event: EscKeyEvent) => EscVerdict

export interface EscStack {
  /** 压入一层，返回出栈函数（幂等）。 */
  push(handler: EscLayerHandler): () => void
  /** 把一次按键交给栈顶；返回"是否消费"（只有 `'pass'` 算没消费）。 */
  handle(event: EscKeyEvent): boolean
  size(): number
  clear(): void
}

function isEscape(event: EscKeyEvent): boolean {
  return event.key === 'Escape' || event.key === 'Esc'
}

export function createEscStack(): EscStack {
  const layers: EscLayerHandler[] = []
  return {
    push(handler: EscLayerHandler): () => void {
      layers.push(handler)
      let released = false
      return () => {
        if (released) return
        released = true
        const index = layers.lastIndexOf(handler)
        if (index >= 0) layers.splice(index, 1)
      }
    },
    handle(event: EscKeyEvent): boolean {
      if (!isEscape(event)) return false
      const top = layers[layers.length - 1]
      if (!top) return false
      // 只认 `'pass'` 为"不消费"；其余（含 `undefined` / `false`）都视为已处理。
      return top(event) !== 'pass'
    },
    size: () => layers.length,
    clear() {
      layers.length = 0
    },
  }
}

/**
 * 把一次按键交给栈：真的消费了才 `preventDefault + stopImmediatePropagation`。
 *
 * 单独导出是为了让单测能在没有 DOM 的环境里派发一次真实的 Escape（FND-006 的复验口径）。
 */
export function dispatchEsc(stack: EscStack, event: EscKeyEvent): boolean {
  if (!isEscape(event)) return false
  const consumed = stack.handle(event)
  if (consumed) {
    event.preventDefault?.()
    event.stopImmediatePropagation?.()
  }
  return consumed
}

/** 进程内唯一的那张栈（组件与壳共用）。 */
export const escStack = createEscStack()

let bound = false

function onDocumentKeydown(event: KeyboardEvent): void {
  if (barriers > 0) return
  dispatchEsc(escStack, event)
}

function bindDocument(): void {
  if (bound || typeof document === 'undefined') return
  bound = true
  // 捕获阶段：必须早于 Vuetify `v-overlay` 在浮层元素上的冒泡监听。
  document.addEventListener('keydown', onDocumentKeydown, true)
}

function unbindDocument(): void {
  if (!bound || typeof document === 'undefined') return
  bound = false
  document.removeEventListener('keydown', onDocumentKeydown, true)
}

/**
 * 压一层浮层（打开时调用），返回出栈函数（关闭时调用）。
 *
 * 没人用的时候 `document` 上没有监听：设置窗口、站点选择弹窗这些纯 Vuetify 弹窗的
 * Esc 行为保持原样。
 */
export function pushEscLayer(handler: EscLayerHandler): () => void {
  const release = escStack.push(handler)
  bindDocument()
  return () => {
    release()
    if (escStack.size() === 0) unbindDocument()
  }
}

let barriers = 0

/**
 * 挂一道"让位闸"：宿主自己画的模态框（设置窗口 / 原生确认框）盖在所有浮层之上，
 * 这段时间里 Esc 归 Vuetify 处理，栈不消费也不传。
 */
export function pushEscBarrier(): () => void {
  barriers += 1
  let released = false
  return () => {
    if (released) return
    released = true
    barriers = Math.max(0, barriers - 1)
    if (barriers === 0 && escStack.size() === 0) unbindDocument()
  }
}

/** 调试/测试用：清空栈与让位数（生产代码不调用）。 */
export function resetEscStack(): void {
  escStack.clear()
  barriers = 0
  unbindDocument()
}
