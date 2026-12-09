import { Component, memo, startTransition, Suspense, useLayoutEffect, useState, type ReactElement } from 'react'
import type { ViewSpec } from 'nitro-ui-renderer'

type Listener = () => void
/** What the host shows: the element of the render numbered `sequence`. */
type HostState = { element: ReactElement | null; sequence: number; id?: string }
type Setter = (state: HostState) => void

/**
 * The story canvas, the way the web preview is an iframe: core renders stories into it, and the
 * manager shows it wherever it renders `CanvasHost` (see `StoryCanvas`). The story renders in the
 * manager's React root, but `CanvasHost` keeps the story element in its own state, so arg changes
 * re-render the story subtree only, never the manager chrome.
 */
export class CanvasRoot {
  /** The mounted hosts, oldest first. The last one shows the story. */
  private hosts: Setter[] = []
  /** The mounted canvas views, oldest first, matching `hosts`. The last one shows the story. */
  private views: ViewSpec[] = []
  private current: ReactElement | null = null
  private currentId: string | undefined
  private sequence = 0
  private waiting: { sequence: number; done: Listener }[] = []

  /**
   * Reports an error that escaped the story's own error boundary in `renderToCanvas` (for example one
   * thrown while it reported the story's error), so it stops at the canvas instead of unmounting the
   * manager around it. The runtime reports it as the error of `id`: the story whose element the canvas
   * showed, which an unmount (`render(null)`, the story's teardown) still counts as.
   * @internal
   */
  onError: (error: unknown, id: string | undefined) => void = noop

  private get setState(): Setter | undefined {
    return this.hosts.at(-1)
  }

  /**
   * Sets the native view the story renders into, which `remote/device.ts` crops screenshots to, and
   * returns the cleanup for when it unmounts. Called by `StoryCanvas`.
   * @internal
   */
  setView(view: ViewSpec): Listener {
    this.views.push(view)
    return () => {
      this.views = this.views.filter((other) => other !== view)
    }
  }

  /** Read by `remote/device.ts`. */
  private get attachedTo(): ViewSpec | undefined {
    return this.views.at(-1)
  }

  /** True while a manager shows the canvas. */
  get isAttached() {
    return this.setState !== undefined
  }

  /**
   * Renders an element and resolves after React commits it, or commits a later render that replaced
   * it. Renders made while no manager shows the canvas wait for one, and only the last is shown.
   */
  render(element: ReactElement | null, { transition = false, id }: { transition?: boolean; id?: string } = {}): Promise<void> {
    return new Promise<void>((done) => {
      const sequence = ++this.sequence
      this.current = element
      this.currentId = id
      this.waiting.push({ sequence, done })
      const set = this.setState
      if (set === undefined) return
      // A transition that is still pending when a newer render commits never commits itself; React
      // drops its state. Numbering renders lets that commit settle both.
      if (transition) startTransition(() => set({ element, sequence, id }))
      else set({ element, sequence, id })
    })
  }

  /** Empties the canvas. What the emptied story throws while it unmounts is still that story's error. */
  unmount() {
    return this.render(null, { id: this.currentId })
  }

  /**
   * Called by a mounted `CanvasHost`. It shows the current story: the last render made before it
   * mounted, or, when the manager remounts its canvas (for example after navigating back and forth),
   * the story the old host showed. A second canvas takes the story over, and the one that showed it is
   * emptied until the second unmounts. Returns the disconnect for the host's unmount.
   * @internal
   */
  connect(setState: Setter): Listener {
    this.setState?.({ element: null, sequence: 0 })
    this.hosts.push(setState)
    setState({ element: this.current, sequence: this.sequence, id: this.currentId })
    return () => {
      const active = this.setState === setState
      this.hosts = this.hosts.filter((host) => host !== setState)
      if (active) this.setState?.({ element: this.current, sequence: this.sequence, id: this.currentId })
    }
  }

  /**
   * Called after a host commits the render numbered `sequence`, which also settles the renders before it.
   * @internal
   */
  committed(setState: Setter, sequence: number) {
    if (setState !== this.setState) return
    const settled = this.waiting.filter((render) => render.sequence <= sequence)
    if (settled.length === 0) return
    this.waiting = this.waiting.filter((render) => render.sequence > sequence)
    for (const render of settled) render.done()
  }
}

/**
 * Shows the canvas's story. Memoised, so the manager re-rendering around it (a sheet moving the
 * canvas) never re-renders the story.
 */
export const CanvasHost = memo(function CanvasHost({ root }: { root: CanvasRoot }) {
  const [state, setState] = useState<HostState>({ element: null, sequence: 0 })
  useLayoutEffect(() => root.connect(setState), [root])
  // A story that suspends without a boundary of its own would otherwise hold up the manager's whole
  // root. `Settle` sits inside the boundary, so a render counts as done only once the story shows.
  return (
    <Suspense fallback={null}>
      <CanvasBoundary element={state.element} id={state.id} onError={root.onError} />
      <Settle root={root} setState={setState} sequence={state.sequence} />
    </Suspense>
  )
})

/** Settles the renders up to `sequence` after they commit. NitroUI lays the tree out before layout effects run. */
function Settle({ root, setState, sequence }: { root: CanvasRoot; setState: Setter; sequence: number }) {
  useLayoutEffect(() => root.committed(setState, sequence), [root, setState, sequence])
  return null
}

/** The last stop before the manager: catches what the story's boundary let through, until the next render. */
class CanvasBoundary extends Component<{ element: ReactElement | null; id: string | undefined; onError: (error: unknown, id: string | undefined) => void }, { element: ReactElement | null; failed: boolean }> {
  state = { element: this.props.element, failed: false }

  static getDerivedStateFromProps({ element }: { element: ReactElement | null }, state: { element: ReactElement | null }) {
    return element === state.element ? null : { element, failed: false }
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    // A boundary can't catch what its own `componentDidCatch` throws, and reporting emits a channel
    // event whose listeners run synchronously; one that throws must not reach the manager.
    try {
      this.props.onError(error, this.props.id)
    } catch (reportError) {
      console.error('[storybook-nitroui] Could not report a story error:', reportError, error)
    }
  }

  render() {
    return this.state.failed ? null : this.props.element
  }
}

function noop() {}
