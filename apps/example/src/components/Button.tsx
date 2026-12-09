import { useMemo } from 'react'
import { TapGestureRecognizer, Text, View } from 'nitro-ui-renderer'

export type ButtonProps = {
  /** Text shown in the button. */
  label: string
  /** Visual style. */
  variant?: 'primary' | 'secondary' | 'destructive'
  /** Size of the label, in points. */
  size?: number
  /** Ignores taps and dims the button. */
  disabled?: boolean
  /** Called when the button is tapped. */
  onPress?: () => void
}

const backgrounds = { primary: 0x007affff, secondary: 0xe5e5eaff, destructive: 0xff3b30ff }

/** A tappable button built from NitroUI primitives. */
export function Button({ label, variant = 'primary', size = 17, disabled = false, onPress }: ButtonProps) {
  const tap = useMemo(() => {
    const recognizer = new TapGestureRecognizer()
    recognizer.onTap = () => {
      if (!disabled) onPress?.()
    }
    return [recognizer]
  }, [disabled, onPress])
  return (
    <View
      gestureRecognizers={tap}
      layout={{ paddingVertical: 12, paddingHorizontal: 20 }}
      style={{ background: backgrounds[variant], cornerRadius: 12, opacity: disabled ? 0.4 : 1 }}
    >
      <Text numberOfLines={1} iosRenderer="core-text" fontSize={size} fontWeight="semibold" color={variant === 'secondary' ? 0x000000ff : 0xffffffff}>{label}</Text>
    </View>
  )
}
