/**
 * The relay between devices and remotes, inside the `storybook dev` process.
 *
 * - Devices connect with `?role=device`. They stay idle (no channel traffic) until a proxy binds to
 *   them; the relay then sends `attach` and a `snapshot` request.
 * - The proxy `iframe.html` the web manager loads connects with `?role=proxy`, binds to one device,
 *   and the relay forwards channel frames both ways without parsing them.
 * - The MCP tools, the HTTP API and the test runner call RPCs on a device (`rpc()`).
 *
 * TODO: NitroUI's dev server has no route or websocket hook, so the relay lives on Storybook's HTTP
 * server, and Android needs `adb reverse` for the Storybook port as well.
 */
import type { IncomingMessage, Server } from 'node:http'
import type { Duplex } from 'node:stream'
import { randomBytes, randomUUID } from 'node:crypto'
import { isIP } from 'node:net'
import { networkInterfaces } from 'node:os'
import { WebSocketServer, type WebSocket } from 'ws'
import { logger } from 'storybook/internal/node-logger'
import {
  RELAY_PATH,
  isControlFrame,
  type DeviceInfo,
  type DeviceState,
  type DeviceSummary,
  type DeviceToRelay,
  type ProxyToRelay,
  type RelayToDevice,
  type RelayToProxy,
  type RenderResult,
  type RpcMethod,
  type RpcMethods,
} from '../remote/protocol.ts'
import { hostDeviceId, hostDeviceName } from './host-devices.ts'
import type { LiveVideoSupport } from './stream/hub.ts'
import { RequestError } from './requests.ts'

type DeviceConnection = {
  info: DeviceInfo
  socket: WebSocket
  connectedAt: number
  storyId?: string
  lastRender?: RenderResult
  /** Settles once the host has looked up the device's name. */
  named: Promise<void>
  pending: Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }>
  /** The last `presentation` sent, so changes are sent once. */
  presented?: string
}

type ProxyConnection = {
  socket: WebSocket
  /** The device key the proxy asked for; it rebinds when that device reconnects. */
  preferredKey?: string
  bound?: string
  /** Keys of devices that follow the bound one (they get its manager's frames, not the reverse). */
  followKeys: string[]
  /** Followers already synced to the bound device, by id, so a join syncs once. */
  synced: Set<string>
  mirror: boolean
  /** Keys of devices the page asked to show as live video (see `streams`). */
  streamKeys: string[]
  /** The page is on this computer: only such a page may use the device hub. */
  local: boolean
  /** Shows the devices' own Storybook UI rather than the story alone. */
  deviceUi: boolean
}

type RenderListener = (device: DeviceInfo, result: RenderResult) => void
type StreamListener = (deviceId: string, streaming: boolean) => void

