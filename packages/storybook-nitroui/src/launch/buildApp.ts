/**
 * `nitro-storybook build-app ios|android`: a Release build of the app that opens Storybook, with the
 * stories, docgen and preview compiled in, and no server. For TestFlight, an APK or any build a person
 * installs and browses on their own.
 *
 * It runs the native build with `STORYBOOK_NITROUI_STANDALONE=1`. The `storybook-nitroui/bundler-plugin`
 * entry in `app.json` `bundler.plugins` sees it in NitroUI's Release bundle step, runs `storybook build`
 * and bundles Storybook instead of the app's entry.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { packageBin, STANDALONE_ENV } from '../bundler/standalone.ts'
import { CommandError, stream } from './exec.ts'

export type BuildAppOptions = {
  platform: 'ios' | 'android'
  root: string
  configDir: string
  /** Simulator UDID or adb serial: build, install and launch there. Otherwise build only. */
  device?: string
  /** Android build variant, e.g. a `storybook` build type. Default: app.json `android.releaseVariant`. */
  variant?: string
  /** iOS: an xcconfig with the Storybook app's build settings, such as its bundle identifier. */
  xcconfig?: string
  /** Run this instead of `nitro-ui <platform> --release`, with the same environment. */
  command?: string[]
  json: boolean
  log: (message: string) => void
}

const PLUGIN = 'storybook-nitroui/bundler-plugin'

type AppJson = { bundler?: { plugins?: (string | [string, unknown])[] } }

export async function buildAppCommand(options: BuildAppOptions): Promise<number> {
  const { root, platform, log } = options
  const appJsonPath = join(root, 'app.json')
  if (!existsSync(appJsonPath)) throw new CommandError(`No app.json in ${root}`, 'Run it from the NitroUI app, or pass --project <dir>.')
  const appJson = JSON.parse(readFileSync(appJsonPath, 'utf8')) as AppJson
  const listed = (appJson.bundler?.plugins ?? []).some((entry) => (typeof entry === 'string' ? entry : entry[0]) === PLUGIN)
  if (!listed) {
    throw new CommandError(
      `app.json does not list ${PLUGIN} in bundler.plugins`,
      `Add "bundler": { "plugins": ["${PLUGIN}"] } to app.json. NitroUI's Release bundle step runs it.`,
    )
  }

  if (platform === 'android') {
    // NitroUI's Gradle bundle task belongs to its `:runtime` library, which has only debug and release
    // variants: every non-debuggable app variant, a `storybook` build type included, uses its release
    // bundle. The task doesn't track the environment, `.nitro/**` or workspace packages, so after a build
    // of the app, or a Storybook package change, it would be up to date with the old bundle. Removing its
    // outputs makes it run again. Xcode's bundle phase runs on every build.
    const generated = join(root, '.nitro', 'android', 'runtime-build', 'generated', 'nitroUI')
    for (const kind of ['assets', 'framework']) rmSync(join(generated, kind, 'release'), { recursive: true, force: true })
  }
  const cli = packageBin(root, 'nitro-ui-cli', 'nitro-ui')
  const command = options.command ?? [
    process.execPath, cli, platform, '--release',
    ...(options.device === undefined ? ['--build-only'] : ['--device', options.device]),
    ...(platform === 'android' && options.variant !== undefined ? ['--variant', options.variant] : []),
  ]
  // Gradle passes its environment to the bundle task. Xcode gives build phases build settings rather than
  // its environment, and xcodebuild reads extra build settings from the file in XCODE_XCCONFIG_FILE.
  const env: Record<string, string | undefined> = { ...process.env, [STANDALONE_ENV]: '1' }
  if (platform === 'ios') {
    const xcconfig = join(root, '.nitro', 'storybook-build', 'standalone.xcconfig')
    const includes = [env.XCODE_XCCONFIG_FILE, options.xcconfig === undefined ? undefined : resolve(root, options.xcconfig)]
    for (const file of includes) {
      if (file !== undefined && !existsSync(file)) throw new CommandError(`No xcconfig at ${file}`)
    }
    const lines = includes.filter((file) => file !== undefined).map((file) => `#include "${file}"`)
    mkdirSync(dirname(xcconfig), { recursive: true })
    writeFileSync(xcconfig, `${[...lines, `${STANDALONE_ENV} = 1`].join('\n')}\n`)
    env.XCODE_XCCONFIG_FILE = xcconfig
  }
  log(`Release build with ${STANDALONE_ENV}=1: ${command.map((part) => part.split('/').at(-1)).join(' ')}`)
  await stream(command, { cwd: root, json: options.json, env })
  return 0
}
