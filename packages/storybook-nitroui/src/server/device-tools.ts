/** Operations on connected devices, shared by the MCP tools, the HTTP API and the test runner. */
import type { IndexEntry, StoryIndex } from 'storybook/internal/types'
import { MAX_RENDER_TIMEOUT_MS, MAX_WAIT_FOR_DEVICE_MS, type DeviceState, type DeviceSummary, type DeviceUiState, type RenderParams, type RenderResult } from '../remote/protocol.ts'
import { getRelay } from './relay.ts'
import { exclusive, queueRender, renderNow } from './render-queue.ts'
import { RequestError, requireStoryId, resolveStoryId } from './requests.ts'
import { captureScreen, cropToFrame, screenScale } from './screenshot.ts'

export type DeviceSelector = string | undefined
export type GetIndex = () => Promise<StoryIndex>

/** The last index each `getIndex` built, for when a story file stops indexing. */
const lastIndex = new WeakMap<GetIndex, StoryIndex>()

/**
 * `params` with its story id resolved against the index, so an unknown id never reaches the device.
 * Core can't build the index while any story file fails to index (a syntax error mid-edit), but the
 * device still has the last good one: resolve against that, or pass an exact-looking id through as is.
 */
async function resolveParams(params: RenderParams, getIndex: GetIndex): Promise<RenderParams> {
  if (params.storyId === undefined) return params
  requireStoryId(params.storyId)
  let index: StoryIndex | undefined
  let failure: unknown
  try {
    index = await getIndex()
    lastIndex.set(getIndex, index)
  } catch (error) {
    failure = error
    index = lastIndex.get(getIndex)
  }
  const exactLooking = params.storyId.includes('--') ? params.storyId.trim().toLowerCase() : undefined
  if (index === undefined) {
    if (exactLooking !== undefined) return { ...params, storyId: exactLooking }
    throw new RequestError(`The story index can't be built, so "${params.storyId}" can't be resolved: ${(failure instanceof Error ? failure.message : String(failure)).trim().replace(/\.?$/, '.')} Fix the story file, or pass an exact story id (component--story).`, 503)
  }
  try {
    return { ...params, storyId: resolveStoryId(index, params.storyId) }
  } catch (error) {
    // A stale index may not have a story added since; the device's own index might.
    if (failure !== undefined && exactLooking !== undefined && error instanceof RequestError && error.status === 404) return { ...params, storyId: exactLooking }
    throw error
  }
}

/** Refuses a timeout that is not a whole number of ms from 1 to `max`. */
export function checkTimeout(value: unknown, max: number, name: string) {
  if (value === undefined) return
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max) throw new RequestError(`\`${name}\` must be a whole number of ms from 1 to ${max}, not ${typeof value === 'number' ? String(value) : JSON.stringify(value)}`)
}

export async function renderOnDevice(selector: DeviceSelector, input: RenderParams, getIndex: GetIndex): Promise<{ device: DeviceSummary; result: RenderResult }> {
  const relay = getRelay()
  checkTimeout(input.timeoutMs, MAX_RENDER_TIMEOUT_MS, 'timeoutMs')
  const device = relay.findDevice(selector)
  const params = await resolveParams(input, getIndex)
  const result = await queueRender(device.id, params)
  return { device, result }
}

function deviceUiState(deviceId: string): DeviceUiState {
  const { presented, override, previews } = getRelay().presentation(deviceId)
  return { visible: !presented, ...(override === undefined ? {} : { override }), previews }
}

export async function deviceState(selector: DeviceSelector): Promise<{ device: DeviceSummary; state: DeviceState }> {
  const relay = getRelay()
  const device = relay.findDevice(selector)
  const state = await relay.rpc(device.id, 'state', {})
  return { device, state: { ...state, deviceUi: deviceUiState(device.id) } }
}

/**
 * Shows the app's own Storybook UI (`visible: true`), the story alone (false), or leaves it to the web
 * previews again (null). Then waits for the story to lay out again, so a screenshot right after sees it.
 */
export async function setDeviceUi(selector: DeviceSelector, visible: boolean | null): Promise<{ device: DeviceSummary; deviceUi: DeviceUiState; result?: RenderResult }> {
  const relay = getRelay()
  const device = relay.findDevice(selector)
  // In the device's turn, so the layout never changes between a queued screenshot's render and its capture.
  // The device gets `presentation` before the render on the same socket; it settles after a layout pass.
  const { current, result } = await exclusive(device.id, async () => {
    // Read now: the app may have reloaded while this waited (a new connection, same key), and a render
    // queued before this turn may have selected the first story.
    const current = relay.listDevices().find((d) => d.key === device.key)
    if (current === undefined) throw new RequestError(`Device ${device.label} disconnected before its Device UI could be set`, 503)
    const apply = async () => {
      relay.setDeviceUi(current.id, visible ?? undefined)
      // Read again: the new connection's queued renders may have selected a story.
      const storyId = relay.listDevices().find((d) => d.id === current.id)?.storyId
      return { current, result: storyId === undefined ? undefined : await renderNow(current.id, {}) }
    }
    // A new connection has its own queue: wait for its turn too, so its screenshots stay consistent.
    return current.id === device.id ? await apply() : await exclusive(current.id, apply)
  })
  return { device: current, deviceUi: deviceUiState(current.id), ...(result === undefined ? {} : { result }) }
}

