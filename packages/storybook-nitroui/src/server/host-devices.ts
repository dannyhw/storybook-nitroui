/**
 * Which simulator, emulator or phone a connected device is, from the host side (simctl, devicectl,
 * adb): screenshots need its UDID or serial, and the web preview, MCP and the test runner show its
 * name.
 *
 * TODO: NitroUI has no JS API for the device's own name (UIDevice.name, Build.MODEL), so the
 * device cannot report it at registration and the host looks it up. That does not name a physical
 * phone that runs without a UDID or serial in its server URL, for example one launched from Xcode.
 */
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { DeviceInfo } from '../remote/protocol.ts'

const run = promisify(execFile)
const UDID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i

type HostDevice = Pick<DeviceInfo, 'key' | 'platform' | 'label' | 'serverURL'>
type Simulator = { udid: string; name: string; state: string }

async function simulators(): Promise<Simulator[]> {
  const { stdout } = await run('xcrun', ['simctl', 'list', 'devices', '--json'], { timeout: 15_000 })
  return Object.values((JSON.parse(stdout) as { devices: Record<string, Simulator[]> }).devices).flat()
}

async function bootedSimulators(): Promise<string[]> {
  return (await simulators()).filter((device) => device.state === 'Booted').map((device) => device.udid)
}

/**
 * Which simulator runs this app: the UDID in the server URL (`/device/<udid>`), else the simulator
 * whose app process was launched with this server URL, else the only booted one.
 */
export async function simulatorFor(device: HostDevice): Promise<string> {
  if (UDID.test(device.label)) return device.label
  const booted = await bootedSimulators()
  const { stdout } = await run('ps', ['-axww', '-o', 'args='], { timeout: 5000 }).catch(() => ({ stdout: '' }))
  const launched = stdout.split('\n')
    .filter((line) => line.includes(`-NitroUIDevServerURL ${device.serverURL}`))
    .map((line) => /CoreSimulator\/Devices\/([0-9A-F-]{36})\//i.exec(line)?.[1])
    .filter((udid): udid is string => udid !== undefined && booted.includes(udid))
  const unique = [...new Set(launched)]
  if (unique.length === 1) return unique[0]!
  if (booted.length === 1) return booted[0]!
  throw new Error(
    `Cannot tell which of ${booted.length} booted simulators runs ${device.key}. ` +
    'Launch the app with -NitroUIDevServerURL http://localhost:<port>/device/<simulator UDID>.',
  )
}

/** `adb` on PATH, else in the Android SDK (as the launcher finds it). */
export function adbBinary(): string {
  for (const sdk of [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, join(homedir(), 'Library', 'Android', 'sdk'), join(homedir(), 'Android', 'Sdk')]) {
    if (sdk === undefined) continue
    const path = join(sdk, 'platform-tools', 'adb')
    if (existsSync(path)) return path
  }
  return 'adb'
}

export async function androidSerialFor(device: HostDevice): Promise<string> {
  const { stdout } = await run(adbBinary(), ['devices'], { timeout: 5000 })
  const serials = stdout.split('\n').slice(1).map((line) => line.split('\t')).filter(([, state]) => state?.trim() === 'device').map(([serial]) => serial!)
  if (serials.includes(device.label)) return device.label
  if (serials.length === 1) return serials[0]!
  throw new Error(`Cannot tell which of ${serials.length} Android devices runs ${device.key}. Launch the app with NitroUIDevServerURL http://localhost:<port>/device/<adb serial>.`)
}

/** A physical iPhone or iPad's name by its UDID (the launcher names phones by it). */
async function iosPhoneName(udid: string): Promise<string | undefined> {
  const directory = await mkdtemp(join(tmpdir(), 'storybook-nitroui-'))
  try {
    const file = join(directory, 'devices.json')
    await run('xcrun', ['devicectl', 'list', 'devices', '--json-output', file, '-q'], { timeout: 15_000 })
    const { result } = JSON.parse(await readFile(file, 'utf8')) as {
      result: { devices: { identifier: string; deviceProperties: { name: string }; hardwareProperties: { udid?: string } }[] }
    }
    return result.devices.find((item) => item.hardwareProperties.udid === udid || item.identifier === udid)?.deviceProperties.name
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

/**
 * The device's name as the launcher shows it: the simulator's or phone's name on iOS, the AVD name
 * of an emulator or the model of a phone on Android. `local` is whether it connected from this
 * computer (a simulator, or through `adb reverse`); only then may a device without an ID in its
 * server URL be matched to the only booted simulator or connected Android device.
 */
export async function hostDeviceName(device: HostDevice, local: boolean): Promise<string | undefined> {
  const unnamed = device.label.startsWith(`${device.platform}-`)
  if (unnamed && !local) return undefined
  if (device.platform === 'ios') {
    if (UDID.test(device.label) || unnamed) {
      const udid = await simulatorFor(device)
      const name = (await simulators()).find((item) => item.udid === udid)?.name
      if (name !== undefined) return name
    }
    return unnamed ? undefined : iosPhoneName(device.label)
  }
  const adb = adbBinary()
  const serial = await androidSerialFor(device)
  // A serial that adb does not list is a phone on another computer or Wi-Fi: do not borrow the only
  // listed device's name for it.
  if (!unnamed && serial !== device.label) return undefined
  // An emulator reached by a TCP serial (`adb connect 127.0.0.1:<port>`) has no `emu` console, so
  // its AVD name comes from the property; a phone has none and is named by its model.
  const query = serial.startsWith('emulator-')
    ? ['-s', serial, 'emu', 'avd', 'name']
    : ['-s', serial, 'shell', 'getprop ro.boot.qemu.avd_name; getprop ro.product.model']
  const { stdout } = await run(adb, query, { timeout: 5000 })
  return stdout.split('\n').map((line) => line.trim()).find((line) => line !== '') || undefined
}

/**
 * The simulator or emulator that runs this app, as `ios:<udid>` or `android:<adb serial>`, for live
 * video. Undefined for a physical iPhone (no simulator tooling can stream it) and for a device the
 * host cannot pick out, with the same rules as `hostDeviceName`.
 */
export async function hostDeviceId(device: HostDevice, local: boolean): Promise<string | undefined> {
  const unnamed = device.label.startsWith(`${device.platform}-`)
  if (unnamed && !local) return undefined
  if (device.platform === 'ios') {
    if (!UDID.test(device.label) && !unnamed) return undefined
    // A phone's devicectl identifier has the same shape as a simulator UDID; only simulators stream.
    const udid = (await simulatorFor(device)).toUpperCase()
    const listed = (await simulators()).find((simulator) => simulator.udid.toUpperCase() === udid)?.udid
    return listed === undefined ? undefined : `ios:${listed}`
  }
  const serial = await androidSerialFor(device)
  if (!unnamed && serial !== device.label) return undefined
  return `android:${serial}`
}
