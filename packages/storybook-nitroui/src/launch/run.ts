/**
 * `nitro-storybook ios|android`: one command from nothing to Storybook on a device.
 *
 * Picks a device (booting one if needed), starts `storybook dev` or reuses this project's running
 * one, builds and installs the app when native code changed, forwards ports on Android, launches
 * the app pointed at the Storybook dev server, and waits until the device has connected.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { styleText } from 'node:util'
import type { StoryIndex } from 'storybook/internal/types'
import { ENV } from '../frameworkOptions.ts'
import { API_PATH, MCP_PATH } from '../remote/protocol.ts'
import { RequestError, resolveStoryId } from '../server/requests.ts'
import { launchApp, portsReversed, prepareApp, reversePorts } from './app.ts'
import { bootEmulator, bootSimulator, chooseDevice, deviceKey, listDevices, needsNetwork, type Device, type Platform } from './devices.ts'
import { CommandError, sleep, which } from './exec.ts'
import { deviceHost, freePort, isLoopback, storybookUrl } from './net.ts'
import { isAlive, readMemory, runningServers, stateDirectory, writeMemory, type ServerState } from './state.ts'

export type Output = {
  json: boolean
  /** A progress line (human) or nothing (JSON). */
  log: (message: string) => void
  /** A machine-readable event (JSON) or nothing (human). */
  event: (name: string, data: Record<string, unknown>) => void
}

export function output(json: boolean): Output {
  return {
    json,
    log: (message) => {
      if (json) process.stderr.write(`nitro-storybook: ${message}\n`)
      // styleText colours only a terminal, and follows NO_COLOR, FORCE_COLOR and TERM=dumb.
      else console.log(`${styleText('magenta', 'nitro-storybook', { stream: process.stdout })} ${message}`)
    },
    event: (name, data) => {
      if (json) process.stdout.write(`${JSON.stringify({ event: name, ...data })}\n`)
    },
  }
}

export type RunOptions = {
  platform: Platform
  root: string
  configDir: string
  device?: string
  /** Storybook (web) port. */
  port?: number
  devicePort?: number
  host?: string
  url?: string
  story?: string
  rebuild: boolean
  skipBuild: boolean
  verbose: boolean
  team?: string
  fresh: boolean
  detach: boolean
  open: boolean
  timeoutMs: number
  storybookArgs: string[]
}

type Info = { version: string; root?: string; pid?: number; storybookPort: number; devServerPort: number; devServerHost?: string; listenHost?: string }

