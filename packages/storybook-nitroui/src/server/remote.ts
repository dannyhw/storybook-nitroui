/**
 * Remote features of `storybook dev`: the device relay, the proxy `iframe.html` for the web manager,
 * the HTTP API the `nitro-storybook test` CLI uses, the MCP endpoint, and the test provider.
 */
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { buffer } from 'node:stream/consumers'
import { fileURLToPath } from 'node:url'
import { isValidHost } from 'storybook/internal/core-server'
import { logger } from 'storybook/internal/node-logger'
import type { Options, StoryIndex } from 'storybook/internal/types'
import { registerToolset } from 'storybook/open-service'
import { createMcpHandler } from '../mcp/server.ts'
import { createNitroToolset } from '../mcp/toolset.ts'
import { API_PATH, MCP_PATH } from '../remote/protocol.ts'
import { registerTestProvider, runDeviceTests, type TestRunOptions } from '../test-runner/run.ts'
import { deviceActions, renderOnDevice, screenshot } from './device-tools.ts'
import { proxyIframeHtml } from './proxy-iframe.ts'
import { storybookUrl } from '../launch/net.ts'
import { getRelay } from './relay.ts'
import { captureScreen, cropToFrame } from './screenshot.ts'

type Request = IncomingMessage & { query?: Record<string, string>; params?: Record<string, string> }
type Handler = (request: Request, response: ServerResponse, next?: () => void) => unknown
type Router = { get(path: string, handler: Handler): unknown; post(path: string, handler: Handler): unknown; delete(path: string, handler: Handler): unknown }

export type RemoteSetup = { port: number; token: string }

function json(response: ServerResponse, status: number, body: unknown) {
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json')
  response.end(JSON.stringify(body))
}

async function readJson(request: IncomingMessage) {
  const body = await buffer(request)
  return body.length === 0 ? {} : JSON.parse(body.toString()) as Record<string, unknown>
}

function query(request: Request) {
  return new URL(request.url ?? '/', 'http://localhost').searchParams
}

function route(handler: (request: Request, response: ServerResponse) => Promise<void>): Handler {
  return (request, response) => {
    handler(request, response).catch((error: unknown) => {
      if (!response.headersSent) json(response, 500, { error: error instanceof Error ? error.message : String(error) })
      else response.end()
    })
  }
}

let started: RemoteSetup | undefined

