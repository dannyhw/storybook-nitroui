import { fileURLToPath } from 'node:url'
import type { PresetProperty } from 'storybook/internal/types'

/**
 * Framework preset for `framework: 'storybook-nitroui'`.
 *
 * The builder bridges Storybook's Node process to a Bun + Rolldown server that serves the app bundle
 * to the NitroUI dev launcher. The renderer preset adds React docgen on the server; the device never
 * runs docgen or parses CSF.
 */
export const core: PresetProperty<'core'> = async (existing) => ({
  ...existing,
  builder: fileURLToPath(import.meta.resolve('./builder/index.ts')),
  renderer: fileURLToPath(import.meta.resolve('./renderer-preset.ts')),
  disableTelemetry: existing?.disableTelemetry ?? true,
})

export const features: PresetProperty<'features'> = async (existing) => ({
  ...existing,
  // argTypes come from the Node docgen service and ship to the device as JSON.
  docgenServer: true,
  // DOM-only tools have no NitroUI equivalent yet.
  measure: false,
  outline: false,
  highlight: false,
  viewport: false,
  backgrounds: false,
  interactions: false,
})

/**
 * Only our own renderer entry. Core and addon preview annotations target the DOM, so the builder
 * does not bundle them on the device.
 */
export const previewAnnotations: PresetProperty<'previewAnnotations'> = async () => [
  fileURLToPath(import.meta.resolve('./renderer/entry-preview.ts')),
]

/** Registers the device test provider in the web UI's Testing widget. */
export const managerEntries = async (entries: string[] = []) => [
  ...entries,
  fileURLToPath(import.meta.resolve('./manager/manager.tsx')),
]

export { frameworkOptions } from './frameworkOptions.ts'
