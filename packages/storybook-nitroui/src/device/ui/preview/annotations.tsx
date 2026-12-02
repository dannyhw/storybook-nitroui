import type { ReactNode } from 'react'
import { useColorScheme } from 'nitro-ui-renderer'
import { PreviewContainer } from 'storybook-nitroui-containers'
import { action } from 'storybook/actions'
import type { Args, ArgsEnhancer, Globals, Parameters, StoryContext } from 'storybook/internal/types'
import { useStore } from '../../Store.ts'
import { canvasInsets } from './canvasInsets.ts'
import { environmentGlobals, resolveEnvironment } from './environment.ts'

declare const require: (id: string) => unknown

// Project annotations the device adds around the user's `.storybook/preview.tsx`. Core's own preview
// annotations (actions, backgrounds, viewport, ...) target the DOM and are not bundled, so the parts
// that make sense on device are re-implemented here with the same parameters and globals.

/** Whether an initial arg is missing, as core's `isInInitialArgs` (actions addon). */
function isMissing(name: string, initialArgs: Args) {
  return initialArgs[name] === undefined && !(name in initialArgs)
}

/** `argTypes: { onPress: { action: 'pressed' } }` creates an action arg (core `addActionsFromArgTypes`). */
const addActionsFromArgTypes: ArgsEnhancer = (context) => {
  const { initialArgs, argTypes, parameters } = context
  if ((parameters.actions as { disable?: boolean } | undefined)?.disable || !argTypes) return {}
  const added: Args = {}
  for (const [name, argType] of Object.entries(argTypes)) {
    if (!argType.action || !isMissing(name, initialArgs)) continue
    added[name] = action(typeof argType.action === 'string' ? argType.action : name)
  }
  return added
}

/** `parameters.actions.argTypesRegex` (core `inferActionsFromArgTypesRegex`). */
const inferActionsFromArgTypesRegex: ArgsEnhancer = (context) => {
  const { initialArgs, argTypes, id, parameters } = context
  const actions = parameters.actions as { disable?: boolean; argTypesRegex?: string } | undefined
  if (!actions || actions.disable || !actions.argTypesRegex || !argTypes) return {}
  const regex = new RegExp(actions.argTypesRegex)
  const added: Args = {}
  for (const name of Object.keys(argTypes)) {
    if (regex.test(name) && isMissing(name, initialArgs)) added[name] = action(name, { implicit: true, id })
  }
  return added
}

type MockFunction = ((...args: unknown[]) => unknown) & {
  mock: unknown
  getMockName: () => string
  mockName: (name: string) => unknown
}

function isMockFunction(value: unknown): value is MockFunction {
  return typeof value === 'function' && 'mock' in value && typeof (value as MockFunction).getMockName === 'function'
}

let subscribedToMocks = false

/**
 * Logs `fn()` spies to the Actions panel, like core's `logActionsWhenMockCalled` and test
 * annotations: spies in the initial args are named after their arg, and every named spy call
 * becomes an action. `storybook/test` loads only once a story actually has a spy, because it is
 * large and most stories never need it.
 */
function logSpiesAsActions(context: StoryContext) {
  if ((context.parameters.actions as { disable?: boolean } | undefined)?.disable) return
  let hasSpy = false
  for (const [name, value] of Object.entries(context.initialArgs)) {
    if (!isMockFunction(value)) continue
    hasSpy = true
    const current = value.getMockName()
    if (current === 'spy' || current === 'vi.fn()') value.mockName(name)
  }
  if (!hasSpy || subscribedToMocks) return
  subscribedToMocks = true
  const { onMockCall } = require('storybook/test') as { onMockCall: (callback: (mock: MockFunction, args: unknown[]) => void) => void }
  onMockCall((mock, args) => {
    const name = mock.getMockName()
    if (name !== 'vi.fn()' && name !== 'spy') action(name)(args)
  })
}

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
  argsEnhancers: [addActionsFromArgTypes, inferActionsFromArgTypesRegex],
  loaders: [logSpiesAsActions],
  decorators: [
    (Story: () => ReactNode, context: StoryContext) => (
      <EnvironmentFrame globals={context.globals} parameters={context.parameters}>
        <Story />
      </EnvironmentFrame>
    ),
  ],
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
      layout={{ position: 'absolute', left: insets.left, top: 0, right: insets.right, bottom: insets.bottom }}
      style={{ background: environment.background ?? (dark ? 0x000000ff : 0xffffffff) }}
    >
      {children}
    </PreviewContainer>
  )
}
