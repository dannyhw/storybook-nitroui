import { Component, memo, startTransition, useLayoutEffect, useState, type ReactElement } from 'react'
import type { ViewSpec } from 'nitro-ui-renderer'

type Listener = () => void
/** What the host shows: the element of the render numbered `sequence`. */
type HostState = { element: ReactElement | null; sequence: number }
type Setter = (state: HostState) => void

/**
 * The story canvas, the way the web preview is an iframe: core renders stories into it, and the
 * manager shows it wherever it renders `CanvasHost` (see `StoryCanvas`). The story renders in the
 * manager's React root, but `CanvasHost` keeps the story element in its own state, so arg changes
 * re-render the story subtree only, never the manager chrome.
 */
export class CanvasRoot {
  private setState: Setter | undefined
  private attachedTo: ViewSpec | undefined
  private current: ReactElement | null = null
  private sequence = 0
  private waiting: { sequence: number; done: Listener }[] = []

  /**
   * @param onError Shows an error that escaped the story's own error boundary in `renderToCanvas`
   * (for example one thrown while it reported the story's error), so it stops at the canvas instead of
   * unmounting the manager around it.
   */
  constructor(readonly onError: (error: unknown) => void = noop) {}

  /**
   * Sets the native view the story renders into, which `remote/device.ts` crops screenshots to, and
   * returns the cleanup for when it unmounts. Called by `StoryCanvas`.
   * @internal
   */
  setView(view: ViewSpec): Listener {
    this.attachedTo = view
    return () => {
      if (this.attachedTo === view) this.attachedTo = undefined
    }
  }

  /** True while a manager shows the canvas. */
  get isAttached() {
    return this.setState !== undefined
  }

  /**
   * Renders an element and resolves after React commits it, or commits a later render that replaced
   * it. Renders made while no manager shows the canvas wait for one, and only the last is shown.
   */
  render(element: ReactElement | null, { transition = false } = {}): Promise<void> {
    return new Promise<void>((done) => {
      const sequence = ++this.sequence
      this.current = element
      this.waiting.push({ sequence, done })
      const set = this.setState
      if (set === undefined) return
      // A transition that is still pending when a newer render commits never commits itself; React
      // drops its state. Numbering renders lets that commit settle both.
      if (transition) startTransition(() => set({ element, sequence }))
      else set({ element, sequence })
    })
  }

  unmount() {
    return this.render(null)
  }

  /**
   * Called by the `CanvasHost` that shows the canvas. It shows the current story: the last render
   * made before it mounted, or, when the manager remounts its canvas (for example after navigating
   * back and forth), the story the old host showed. Returns the disconnect for the host's unmount.
   * @internal
   */
  connect(setState: Setter): Listener {
    // A second canvas takes the story over, and the one that showed it is emptied.
    const previous = this.setState
    this.setState = setState
    previous?.({ element: null, sequence: 0 })
    setState({ element: this.current, sequence: this.sequence })
    return () => {
      if (this.setState === setState) this.setState = undefined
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
  // NitroUI lays the tree out before layout effects run, so the story is also laid out by then.
  useLayoutEffect(() => root.committed(setState, state.sequence), [root, state.sequence])
  return <CanvasBoundary element={state.element} onError={root.onError} />
})

/** The last stop before the manager: catches what the story's boundary let through, until the next render. */
class CanvasBoundary extends Component<{ element: ReactElement | null; onError: (error: unknown) => void }, { element: ReactElement | null; failed: boolean }> {
  state = { element: this.props.element, failed: false }

  static getDerivedStateFromProps({ element }: { element: ReactElement | null }, state: { element: ReactElement | null }) {
    return element === state.element ? null : { element, failed: false }
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    this.props.onError(error)
  }

  render() {
    return this.state.failed ? null : this.props.element
  }
}

function noop() {}
