import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findConfigFile } from 'storybook/internal/common'
import { getService } from 'storybook/internal/core-server'
import type { StoryIndexGenerator } from 'storybook/internal/core-server'
import { logger } from 'storybook/internal/node-logger'
import type { Builder, Options, StoryIndex } from 'storybook/internal/types'
import { DEFAULT_DEVICE_PORT, ENV, getFrameworkOptions, type FrameworkOptions } from '../frameworkOptions.ts'
import { freePort, isPortFree, lanAddress } from '../launch/net.ts'
import { removeServerState, writeServerState } from '../launch/state.ts'
import {
  argTypesCode,
  componentIds,
  configCode,
  generatedDirectory,
  importersCode,
  indexCode,
  previewAnnotationPaths,
  projectAnnotationsCode,
  writeGenerated as writeGeneratedFile,
  type VirtualModule,
  writeStandaloneEntry,
} from './codegen.ts'
import { GENERATING_ENV } from '../bundler/standalone.ts'
import { startRemote, type RemoteSetup } from '../server/remote.ts'
import { closeChangeDetection, createChangeDetectionAdapter } from './changeDetection.ts'

type NitroBuilder = Builder<Record<string, never>>

let server: ChildProcess | undefined
let cleanup: (() => void) | undefined
let stopFollowingDocgen: (() => void) | undefined
/** The project root of the running dev server, set by `start()`. */
let startedRoot: string | undefined

const serverScript = fileURLToPath(import.meta.resolve('../server/dev-server.ts'))
const buildScript = fileURLToPath(import.meta.resolve('../server/build.ts'))

function projectRoot(options: Options) {
  // Storybook runs from the project root; the config dir is usually `<root>/.storybook`.
  return resolve(options.configDir, '..')
}

async function appConfig(root: string): Promise<{ reactCompiler?: boolean; entry?: string; bundler?: { plugins?: unknown } }> {
  const contents = await readFile(join(root, 'app.json'), 'utf8').catch(() => '{}')
  return JSON.parse(contents)
}

function bunBinary() {
  return process.env.BUN_BINARY ?? 'bun'
}

/** Reads docgen argTypes for every component in the index from core's `core/docgen` service. */
async function loadDocgenArgTypes(index: StoryIndex, features: Options['features']) {
  const result: Record<string, unknown> = {}
  if (features?.docgenServer !== true) return result
  // TODO: core/docgen is an internal Storybook service; pin storybook and contract-test on bumps.
  const docgen = getService('core/docgen', { internal: true })
  const ids = [...componentIds(index).keys()]
  const started = Date.now()
  const loaded = await Promise.all(ids.map(async (id) => {
    try {
      return (await docgen.queries.docgen.loaded({ id }))?.argTypes
    } catch (error) {
      logger.warn(`storybook-nitroui: no docgen for ${id}: ${error instanceof Error ? error.message : String(error)}`)
      return undefined
    }
  }))
  // In index order, as `followDocgen` writes them, so the same docgen gives the same module.
  ids.forEach((id, i) => {
    if (loaded[i] !== undefined) result[id] = loaded[i]
  })
  logger.info(`storybook-nitroui: docgen for ${Object.keys(result).length}/${ids.length} components in ${Date.now() - started} ms`)
  return result
}

/**
 * Rewrites the argTypes module whenever core's docgen service stores new docgen, so a change to a
 * component's props, or to a file the component imports, reaches the device without a story edit.
 * Core refreshes the docgen it holds when its module graph sees such a change.
 */
function followDocgen(features: Options['features'], write: (argTypes: Record<string, unknown>) => void) {
  if (features?.docgenServer !== true) return undefined
  try {
    const docgen = getService('core/docgen', { internal: true })
    // At `basic` detail the query's load reuses the payloads `generate()` stored, where `full` would
    // extract every component again. Only full payloads (no `detail` field) carry argTypes.
    return docgen.queries.docgenForAllComponents.subscribe({ detail: 'basic' }, ({ data }) => {
      if (data === undefined) return
      const argTypes: Record<string, unknown> = {}
      for (const payload of Object.values(data)) {
        if (payload.detail === undefined && payload.argTypes !== undefined) argTypes[payload.id] = payload.argTypes
      }
      write(argTypes)
    })
  } catch (error) {
    logger.warn(`storybook-nitroui: device controls won't follow component changes: ${error instanceof Error ? error.message : String(error)}`)
    return undefined
  }
}

