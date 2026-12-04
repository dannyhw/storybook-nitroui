/** `nitro-storybook init`: adds the `.storybook` files and package scripts to a NitroUI app. */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CommandError, stream } from './exec.ts'
import type { Output } from './run.ts'
import { stateDirectory } from './state.ts'
import { includeConfigDir } from './tsconfig.ts'
import { updateAgentInstructions } from './agents.ts'

const MAIN = `import type { StorybookConfig } from 'storybook-nitroui'

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.tsx'],
  framework: {
    name: 'storybook-nitroui',
    // Optional. \`nitro-storybook ios|android\` picks free ports and the right host by itself.
    options: {
      // devServer: { host: 'lan', port: 8082 },
    },
  },
}

export default config
`

const PREVIEW = `import type { Preview } from 'storybook-nitroui'

const preview: Preview = {
  parameters: {
    layout: 'centered',
  },
}

export default preview
`

const ENTRY = `// Dev-only entry: Storybook bundles this file instead of src/index.tsx, so it never enters the
// app's own (release) bundle.
import { registerApp } from 'nitro-ui-renderer'
import { Storybook } from 'storybook-nitroui/device'

registerApp(Storybook)
`

// The example \`storybook init\` adds on web, for apps that have no stories yet.
const EXAMPLE_COMPONENT = `import { useMemo } from 'react'
import { TapGestureRecognizer, Text, View } from 'nitro-ui-renderer'

export type ButtonProps = {
  /** Text shown in the button. */
  label: string
  /** Visual style. */
  variant?: 'primary' | 'secondary'
  /** Ignores taps and dims the button. */
  disabled?: boolean
  /** Called when the button is tapped. */
  onPress?: () => void
}

/** A tappable button built from NitroUI primitives. */
export function Button({ label, variant = 'primary', disabled = false, onPress }: ButtonProps) {
  const tap = useMemo(() => {
    const recognizer = new TapGestureRecognizer()
    recognizer.onTap = () => {
      if (!disabled) onPress?.()
    }
    return [recognizer]
  }, [disabled, onPress])
  return (
    <View
      gestureRecognizers={tap}
      layout={{ paddingVertical: 12, paddingHorizontal: 20 }}
      style={{ background: variant === 'primary' ? 0x007affff : 0xe5e5eaff, cornerRadius: 12, opacity: disabled ? 0.4 : 1 }}
    >
      <Text fontSize={17} fontWeight="semibold" color={variant === 'primary' ? 0xffffffff : 0x000000ff}>{label}</Text>
    </View>
  )
}
`

const EXAMPLE_STORIES = `import type { Meta, StoryObj } from 'storybook-nitroui'
import { Button } from './Button'

const meta = {
  title: 'Example/Button',
  component: Button,
  args: { label: 'Continue', variant: 'primary', disabled: false },
  argTypes: { onPress: { action: 'pressed' } },
} satisfies Meta<typeof Button>

export default meta
type Story = StoryObj<typeof meta>

export const Primary: Story = {}
export const Secondary: Story = { args: { variant: 'secondary', label: 'Cancel' } }
export const Disabled: Story = { args: { disabled: true } }
`

/** This package's version and peer dependency pins, so init installs the versions it was built with. */
function ownManifest() {
  return JSON.parse(readFileSync(fileURLToPath(import.meta.resolve('../../package.json')), 'utf8')) as { version: string; peerDependencies: Record<string, string> }
}

type PackageManager = 'bun' | 'npm' | 'pnpm' | 'yarn'

const LOCKFILES: [string, PackageManager][] = [
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['package-lock.json', 'npm'],
]

/** Like core's `storybook init`: the closest lockfile, else the package manager running init, else Bun (NitroUI's). */
function detectPackageManager(root: string): PackageManager {
  for (let directory = root; ; directory = dirname(directory)) {
    const found = LOCKFILES.find(([lockfile]) => existsSync(join(directory, lockfile)))
    if (found !== undefined) return found[1]
    if (dirname(directory) === directory) break
  }
  const agent = process.env.npm_config_user_agent?.split('/')[0]
  return agent === 'npm' || agent === 'pnpm' || agent === 'yarn' || agent === 'bun' ? agent : 'bun'
}

