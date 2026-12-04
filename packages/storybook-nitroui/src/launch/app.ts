/**
 * Building, installing and launching the app with the Storybook dev server URL.
 *
 * Builds go through `nitro-ui ios|android --build-only` (the app's own native projects); those
 * commands also install and launch, but only against `nitro-ui start`, so the install and launch
 * are done here. iPhones and iPads are built with xcodebuild directly because `nitro-ui ios` targets
 * simulators only (it turns signing off and installs with simctl).
 *
 * A build is skipped when nothing native changed: a fingerprint over the lockfile, app.json and
 * the native sources of the app and its native packages.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { capture, CommandError, stream } from './exec.ts'
import { adbBinary, type Device } from './devices.ts'
import { readMemory, stateDirectory, writeMemory } from './state.ts'

export type BuiltApp = { path: string; id: string; fingerprint: string }
type Memory = { builds: Record<string, BuiltApp>; installs: Record<string, string> }

export type AppOptions = {
  root: string
  device: Device
  /** Always build and install. */
  rebuild: boolean
  /** Never build or install; launch what is installed. */
  skipBuild: boolean
  /** Apple development team for iPhone builds (`DEVELOPMENT_TEAM`). */
  team?: string
  json: boolean
  /** Stream build output instead of writing it to a log file. */
  verbose: boolean
  log: (message: string) => void
  /** A `--json` event. */
  event: (name: string, data: Record<string, unknown>) => void
  /** Awaited before the running app is stopped: a check that should leave the app alone when it fails. */
  beforeStop?: Promise<unknown>
}

export type AppResult = { id: string; built: boolean; installed: boolean; buildMs?: number }

type AppJson = { ios?: { project?: string; scheme?: string; target?: string }; android?: { debugVariant?: string }; modules?: string[] }

const appJson = (root: string): AppJson => {
  try {
    return JSON.parse(readFileSync(join(root, 'app.json'), 'utf8')) as AppJson
  } catch {
    throw new CommandError(`No app.json in ${root}`, 'Run nitro-storybook from the NitroUI app directory, or pass --project <dir>.')
  }
}

/** Builds (if needed) and installs (if needed) the app on `device`. */
export async function prepareApp(options: AppOptions): Promise<AppResult> {
  const { root, device } = options
  const memory = readMemory<Memory>(root, 'builds', { builds: {}, installs: {} })
  const target = await buildTarget(device)
  const previous = memory.builds[target]
  // Every run ends in a relaunch, and an install or rebuild replaces the app anyway. Stopped now, an
  // app left open from an earlier run can't connect to the Storybook that starts meanwhile and then
  // drop off again. A failed build leaves it stopped.
  const knownId = previous?.id ?? await installedId(root)
  await options.beforeStop
  if (knownId !== undefined) await terminateApp(device, knownId)
  if (options.skipBuild) {
    const id = knownId
    if (id === undefined) throw new CommandError('No build of the app yet', 'Run without --no-build once.')
    return { id, built: false, installed: false }
  }

  const fingerprint = nativeFingerprint(root, target)
  let app = previous
  let built = false
  let buildMs: number | undefined
  if (options.rebuild || app === undefined || app.fingerprint !== fingerprint || !existsSync(app.path)) {
    const reason = app === undefined ? 'first run' : options.rebuild ? '--rebuild' : 'native code changed'
    const started = Date.now()
    app = { ...(await build(options, target, reason)), fingerprint }
    buildMs = Date.now() - started
    built = true
    memory.builds[target] = app
    writeMemory(root, 'builds', memory)
  }

  const key = `${device.platform}:${device.id}`
  let installed = false
  if (built || options.rebuild || memory.installs[key] !== app.fingerprint || !(await isInstalled(device, app.id))) {
    options.log(`Installing on ${device.name}`)
    await install(device, app)
    memory.installs[key] = app.fingerprint
    writeMemory(root, 'builds', memory)
    installed = true
  }
  return { id: app.id, built, installed, buildMs }
}

async function installedId(root: string) {
  const memory = readMemory<Memory>(root, 'builds', { builds: {}, installs: {} })
  return Object.values(memory.builds)[0]?.id
}

