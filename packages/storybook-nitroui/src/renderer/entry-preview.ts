import type { Parameters } from 'storybook/internal/types'

// Project annotations for the NitroUI renderer (`previewAnnotations` in the framework preset).
export { render } from './render'
export { renderToCanvas } from './renderToCanvas'
export { mount } from './mount'
export { applyDecorators } from './applyDecorators'

export const parameters: Parameters = {
  renderer: 'nitroui',
}
