import type { Options } from 'storybook/internal/types'

/** `framework.options` in `.storybook/main.ts`. */
export interface FrameworkOptions {
  /** The dev-only Storybook entry the server bundles instead of the app entry. Relative to the project root. */
  entry?: string
  /** Port of the Bun dev server the NitroUI launcher connects to. Defaults to 8082 (`nitro-ui start` uses 8081). */
  port?: number
  /** Story opened at launch. Defaults to the story list. */
  initialStoryId?: string
  /**
   * Load each story file only when it is selected (default). `false` imports every story file at
   * startup; it exists to measure the difference.
   */
  lazyStories?: boolean
  /** Runs the React Compiler on app code, as `app.json` `reactCompiler` does. Defaults to `app.json`. */
  reactCompiler?: boolean
}

export interface StorybookConfig {
  framework: 'storybook-nitroui' | { name: 'storybook-nitroui'; options?: FrameworkOptions }
}

export const frameworkOptions = async (existing: FrameworkOptions | undefined) => existing ?? {}

export async function getFrameworkOptions(options: Options): Promise<FrameworkOptions> {
  const framework = await options.presets.apply<{ name: string; options?: FrameworkOptions } | string>('framework')
  return typeof framework === 'string' ? {} : framework?.options ?? {}
}
