import { createElement } from 'react'
import type { DecoratorFunction, LegacyStoryFn } from 'storybook/internal/types'
import { defaultDecorateStory } from 'storybook/preview-api'
import type { NitroRenderer } from './types.ts'

// Adapted from @storybook/react 11.0.1 `applyDecorators.ts`.
export const applyDecorators = (
  storyFn: LegacyStoryFn<NitroRenderer>,
  decorators: DecoratorFunction<NitroRenderer>[],
): LegacyStoryFn<NitroRenderer> => defaultDecorateStory((context) => createElement(storyFn, context), decorators)
