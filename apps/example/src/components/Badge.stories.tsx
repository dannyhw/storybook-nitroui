import type { Meta, StoryObj } from 'storybook-nitroui'
import { Badge } from './Badge'

const meta = {
  title: 'Components/Badge',
  component: Badge,
  args: { text: 'New', color: '#34c759', pill: true },
  argTypes: {
    color: { control: { type: 'color', presetColors: ['#34c759', '#ff9500', '#ff3b30', '#007aff'] } },
    pill: { control: 'boolean' },
  },
} satisfies Meta<typeof Badge>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Warning: Story = { args: { text: 'Beta', color: '#ff9500', pill: false } }
