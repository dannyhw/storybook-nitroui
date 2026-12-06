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
 * Storybook server, with the hub's token added here. The hub's token, and its routes that write
 * (install or launch apps, clear data, stop devices, host commands over `exec-ws`), can run commands on
 * this computer, and some reads carry that token or private data (serve-sim's page embeds it; captured
 * traffic, logs). So the proxy serves only pages on this computer that hold the relay's token, and only
 * what a tile needs: the reads below, starting a simulator's capture helper, the video and input
 * websockets, and the simulator's config without the hub's exec token.
 */
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { timingSafeEqual } from 'node:crypto'
import { createWriteStream, mkdirSync, rmSync } from 'node:fs'
import { request as httpRequest, type ClientRequest, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { createRequire } from 'node:module'
import { connect } from 'node:net'
import { join } from 'node:path'
import type { Duplex, Readable } from 'node:stream'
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
    // Every tile's requests would retry a hub that cannot start; they get this error for a few seconds.
    setTimeout(() => {
      if (hub === started) hub = undefined
    }, 5_000).unref()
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
  // Before the hub starts, so a log that cannot be prepared leaves no hub behind.
  const file = process.env.STORYBOOK_NITROUI_HUB_LOG ? join(state, 'hub.log') : undefined
  const output = hubOutput(file)
  const child = spawn(nodeBinary(), ['--import', watchdog, cli, '--host', '127.0.0.1', '--port', String(port), '--require-token', '--transport', 'h264', '--hide-sidebar', '--hide-boot-device', ...extraArgs()], {
    env: { ...process.env, EXPO_DEVICE_HUB_STATE_DIR: state, SERVE_SIM_STATE_DIR: join(state, 'serve-sim'), STORYBOOK_NITROUI_PARENT_PID: String(process.pid) },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  current = child
  output.read(child.stdout)
  output.read(child.stderr)
  // SIGTERM to the hub itself (not its group) lets it stop its capture sessions. If this process is
  // killed instead, the watchdog stops the hub.
  let stopping = false
  const stop = () => {
    stopping = true
    child.kill('SIGTERM')
  }
  process.once('exit', stop)
  let finished = false
  const ended = (reason: string) => {
    if (finished) return
    finished = true
    output.end(`[storybook-nitroui] ${reason}`)
    process.off('exit', stop)
    // A hub that stops on its own shows why: its last output, which is otherwise not kept.
    if (!stopping) logger.warn(`storybook-nitroui: the device hub stopped (${reason}). Its last output:\n${output.recent()}`)
    if (current !== child) return
    current = undefined
    hub = undefined
  }
  // A spawn failure (no `node` on PATH, say) is an 'error' event, often with no 'exit'; unhandled, it
  // would end `storybook dev`. 'close' comes after the hub's output has been read.
  child.once('error', (error) => ended(`hub failed: ${String(error)}`))
  child.once('close', (code, signal) => ended(`hub exited: code ${code}, signal ${signal}`))
  // The hub mints its session token and prints it in its startup link (`?token=`), as T3 reads it.
  const token = await new Promise<string>((resolve, reject) => {
    let printed = ''
    const done = () => {
      clearTimeout(timer)
      child.stdout.off('data', onData)
    }
    const timer = setTimeout(() => {
      done()
      logger.warn(`storybook-nitroui: the device hub did not start within 30 s. Its last output:\n${output.recent()}`)
      stop()
      reject(new Error('The device hub did not start within 30 s'))
    }, 30_000)
    const onData = (data: Buffer | string) => {
      printed += data.toString()
      const match = /[?&]token=([\w-]+)/.exec(printed)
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
      reject(new Error(`The device hub exited with ${code}`))
    })
  })
  logger.info(`storybook-nitroui: live device video from expo-device-hub${file === undefined ? '' : ` (log: ${file})`}`)
  return { port, token, process: child }
}

/**
 * The hub's output, with its token hidden (its startup link has `?token=`): the last lines in memory,
 * shown when the hub stops on its own, and `hub.log` (readable only by this user) when
 * `STORYBOOK_NITROUI_HUB_LOG` is set. Lines are handled whole, so a token split across chunks is hidden too.
 */
function hubOutput(file: string | undefined) {
  const recent: string[] = []
  if (file !== undefined) rmSync(file, { force: true })
  const log = file === undefined ? undefined : createWriteStream(file, { mode: 0o600 })
  // A log that cannot be written is reported, not left as an unhandled 'error' that would end `storybook dev`.
  log?.on('error', (error) => logger.warn(`storybook-nitroui: cannot write the device hub log: ${error.message}`))
  const line = (text: string) => {
    const hidden = text.replace(/([?&]token=)[\w-]+/g, '$1<hidden>')
    recent.push(hidden)
    if (recent.length > 200) recent.shift()
    log?.write(`${hidden}\n`)
  }
  return {
    read(stream: Readable) {
      let rest = ''
      stream.setEncoding('utf8')
      stream.on('data', (chunk: string) => {
        const lines = (rest + chunk).split('\n')
        rest = lines.pop()!
        lines.forEach(line)
      })
      stream.on('end', () => {
        if (rest !== '') line(rest)
        rest = ''
      })
    },
    recent: () => recent.join('\n'),
    end(last: string) {
      line(last)
      log?.end()
    },
  }
}

/** Who may use the hub: the relay's token holders, from this computer. */
export type HubAccess = { token: string; isLocal: (request: IncomingMessage) => boolean }

/** The websockets a tile opens: the simulator helper's (screen config and input) and the emulator's (video and input). */
const SOCKET = /^\/vendor\/(?:serve-sim\/helper\/(?:[^/?]+\/)?ws|serve-emu\/ws)(?:\?|$)/
/**
 * The reads a tile makes (`@expo/hub-client`): the simulator's config, events, app state, app icon, device
 * list and helper streams, and the emulator's config, state and streams. Not serve-sim's page, which embeds the
 * hub's token, nor logs, captured traffic, crashes or devtools.
 */
const READ = new RegExp(
  '^/vendor/(?:' +
    'serve-sim/(?:api(?:/events|/apps/icon)?|appstate|grid/api(?:/devicekit-model)?|helper/[^/?]+/(?:stream-settings|stream\\.mjpeg|stream\\.avcc|camera/status))' +
    '|serve-emu/(?:api(?:/(?:devices|session|foreground|metrics|stream-mode|stream-settings|orientation|fold|accessibility|software-keyboard|location|display-density|font-scale|font-weight|high-text-contrast|network|reduce-motion|uimode|camera|apps/icon))?|stream-settings|stream\\.mjpeg)' +
  ')(?:\\?|$)',
)
/** The one write a tile makes: the iOS client starts the simulator's capture helper when none runs. */
const WRITE = /^\/vendor\/serve-sim\/grid\/api\/start(?:\?|$)/
/** The simulator's config, which carries the hub's exec token; the proxy removes it. */
const SIM_CONFIG = /^\/vendor\/serve-sim\/api(?:\?|$)/
/** The simulator's config events (server-sent), which carry it too. */
const SIM_EVENTS = /^\/vendor\/serve-sim\/api\/events(?:\?|$)/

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

/** Proxies `HUB_PATH/*` HTTP requests to the hub: reads, and starting a simulator's helper. */
export function proxyHubRequest(root: string, access: HubAccess, request: IncomingMessage, response: ServerResponse) {
  const path = access.isLocal(request) ? hubTarget(request.url ?? '', access.token) : undefined
  if (path === undefined) {
    response.writeHead(403, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ error: 'Forbidden' }))
    return
  }
  const write = request.method === 'POST' && WRITE.test(path)
  const read = (request.method === 'GET' || request.method === 'HEAD') && READ.test(path)
  if (!read && !write) {
    logger.debug(`storybook-nitroui: refused hub request ${request.method} ${path}`)
    response.writeHead(403, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ error: 'The preview reaches only the device hub routes a tile uses' }))
    return
  }
  // The client's socket, not the response: a client gone before the hub answers (or during a stream)
  // closes the upstream request too.
  const client = request.socket
  let upstream: ClientRequest | undefined
  let gone = false
  const onGone = () => {
    gone = true
    upstream?.destroy()
  }
  const done = () => client.off('close', onGone)
  client.once('close', onGone)
  startHub(root).then(({ port, token }) => {
    if (gone) return
    const config = SIM_CONFIG.test(path)
    const events = SIM_EVENTS.test(path)
    // The config and its events are rewritten here, so ask for them uncompressed.
    const { host: _host, cookie: _cookie, origin: _origin, referer: _referer, 'accept-encoding': encoding, ...headers } = request.headers
    upstream = httpRequest({ host: '127.0.0.1', port, method: request.method, path, headers: { ...headers, ...(config || events || encoding === undefined ? {} : { 'accept-encoding': encoding }), host: `127.0.0.1:${port}`, authorization: `Bearer ${token}` } }, (reply) => {
      reply.once('end', done)
      if (config && reply.statusCode === 200) return sendConfig(reply, response, token)
      if (events && reply.statusCode === 200) return sendEvents(reply, response, token)
      response.writeHead(reply.statusCode ?? 502, reply.headers)
      reply.pipe(response)
    })
    upstream.on('error', (error) => {
      done()
      // Mid-stream (video, events), the body has started: end the connection rather than append to it.
      if (response.headersSent) return response.destroy()
      response.writeHead(502)
      response.end(String(error))
    })
    if (write) request.pipe(upstream)
    else upstream.end()
  }, (error: unknown) => {
    done()
    response.writeHead(503, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }))
  })
}

