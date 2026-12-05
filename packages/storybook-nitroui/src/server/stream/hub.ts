/**
 * Live video of simulators and emulators for the web preview, from Expo's device hub
 * (`expo-device-hub`, the backend T3 Code's device panel uses; see research/05-live-device-video.md).
 *
 * The hub runs as a child process of `storybook dev`, started by the first request for it, which
 * comes when a page turns on a device's live video. It reads its configuration from environment
 * variables at import time and installs its own signal handlers, so it does not belong in this
 * process. It keeps a device's capture session from the first viewer until it stops, so later viewers
 * (a reload, another tab) connect in about a second, and story changes never touch it.
 *
 * Its device routes are proxied under `HUB_PATH/<relay token>/vendor/serve-sim|serve-emu` on the
 * Storybook server, with the hub's token added here. A holder of the hub's token can run commands on
 * this computer, so the proxy serves only the relay's token holders on this computer, and only the
 * routes the preview's video uses.
 */
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { timingSafeEqual } from 'node:crypto'
import { createWriteStream, mkdirSync } from 'node:fs'
import { request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { createRequire } from 'node:module'
import { connect } from 'node:net'
import { join } from 'node:path'
import type { Duplex } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { logger } from 'storybook/internal/node-logger'
import { freePort } from '../../launch/net.ts'

export const HUB_PATH = '/storybook-nitroui/hub'

/** Why live video is off, per platform; a platform without a reason streams. */
export type LiveVideoSupport = { ios?: string; android?: string }

type Hub = { port: number; token: string; process: ChildProcess }

const run = promisify(execFile)
const require = createRequire(import.meta.url)
let hub: Promise<Hub> | undefined
/** The hub process `hub` belongs to, so an older hub's exit does not forget a newer one. */
let current: ChildProcess | undefined

/**
 * What can stream on this computer: the hub needs an Apple Silicon Mac and the optional
 * `expo-device-hub` package; Android also needs `ffmpeg` with libx264 on PATH (the hub encodes the
 * emulator's frames with it).
 */
export async function liveVideoSupport(enabled: boolean): Promise<LiveVideoSupport> {
  const all = (reason: string) => ({ ios: reason, android: reason })
  if (!enabled) return all('Live video is off (framework.options.liveVideo: false).')
  if (process.platform !== 'darwin' || process.arch !== 'arm64') return all('Live video needs an Apple Silicon Mac.')
  try {
    require.resolve('expo-device-hub/dist/server/cli.mjs')
  } catch {
    return all('Live video needs the optional expo-device-hub package: install it next to storybook-nitroui.')
  }
  const encoders = await run('ffmpeg', ['-hide_banner', '-encoders'], { maxBuffer: 4 * 1024 * 1024 }).then(({ stdout }) => stdout, () => '')
  return encoders.includes('libx264') ? {} : { android: 'Android live video needs ffmpeg with libx264 on PATH (brew install ffmpeg).' }
}

/** The node binary: `storybook dev` may run under Bun; the hub's native addons are built for Node. */
function nodeBinary() {
  return process.versions.bun === undefined ? process.execPath : 'node'
}

/** Starts the hub once; later calls get the same one. */
export function startHub(root: string): Promise<Hub> {
  if (hub !== undefined) return hub
  const started = launch(root).catch((error: unknown) => {
    if (hub === started) hub = undefined
    throw error
  })
  hub = started
  return started
}

async function launch(root: string): Promise<Hub> {
  const cli = require.resolve('expo-device-hub/dist/server/cli.mjs')
  const watchdog = fileURLToPath(new URL('hub-watchdog.mjs', import.meta.url).href)
  const port = await freePort(47400)
  // Its own state, so it neither adopts nor stops another tool's hub or serve-sim helpers.
  const state = join(root, '.nitro', 'storybook-nitroui', 'device-hub')
  mkdirSync(join(state, 'serve-sim'), { recursive: true })
  const child = spawn(nodeBinary(), ['--import', watchdog, cli, '--host', '127.0.0.1', '--port', String(port), '--require-token', '--transport', 'h264', '--hide-sidebar', '--hide-boot-device', ...extraArgs()], {
    env: { ...process.env, EXPO_DEVICE_HUB_STATE_DIR: state, SERVE_SIM_STATE_DIR: join(state, 'serve-sim'), STORYBOOK_NITROUI_PARENT_PID: String(process.pid) },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  current = child
  const log = createWriteStream(join(state, 'hub.log'))
  child.stdout.pipe(log)
  child.stderr.pipe(log)
  // SIGTERM to the hub itself (not its group) lets it stop its capture sessions. If this process is
  // killed instead, the watchdog stops the hub.
  const stop = () => child.kill('SIGTERM')
  process.once('exit', stop)
  // A spawn failure (no `node` on PATH, say) is an 'error' event; unhandled, it would end `storybook dev`.
  child.on('error', (error) => log.write(`\n[storybook-nitroui] hub failed: ${String(error)}\n`))
  child.on('exit', (code, signal) => {
    log.write(`\n[storybook-nitroui] hub exited: code ${code}, signal ${signal}\n`)
    process.off('exit', stop)
    if (current !== child) return
    current = undefined
    hub = undefined
  })
  // The hub mints its session token and prints it in its startup link (`?token=`), as T3 reads it.
  const token = await new Promise<string>((resolve, reject) => {
    let output = ''
    const done = () => {
      clearTimeout(timer)
      child.stdout.off('data', onData)
    }
    const timer = setTimeout(() => {
      done()
      stop()
      reject(new Error('The device hub did not start within 30 s'))
    }, 30_000)
    const onData = (data: Buffer) => {
      output += data.toString()
      const match = /[?&]token=([\w-]+)/.exec(output)
      if (match === null) return
      done()
      resolve(match[1]!)
    }
    child.stdout.on('data', onData)
    child.once('error', (error) => {
      done()
      reject(new Error(`The device hub did not start: ${error.message}`))
    })
    child.once('exit', (code) => {
      done()
      reject(new Error(`The device hub exited with ${code} (log: ${join(state, 'hub.log')})`))
    })
  })
  logger.info(`storybook-nitroui: live device video from expo-device-hub (log: ${join(state, 'hub.log')})`)
  return { port, token, process: child }
}

/** Who may use the hub: the relay's token holders, from this computer. */
export type HubAccess = { token: string; isLocal: (request: IncomingMessage) => boolean }

/**
 * The hub path a request may reach: `HUB_PATH/<relay token>/vendor/serve-sim|serve-emu/...` becomes
 * `/vendor/...`. Anything else (another token, another hub route, `..` out of the device routes) is
 * undefined. The path is normalised first, as the hub would.
 */
export function hubTarget(url: string, token: string): string | undefined {
  let parsed: URL
  try {
    parsed = new URL(url, 'http://localhost')
  } catch {
    return undefined
  }
  const match = /^\/([^/]+)(\/vendor\/serve-(?:sim|emu)(?:\/.*)?)$/s.exec(parsed.pathname.slice(HUB_PATH.length))
  if (!parsed.pathname.startsWith(`${HUB_PATH}/`) || match === null || !sameToken(match[1]!, token)) return undefined
  return `${match[2]}${parsed.search}`
}

function sameToken(given: string, token: string) {
  const a = Buffer.from(given)
  const b = Buffer.from(token)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Proxies `HUB_PATH/*` HTTP requests to the hub. */
export function proxyHubRequest(root: string, access: HubAccess, request: IncomingMessage, response: ServerResponse) {
  const path = access.isLocal(request) ? hubTarget(request.url ?? '', access.token) : undefined
  if (path === undefined) {
    response.writeHead(403, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ error: 'Forbidden' }))
    return
  }
  startHub(root).then(({ port, token }) => {
    const { host: _host, cookie: _cookie, origin: _origin, referer: _referer, ...headers } = request.headers
    const upstream = httpRequest({ host: '127.0.0.1', port, method: request.method, path, headers: { ...headers, host: `127.0.0.1:${port}`, authorization: `Bearer ${token}` } }, (reply) => {
      response.writeHead(reply.statusCode ?? 502, reply.headers)
      reply.pipe(response)
    })
    upstream.on('error', (error) => {
      // Mid-stream (video, events), the body has started: end the connection rather than append to it.
      if (response.headersSent) return response.destroy()
      response.writeHead(502)
      response.end(String(error))
    })
    response.on('close', () => upstream.destroy())
    request.pipe(upstream)
  }, (error: unknown) => {
    response.writeHead(503, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }))
  })
}

