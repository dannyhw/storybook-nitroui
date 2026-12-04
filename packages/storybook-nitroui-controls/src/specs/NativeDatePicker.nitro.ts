import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'
import type { DatePickerMode } from './DatePickerMode'

export * from '#nitro/NativeDatePicker'

/**
 * iOS: UIDatePicker in the compact style. Android: one tonal button showing the value that opens
 * the M3 MaterialDatePicker, the MaterialTimePicker, or in datetime mode one after the other.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridNativeDatePicker' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridNativeDatePicker' } })
export declare class NativeDatePicker extends View {
  public constructor()
  /** Milliseconds since the Unix epoch. */
  value: number
  mode: DatePickerMode
  enabled: boolean
  setOnValueChange(listener: ((value: number) => void) | undefined): void
}
