import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'
import type { DatePickerMode } from './DatePickerMode'

export * from '#nitro/NativeDatePicker'

/**
 * iOS: UIDatePicker in the compact style. Android: tonal buttons showing the date and time
 * that open the M3 MaterialDatePicker and MaterialTimePicker.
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