export async function run(options: RunOptions, out: Output): Promise<number> {
  const { root, platform } = options
  if (!existsSync(join(root, 'app.json'))) throw new CommandError(`${root} is not a NitroUI app (no app.json)`, 'Run from the app directory, or pass --project <dir>.')
  if (!existsSync(options.configDir)) throw new CommandError(`No Storybook config at ${options.configDir}`, 'Run `nitro-storybook init` first, or pass --config-dir.')

  // 1. The device decides the host: a phone on Wi-Fi needs this computer's network address.
  const memory = readMemory<Record<string, string>>(root, 'last-device', {})
  const choice = await chooseDevice(platform, options.device, memory[platform])
  let device = choice.device
  out.log(`Device: ${describe(device)} (${choice.reason})`)
  out.event('device', { platform, id: device.id, name: device.name, kind: device.kind, reason: choice.reason })
  if (choice.boot) {
    device = device.kind === 'avd' ? await bootEmulator(device, out.log) : (await bootSimulator(device, out.log), device)
    out.event('booted', { id: device.id, name: device.name })
  }
  const network = needsNetwork(device)

  // 2. Storybook (reused or started) and the app build run at the same time.
  const storybook = connectStorybook(options, network, out)
  // A wrong --story fails as soon as Storybook answers, not after the build, and before the app is
  // stopped, so the device stays as it was.
  const storyCheck = storybook.then((server) => options.story === undefined ? undefined : resolveStory(server.url, options.story))
  const app = prepareApp({ root, device, rebuild: options.rebuild, skipBuild: options.skipBuild, team: options.team, json: out.json, verbose: options.verbose, log: out.log, event: out.event, beforeStop: options.story === undefined ? undefined : storyCheck })
  const [server, built, story] = await Promise.all([storybook, app, storyCheck]).catch(async (error: unknown) => {
    // Don't leave a Storybook we started running when the build failed.
    const started = await storybook.catch(() => undefined)
    started?.child?.kill('SIGTERM')
    throw error
  })
  if (built.built) out.event('built', { id: built.id, durationMs: built.buildMs })
  else if (!options.skipBuild) out.log('App is up to date (no native changes)')
  if (built.installed) out.event('installed', { id: built.id, device: device.id })

  if (story !== undefined && story !== options.story) out.log(`Story: ${story}`)

  // 3. Point the app at the dev server and launch it.
  const host = deviceHost(options.host ?? server.info.devServerHost, network)
  if (network && isLoopback(host)) throw new CommandError(`${device.name} cannot reach this computer at ${host}`, 'Use --host lan (or this computer\'s address) for a phone on Wi-Fi.')
  const ports = [server.info.devServerPort, server.info.storybookPort]
  if (device.platform === 'android' && isLoopback(host)) await reversePorts(device, ports)
  const serverURL = `http://${host}:${server.info.devServerPort}/device/${encodeURIComponent(device.id)}`
  const key = deviceKey(device)
  const api = (path: string) => `${server.url}${API_PATH}${path}`
  // A connection from before the relaunch can linger for a moment; wait for a new one.
  const before = new Set((await connectedDevices(api)).filter((item) => item.key === key).map((item) => item.id))
  out.log(`Launching ${built.id} on ${device.name}`)
  await launchApp(device, built.id, serverURL)
  out.event('launched', { id: built.id, device: device.id, serverURL })
  writeMemory(root, 'last-device', { ...memory, [platform]: device.id })

  // 4. Wait for the device to connect to the relay, then open the story if asked.
  const deadline = Date.now() + options.timeoutMs
  let connected = false
  while (!connected && Date.now() < deadline) {
    connected = (await connectedDevices(api)).some((item) => item.key === key && !before.has(item.id))
    if (!connected) await sleep(300)
  }
  if (!connected) {
    throw new CommandError(`${device.name} did not connect within ${Math.round(options.timeoutMs / 1000)} s`, network ? 'Check that the phone is on the same network as this computer, and allow Local Network access for the app.' : 'Look at the app on the device for an error.')
  }
  out.event('connected', { device: key })
  if (story !== undefined) {
    const response = await fetch(api('/render'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ device: key, storyId: story }) })
    if (!response.ok) out.log(`Could not open ${story}: ${await response.text()}`)
    else out.event('story', { id: story })
  }
  if (options.open) Bun.spawn(['open', server.url], { stdout: 'ignore', stderr: 'ignore' })

  const owned = server.child !== undefined && !options.detach
  out.event('ready', {
    device: key,
    name: device.name,
    storybookUrl: server.url,
    mcpUrl: `${server.url}${MCP_PATH}`,
    serverURL,
    reused: server.reused,
    pid: server.info.pid,
    stop: owned ? 'Ctrl+C' : 'nitro-storybook stop',
  })
  out.log(`Ready: ${device.name} is running Storybook. Web: ${server.url}${owned ? '  (Ctrl+C stops)' : server.reused ? '  (reused the running Storybook)' : '  (`nitro-storybook stop` stops it)'}`)
  if (!owned) return 0

  // 5. Stay attached to the Storybook we started; keep Android's port forwarding alive.
  const child = server.child!
  const watchdog = device.platform === 'android' && isLoopback(host)
    ? setInterval(() => {
      portsReversed(device, ports).then((ok) => ok ? undefined : reversePorts(device, ports).then(() => out.log(`Restored adb reverse on ${device.name}`)), () => {})
    }, 5000)
    : undefined
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => child.kill(signal))
  const code = await new Promise<number>((done) => child.once('exit', (exitCode) => done(exitCode ?? 0)))
  if (watchdog !== undefined) clearInterval(watchdog)
  return code
}

function describe(device: Device) {
  const kind = device.kind === 'avd' ? 'emulator, not running' : device.kind
  return `${device.name} (${[kind, device.runtime, device.kind === 'phone' && device.platform === 'ios' ? device.transport : undefined].filter(Boolean).join(', ')})`
}

// ---------------------------------------------------------------- Storybook

type Server = { url: string; info: Info; child?: ChildProcess; reused: boolean }

/** The story id for `--story`, resolved as the MCP tools and the HTTP API resolve it. */
async function resolveStory(url: string, wanted: string) {
  const response = await fetch(`${url}/index.json`)
  if (!response.ok) {
    // A story file that fails to index breaks the whole index; an exact id can still open.
    if (wanted.includes('--')) return wanted.trim().toLowerCase()
    throw new CommandError(`Storybook answered ${response.status} for its story index, so --story ${wanted} can't be resolved`, 'Fix the story file Storybook reports, or pass an exact story id (component--story).')
  }
  try {
    return resolveStoryId(await response.json() as StoryIndex, wanted, '`npx storybook tools nitroui list-stories` lists them all')
  } catch (error) {
    if (error instanceof RequestError) throw new CommandError(error.message)
    throw error
  }
}

