// The providers import this module before the generated ones, and those import the project's preview
// files and Storybook core, which need the shims installed first.
import './shims'
import type { ModuleExports, StoryIndex, StrictArgTypes } from 'storybook/internal/types'

/** The modules the builder generates from the project: the index, story loaders, docgen, preview files and config. */
export type GeneratedModules = {
  storyIndex: StoryIndex
  importers: Record<string, () => unknown>
  docgenArgTypes: Record<string, StrictArgTypes>
  projectAnnotations: ModuleExports[]
  config: {
    initialStoryId?: string
    features: Record<string, unknown>
    frameworkOptions: Record<string, unknown>
    mainConfig?: string
    remote?: { port: number; token: string }
  }
}

let modules: GeneratedModules | undefined

/**
 * Hands the generated modules to the runtime. `storybook dev` and `storybook build` call it from the
 * builder's virtual modules; a standalone app build calls it from files on disk.
 */
export function provideGeneratedModules(generated: GeneratedModules) {
  modules = generated
}

export function generatedModules(): GeneratedModules {
  if (modules === undefined) {
    throw new Error('storybook-nitroui: the generated modules are missing. Bundle the Storybook entry with `storybook dev`, `storybook build` or `nitro-storybook build-app`.')
  }
  return modules
}