export class Relay {
  readonly token = randomBytes(16).toString('hex')
  private readonly devices = new Map<string, DeviceConnection>()
  private readonly proxies = new Set<ProxyConnection>()
  private readonly renderListeners = new Set<RenderListener>()
  private readonly deviceListeners = new Set<() => void>()
  private readonly changeListeners = new Set<() => void>()
  private readonly streamListeners = new Set<StreamListener>()
  /** Names and host IDs found by device key, so a reload does not look them up again. */
  private readonly names = new Map<string, string>()
  private readonly hostIds = new Map<string, string>()
  /**
   * Device UI set by an agent (`set-device-ui`), by device key so it outlasts a reload of the app:
   * true shows the device's own Storybook UI, false the story alone. It wins over the web previews.
   */
  private readonly deviceUiOverrides = new Map<string, boolean>()
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 * 1024 })
  private rpcId = 0
  /** Why live video is off per platform, as the preview page is told; nothing streams until it is set. */
  private liveVideo: LiveVideoSupport = { ios: 'Live video is not set up.', android: 'Live video is not set up.' }

  /** True once the relay serves devices from this process's HTTP server (`storybook dev`). */
  attached = false

  attach(server: Server, isAllowedOrigin: (origin: string) => boolean) {
    this.attached = true
    server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      const url = new URL(request.url ?? '/', 'http://localhost')
      if (url.pathname !== RELAY_PATH) return
      const role = url.searchParams.get('role')
      const { origin } = request.headers
      if (url.searchParams.get('token') !== this.token || (origin !== undefined && !isAllowedOrigin(origin)) || (role !== 'device' && role !== 'proxy')) {
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
        return
      }
      this.wss.handleUpgrade(request, socket, head, (ws) => {
        if (role === 'device') this.acceptDevice(ws, isLocalAddress(request.socket.remoteAddress))
        else this.acceptProxy(ws, isLocalRequest(request))
      })
    })
  }

  close() {
    for (const device of this.devices.values()) device.socket.close()
    for (const proxy of this.proxies) proxy.socket.close()
    this.wss.close()
  }

  // ---- devices ----

  listDevices(): DeviceSummary[] {
    return [...this.devices.values()]
      .sort((a, b) => b.connectedAt - a.connectedAt)
      .map((device) => ({ ...device.info, connectedAt: device.connectedAt, storyId: device.storyId }))
  }

  /** A device by id, key, label, name or label prefix; with no selector, the most recently connected one. */
  findDevice(selector?: string): DeviceSummary {
    const devices = this.listDevices()
    if (devices.length === 0) {
      throw new RequestError('No device is connected to this Storybook. Open the app on one with `nitro-storybook ios --detach --json` or `nitro-storybook android --detach --json`.', 503)
    }
    if (selector === undefined || selector === '') return devices[0]!
    const found = devices.find((device) => device.id === selector || device.key === selector || device.label === selector) ??
      this.findByName(devices, selector) ??
      devices.find((device) => device.label.startsWith(selector) || device.platform === selector)
    if (found === undefined) throw new RequestError(`No connected device matches "${selector}". Connected: ${devices.map((d) => d.key).join(', ')}`, 404)
    return found
  }

  /** The one device with this name; several with it are an error, so a run never picks one at random. */
  private findByName(devices: DeviceSummary[], name: string) {
    const named = devices.filter((device) => device.name === name)
    if (named.length > 1) throw new AmbiguousDeviceError(`${named.length} connected devices are named "${name}". Select one by key: ${named.map((d) => d.key).join(', ')}`)
    return named[0]
  }

  async waitForDevice(selector: string | undefined, timeoutMs: number): Promise<DeviceSummary> {
    const deadline = Date.now() + timeoutMs
    for (;;) {
      let found: DeviceSummary
      try {
        found = this.findDevice(selector)
      } catch (error) {
        if (error instanceof AmbiguousDeviceError || Date.now() > deadline) throw error
        await this.deviceChange(deadline)
        continue
      }
      // Callers print the device, so give the name lookup a moment (devicectl can take seconds).
      const named = this.devices.get(found.id)?.named
      if (named !== undefined) await Promise.race([named, new Promise((resolve) => setTimeout(resolve, 3000))])
      // It may have disconnected meanwhile (a reload): wait for whichever connection matches next.
      const current = this.listDevices().find((device) => device.id === found.id)
      if (current !== undefined) return current
    }
  }

  /** Resolves on the next connect or disconnect, or at the deadline. */
  private deviceChange(deadline: number) {
    return new Promise<void>((resolve) => {
      const timer = setTimeout(done, Math.max(0, deadline - Date.now()) + 10)
      function done() {
        clearTimeout(timer)
        resolve()
      }
      this.deviceListeners.add(done)
    })
  }

  rpc<M extends RpcMethod>(deviceId: string, method: M, params: RpcMethods[M]['params'], timeoutMs = 60_000): Promise<RpcMethods[M]['result']> {
    const device = this.devices.get(deviceId)
    if (device === undefined) return Promise.reject(new Error(`Device ${deviceId} is not connected`))
    const id = ++this.rpcId
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        device.pending.delete(id)
        reject(new Error(`Device ${device.info.label} did not answer ${method} within ${timeoutMs} ms`))
      }, timeoutMs)
      device.pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer })
      this.sendDevice(device, { nitroui: 'rpc', id, method, params })
    })
  }

  getDevice(deviceId: string) {
    return this.devices.get(deviceId)?.info
  }

  /** The device's last render result. */
  getLastRender(deviceId: string) {
    return this.devices.get(deviceId)?.lastRender
  }

  /** Calls `listener` when a proxy starts or stops showing a connected device as live video. */
  onStreamsChanged(listener: StreamListener) {
    this.streamListeners.add(listener)
    return () => this.streamListeners.delete(listener)
  }

  /** What can stream on this computer (`liveVideoSupport`), so a stale choice in a page cannot stop its screenshots. */
  setLiveVideo(support: LiveVideoSupport) {
    this.liveVideo = support
  }

  /** Whether the proxy shows the device as live video: it asked to, and the device can stream to it. */
  private streams(proxy: ProxyConnection, info: DeviceInfo) {
    return proxy.local && info.hostId !== undefined && this.liveVideo[info.platform] === undefined && proxy.streamKeys.includes(info.key)
  }

  /** Calls `listener` whenever a device connects, disconnects or is named. */
  onDevicesChanged(listener: () => void) {
    this.changeListeners.add(listener)
    return () => this.changeListeners.delete(listener)
  }

  onRender(listener: RenderListener) {
    this.renderListeners.add(listener)
    return () => this.renderListeners.delete(listener)
  }

  private acceptDevice(socket: WebSocket, local: boolean) {
    let device: DeviceConnection | undefined
    socket.on('message', (raw, isBinary) => {
      if (isBinary) return
      const data = raw.toString()
      if (!isControlFrame(data)) {
        // A channel frame: forward to every proxy bound to this device, unparsed.
        if (device !== undefined) for (const proxy of this.proxies) if (proxy.bound === device.info.id) proxy.socket.send(data)
        return
      }
      const message = JSON.parse(data) as DeviceToRelay
      if (message.nitroui === 'hello') {
        if (message.token !== this.token) return socket.close()
        const info: DeviceInfo = { ...message.device, id: randomUUID().slice(0, 8), name: this.names.get(message.device.key), hostId: this.hostIds.get(message.device.key) }
        const connection: DeviceConnection = { info, socket, connectedAt: Date.now(), named: Promise.resolve(), pending: new Map() }
        device = connection
        if (info.name === undefined || info.hostId === undefined) connection.named = this.lookUpName(connection, local)
        this.devices.set(info.id, device)
        logger.info(`storybook-nitroui: device connected: ${info.key} (${info.id})`)
        this.sendDevice(device, { nitroui: 'welcome', id: info.id })
        this.rebindProxies()
        this.devicesChanged()
      } else if (device !== undefined && message.nitroui === 'rpc-result') {
        const pending = device.pending.get(message.id)
        if (pending === undefined) return
        device.pending.delete(message.id)
        clearTimeout(pending.timer)
        if (message.error !== undefined) pending.reject(new Error(message.error))
        else pending.resolve(message.result)
      } else if (device !== undefined && message.nitroui === 'rendered') {
        device.storyId = message.result.storyId
        device.lastRender = message.result
        for (const listener of this.renderListeners) listener(device.info, message.result)
        this.sendViewers(device.info.id, { nitroui: 'rendered', deviceId: device.info.id, result: message.result })
        // Followers whose sync failed or waited for the lead's first story get it now.
        for (const proxy of this.proxies) if (proxy.bound === device.info.id) this.syncFollowers(proxy)
      }
    })
    socket.on('close', () => {
      if (device === undefined) return
      this.devices.delete(device.info.id)
      for (const pending of device.pending.values()) {
        clearTimeout(pending.timer)
        pending.reject(new Error(`Device ${device.info.label} disconnected`))
      }
      logger.info(`storybook-nitroui: device disconnected: ${device.info.key}`)
      for (const proxy of this.proxies) {
        proxy.synced.delete(device.info.id)
        // Its followers sync again to whichever device leads next.
        if (proxy.bound === device.info.id) {
          proxy.bound = undefined
          proxy.synced.clear()
        }
      }
      this.rebindProxies()
      this.devicesChanged()
    })
  }

  /** Names a device and finds its simulator or emulator in the background; until then it shows as its label. */
  private async lookUpName(device: DeviceConnection, local: boolean) {
    const [name, hostId] = await Promise.all([
      device.info.name ?? hostDeviceName(device.info, local).catch(() => undefined),
      device.info.hostId ?? hostDeviceId(device.info, local).catch(() => undefined),
    ])
    if (name !== undefined) this.names.set(device.info.key, name)
    if (hostId !== undefined) this.hostIds.set(device.info.key, hostId)
    if (this.devices.get(device.info.id) !== device) return
    device.info.name = name
    device.info.hostId = hostId
    this.devicesChanged()
  }

  private sendDevice(device: DeviceConnection, message: RelayToDevice) {
    device.socket.send(JSON.stringify(message))
  }

  // ---- proxies ----

  private acceptProxy(socket: WebSocket, local: boolean) {
    const proxy: ProxyConnection = { socket, followKeys: [], synced: new Set(), mirror: false, streamKeys: [], local, deviceUi: false }
    this.proxies.add(proxy)
    socket.on('message', (raw, isBinary) => {
      if (isBinary) return
      const data = raw.toString()
      if (!isControlFrame(data)) {
        // The manager's frames go to the bound device and every follower; only the bound one answers.
        const device = proxy.bound === undefined ? undefined : this.devices.get(proxy.bound)
        device?.socket.send(data)
        for (const id of this.followers(proxy)) this.devices.get(id)?.socket.send(data)
        return
      }
      let message: ProxyToRelay
      try {
        message = JSON.parse(data) as ProxyToRelay
      } catch {
        return
      }
      if (message.nitroui === 'bind') {
        proxy.preferredKey = message.key
        const device = message.id === undefined ? undefined : this.devices.get(message.id)
        this.bind(proxy, device ?? this.preferredDevice(proxy))
      } else if (message.nitroui === 'mirror') {
        proxy.mirror = message.enabled
      } else if (message.nitroui === 'follow') {
        proxy.followKeys = keysOf(message.keys)
        this.syncFollowers(proxy)
        this.sendProxy(proxy, this.devicesMessage(proxy))
        this.updatePresentation()
      } else if (message.nitroui === 'device-ui') {
        proxy.deviceUi = message.visible
        this.updatePresentation()
      } else if (message.nitroui === 'stream') {
        const before = [...this.devices.values()].map((device) => this.streams(proxy, device.info))
        proxy.streamKeys = keysOf(message.keys)
        for (const [index, device] of [...this.devices.values()].entries()) {
          const streaming = this.streams(proxy, device.info)
          if (streaming === before[index]) continue
          for (const listener of this.streamListeners) listener(device.info.id, streaming)
        }
      }
    })
    socket.on('close', () => {
      this.proxies.delete(proxy)
      // Stops syncs still running for this preview.
      proxy.synced.clear()
      const bound = proxy.bound
      if (bound !== undefined) this.updateAttachment(bound)
      this.updatePresentation()
    })
    this.sendProxy(proxy, this.devicesMessage(proxy))
  }

  /** Connected devices that follow the proxy's bound device, by id. */
  private followers(proxy: ProxyConnection) {
    if (proxy.bound === undefined || proxy.followKeys.length === 0) return []
    return [...this.devices.values()]
      .filter((device) => device.info.id !== proxy.bound && proxy.followKeys.includes(device.info.key))
      .map((device) => device.info.id)
  }

  /**
   * Brings followers that just joined (or whose leader changed) to the bound device's story, args
   * and globals; after that the manager's frames keep them in step.
   */
  private syncFollowers(proxy: ProxyConnection) {
    const leader = proxy.bound
    const followers = this.followers(proxy)
    for (const id of [...proxy.synced]) if (!followers.includes(id)) proxy.synced.delete(id)
    const joined = followers.filter((id) => !proxy.synced.has(id))
    if (leader === undefined || joined.length === 0) return
    for (const id of joined) {
      proxy.synced.add(id)
      void this.syncFollower(proxy, leader, id)
    }
  }

  /**
   * Renders the leader's story, args and globals on a follower. The manager's frames reach the follower
   * while this runs, so the follower is compared with the leader afterwards and synced again if either
   * moved on (up to three times). A sync that fails, or finds no story on the leader yet, is retried on
   * the leader's next render.
   */
  private async syncFollower(proxy: ProxyConnection, leader: string, id: string) {
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const state = await this.rpc(leader, 'state', {}, 10_000)
        if (proxy.bound !== leader || !proxy.synced.has(id)) return
        // No story on the leader yet: retried on its first render.
        if (state.storyId === undefined) {
          proxy.synced.delete(id)
          return
        }
        await this.rpc(id, 'render', { storyId: state.storyId, args: state.args, resetArgs: true, globals: state.globals }, 30_000)
        const [now, follower] = await Promise.all([this.rpc(leader, 'state', {}, 10_000), this.rpc(id, 'state', {}, 10_000)])
        if (sameState(now, follower)) return
      }
    } catch (error: unknown) {
      logger.debug(`storybook-nitroui: follower sync failed: ${String(error)}`)
    }
    proxy.synced.delete(id)
  }

  private devicesMessage(proxy: ProxyConnection): RelayToProxy {
    return { nitroui: 'devices', devices: this.listDevices(), bound: proxy.bound, followers: this.followers(proxy) }
  }

  /** Proxies that show this device (bound or following) without live video, and want its screenshot mirror. */
  mirroringProxies(deviceId: string) {
    const info = this.devices.get(deviceId)?.info
    return [...this.proxies].filter((proxy) => proxy.mirror && (info === undefined || !this.streams(proxy, info)) && (proxy.bound === deviceId || this.followers(proxy).includes(deviceId)))
  }

  /** Sends to every proxy that shows this device, bound or following. */
  sendToProxies(deviceId: string, message: RelayToProxy) {
    this.sendViewers(deviceId, message)
  }

  private preferredDevice(proxy: ProxyConnection) {
    const devices = [...this.devices.values()].sort((a, b) => b.connectedAt - a.connectedAt)
    return devices.find((device) => device.info.key === proxy.preferredKey) ?? devices[0]
  }

  private bind(proxy: ProxyConnection, device: DeviceConnection | undefined) {
    const previous = proxy.bound
    proxy.bound = device?.info.id
    if (previous !== undefined && previous !== proxy.bound) {
      this.updateAttachment(previous)
      // A new leader: every follower syncs to it again.
      proxy.synced.clear()
    }
    this.syncFollowers(proxy)
    this.sendProxy(proxy, this.devicesMessage(proxy))
    this.updatePresentation()
    if (device === undefined || previous === proxy.bound) return
    this.updateAttachment(device.info.id)
    // A manager that just bound needs the device's globals and current story.
    this.sendDevice(device, { nitroui: 'snapshot' })
  }

  /** Keeps unbound proxies bound to a device, preferring the one each asked for. */
  private rebindProxies() {
    for (const proxy of this.proxies) {
      const preferred = this.preferredDevice(proxy)
      const current = proxy.bound === undefined ? undefined : this.devices.get(proxy.bound)
      if (current === undefined || (preferred !== undefined && preferred !== current && preferred.info.key === proxy.preferredKey && current.info.key !== proxy.preferredKey)) {
        this.bind(proxy, preferred)
      }
    }
  }

  /** Attaches a device while at least one proxy is bound to it, so it is idle otherwise. */
  private updateAttachment(deviceId: string) {
    const device = this.devices.get(deviceId)
    if (device === undefined) return
    const bound = [...this.proxies].some((proxy) => proxy.bound === deviceId)
    this.sendDevice(device, { nitroui: bound ? 'attach' : 'detach' })
  }

  /**
   * Whether the device shows the story alone (`presented`) and why: an agent's `set-device-ui`
   * (`override`, the device UI shown when true), else the web previews that show it.
   */
  presentation(deviceId: string): { presented: boolean; override?: boolean; previews: number } {
    const device = this.devices.get(deviceId)
    if (device === undefined) throw new RequestError(`Device ${deviceId} is not connected`, 404)
    const viewers = [...this.proxies].filter((proxy) => proxy.bound === deviceId || this.followers(proxy).includes(deviceId))
    const override = this.deviceUiOverrides.get(device.info.key)
    const presented = override !== undefined ? !override : viewers.length > 0 && viewers.every((proxy) => !proxy.deviceUi)
    return { presented, ...(override === undefined ? {} : { override }), previews: viewers.length }
  }

  /** Sets (or with undefined, clears) the agent's device UI choice for a device, and tells the device. */
  setDeviceUi(deviceId: string, visible: boolean | undefined) {
    const device = this.devices.get(deviceId)
    if (device === undefined) throw new RequestError(`Device ${deviceId} is not connected`, 404)
    if (visible === undefined) this.deviceUiOverrides.delete(device.info.key)
    else this.deviceUiOverrides.set(device.info.key, visible)
    this.updatePresentation()
    return this.presentation(deviceId)
  }

  /**
   * Tells each device whether to show the story alone: as an agent set it with `set-device-ui`, else
   * when a preview shows it (bound or following) and wants the story alone. A device no preview shows
   * keeps its own UI.
   */
  private updatePresentation() {
    for (const device of this.devices.values()) {
      const { presented, override } = this.presentation(device.info.id)
      const message: RelayToDevice = { nitroui: 'presentation', presented, ...(override === true ? { showUi: true as const } : {}) }
      const sent = JSON.stringify(message)
      if (device.presented === sent) continue
      device.presented = sent
      this.sendDevice(device, message)
    }
  }

  private devicesChanged() {
    for (const proxy of this.proxies) {
      this.syncFollowers(proxy)
      this.sendProxy(proxy, this.devicesMessage(proxy))
    }
    this.updatePresentation()
    for (const listener of this.changeListeners) listener()
    const listeners = [...this.deviceListeners]
    this.deviceListeners.clear()
    for (const listener of listeners) listener()
  }

  private sendProxy(proxy: ProxyConnection, message: RelayToProxy) {
    if (proxy.socket.readyState === proxy.socket.OPEN) proxy.socket.send(JSON.stringify(message))
  }

  private sendProxies(deviceId: string, message: RelayToProxy) {
    for (const proxy of this.proxies) if (proxy.bound === deviceId) this.sendProxy(proxy, message)
  }

  /** Proxies that show this device, bound or following. */
  private sendViewers(deviceId: string, message: RelayToProxy) {
    for (const proxy of this.proxies) if (proxy.bound === deviceId || this.followers(proxy).includes(deviceId)) this.sendProxy(proxy, message)
  }
}

