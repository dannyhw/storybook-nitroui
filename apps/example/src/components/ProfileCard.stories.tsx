import type { Meta, StoryObj } from 'storybook-nitroui'
import { fn } from 'storybook/test'
import { ProfileCard } from './ProfileCard'

// Exercises every control type and the Controls panel rules: categories, `if`, `mapping`, labels,
// presetColors, min/max/step, an undefined arg ("Set" button), the default matchers (backgroundColor,
// joinedDate) and actions from both an argType and a `fn()` spy.
const meta = {
  title: 'Profiles/ProfileCard',
  component: ProfileCard,
  tags: ['beta'],
  args: {
    name: 'Ada Lovelace',
    bio: 'Wrote the first algorithm meant for a machine.',
    verified: true,
    followers: 1815,
    width: 300,
    joinedDate: Date.UTC(2024, 4, 12, 9, 0),
    role: 'member',
    density: 'regular',
    badges: ['early'],
    channels: ['email'],
    // An option key; `argTypes.corners.mapping` turns it into the number the component takes.
    corners: 'medium' as unknown as number,
    settings: { theme: 'ocean', tags: ['math', 'poetry'], limits: { daily: 20 } },
    onFollow: fn(),
  },
  argTypes: {
    followers: { control: { type: 'number', min: 0, max: 100000, step: 1 }, table: { category: 'Stats' } },
    width: { control: { type: 'range', min: 200, max: 360, step: 10 }, table: { category: 'Layout' } },
    density: { control: 'inline-radio', options: ['compact', 'regular', 'spacious'], table: { category: 'Layout' } },
    corners: {
      control: { type: 'radio', labels: { none: 'Square', small: 'Small (4)', medium: 'Medium (12)', large: 'Large (24)' } },
      options: ['none', 'small', 'medium', 'large'],
      mapping: { none: 0, small: 4, medium: 12, large: 24 },
      table: { category: 'Layout', subcategory: 'Shape' },
    },
    backgroundColor: { control: { type: 'color', presetColors: ['#f2f2f7', '#ffd60a', { color: '#30d158', title: 'Green' }, 'rgba(10, 132, 255, 0.2)'] }, table: { category: 'Layout', subcategory: 'Shape' } },
    role: { control: 'select', options: ['member', 'moderator', 'admin'] },
    badges: { control: 'inline-check', options: ['early', 'donor', 'mentor', 'speaker'] },
    channels: { control: 'check', options: ['email', 'push', 'sms'] },
    verifiedStyle: { control: 'inline-radio', options: ['check', 'star'], if: { arg: 'verified' } },
    avatar: { control: { type: 'file', accept: 'image/*' } },
    bio: { control: { type: 'text', maxLength: 80 } },
    onPress: { action: 'card pressed' },
    settings: { table: { category: 'Advanced' } },
  },
} satisfies Meta<typeof ProfileCard>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Moderator: Story = { args: { role: 'moderator', verified: false, density: 'compact' } }

/** Pins the environment through story globals; the Globals panel shows them locked. */
export const DarkRTL: Story = {
  args: { name: 'آدا لوفليس', bio: 'كتبت أول خوارزمية' },
  globals: { colorScheme: 'dark', layoutDirection: 'rtl', locale: 'ar-EG' },
}

/** Only some args get controls, through `parameters.controls.include`. */
export const IncludeOnly: Story = { parameters: { controls: { include: ['name', 'verified', 'width'] } } }
