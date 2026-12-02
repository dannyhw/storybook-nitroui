import type { Meta, StoryObj } from 'storybook-nitroui'
import { EventCard } from './EventCard'

const meta = {
  title: 'Components/EventCard',
  component: EventCard,
  args: {
    title: 'NitroUI meetup',
    startsAt: Date.UTC(2026, 11, 2, 17, 30),
    venue: { name: 'Margelo HQ', city: 'Vienna', capacity: 80 },
    attendees: 42,
    accent: '#5856d6',
  },
  argTypes: {
    startsAt: { control: 'date' },
    venue: { control: 'object' },
    attendees: { control: { type: 'number', min: 0, max: 500 } },
    accent: { control: 'color' },
  },
} satisfies Meta<typeof EventCard>

export default meta
type Story = StoryObj<typeof meta>

export const Upcoming: Story = {}
export const SoldOut: Story = { args: { title: 'Launch party', attendees: 80 } }