/** Writes every virtual module for the current index. Returns the generated directory. */
async function generate(options: Options, generator: StoryIndexGenerator, frameworkOptions: FrameworkOptions, remote?: RemoteSetup & { devServerPort: number }) {
  const root = projectRoot(options)
  const directory = generatedDirectory(root, remote === undefined ? 'build' : remote.devServerPort)
  const index = await generator.getIndex()
  const features = await options.presets.apply('features', {})
  // A build has no HMR runtime: leave out the `import.meta.hot` handlers.
  const writeGenerated = (dir: string, name: VirtualModule, code: string) =>
    writeGeneratedFile(dir, name, remote === undefined ? code.replace(/^if \(import\.meta\.hot\).*\n/m, '') : code)
  await writeGenerated(directory, 'index', indexCode(index))
  await writeGenerated(directory, 'importers', importersCode(index, root, frameworkOptions.lazyStories !== false))
  await writeGenerated(directory, 'project-annotations', projectAnnotationsCode(await previewAnnotationPaths(options)))
  await writeGenerated(directory, 'config', configCode({
    initialStoryId: frameworkOptions.initialStoryId,
    features: (features ?? {}) as Record<string, unknown>,
    frameworkOptions,
    mainConfig: relative(root, findConfigFile('main', options.configDir) ?? join(options.configDir, 'main.ts')),
    remote,
  }))
  await writeGenerated(directory, 'argtypes', argTypesCode(await loadDocgenArgTypes(index, features)))
  return { directory, index }
}

async function serverArguments(options: Options, frameworkOptions: FrameworkOptions, directory: string) {
  const root = projectRoot(options)
  const app = await appConfig(root)
  const entry = resolve(root, frameworkOptions.entry ?? '.storybook/index.tsx')
  if (!existsSync(entry)) throw new Error(`storybook-nitroui: the Storybook entry ${entry} does not exist. Set framework.options.entry.`)
  return [
    '--root', root,
    '--entry', entry,
    '--app-entry', resolve(root, app.entry ?? 'src/index.tsx'),
    '--generated', directory,
    '--react-compiler', String(frameworkOptions.reactCompiler ?? app.reactCompiler ?? true),
    '--plugins', JSON.stringify(app.bundler?.plugins ?? []),
  ]
}

export const getConfig: NitroBuilder['getConfig'] = async () => ({})

export const start: NitroBuilder['start'] = async ({ options, startTime, router, server: httpServer }) => {
  const frameworkOptions = await getFrameworkOptions(options)
  const root = projectRoot(options)
  startedRoot = root
  const port = await devServerPort(frameworkOptions)
  const host = frameworkOptions.devServer?.host
  const generator = await options.presets.apply<StoryIndexGenerator>('storyIndexGenerator')
  // The relay, the proxy iframe.html for the web manager, MCP and the device test API.
  const remote = await startRemote({ router: router as never, server: httpServer, options, getIndex: () => generator.getIndex(), devServer: { port, host } })
  const setup = { ...remote, devServerPort: port }
  const { directory } = await generate(options, generator, frameworkOptions, setup)
  // Regenerate on story file changes; Rolldown watches the files and sends the device an update.
  let pending: Promise<unknown> = Promise.resolve()
  const queue = (task: () => Promise<unknown>) => {
    pending = pending.then(task).catch((error) => logger.error(error))
  }
  generator.onInvalidated(() => queue(() => generate(options, generator, frameworkOptions, setup)))
  stopFollowingDocgen = followDocgen(await options.presets.apply('features', {}), (argTypes) => {
    queue(async () => {
      // The components in the index, in its order, as `generate()` writes them.
      const ids = [...componentIds(await generator.getIndex()).keys()].filter((id) => argTypes[id] !== undefined)
      await writeGeneratedFile(directory, 'argtypes', argTypesCode(Object.fromEntries(ids.map((id) => [id, argTypes[id]]))))
    })
  })

  const args = [serverScript, ...(await serverArguments(options, frameworkOptions, directory)), '--port', String(port), ...(host === undefined ? [] : ['--host', host])]
  // NitroUI's bundler and dev server need Bun; Storybook's CLI runs on Node.
  server = spawn(bunBinary(), args, { stdio: ['ignore', 'inherit', 'inherit'], env: process.env })
  server.on('exit', (code) => {
    if (code !== 0 && code !== null) logger.error(`storybook-nitroui: the NitroUI dev server exited with ${code}`)
    server = undefined
  })

  // `nitro-storybook` finds and reuses this Storybook through this file.
  const storybookPort = options.port ?? 6006
  writeServerState({
    root,
    pid: process.pid,
    devServerPid: server.pid,
    storybookPort,
    devServerPort: port,
    host,
    listenHost: options.host,
    startedAt: new Date().toISOString(),
  })
  cleanup = () => removeServerState(root, storybookPort, process.pid)

  const devServerURL = `http://${host === undefined ? 'localhost' : host === 'lan' ? lanAddress() ?? 'localhost' : host}:${port}`
  // `nitro-storybook ios|android` launches the app itself; after a bare `storybook dev`, say how.
  logger.info(process.env[ENV.launcher] === '1'
    ? `storybook-nitroui: NitroUI dev server on ${devServerURL}`
    : `storybook-nitroui: NitroUI dev server on ${devServerURL}. Run \`nitro-storybook ios\` or \`nitro-storybook android\`, or launch the app with -NitroUIDevServerURL ${devServerURL}`)
  return { bail, totalTime: process.hrtime(startTime) }
}

