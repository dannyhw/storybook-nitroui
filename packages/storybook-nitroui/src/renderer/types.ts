import type { ComponentType, ReactElement } from 'react'
import type { Canvas, Renderer, StoryContext as StoryContextBase } from 'storybook/internal/types'
import type { CanvasRoot } from './CanvasRoot'

export type { RenderContext } from 'storybook/internal/types'

/**
 * The NitroUI renderer. Like `ReactRenderer`, but the canvas is a `CanvasRoot` that the manager shows in its React root,
 * not an `HTMLElement`.
 */
export interface NitroRenderer extends Renderer {
  component: ComponentType<this['T']>
  storyResult: ReactElement
  canvasElement: CanvasRoot
  mount: (ui?: ReactElement) => Promise<Canvas>
}

export type StoryContext = StoryContextBase<NitroRenderer>

export interface NitroParameters {
  /**
   * Where the story sits, as web Storybook's `layout` parameter: `padded` (default) keeps 16 points
   * around it, `centered` centres it, `fullscreen` fills the canvas.
   */
  layout?: 'centered' | 'fullscreen' | 'padded'
  /** NitroUI renderer configuration. */
  nitroui?: {
    /**
     * @deprecated Use `layout`. Read only when `layout` is unset, for previews written by
     * `nitro-storybook init` 0.1.0.
     */
    layout?: 'centered' | 'fullscreen' | 'padded'
  }
}
