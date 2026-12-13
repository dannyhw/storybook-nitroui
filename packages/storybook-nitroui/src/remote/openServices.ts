/**
 * Opt-in (`framework.options.openServices`): plugs the device into `storybook dev` as a generic
 * headless runtime (storybook-addon-headless), next to the relay. Agents then drive it with
 * `storybook tools runtime ...` like any other runtime.
 *
 * The device's own channel stays in-process. Open services get a second channel, connected to the
 * dev server's `/storybook-server-channel`, so only service traffic crosses that socket.
 */
import { WebSocket } from 'nitro-networking'
import { Channel, getChannel, setChannel } from 'storybook/internal/channels'
import { FORCE_REMOUNT } from 'storybook/internal/core-events'
import { registerService } from 'storybook/internal/preview-api'
import { connectRuntime, type ConnectedRuntime } from 'storybook-addon-headless/client'
import { createPreviewHandlers } from 'storybook-addon-headless/preview-adapter'
import { createReconnectingTransport, type ResolvedEndpoint, type SocketLike } from 'storybook-addon-headless/transport'
import type { StoryIndex } from 'storybook/internal/types'
import type { StorybookRuntime } from '../device/runtime'
import { deviceInfo, devServerAddress } from './device'
import { API_PATH, runtimeIdFor } from './protocol'

/** `port`: the `storybook dev` port (the relay's). */
export type OpenServicesConfig = { port: number }

/** The browser WebSocket shape the transport expects, over NitroUI's socket. */
function nitroSocket({ url }: ResolvedEndpoint): SocketLike {
  const socket = new WebSocket(url)
  const adapter: SocketLike = {
    onopen: null,
    onmessage: null,
    onerror: null,
    onclose: null,
    send: (data) => {
      socket.send(data).catch(() => {})
    },
    close: () => socket.close(),
  }
  socket.addOnOpenedListener(() => adapter.onopen?.())
  socket.addOnMessageReceivedListener((data) => adapter.onmessage?.({ data }))
  socket.addOnErrorListener((error) => adapter.onerror?.(error))
  socket.addOnClosedListener(() => adapter.onclose?.())
  return adapter
}

function storyIds(index: StoryIndex) {
  return Object.values(index.entries).filter((entry) => entry.type === 'story').map((entry) => entry.id)
}

let started: ConnectedRuntime | undefined

export function startOpenServices(runtime: StorybookRuntime, config: OpenServicesConfig) {
  if (started !== undefined) return started
  const { scheme, host } = devServerAddress()
  const origin = `${scheme === 'wss' ? 'https' : 'http'}://${host}:${config.port}`
  let connected: ConnectedRuntime | undefined
  const transport = createReconnectingTransport({
    // The token changes with every `storybook dev`, so ask for it before each connection.
    resolve: async () => {
      const response = await fetch(`${origin}${API_PATH}/server-channel`)
      if (!response.ok) throw new Error(`${API_PATH}/server-channel answered ${response.status}`)
      const { path, token } = (await response.json()) as { path: string; token: string }
      return `${scheme}://${host}:${config.port}${path}?token=${encodeURIComponent(token)}&page=preview`
    },
    createSocket: nitroSocket,
    // A restarted dev server learns about the device now, not at the next heartbeat.
    onConnect: ({ first }) => {
      if (first) return
      console.log('[storybook-nitroui] open services: reconnected to storybook dev')
      void connected?.announceNow()
    },
  })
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
  // `registerService` binds a service to the channel installed at the time of the call. Install the
  // server channel only for these registrations, so the preview, its hooks and addons keep the
  // device's in-process channel.
  const own = getChannel()
  setChannel(serverChannel)
  try {
    connected = connectRuntime({
      registerService,
      // The relay's device key (`android:emulator-5554`) with the characters runtime ids allow.
      runtimeId: runtimeIdFor(info.key),
      platform: info.platform,
      name: `NitroUI ${info.platform} (${info.label})`,
      stories: storyIds(manager.get().index),
      handlers,
      observe,
      onError: () => {},
    })
  } finally {
    setChannel(own)
  }
  const runtimeConnection = connected
  started = runtimeConnection
  runtimeConnection.ready.catch((error: unknown) => console.warn(`[storybook-nitroui] open services: ${error instanceof Error ? error.message : String(error)}`))

  // Hot reload replaces the index: tell the router which stories the device has now.
  let index = manager.get().index
  manager.subscribe(() => {
    const next = manager.get().index
    if (next === index) return
    index = next
    void runtimeConnection.updateStories(storyIds(next))
  })
  return runtimeConnection
}
