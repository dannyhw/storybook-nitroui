import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/NativeStepper'

/**
 * A number field with decrement and increment buttons.
 * iOS: UITextField (decimal pad) + UIStepper. Android: outlined text field between tonal - and + buttons.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridNativeStepper' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridNativeStepper' } })
export declare class NativeStepper extends View {
  public constructor()
  value: number
  /** Use -Infinity for no lower bound. */
  minimumValue: number
  /** Use Infinity for no upper bound. */
  maximumValue: number
  step: number
  enabled: boolean
  setOnValueChange(listener: ((value: number) => void) | undefined): void
}
