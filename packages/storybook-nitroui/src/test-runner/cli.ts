/**
 * `nitro-storybook test`: renders stories on a simulator or emulator through a running
 * `storybook dev` and exits non-zero when one fails. Results also show in the web sidebar.
 *
 *   nitro-storybook test [--url http://127.0.0.1:6006] [--stories id,title*] [--tags test]
 *     [--device <id|key|label|name|ios|android>] [--screenshots] [--update] [--junit report.xml]
 *     [--start] [--launch ios|android --bundle-id <id> [--udid <udid|booted>] [--serial <adb serial>]]
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { ENV } from '../frameworkOptions.ts'
import { API_PATH, deviceTitle, MAX_WAIT_FOR_DEVICE_MS, type DeviceInfo } from '../remote/protocol.ts'
import { storybookUrl } from '../launch/net.ts'
import { runningServers } from '../launch/state.ts'
import type { StoryTestResult, TestRunSummary } from './run.ts'

const USAGE = `Usage: nitro-storybook test [options]

  --url <url>            Storybook dev server (default: this project's running one, else http://127.0.0.1:6006)
  --stories <list>       Story ids, id or title prefixes, titles, globs, or the end of an id
                         (eventcard--sold-out) or component (eventcard), comma separated
                         (default: stories tagged "test"; ends don't run untagged stories)
  --tags <list>          Only stories with these tags
  --device <selector>    Device id, key (ios:<udid>), label, name or platform (default: the web preview's lead, else the most recent)
  --screenshots          Compare each canvas with .storybook/screenshots/<platform>/<id>.png
  --update               Write the screenshot baselines instead of comparing
  --screenshot-dir <dir> Baseline directory, relative to the project root
  --timeout <ms>         Per-story render timeout (default 15000)
  --wait <ms>            How long to wait for Storybook and a device (default 180000)
  --junit <file>         Write a JUnit XML report
  --start                Start "storybook dev --ci" in the current directory first, and stop it after
  --launch <platform>    Launch the app on a simulator (ios) or emulator (android) first
  --bundle-id <id>       App bundle id (iOS) or package (Android) for --launch
  --udid <udid>          Simulator for --launch ios (default: booted)
  --serial <serial>      adb serial for --launch android (default: the only device)
`

export async function main(argv: string[]) {
  const { values } = parseArgs({
    args: argv,
    allowPositionals: false,
    options: {
      url: { type: 'string' },
      stories: { type: 'string', multiple: true },
      tags: { type: 'string', multiple: true },
      device: { type: 'string' },
      screenshots: { type: 'boolean', default: false },
      update: { type: 'boolean', default: false },
      'screenshot-dir': { type: 'string' },
      timeout: { type: 'string' },
      wait: { type: 'string', default: '180000' },
      junit: { type: 'string' },
      start: { type: 'boolean', default: false },
      launch: { type: 'string' },
      'bundle-id': { type: 'string' },
      udid: { type: 'string', default: 'booted' },
      serial: { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  })
  if (values.help) {
    console.log(USAGE)
    return 0
  }
  const list = (items: string[] | undefined) => items?.flatMap((item) => item.split(',')).map((item) => item.trim()).filter(Boolean)
  const running = runningServers(process.cwd())[0]
  const base = new URL(values.url ?? storybookUrl(running?.storybookPort ?? 6006))
  const api = (path: string) => new URL(`${API_PATH}${path}`, base).href
  const wait = Number(values.wait)
  let storybook: ChildProcess | undefined

  try {
    if (values.start) storybook = startStorybook(base, values.launch !== undefined)
    const info = await waitForStorybook(api('/info'), wait, storybook)

    let device = values.device
    if (values.launch !== undefined) {
      if (values['bundle-id'] === undefined) throw new Error('--launch needs --bundle-id')
      device = launchApp(values.launch, values['bundle-id'], info.devServerPort, Number(base.port || 6006), values.udid, values.serial)
      console.log(`Launched ${values['bundle-id']} on ${device}`)
    }

    // The server waits at most MAX_WAIT_FOR_DEVICE_MS per request, so a longer --wait takes several.
    const deviceDeadline = Date.now() + wait
    let connected: DeviceInfo | undefined
    for (;;) {
      const timeout = Math.max(1, Math.min(deviceDeadline - Date.now(), MAX_WAIT_FOR_DEVICE_MS))
      const waited = await fetch(`${api('/wait-for-device')}?${new URLSearchParams({ ...(device === undefined ? {} : { device }), timeout: String(timeout) })}`)
      const body = await waited.json() as { device?: DeviceInfo; error?: string }
      connected = body.device
      if (connected !== undefined) break
      // A timeout (no device, 404 or 503) is worth another request; an ambiguous selector (400) is not.
      if ((waited.status !== 404 && waited.status !== 503) || Date.now() >= deviceDeadline) throw new Error(body.error ?? 'No device connected')
    }
    console.log(`Testing on ${deviceTitle(connected)} (${connected.key})`)

    const response = await fetch(api('/test'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        include: list(values.stories),
        tags: list(values.tags),
        device: connected.key,
        timeoutMs: values.timeout === undefined ? undefined : Number(values.timeout),
        screenshotsEnabled: values.screenshots,
        updateScreenshots: values.update,
        screenshotDirectory: values['screenshot-dir'],
      }),
    })
    if (!response.ok || response.body === null) throw new Error(`Storybook answered ${response.status}: ${await response.text()}`)

    let summary: TestRunSummary | undefined
    for await (const line of readLines(response.body)) {
      const message = JSON.parse(line) as { type: 'result'; result: StoryTestResult } | { type: 'summary'; summary: TestRunSummary } | { type: 'error'; message: string }
      if (message.type === 'result') printResult(message.result)
      else if (message.type === 'summary') summary = message.summary
      else throw new Error(message.message)
    }
    if (summary === undefined) throw new Error('The run ended without a summary')
    console.log(`\n${summary.passed} passed, ${summary.failed} failed${summary.skipped > 0 ? `, ${summary.skipped} skipped` : ''} on ${summary.device} in ${(summary.durationMs / 1000).toFixed(1)} s`)
    if (values.junit !== undefined) {
      const file = resolve(values.junit)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, junit(summary))
      console.log(`JUnit report: ${file}`)
    }
    return summary.failed > 0 || summary.results.length === 0 ? 1 : 0
  } catch (error) {
    console.error(`nitro-storybook test: ${error instanceof Error ? error.message : String(error)}`)
    return 2
  } finally {
    storybook?.kill('SIGTERM')
  }
}

function printResult(result: StoryTestResult) {
  const mark = result.status === 'passed' ? '✓' : result.status === 'failed' ? '✗' : '-'
  const shot = result.screenshot === undefined ? '' : ` [screenshot ${result.screenshot.baseline}]`
  console.log(`${mark} ${result.title} / ${result.name} (${result.storyId}) ${result.durationMs} ms${shot}`)
  for (const error of result.errors) {
    console.log(`    ${error.message.split('\n').join('\n    ')}`)
    for (const frame of sourceFrames(error.stack)) console.log(`      ${frame}`)
  }
  for (const warning of result.warnings ?? []) console.log(`    ⚠ ${warning}`)
}

/**
 * Up to three frames the device mapped to source files. Unmapped `nitro:///<hash>.js` frames and
 * Hermes' `(native)` frames, all a stack has when the dev server could not map it, say nothing.
 */
