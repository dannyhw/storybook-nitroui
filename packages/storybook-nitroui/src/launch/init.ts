/** `nitro-storybook init`: adds the `.storybook` files and package scripts to a NitroUI app. */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CommandError } from './exec.ts'
import type { Output } from './run.ts'
import { includeConfigDir } from './tsconfig.ts'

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

/** The Storybook version this package is built for (its `storybook` peer dependency). */
function storybookVersion() {
  const manifest = JSON.parse(readFileSync(fileURLToPath(import.meta.resolve('../../package.json')), 'utf8')) as { peerDependencies?: Record<string, string> }
  return manifest.peerDependencies?.storybook ?? 'latest'
}

function hasStories(directory: string): boolean {
  if (!existsSync(directory)) return false
  return readdirSync(directory, { withFileTypes: true }).some((entry) =>
    entry.isDirectory()
      ? entry.name !== 'node_modules' && hasStories(join(directory, entry.name))
      : /\.stories\.[jt]sx?$/.test(entry.name))
}

const SCRIPTS: Record<string, string> = {
  'storybook': 'storybook dev',
  'storybook:ios': 'nitro-storybook ios',
  'storybook:android': 'nitro-storybook android',
  'build-storybook': 'storybook build',
}

const DEPENDENCIES = ['storybook-nitroui-controls', 'storybook-nitroui-containers', 'nitro-mmkv']
const DEV_DEPENDENCIES = ['storybook', 'storybook-nitroui']

export function initCommand(root: string, configDir: string, out: Output) {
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
  out.event('tsconfig', tsconfig)
  if (tsconfig.status === 'added') out.log(`Added ${tsconfig.pattern} to the tsconfig.json include`)
  if (tsconfig.status === 'skipped') out.log(`Not changing tsconfig.json: ${tsconfig.reason}. To type-check Storybook's files, include ${tsconfig.pattern}`)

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

  const has = (name: string) => manifest.dependencies?.[name] !== undefined || manifest.devDependencies?.[name] !== undefined
  const missing = DEPENDENCIES.filter((name) => !has(name))
  const missingDev = DEV_DEPENDENCIES.filter((name) => !has(name)).map((name) => (name === 'storybook' ? `storybook@${storybookVersion()}` : name))
  // Docgen needs TypeScript 6's compiler API; TypeScript 7 (what new NitroUI apps get) has none.
  const typescript = manifest.devDependencies?.typescript ?? manifest.dependencies?.typescript
  if (typescript === undefined || !/typescript6|^[~^]?6\./.test(typescript)) {
    missingDev.push('typescript@npm:@typescript/typescript6@^6.0.2', '@typescript/native@npm:typescript@7.0.2')
  }
  const install = [
    ...(missing.length > 0 ? [`bun add ${missing.join(' ')}`] : []),
    ...(missingDev.length > 0 ? [`bun add -d ${missingDev.join(' ')}`] : []),
  ]

  out.event('init', { created, scripts: added, install })
  for (const file of created) out.log(`Created ${file}`)
  if (added.length > 0) out.log(`Added scripts: ${added.join(', ')}`)
  if (created.length === 0 && added.length === 0) out.log('Already set up')
  if (install.length > 0) out.log(`Install the packages: ${install.join(' && ')}`)
  out.log('Then run: bun run storybook:ios   (or storybook:android)')
  return 0
}
