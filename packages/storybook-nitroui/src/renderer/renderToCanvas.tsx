import { Component, type FC, type ReactNode } from 'react'
import type { RenderContext } from 'storybook/internal/types'
import { clearStoryErrors, markStoryError } from './storyErrors'
import type { NitroRenderer, StoryContext } from './types'

// Adapted from @storybook/react 11.0.1 `renderToCanvas.tsx`. react-dom's root is replaced by
// `CanvasRoot`, which the manager shows in its own React root; there is no `act` environment on device.

class ErrorBoundary extends Component<{ showException: (err: Error) => void; showMain: () => void; onError: () => void; children?: ReactNode }> {
  state = { hasError: false }

  static getDerivedStateFromError(error: unknown) {
    // The canvas shows it, so React's log of the caught error stays out of NitroUI's dev error pill.
    markStoryError(error)
    return { hasError: true }
  }

  componentDidMount() {
    if (!this.state.hasError) this.props.showMain()
  }

  componentDidCatch(err: Error) {
    this.props.onError()
    this.props.showException(err)
  }

  render() {
    return this.state.hasError ? null : this.props.children
  }
}

const remountCounts = new WeakMap<NitroRenderer['canvasElement'], number>()
const errored = new WeakSet<NitroRenderer['canvasElement']>()

export async function renderToCanvas(
  { storyContext, unboundStoryFn, showMain, showException, forceRemount }: RenderContext<NitroRenderer>,
  canvasElement: NitroRenderer['canvasElement'],
) {
  const Story = unboundStoryFn as FC<StoryContext>
  // A render this one replaces may have thrown without reaching core's report; drop its mark.
  clearStoryErrors()
  // A fresh key replaces the story subtree in one commit, so component state resets on remount
  // but not when args or globals change.
  // Unlike @storybook/react, a story that threw also gets a fresh boundary on its next render: on
  // device, args are typed character by character, and an intermediate value may throw.
  if (forceRemount || errored.has(canvasElement)) {
    errored.delete(canvasElement)
    remountCounts.set(canvasElement, (remountCounts.get(canvasElement) ?? 0) + 1)
  }
  const element = (
    <ErrorBoundary key={`${storyContext.id}-${remountCounts.get(canvasElement) ?? 0}`} showMain={showMain} showException={showException} onError={() => errored.add(canvasElement)}>
      <Story {...storyContext} />
    </ErrorBoundary>
  )
  // Arg and global updates render as a transition, so input in the manager stays responsive.
  await canvasElement.render(element, { transition: !forceRemount, id: storyContext.id })
  return async () => {
    await canvasElement.unmount()
  }
}
