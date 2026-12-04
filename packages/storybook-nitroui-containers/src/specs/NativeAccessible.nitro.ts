import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'
import type { AccessibilityRole } from './AccessibilityRole'

export * from '#nitro/NativeAccessible'

/**
 * A container that exposes itself to VoiceOver, TalkBack and UI automation as one element with a label,
 * a role and a state, hiding its children from them. Without a label it is a plain container, and its
 * children stay accessible (`'tabList'` uses that).
 */
@iOS({ language: 'swift', implementation: { className: 'HybridNativeAccessible' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridNativeAccessible' } })
export declare class NativeAccessible extends View {
  public constructor()
  /** What assistive technologies read, or `undefined` to leave the container out as an element. */
  label: string | undefined
  /** A value read after the label, such as a count or the current story. */
  value: string | undefined
  role: AccessibilityRole
  selected: boolean
  disabled: boolean
  /** Called when VoiceOver or TalkBack activates the element (double-tap). */
  onActivate: (() => void) | undefined
}
