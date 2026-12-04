import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/NativeSwitch'

/** UISwitch on iOS, Material 3 MaterialSwitch on Android. Sizes itself. */
@iOS({ language: 'swift', implementation: { className: 'HybridNativeSwitch' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridNativeSwitch' } })
export declare class NativeSwitch extends View {
  public constructor()
  value: boolean
  enabled: boolean
  /** What VoiceOver, TalkBack and UI automation call the control, such as the arg name. */
  accessibilityLabel: string | undefined
  /** Replaces the callback for user changes. Programmatic `value` updates do not call it. */
  setOnValueChange(listener: ((value: boolean) => void) | undefined): void
}
