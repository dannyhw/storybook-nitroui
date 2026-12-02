import type { ArgsStoryFn } from 'storybook/internal/types'
import type { NitroRenderer } from './types.ts'

// Adapted from @storybook/react 11.0.1 `render.tsx`.
export const render: ArgsStoryFn<NitroRenderer> = (args, context) => {
  const { id, component: Component } = context
  if (!Component) {
    throw new Error(`Unable to render story ${id} as the component annotation is missing from the default export`)
  }
  return <Component {...args} />
}
