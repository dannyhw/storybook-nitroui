#!/usr/bin/env bun
/**
 * `nitro-storybook` (also installed as `storybook-nitroui`).
 *
 *   nitro-storybook ios|android   Storybook on a device, from one command
 *   nitro-storybook devices       List simulators, emulators and phones
 *   nitro-storybook status|stop   This project's running Storybook
 *   nitro-storybook init          Add .storybook files and scripts to a NitroUI app
 *   nitro-storybook test          Render stories on a device as tests
 *   nitro-storybook serve [dir]   Serve a `storybook build` to devices
 *   nitro-storybook build-app     A standalone Release app that opens Storybook
 */
import { resolve } from 'node:path'
import { parseArgs, styleText } from 'node:util'
import { CommandError } from './launch/exec.ts'

const USAGE = `Usage: nitro-storybook <command> [options]

Commands
  ios, android        Start Storybook, build and install the app if native code changed, and open it
                      on a device. Reuses this project's running Storybook. Ctrl+C stops what it started.
  devices             List simulators, emulators and phones (--platform ios|android)
  status              Show this project's running Storybooks and their connected devices
  stop                Stop this project's running Storybooks (--port to pick one)
  init                Add .storybook/{main.ts,preview.tsx,index.tsx}, package scripts and an example
                      story, and install the packages with the app's package manager (--skip-install
                      to only print the command). The install output goes to
                      .nitro/storybook-nitroui/install.log; --verbose shows it
  test                Render stories on a device as tests (nitro-storybook test --help)
  serve [dir]         Serve a \`storybook build\` output to devices (--port, default 8083)
  build-app <ios|android>
                      A Release build of the app that opens Storybook with every story compiled in and
                      no server. Needs storybook-nitroui/bundler-plugin in app.json bundler.plugins.
                      --device <UDID|serial> also installs and launches it. --variant picks the Android
                      variant and --xcconfig adds iOS build settings, for a separate app identity.
                      After --, a command to run instead of \`nitro-ui <platform> --release\`
                      (xcodebuild archive, fastlane, gradle bundleRelease), with the same settings

Options for ios and android (all optional)
  --device <selector>   Device name, UDID, adb serial or AVD, or simulator|phone|emulator.
                        Default: the device used last, a running simulator/emulator, a USB phone,
                        else it boots one. See \`nitro-storybook devices\`.
  --story <id>          Open this story, e.g. eventcard--sold-out
  --port <n>            Storybook (web) port. Default 6006, or the next free one
  --device-port <n>     Device dev server port. Default devServer.port in main.ts, 8082, or the next free one
  --host <host|lan>     Address devices use to reach this computer. Default devServer.host in main.ts,
                        else localhost (simulators, emulators, USB Android) or the network address (iPhone)
  --url <url>           Use the Storybook already running at this URL; start nothing
  --new                 Start a new Storybook even if one is running for this project
  --rebuild             Build and install the app even if native code is unchanged
  --no-build            Skip building and installing; launch the installed app
  --team <id>           Apple development team for building to an iPhone or iPad
  --detach              Leave Storybook running in the background and exit once the device is ready
                        (log in .nitro/storybook-nitroui/); stop it with \`nitro-storybook stop\`
  --open                Also open the web Storybook in the browser
  --verbose, -v         Show the native build output (default: .nitro/storybook-nitroui/build-*.log)
  --timeout <s>         How long to wait for Storybook and the device (default 300). A native build is
                        not limited by it: a cold one takes several minutes
  --project <dir>       The NitroUI app directory (default: the current directory)
  --config-dir <dir>    Storybook config directory (default: <project>/.storybook)
  --json                Print one JSON event per line on stdout (device, booted, storybook, building,
                        built, installed, launched, connected, story, ready, error); logs go to stderr
  -- <args>             Passed to \`storybook dev\`

Examples
  nitro-storybook ios
  nitro-storybook android --device Pixel_9 --story eventcard--sold-out
  nitro-storybook ios --device phone --host lan --team ABCDE12345
  nitro-storybook ios --detach --json      # for scripts and agents: returns once ready
`

const argv = process.argv.slice(2)
const command = argv[0]

