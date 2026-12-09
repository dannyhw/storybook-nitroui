import { useMemo } from 'react'
import { TapGestureRecognizer, Text, View } from 'nitro-ui-renderer'
import { usePreviewEnvironment } from 'storybook-nitroui-containers'

export type ProfileCardProps = {
  /** Display name. */
  name: string
  /** Short biography; can span lines. */
  bio?: string
  /** Shows the verified mark. */
  verified?: boolean
  /** Followers, shown as a count. */
  followers?: number
  /** Width of the card, in points. */
  width?: number
  /** Card background color. */
  backgroundColor?: string
  /** When the account was created, as epoch milliseconds. */
  joinedDate?: number
  /** Role shown under the name. */
  role?: 'member' | 'moderator' | 'admin'
  /** Layout density. */
  density?: 'compact' | 'regular' | 'spacious'
  /** Badges the profile shows. */
  badges?: string[]
  /** Notification channels. */
  channels?: string[]
  /** Corner radius preset (mapped to a number). */
  corners?: number
  /** Extra settings, as an object. */
  settings?: { theme: string; tags: string[]; limits: { daily: number } }
  /** Avatar images picked from the device, as URLs. */
  avatar?: string[]
  /** Badge style; only shown when `verified` is true. */
  verifiedStyle?: 'check' | 'star'
  /** Called when the card is tapped. */
  onPress?: (name: string) => void
  /** Called when follow is tapped. */
  onFollow?: (name: string, followers: number) => void
}

const padding = { compact: 8, regular: 14, spacious: 22 }

/** A profile card that uses every kind of control in Storybook, and reads the preview environment. */
export function ProfileCard(props: ProfileCardProps) {
  const {
    name, bio, verified = false, followers = 0, width = 300, backgroundColor, joinedDate, role = 'member', density = 'regular',
    badges = [], channels = [], corners = 12, settings, avatar = [], verifiedStyle = 'check', onPress, onFollow,
  } = props
  const environment = usePreviewEnvironment()
  const dark = environment.colorScheme === 'dark'
  const scale = environment.fontScale
  const label = dark ? 0xffffffff : 0x000000ff
  const secondary = dark ? 0xebebf599 : 0x3c3c4399
  const tap = useMemo(() => {
    const recognizer = new TapGestureRecognizer()
    recognizer.onTap = () => onPress?.(name)
    return [recognizer]
  }, [name, onPress])
  const follow = useMemo(() => {
    const recognizer = new TapGestureRecognizer()
    recognizer.onTap = () => onFollow?.(name, followers + 1)
    return [recognizer]
  }, [name, followers, onFollow])
  const rtl = environment.layoutDirection === 'rtl'
  const joined = joinedDate === undefined ? undefined : new Intl.DateTimeFormat(environment.locale, { dateStyle: 'medium' }).format(new Date(joinedDate))
  return (
    <View
      gestureRecognizers={tap}
      layout={{ width, padding: padding[density], gap: 6 }}
      style={{ background: backgroundColor ?? (dark ? 0x1c1c1eff : 0xf2f2f7ff), cornerRadius: corners }}
    >
      <View layout={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
        <Text iosRenderer="label" fontSize={19 * scale} fontWeight="bold" color={label}>{name}</Text>
        {verified ? <Text numberOfLines={1} iosRenderer="core-text" fontSize={17 * scale} color={0x007affff}>{verifiedStyle === 'check' ? '✓' : '★'}</Text> : null}
      </View>
      <Text iosRenderer="label" fontSize={13 * scale} color={secondary}>{`${role} · ${followers} followers${joined ? ` · joined ${joined}` : ''}`}</Text>
      {bio ? <Text iosRenderer="label" fontSize={15 * scale} color={label}>{bio}</Text> : null}
      {badges.length > 0 ? <Text iosRenderer="label" fontSize={13 * scale} color={secondary}>{`Badges: ${badges.join(', ')}`}</Text> : null}
      {channels.length > 0 ? <Text iosRenderer="label" fontSize={13 * scale} color={secondary}>{`Notify via ${channels.join(', ')}`}</Text> : null}
      {settings ? <Text iosRenderer="label" fontSize={12 * scale} color={secondary}>{`Theme ${settings.theme}, ${settings.tags.length} tags, ${settings.limits.daily}/day`}</Text> : null}
      {avatar.length > 0 ? <Text iosRenderer="label" fontSize={12 * scale} color={secondary}>{`${avatar.length} avatar file(s)`}</Text> : null}
      <Text iosRenderer="label" fontSize={12 * scale} color={secondary}>{`${environment.locale} · ${environment.layoutDirection.toUpperCase()} · text ${environment.contentSizeCategory}`}</Text>
      <View gestureRecognizers={follow} layout={{ alignSelf: rtl ? 'flex-end' : 'flex-start', paddingVertical: 6, paddingHorizontal: 14, marginTop: 4 }} style={{ background: 0x007affff, cornerRadius: 14 }}>
        <Text numberOfLines={1} iosRenderer="core-text" fontSize={15 * scale} fontWeight="semibold" color="white">Follow</Text>
      </View>
    </View>
  )
}
