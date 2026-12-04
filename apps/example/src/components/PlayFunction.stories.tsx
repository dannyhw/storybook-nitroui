import type { Meta, StoryObj } from 'storybook-nitroui'
import { expect, fn } from 'storybook/test'
import { Button } from './Button'

/**
 * A story with a `play` function, written as core's `write-stories` skill says. Play functions need a
 * DOM, so the device renders the story and skips its play function: `nitro-storybook test` and the
 * render API report it as a warning.
 */
const meta = {
  title: 'Examples/Play function',
  component: Button,
  args: { label: 'Tap me', variant: 'primary', size: 17, disabled: false, onPress: fn() },
} satisfies Meta<typeof Button>

export default meta
type Story = StoryObj<typeof meta>

export const Pressed: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Tap me' }))
    await expect(args.onPress).toHaveBeenCalled()
  },
}

/** A play function that mounts the story itself still renders: the device mounts it. */
export const MountsInPlay: Story = {
  args: { label: 'Mounted' },
  play: async ({ mount }) => {
    await mount()
  },
}
