/**
 * Messages between the device, the relay in the `storybook dev` process, and the proxy
 * `iframe.html` the web manager loads.
 *
 * Two kinds of text frames share each socket:
 * - Storybook channel frames: telejson of `{ key: 'storybook-channel', event, refId }`, the same
 *   string `PostMessageTransport` posts between the web manager and its preview. The relay and the
 *   proxy forward them unparsed.
 * - Control frames: JSON objects whose first key is `nitroui`.
 */

/** Path of the relay websocket on the Storybook dev server. `?role=device|proxy`. */
export const RELAY_PATH = '/storybook-nitroui/relay'
/** Path of the MCP endpoint on the Storybook dev server. */
export const MCP_PATH = '/storybook-nitroui/mcp'
/** HTTP API used by the `nitro-storybook test` CLI. */
export const API_PATH = '/storybook-nitroui/api'
/** The longest render timeout a caller may ask for; a render that takes longer has hung. */
export const MAX_RENDER_TIMEOUT_MS = 120_000
/** The longest `wait-for-device` timeout: the most `setTimeout` takes (about 24.8 days). */
export const MAX_WAIT_FOR_DEVICE_MS = 2_147_483_647

export const CHANNEL_KEY = 'storybook-channel'
/** Custom channel event the device emits once a story has committed and laid out natively. */
export const STORY_RENDERED_NATIVELY = 'storybook-nitroui/story-rendered-natively'

export type Frame = { x: number; y: number; width: number; height: number }

export type DeviceInfo = {
  /** Unique per connection of a JS runtime. */
  id: string
  /** Stable across reloads of the same app: `<platform>:<label>`. Proxies remember this. */
  key: string
  platform: 'ios' | 'android'
  /**
   * From the server URL path `/device/<label>` (the test runner passes the simulator UDID or adb
   * serial), else `<platform>-<id>` with a random id kept in the app's MMKV storage.
   */
  label: string
  /**
   * The device's name for people ("iPhone 18 Pro", an AVD name or a phone model), looked up on the
   * host when it connects. Unset until then, or when the host cannot tell which device it is.
   */
  name?: string
  /**
   * The simulator or emulator on this computer that runs the app, as `ios:<udid>` or
   * `android:<adb serial>`, looked up on the host like `name`. Live video streams are keyed by it,
   * so a reload of the app (a new connection and `id`) keeps the same stream.
   */
  hostId?: string
  serverURL: string
}

/** How people see a device: `iPhone 18 Pro · iOS`, or its label when it has no name. */
export function deviceTitle(device: Pick<DeviceInfo, 'platform' | 'label' | 'name'>) {
  return `${device.name ?? device.label} · ${device.platform === 'ios' ? 'iOS' : 'Android'}`
}

/** The result of rendering a story on the device, once it has settled. */
export type RenderResult = {
  storyId: string
  status: 'rendered' | 'errored' | 'missing' | 'timeout'
  /** Render errors, exceptions thrown while rendering, and uncaught errors during the render. */
  errors: { message: string; stack?: string }[]
  /** Non-fatal problems, such as a play function the device skipped. They never fail a call. */
  warnings?: string[]
  /**
   * Args and globals of the request that were not applied, and why: an unknown name, an action, a value
   * outside the options or of the wrong type. The rest of the request was applied. Fails the call.
   */
  rejected?: string[]
  durationMs: number
  /** Story canvas in window points, after the native layout pass. */
  frame?: Frame
  /** Window size in points; with a screenshot's pixel size it gives the display scale. */
  window?: { width: number; height: number }
  /** False when the canvas view is not attached (for example a custom manager is not showing it). */
  canvasVisible: boolean
}


/** An arg or global as agents see it: its type, the values it takes, and whether it is an action. */
export type CompactType = { type?: string; options?: unknown[]; action?: true; description?: string }

export type ActionRecord = { seq: number; time: number; storyId?: string; name: string; args: unknown[] }

