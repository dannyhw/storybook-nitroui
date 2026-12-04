import type { SharedViewProps } from 'nitro-ui-renderer'
import { NativeAccessibleHost } from './NativeAccessibleHost'
import type { AccessibilityRole } from './specs/AccessibilityRole'

/** Props for an {@link Accessible}. */
export interface AccessibleProps extends SharedViewProps {
  /**
   * What VoiceOver, TalkBack and UI automation read. With a label the view is one element and its children
   * are hidden from them; without one it is a plain container.
   */
  accessibilityLabel?: string
  /** Read after the label, such as a count or the current selection. */
  accessibilityValue?: string
  /** `'button'`, `'tab'`, or `'tabList'` for the container of tabs. */
  accessibilityRole?: AccessibilityRole
  accessibilityState?: { selected?: boolean; disabled?: boolean }
}

/**
 * A `View` with an accessibility label, role and state, named after React Native's props. NitroUI's `View`
 * has none yet, so icon-only buttons and tabs built from views are otherwise invisible to assistive
 * technologies and UI automation. Activation needs nothing extra: VoiceOver taps the element's centre, and
 * on Android NitroUI's tap recognizer already makes the view clickable, which TalkBack's double-tap uses.
 */
// TODO: replace with NitroUI's own View accessibility props once it has them.
export function Accessible({ accessibilityLabel, accessibilityValue, accessibilityRole = 'none', accessibilityState, ...viewProps }: AccessibleProps) {
  return (
    <NativeAccessibleHost
      {...viewProps}
      label={accessibilityLabel}
      value={accessibilityValue}
      role={accessibilityRole}
      selected={accessibilityState?.selected ?? false}
      disabled={accessibilityState?.disabled ?? false}
    />
  )
}
