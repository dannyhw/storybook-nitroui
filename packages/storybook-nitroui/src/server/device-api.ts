/**
 * What the `nitroui` toolset does to devices, from either side of the HTTP API.
 *
 * In `storybook dev` (MCP, the web UI) the relay is in this process, so the calls go straight to it.
 * `storybook tools nitroui ...` and the tools SDK run the toolset in their own process, attached to the
 * running Storybook: core forwards its own services over the channel, not toolset methods, so the calls
 * go to `/storybook-nitroui/api` at the Storybook they attached to.
 */
import type { StoryIndex } from 'storybook/internal/types'
import { API_PATH, type ActionRecord, type DeviceState, type DeviceSummary, type DeviceUiState, type RenderParams, type RenderResult } from '../remote/protocol.ts'
import { runDeviceTests, type TestRunOptions, type TestRunSummary } from '../test-runner/run.ts'
import { deviceActions, deviceState, renderOnDevice, screenshot, setDeviceUi, waitForDevice } from './device-tools.ts'
import { apiRequest } from './http-request.ts'
import { attachedRelay } from './relay.ts'
import { RequestError } from './requests.ts'

type Selector = string | undefined

export type DeviceApi = {
  devices(): Promise<DeviceSummary[]>
  waitForDevice(selector: Selector, timeoutMs?: number): Promise<{ device: DeviceSummary }>
  /** `visible`: the app's own Storybook UI (true), the story alone (false), or as the web previews ask (null). */
  deviceUi(selector: Selector, visible: boolean | null): Promise<{ device: DeviceSummary; deviceUi: DeviceUiState; result?: RenderResult }>
  render(selector: Selector, params: RenderParams): Promise<{ device: DeviceSummary; result: RenderResult }>
  state(selector: Selector): Promise<{ device: DeviceSummary; state: DeviceState }>
  actions(selector: Selector, since?: number, clear?: boolean): Promise<{ device: DeviceSummary; actions: ActionRecord[]; last: number }>
  screenshot(selector: Selector, options: { scope?: 'canvas' | 'screen'; render?: RenderParams }): Promise<{ device: DeviceSummary; result: RenderResult; png: Buffer; scale?: number }>
  /** `screenshots: true` compares with `.storybook/screenshots`. */
  test(options: Omit<TestRunOptions, 'screenshots'> & { screenshots?: boolean; updateScreenshots?: boolean }): Promise<TestRunSummary>
}

/** The device API for a toolset call: in-process in `storybook dev`, else over HTTP to `origin`. */
export function deviceApi(origin: string | undefined, local: { getIndex: () => Promise<StoryIndex>; testScreenshotDirectory: string }): DeviceApi {
  const relay = attachedRelay()
  if (relay !== undefined) {
    return {
      devices: async () => relay.listDevices(),
      waitForDevice,
      deviceUi: setDeviceUi,
      render: (selector, params) => renderOnDevice(selector, params, local.getIndex),
      state: deviceState,
      actions: deviceActions,
      screenshot: (selector, options) => screenshot(selector, local.getIndex, options),
      test: ({ screenshots, updateScreenshots, ...options }) => runDeviceTests(local.getIndex, {
        ...options,
        screenshots: screenshots === true || updateScreenshots === true ? { directory: local.testScreenshotDirectory, update: updateScreenshots } : undefined,
      }),
    }
  }
  if (origin === undefined) throw new RequestError('This tool needs a running Storybook. Start it with `nitro-storybook ios --detach --json` (or android).', 503)
  return httpDeviceApi(origin)
}

export function httpDeviceApi(origin: string): DeviceApi {
  const url = (path: string, params: Record<string, string | number | boolean | undefined> = {}) => {
    const search = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined).map(([key, value]) => [key, String(value)]))
    return `${origin.replace(/\/$/, '')}${API_PATH}${path}${search.size === 0 ? '' : `?${search}`}`
  }
  const call = async (path: string, init?: { method?: string; headers?: Record<string, string>; body?: string; query?: Record<string, string | number | boolean | undefined> }) => {
    const response = await apiRequest(url(path, init?.query), init)
    if (!response.ok) {
      const text = await response.text()
      let message = text
      try {
        message = (JSON.parse(text) as { error?: string }).error ?? text
      } catch {
        // Not JSON.
      }
      throw new RequestError(message || `Storybook answered ${response.status} for ${path}`, response.status)
    }
    return response
  }
  const post = (path: string, body: unknown) => call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return {
    devices: async () => ((await (await call('/devices')).json()) as { devices: DeviceSummary[] }).devices,
    waitForDevice: async (device, timeoutMs) => await (await call('/wait-for-device', { query: { device, timeout: timeoutMs } })).json() as { device: DeviceSummary },
    deviceUi: async (device, visible) => await (await post('/device-ui', { device, visible })).json() as { device: DeviceSummary; deviceUi: DeviceUiState; result?: RenderResult },
    render: async (device, params) => await (await post('/render', { ...params, device })).json() as { device: DeviceSummary; result: RenderResult },
    state: async (device) => await (await call('/state', { query: { device } })).json() as { device: DeviceSummary; state: DeviceState },
    actions: async (device, since, clear) => await (await post('/actions', { device, since, clear })).json() as { device: DeviceSummary; actions: ActionRecord[]; last: number },
    screenshot: async (selector, { scope, render: params }) => {
      const { device, result, png, scale } = await (await post('/screenshot', { ...params, scope, device: selector })).json() as { device: DeviceSummary; result: RenderResult; png: string; scale?: number }
      return { device, result, png: Buffer.from(png, 'base64'), scale }
    },
    test: async ({ screenshots, updateScreenshots, ...options }) => {
      const response = await post('/test', { ...options, screenshotsEnabled: screenshots, updateScreenshots })
      let summary: TestRunSummary | undefined
      for (const line of (await response.text()).split('\n')) {
        if (line.trim() === '') continue
        const message = JSON.parse(line) as { type: 'summary'; summary: TestRunSummary } | { type: 'error'; message: string } | { type: 'result' }
        if (message.type === 'summary') summary = message.summary
        else if (message.type === 'error') throw new RequestError(message.message, 500)
      }
      if (summary === undefined) throw new Error('The test run ended without a summary')
      return summary
    },
  }
}
