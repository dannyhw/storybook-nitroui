import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getService } from 'storybook/internal/core-server'
import type { StoryIndexGenerator } from 'storybook/internal/core-server'
import { logger } from 'storybook/internal/node-logger'
import type { Builder, Options, StoryIndex } from 'storybook/internal/types'
import { getFrameworkOptions, type FrameworkOptions } from '../frameworkOptions.ts'
import {
  argTypesCode,
  componentIds,
  configCode,
  generatedDirectory,
  importersCode,
  indexCode,
  previewAnnotationPaths,
  projectAnnotationsCode,
  writeGenerated,
} from './codegen.ts'

type NitroBuilder = Builder<Record<string, never>>

let server: ChildProcess | undefined

const serverScript = fileURLToPath(import.meta.resolve('../server/dev-server.ts'))
const buildScript = fileURLToPath(import.meta.resolve('../server/build.ts'))

function projectRoot(options: Options) {
  // Storybook runs from the project root; the config dir is usually `<root>/.storybook`.
  return resolve(options.configDir, '..')
}

async function appConfig(root: string): Promise<{ reactCompiler?: boolean; entry?: string }> {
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
  await Promise.all(ids.map(async (id) => {
    try {
      const payload = await docgen.queries.docgen.loaded({ id })
      if (payload?.argTypes !== undefined) result[id] = payload.argTypes
    } catch (error) {
      logger.warn(`storybook-nitroui: no docgen for ${id}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }))
  logger.info(`storybook-nitroui: docgen for ${Object.keys(result).length}/${ids.length} components in ${Date.now() - started} ms`)
  return result
}

/** Writes every virtual module for the current index. Returns the generated directory. */
async function generate(options: Options, generator: StoryIndexGenerator, frameworkOptions: FrameworkOptions) {
  const root = projectRoot(options)
  const directory = generatedDirectory(root)
  const index = await generator.getIndex()
  const features = await options.presets.apply('features', {})
  await writeGenerated(directory, 'index', indexCode(index))
  await writeGenerated(directory, 'importers', importersCode(index, root, frameworkOptions.lazyStories !== false))
  await writeGenerated(directory, 'project-annotations', projectAnnotationsCode(await previewAnnotationPaths(options)))
  await writeGenerated(directory, 'config', configCode({
    initialStoryId: frameworkOptions.initialStoryId,
    features: (features ?? {}) as Record<string, unknown>,
    frameworkOptions,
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
  ]
}

export const getConfig: NitroBuilder['getConfig'] = async () => ({})

export const start: NitroBuilder['start'] = async ({ options, startTime, router }) => {
  const frameworkOptions = await getFrameworkOptions(options)
  const generator = await options.presets.apply<StoryIndexGenerator>('storyIndexGenerator')
  const { directory } = await generate(options, generator, frameworkOptions)
  // Regenerate on story file changes; Rolldown watches the files and sends the device an update.
  let pending: Promise<unknown> = Promise.resolve()
  generator.onInvalidated(() => {
    pending = pending.then(() => generate(options, generator, frameworkOptions)).catch((error) => logger.error(error))
  })

  const port = frameworkOptions.port ?? 8082
  const args = [serverScript, ...(await serverArguments(options, frameworkOptions, directory)), '--port', String(port)]
  // NitroUI's bundler and dev server need Bun; Storybook's CLI runs on Node.
  server = spawn(bunBinary(), args, { stdio: ['ignore', 'inherit', 'inherit'], env: process.env })
  server.on('exit', (code) => {
    if (code !== 0 && code !== null) logger.error(`storybook-nitroui: the NitroUI dev server exited with ${code}`)
    server = undefined
  })

  // The web manager iframes iframe.html. The preview runs on the device, so explain where it is.
  router.get('/iframe.html', (_request, response) => {
    response.setHeader('Content-Type', 'text/html')
    response.end(`<!doctype html><meta charset="utf-8"><body style="font:14px system-ui;padding:24px">` +
      `<h3>This story renders on your device</h3><p>Open the NitroUI app with ` +
      `<code>-NitroUIDevServerURL http://localhost:${port}</code>.</p></body>`)
  })

  logger.info(`storybook-nitroui: NitroUI dev server on http://localhost:${port}`)
  return { bail, totalTime: process.hrtime(startTime) }
}

export const build: NitroBuilder['build'] = async ({ options }) => {
  const frameworkOptions = await getFrameworkOptions(options)
  const generator = await options.presets.apply<StoryIndexGenerator>('storyIndexGenerator')
  const { directory } = await generate(options, generator, frameworkOptions)
  const outputDir = resolve(options.outputDir ?? 'storybook-static', 'nitroui')
  const args = [buildScript, ...(await serverArguments(options, frameworkOptions, directory)), '--output', outputDir]
  const code = await new Promise<number | null>((done) => {
    const child = spawn(bunBinary(), args, { stdio: 'inherit', env: process.env })
    child.on('exit', done)
  })
  if (code !== 0) throw new Error(`storybook-nitroui: the device bundle build exited with ${code}`)
  logger.info(`storybook-nitroui: device bundles in ${outputDir}`)
}

export const bail: NitroBuilder['bail'] = async () => {
  server?.kill()
  server = undefined
}

process.on('exit', () => server?.kill())