function sourceFrames(stack: string | undefined): string[] {
  if (stack === undefined) return []
  return stack
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^at .*\(([^()]+):\d+:\d+\)$/.test(line) && !line.includes('nitro:///'))
    .slice(0, 3)
}

function startStorybook(base: URL, launches: boolean) {
  const port = base.port === '' ? '6006' : base.port
  console.log(`Starting storybook dev on port ${port}`)
  // As in `nitro-storybook ios|android`: no upgrade suggestion for the pinned Storybook, and no
  // how-to-launch hint when --launch starts the app.
  const env = launches ? { ...process.env, [ENV.launcher]: '1' } : process.env
  const child = spawn('bunx', ['storybook', 'dev', '--ci', '--no-version-updates', '--port', port], { stdio: ['ignore', 'inherit', 'inherit'], env })
  return child
}

async function waitForStorybook(url: string, timeoutMs: number, child: ChildProcess | undefined) {
  const deadline = Date.now() + timeoutMs
  let lastError: unknown
  while (Date.now() < deadline) {
    if (child?.exitCode !== null && child?.exitCode !== undefined) throw new Error(`storybook dev exited with code ${child.exitCode}`)
    try {
      const response = await fetch(url)
      if (response.ok) return await response.json() as { devServerPort: number }
      lastError = new Error(`${url} answered ${response.status}; is this a storybook-nitroui Storybook?`)
    } catch (error) {
      lastError = error
    }
    await new Promise((done) => setTimeout(done, 1000))
  }
  throw new Error(`Storybook did not answer at ${url}: ${lastError instanceof Error ? lastError.message : String(lastError)}`)
}

