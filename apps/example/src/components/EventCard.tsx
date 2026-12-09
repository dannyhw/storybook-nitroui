import { Text, View } from 'nitro-ui-renderer'

export type Venue = { name: string; city: string; capacity: number }

export type EventCardProps = {
  /** Event title. */
  title: string
  /** Start time, as epoch milliseconds (Storybook's date control value). */
  startsAt: number
  /** Where it happens. */
  venue: Venue
  /** Number of attendees. */
  attendees?: number
  /** Accent color of the date column. */
  accent?: string
}

const dateFormat = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' })
const timeFormat = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' })

/** A card summarizing an event, with a date, a venue object and a count. */
export function EventCard({ title, startsAt, venue, attendees = 0, accent = '#5856d6' }: EventCardProps) {
  const date = new Date(startsAt)
  return (
    <View layout={{ flexDirection: 'row', width: 320 }} style={{ background: 0xf2f2f7ff, cornerRadius: 16 }}>
      <View layout={{ width: 72, alignItems: 'center', justifyContent: 'center', padding: 8 }} style={{ background: accent, cornerRadius: 16 }}>
        <Text numberOfLines={1} iosRenderer="core-text" fontSize={15} fontWeight="bold" color="white">{dateFormat.format(date)}</Text>
        <Text numberOfLines={1} iosRenderer="core-text" fontSize={12} color="white">{timeFormat.format(date)}</Text>
      </View>
      <View layout={{ flex: 1, padding: 12 }}>
        <Text iosRenderer="label" fontSize={17} fontWeight="semibold">{title}</Text>
        <Text iosRenderer="label" fontSize={13} color={0x3c3c4399} layout={{ marginTop: 4 }}>{`${venue.name}, ${venue.city}`}</Text>
        <Text iosRenderer="label" fontSize={13} color={0x3c3c4399}>{`${attendees} / ${venue.capacity} going`}</Text>
      </View>
    </View>
  )
}