export async function waitForDevice(selector: DeviceSelector, timeoutMs = 120_000) {
  checkTimeout(timeoutMs, MAX_WAIT_FOR_DEVICE_MS, 'timeoutMs')
  return { device: await getRelay().waitForDevice(selector, timeoutMs) }
}

export async function deviceActions(selector: DeviceSelector, since?: number, clear?: boolean) {
  const relay = getRelay()
  const device = relay.findDevice(selector)
  return { device, ...(await relay.rpc(device.id, 'actions', { since, clear })) }
}

/**
 * A PNG of the story canvas (or the whole screen) after the story has rendered natively, in device
 * pixels. Renders `storyId` first when given. `scale` is the screen's pixels per point (dp on Android),
 * when the device reported a window that fills the screen.
 */
export async function screenshot(selector: DeviceSelector, getIndex: GetIndex, options: { scope?: 'canvas' | 'screen'; render?: RenderParams } = {}) {
  const relay = getRelay()
  const device = relay.findDevice(selector)
  checkTimeout(options.render?.timeoutMs, MAX_RENDER_TIMEOUT_MS, 'timeoutMs')
  const render = options.render === undefined ? undefined : await resolveParams(options.render, getIndex)
  // No other render may change the screen between this one and the capture.
  const { result, screen } = await exclusive(device.id, async () => {
    const result = await renderNow(device.id, render ?? {}, { agent: render !== undefined })
    return { result, screen: await captureScreen(device) }
  })
  const scale = result.window === undefined ? undefined : screenScale(screen, result.window)
  if (options.scope === 'screen') return { device, result, png: screen, scale }
  if (result.frame === undefined || result.window === undefined || !result.canvasVisible) {
    throw new Error('The story canvas is not on screen (a sheet may cover it, or a custom manager hides it). Use scope "screen", or open the story on the device.')
  }
  return { device, result, png: cropToFrame(screen, result.frame, result.window), scale }
}

export type StoryFilter = {
  /**
   * Story ids, id prefixes (`components-button`), titles, the end of a story id from a component
   * boundary (`eventcard--sold-out`) or of a component id or title (`eventcard`), as story ids resolve,
   * or `*` globs over ids and titles. Only exact names, prefixes and globs count as naming a story for
   * the test-tag rule.
   */
  include?: string[]
  /** Tags a story must have. Stories tagged `!test` (without `test`) are skipped unless named. */
  tags?: string[]
  excludeTags?: string[]
}

/** How a pattern matches a story: `named` (exact, prefix or glob), `end` (the end of an id or title), or not. */
function matcher(pattern: string): (entry: IndexEntry) => 'named' | 'end' | undefined {
  if (pattern.includes('*')) {
    const regex = new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i')
    return (entry) => ([entry.id, entry.title, `${entry.title}/${entry.name}`].some((value) => regex.test(value)) ? 'named' : undefined)
  }
  const lower = pattern.toLowerCase()
  return (entry) => {
    const id = entry.id.toLowerCase()
    const title = entry.title.toLowerCase()
    const path = `${title}/${entry.name.toLowerCase()}`
    if ([id, title, path].includes(lower) || id.startsWith(lower.endsWith('-') ? lower : `${lower}-`) || title.startsWith(`${lower}/`)) return 'named'
    // As story ids resolve: the end of an id from a component boundary, or the end of a component id
    // or title. Words inside a story name don't match (`mount` is not `…--uncaught-after-mount`).
    const component = id.slice(0, id.indexOf('--'))
    const end = lower.includes('--') ? id.endsWith(lower.startsWith('--') ? lower : `-${lower}`) : component.endsWith(`-${lower}`) || title.endsWith(`/${lower}`)
    return end ? 'end' : undefined
  }
}

export function selectStories(index: StoryIndex, filter: StoryFilter = {}, forTests = false): IndexEntry[] {
  const matchers = (filter.include ?? []).map(matcher)
  return Object.values(index.entries).filter((entry) => {
    if (entry.type !== 'story') return false
    const tags = entry.tags ?? []
    const matches = matchers.map((match) => match(entry))
    if (matchers.length > 0 && !matches.some((match) => match !== undefined)) return false
    const named = matches.includes('named')
    // Tests need the `test` tag unless the story is named or selected by an explicit tag filter.
    if (forTests && !named && filter.tags === undefined && !tags.includes('test')) return false
    if (filter.tags?.some((tag) => !tags.includes(tag))) return false
    if (filter.excludeTags?.some((tag) => tags.includes(tag))) return false
    return true
  })
}