function addCommand(packageManager: PackageManager, packages: string[], dev: boolean) {
  const add = packageManager === 'npm' ? ['npm', 'install'] : [packageManager, 'add']
  // npm saves `^` ranges by default (and any package manager can be set to with a save prefix).
  const exact = packageManager === 'npm' || packageManager === 'pnpm' ? '--save-exact' : '--exact'
  return [...add, ...(dev ? ['-D'] : []), exact, ...packages]
}

/** What create-storybook adds to .gitignore: `storybook build` output and Storybook's log files. */
const GITIGNORE = ['*storybook.log', 'storybook-static']

function updateGitignore(root: string): string[] {
  const path = join(root, '.gitignore')
  if (!existsSync(path)) return []
  const contents = readFileSync(path, 'utf8')
  const lines = new Set(contents.split(/\r?\n/).map((line) => line.trim().replace(/^\//, '').replace(/\/$/, '')))
  const missing = GITIGNORE.filter((entry) => !lines.has(entry) && !(entry.endsWith('.log') && lines.has('*.log')))
  if (missing.length > 0) writeFileSync(path, `${contents}${contents === '' || contents.endsWith('\n') ? '' : '\n'}\n# Storybook\n${missing.join('\n')}\n`)
  return missing
}

function hasStories(directory: string): boolean {
  if (!existsSync(directory)) return false
  return readdirSync(directory, { withFileTypes: true }).some((entry) =>
    entry.isDirectory()
      ? entry.name !== 'node_modules' && hasStories(join(directory, entry.name))
      : /\.stories\.[jt]sx?$/.test(entry.name))
}

const SCRIPTS: Record<string, string> = {
  // storybook-nitroui pins an exact Storybook version, so Storybook's "new version available, run
  // storybook upgrade" message only suggests an upgrade that breaks the pin.
  'storybook': 'storybook dev --no-version-updates',
  'storybook:ios': 'nitro-storybook ios',
  'storybook:android': 'nitro-storybook android',
  'build-storybook': 'storybook build',
}

// Native views must be direct dependencies of the app for `nitro-ui prepare` to link them.
const DEPENDENCIES = ['storybook-nitroui-controls', 'storybook-nitroui-containers', 'nitro-mmkv']
const DEV_DEPENDENCIES = ['storybook', 'storybook-nitroui']

export async function initCommand(root: string, configDir: string, options: { skipInstall: boolean; verbose?: boolean }, out: Output) {
  const manifestPath = join(root, 'package.json')
  if (!existsSync(join(root, 'app.json')) || !existsSync(manifestPath)) {
    throw new CommandError(`${root} is not a NitroUI app (no app.json or package.json)`, 'Run from the app directory, or pass --project <dir>.')
  }
  const created: string[] = []
  mkdirSync(configDir, { recursive: true })
  for (const [name, contents] of [['main.ts', MAIN], ['preview.tsx', PREVIEW], ['index.tsx', ENTRY]] as const) {
    const path = join(configDir, name)
    if (existsSync(path) || (name === 'main.ts' && ['main.js', 'main.mjs', 'main.mts'].some((other) => existsSync(join(configDir, other))))) continue
    writeFileSync(path, contents)
    created.push(relative(root, path))
  }

  // So the app's `typecheck` covers .storybook (create-nitro-ui's tsconfig includes only `src`).
  const tsconfig = includeConfigDir(root, configDir)

  // Only for apps without stories, so running init again or on an existing project adds nothing.
  const exampleDir = join(root, 'src', 'stories')
  if (!hasStories(join(root, 'src')) && !existsSync(exampleDir)) {
    mkdirSync(exampleDir, { recursive: true })
    for (const [name, contents] of [['Button.tsx', EXAMPLE_COMPONENT], ['Button.stories.tsx', EXAMPLE_STORIES]] as const) {
      writeFileSync(join(exampleDir, name), contents)
      created.push(relative(root, join(exampleDir, name)))
    }
  }

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { scripts?: Record<string, string>; dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
  const added: string[] = []
  manifest.scripts ??= {}
  for (const [name, command] of Object.entries(SCRIPTS)) {
    if (manifest.scripts[name] !== undefined) continue
    manifest.scripts[name] = command
    added.push(name)
  }
  if (added.length > 0) writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  const ignored = updateGitignore(root)

  // Exact versions: Storybook and NitroUI are pinned, and the three storybook-nitroui packages share one.
  const { version, peerDependencies } = ownManifest()
  const pin = (name: string) => `${name}@${name.startsWith('storybook-nitroui') ? version : peerDependencies[name] ?? 'latest'}`
  const has = (name: string) => manifest.dependencies?.[name] !== undefined || manifest.devDependencies?.[name] !== undefined
  const packageManager = detectPackageManager(root)
  // What core's `storybook init` does for its skills: a section for coding agents in AGENTS.md. It is
  // optional, so a file it can't write is a warning, as in core, and the rest of init still runs.
  let agents: ReturnType<typeof updateAgentInstructions> = []
  let agentsError: string | undefined
  try {
    agents = updateAgentInstructions(root, packageManager)
  } catch (error) {
    agentsError = error instanceof Error ? error.message : String(error)
  }
  const installs = [
    { packages: DEPENDENCIES.filter((name) => !has(name)).map(pin), dev: false },
    { packages: DEV_DEPENDENCIES.filter((name) => !has(name)).map(pin), dev: true },
  ].filter(({ packages }) => packages.length > 0).map(({ packages, dev }) => addCommand(packageManager, packages, dev))
  const install = installs.map((command) => command.join(' '))

  out.event('tsconfig', tsconfig)
  out.event('init', { created, scripts: added, gitignore: ignored, agents, ...(agentsError === undefined ? {} : { agentsError }), install, packageManager, skipInstall: options.skipInstall })
  for (const file of created) out.log(`Created ${file}`)
  if (tsconfig.status === 'added') out.log(`Added ${tsconfig.pattern} to the tsconfig.json include`)
  if (added.length > 0) out.log(`Added scripts: ${added.join(', ')}`)
  if (ignored.length > 0) out.log(`Added to .gitignore: ${ignored.join(', ')}`)
  if (agentsError !== undefined) out.log(`Warning: could not add the storybook-nitroui section for coding agents to AGENTS.md (${agentsError})`)
  for (const { file, change } of agents) out.log(`${change === 'added' ? 'Added a' : 'Updated the'} storybook-nitroui section for coding agents ${change === 'added' ? 'to' : 'in'} ${file}`)
  const changed = created.length > 0 || tsconfig.status === 'added' || added.length > 0 || ignored.length > 0 || agents.length > 0 || install.length > 0
  if (!changed) out.log('Already set up')
  // Not a change: init left the file alone, so the user may want to add the pattern themselves.
  if (tsconfig.status === 'skipped') out.log(`Not changing tsconfig.json: ${tsconfig.reason}. To type-check Storybook's files, include ${tsconfig.pattern}`)
  if (install.length > 0 && options.skipInstall) {
    out.log(`Install the packages: ${install.join(' && ')}`)
  } else if (installs.length > 0) {
    // Each install runs the app's postinstall (`nitro-ui prepare`), whose codegen output is kilobytes
    // that matter only when it fails. It goes to a log, as native build output does, unless --verbose;
    // a failure still shows the error lines and the tail.
    const log = options.verbose === true ? undefined : join(stateDirectory(root), 'install.log')
    if (log !== undefined) {
      mkdirSync(dirname(log), { recursive: true })
      writeFileSync(log, '')
    }
    for (const command of installs) {
      out.log(`Installing: ${command.join(' ')}`)
      try {
        await stream(command, { cwd: root, json: out.json, log })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        throw new CommandError(`Installing the packages failed: ${message}`, `Install them yourself: ${install.join(' && ')}${log === undefined ? '' : `\n  Full output: ${log}`}`)
      }
    }
    if (log !== undefined) out.log(`Installed (output in ${relative(root, log)})`)
  }
  out.log(`Then run: ${packageManager} run storybook:ios   (or storybook:android)`)
  return 0
}
