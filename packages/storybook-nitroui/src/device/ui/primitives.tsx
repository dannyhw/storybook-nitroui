import { useMemo, useRef, type ReactNode } from 'react'
import { Keyboard, TapGestureRecognizer, Text, useKeyboardInset, View, type SharedViewProps } from 'nitro-ui-renderer'
import { Accessible } from 'storybook-nitroui-containers'
import { Icon, type IconData } from './icons/Icon'
import { useTheme } from './theme'

/**
 * A tap recognizer that always calls the latest handler, so the recognizer (and the native view's
 * gesture list) is created once per mount instead of on every render.
 */
export function useTap(handler: (() => void) | undefined): TapGestureRecognizer[] | undefined {
  const latest = useRef(handler)
  latest.current = handler
  const enabled = handler !== undefined
  return useMemo(() => {
    if (!enabled) return undefined
    const recognizer = new TapGestureRecognizer()
    recognizer.onTap = () => latest.current?.()
    return [recognizer]
  }, [enabled])
}

/**
 * Web Storybook's ghost icon button (`Button variant="ghost" padding="small"`): a 14 pt icon in the
 * bar text color, blue when active. The touch target is larger than the web's 28 px. `label` is web's
 * `ariaLabel`, read by VoiceOver, TalkBack and UI automation.
 */
export function IconButton({ icon, label, onPress, active = false, disabled = false, size = 36, iconSize = 14, layout }: {
  icon: IconData
  label: string
  onPress: () => void
  active?: boolean
  disabled?: boolean
  size?: number
  iconSize?: number
  layout?: SharedViewProps['layout']
}) {
  const theme = useTheme()
  const handler = disabled ? undefined : onPress
  const tap = useTap(handler)
  return (
    <Accessible
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      gestureRecognizers={tap}
      layout={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', flexShrink: 0, ...layout }}
      style={{ opacity: disabled ? 0.5 : 1, cornerRadius: theme.radius, background: active ? theme.appHoverBg : undefined }}
    >
      <Icon icon={icon} size={iconSize} color={active ? theme.barSelectedColor : theme.barTextColor} />
    </Accessible>
  )
}

/**
 * "Done", shown in a bar while the software keyboard is up: a ghost text button in the bar's selected
 * color, like web's tab bar buttons. It hides the keyboard and ends editing. It renders nothing
 * otherwise, and only it re-renders when the keyboard moves.
 */
export function KeyboardDoneButton() {
  const theme = useTheme()
  const keyboard = useKeyboardInset()
  const dismiss = () => {
    void Keyboard.dismiss().catch(() => {})
  }
  const tap = useTap(dismiss)
  if (keyboard <= 0) return null
  return (
    <Accessible
      accessibilityLabel="Done"
      accessibilityRole="button"
      gestureRecognizers={tap}
      layout={{ height: 36, paddingHorizontal: 10, justifyContent: 'center', flexShrink: 0 }}
    >
      <Text numberOfLines={1} iosRenderer="core-text" fontSize={13} fontWeight="bold" color={theme.barSelectedColor}>Done</Text>
    </Accessible>
  )
}

/** A small bold text button in web Storybook's link color, for "Reset", "Clear" and "Set string". */
export function TextButton({ title, onPress, disabled = false, destructive = false, icon, layout }: {
  title: string
  onPress: () => void
  disabled?: boolean
  destructive?: boolean
  icon?: IconData
  layout?: SharedViewProps['layout']
}) {
  const theme = useTheme()
  const handler = disabled ? undefined : onPress
  const tap = useTap(handler)
  const color = destructive ? theme.error : theme.secondary
  return (
    <Accessible
      accessibilityLabel={title}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      gestureRecognizers={tap}
      layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1, ...layout }}
      style={{ opacity: disabled ? 0.4 : 1, background: theme.buttonBg, borderColor: theme.buttonBorder, cornerRadius: theme.radius }}
    >
      {icon === undefined ? null : <Icon icon={icon} size={12} color={color} />}
      <Text numberOfLines={1} iosRenderer="core-text" fontSize={13} fontWeight="bold" color={color}>{title}</Text>
    </Accessible>
  )
}

/**
 * A section row of web's ArgsTable (`SectionRow.tsx`): an uppercase, letter-spaced, bold, muted label
 * on the app background. Subsections use a sentence-case variant.
 */
export function SectionHeader({ title, trailing, subsection = false }: { title: string; trailing?: ReactNode; subsection?: boolean }) {
  const theme = useTheme()
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 10 }} style={{ background: theme.appBg }}>
      <View layout={{ position: 'absolute', left: 0, right: 0, top: 0, height: 1 }} style={{ background: theme.appBorderColor }} />
      {/* TODO: NitroUI's Text has no letterSpacing; thin spaces stand in for web's 0.35em. Android
          measures them short, so the label takes the row's free width instead of its own. */}
      <Text numberOfLines={1} iosRenderer="core-text" fontSize={subsection ? 13 : 11} fontWeight="bold" color={subsection ? theme.textColor : theme.sectionLabel} layout={{ flex: 1 }}>
        {subsection ? title : title.toUpperCase().split('').join('\u2009')}
      </Text>
      {trailing}
    </View>
  )
}

/** A group of rows in web's bordered table box: content background, 1 px border, 4 px corners. */
export function Section({ children, inset = 12 }: { children: ReactNode; inset?: number }) {
  const theme = useTheme()
  return (
    <View
      layout={{ marginHorizontal: inset, borderWidth: 1, overflow: 'hidden' }}
      style={{ background: theme.appContentBg, borderColor: theme.appBorderColor, cornerRadius: theme.radius }}
    >
      {children}
    </View>
  )
}

export function Separator({ inset = 0 }: { inset?: number }) {
  const theme = useTheme()
  return <View layout={{ height: 1, marginLeft: inset }} style={{ background: theme.appBorderColor }} />
}

/** A small round badge, used for the "modified" marker. */
export function Dot({ color, size = 8 }: { color: number; size?: number }) {
  return <View layout={{ width: size, height: size }} style={{ background: color, cornerRadius: size / 2 }} />
}

/** An empty-state message in the web panels' style. */
export function EmptyMessage({ title, description }: { title: string; description?: string }) {
  const theme = useTheme()
  return (
    <View layout={{ padding: 24, gap: 6, alignItems: 'center' }}>
      <Text iosRenderer="label" fontSize={14} fontWeight="bold" color={theme.textColor} textAlign="center">{title}</Text>
      {description === undefined ? null : <Text iosRenderer="label" fontSize={13} color={theme.textMutedColor} textAlign="center">{description}</Text>}
    </View>
  )
}
