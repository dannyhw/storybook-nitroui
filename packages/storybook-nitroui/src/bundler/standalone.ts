/**
 * NitroUI bundler plugin for a standalone Storybook app, listed in `app.json`:
 *
 *   "bundler": { "plugins": ["storybook-nitroui/bundler-plugin"] }
 *
 * In a production bundle with `STORYBOOK_NITROUI_STANDALONE=1` in the environment, it runs `storybook build`
 * and bundles the standalone Storybook entry that build writes instead of the app's entry. Otherwise it
 * does nothing. NitroUI's Xcode build phase and Gradle bundle task run app plugins in Release builds, so
 * an Xcode build configuration or a Gradle product flavor that sets the variable builds the Storybook app.
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type { Plugin } from 'rolldown'

/** Turns the plugin on. `nitro-storybook build-app` sets it; a build configuration or flavor can too. */
export const STANDALONE_ENV = 'STORYBOOK_NITROUI_STANDALONE'
/** Set on the `storybook build` this plugin runs: the builder skips its device bundles and this plugin. */
export const GENERATING_ENV = 'STORYBOOK_NITROUI_GENERATING'

type Context = { root: string; mode: 'development' | 'production' }
type PluginOptions = { configDir?: string }

export function packageBin(root: string, name: string, bin: string) {
  const manifest = createRequire(join(root, 'package.json')).resolve(`${name}/package.json`)
  const { bin: bins } = JSON.parse(readFileSync(manifest, 'utf8')) as { bin: Record<string, string> | string }
  return join(dirname(manifest), typeof bins === 'string' ? bins : bins[bin]!)
}

export function standaloneEnabled(env: Record<string, string | undefined> = process.env) {
  const value = env[STANDALONE_ENV]
  return value !== undefined && value !== '' && value !== '0' && value !== 'false' && value !== 'NO'
}

/** Runs `storybook build` and returns the standalone entry it writes to `.nitro/storybook-build/`. */
export async function buildStandaloneEntry(root: string, configDir: string): Promise<string> {
  const storybook = packageBin(root, 'storybook', 'storybook')
  const args = [storybook, 'build', '--config-dir', configDir, '--output-dir', join(root, '.nitro', 'storybook-build', 'static'), '--quiet', '--disable-telemetry']
  // Bun runs NitroUI's bundler and Storybook's TypeScript sources the same way.
  const code = await new Promise<number | null>((done, fail) => {
    const child = spawn(process.execPath, args, { cwd: root, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, [GENERATING_ENV]: '1' } })
    child.on('error', fail)
    child.on('exit', done)
  })
  if (code !== 0) throw new Error(`storybook-nitroui: storybook build exited with ${code}`)
  const entry = join(root, '.nitro', 'storybook-build', 'standalone.js')
  if (!existsSync(entry)) throw new Error(`storybook-nitroui: storybook build wrote no ${entry}. Check that ${configDir}/main.ts uses the storybook-nitroui framework.`)
  return entry
}

export default function standaloneStorybook(context: Context, options: unknown): Plugin | null {
  if (context.mode !== 'production' || !standaloneEnabled() || process.env[GENERATING_ENV] !== undefined) return null
  const configDir = join(context.root, (options as PluginOptions | undefined)?.configDir ?? '.storybook')
  return {
    name: 'storybook-nitroui:standalone',
    async options(input) {
      const entry = await buildStandaloneEntry(context.root, configDir)
      console.log(`storybook-nitroui: bundling the standalone Storybook entry instead of ${String(input.input)}`)
      return { ...input, input: entry }
    },
  }
}