async function buildTarget(device: Device) {
  if (device.platform === 'ios') return device.kind === 'phone' ? 'ios-device' : 'ios-simulator'
  const abi = await capture([adbBinary(), '-s', device.id, 'shell', 'getprop', 'ro.product.cpu.abi'])
  return `android-${abi}`
}

// ---------------------------------------------------------------- build

function nitroUiCli(root: string) {
  const manifest = createRequire(join(root, 'package.json')).resolve('nitro-ui-cli/package.json')
  const { bin } = JSON.parse(readFileSync(manifest, 'utf8')) as { bin: Record<string, string> }
  return join(dirname(manifest), bin['nitro-ui']!)
}

async function build(options: AppOptions, target: string, reason: string): Promise<Omit<BuiltApp, 'fingerprint'>> {
  const { root } = options
  const logFile = options.verbose ? undefined : join(stateDirectory(root), `build-${target}.log`)
  mkdirSync(stateDirectory(root), { recursive: true })
  if (logFile !== undefined) writeFileSync(logFile, '')
  // Nothing else reaches stdout until the build ends, minutes later on a cold cache: this event tells a
  // script or agent to keep waiting and where to look. A run stopped mid-build leaves Xcode's or Gradle's
  // cache behind, so running the same command again finishes the build sooner.
  options.event('building', { target, reason, log: logFile })
  options.log(`Building the app (${reason}). A first build takes several minutes; if this command is stopped, run it again to continue.${logFile === undefined ? '' : ` Log: ${logFile}`}`)
  const step = (command: string[]) => stream(command, { cwd: root, json: options.json, log: logFile })
  const cli = nitroUiCli(root)
  const bun = process.execPath
  if (target === 'ios-simulator') {
    // With --device, only that simulator's architecture is built (the generic destination builds two).
    await step([bun, cli, 'ios', '--build-only', '--device', options.device.id])
    return await xcodeApp(root, `platform=iOS Simulator,id=${options.device.id}`, ['CODE_SIGNING_ALLOWED=NO'])
  }
  if (target === 'ios-device') {
    await step([bun, cli, 'prepare'])
    const destination = `id=${options.device.id}`
    const settings = options.team === undefined ? [] : [`DEVELOPMENT_TEAM=${options.team}`]
    try {
      await step([...xcodebuild(root, destination), '-allowProvisioningUpdates', '-allowProvisioningDeviceRegistration', ...settings, 'build'])
    } catch (error) {
      const signing = error instanceof Error && /sign|provisioning|team/i.test(error.message)
      throw new CommandError(
        `The iOS build for ${options.device.name} failed${error instanceof Error ? `: ${error.message}` : ''}`,
        signing ? 'Phones need code signing: choose a Team in Xcode (Signing & Capabilities), or pass --team <team id>.' : error instanceof CommandError ? error.hint : undefined,
      )
    }
    return await xcodeApp(root, destination, settings)
  }
  const abi = target.slice('android-'.length)
  await step([bun, cli, 'android', '--build-only', '--abi', abi])
  const variant = appJson(root).android?.debugVariant ?? 'debug'
  const metadata = JSON.parse(readFileSync(join(root, '.nitro', 'android', 'apks', `${variant}.json`), 'utf8')) as {
    applicationId: string
    elements: { outputFile: string; filters: { type: string; identifier: string }[] }[]
  }
  const apk = metadata.elements.find((element) => element.filters.every((filter) => filter.type === 'ABI' && filter.identifier === abi))
  if (apk === undefined) throw new CommandError(`The ${variant} build has no APK for ${abi}`)
  return { path: apk.outputFile, id: metadata.applicationId }
}

function xcodebuild(root: string, destination: string) {
  const ios = appJson(root).ios ?? {}
  return [
    'xcodebuild', '-project', resolve(root, ios.project ?? 'ios/NitroUI.xcodeproj'), '-scheme', ios.scheme ?? 'NitroUI',
    '-configuration', 'Debug', '-destination', destination, '-derivedDataPath', join(root, '.nitro', 'build'),
  ]
}

