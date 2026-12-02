import type { Meta, StoryObj } from 'storybook-nitroui'
import { Button } from './Button'

const meta = {
  title: 'Components/Button',
  component: Button,
  args: { label: 'Continue', variant: 'primary', size: 17, disabled: false },
  argTypes: {
    variant: { control: 'select', options: ['primary', 'secondary', 'destructive'] },
    size: { control: { type: 'range', min: 11, max: 34, step: 1 } },
    onPress: { action: 'pressed' },
  },
} satisfies Meta<typeof Button>

export default meta
type Story = StoryObj<typeof meta>

export const Primary: Story = {}
export const Secondary: Story = { args: { variant: 'secondary', label: 'Cancel' } }
export const Destructive: Story = { args: { variant: 'destructive', label: 'Delete' } }
export const Disabled: Story = { args: { disabled: true } }
