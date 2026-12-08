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

/**
 * `renderRoot` takes a ViewController and renders into its `view`. The story root renders into a
 * view inside the manager instead, and keeps the real controller for safe areas and size changes.
 * TODO(#63): render the story as a child of the canvas view in the manager's root instead, which needs
 * no NitroUI change, and drop this proxy and the second root.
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