/** The .app the last build produced, and its bundle id (the same query `nitro-ui ios` makes). */
async function xcodeApp(root: string, destination: string, settings: string[]) {
  const output = await capture([...xcodebuild(root, destination), ...settings, '-showBuildSettings', '-json', '-quiet'], { cwd: root })
  const targets = JSON.parse(output) as { target: string; buildSettings: Record<string, string | undefined> }[]
  const wanted = appJson(root).ios?.target
  const apps = targets.filter((item) => item.buildSettings.PRODUCT_TYPE === 'com.apple.product-type.application' && (wanted === undefined || item.target === wanted))
  const app = apps[0]
  if (apps.length !== 1 || app === undefined) throw new CommandError('Cannot tell which target is the app', 'Set ios.target in app.json.')
  const { TARGET_BUILD_DIR: directory, FULL_PRODUCT_NAME: name, PRODUCT_BUNDLE_IDENTIFIER: id } = app.buildSettings
  if (directory === undefined || name === undefined || id === undefined) throw new CommandError('Xcode did not report the built app')
  return { path: join(directory, name), id }
}

// ---------------------------------------------------------------- install and launch

async function isInstalled(device: Device, id: string) {
  if (device.platform === 'ios' && device.kind === 'simulator') {
    return await capture(['xcrun', 'simctl', 'get_app_container', device.id, id], { allowFailure: true }).then((path) => path !== '')
  }
  if (device.platform === 'android') {
    return (await capture([adbBinary(), '-s', device.id, 'shell', 'pm', 'path', id], { allowFailure: true })).startsWith('package:')
  }
  // devicectl can list apps, but slowly; trust the install record for phones.
  return true
}

async function install(device: Device, app: BuiltApp) {
  if (device.platform === 'ios') {
    if (device.kind === 'simulator') await capture(['xcrun', 'simctl', 'install', device.id, app.path])
    else await capture(['xcrun', 'devicectl', 'device', 'install', 'app', '--device', device.id, app.path], { timeoutMs: 300_000 })
    return
  }
  await capture([adbBinary(), '-s', device.id, 'install', '-r', app.path], { timeoutMs: 300_000 })
}

/** Stops the app on a simulator or Android device; a no-op when it isn't running, or on a physical iPhone. */
async function terminateApp(device: Device, id: string) {
  if (device.platform === 'ios' && device.kind === 'simulator') await capture(['xcrun', 'simctl', 'terminate', device.id, id], { allowFailure: true })
  else if (device.platform === 'android') await capture([adbBinary(), '-s', device.id, 'shell', 'am', 'force-stop', id], { allowFailure: true })
}

/** Forwards the ports an Android device needs to reach this computer at localhost. */
export async function reversePorts(device: Device, ports: number[]) {
  const adb = adbBinary()
  for (const port of ports) await capture([adb, '-s', device.id, 'reverse', `tcp:${port}`, `tcp:${port}`])
}

/** True when every port is still reversed (an emulator restart or reconnect drops them). */
export async function portsReversed(device: Device, ports: number[]) {
  const list = await capture([adbBinary(), '-s', device.id, 'reverse', '--list'], { allowFailure: true, timeoutMs: 5000 })
  return ports.every((port) => list.includes(`tcp:${port} tcp:${port}`))
}

