import { Component, type FC, type ReactNode } from 'react'
import type { RenderContext } from 'storybook/internal/types'
import type { NitroRenderer, StoryContext } from './types.ts'

// Adapted from @storybook/react 11.0.1 `renderToCanvas.tsx`. react-dom's root is replaced by
// `CanvasRoot`, a separate NitroUI root; there is no `act` environment on device.

class ErrorBoundary extends Component<{ showException: (err: Error) => void; showMain: () => void; children?: ReactNode }> {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidMount() {
    if (!this.state.hasError) this.props.showMain()
  }

  componentDidCatch(err: Error) {
    this.props.showException(err)
  }

  render() {
    return this.state.hasError ? null : this.props.children
  }
}

const remountCounts = new WeakMap<NitroRenderer['canvasElement'], number>()

export async function renderToCanvas(
  { storyContext, unboundStoryFn, showMain, showException, forceRemount }: RenderContext<NitroRenderer>,
  canvasElement: NitroRenderer['canvasElement'],
) {
  const Story = unboundStoryFn as FC<StoryContext>
  // A fresh key replaces the story subtree in one commit, so component state resets on remount
  // but not when args or globals change.
  if (forceRemount) remountCounts.set(canvasElement, (remountCounts.get(canvasElement) ?? 0) + 1)
  const element = (
    <ErrorBoundary key={`${storyContext.id}-${remountCounts.get(canvasElement) ?? 0}`} showMain={showMain} showException={showException}>
      <Story {...storyContext} />
    </ErrorBoundary>
  )
  // Arg and global updates render as a transition, so input in the manager stays responsive.
  await canvasElement.render(element, { transition: !forceRemount })
  return async () => {
    await canvasElement.unmount()
  }
}
