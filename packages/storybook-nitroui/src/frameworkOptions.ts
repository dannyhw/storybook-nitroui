import type { Options, StorybookConfig as StorybookConfigBase } from 'storybook/internal/types'

/** The default port of the device dev server (`nitro-ui start` uses 8081). */
export const DEFAULT_DEVICE_PORT = 8082

/** `framework.options` in `.storybook/main.ts`. */
export interface FrameworkOptions {
  /** The dev-only Storybook entry the server bundles instead of the app entry. Relative to the project root. */
  entry?: string
  /**
   * The dev server the app loads Storybook from. Everything is optional; `nitro-storybook ios|android`
   * picks working values when these are unset, and its `--host` / `--device-port` flags override them.
   */
  devServer?: {
    /**
     * The address devices use to reach this computer. Unset: `localhost` for simulators and emulators
     * (Android through `adb reverse`), this computer's network address for a phone on Wi-Fi. `'lan'`
     * always uses the network address. Env: `STORYBOOK_NITROUI_HOST`.
     */
    host?: string
    /** Port of the Bun dev server. Default 8082, or the next free port. Env: `STORYBOOK_NITROUI_PORT`. */
    port?: number
  }
  /** Story opened at launch. Defaults to the last story opened. Env: `STORYBOOK_NITROUI_STORY`. */
  initialStoryId?: string
  /**
   * Load each story file only when it is selected (default). `false` imports every story file at
   * startup; it exists to measure the difference.
   */
  lazyStories?: boolean
  /** Runs the React Compiler on app code, as `app.json` `reactCompiler` does. Defaults to `app.json`. */
  reactCompiler?: boolean
  /**
   * Live, interactive video of each simulator and emulator in the web preview (default `true`). Needs
   * an Apple Silicon Mac and the optional `expo-device-hub` package; Android also needs `ffmpeg` with
   * libx264. Without them, or with `false`, the preview shows a screenshot of the canvas after each render.
   */
  liveVideo?: boolean
  /**
   * Also plug the device into `storybook dev` as a headless runtime (storybook-addon-headless), so
   * agents can drive it with the generic `runtime` toolset (`storybook tools runtime list|render|...`)
   * next to the `nitroui` one. Default `false`. Includes the add-on's preset; do not also list it in `addons`.
   */
  openServices?: boolean
}

/** `.storybook/main.ts`: core's config (stories, addons, ...) with this framework, as web frameworks type it. */
export type StorybookConfig = Omit<StorybookConfigBase, 'framework'> & {
  framework: 'storybook-nitroui' | { name: 'storybook-nitroui'; options?: FrameworkOptions }
}

export const frameworkOptions = async (existing: FrameworkOptions | undefined) => existing ?? {}

/** Environment variables `nitro-storybook` sets on the `storybook dev` it starts; they win over `main.ts`. */
export const ENV = {
  host: 'STORYBOOK_NITROUI_HOST',
  port: 'STORYBOOK_NITROUI_PORT',
  story: 'STORYBOOK_NITROUI_STORY',
  /** Set to `1` by `nitro-storybook ios|android`, which launches the app itself, so Storybook skips the how-to-launch hint. */
  launcher: 'STORYBOOK_NITROUI_LAUNCHER',
} as const

/** `main.ts` options with the environment overrides applied. */
export async function getFrameworkOptions(options: Options): Promise<FrameworkOptions> {
  const framework = await options.presets.apply<{ name: string; options?: FrameworkOptions } | string>('framework')
  const configured = typeof framework === 'string' ? {} : framework?.options ?? {}
  // Through unknown: NitroUI apps type `process.env` for their bundle, not for Node.
  const env = process.env as unknown as Record<string, string | undefined>
  const port = env[ENV.port] === undefined || env[ENV.port] === '' ? configured.devServer?.port : Number(env[ENV.port])
  if (port !== undefined && !(Number.isInteger(port) && port > 0 && port < 65536)) {
    throw new Error(`storybook-nitroui: the device dev server port must be 1-65535, not ${String(port)}`)
  }
  return {
    ...configured,
    devServer: { host: env[ENV.host] || configured.devServer?.host, port },
    initialStoryId: env[ENV.story] || configured.initialStoryId,
  }
}
