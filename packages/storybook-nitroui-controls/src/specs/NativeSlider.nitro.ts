import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/NativeSlider'

/** UISlider on iOS, Material 3 Slider on Android. Fills the available width; height is intrinsic. */
@iOS({ language: 'swift', implementation: { className: 'HybridNativeSlider' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridNativeSlider' } })
export declare class NativeSlider extends View {
  public constructor()
  value: number
  minimumValue: number
  maximumValue: number
  /** Snap interval. Zero or less means continuous. */
  step: number
  enabled: boolean
  /** What VoiceOver, TalkBack and UI automation call the control, such as the arg name. */
  accessibilityLabel: string | undefined
  /** Replaces the callback for user drags. Called at most once per distinct (snapped) value. */
  setOnValueChange(listener: ((value: number) => void) | undefined): void
  /** Replaces the callback for the end of a user drag. */
  setOnSlidingComplete(listener: ((value: number) => void) | undefined): void
}
