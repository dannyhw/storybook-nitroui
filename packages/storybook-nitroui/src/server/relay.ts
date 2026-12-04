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
import { networkInterfaces } from 'node:os'
import { WebSocketServer, type WebSocket } from 'ws'
import { logger } from 'storybook/internal/node-logger'
import {
  RELAY_PATH,
  isControlFrame,
  type DeviceInfo,
  type DeviceSummary,
  type DeviceToRelay,
  type ProxyToRelay,
  type RelayToDevice,
  type RelayToProxy,
  type RenderResult,
  type RpcMethod,
  type RpcMethods,
} from '../remote/protocol.ts'
import { hostDeviceName } from './host-devices.ts'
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
}

type ProxyConnection = {
  socket: WebSocket
  /** The device key the proxy asked for; it rebinds when that device reconnects. */
  preferredKey?: string
  bound?: string
  mirror: boolean
}

type RenderListener = (device: DeviceInfo, result: RenderResult) => void

export class Relay {
  readonly token = randomBytes(16).toString('hex')
  private readonly devices = new Map<string, DeviceConnection>()
  private readonly proxies = new Set<ProxyConnection>()
  private readonly renderListeners = new Set<RenderListener>()
  private readonly deviceListeners = new Set<() => void>()
  /** Names found by device key, so a reload does not look them up again. */
  private readonly names = new Map<string, string>()
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 * 1024 })
  private rpcId = 0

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
        else this.acceptProxy(ws)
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
      return this.listDevices().find((device) => device.id === found.id) ?? found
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
        const info: DeviceInfo = { ...message.device, id: randomUUID().slice(0, 8), name: this.names.get(message.device.key) }
        const connection: DeviceConnection = { info, socket, connectedAt: Date.now(), named: Promise.resolve(), pending: new Map() }
        device = connection
        if (info.name === undefined) connection.named = this.lookUpName(connection, local)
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
        this.sendProxies(device.info.id, { nitroui: 'rendered', deviceId: device.info.id, result: message.result })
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
      for (const proxy of this.proxies) if (proxy.bound === device.info.id) proxy.bound = undefined
      this.rebindProxies()
      this.devicesChanged()
    })
  }

  /** Names a device in the background; until then it shows as its label. */
  private async lookUpName(device: DeviceConnection, local: boolean) {
    const name = await hostDeviceName(device.info, local).catch(() => undefined)
    if (name === undefined) return
    this.names.set(device.info.key, name)
    if (this.devices.get(device.info.id) !== device) return
    device.info.name = name
    this.devicesChanged()
  }

  private sendDevice(device: DeviceConnection, message: RelayToDevice) {
    device.socket.send(JSON.stringify(message))
  }

  // ---- proxies ----

  private acceptProxy(socket: WebSocket) {
    const proxy: ProxyConnection = { socket, mirror: false }
    this.proxies.add(proxy)
    socket.on('message', (raw, isBinary) => {
      if (isBinary) return
      const data = raw.toString()
      if (!isControlFrame(data)) {
        const device = proxy.bound === undefined ? undefined : this.devices.get(proxy.bound)
        device?.socket.send(data)
        return
      }
      const message = JSON.parse(data) as ProxyToRelay
      if (message.nitroui === 'bind') {
        proxy.preferredKey = message.key
        const device = message.id === undefined ? undefined : this.devices.get(message.id)
        this.bind(proxy, device ?? this.preferredDevice(proxy))
      } else if (message.nitroui === 'mirror') {
        proxy.mirror = message.enabled
      }
    })
    socket.on('close', () => {
      this.proxies.delete(proxy)
      const bound = proxy.bound
      if (bound !== undefined) this.updateAttachment(bound)
    })
    this.sendProxy(proxy, { nitroui: 'devices', devices: this.listDevices(), bound: proxy.bound })
  }

  /** Proxies that should mirror this device. */
  mirroringProxies(deviceId: string) {
    return [...this.proxies].filter((proxy) => proxy.bound === deviceId && proxy.mirror)
  }

  sendToProxies(deviceId: string, message: RelayToProxy) {
    this.sendProxies(deviceId, message)
  }

  private preferredDevice(proxy: ProxyConnection) {
    const devices = [...this.devices.values()].sort((a, b) => b.connectedAt - a.connectedAt)
    return devices.find((device) => device.info.key === proxy.preferredKey) ?? devices[0]
  }

  private bind(proxy: ProxyConnection, device: DeviceConnection | undefined) {
    const previous = proxy.bound
    proxy.bound = device?.info.id
    if (previous !== undefined && previous !== proxy.bound) this.updateAttachment(previous)
    this.sendProxy(proxy, { nitroui: 'devices', devices: this.listDevices(), bound: proxy.bound })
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

  private devicesChanged() {
    for (const proxy of this.proxies) this.sendProxy(proxy, { nitroui: 'devices', devices: this.listDevices(), bound: proxy.bound })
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
}

/** A selector that matches several devices; waiting for another device would not help. */
class AmbiguousDeviceError extends RequestError {}

/** A connection from this computer: a simulator, or a device through `adb reverse`. */
function isLocalAddress(address: string | undefined) {
  if (address === undefined) return false
  const plain = address.replace(/^::ffff:/, '')
  if (plain === '::1' || plain.startsWith('127.')) return true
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
