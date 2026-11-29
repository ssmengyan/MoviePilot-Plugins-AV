/**
 * `definePluginAsync`（按需拆包边界）的行为回归。
 *
 * 用 `createRenderer` 自建最小宿主节点树，不依赖 DOM 与 jsdom：断言的是两条口径 ——
 * ① 分包加载连续失败后进入错误态而不是空白；② 错误态里的「重试」会**重新调用加载器**
 * （裸 `defineAsyncComponent` 把失败态缓存到实例结束，点多少次都不再加载）。
 *
 * 加载态与错误态换成最小替身：单测运行在 node 环境，`.vue` 会被按 SSR 方式编译，
 * 真实组件在这里挂载没有意义。替身只复刻对外的契约 —— 错误态经 `inject(ASYNC_RETRY_KEY)`
 * 取到重试入口，这正是产品代码里 `AsyncLoadError.vue` 的写法。
 */
import { describe, expect, it, vi } from 'vitest'
import { createRenderer, defineComponent, h, nextTick, type Component } from 'vue'

vi.mock('../src/components/common/AsyncLoading.vue', async () => {
  const { defineComponent: define, h: render } = await import('vue')
  return { default: define({ render: () => render('div', { class: 'stub-loading' }) }) }
})

vi.mock('../src/components/common/AsyncLoadError.vue', async () => {
  const { defineComponent: define, h: render, inject } = await import('vue')
  const { ASYNC_RETRY_KEY } = await import('../src/composables/asyncRetryKey')
  return {
    default: define({
      setup() {
        const retry = inject<() => void>(ASYNC_RETRY_KEY, () => {})
        return () => render('button', { class: 'stub-error', onClick: retry }, '重试')
      },
    }),
  }
})

const { definePluginAsync } = await import('../src/composables/asyncComponent')

interface TestNode {
  tag?: string
  text?: string
  props: Record<string, any>
  children: TestNode[]
  parent: TestNode | null
}

function makeNode(tag?: string, text?: string): TestNode {
  return { tag, text, props: {}, children: [], parent: null }
}

const nodeOps = {
  createElement: (tag: string) => makeNode(tag),
  createText: (text: string) => makeNode(undefined, text),
  createComment: (text: string) => makeNode('#comment', text),
  setText: (node: TestNode, text: string) => { node.text = text },
  setElementText: (node: TestNode, text: string) => { node.text = text },
  insert: (child: TestNode, parent: TestNode, anchor?: TestNode | null) => {
    child.parent = parent
    const index = anchor ? parent.children.indexOf(anchor) : -1
    if (index >= 0) parent.children.splice(index, 0, child)
    else parent.children.push(child)
  },
  remove: (child: TestNode) => {
    const parent = child.parent
    if (!parent) return
    const index = parent.children.indexOf(child)
    if (index >= 0) parent.children.splice(index, 1)
    child.parent = null
  },
  parentNode: (node: TestNode) => node.parent,
  nextSibling: (node: TestNode) => {
    const parent = node.parent
    if (!parent) return null
    const index = parent.children.indexOf(node)
    return index >= 0 ? parent.children[index + 1] ?? null : null
  },
  querySelector: () => null,
  setScopeId: () => {},
  insertStaticContent: () => [makeNode('#static'), makeNode('#static')],
  patchProp: (node: TestNode, key: string, _prev: unknown, next: unknown) => {
    node.props[key] = next
  },
}

const createApp = createRenderer(nodeOps as any).createApp

/** 遍历整棵测试节点树。 */
function walk(node: TestNode, visit: (item: TestNode) => void): void {
  visit(node)
  for (const child of node.children) walk(child, visit)
}

function findByClass(root: TestNode, className: string): TestNode | null {
  let found: TestNode | null = null
  walk(root, (node) => {
    if (!found && node.props.class === className) found = node
  })
  return found
}

function textOf(node: TestNode): string {
  const parts: string[] = []
  walk(node, (item) => {
    if (typeof item.text === 'string') parts.push(item.text)
  })
  return parts.join('')
}

/** 等 Vue 的异步加载与重试链走完（每次失败、重试与重新渲染各占一轮微任务）。 */
async function settle(rounds = 24): Promise<void> {
  for (let i = 0; i < rounds; i += 1) await nextTick()
}

function mountBoundary(boundary: Component, props: Record<string, unknown> = {}) {
  const container = makeNode('#root')
  const app = createApp(defineComponent({ render: () => h(boundary, props) }))
  app.mount(container)
  return { app, container }
}

describe('definePluginAsync', () => {
  it('分包加载连续失败后进入错误态，点重试会重新调用加载器', async () => {
    let calls = 0
    let broken = true
    const loader = async (): Promise<Component> => {
      calls += 1
      if (broken) throw new Error('404 text/html')
      return defineComponent({ render: () => h('div', { class: 'loaded' }, '已加载') })
    }
    const Boundary = definePluginAsync(loader)
    const { container } = mountBoundary(Boundary)
    await settle()

    // onError 自动重试 3 次后交给错误态：加载器一共被调用 4 次
    expect(calls).toBe(4)
    expect(findByClass(container, 'stub-error')).not.toBeNull()
    expect(textOf(container)).toContain('重试')

    // 修好后点「重试」：边界重建异步组件定义，加载器必须再跑一次
    broken = false
    findByClass(container, 'stub-error')!.props.onClick?.()
    await settle()

    expect(calls).toBe(5)
    expect(findByClass(container, 'loaded')).not.toBeNull()
    expect(textOf(container)).toContain('已加载')
  })

  it('正常加载时把属性转发给内层组件', async () => {
    const Inner = defineComponent({
      props: { label: { type: String, default: '' } },
      setup(props) {
        return () => h('div', { class: 'inner' }, props.label)
      },
    })
    const Boundary = definePluginAsync(async () => Inner)
    const { container } = mountBoundary(Boundary, { label: '站点搜索' })
    await settle()

    expect(findByClass(container, 'inner')).not.toBeNull()
    expect(textOf(container)).toContain('站点搜索')
  })
})
