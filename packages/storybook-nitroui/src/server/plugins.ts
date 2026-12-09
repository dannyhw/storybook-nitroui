import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import type { Plugin } from 'rolldown'
import { transform } from 'rolldown/utils'
import type { AppPlugins, PluginEntry } from 'nitro-ui-bundler/internal'

const virtualPrefix = 'virtual:storybook-nitroui/'

const virtualModulesProvider = fileURLToPath(import.meta.resolve('../device/virtualModules.ts'))

/**
 * Resolves `virtual:storybook-nitroui/<name>` to the file Node generated, which Rolldown then watches, and
 * makes the Storybook entry import the module that hands them to the device runtime. The import goes on the
 * entry's first line, so its source map keeps its lines.
 */
export function storybookVirtualModules(generatedDirectory: string, entry: string): Plugin {
  return {
    name: 'storybook-nitroui-virtual',
    resolveId(source) {
      if (!source.startsWith(virtualPrefix)) return null
      return join(generatedDirectory, `${source.slice(virtualPrefix.length)}.js`)
    },
    transform: {
      order: 'pre',
      handler(code, id) {
        if (id !== entry) return null
        return { code: `import ${JSON.stringify(virtualModulesProvider)};${code}`, map: null }
      },
    },
  }
}

/** The dev client installs the runtime before app.js runs, so a second copy would replace its console. */
export const clientRuntime: Plugin = {
  name: 'client-runtime',
  resolveId(source) {
    return source === 'nitro-ui-runtime' ? '\0client-runtime' : null
  },
  load(id) {
    return id === '\0client-runtime' ? '' : null
  },
}

/**
 * Copy of `nitro-ui-bundler`'s `refreshPlugin`, which its `internal` entry does not export.
 * TODO: import it from nitro-ui-bundler once it is exported (or a plugin hook exists).
 */
export const refreshPlugin: Plugin = {
  name: 'nitro-react-refresh',
  async transform(source, id) {
    const path = id.replaceAll('\\', '/')
    if (path.includes('/node_modules/') === true || path.includes('/.nitro/') || /\.[jt]sx?$/.test(id) === false) return
    const { code, map, errors } = await transform(id, source, {
      sourcemap: true,
      jsx: { runtime: 'automatic', development: true, refresh: true },
    })
    const error = errors[0]
    if (error != null) this.error(error)
    if (map == null) throw new Error('React Refresh transform did not return a source map.')
    return {
      code: `const $RefreshReg$ = (type, name) => globalThis.__reactRefresh.register(type, ${JSON.stringify(id)} + ' ' + name);\nconst $RefreshSig$ = globalThis.__reactRefresh.createSignatureFunctionForTransform;\n${code}`,
      map: { ...map, mappings: `;;${map.mappings}` },
    }
  },
}

/**
 * `optimizeNitroReexports` is not exported from `nitro-ui-bundler/internal`, so load it from the
 * package source by path. TODO: use a public export when NitroUI adds one.
 */
export async function optimizeNitroReexports(): Promise<Plugin> {
  const bundlerDirectory = dirname(fileURLToPath(import.meta.resolve('nitro-ui-bundler/package.json')))
  const module = await import(join(bundlerDirectory, 'src/optimizeNitroReexports.ts')) as { optimizeNitroReexports: () => Plugin }
  return module.optimizeNitroReexports()
}

export function serverArguments() {
  const { values } = parseArgs({
    options: {
      root: { type: 'string' },
      entry: { type: 'string' },
      'app-entry': { type: 'string' },
      generated: { type: 'string' },
      'react-compiler': { type: 'string' },
      port: { type: 'string' },
      host: { type: 'string' },
      output: { type: 'string' },
      platform: { type: 'string' },
      plugins: { type: 'string' },
    },
  })
  const { root, entry, generated } = values
  if (root === undefined || entry === undefined || generated === undefined) {
    throw new Error('Start this server through the storybook-nitroui builder (storybook dev).')
  }
  return {
    root,
    entry,
    appEntry: values['app-entry'] ?? entry,
    generated,
    reactCompiler: values['react-compiler'] !== 'false',
    port: Number(values.port ?? 8082),
    host: values.host,
    output: values.output,
    platform: values.platform,
    appPlugins: { root, entries: pluginEntries(values.plugins ?? '[]') } satisfies AppPlugins,
  }
}

/** app.json `bundler.plugins`: module specifiers, or `[specifier, options]` pairs, as `nitro-ui start` reads them. */
function pluginEntries(json: string): PluginEntry[] {
  const entries: unknown = JSON.parse(json)
  if (!Array.isArray(entries)) throw new Error('storybook-nitroui: app.json bundler.plugins must be an array.')
  return entries.map((entry: unknown): PluginEntry => {
    if (typeof entry === 'string' && entry !== '') return entry
    if (Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string' && entry[0] !== '') return [entry[0], entry[1]]
    throw new Error(`storybook-nitroui: app.json bundler.plugins has an unexpected entry ${JSON.stringify(entry)}. Use a module specifier or [specifier, options].`)
  })
}
