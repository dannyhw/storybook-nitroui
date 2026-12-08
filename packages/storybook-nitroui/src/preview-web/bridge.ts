/**
 * The proxy page's link between the web manager (postMessage) and the relay (websocket): channel
 * frames pass through unparsed, and control frames keep a small store the React UI reads.
 *
 * It lives outside React, so the UI can re-render (or the device list change) without touching the
 * connection, and the manager's frames sent while no device is bound wait in an outbox.
 */
import type { DeviceSummary, RelayToProxy, RenderResult } from '../remote/protocol.ts'

declare global {
  interface Window {
    __NITROUI__: {
      token: string
      relayPath: string
      apiPath: string
      hubPath: string
      /** Why live video is off, per platform; a platform without a reason streams. */
      liveVideo: { ios?: string; android?: string }
    }
  }
}

const KEY = 'storybook-channel'

export type BridgeState = {
  open: boolean
  devices: DeviceSummary[]
  bound?: string
  followers: string[]
  /** Last render result per device key (a reload of the app keeps its tile's crop). */
  renders: Record<string, RenderResult>
  /** Devices seen this session by key, so a tile survives its app reloading. */
  known: Record<string, DeviceSummary>
  /** Screenshot of the canvas per device key, for devices without live video. */
  mirrors: Record<string, string>
}

export const storage = {
  get(key: string) {
    try {
      return localStorage.getItem(`storybook-nitroui:${key}`)
    } catch {
      return null
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(`storybook-nitroui:${key}`, value)
    } catch {}
  },
}

export function createBridge() {
  const config = window.__NITROUI__
  let state: BridgeState = { open: false, devices: [], followers: [], renders: {}, known: {}, mirrors: {} }
  const listeners = new Set<() => void>()
  const outbox: string[] = []
  let socket: WebSocket | undefined
  let retry = 500
  let followKeys: string[] = []
  let deviceUi = storage.get('deviceUi') === '1'
  /** Toggled while the socket was closed: sent with `changed` when it opens. */
  let deviceUiChanged = false
  // Devices (by key) shown as live video. Off until turned on in the page, then remembered.
  let streams = readKeys('streams')
  // The story the manager shows; the device follows it after (re)binding. Before the manager has a
  // story it loads this page with id=*, which the device resolves to its current or first story.
  let managerStory = new URLSearchParams(location.search).get('id')

  function update(next: Partial<BridgeState>) {
    state = { ...state, ...next }
    for (const listener of listeners) listener()
  }

  function sendChannel(text: string) {
    if (state.open && state.bound !== undefined) socket?.send(text)
    else outbox.push(text)
  }

  function control(message: unknown) {
    if (state.open) socket?.send(JSON.stringify(message))
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || typeof event.data !== 'string' || !event.data.includes(`"${KEY}"`)) return
    try {
      const { event: channelEvent } = JSON.parse(event.data) as { event?: { type: string; args: { storyId?: string }[] } }
      if (channelEvent?.type === 'setCurrentStory') managerStory = channelEvent.args[0]?.storyId ?? managerStory
    } catch {}
    sendChannel(event.data)
  })

  function onControl(message: RelayToProxy) {
    if (message.nitroui === 'devices') {
      const wasBound = state.bound
      const known = { ...state.known }
      for (const device of message.devices) known[device.key] = device
      update({ devices: message.devices, bound: message.bound, followers: message.followers, known })
      const device = message.devices.find((d) => d.id === message.bound)
      if (device !== undefined && message.bound !== wasBound) {
        storage.set('device', device.key)
        // The manager's story wins, as in web Storybook; then flush what it sent while unbound.
        if (managerStory) socket?.send(JSON.stringify({ key: KEY, event: { type: 'setCurrentStory', args: [{ storyId: managerStory, viewMode: 'story' }], from: 'nitroui-proxy' }, refId: null }))
        for (const text of outbox.splice(0)) socket?.send(text)
      }
    } else if (message.nitroui === 'rendered') {
      const device = state.devices.find((d) => d.id === message.deviceId)
      if (device !== undefined) update({ renders: { ...state.renders, [device.key]: message.result } })
    } else if (message.nitroui === 'mirror') {
      const device = state.devices.find((d) => d.id === message.deviceId)
      if (device !== undefined) update({ mirrors: { ...state.mirrors, [device.key]: message.url } })
    }
  }

  function connect() {
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws'
    const ws = new WebSocket(`${scheme}://${location.host}${config.relayPath}?role=proxy&token=${config.token}`)
    socket = ws
    ws.onopen = () => {
      retry = 500
      update({ open: true })
      control({ nitroui: 'bind', key: storage.get('device') ?? undefined })
      control({ nitroui: 'follow', keys: followKeys })
      // A toggle made while disconnected still counts as a person's change.
      control({ nitroui: 'device-ui', visible: deviceUi, ...(deviceUiChanged ? { changed: true } : {}) })
      deviceUiChanged = false
      control({ nitroui: 'stream', keys: streams })
      // The server mirrors only devices it cannot stream.
      control({ nitroui: 'mirror', enabled: true })
    }
    ws.onmessage = (event) => {
      const data = event.data
      if (typeof data !== 'string') return
      if (data.startsWith('{"nitroui":')) return onControl(JSON.parse(data) as RelayToProxy)
      window.parent.postMessage(data, location.origin)
    }
    ws.onclose = () => {
      update({ open: false, bound: undefined, followers: [] })
      setTimeout(connect, retry)
      retry = Math.min(retry * 2, 5000)
    }
  }

  connect()

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    /** Makes this device the one the manager drives (its Controls, actions and story selection). */
    lead(device: DeviceSummary) {
      storage.set('device', device.key)
      control({ nitroui: 'bind', key: device.key, id: device.id })
    },
    /** Whether the devices show their own Storybook UI, or (default) the story alone. */
    getDeviceUi: () => deviceUi,
    setDeviceUi(visible: boolean) {
      deviceUi = visible
      storage.set('deviceUi', visible ? '1' : '0')
      if (state.open) control({ nitroui: 'device-ui', visible, changed: true })
      else deviceUiChanged = true
      for (const listener of listeners) listener()
    },
    /** Device keys shown as live video; the others show a screenshot after each render. */
    getStreams: () => streams,
    setStream(key: string, on: boolean) {
      if (streams.includes(key) === on) return
      streams = on ? [...streams, key] : streams.filter((k) => k !== key)
      storage.set('streams', JSON.stringify(streams))
      control({ nitroui: 'stream', keys: streams })
      for (const listener of listeners) listener()
    },
    /** Devices that mirror the lead device: they follow its story, args and globals. */
    follow(keys: string[]) {
      followKeys = keys
      control({ nitroui: 'follow', keys })
    },
  }
}

export type Bridge = ReturnType<typeof createBridge>

function readKeys(name: string): string[] {
  try {
    const value = JSON.parse(storage.get(name) ?? '[]') as unknown
    return Array.isArray(value) ? value.filter((key): key is string => typeof key === 'string') : []
  } catch {
    return []
  }
}
