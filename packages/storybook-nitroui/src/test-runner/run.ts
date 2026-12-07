/**
 * Stories as render tests on a simulator or emulator. Each story is selected with its initial args
 * in the running Storybook app and passes when it renders natively with no render error, no
 * exception and no uncaught error. With screenshots on, its canvas is also compared to a baseline.
 *
 * Runs inside the `storybook dev` process so results reach Storybook's status store (sidebar) and
 * test-provider store (Testing widget). The CLI, the MCP tool and the web UI all start runs here.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { experimental_getStatusStore, experimental_getTestProviderStore } from 'storybook/internal/core-server'
import { logger } from 'storybook/internal/node-logger'
import type { IndexEntry, StoryIndex } from 'storybook/internal/types'
import { deviceTitle, type RenderResult } from '../remote/protocol.ts'
import { selectStories, type StoryFilter } from '../server/device-tools.ts'
import { getRelay } from '../server/relay.ts'
import { exclusive, renderNow } from '../server/render-queue.ts'
import { RequestError } from '../server/requests.ts'
import { captureScreen, cropToFrame, diffImages } from '../server/screenshot.ts'

export const TEST_PROVIDER_ID = 'storybook-nitroui/device-tests'
export const STATUS_TYPE_ID = 'storybook-nitroui/device-test'

export type TestRunOptions = StoryFilter & {
  device?: string
  /** Compare each canvas with `<dir>/<platform>/<storyId>.png`. */
  screenshots?: { directory: string; update?: boolean; threshold?: number; maxDiffRatio?: number }
  timeoutMs?: number
}

export type StoryTestResult = {
  storyId: string
  title: string
  name: string
  status: 'passed' | 'failed' | 'skipped'
  durationMs: number
  errors: { message: string; stack?: string }[]
  /** Non-fatal problems from the render, such as a skipped play function. */
  warnings?: string[]
  screenshot?: { path: string; baseline: 'matched' | 'created' | 'updated' | 'mismatched'; diffPath?: string; ratio?: number }
}

export type TestRunSummary = {
  device: string
  platform: string
  passed: number
  failed: number
  skipped: number
  durationMs: number
  results: StoryTestResult[]
}

let running: Promise<TestRunSummary> | undefined

export function isRunning() {
  return running !== undefined
}

/** Runs the selected stories; only one run at a time. */
export function runDeviceTests(getIndex: () => Promise<StoryIndex>, options: TestRunOptions, onResult?: (result: StoryTestResult) => void) {
  if (running !== undefined) return Promise.reject(new RequestError('A device test run is already in progress.', 409))
  const store = experimental_getTestProviderStore(TEST_PROVIDER_ID)
  let summary: TestRunSummary | undefined
  let failure: unknown
  const run = store.runWithState(async () => {
    try {
      summary = await runTests(await getIndex(), options, onResult)
    } catch (error) {
      failure = error
      throw error
    }
    // runWithState marks the provider crashed only when this throws, so failures are statuses.
  }).then(() => {
    // runWithState swallows what the run threw (no device, an unknown selector): rethrow it.
    if (summary === undefined) throw failure ?? new Error('The test run ended without a summary')
    return summary
  })
  running = run.finally(() => {
    running = undefined
  })
  return running
}

async function runTests(index: StoryIndex, options: TestRunOptions, onResult?: (result: StoryTestResult) => void): Promise<TestRunSummary> {
  const relay = getRelay()
  const device = relay.findDevice(options.device)
  const stories = selectStories(index, options, true)
  const statuses = experimental_getStatusStore(STATUS_TYPE_ID)
  const started = Date.now()
  statuses.unset()
  statuses.set(stories.map((entry) => ({
    storyId: entry.id,
    typeId: STATUS_TYPE_ID,
    value: 'status-value:pending',
    title: 'Device test',
    description: `Waiting to render on ${deviceTitle(device)}`,
  })))
  logger.info(`storybook-nitroui: testing ${stories.length} stories on ${deviceTitle(device)} (${device.key})`)

  const results: StoryTestResult[] = []
  for (const entry of stories) {
    // Render and screenshot in one turn, so an agent's render on the same device can't slip in between.
    const result = await exclusive(device.id, () => testStory(device.id, entry, options))
    results.push(result)
    statuses.set([{
      storyId: entry.id,
      typeId: STATUS_TYPE_ID,
      value: result.status === 'passed' ? 'status-value:success' : result.status === 'failed' ? 'status-value:error' : 'status-value:unknown',
      title: 'Device test',
      description: result.status === 'passed'
        ? [`Rendered on ${deviceTitle(device)} in ${result.durationMs} ms`, ...result.warnings ?? []].join('. ')
        : result.errors.map((error) => error.message).join('\n'),
      data: result,
    }])
    onResult?.(result)
  }
  const count = (status: StoryTestResult['status']) => results.filter((result) => result.status === status).length
  return { device: device.key, platform: device.platform, passed: count('passed'), failed: count('failed'), skipped: count('skipped'), durationMs: Date.now() - started, results }
}