/**
 * Storybook's change detection. Called after `start()` with no options, and without a dev server
 * (headless) with options.
 */
export const changeDetectionAdapter: NitroBuilder['changeDetectionAdapter'] = (options) => {
  if (startedRoot !== undefined) return createChangeDetectionAdapter(startedRoot, { watch: true })
  if (options !== undefined) return createChangeDetectionAdapter(projectRoot(options), { watch: false })
  throw new Error('storybook-nitroui: changeDetectionAdapter() was called before start()')
}

/** The configured port, which must be free, or the first free one from 8082. */
async function devServerPort(frameworkOptions: FrameworkOptions) {
  const configured = frameworkOptions.devServer?.port
  if (configured === undefined) return await freePort(DEFAULT_DEVICE_PORT)
  if (!(await isPortFree(configured))) {
    throw new Error(`storybook-nitroui: port ${configured} for the device dev server is in use. Free it, or set another with devServer.port in main.ts, ${ENV.port}, or nitro-storybook --device-port.`)
  }
  return configured
}

export const build: NitroBuilder['build'] = async ({ options }) => {
  const frameworkOptions = await getFrameworkOptions(options)
  const generator = await options.presets.apply<StoryIndexGenerator>('storyIndexGenerator')
  const { directory } = await generate(options, generator, frameworkOptions)
  const outputDir = resolve(options.outputDir ?? 'storybook-static', 'nitroui')
  const serverArgs = await serverArguments(options, frameworkOptions, directory)
  const standalone = await writeStandaloneEntry(directory, serverArgs[serverArgs.indexOf('--entry') + 1]!)
  logger.info(`storybook-nitroui: standalone app entry ${relative(process.cwd(), standalone)}`)
  // The bundler plugin's `storybook build` needs only the entry: NitroUI bundles it next.
  if (process.env[GENERATING_ENV] !== undefined) return
  const args = [buildScript, ...serverArgs, '--output', outputDir]
  const code = await new Promise<number | null>((done) => {
    const child = spawn(bunBinary(), args, { stdio: 'inherit', env: process.env })
    child.on('exit', done)
  })
  if (code !== 0) throw new Error(`storybook-nitroui: the device bundle build exited with ${code}`)
  logger.info(`storybook-nitroui: device bundles in ${outputDir}`)
}

export const bail: NitroBuilder['bail'] = async () => {
  closeChangeDetection()
  stopFollowingDocgen?.()
  stopFollowingDocgen = undefined
  server?.kill()
  server = undefined
  cleanup?.()
}

process.on('exit', () => {
  server?.kill()
  cleanup?.()
})
// Node skips 'exit' when a signal ends the process, which would leave the Bun server running.
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) {
  process.on(signal, () => {
    server?.kill()
    cleanup?.()
    // Exit unless Storybook also handles the signal (and exits itself).
    if (process.listenerCount(signal) === 1) process.exit(128 + ({ SIGHUP: 1, SIGINT: 2, SIGTERM: 15 } as const)[signal])
  })
}