/**
 * Sends serve-sim's config without `execToken`: that is the hub's own token, which authorises host
 * commands. Without it the client opens no `exec-ws` (logs, simulator settings), which tiles don't use.
 */
function sendConfig(reply: IncomingMessage, response: ServerResponse, token: string) {
  const chunks: Buffer[] = []
  reply.on('data', (chunk: Buffer) => chunks.push(chunk))
  reply.on('end', () => {
    let body = Buffer.concat(chunks).toString('utf8')
    try {
      const config = JSON.parse(body) as Record<string, unknown> | null
      if (config !== null && typeof config === 'object') body = JSON.stringify(withoutExecToken(config))
    } catch {
      body = 'null'
    }
    if (body.includes(token)) body = 'null'
    response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    response.end(body)
  })
}

/**
 * Streams serve-sim's config events with `execToken` removed from each one. Lines are rewritten whole
 * (an upstream chunk can end mid-line); a line that still holds the hub's token becomes an SSE comment.
 */
function sendEvents(reply: IncomingMessage, response: ServerResponse, token: string) {
  const { 'content-length': _length, 'content-encoding': _encoding, ...headers } = reply.headers
  response.writeHead(200, headers)
  const clean = (line: string) => {
    const data = /^data: ?(.*?)(\r?)$/s.exec(line)
    if (data !== null) {
      try {
        line = `data: ${JSON.stringify(withoutExecToken(JSON.parse(data[1]!)))}${data[2]}`
      } catch {
        // Not JSON: left as it is, unless it holds the token (below).
      }
    }
    return line.includes(token) ? ':' : line
  }
  let rest = ''
  reply.setEncoding('utf8')
  reply.on('data', (chunk: string) => {
    const lines = (rest + chunk).split('\n')
    rest = lines.pop()!
    // A client that stops reading pauses the hub's stream, as a pipe would.
    if (lines.length > 0 && !response.write(`${lines.map(clean).join('\n')}\n`)) {
      reply.pause()
      response.once('drain', () => reply.resume())
    }
  })
  reply.on('end', () => response.end(rest === '' ? undefined : clean(rest)))
}

/** A copy of a config (or an event carrying one) without `execToken` at any depth. */
function withoutExecToken(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutExecToken)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'execToken').map(([key, item]) => [key, withoutExecToken(item)]))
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
    if ((origin !== undefined && !isAllowedOrigin(origin)) || path === undefined || !SOCKET.test(path)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    socket.on('error', () => {})
    startHub(root).then(({ port, token }) => {
      if (socket.destroyed) return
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