async function testStory(deviceId: string, entry: IndexEntry, options: TestRunOptions): Promise<StoryTestResult> {
  const base = { storyId: entry.id, title: entry.title, name: entry.name }
  let rendered: RenderResult
  try {
    // A fresh mount with the initial args, so state from a previous run or a manual edit is gone.
    rendered = await renderNow(deviceId, { storyId: entry.id, resetArgs: true, remount: true, timeoutMs: options.timeoutMs ?? 15_000 }, { graceMs: 10_000 })
  } catch (error) {
    return { ...base, status: 'failed', durationMs: 0, errors: [{ message: error instanceof Error ? error.message : String(error) }] }
  }
  const errors = [...rendered.errors]
  if (rendered.status === 'missing') errors.push({ message: `Story ${entry.id} is missing on the device; is the bundle up to date?` })
  const result: StoryTestResult = { ...base, status: rendered.status === 'rendered' && errors.length === 0 ? 'passed' : 'failed', durationMs: rendered.durationMs, errors }
  // A skipped play function doesn't fail the render test, but it is reported, not passed silently.
  if (rendered.warnings !== undefined && rendered.warnings.length > 0) result.warnings = rendered.warnings
  if (result.status === 'passed' && options.screenshots !== undefined) {
    try {
      result.screenshot = await compareScreenshot(deviceId, entry, rendered, options.screenshots)
      if (result.screenshot.baseline === 'mismatched') {
        result.status = 'failed'
        result.errors.push({ message: `Screenshot differs from the baseline by ${((result.screenshot.ratio ?? 1) * 100).toFixed(2)}% (${result.screenshot.diffPath})` })
      }
    } catch (error) {
      result.status = 'failed'
      result.errors.push({ message: `Screenshot failed: ${error instanceof Error ? error.message : String(error)}` })
    }
  }
  return result
}

async function compareScreenshot(deviceId: string, entry: IndexEntry, rendered: RenderResult, options: NonNullable<TestRunOptions['screenshots']>) {
  const device = getRelay().getDevice(deviceId)
  if (device === undefined) throw new Error('The device disconnected')
  if (rendered.frame === undefined || rendered.window === undefined || !rendered.canvasVisible) throw new Error('The story canvas is not on screen')
  const png = cropToFrame(await captureScreen(device), rendered.frame, rendered.window)
  const path = join(options.directory, device.platform, `${entry.id}.png`)
  const write = async (file: string, data: Buffer) => {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, data)
  }
  const baseline = await readFile(path).catch(() => undefined)
  if (baseline === undefined || options.update === true) {
    await write(path, png)
    return { path, baseline: baseline === undefined ? 'created' as const : 'updated' as const }
  }
  const diff = diffImages(baseline, png, options.threshold ?? 0.1)
  if (!diff.sizeChanged && diff.ratio <= (options.maxDiffRatio ?? 0.001)) return { path, baseline: 'matched' as const, ratio: diff.ratio }
  const actualPath = join(options.directory, device.platform, '__failures__', `${entry.id}.png`)
  await write(actualPath, png)
  let diffPath: string | undefined
  if (diff.diff !== undefined) {
    diffPath = join(options.directory, device.platform, '__failures__', `${entry.id}.diff.png`)
    await write(diffPath, diff.diff)
  }
  return { path, baseline: 'mismatched' as const, ratio: diff.ratio, diffPath: diffPath ?? actualPath }
}

/** Starts a run when someone clicks "Run all" in the web UI's Testing widget. */
export function registerTestProvider(getIndex: () => Promise<StoryIndex>, defaults: () => TestRunOptions) {
  const store = experimental_getTestProviderStore(TEST_PROVIDER_ID)
  store.onRunAll(() => {
    if (running !== undefined) return
    runDeviceTests(getIndex, defaults()).then(
      (summary) => logger.info(`storybook-nitroui: device tests: ${summary.passed} passed, ${summary.failed} failed`),
      (error: unknown) => logger.warn(`storybook-nitroui: device tests did not run: ${error instanceof Error ? error.message : String(error)}`),
    )
  })
  store.onClearAll(() => experimental_getStatusStore(STATUS_TYPE_ID).unset())
}
