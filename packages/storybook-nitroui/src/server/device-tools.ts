/** Operations on connected devices, shared by the MCP tools, the HTTP API and the test runner. */
import type { IndexEntry, StoryIndex } from 'storybook/internal/types'
import type { DeviceSummary, RenderParams, RenderResult } from '../remote/protocol.ts'
import { getRelay } from './relay.ts'
import { resolveStoryId } from './requests.ts'
import { captureScreen, cropToFrame, screenScale } from './screenshot.ts'

export type DeviceSelector = string | undefined
export type GetIndex = () => Promise<StoryIndex>

/** `params` with its story id resolved against the index, so an unknown id never reaches the device. */
async function resolveParams(params: RenderParams, getIndex: GetIndex): Promise<RenderParams> {
  if (params.storyId === undefined) return params
  return { ...params, storyId: resolveStoryId(await getIndex(), params.storyId) }
}

export async function renderOnDevice(selector: DeviceSelector, input: RenderParams, getIndex: GetIndex): Promise<{ device: DeviceSummary; result: RenderResult }> {
  const relay = getRelay()
  const device = relay.findDevice(selector)
  const params = await resolveParams(input, getIndex)
  const result = await relay.rpc(device.id, 'render', params, (params.timeoutMs ?? 15_000) + 5_000)
  return { device, result }
}

export async function deviceState(selector: DeviceSelector) {
  const relay = getRelay()
  const device = relay.findDevice(selector)
  return { device, state: await relay.rpc(device.id, 'state', {}) }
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
  const render = options.render === undefined ? undefined : await resolveParams(options.render, getIndex)
  const result = render !== undefined
    ? await relay.rpc(device.id, 'render', render, (render.timeoutMs ?? 15_000) + 5_000)
    : await relay.rpc(device.id, 'render', {})
  const screen = await captureScreen(device)
  const scale = result.window === undefined ? undefined : screenScale(screen, result.window)
  if (options.scope === 'screen') return { device, result, png: screen, scale }
  if (result.frame === undefined || result.window === undefined || !result.canvasVisible) {
    throw new Error('The story canvas is not on screen (a sheet may cover it, or a custom manager hides it). Use scope "screen", or open the story on the device.')
  }
  return { device, result, png: cropToFrame(screen, result.frame, result.window), scale }
}

export type StoryFilter = {
  /**
   * Story ids, id prefixes (`components-button`), titles, the end of an id or title (`button`,
   * `button--primary`, as story ids resolve), or `*` globs over ids and titles.
   */
  include?: string[]
  /** Tags a story must have. Stories tagged `!test` (without `test`) are skipped unless named. */
  tags?: string[]
  excludeTags?: string[]
}

function matcher(pattern: string) {
  if (pattern.includes('*')) {
    const regex = new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i')
    return (value: string) => regex.test(value)
  }
  const lower = pattern.toLowerCase()
  return (value: string) => {
    const v = value.toLowerCase()
    return v === lower || v.startsWith(lower.endsWith('-') ? lower : `${lower}-`) || v.startsWith(`${lower}--`) || v.startsWith(`${lower}/`)
      // The end of a component or story id, or of a title, from a separator.
      || v.endsWith(`-${lower}`) || v.includes(`-${lower}--`) || v.endsWith(`/${lower}`)
  }
}

export function selectStories(index: StoryIndex, filter: StoryFilter = {}, forTests = false): IndexEntry[] {
  const matchers = (filter.include ?? []).map(matcher)
  return Object.values(index.entries).filter((entry) => {
    if (entry.type !== 'story') return false
    const tags = entry.tags ?? []
    const named = matchers.length > 0 && matchers.some((match) => match(entry.id) || match(entry.title) || match(`${entry.title}/${entry.name}`))
    if (matchers.length > 0 && !named) return false
    // Tests need the `test` tag unless the story is named or selected by an explicit tag filter.
    if (forTests && !named && filter.tags === undefined && !tags.includes('test')) return false
    if (filter.tags?.some((tag) => !tags.includes(tag))) return false
    if (filter.excludeTags?.some((tag) => tags.includes(tag))) return false
    return true
  })
}
