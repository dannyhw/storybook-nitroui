/** `nitro-storybook init`: adds the `.storybook` files and package scripts to a NitroUI app. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { CommandError } from './exec.ts'
import type { Output } from './run.ts'

const MAIN = `import type { StorybookConfig } from 'storybook-nitroui'

const config: StorybookConfig & { stories: string[] } = {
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
    nitroui: { layout: 'centered' },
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
  const missingDev = DEV_DEPENDENCIES.filter((name) => !has(name))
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