/** Launches the app against the dev server and returns the device key the relay will report. */
function launchApp(platform: string, bundleId: string, devServerPort: number, storybookPort: number, udid: string, serial: string | undefined) {
  if (platform === 'ios') {
    const target = udid === 'booted' ? bootedSimulator() : udid
    const serverURL = `http://localhost:${devServerPort}/device/${target}`
    execFileSync('xcrun', ['simctl', 'launch', '--terminate-running-process', target, bundleId, '-NitroUIDevServerURL', serverURL], { stdio: 'inherit' })
    return `ios:${target}`
  }
  if (platform === 'android') {
    const target = serial ?? execFileSync('adb', ['get-serialno'], { encoding: 'utf8' }).trim()
    const adb = (...args: string[]) => execFileSync('adb', ['-s', target, ...args], { stdio: 'inherit' })
    // The bundle comes from the dev server and the relay runs in Storybook: both need a reverse.
    for (const port of [devServerPort, storybookPort]) adb('reverse', `tcp:${port}`, `tcp:${port}`)
    const activity = execFileSync('adb', ['-s', target, 'shell', 'cmd', 'package', 'resolve-activity', '--brief', bundleId], { encoding: 'utf8' }).trim().split('\n').at(-1)!
    adb('shell', 'am', 'start', '-S', '-n', activity, '--es', 'NitroUIDevServerURL', `http://localhost:${devServerPort}/device/${target}`)
    return `android:${target}`
  }
  throw new Error(`--launch must be ios or android, not ${platform}`)
}

function bootedSimulator() {
  const { devices } = JSON.parse(execFileSync('xcrun', ['simctl', 'list', 'devices', 'booted', '-j'], { encoding: 'utf8' })) as { devices: Record<string, { udid: string }[]> }
  const booted = Object.values(devices).flat()
  if (booted.length !== 1) throw new Error(`${booted.length} simulators are booted; pass --udid`)
  return booted[0]!.udid
}

async function* readLines(body: ReadableStream<Uint8Array>) {
  const decoder = new TextDecoder()
  let buffered = ''
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    buffered += decoder.decode(chunk, { stream: true })
    let newline
    while ((newline = buffered.indexOf('\n')) >= 0) {
      const line = buffered.slice(0, newline).trim()
      buffered = buffered.slice(newline + 1)
      if (line !== '') yield line
    }
  }
  if (buffered.trim() !== '') yield buffered.trim()
}

function xml(text: string) {
  return text.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!)
}

function junit(summary: TestRunSummary) {
  const cases = summary.results.map((result) => {
    const body = result.status === 'failed'
      ? `<failure message="${xml(result.errors[0]?.message ?? 'failed')}">${xml(result.errors.map((error) => error.stack ?? error.message).join('\n\n'))}</failure>`
      : result.status === 'skipped' ? '<skipped/>' : ''
    const warnings = result.warnings === undefined ? '' : `<system-out>${xml(result.warnings.map((warning) => `Warning: ${warning}`).join('\n'))}</system-out>`
    return `    <testcase classname="${xml(result.title)}" name="${xml(result.name)}" time="${(result.durationMs / 1000).toFixed(3)}">${body}${warnings}</testcase>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="storybook-nitroui ${xml(summary.device)}" tests="${summary.results.length}" failures="${summary.failed}" skipped="${summary.skipped}" time="${(summary.durationMs / 1000).toFixed(3)}">
${cases.join('\n')}
  </testsuite>
</testsuites>
`
}
