/**
 * Finding, choosing and booting devices: iOS simulators (simctl), iPhones and iPads (devicectl),
 * Android emulators and phones (adb, emulator).
 */
import { existsSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { capture, CommandError, sleep, which } from './exec.ts'

export type Platform = 'ios' | 'android'

export type Device = {
  platform: Platform
  /** simulator / emulator, a physical phone or tablet, or an Android virtual device that is not running. */
  kind: 'simulator' | 'phone' | 'emulator' | 'avd'
  /** Simulator UDID, device UDID, adb serial, or AVD name. */
  id: string
  name: string
  /** Booted / connected and usable now. */
  running: boolean
  /** iOS phone: `wired` (USB) or `network`. */
  transport?: 'wired' | 'network'
  /** iOS simulator runtime, e.g. `iOS 27.0`. */
  runtime?: string
  /** Android emulator: its AVD name. */
  avd?: string
  /** Why it can't be used, e.g. `unauthorized`. */
  problem?: string
}

/** The device's key in the relay (`<platform>:<label>`), from the `/device/<label>` in its URL. */
export const deviceKey = (device: Device) => `${device.platform}:${device.id}`

/** Whether the device reaches this computer only over the network (no shared localhost, no adb reverse). */
export const needsNetwork = (device: Device) => device.platform === 'ios' && device.kind === 'phone'

// ---------------------------------------------------------------- iOS

type SimctlDevices = { devices: Record<string, { udid: string; name: string; state: string; isAvailable?: boolean }[]> }

export async function iosSimulators(): Promise<Device[]> {
  if (process.platform !== 'darwin' || which('xcrun') === undefined) return []
  const { devices } = JSON.parse(await capture(['xcrun', 'simctl', 'list', 'devices', 'available', '-j'])) as SimctlDevices
  const result: Device[] = []
  for (const [runtimeId, list] of Object.entries(devices)) {
    const runtime = /SimRuntime\.iOS-(\d+)-(\d+)/.exec(runtimeId)
    if (runtime === null) continue // watchOS, tvOS, visionOS
    for (const device of list) {
      if (device.isAvailable === false) continue
      result.push({ platform: 'ios', kind: 'simulator', id: device.udid, name: device.name, running: device.state === 'Booted', runtime: `iOS ${runtime[1]}.${runtime[2]}` })
    }
  }
  return result
}

type DevicectlList = { result: { devices: {
  identifier: string
  deviceProperties: { name: string; bootState?: string }
  hardwareProperties: { platform?: string; reality?: string; udid?: string; deviceType?: string }
  connectionProperties: { transportType?: string; tunnelState?: string; pairingState?: string }
}[] } }

export async function iosPhones(): Promise<Device[]> {
  if (process.platform !== 'darwin' || which('xcrun') === undefined) return []
  const file = join(tmpdir(), `nitro-storybook-devicectl-${process.pid}.json`)
  const ran = await capture(['xcrun', 'devicectl', 'list', 'devices', '--json-output', file, '-q'], { allowFailure: true, timeoutMs: 15_000 }).then(() => true, () => false)
  if (!ran || !existsSync(file)) return []
  const { result } = await Bun.file(file).json() as DevicectlList
  await Bun.file(file).delete().catch(() => {})
  return result.devices
    .filter((device) => device.hardwareProperties.reality === 'physical' && /^(iOS|iPadOS)$/.test(device.hardwareProperties.platform ?? ''))
    .map((device): Device => {
      const transport = device.connectionProperties.transportType === 'wired' ? 'wired' : 'network'
      const paired = device.connectionProperties.pairingState === 'paired'
      const reachable = transport === 'wired' || device.connectionProperties.tunnelState === 'connected'
      return {
        platform: 'ios',
        kind: 'phone',
        id: device.hardwareProperties.udid ?? device.identifier,
        name: device.deviceProperties.name,
        running: paired && reachable,
        transport,
        problem: !paired ? 'not paired; connect it with a cable and trust this computer' : !reachable ? 'not reachable; connect it with a cable, or unlock it on the same Wi-Fi' : undefined,
      }
    })
}

export async function bootSimulator(device: Device, log: (message: string) => void) {
  log(`Booting ${device.name}`)
  await capture(['xcrun', 'simctl', 'boot', device.id], { allowFailure: true })
  // Simulator.app shows the booted device; without it the device runs headless.
  await capture(['open', '-a', 'Simulator', '--args', '-CurrentDeviceUDID', device.id], { allowFailure: true })
  await capture(['xcrun', 'simctl', 'bootstatus', device.id, '-b'], { timeoutMs: 180_000 })
  device.running = true
}

// ---------------------------------------------------------------- Android

export function adbBinary(): string {
  const adb = which('adb') ?? sdkTool('platform-tools', 'adb')
  if (adb === undefined) throw new CommandError('adb not found', 'Install the Android SDK platform-tools, or add them to PATH (or set ANDROID_HOME).')
  return adb
}

function sdkTool(directory: string, name: string) {
  for (const sdk of [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, join(homedir(), 'Library', 'Android', 'sdk'), join(homedir(), 'Android', 'Sdk')]) {
    if (sdk === undefined) continue
    const path = join(sdk, directory, name)
    if (existsSync(path)) return path
  }
  return undefined
}

export async function androidDevices(): Promise<Device[]> {
  let adb: string
  try {
    adb = adbBinary()
  } catch {
    return []
  }
  const lines = (await capture([adb, 'devices', '-l'])).split('\n').slice(1).filter((line) => line.trim() !== '')
  const devices = await Promise.all(lines.map(async (line): Promise<Device> => {
    const [serial = '', state = ''] = line.trim().split(/\s+/)
    const model = /model:(\S+)/.exec(line)?.[1]?.replace(/_/g, ' ')
    const emulator = serial.startsWith('emulator-')
    const avd = emulator && state === 'device'
      ? (await capture([adb, '-s', serial, 'emu', 'avd', 'name'], { allowFailure: true, timeoutMs: 5000 })).split('\n')[0]?.trim() || undefined
      : undefined
    return {
      platform: 'android',
      kind: emulator ? 'emulator' : 'phone',
      id: serial,
      name: avd ?? model ?? serial,
      running: state === 'device',
      avd,
      problem: state === 'device' ? undefined : state === 'unauthorized' ? 'unauthorized; accept the USB debugging prompt on the device' : state,
    }
  }))
  const emulator = emulatorBinary()
  const avds = emulator === undefined ? [] : (await capture([emulator, '-list-avds'], { allowFailure: true })).split('\n').map((name) => name.trim()).filter((name) => name !== '' && !name.startsWith('INFO'))
  const runningAvds = new Set(devices.map((device) => device.avd))
  return [...devices, ...avds.filter((avd) => !runningAvds.has(avd)).map((avd): Device => ({ platform: 'android', kind: 'avd', id: avd, name: avd, running: false, avd }))]
}

function emulatorBinary() {
  return sdkTool('emulator', 'emulator') ?? which('emulator')
}

/** Starts an AVD and waits until Android has booted. Returns the running emulator. */
export async function bootEmulator(device: Device, log: (message: string) => void): Promise<Device> {
  const emulator = emulatorBinary()
  if (emulator === undefined) throw new CommandError('The Android emulator is not installed', 'Install it with the Android SDK Manager, or connect a phone with USB debugging on.')
  const adb = adbBinary()
  const before = new Set((await androidDevices()).filter((item) => item.kind === 'emulator').map((item) => item.id))
  log(`Starting the ${device.name} emulator`)
  const child = Bun.spawn([emulator, '-avd', device.id], { stdout: 'ignore', stderr: 'ignore', stdin: 'ignore' })
  child.unref()
  const deadline = Date.now() + 240_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null && child.exitCode !== 0) throw new CommandError(`The ${device.name} emulator exited with ${child.exitCode}`)
    const serial = (await androidDevices()).find((item) => item.kind === 'emulator' && !before.has(item.id) && (item.avd === undefined || item.avd === device.id))?.id
    if (serial !== undefined) {
      const booted = await capture([adb, '-s', serial, 'shell', 'getprop', 'sys.boot_completed'], { allowFailure: true, timeoutMs: 5000 })
      if (booted === '1') return { platform: 'android', kind: 'emulator', id: serial, name: device.name, running: true, avd: device.id }
    }
    await sleep(2000)
  }
  throw new CommandError(`The ${device.name} emulator did not finish booting within 4 minutes`)
}

