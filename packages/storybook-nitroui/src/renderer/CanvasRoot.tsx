import { startTransition, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { renderRoot, type ViewController, type ViewSpec } from 'nitro-ui-renderer'

type Listener = () => void
type Pending = { element: ReactElement | null; transition: boolean; done: Listener }
type Setter = (state: { element: ReactElement | null; done: Listener }) => void

/**
 * The story canvas: a NitroUI React root of its own, separate from the manager's root, the way the
 * web preview is a separate iframe. Arg changes re-render this root only, never the manager chrome.
 *
 * `renderRoot` returns no handle, so the root renders a small host component once, and later
 * renders go through its state setter.
 */
export class CanvasRoot {
  private setState: Setter | undefined
  private queue: Pending[] = []
  private attachedTo: ViewSpec | undefined
  private current: ReactElement | null = null

  /**
   * Mounts the root into a native view the manager owns (see `StoryCanvas`). When the manager
   * remounts its canvas (for example after navigating back and forth), the story moves to the new
   * view and the old root is emptied.
   */
  attach(view: ViewSpec, controller: ViewController) {
    if (this.attachedTo === view) return
    this.attachedTo = view
    this.setState?.({ element: null, done: noop })
    this.setState = undefined
    if (this.current !== null && this.queue.length === 0) this.queue.push({ element: this.current, transition: false, done: noop })
    cleanAncestorsAfterNestedLayout()
    renderRoot(<CanvasHost root={this} />, canvasController(controller, view))
  }

  get isAttached() {
    return this.attachedTo !== undefined
  }

  /** Renders an element and resolves after React commits it. */
  render(element: ReactElement | null, { transition = false } = {}): Promise<void> {
    return new Promise<void>((resolve) => {
      const pending = { element, transition, done: resolve }
      if (this.setState === undefined) {
        this.current = element
        this.queue.push(pending)
      }
      else this.apply(pending)
    })
  }

  unmount() {
    return this.render(null)
  }

  /** @internal */
  connect(setState: Setter) {
    this.setState = setState
    const queue = this.queue
    this.queue = []
    for (const pending of queue) this.apply(pending)
  }

  private apply({ element, transition, done }: Pending) {
    const set = this.setState
    if (set === undefined) return
    this.current = element
    if (transition) startTransition(() => set({ element, done }))
    else set({ element, done })
  }
}

function CanvasHost({ root }: { root: CanvasRoot }) {
  const [state, setState] = useState<{ element: ReactElement | null; done: Listener }>({ element: null, done: noop })
  useLayoutEffect(() => root.connect(setState), [root])
  return <Committed callback={state.done}>{state.element}</Committed>
}

/** Calls back after the commit that rendered its children (as @storybook/react's `WithCallback`). */
function Committed({ callback, children }: { callback: Listener; children: ReactNode }) {
  const last = useRef<Listener>(undefined)
  useLayoutEffect(() => {
    if (last.current === callback) return
    last.current = callback
    callback()
  }, [callback])
  return children
}

function noop() {}

type LayoutApi = { NLApplyLayout(node: unknown): void; NLParent(node: unknown): unknown; NLNullNode(): unknown }
let ancestorsCleaned = false

/**
 * The story root's layout node is a child of the canvas view's node in the manager's layout tree, and each
 * root solves and applies only its own tree after its commits. Solving the story root marks every node above
 * it dirty without clearing their layout caches, and applying it cleans only the story's subtree. Until the
 * manager's next layout, a manager change stops marking at those ancestors, the manager's solve reuses their
 * cached layout, and the change never reaches the screen (#64: a `BottomSheet` open in its first update kept
 * its content at 0 by 0). Applying the outer tree right after a nested root clears those flags. Nothing on
 * that path has a new layout, so it sets no frames, and a top-level root pays only for one parent lookup.
 * TODO(#63): remove with the second root.
 */
function cleanAncestorsAfterNestedLayout() {
  if (ancestorsCleaned) return
  ancestorsCleaned = true
  const layout = (globalThis as unknown as { nitroLayout: LayoutApi }).nitroLayout
  const apply = layout.NLApplyLayout
  layout.NLApplyLayout = (node) => {
    apply(node)
    const none = layout.NLNullNode()
    let top = node
    for (let parent = layout.NLParent(top); parent !== none; parent = layout.NLParent(top)) top = parent
    if (top !== node) apply(top)
  }
}

/**
 * `renderRoot` takes a ViewController and renders into its `view`. The story root renders into a
 * view inside the manager instead, and keeps the real controller for safe areas and size changes.
 * TODO: NitroUI has no API to host a React root in an arbitrary view (or embed a child controller);
 * replace this proxy when it has one.
 */
function canvasController(controller: ViewController, view: ViewSpec): ViewController {
  return new Proxy(controller, {
    get(target, property) {
      if (property === 'view') return view
      const value = Reflect.get(target, property, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}