/**
 * Proxies websocket upgrades under `HUB_PATH` by replaying the upgrade request to the hub with the
 * token and piping the two sockets together.
 */
export function attachHubUpgrades(server: Server, root: string, access: HubAccess, isAllowedOrigin: (origin: string) => boolean) {
  server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = request.url ?? '/'
    if (!url.startsWith(`${HUB_PATH}/`)) return
    const { origin } = request.headers
    const path = access.isLocal(request) ? hubTarget(url, access.token) : undefined
    if ((origin !== undefined && !isAllowedOrigin(origin)) || path === undefined) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    socket.on('error', () => {})
    startHub(root).then(({ port, token }) => {
      const upstream = connect(port, '127.0.0.1', () => {
        const lines = [`${request.method ?? 'GET'} ${path} HTTP/1.1`]
        for (let index = 0; index < request.rawHeaders.length; index += 2) {
          const name = request.rawHeaders[index]!
          const lower = name.toLowerCase()
          if (lower === 'host' || lower === 'authorization' || lower === 'cookie' || lower === 'origin') continue
          lines.push(`${name}: ${request.rawHeaders[index + 1]}`)
        }
        lines.push(`Host: 127.0.0.1:${port}`, `Authorization: Bearer ${token}`)
        upstream.write(`${lines.join('\r\n')}\r\n\r\n`)
        if (head.length > 0) upstream.write(head)
        upstream.pipe(socket)
        socket.pipe(upstream)
      })
      upstream.on('error', () => socket.destroy())
      socket.on('close', () => upstream.destroy())
    }, () => socket.destroy())
  })
}

/** Extra hub flags from `STORYBOOK_NITROUI_HUB_ARGS`, for trying its capture options (such as `--encoder hardware`). */
function extraArgs(): string[] {
  return (process.env.STORYBOOK_NITROUI_HUB_ARGS ?? '').split(/\s+/).filter(Boolean)
}
