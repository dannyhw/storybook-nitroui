/**
 * Remote features of `storybook dev`: the device relay, the proxy `iframe.html` for the web manager,
 * the HTTP API the `nitro-storybook test` CLI uses, the MCP endpoint, and the test provider.
 */
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isValidHost } from 'storybook/internal/core-server'
import { logger } from 'storybook/internal/node-logger'
import type { Options, StoryIndex } from 'storybook/internal/types'
import { createMcpHandler } from '../mcp/server.ts'
import { registerNitroToolset } from '../mcp/toolset.ts'
import { API_PATH, MAX_WAIT_FOR_DEVICE_MS, MCP_PATH, type DeviceInfo, type RenderResult } from '../remote/protocol.ts'
import { isRunning, registerTestProvider, runDeviceTests, type TestRunOptions } from '../test-runner/run.ts'
import { checkTimeout, deviceActions, deviceState, renderOnDevice, screenshot, setDeviceUi, waitForDevice } from './device-tools.ts'
import { PREVIEW_SCRIPT_PATH, proxyIframeHtml } from './proxy-iframe.ts'
import { previewWebScript } from './preview-web.ts'
import { attachHubUpgrades, HUB_PATH, liveVideoSupport, proxyHubRequest } from './stream/hub.ts'
import { getFrameworkOptions } from '../frameworkOptions.ts'
import { storybookUrl } from '../launch/net.ts'
import { getRelay, isLocalRequest } from './relay.ts'
import { RequestError } from './requests.ts'
import { captureScreen, cropToFrame } from './screenshot.ts'

type Request = IncomingMessage & { query?: Record<string, string>; params?: Record<string, string> }
type Handler = (request: Request, response: ServerResponse, next?: () => void) => unknown
type Router = Record<'get' | 'post' | 'put' | 'patch' | 'delete', (path: string, handler: Handler) => unknown>

export type RemoteSetup = { port: number; token: string }

function json(response: ServerResponse, status: number, body: unknown) {
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json')
  response.end(JSON.stringify(body))
}

const MAX_BODY_BYTES = 1024 * 1024