export type DeviceState = {
  storyId?: string
  args?: Record<string, unknown>
  globals: Record<string, unknown>
  canvasStatus: string
  lastRender?: RenderResult
  frame?: Frame
  /** The story's args once it is prepared, as the Controls panel shows them. */
  argTypes?: Record<string, CompactType>
  /** Every global the preview accepts. */
  globalTypes?: Record<string, CompactType>
  /** Saved values the device ignores, such as a colorScheme outside its options. */
  warnings?: string[]
  /** Added by the server: whether the device shows its own Storybook UI, and why. */
  deviceUi?: DeviceUiState
}

/**
 * Whether the app shows its own Storybook UI (sidebar, bar, sheets) or the story alone. `override` is
 * what an agent set with `set-device-ui`; without it the web previews showing the device decide
 * (`previews` of them): the story alone while each has Device UI off, else the device's own UI.
 */
export type DeviceUiState = { visible: boolean; override?: boolean; previews: number }

export type RenderParams = {
  storyId?: string
  args?: Record<string, unknown>
  /** Reset the story's args to their initial values before applying `args`. */
  resetArgs?: boolean
  globals?: Record<string, unknown>
  /** Re-render even if the story is already selected (remount). */
  remount?: boolean
  timeoutMs?: number
}

export type RpcMethods = {
  state: { params: Record<string, never>; result: DeviceState }
  render: { params: RenderParams; result: RenderResult }
  actions: { params: { since?: number; clear?: boolean }; result: { actions: ActionRecord[]; last: number } }
}
export type RpcMethod = keyof RpcMethods

export type DeviceToRelay =
  | { nitroui: 'hello'; device: Omit<DeviceInfo, 'id'>; token: string }
  | { nitroui: 'rpc-result'; id: number; result?: unknown; error?: string }
  | { nitroui: 'rendered'; result: RenderResult }

export type RelayToDevice =
  | { nitroui: 'welcome'; id: string }
  | { nitroui: 'attach' }
  | { nitroui: 'detach' }
  /**
   * Whether a web preview shows this device and wants the story alone on screen (no on-device
   * sidebar, bar or sheets). Sent on every change; false when no preview shows the device.
   */
  | {
    nitroui: 'presentation'
    presented: boolean
    /** An agent asked for the device's own UI (`set-device-ui` true): leave a saved fullscreen, without changing it. */
    showUi?: true
  }
  /** A proxy bound to this device: replay the state a freshly loaded web manager needs. */
  | { nitroui: 'snapshot' }
  | { nitroui: 'rpc'; id: number; method: RpcMethod; params: unknown }

export type DeviceSummary = DeviceInfo & { connectedAt: number; storyId?: string }

export type RelayToProxy =
  /** `followers`: connected devices that mirror the bound one (see `follow`). */
  | { nitroui: 'devices'; devices: DeviceSummary[]; bound?: string; followers: string[] }
  | { nitroui: 'rendered'; deviceId: string; result: RenderResult }
  | { nitroui: 'mirror'; deviceId: string; storyId: string; url: string }

export type ProxyToRelay =
  | { nitroui: 'bind'; key?: string; id?: string }
  | { nitroui: 'mirror'; enabled: boolean }
  /**
   * Devices (by key) that follow the bound one: they get the manager's channel frames too and are
   * synced to its story, args and globals when they join, but only the bound device answers the
   * manager.
   */
  | { nitroui: 'follow'; keys: string[] }
  /**
   * Show the devices' own Storybook UI (sidebar, bar, sheets) instead of the story alone. `changed`
   * marks a person's toggle (not the value re-sent on connect): it clears an agent's `set-device-ui`
   * choice for the devices the preview shows.
   */
  | { nitroui: 'device-ui'; visible: boolean; changed?: true }
  /** Devices (by key) the proxy shows as live video, so the server sends no screenshot mirror for them. */
  | { nitroui: 'stream'; keys: string[] }

export function isControlFrame(data: string) {
  return data.startsWith('{"nitroui":')
}

/** `openServices`: the headless runtime id of a device key (`android:emulator-5554` → `android-emulator-5554`). */
export function runtimeIdFor(deviceKey: string) {
  return deviceKey.replace(/[^A-Za-z0-9._-]+/g, '-')
}