async function connectedDevices(api: (path: string) => string): Promise<{ id: string; key: string }[]> {
  try {
    const response = await fetch(api('/devices'), { signal: AbortSignal.timeout(2000) })
    return response.ok ? ((await response.json()) as { devices: { id: string; key: string }[] }).devices : []
  } catch {
    return []
  }
}

async function fetchInfo(url: string): Promise<Info | undefined> {
  try {
    const response = await fetch(`${url}${API_PATH}/info`, { signal: AbortSignal.timeout(2000) })
    return response.ok ? await response.json() as Info : undefined
  } catch {
    return undefined
  }
}

async function connectStorybook(options: RunOptions, network: boolean, out: Output): Promise<Server> {
  if (options.url !== undefined) {
    const url = options.url.replace(/\/$/, '')
    const info = await fetchInfo(url)
    if (info === undefined) throw new CommandError(`No storybook-nitroui Storybook answers at ${url}`)
    out.event('storybook', { url, reused: true, devServerPort: info.devServerPort })
    return { url, info, reused: true }
  }
  if (!options.fresh) {
    for (const state of runningServers(options.root)) {
      if (options.port !== undefined && state.storybookPort !== options.port) continue
      if (options.devicePort !== undefined && state.devServerPort !== options.devicePort) continue
      if (network && !listensOnNetwork(state)) {
        out.log(`The running Storybook on port ${state.storybookPort} only listens on localhost; starting another for the phone`)
        continue
      }
      const url = storybookUrl(state.storybookPort)
      const info = await fetchInfo(url)
      if (info === undefined) continue
      out.log(`Using the running Storybook at ${url} (pid ${state.pid})`)
      out.event('storybook', { url, reused: true, pid: state.pid, devServerPort: info.devServerPort })
      return { url, info, reused: true }
    }
  }
  return await startStorybook(options, network, out)
}

const listensOnNetwork = (state: ServerState) => state.listenHost !== undefined && !isLoopback(state.listenHost)

