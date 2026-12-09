import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadPreviewOrConfigFile } from 'storybook/internal/common'
import type { IndexEntry, Options, PreviewAnnotation, StoryIndex } from 'storybook/internal/types'
import type { FrameworkOptions } from '../frameworkOptions.ts'

/**
 * Files behind the `virtual:storybook-nitroui/*` modules. Node writes them; the Bun + Rolldown server
 * resolves the virtual ids to them and watches them, so a rewrite becomes an HMR update on device.
 */
export const virtualModules = ['index', 'importers', 'argtypes', 'project-annotations', 'config'] as const
export type VirtualModule = (typeof virtualModules)[number]

/** Generated modules accept their own updates and hand the new exports to the device runtime. */
function hot(name: VirtualModule) {
  return `if (import.meta.hot) import.meta.hot.accept((next) => globalThis.__STORYBOOK_NITROUI_HOT__?.(${JSON.stringify(name)}, next))\n`
}

export function generatedDirectory(projectRoot: string, port?: number | 'build') {
  // `storybook build` writes its own folder, so it never rewrites the modules a running `storybook dev` serves.
  if (port === 'build') return join(projectRoot, '.nitro', 'storybook-build')
  // `.nitro/` is NitroUI's disposable, git-ignored build folder. A second Storybook on another
  // device-server port gets its own folder, so the two do not overwrite each other's modules.
  return join(projectRoot, '.nitro', port === undefined || port === 8082 ? 'storybook' : `storybook-${port}`)
}

/** Code for the `importFn` map: one loader per story file, which evaluates it only when called. */
export function importersCode(index: StoryIndex, projectRoot: string, lazy: boolean) {
  const paths = [...new Set(Object.values(index.entries).map((entry) => entry.importPath))].sort()
  const absolute = (path: string) => JSON.stringify(isAbsolute(path) ? path : resolve(projectRoot, path))
  if (!lazy) {
    // Eager mode exists only to measure what lazy loading saves.
    const imports = paths.map((path, i) => `import * as m${i} from ${absolute(path)}`)
    const entries = paths.map((path, i) => `  ${JSON.stringify(path)}: () => m${i},`)
    return `${imports.join('\n')}\nexport const importers = {\n${entries.join('\n')}\n}\n${hot('importers')}`
  }
  // Hermes cannot parse `import()`, and the app is one script. Rolldown wraps a module that is
  // `require()`d in a lazy initializer, so the story file runs on the first call, not at startup.
  const entries = paths.map((path) => `  ${JSON.stringify(path)}: () => require(${absolute(path)}),`)
  return `export const importers = {\n${entries.join('\n')}\n}\n${hot('importers')}`
}

export function indexCode(index: StoryIndex) {
  // JSON.parse of a string literal is faster for Hermes to compile and run than a large object literal.
  return `export const storyIndex = JSON.parse(${JSON.stringify(JSON.stringify(index))})\n${hot('index')}`
}

export function argTypesCode(argTypes: Record<string, unknown>) {
  return `export const docgenArgTypes = JSON.parse(${JSON.stringify(JSON.stringify(argTypes))})\n${hot('argtypes')}`
}

export function projectAnnotationsCode(paths: string[]) {
  const imports = paths.map((path, i) => `import * as annotations${i} from ${JSON.stringify(path)}`)
  const list = paths.map((_, i) => `annotations${i}`).join(', ')
  // The device composes them with composeConfigs; this module only imports, so it stays HMR friendly.
  return `${imports.join('\n')}\nexport const projectAnnotations = [${list}]\n${hot('project-annotations')}`
}

export function configCode(config: DeviceConfig) {
  return `export const config = ${JSON.stringify(config)}\n`
}

export type DeviceConfig = {
  initialStoryId?: string
  features: Record<string, unknown>
  frameworkOptions: FrameworkOptions
  /** The main config file relative to the project root (`.storybook/main.ts`), for messages on the device. */
  mainConfig?: string
  /** The relay in `storybook dev`; absent in a static build. */
  remote?: { port: number; token: string }
}

export async function previewAnnotationPaths(options: Options): Promise<string[]> {
  const annotations = await options.presets.apply<PreviewAnnotation[]>('previewAnnotations', [], options)
  const paths = annotations
    .map((annotation) => (typeof annotation === 'string' ? annotation : annotation.absolute))
    // Web addons (`@storybook/addon-mcp` and the like) add DOM preview annotations; the device runs
    // none of them. Their Node side (presets, MCP) still works.
    .filter((path) => !/[\\/]@storybook[\\/]addon-[^\\/]+[\\/]/.test(path))
  const preview = loadPreviewOrConfigFile({ configDir: options.configDir })
  if (preview !== undefined) paths.push(preview)
  return paths
}

/** Component ids whose stories name a component, so docgen has something to read. */
export function componentIds(index: StoryIndex) {
  const ids = new Map<string, IndexEntry>()
  for (const entry of Object.values(index.entries)) {
    if (entry.type !== 'story' || entry.componentPath === undefined) continue
    const id = entry.id.split('--')[0]
    if (id !== undefined && !ids.has(id)) ids.set(id, entry)
  }
  return ids
}

const generatedRegistry = fileURLToPath(import.meta.resolve('../device/generated.ts'))

/**
 * A Storybook entry that needs no bundler plugin: it imports the generated files from disk, hands them to
 * the device runtime and then runs the project's own Storybook entry. A NitroUI Release build bundles it
 * like any app entry, so the app shows Storybook with no server. Two files, because imports run before a
 * module's own code: the modules must be provided before the project's entry creates the runtime.
 */
export async function writeStandaloneEntry(directory: string, storybookEntry: string) {
  // Absolute paths: Storybook's TypeScript loader rewrites relative `.js` specifiers in string literals to `.ts`.
  const file = (name: string) => JSON.stringify(join(directory, name))
  const modules = [
    `import { provideGeneratedModules } from ${JSON.stringify(generatedRegistry)}`,
    `import { storyIndex } from ${file('index.js')}`,
    `import { importers } from ${file('importers.js')}`,
    `import { docgenArgTypes } from ${file('argtypes.js')}`,
    `import { projectAnnotations } from ${file('project-annotations.js')}`,
    `import { config } from ${file('config.js')}`,
    `provideGeneratedModules({ storyIndex, importers, docgenArgTypes, projectAnnotations, config })`,
  ]
  await writeFile(join(directory, 'standalone-modules.js'), `${modules.join('\n')}\n`)
  const entry = join(directory, 'standalone.js')
  // NitroUI's runtime installs globals (timers, AbortController, fetch) when `nitro-ui-renderer` is first
  // imported; in Debug the dev client does it before the bundle runs. Storybook core reads some of them
  // once, when its modules load, so the runtime goes first.
  await writeFile(entry, `import 'nitro-ui-renderer'\nimport ${file('standalone-modules.js')}\nimport ${JSON.stringify(storybookEntry)}\n`)
  return entry
}

/** Writes a generated file only when it changed, so an unchanged rewrite does not trigger HMR. */
export async function writeGenerated(directory: string, name: VirtualModule, code: string) {
  await mkdir(directory, { recursive: true })
  const path = join(directory, `${name}.js`)
  const previous = await readFile(path, 'utf8').catch(() => undefined)
  if (previous !== code) await writeFile(path, code)
  return path
}
