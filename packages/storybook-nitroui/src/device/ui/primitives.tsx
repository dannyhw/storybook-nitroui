import { useMemo, useRef, type ReactNode } from 'react'
import { TapGestureRecognizer, Text, View, type SharedViewProps } from 'nitro-ui-renderer'
import { isIOS, useTheme } from './theme.ts'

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

/** A text button in the platform's style: tinted label on iOS, a tonal pill on Android. */
export function TextButton({ title, onPress, disabled = false, destructive = false, layout }: {
  title: string
  onPress: () => void
  disabled?: boolean
  destructive?: boolean
  layout?: SharedViewProps['layout']
}) {
  const theme = useTheme()
  const tap = useTap(disabled ? undefined : onPress)
  const color = destructive ? theme.error : theme.tint
  if (isIOS) {
    return (
      <View gestureRecognizers={tap} layout={{ paddingVertical: 6, paddingHorizontal: 4, ...layout }} style={{ opacity: disabled ? 0.35 : 1 }}>
        <Text fontSize={15} color={color}>{title}</Text>
      </View>
    )
  }
  return (
    <View
      gestureRecognizers={tap}
      layout={{ paddingVertical: 8, paddingHorizontal: 14, ...layout }}
      style={{ background: theme.selection, cornerRadius: 18, opacity: disabled ? 0.38 : 1 }}
    >
      <Text fontSize={14} fontWeight="medium" color={destructive ? theme.error : theme.selectedLabel}>{title}</Text>
    </View>
  )
}

/** A section title above a group of rows. */
export function SectionHeader({ title, trailing }: { title: string; trailing?: ReactNode }) {
  const theme = useTheme()
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: isIOS ? 20 : 16, paddingTop: 18, paddingBottom: 6 }}>
      <Text
        fontSize={isIOS ? 13 : 14}
        fontWeight={isIOS ? 'regular' : 'medium'}
        color={isIOS ? theme.secondaryLabel : theme.tint}
      >
        {isIOS ? title.toUpperCase() : title}
      </Text>
      {trailing}
    </View>
  )
}

/** A group of rows: an inset grouped card on iOS, a plain full-width block on Android. */
export function Section({ children }: { children: ReactNode }) {
  const theme = useTheme()
  if (!isIOS) return <View>{children}</View>
  return (
    <View layout={{ marginHorizontal: theme.sectionInset }} style={{ background: theme.cell, cornerRadius: theme.rowRadius }}>
      {children}
    </View>
  )
}

export function Separator({ inset = 16 }: { inset?: number }) {
  const theme = useTheme()
  return <View layout={{ height: isIOS ? 0.5 : 1, marginLeft: inset }} style={{ background: theme.separator }} />
}

/** A small round badge, used for the "modified" marker and counts. */
export function Dot({ color, size = 8 }: { color: number; size?: number }) {
  return <View layout={{ width: size, height: size }} style={{ background: color, cornerRadius: size / 2 }} />
}
