// Modules the storybook-nitroui builder generates in Node (see src/builder/codegen.ts).
declare module 'virtual:storybook-nitroui/index' {
  import type { StoryIndex } from 'storybook/internal/types'
  export const storyIndex: StoryIndex
}
declare module 'virtual:storybook-nitroui/importers' {
  export const importers: Record<string, () => unknown>
}
declare module 'virtual:storybook-nitroui/argtypes' {
  import type { StrictArgTypes } from 'storybook/internal/types'
  /** Docgen argTypes from core's `core/docgen` service, keyed by component id. */
  export const docgenArgTypes: Record<string, StrictArgTypes>
}
declare module 'virtual:storybook-nitroui/project-annotations' {
  import type { ModuleExports } from 'storybook/internal/types'
  export const projectAnnotations: ModuleExports[]
}
declare module 'virtual:storybook-nitroui/config' {
  export const config: {
    initialStoryId?: string
    features: Record<string, unknown>
    frameworkOptions: Record<string, unknown>
    mainConfig?: string
    remote?: { port: number; token: string }
  }
}