/** (Re)starts the app with the dev launcher pointed at `serverURL`. */
export async function launchApp(device: Device, id: string, serverURL: string) {
  if (device.platform === 'ios') {
    if (device.kind === 'simulator') {
      await capture(['xcrun', 'simctl', 'launch', '--terminate-running-process', device.id, id, '-NitroUIDevServerURL', serverURL])
    } else {
      // After `--`, the app's arguments can't be mistaken for devicectl options.
      await capture(['xcrun', 'devicectl', 'device', 'process', 'launch', '--device', device.id, '--terminate-existing', '--', id, '-NitroUIDevServerURL', serverURL], { timeoutMs: 60_000 })
    }
    return
  }
  const adb = adbBinary()
  const resolved = await capture([adb, '-s', device.id, 'shell', 'cmd', 'package', 'resolve-activity', '--brief', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', id])
  const activity = resolved.split('\n').at(-1)?.trim()
  if (activity === undefined || !activity.includes('/')) throw new CommandError(`Android found no launcher activity for ${id}: ${resolved}`)
  await capture([adb, '-s', device.id, 'shell', 'am', 'start', '-S', '-n', activity, '--es', 'NitroUIDevServerURL', serverURL])
}

// ---------------------------------------------------------------- fingerprint

const NATIVE = /\.(swift|m|mm|h|hpp|c|cc|cpp|kt|kts|java|gradle|xml|plist|pbxproj|xcconfig|xcscheme|entitlements|cmake|properties|pro|modulemap|storyboard|xib)$|^(Package\.swift|CMakeLists\.txt|nitro\.json|Podfile|.*\.podspec)$/
const SKIP = new Set(['node_modules', 'build', '.build', '.gradle', '.cxx', 'Pods', 'DerivedData', 'xcuserdata', '.git', '.idea', '.swiftpm'])
const LOCKFILES = ['bun.lock', 'bun.lockb', 'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml']

export function nativeFingerprint(root: string, target: string) {
  const hash = createHash('sha256').update(`v2 ${target}\n`)
  for (const file of ['app.json', 'package.json']) hashContents(hash, join(root, file))
  for (let directory = root, depth = 0; depth < 5; directory = dirname(directory), depth++) {
    const lockfile = LOCKFILES.map((name) => join(directory, name)).find(existsSync)
    if (lockfile !== undefined) {
      hashContents(hash, lockfile)
      break
    }
    if (dirname(directory) === directory) break
  }
  const ios = target.startsWith('ios')
  const directories = new Set([join(root, ios ? 'ios' : 'android'), ...moduleDirectories(root)])
  for (const directory of [...directories].sort()) walk(hash, directory, directory === join(root, ios ? 'ios' : 'android'), ios ? 'ios' : 'android')
  return hash.digest('hex').slice(0, 16)
}

function hashContents(hash: ReturnType<typeof createHash>, file: string) {
  if (existsSync(file)) hash.update(`${file}\n`).update(readFileSync(file))
}

/** The app's local modules (app.json `modules`) and its dependencies with a `nitro.json`. */
function moduleDirectories(root: string) {
  const directories: string[] = []
  const patterns = appJson(root).modules ?? ['Modules/*']
  for (const pattern of patterns) {
    for (const path of new Bun.Glob(join(pattern, 'nitro.json')).scanSync({ cwd: root, absolute: true })) directories.push(dirname(path))
  }
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { dependencies?: Record<string, string>; optionalDependencies?: Record<string, string> }
  const require = createRequire(join(root, 'package.json'))
  for (const name of Object.keys({ ...manifest.dependencies, ...manifest.optionalDependencies })) {
    try {
      const directory = realpathSync(dirname(require.resolve(`${name}/package.json`)))
      // Versioned packages (NitroUI itself, nitro-mmkv) are covered by the lockfile; this catches
      // workspace and linked packages whose native code changes without a version bump.
      if (existsSync(join(directory, 'nitro.json')) && !directory.includes(`${join('node_modules', '')}`)) directories.push(directory)
    } catch {
      // Not installed: the build will say so.
    }
  }
  return directories
}

// Sources only the other platform builds.
const OTHER_PLATFORM = {
  ios: { directories: new Set(['android']), files: /\.(kt|kts|java|gradle|pro|properties)$/ },
  android: { directories: new Set(['ios', 'apple', 'Sources']), files: /\.(swift|m|mm|pbxproj|xcconfig|xcscheme|entitlements|plist|storyboard|xib|modulemap)$|^(Package\.swift|Podfile|.*\.podspec)$/ },
}

function walk(hash: ReturnType<typeof createHash>, directory: string, appProject: boolean, platform: 'ios' | 'android') {
  const other = OTHER_PLATFORM[platform]
  let entries: string[]
  try {
    entries = readdirSync(directory).sort()
  } catch {
    return
  }
  for (const name of entries) {
    // A package's example and demo apps are not part of what the app links.
    if (SKIP.has(name) || (!appProject && (name === 'example' || name === 'demo'))) continue
    if (!appProject && other.directories.has(name)) continue
    const path = join(directory, name)
    let stats
    try {
      stats = statSync(path)
    } catch {
      continue
    }
    if (stats.isDirectory()) walk(hash, path, appProject, platform)
    else if (NATIVE.test(name) && !other.files.test(name)) hash.update(`${path} ${stats.size} ${stats.mtimeMs}\n`)
  }
}
