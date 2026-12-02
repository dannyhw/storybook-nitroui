import type { Parameters } from 'storybook/internal/types'

// Project annotations for the NitroUI renderer (`previewAnnotations` in the framework preset).
export { render } from './render.tsx'
export { renderToCanvas } from './renderToCanvas.tsx'
export { mount } from './mount.ts'
export { applyDecorators } from './applyDecorators.ts'

export const parameters: Parameters = {
  renderer: 'nitroui',
}
