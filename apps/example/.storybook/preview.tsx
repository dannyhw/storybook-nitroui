import { View } from 'nitro-ui-renderer'
import type { Preview } from 'storybook-nitroui'

const preview: Preview = {
  parameters: {
    nitroui: { layout: 'centered' },
  },
  decorators: [
    (Story) => (
      <View layout={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Story />
      </View>
    ),
  ],
}

export default preview
