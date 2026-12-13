import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isTypeScriptUsableForDocgen, recommendedTypeScriptDocgenApis } from 'storybook/internal/common'
import { SupportedRenderer, type Options, type PresetProperty } from 'storybook/internal/types'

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

/**
 * Docgen uses the app's `typescript` when it can, like core. New NitroUI apps get TypeScript 7.0,
 * which has no API, so docgen falls back to the TypeScript 6 this package depends on and the app
 * keeps the `typescript` it chose. `typescript.docgenSpecifier` in main.ts still overrides it.
 */
// TODO: drop the TypeScript 6 fallback once NitroUI apps get TypeScript 7.1 (native API) or newer.
export const typescript: PresetProperty<'typescript'> = async (existing, options) => {
  if (existing?.docgenSpecifier !== undefined) return existing
  try {
    const appRequire = createRequire(join(options.configDir, 'main.js'))
    const manifest = appRequire.resolve('typescript/package.json')
    const { version } = JSON.parse(readFileSync(manifest, 'utf8')) as { version: string }
    // TypeScript 6 has the compiler API and 7.1+ the native one; 7.0 has neither.
    // Pin it: without a specifier, docgen resolves `typescript` from @storybook/react, which a hoisted
    // monorepo can place next to a different TypeScript.
    if (isTypeScriptUsableForDocgen(version, recommendedTypeScriptDocgenApis(SupportedRenderer.REACT))) return { ...existing, docgenSpecifier: dirname(manifest) }
  } catch {
    // No `typescript` in the app.
  }
  return { ...existing, docgenSpecifier: dirname(fileURLToPath(import.meta.resolve('@typescript/typescript6/package.json'))) }
}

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

/**
 * Registers the `nitroui` device toolset where core registers its own (`stories`, `docs`), so
 * `storybook tools nitroui ...` and the tools SDK find it, not only the MCP endpoint.
 */
export const services = async (existing: unknown, options: Options) => {
  const { registerNitroToolset } = await import('./mcp/toolset.ts')
  registerNitroToolset(options)
  // `openServices`: the headless add-on's router and `runtime` toolset, as if it were in `addons`.
  if (await openServicesEnabled(options)) {
    await (await import('storybook-addon-headless/preset')).services()
    const [{ registerLauncher }, { nitroLauncher }] = await Promise.all([import('storybook-addon-headless/server'), import('./server/headless-launcher.ts')])
    registerLauncher(nitroLauncher(options))
  }
  return existing
}

/** Dev server only: the add-on's offline sweep and its MCP endpoint (`/headless/mcp`). */
export const experimental_devServer = async (app: unknown, options: Options) => {
  if (await openServicesEnabled(options)) {
    const addon = await import('storybook-addon-headless/preset')
    await addon.experimental_devServer(app as Parameters<typeof addon.experimental_devServer>[0], { port: options.port, host: options.host, https: options.https })
  }
  return app
}

async function openServicesEnabled(options: Options) {
  const { getFrameworkOptions } = await import('./frameworkOptions.ts')
  return (await getFrameworkOptions(options)).openServices === true
}

/** Registers the device test provider in the web UI's Testing widget. */
export const managerEntries = async (entries: string[] = []) => [
  ...entries,
  fileURLToPath(import.meta.resolve('./manager/manager.tsx')),
]

export { frameworkOptions } from './frameworkOptions.ts'