/** The body, refused with a 413 once it passes `MAX_BODY_BYTES` instead of read into memory whole. */
async function readBody(request: IncomingMessage, route: string) {
  const tooLarge = () => new RequestError(`The body of ${route} is larger than ${MAX_BODY_BYTES / 1024 / 1024} MB`, 413)
  if (Number(request.headers['content-length'] ?? 0) > MAX_BODY_BYTES) throw tooLarge()
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length
    // Stop buffering; the 413 is answered and Node closes the connection with the rest unread.
    if (size > MAX_BODY_BYTES) throw tooLarge()
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

/** The JSON object in the body; with `fields`, a field it does not list is a 400 naming them. */
async function readJson(request: IncomingMessage, route: string, fields?: readonly string[]) {
  const body = await readBody(request, route)
  if (body.length === 0) return {}
  let value: unknown
  try {
    value = JSON.parse(body.toString())
  } catch (error) {
    throw new RequestError(`The body of ${route} is not JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new RequestError(`The body of ${route} must be a JSON object`)
  const unknown = fields === undefined ? [] : Object.keys(value).filter((key) => !fields.includes(key))
  if (unknown.length > 0) {
    throw new RequestError(`Unknown field${unknown.length === 1 ? '' : 's'} ${unknown.map((key) => `"${key}"`).join(', ')}; ${route} takes ${fields!.join(', ')}. GET ${API_PATH} lists the routes.`)
  }
  return value as Record<string, unknown>
}

function query(request: Request) {
  return new URL(request.url ?? '/', 'http://localhost').searchParams
}

function route(handler: (request: Request, response: ServerResponse) => Promise<void>): Handler {
  return (request, response) => {
    handler(request, response).catch((error: unknown) => {
      if (!response.headersSent) json(response, error instanceof RequestError ? error.status : 500, { error: error instanceof Error ? error.message : String(error) })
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

  // Browsers send Origin; agents and the CLI do not. Refuse pages from other sites (DNS rebinding).
  const guard = (handler: Handler): Handler => (request, response, next) => {
    const { origin } = request.headers
    if (origin !== undefined && !isAllowedOrigin(origin)) return json(response, 403, { error: 'Invalid origin' })
    return handler(request, response, next)
  }

  const liveVideo = await liveVideoSupport((await getFrameworkOptions(options)).liveVideo !== false)
  for (const [platform, reason] of Object.entries(liveVideo)) logger.info(`storybook-nitroui: no live ${platform === 'ios' ? 'iOS' : 'Android'} video: ${reason}`)
  relay.setLiveVideo(liveVideo)
  const isLocal = isLocalRequest
  const remoteBrowser = 'Live video works only in a browser on this computer.'

  router.get('/iframe.html', (request, response) => {
    response.setHeader('Content-Type', 'text/html')
    response.setHeader('Cache-Control', 'no-store')
    response.end(proxyIframeHtml({ token: relay.token, liveVideo: isLocal(request) ? liveVideo : { ios: remoteBrowser, android: remoteBrowser } }))
  })
  router.get(PREVIEW_SCRIPT_PATH, guard(route(async (_request, response) => {
    const script = await previewWebScript()
    response.setHeader('Content-Type', 'text/javascript')
    response.setHeader('Cache-Control', 'no-store')
    response.end(script)
  })))

  // ---- live device video (expo-device-hub), same-origin for the preview ----
  // Nothing runs until a page turns on a device's video: the first request starts the hub, and the
  // page's client starts the device's capture session, which the hub then keeps until it stops.
  // The hub can run commands on this computer, so only a page on this computer with the relay's token
  // reaches it, and only its device routes (see hub.ts).
  if (liveVideo.ios === undefined || liveVideo.android === undefined) {
    const access = { token: relay.token, isLocal }
    attachHubUpgrades(server, root, access, isAllowedOrigin)
    const hub = guard((request, response) => proxyHubRequest(root, access, request, response))
    for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) router[method](`${HUB_PATH}/*`, hub)
  }

  const version = (JSON.parse(readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url).href), 'utf8')) as { version: string }).version

  // ---- screenshot mirror, for devices the preview cannot show as live video ----
  // One per device key, so an app that reconnects (with a new id) replaces its screenshot. One capture
  // runs per device at a time; renders during it are folded into one capture of the latest.
  const mirrors = new Map<string, { png: Buffer; version: number }>()
  const capturing = new Map<string, { device: DeviceInfo; result: RenderResult } | undefined>()
  relay.onRender(mirror)
  // A page that turns a device's video off gets its screenshot without waiting for the next render.
  relay.onStreamsChanged((deviceId, streaming) => {
    const device = relay.getDevice(deviceId)
    const result = relay.getLastRender(deviceId)
    if (!streaming && device !== undefined && result !== undefined) mirror(device, result)
  })
  function mirror(device: DeviceInfo, result: RenderResult) {
    if (relay.mirroringProxies(device.id).length === 0 || result.frame === undefined || result.window === undefined || !result.canvasVisible) return
    if (capturing.has(device.key)) {
      capturing.set(device.key, { device, result })
      return
    }
    capturing.set(device.key, undefined)
    const { frame, window } = result
    // Cropping runs inside the chain, so a bad capture (empty, or rotated since the render) is logged
    // rather than left as an unhandled rejection, which would end `storybook dev`.
    captureScreen(device)
      .then((png) => {
        const version = (mirrors.get(device.key)?.version ?? 0) + 1
        mirrors.set(device.key, { png: cropToFrame(png, frame, window), version })
        relay.sendToProxies(device.id, { nitroui: 'mirror', deviceId: device.id, storyId: result.storyId, url: `${API_PATH}/mirror/${encodeURIComponent(device.key)}.png?v=${version}` })
      })
      .catch((error: unknown) => logger.debug(`storybook-nitroui: mirror capture failed: ${String(error)}`))
      .finally(() => {
        const next = capturing.get(device.key)
        capturing.delete(device.key)
        if (next !== undefined) mirror(next.device, next.result)
      })
  }
  router.get(`${API_PATH}/mirror/:file`, guard((request, response) => {
    const file = (request.params?.file ?? '').replace(/\.png$/, '')
    let key = file
    try {
      key = decodeURIComponent(file)
    } catch {}
    const mirror = mirrors.get(key)
    if (mirror === undefined) return json(response, 404, { error: 'No mirror yet' })
    response.setHeader('Content-Type', 'image/png')
    response.setHeader('Cache-Control', 'no-store')
    response.end(mirror.png)
  }))

  // ---- HTTP API ----
  const mcpUrl = `${storybookUrl(port)}${MCP_PATH}`
  // What each route takes. GET /storybook-nitroui/api serves it, and request errors point to it.
  const renderFields = ['storyId', 'args', 'globals', 'resetArgs', 'remount', 'timeoutMs', 'device'] as const
  const screenshotFields = ['storyId', 'args', 'globals', 'resetArgs', 'remount', 'timeoutMs', 'scope', 'device'] as const
  const deviceUiFields = ['visible', 'device'] as const
  const actionsFields = ['since', 'clear', 'device'] as const
  const testFields = ['include', 'tags', 'excludeTags', 'device', 'timeoutMs', 'screenshotsEnabled', 'updateScreenshots', 'screenshotDirectory', 'screenshots'] as const
  const routes = {
    'GET /info': 'Version, project root, ports and connected devices',
    'GET /devices': 'Connected devices, most recent first',
    'GET /state?device=': 'The story shown on the device, its args and argTypes, the globals and globalTypes, the last render, whether the relay asks for the device UI (deviceUi), and warnings for saved globals the device ignores',
    'POST /render': `Select a story and/or change it, then wait for the native render. JSON body: { ${renderFields.join(', ')} }, all optional`,
    'GET /screenshot?storyId=&scope=canvas|screen&device=': 'PNG of the story canvas (or the whole screen) after it rendered',
    'POST /screenshot': `Renders like POST /render, then captures it. JSON body: { ${screenshotFields.join(', ')} }; answers { device, result, scale, png } with the PNG in base64`,
    'GET /actions?since=&device=': 'Logged actions (onPress and other handlers) after seq `since`',
    'POST /actions': `The same, and \`clear: true\` empties the log after reading it. JSON body: { ${actionsFields.join(', ')} }`,
    'GET /wait-for-device?device=&timeout=': 'Waits until a device connects (timeout in ms, default 120000)',
    'POST /device-ui': `Shows the app's own Storybook UI (visible: true), the story alone (false), or leaves it to the web previews again (null), then waits for the re-layout. JSON body: { ${deviceUiFields.join(', ')} }`,
    'POST /test': `Renders stories as tests and streams NDJSON results. JSON body: { ${testFields.join(', ')} }`,
    'GET /server-channel': 'With openServices: the path and token of the dev server channel devices join as headless runtimes',
  }
  router.get(API_PATH, guard((_request, response) => json(response, 200, { root, mcp: mcpUrl, tools: 'npx storybook tools nitroui', routes })))
  const info = { version, root, pid: process.pid, storybookPort: port, devServerPort: devServer.port, devServerHost: devServer.host, listenHost: options.host }
  router.get(`${API_PATH}/info`, guard((_request, response) => json(response, 200, { ...info, devices: relay.listDevices() })))
  router.get(`${API_PATH}/devices`, guard((_request, response) => json(response, 200, { devices: relay.listDevices() })))
  // `openServices`: the dev server channel's token, which changes with every `storybook dev`. Devices ask
  // before each connection instead of keeping the one in their bundle. Pages from other sites are refused
  // (guard), as for the token in the proxy iframe.
  const serverChannelToken = (await getFrameworkOptions(options)).openServices === true ? (core as { channelOptions?: { wsToken?: string } })?.channelOptions?.wsToken : undefined
  if (serverChannelToken !== undefined) {
    router.get(`${API_PATH}/server-channel`, guard((_request, response) => json(response, 200, { path: '/storybook-server-channel', token: serverChannelToken })))
  }
  router.get(`${API_PATH}/wait-for-device`, guard(route(async (request, response) => {
    const params = query(request)
    const timeout = params.get('timeout')
    const timeoutMs = timeout === null || timeout === '' ? undefined : Number(timeout)
    checkTimeout(timeoutMs, MAX_WAIT_FOR_DEVICE_MS, 'timeout')
    json(response, 200, await waitForDevice(params.get('device') ?? undefined, timeoutMs))
  })))
  router.get(`${API_PATH}/state`, guard(route(async (request, response) => {
    json(response, 200, await deviceState(query(request).get('device') ?? undefined))
  })))
  router.post(`${API_PATH}/render`, guard(route(async (request, response) => {
    const { device, ...params } = await readJson(request, 'POST /render', renderFields)
    json(response, 200, await renderOnDevice(device as string | undefined, params, getIndex))
  })))
  router.get(`${API_PATH}/screenshot`, guard(route(async (request, response) => {
    const params = query(request)
    const storyId = params.get('storyId') ?? undefined
    const result = await screenshot(params.get('device') ?? undefined, getIndex, { scope: params.get('scope') === 'screen' ? 'screen' : 'canvas', render: { storyId } })
    response.setHeader('Content-Type', 'image/png')
    response.end(result.png)
  })))
  router.post(`${API_PATH}/screenshot`, guard(route(async (request, response) => {
    const { device, scope, ...render } = await readJson(request, 'POST /screenshot', screenshotFields)
    const result = await screenshot(device as string | undefined, getIndex, { scope: scope === 'screen' ? 'screen' : 'canvas', render })
    json(response, 200, { device: result.device, result: result.result, scale: result.scale, png: result.png.toString('base64') })
  })))
  router.get(`${API_PATH}/actions`, guard(route(async (request, response) => {
    const params = query(request)
    json(response, 200, await deviceActions(params.get('device') ?? undefined, Number(params.get('since') ?? 0)))
  })))
  // Clearing changes state, so it takes a POST: a page can make the browser send a GET (an <img>) without an Origin.
  router.post(`${API_PATH}/actions`, guard(route(async (request, response) => {
    const { device, since, clear } = await readJson(request, 'POST /actions', actionsFields)
    json(response, 200, await deviceActions(device as string | undefined, Number(since ?? 0), clear === true))
  })))
  router.post(`${API_PATH}/device-ui`, guard(route(async (request, response) => {
    const { device, visible } = await readJson(request, 'POST /device-ui', deviceUiFields)
    if (visible !== true && visible !== false && visible !== null) throw new RequestError('POST /device-ui needs `visible`: true (the device UI), false (the story alone) or null (as the web previews ask)')
    json(response, 200, await setDeviceUi(device as string | undefined, visible))
  })))
  router.post(`${API_PATH}/test`, guard(route(async (request, response) => {
    const body = await readJson(request, 'POST /test', testFields) as TestRunOptions & { screenshotDirectory?: string; updateScreenshots?: boolean; screenshotsEnabled?: boolean }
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
    // Refuse before the 200 and the stream start, so these errors keep their status.
    if (isRunning()) throw new RequestError('A device test run is already in progress.', 409)
    getRelay().findDevice(options.device)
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
  // The `services` preset registered it already; this covers a Storybook that skipped that preset.
  const toolset = registerNitroToolset(options)
  const mcp = guard(createMcpHandler({ origin: storybookUrl(port), version, root, deviceToolset: toolset }) as Handler)
  router.post(MCP_PATH, mcp)
  router.get(MCP_PATH, mcp)
  router.delete(MCP_PATH, mcp)
  registerTestProvider(getIndex, () => ({ screenshots: undefined }))

  logger.info(`storybook-nitroui: device MCP at ${mcpUrl}; the web UI drives the device through the relay`)
  started = { port, token: relay.token }
  return started
}