/** Device keys from a page's message; anything else is dropped, so a bad frame cannot break the relay. */
function keysOf(keys: unknown): string[] {
  return Array.isArray(keys) ? keys.filter((key): key is string => typeof key === 'string') : []
}

/** Same story, args and globals; key order does not matter. */
function sameState(a: DeviceState, b: DeviceState) {
  return a.storyId === b.storyId && stable(a.args) === stable(b.args) && stable(a.globals) === stable(b.globals)
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value !== null && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable((value as Record<string, unknown>)[key])}`).join(',')}}`
  return JSON.stringify(value) ?? 'undefined'
}

/** A selector that matches several devices; waiting for another device would not help. */
class AmbiguousDeviceError extends RequestError {}

/** A connection from this computer: a simulator, or a device through `adb reverse`. */
/** `localhost` or one of this computer's addresses, as a page's URL names it. */
function isLocalHostname(hostname: string) {
  return hostname === 'localhost' || isLocalAddress(hostname)
}

function urlHostname(url: string) {
  try {
    return new URL(url).hostname.replace(/^\[|\]$/g, '')
  } catch {
    return ''
  }
}

/**
 * A request from a page on this computer: it comes from one of its addresses, and the page was loaded
 * from one of them too. A tunnel or reverse proxy on this computer connects locally but carries its own
 * hostname (and so does a DNS-rebinding page), so it is not local, unless it rewrites `Host` to
 * `localhost` and sends no `Origin`.
 */
export function isLocalRequest(request: IncomingMessage) {
  if (!isLocalAddress(request.socket.remoteAddress)) return false
  const { host, origin } = request.headers
  return host !== undefined && isLocalHostname(urlHostname(`http://${host}`)) && (origin === undefined || isLocalHostname(urlHostname(origin)))
}

export function isLocalAddress(address: string | undefined) {
  if (address === undefined) return false
  const plain = address.replace(/^::ffff:/, '')
  if (plain === '::1' || (isIP(plain) === 4 && plain.startsWith('127.'))) return true
  return Object.values(networkInterfaces()).flat().some((entry) => entry?.address === plain)
}

let relay: Relay | undefined

export function getRelay() {
  relay ??= new Relay()
  return relay
}

/** The relay when this process is the `storybook dev` that devices connect to, else undefined. */
export function attachedRelay() {
  return relay?.attached === true ? relay : undefined
}
