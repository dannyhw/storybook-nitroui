import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import type { DatePickerMode } from '../specs/DatePickerMode'
import { NativeDatePicker } from '../specs/NativeDatePicker.nitro'
import { useNativeControl } from '../utils/useNativeControl'

type DatePickerHostProps = Omit<SharedViewProps, 'children'> & {
  value: number
  mode: DatePickerMode
  enabled: boolean
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    StorybookDatePicker: { view: NativeDatePicker; props: DatePickerHostProps }
  }
}

const DatePickerHost = registerView('StorybookDatePicker', () => new NativeDatePicker(), {
  ...viewPropsSetters,
  value: (view, value) => { view.value = value },
  mode: (view, mode) => { view.mode = mode },
  enabled: (view, enabled) => { view.enabled = enabled },
})

export interface DatePickerProps extends Omit<SharedViewProps, 'children'> {
  /** Milliseconds since the Unix epoch, like web Storybook's date control. */
  value: number
  mode: DatePickerMode
  onValueChange?: (value: number) => void
  disabled?: boolean
}

/**
 * iOS: UIDatePicker in the compact style (tap to open the calendar or time wheel in a popover).
 * Android: one tonal button with the formatted value. It opens the Material 3 date picker, the
 * time picker, or in datetime mode the date picker and then the time picker (cancelling the time
 * step keeps the picked date and the old time). Edits keep the parts the mode does not show.
 * Sizes itself, shortening the label rather than wrapping it.
 */
export function DatePicker(props: DatePickerProps) {
  const { value, mode, onValueChange, disabled = false, ...viewProps } = props
  const [ref, shown] = useNativeControl<NativeDatePicker, number, number>({
    value,
    read: (view) => view.value,
    write: (view, next) => { view.value = next },
    subscribe: (view, report) => {
      view.setOnValueChange(report)
      return () => view.setOnValueChange(undefined)
    },
    onChange: onValueChange,
  })
  return <DatePickerHost {...viewProps} ref={ref} value={shown} mode={mode} enabled={!disabled} />
}