// ---------------------------------------------------------------- choosing

export async function listDevices(platform?: Platform): Promise<Device[]> {
  const [simulators, phones, android] = await Promise.all([
    platform === 'android' ? [] : iosSimulators(),
    platform === 'android' ? [] : iosPhones(),
    platform === 'ios' ? [] : androidDevices(),
  ])
  return [...simulators, ...phones, ...android]
}

export type Choice = { device: Device; reason: string; boot: boolean }

/**
 * Picks a device. With `selector` (an id, UDID, adb serial, AVD or device name, or `simulator` /
 * `phone` / `emulator`), the match; otherwise the device used last, then a running simulator or
 * emulator, then a USB-connected phone, then a new boot. Never prompts.
 */
export async function chooseDevice(platform: Platform, selector: string | undefined, lastUsed: string | undefined): Promise<Choice> {
  const all = await listDevices(platform)
  if (selector !== undefined) {
    const wanted = selector.toLowerCase()
    const kinds: Record<string, Device['kind'][]> = { simulator: ['simulator'], emulator: ['emulator', 'avd'], phone: ['phone'], device: ['phone'] }
    const byKind = kinds[wanted]
    const matches = byKind !== undefined
      ? all.filter((device) => byKind.includes(device.kind))
      : all.filter((device) => device.id.toLowerCase() === wanted || device.name.toLowerCase() === wanted || device.avd?.toLowerCase() === wanted)
    // Same name on several runtimes or a running and a stopped copy: running first, newest runtime.
    const device = sortByPreference(matches)[0]
    if (device === undefined) {
      throw new CommandError(`No ${platform} device matches "${selector}"`, `Run \`nitro-storybook devices --platform ${platform}\` to see the ids and names.`)
    }
    if (device.problem !== undefined && device.kind === 'phone') throw new CommandError(`${device.name}: ${device.problem}`)
    return { device, reason: 'from --device', boot: !device.running }
  }

  const usable = all.filter((device) => device.running && device.problem === undefined)
  const last = usable.find((device) => device.id === lastUsed)
  if (last !== undefined) return { device: last, reason: 'used last time', boot: false }

  const virtual = sortByPreference(usable.filter((device) => device.kind === 'simulator' || device.kind === 'emulator'))
  if (virtual[0] !== undefined) {
    const others = virtual.length - 1
    return { device: virtual[0], reason: others > 0 ? `${others + 1} running; pass --device to choose another` : 'running', boot: false }
  }
  // A phone only on USB: a Wi-Fi-paired phone in a bag shouldn't win over a simulator.
  const phone = usable.find((device) => device.kind === 'phone' && (device.platform === 'android' || device.transport === 'wired'))
  if (phone !== undefined) return { device: phone, reason: 'connected over USB', boot: false }

  const bootable = sortByPreference(all.filter((device) => device.kind === (platform === 'ios' ? 'simulator' : 'avd')), lastUsed)
  if (bootable[0] !== undefined) return { device: bootable[0], reason: 'none running, so booting one', boot: true }
  throw new CommandError(
    platform === 'ios' ? 'No iOS simulator or connected iPhone' : 'No Android emulator, AVD or connected phone',
    platform === 'ios' ? 'Install a simulator runtime in Xcode (Settings > Components), or connect an iPhone.' : 'Create an AVD in Android Studio (Device Manager), or connect a phone with USB debugging on.',
  )
}

/** Running first; iPhones before iPads; the newest iOS runtime; then the order the tools listed. */
function sortByPreference(devices: Device[], preferred?: string) {
  const version = (device: Device) => Number(/(\d+)\.(\d+)/.exec(device.runtime ?? '')?.slice(1).reduce((major, minor) => `${major}.${minor.padStart(2, '0')}`) ?? 0)
  return [...devices].sort((a, b) =>
    Number(b.id === preferred) - Number(a.id === preferred) ||
    Number(b.running) - Number(a.running) ||
    Number(/iphone/i.test(b.name)) - Number(/iphone/i.test(a.name)) ||
    version(b) - version(a))
}
