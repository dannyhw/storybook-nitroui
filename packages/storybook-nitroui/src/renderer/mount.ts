import type { BaseAnnotations } from 'storybook/internal/types'
import type { NitroRenderer, StoryContext } from './types.ts'

// Adapted from @storybook/react 11.0.1 `mount.ts`.
export const mount: BaseAnnotations<NitroRenderer>['mount'] = (context: StoryContext) => async (ui) => {
  if (ui != null) context.originalStoryFn = () => ui
  await context.renderToCanvas()
  return context.canvas
}
