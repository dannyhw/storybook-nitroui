/**
 * Opt-in (`framework.options.openServices`): plugs the device into `storybook dev` as a generic
 * headless runtime (storybook-addon-headless), next to the relay. Agents then drive it with
 * `storybook tools runtime ...` like any other runtime.
 *
 * The device's own channel stays in-process. Open services get a second channel, connected to the
 * dev server's `/storybook-server-channel`, so only service traffic crosses that socket.
 */
import { WebSocket } from 'nitro-networking'
import { Channel, WebsocketTransport, getChannel, setChannel } from 'storybook/internal/channels'
import { FORCE_REMOUNT } from 'storybook/internal/core-events'
import { registerService } from 'storybook/internal/preview-api'
import { connectRuntime, type ConnectedRuntime } from 'storybook-addon-headless/client'
import { createPreviewHandlers } from 'storybook-addon-headless/preview-adapter'
import type { StorybookRuntime } from '../device/runtime'
import { deviceInfo, devServerAddress } from './device'

export type OpenServicesConfig = { port: number; token: string }

type SocketLike = {
  onopen: (() => void) | null
  onmessage: ((event: { data: unknown }) => void) | null
  onerror: ((error: unknown) => void) | null
  onclose: ((event: { code?: number; reason?: string }) => void) | null
  send: (data: string) => void
}

/**
 * The browser WebSocket shape `WebsocketTransport` expects, over NitroUI's socket. It reconnects by
 * itself and never reports a close, because the transport stops for good after one; the runtime's
 * heartbeat announces it again once the server answers.
 */
function reconnectingSocket(url: string): SocketLike {
  let current: WebSocket | undefined
  let open = false
  let retryDelay = 1000
  const adapter: SocketLike = {
    onopen: null,
    onmessage: null,
    onerror: null,
    onclose: null,
    send: (data) => {
      if (open) current?.send(data).catch(() => {})
    },
  }
  let opened = false
  const connect = () => {
    let socket: WebSocket
    try {
      socket = new WebSocket(url)
    } catch {
      return retry()
    }
    current = socket
    let closed = false
    socket.addOnOpenedListener(() => {
      open = true
      retryDelay = 1000
      if (!opened) {
        opened = true
        adapter.onopen?.()
      }
    })
    socket.addOnMessageReceivedListener((data) => adapter.onmessage?.({ data }))
    socket.addOnErrorListener(() => {})
    socket.addOnClosedListener(() => {
      if (closed) return
      closed = true
      open = false
      if (current === socket) current = undefined
      retry()
    })
  }
  const retry = () => {
    const delay = retryDelay
    retryDelay = Math.min(retryDelay * 2, 10_000)
    setTimeout(connect, delay)
  }
  connect()
  return adapter
}

let started: ConnectedRuntime | undefined

export function startOpenServices(runtime: StorybookRuntime, config: OpenServicesConfig) {
  if (started !== undefined) return started
  const { scheme, host } = devServerAddress()
  const url = `${scheme}://${host}:${config.port}/storybook-server-channel?token=${config.token}&page=preview`
  const transport = new WebsocketTransport({ url, page: 'preview', onError: () => {}, createSocket: reconnectingSocket as never })
  // Synchronous like the device's own channel: an async Channel needs `setImmediate`, which NitroUI's Hermes lacks.
  const serverChannel = new Channel({ transports: [transport] })

  const { manager, preview } = runtime
  const current = (preview as unknown as { currentSelection?: { storyId: string } }).currentSelection?.storyId
  // The same calls the native UI and the relay make, so the device's own UI follows the agent.
  const { handlers, observe } = createPreviewHandlers({
    channel: runtime.channel,
    initialStoryId: current ?? null,
    actions: {
      selectStory: (storyId) => manager.selectStory(storyId),
      updateArgs: (storyId, args) => manager.updateArgs(storyId, args),
      updateGlobals: (globals) => manager.updateGlobals(globals),
      remount: (storyId) => runtime.channel.emit(FORCE_REMOUNT, { storyId }),
    },
  })

  const info = deviceInfo()
  const stories = Object.values(manager.get().index.entries).filter((entry) => entry.type === 'story').map((entry) => entry.id)
  // `registerService` binds a service to the channel installed at the time of the call. Install the
  // server channel only for these registrations, so the preview, its hooks and addons keep the
  // device's in-process channel.
  const own = getChannel()
  setChannel(serverChannel)
  try {
    started = connectRuntime({
      registerService,
      // The relay's device key (`android:emulator-5554`) with the characters runtime ids allow.
      runtimeId: info.key.replace(/[^A-Za-z0-9._-]+/g, '-'),
      platform: info.platform,
      name: `NitroUI ${info.platform} (${info.label})`,
      stories,
      handlers,
      observe,
      onError: () => {},
    })
  } finally {
    setChannel(own)
  }
  started.ready.catch((error: unknown) => console.warn(`[storybook-nitroui] open services: ${error instanceof Error ? error.message : String(error)}`))
  return started
}
