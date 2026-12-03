import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/NativeChoiceList'

/**
 * A vertical list of options, each with a radio button (`multiple` false) or a checkbox.
 * iOS: rows of plain UIButtons with SF Symbol marks (iOS has no radio button or checkbox).
 * Android: Material 3 RadioButtons in a RadioGroup, or CheckBoxes.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridNativeChoiceList' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridNativeChoiceList' } })
export declare class NativeChoiceList extends View {
  public constructor()
  labels: string[]
  /** Same length as labels. */
  selected: boolean[]
  /** Checkboxes that toggle independently, instead of radio buttons that select one option. */
  multiple: boolean
  enabled: boolean
  setOnChange(listener: ((selected: boolean[]) => void) | undefined): void
}
