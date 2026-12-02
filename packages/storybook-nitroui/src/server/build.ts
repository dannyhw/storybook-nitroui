/**
 * Static flow: bundles the Storybook entry for each platform into one script per platform, the
 * same shape the NitroUI launcher loads from a dev server. `storybook-nitroui serve` serves them
 * without Node, Storybook or a bundler running.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { build } from 'rolldown'
import { inlinePlatform, nativeAssets, reactCompiler, type BundlePlatform } from 'nitro-ui-bundler/internal'
import { optimizeNitroReexports, serverArguments, storybookVirtualModules } from './plugins.ts'

const options = serverArguments()
if (options.output === undefined) throw new Error('Pass --output <directory>.')
const output = options.output
const platforms: BundlePlatform[] = options.platform === 'ios' || options.platform === 'android' ? [options.platform] : ['ios', 'android']
await mkdir(output, { recursive: true })

for (const platform of platforms) {
  const started = performance.now()
  const result = await build({
    input: options.entry,
    plugins: [
      storybookVirtualModules(options.generated),
      inlinePlatform(platform),
      // Images are embedded for the dev server path, so the bundle can load them from /assets.
      nativeAssets(options.appEntry, { devServer: { images: new Map() } }),
      await optimizeNitroReexports(),
      ...(options.reactCompiler ? [reactCompiler()] : []),
    ],
    platform: 'neutral',
    resolve: { mainFields: ['module', 'main'] },
    // No HMR in a static bundle; the generated modules check `import.meta.hot`.
    transform: { define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', 'import.meta.hot': 'undefined' } },
    onLog(level, log, handler) {
      handler(log.code === 'UNRESOLVED_IMPORT' ? 'error' : level, log)
    },
    write: false,
    output: { format: 'iife', codeSplitting: false, minify: true },
  })
  const chunk = result.output[0]
  const file = join(output, `storybook.${platform}.js`)
  await writeFile(file, chunk.code)
  console.log(`storybook-nitroui: ${file} (${(chunk.code.length / 1024).toFixed(0)} KiB) in ${(performance.now() - started).toFixed(0)} ms`)
}
