/**
 * Bun dev server for the on-device Storybook. Speaks the NitroUI dev launcher protocol (`/client.js`,
 * `/app.js`, `/hmr`, `/symbolicate`, `/open-in-editor`, `/assets/*`), modelled on `nitro-ui-bundler/src/dev.ts`, but
 * bundles the Storybook entry and serves the `virtual:storybook-nitroui/*` modules Node generates.
 *
 * TODO: NitroUI's dev server has no route or middleware hook, so this duplicates its protocol handling.
 * It runs the app's `bundler.plugins` (NitroUI 0.4) like the stock server, but plugins cannot add the
 * routes the device connects to. Replace with the stock server when it has a route hook.
 */
import { serve, type ServerWebSocket } from 'bun'
import { basename } from 'node:path'
import type { BundleError, RolldownPluginOption } from 'rolldown'
import { dev, type DevEngine } from 'rolldown/experimental'
import { bundleDevClient } from 'nitro-ui-bundler'
import { appPlugins, inlinePlatform, nativeAssets, reactCompiler, SourceMaps, type BundlePlatform, type DevServerAssets } from 'nitro-ui-bundler/internal'
import { openInEditor } from './openInEditor.ts'
import { clientRuntime, optimizeNitroReexports, refreshPlugin, serverArguments, storybookVirtualModules } from './plugins.ts'

type Update = { type: string; [key: string]: unknown }
type BundleState = { code: string | Promise<Update>; clients: Map<string, ServerWebSocket<Client>> }
type PlatformBundle = BundleState & { engine: Promise<DevEngine> }
type Client = { id: string; bundle: PlatformBundle; ready: boolean; updates: Update[] }

const options = serverArguments()
const sourceMaps = new SourceMaps(options.root)
const assets: DevServerAssets = { images: new Map() }
const bundles = new Map<BundlePlatform, PlatformBundle>()
const fullReload: Update = { type: 'FullReload' }
const reexports = await optimizeNitroReexports()

function sendUpdate(socket: ServerWebSocket<Client>, update: Update) {
  if (socket.data.ready) socket.send(JSON.stringify(update))
  else socket.data.updates.push(update)
}

function broadcast(bundle: BundleState, update: Update) {
  for (const socket of bundle.clients.values()) sendUpdate(socket, update)
}

async function buildFailure(error: BundleError): Promise<Update> {
  const syntax = error.errors?.some(({ code, pluginCode }) => code === 'PARSE_ERROR' || pluginCode === 'PARSE_ERROR')
  return { type: 'BuildError', title: syntax === true ? 'Syntax Error' : 'Build Error', message: await sourceMaps.buildError(error) }
}

async function startEngine(platform: BundlePlatform, bundle: BundleState) {
  // reactCompiler() returns a plugin array; Rolldown accepts nested arrays.
  const plugins: RolldownPluginOption[] = [
    storybookVirtualModules(options.generated, options.entry),
    clientRuntime,
    // app.json `bundler.plugins`, which `nitro-ui start` runs before NitroUI's own plugins.
    appPlugins(options.appPlugins, platform, 'development'),
    inlinePlatform(platform),
    nativeAssets(options.appEntry, { devServer: assets }),
    reexports,
    ...(options.reactCompiler ? [reactCompiler()] : []),
    refreshPlugin,
  ]
  const engine = await dev({
    input: options.entry,
    plugins,
    platform: 'neutral',
    // `nitro-ui` picks a package's NitroUI entry, as NitroUI's bundler does.
    resolve: { conditionNames: ['nitro-ui'], mainFields: ['module', 'main'] },
    onLog(level, log, handler) {
      handler(log.code === 'UNRESOLVED_IMPORT' ? 'error' : level, log)
    },
    transform: { define: { __DEV__: 'true', 'process.env.NODE_ENV': '"development"' } },
    preserveEntrySignatures: false,
    experimental: { devMode: { implement: '', lazy: false } },
  }, {
    file: 'app.js',
    sourcemap: 'hidden',
    format: 'esm',
    codeSplitting: false,
  }, {
    watch: { skipWrite: true },
    async onOutput(result) {
      if (result instanceof Error) {
        const failure = buildFailure(result)
        bundle.code = failure
        broadcast(bundle, await failure)
        return console.error(result)
      }
      const recovering = typeof bundle.code !== 'string'
      const chunk = result.output[0]
      if (chunk?.map == null) throw new Error('Storybook bundle has no source map.')
      bundle.code = sourceMaps.add(chunk.code, chunk.map)
      if (recovering) broadcast(bundle, fullReload)
    },
    async onHmrUpdates(result) {
      if (result instanceof Error) {
        broadcast(bundle, await buildFailure(result))
        return console.error(result)
      }
      for (const { clientId, update } of result.updates) {
        const socket = bundle.clients.get(clientId)
        if (socket == null || update.type === 'Noop') continue
        if (update.type === 'Patch') {
          const { sourcemap, sourcemapFilename: _, ...patch } = update
          if (sourcemap == null) throw new Error('HMR patch has no source map.')
          sendUpdate(socket, { ...patch, code: sourceMaps.add(patch.code, sourcemap) })
        } else sendUpdate(socket, update as Update)
      }
    },
  })
  await engine.run()
  return engine
}