async function main(): Promise<number> {
  if (command === 'test') {
    const { main: test } = await import('./test-runner/cli.ts')
    return await test(argv.slice(1))
  }
  if (command === undefined || command === 'help' || command === '--help' || command === '-h') {
    console.log(USAGE)
    return 0
  }

  const separator = argv.indexOf('--')
  const own = separator === -1 ? argv.slice(1) : argv.slice(1, separator)
  const passthrough = separator === -1 ? [] : argv.slice(separator + 1)
  const { values, positionals } = parseArgs({
    args: own,
    allowPositionals: true,
    strict: true,
    options: {
      device: { type: 'string' },
      story: { type: 'string' },
      port: { type: 'string' },
      'device-port': { type: 'string' },
      host: { type: 'string' },
      url: { type: 'string' },
      new: { type: 'boolean', default: false },
      rebuild: { type: 'boolean', default: false },
      'no-build': { type: 'boolean', default: false },
      team: { type: 'string' },
      detach: { type: 'boolean', default: false },
      open: { type: 'boolean', default: false },
      timeout: { type: 'string' },
      project: { type: 'string' },
      'config-dir': { type: 'string' },
      platform: { type: 'string' },
      variant: { type: 'string' },
      xcconfig: { type: 'string' },
      json: { type: 'boolean', default: false },
      verbose: { type: 'boolean', short: 'v', default: false },
      'skip-install': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  })
  if (values.help) {
    console.log(USAGE)
    return 0
  }
  const { output, run, devicesCommand, statusCommand, stopCommand, projectRoot } = await import('./launch/run.ts')
  const out = output(values.json)
  const root = projectRoot(values.project)
  const configDir = resolve(root, values['config-dir'] ?? '.storybook')
  const number = (name: string, value: string | undefined) => {
    if (value === undefined) return undefined
    const parsed = Number(value)
    if (!Number.isInteger(parsed) || parsed <= 0) throw new CommandError(`--${name} must be a positive whole number, not "${value}"`)
    return parsed
  }

  try {
    switch (command) {
      case 'ios':
      case 'android':
        if (values['no-build'] && values.rebuild) throw new CommandError('Use either --rebuild or --no-build')
        return await run({
          platform: command,
          root,
          configDir,
          device: values.device,
          port: number('port', values.port),
          devicePort: number('device-port', values['device-port']),
          host: values.host,
          url: values.url,
          story: values.story,
          rebuild: values.rebuild,
          skipBuild: values['no-build'],
          verbose: values.verbose,
          team: values.team,
          fresh: values.new,
          detach: values.detach,
          open: values.open,
          timeoutMs: (number('timeout', values.timeout) ?? 300) * 1000,
          storybookArgs: passthrough,
        }, out)
      case 'devices': {
        const platform = values.platform
        if (platform !== undefined && platform !== 'ios' && platform !== 'android') throw new CommandError('--platform must be ios or android')
        return await devicesCommand(platform, out)
      }
      case 'status':
        return await statusCommand(root, out)
      case 'stop':
        return await stopCommand(root, number('port', values.port), out)
      case 'init': {
        const { initCommand } = await import('./launch/init.ts')
        return await initCommand(root, configDir, { skipInstall: values['skip-install'], verbose: values.verbose }, out)
      }
      case 'build-app': {
        const platform = positionals[0]
        if (platform !== 'ios' && platform !== 'android') throw new CommandError('Usage: nitro-storybook build-app ios|android [--device <id>] [--variant <name>] [--xcconfig <file>] [-- <command>]')
        const { buildAppCommand } = await import('./launch/buildApp.ts')
        return await buildAppCommand({
          platform,
          root,
          configDir,
          device: values.device,
          variant: values.variant,
          xcconfig: values.xcconfig,
          command: passthrough.length > 0 ? passthrough : undefined,
          json: values.json,
          log: (message) => out.log(message),
        })
      }
      case 'serve': {
        const { serveCommand } = await import('./launch/serve.ts')
        serveCommand(positionals[0] ?? 'storybook-static', number('port', values.port) ?? 8083)
        return await new Promise<number>(() => {})
      }
      default:
        throw new CommandError(`Unknown command "${command}"`, 'Run nitro-storybook --help.')
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const hint = error instanceof CommandError ? error.hint : undefined
    out.event('error', { message, hint })
    if (!values.json) {
      console.error(styleText('red', `nitro-storybook: ${message}`, { stream: process.stderr }))
      if (hint !== undefined) console.error(`  ${hint}`)
    }
    return 1
  }
}

main().then((code) => process.exit(code), (error: unknown) => {
  // Bad arguments from parseArgs land here.
  console.error(`nitro-storybook: ${error instanceof Error ? error.message : String(error)}\nRun nitro-storybook --help.`)
  process.exit(2)
})