export async function startRemote({ router, server, options, getIndex, devServer }: { router: Router; server: Server; options: Options; getIndex: () => Promise<StoryIndex>; devServer: { port: number; host?: string } }): Promise<RemoteSetup> {
  if (started !== undefined) return started
  const relay = getRelay()
  const core = await options.presets.apply('core', {})
  const hostValidation = { host: options.host, allowedHosts: (core as { allowedHosts?: string[] | true })?.allowedHosts, localAddress: (options as { localAddress?: string }).localAddress, networkAddress: (options as { networkAddress?: string }).networkAddress }
  const isAllowedOrigin = (origin: string) => {
    try {
      return isValidHost(new URL(origin).host, hostValidation as never)
    } catch {
      return false
    }
  }
  relay.attach(server, isAllowedOrigin)
  const port = options.port ?? 6006
  const root = resolve(options.configDir, '..')
  const outputs = join(root, '.nitro', 'storybook')

  // Browsers send Origin; agents and the CLI do not. Refuse pages from other sites (DNS rebinding).
  const guard = (handler: Handler): Handler => (request, response, next) => {
    const { origin } = request.headers
    if (origin !== undefined && !isAllowedOrigin(origin)) return json(response, 403, { error: 'Invalid origin' })
    return handler(request, response, next)
  }

  router.get('/iframe.html', (_request, response) => {
    response.setHeader('Content-Type', 'text/html')
    response.setHeader('Cache-Control', 'no-store')
    response.end(proxyIframeHtml({ token: relay.token }))
  })

  const version = (JSON.parse(readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url).href), 'utf8')) as { version: string }).version

  // ---- live mirror for the proxy page ----
  const mirrors = new Map<string, { png: Buffer; version: number }>()
  relay.onRender((device, result) => {
    if (relay.mirroringProxies(device.id).length === 0 || result.frame === undefined || result.window === undefined || !result.canvasVisible) return
    const { frame, window } = result
    captureScreen(device).then((png) => {
      const version = (mirrors.get(device.id)?.version ?? 0) + 1
      mirrors.set(device.id, { png: cropToFrame(png, frame, window), version })
      relay.sendToProxies(device.id, { nitroui: 'mirror', deviceId: device.id, storyId: result.storyId, url: `${API_PATH}/mirror/${device.id}.png?v=${version}` })
    }, (error: unknown) => logger.debug(`storybook-nitroui: mirror capture failed: ${String(error)}`))
  })
  router.get(`${API_PATH}/mirror/:file`, guard((request, response) => {
    const id = (request.params?.file ?? '').replace(/\.png$/, '')
    const mirror = mirrors.get(id)
    if (mirror === undefined) return json(response, 404, { error: 'No mirror yet' })
    response.setHeader('Content-Type', 'image/png')
    response.setHeader('Cache-Control', 'no-store')
    response.end(mirror.png)
  }))

  // ---- HTTP API ----
  const info = { version, root, pid: process.pid, storybookPort: port, devServerPort: devServer.port, devServerHost: devServer.host, listenHost: options.host }
  router.get(`${API_PATH}/info`, guard((_request, response) => json(response, 200, { ...info, devices: relay.listDevices() })))
  router.get(`${API_PATH}/devices`, guard((_request, response) => json(response, 200, { devices: relay.listDevices() })))
  router.get(`${API_PATH}/wait-for-device`, guard(route(async (request, response) => {
    const params = query(request)
    const device = await relay.waitForDevice(params.get('device') ?? undefined, Number(params.get('timeout') ?? 120_000))
    json(response, 200, { device })
  })))
  router.post(`${API_PATH}/render`, guard(route(async (request, response) => {
    const { device, ...params } = await readJson(request)
    json(response, 200, await renderOnDevice(device as string | undefined, params))
  })))
  router.get(`${API_PATH}/screenshot`, guard(route(async (request, response) => {
    const params = query(request)
    const storyId = params.get('storyId') ?? undefined
    const result = await screenshot(params.get('device') ?? undefined, { scope: params.get('scope') === 'screen' ? 'screen' : 'canvas', render: { storyId } })
    response.setHeader('Content-Type', 'image/png')
    response.end(result.png)
  })))
  router.get(`${API_PATH}/actions`, guard(route(async (request, response) => {
    const params = query(request)
    json(response, 200, await deviceActions(params.get('device') ?? undefined, Number(params.get('since') ?? 0)))
  })))
  router.post(`${API_PATH}/test`, guard(route(async (request, response) => {
    const body = await readJson(request) as TestRunOptions & { screenshotDirectory?: string; updateScreenshots?: boolean; screenshotsEnabled?: boolean }
    const options: TestRunOptions = {
      include: body.include,
      tags: body.tags,
      excludeTags: body.excludeTags,
      device: body.device,
      timeoutMs: body.timeoutMs,
      screenshots: body.screenshotsEnabled === true || body.updateScreenshots === true
        ? { directory: resolve(root, body.screenshotDirectory ?? join('.storybook', 'screenshots')), update: body.updateScreenshots, threshold: body.screenshots?.threshold, maxDiffRatio: body.screenshots?.maxDiffRatio }
        : undefined,
    }
    response.statusCode = 200
    response.setHeader('Content-Type', 'application/x-ndjson')
    const write = (line: unknown) => response.write(`${JSON.stringify(line)}\n`)
    try {
      const summary = await runDeviceTests(getIndex, options, (result) => write({ type: 'result', result }))
      write({ type: 'summary', summary })
    } catch (error) {
      write({ type: 'error', message: error instanceof Error ? error.message : String(error) })
    }
    response.end()
  })))

  // ---- toolset, MCP and test provider ----
  const toolset = createNitroToolset({
    getIndex,
    screenshotDirectory: join(outputs, 'screenshots'),
    testScreenshotDirectory: join(root, '.storybook', 'screenshots'),
  })
  try {
    registerToolset(toolset)
  } catch (error) {
    logger.debug(`storybook-nitroui: toolset already registered: ${String(error)}`)
  }
  const mcp = guard(createMcpHandler({ origin: `http://localhost:${port}`, version, deviceToolset: toolset }) as Handler)
  router.post(MCP_PATH, mcp)
  router.get(MCP_PATH, mcp)
  router.delete(MCP_PATH, mcp)
  registerTestProvider(getIndex, () => ({ screenshots: undefined }))

  logger.info(`storybook-nitroui: device MCP at ${storybookUrl(port)}${MCP_PATH}; the web UI drives the device through the relay`)
  started = { port, token: relay.token }
  return started
}