function platformBundle(platform: BundlePlatform) {
  const existing = bundles.get(platform)
  if (existing !== undefined) return existing
  const state: BundleState = { code: '', clients: new Map() }
  const bundle = Object.assign(state, { engine: startEngine(platform, state) })
  bundles.set(platform, bundle)
  return bundle
}

function requestPlatform(url: URL) {
  const platform = url.searchParams.get('platform')
  return platform === 'ios' || platform === 'android' ? platform : undefined
}

const clientCode = (await bundleDevClient()).output[0]?.code
if (clientCode === undefined) throw new Error('Dev client bundle is empty.')
const noStore = { 'Cache-Control': 'no-store', 'Content-Type': 'application/javascript' }

const server = serve<Client>({
  port: options.port,
  async fetch(request, server) {
    const url = new URL(request.url)
    // `-NitroUIDevServerURL http://host:port/device/<label>` names a device for the relay (a simulator
    // UDID or adb serial, so screenshots find it). The routes are the same under that prefix.
    url.pathname = url.pathname.replace(/^\/device\/[^/]+/, '') || '/'
    if (url.pathname === '/symbolicate' && request.method === 'POST') {
      return Response.json(await sourceMaps.symbolicate(await request.text()))
    }
    if (url.pathname === '/open-in-editor' && request.method === 'POST') return openInEditor(request, sourceMaps)
    if (url.pathname === '/hmr') {
      const platform = requestPlatform(url)
      if (platform === undefined) return new Response('Expected ?platform=ios or ?platform=android', { status: 400 })
      const bundle = platformBundle(platform)
      const engine = await bundle.engine
      const id = crypto.randomUUID()
      await engine.registerClient(id)
      if (server.upgrade(request, { data: { id, bundle, ready: false, updates: [] } })) return
      await engine.removeClient(id)
      return new Response('WebSocket upgrade failed', { status: 400 })
    }
    if (url.pathname.startsWith('/assets/')) {
      const name = url.pathname.slice('/assets/'.length)
      const image = assets.images.get(name)
      const variant = image?.variants[0]
      if (image === undefined || variant === undefined) return new Response(`No image named ${name}`, { status: 404 })
      const contentType = image.format === 'jpg' ? 'image/jpeg' : `image/${image.format}`
      return new Response(variant.data, { headers: { 'Content-Type': contentType } })
    }
    if (url.pathname === '/client.js') return new Response(clientCode, { headers: noStore })
    if (url.pathname === '/app.js') {
      const platform = requestPlatform(url)
      if (platform === undefined) return new Response('Expected ?platform=ios or ?platform=android', { status: 400 })
      const bundle = platformBundle(platform)
      const engine = await bundle.engine
      const state = await engine.getBundleState()
      if (state.lastErrorStage === 'Hmr') engine.triggerFullBuild()
      await engine.ensureLatestBuildOutput()
      const code = bundle.code
      if (typeof code !== 'string') return Response.json(await code, { status: 500 })
      return new Response(code, { headers: noStore })
    }
    return new Response('Not found', { status: 404 })
  },
  websocket: {
    idleTimeout: 0,
    open(socket) {
      socket.data.bundle.clients.set(socket.data.id, socket)
      socket.send(JSON.stringify({ type: 'Connected', clientId: socket.data.id }))
    },
    async message(socket, message) {
      const engine = await socket.data.bundle.engine
      if (message === 'ready:app' || message === 'ready:empty') {
        if (message === 'ready:app' && typeof socket.data.bundle.code === 'string') await engine.notifyPayloadDelivered('app.js')
        socket.data.ready = true
        for (const update of socket.data.updates) socket.send(JSON.stringify(update))
        socket.data.updates = []
      } else {
        await engine.notifyPayloadDelivered(message.toString())
      }
    },
    async close(socket) {
      socket.data.bundle.clients.delete(socket.data.id)
      const engine = await socket.data.bundle.engine
      await engine.removeClient(socket.data.id)
    },
  },
})

// Shows up in the NitroUI launcher's server list next to `nitro-ui start`.
const advertisement = process.platform === 'darwin'
  ? Bun.spawn(['dns-sd', '-R', `${basename(options.root)} Storybook`, '_nitroui._tcp', 'local.', String(options.port)], { stdout: 'ignore', stderr: 'ignore' })
  : undefined

async function close() {
  advertisement?.kill()
  await server.stop(true)
  for (const bundle of bundles.values()) await (await bundle.engine).close()
  process.exit(0)
}
process.on('SIGTERM', close)
process.on('SIGINT', close)
