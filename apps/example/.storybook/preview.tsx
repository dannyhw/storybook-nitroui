import { View } from 'nitro-ui-renderer'
import type { Preview } from 'storybook-nitroui'

const preview: Preview = {
  parameters: {
    nitroui: { layout: 'centered' },
  },
  // A toolbar global, shown in the Globals panel like web Storybook's toolbar menus.
  globalTypes: {
    density: {
      description: 'Spacing around the story',
      toolbar: { title: 'Spacing', items: [{ value: 8, title: 'Tight' }, { value: 24, title: 'Normal' }, { value: 48, title: 'Loose' }] },
    },
  },
  initialGlobals: { density: 24 },
  decorators: [
    (Story, { globals }) => (
      <View layout={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: (globals.density as number | undefined) ?? 24 }}>
        <Story />
      </View>
    ),
  ],
}

export default preview
