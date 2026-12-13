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
    openServices?: { token: string }
  }
}
declare module 'virtual:storybook-nitroui/open-services' {
  export const startOpenServices: typeof import('../remote/openServices').startOpenServices | undefined
}

// Globals of the device runtime (runtime.ts, ui/perf.ts). Declared here rather than with `declare global`,
// so they stay out of the published declarations and out of apps' global scope.
declare var __STORYBOOK_NITROUI__: import('./runtime').StorybookRuntime | undefined
declare var __STORYBOOK_NITROUI_HOT__: ((name: string, exports: Record<string, unknown>) => void) | undefined
declare var __STORYBOOK_NITROUI_RENDERS__: (() => Record<string, number>) | undefined
declare var FEATURES: Record<string, unknown> | undefined
