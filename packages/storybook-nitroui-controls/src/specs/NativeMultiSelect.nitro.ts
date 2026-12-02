import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'
import type { MultiSelectPresentation } from './MultiSelectPresentation'

export * from '#nitro/NativeMultiSelect'

/**
 * iOS: pull-down UIMenu whose items stay open (iOS 16+) or capsule toggle buttons.
 * Android: exposed dropdown with a checkable list popup, or M3 filter chips.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridNativeMultiSelect' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridNativeMultiSelect' } })
export declare class NativeMultiSelect extends View {
  public constructor()
  labels: string[]
  /** Same length as labels. */
  selected: boolean[]
  presentation: MultiSelectPresentation
  placeholder: string
  enabled: boolean
  setOnChange(listener: ((selected: boolean[]) => void) | undefined): void
}
