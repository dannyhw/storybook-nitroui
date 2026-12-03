import type { ReactNode } from 'react'
import { useColorScheme, View } from 'nitro-ui-renderer'
import { PreviewContainer } from 'storybook-nitroui-containers'
import type { Globals, Parameters, StoryContext } from 'storybook/internal/types'
import { useStore } from '../../Store.ts'
import { canvasInsets } from './canvasInsets.ts'
import { environmentGlobals, resolveEnvironment } from './environment.ts'

// Project annotations the device adds around the user's `.storybook/preview.tsx`. Core's own
// annotations (actions from argTypes, `fn()` spies logged as actions, test loaders, ...) are
// prepended by the StoryStore itself; these add what the device needs on top: the default control
// matchers and the environment globals applied natively.

/**
 * Composed before the project's annotations: the project overrides every value here, and because
 * `composeConfigs` reverses the module order for decorators, the environment decorator wraps every
 * project decorator.
 */
export const deviceAnnotations = {
  parameters: {
    // The matchers `storybook init` writes into new projects' preview files.
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
  } satisfies Parameters,
  initialGlobals: environmentGlobals as Globals,
  decorators: [
    (Story: () => ReactNode, context: StoryContext) => (
      <EnvironmentFrame globals={context.globals} parameters={context.parameters}>
        <Story />
      </EnvironmentFrame>
    ),
  ],
}

type StoryLayout = 'centered' | 'fullscreen' | 'padded'

/** Web Storybook's `layout` parameter: padding matches web's 1rem, and `padded` is the default. */
const layouts = {
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  padded: { flex: 1, padding: 16 },
  fullscreen: { flex: 1 },
} as const

function storyLayout(parameters: Parameters): StoryLayout {
  // `nitroui.layout` is the deprecated spelling that `nitro-storybook init` 0.1.0 wrote; the standard
  // parameter wins, so a story's `layout` overrides a project-level `nitroui.layout`.
  const layout: unknown = parameters.layout ?? parameters.nitroui?.layout
  return layout === 'centered' || layout === 'fullscreen' ? layout : 'padded'
}

/**
 * Applies the environment globals natively around the story with `PreviewContainer`, and keeps the
 * story clear of the controls sheet. It reads the inset store itself, so moving the sheet re-renders
 * this frame only, never the story below it.
 */
function EnvironmentFrame({ globals, parameters, children }: { globals: Globals; parameters: Parameters; children: ReactNode }) {
  const insets = useStore(canvasInsets, (value) => value)
  const appColorScheme = useColorScheme()
  const environment = resolveEnvironment(globals, parameters)
  const dark = (environment.colorScheme ?? appColorScheme) === 'dark'
  return (
    <PreviewContainer
      colorScheme={environment.colorScheme}
      layoutDirection={environment.layoutDirection}
      contentSizeCategory={environment.contentSizeCategory}
      locale={environment.locale}
      width={environment.width}
      height={environment.height}
      // Absolute insets: the story root is laid out at the canvas view's size, whatever the story's own layout.
      layout={{ position: 'absolute', left: insets.left, top: insets.top, right: insets.right, bottom: insets.bottom }}
      style={{ background: environment.background ?? (dark ? 0x000000ff : 0xffffffff) }}
    >
      <View layout={layouts[storyLayout(parameters)]}>{children}</View>
    </PreviewContainer>
  )
}