async function startStorybook(options: RunOptions, network: boolean, out: Output): Promise<Server> {
  const node = which('node')
  if (node === undefined) throw new CommandError('Node.js not found', 'Storybook runs on Node; install it (22 or newer) and put it on PATH.')
  const require = createRequire(join(options.root, 'package.json'))
  let manifestPath: string
  try {
    manifestPath = require.resolve('storybook/package.json')
  } catch {
    throw new CommandError('The storybook package is not installed in this app', 'Run `nitro-storybook init` to install them.')
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { bin: string | Record<string, string> }
  const bin = join(dirname(manifestPath), typeof manifest.bin === 'string' ? manifest.bin : manifest.bin.storybook ?? Object.values(manifest.bin)[0]!)

  const port = options.port ?? await freePort(6006, options.devicePort === undefined ? [] : [options.devicePort])
  const listenHost = network || (options.host !== undefined && !isLoopback(options.host)) ? '0.0.0.0' : undefined
  // --no-version-updates: the Storybook version is pinned to this package's peer dependency, so the
  // "new version available, run storybook upgrade" message would suggest an upgrade that breaks it.
  // Detached, Storybook writes to a log file. Core's ready box colours each border character with
  // 24-bit escapes whether or not the output is a terminal (and ignores NO_COLOR), so a preload strips
  // escape codes from what the log receives.
  const preload = options.detach ? ['--import', new URL('./plain-output.mjs', import.meta.url).href] : []
  const args = [...preload, bin, 'dev', '--ci', '--no-version-updates', '--exact-port', '--port', String(port), '--config-dir', options.configDir, ...(listenHost === undefined ? [] : ['--host', listenHost]), ...options.storybookArgs]
  const env: Record<string, string | undefined> = { ...process.env, [ENV.host]: options.host, [ENV.port]: options.devicePort?.toString(), [ENV.launcher]: '1' }

  let log: string | undefined
  let stdio: ('ignore' | 'inherit' | number)[]
  if (options.detach) {
    mkdirSync(stateDirectory(options.root), { recursive: true })
    log = join(stateDirectory(options.root), `storybook-${port}.log`)
    const fd = openSync(log, 'w')
    stdio = ['ignore', fd, fd]
  } else {
    // JSON mode keeps stdout for events.
    stdio = out.json ? ['ignore', 2, 2] : ['ignore', 'inherit', 'inherit']
  }
  out.log(`Starting Storybook on ${storybookUrl(port)}${listenHost === undefined ? '' : ' (also on the network)'}`)
  const child = spawn(node, args, { cwd: options.root, env, stdio, detached: options.detach })
  if (options.detach) {
    child.unref()
    if (typeof stdio[1] === 'number') closeSync(stdio[1])
  }

  const url = storybookUrl(port)
  const deadline = Date.now() + options.timeoutMs
  let exited: number | null = null
  child.once('exit', (code) => { exited = code ?? 1 })
  while (Date.now() < deadline) {
    if (exited !== null) {
      const tail = log === undefined ? '' : `\n${readFileSync(log, 'utf8').split('\n').slice(-20).join('\n')}`
      throw new CommandError(`storybook dev exited with ${exited}${tail}`, 'The Storybook output above says why.')
    }
    const info = await fetchInfo(url)
    if (info !== undefined && await devServerAnswers(info.devServerPort)) {
      out.event('storybook', { url, reused: false, pid: child.pid, devServerPort: info.devServerPort, log, detached: options.detach })
      return { url, info: { ...info, pid: info.pid ?? child.pid }, child, reused: false }
    }
    await sleep(500)
  }
  child.kill('SIGTERM')
  throw new CommandError(`Storybook did not start within ${Math.round(options.timeoutMs / 1000)} s`)
}

async function devServerAnswers(port: number) {
  try {
    await fetch(`http://localhost:${port}/`, { signal: AbortSignal.timeout(1000) })
    return true
  } catch {
    return false
  }
}

// ---------------------------------------------------------------- devices, status, stop

export async function devicesCommand(platform: Platform | undefined, out: Output) {
  const devices = await listDevices(platform)
  if (out.json) {
    out.event('devices', { devices })
    return 0
  }
  if (devices.length === 0) {
    out.log('No devices found')
    return 0
  }
  const rows = devices.map((device) => [device.platform, device.kind === 'avd' ? 'emulator' : device.kind, device.problem !== undefined ? 'unusable' : device.running ? 'running' : 'off', device.name, device.id, device.runtime ?? '', device.problem ?? ''])
  const widths = rows[0]!.map((_, column) => Math.max(...rows.map((row) => row[column]!.length)))
  for (const row of rows) console.log(row.map((cell, column) => cell.padEnd(widths[column]!)).join('  ').trimEnd())
  console.log('\nPass a name or id to --device, e.g. nitro-storybook ios --device "iPhone 17".')
  return 0
}

export async function statusCommand(root: string, out: Output) {
  const servers = await Promise.all(runningServers(root).map(async (state) => {
    const url = storybookUrl(state.storybookPort)
    const response = await fetch(`${url}${API_PATH}/devices`, { signal: AbortSignal.timeout(2000) }).catch(() => undefined)
    const devices = response?.ok ? ((await response.json()) as { devices: { key: string; label: string }[] }).devices : []
    return { ...state, url, mcp: `${url}${MCP_PATH}`, devices: devices.map((device) => device.key) }
  }))
  if (out.json) {
    out.event('status', { servers })
    return 0
  }
  if (servers.length === 0) console.log('No Storybook running for this project.')
  for (const server of servers) {
    console.log(`${server.url}  pid ${server.pid}  device server :${server.devServerPort}  devices: ${server.devices.join(', ') || 'none'}`)
    console.log(`  MCP: ${server.mcp}`)
  }
  return 0
}

export async function stopCommand(root: string, port: number | undefined, out: Output) {
  const servers = runningServers(root).filter((state) => port === undefined || state.storybookPort === port)
  for (const server of servers) {
    for (const pid of [server.pid, server.devServerPid]) {
      if (pid === undefined) continue
      try {
        process.kill(pid, 'SIGTERM')
      } catch {
        // Already gone.
      }
    }
  }
  const deadline = Date.now() + 10_000
  while (servers.some((server) => isAlive(server.pid)) && Date.now() < deadline) await sleep(200)
  for (const server of servers) if (isAlive(server.pid)) process.kill(server.pid, 'SIGKILL')
  out.event('stopped', { servers: servers.map((server) => ({ url: storybookUrl(server.storybookPort), pid: server.pid })) })
  out.log(servers.length === 0 ? 'No Storybook running for this project' : `Stopped ${servers.map((server) => storybookUrl(server.storybookPort)).join(', ')}`)
  return 0
}

export const projectRoot = (project: string | undefined) => resolve(project ?? process.cwd())
