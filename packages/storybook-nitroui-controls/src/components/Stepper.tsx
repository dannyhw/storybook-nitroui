import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import { NativeStepper } from '../specs/NativeStepper.nitro'
import { useNativeControl } from '../utils/useNativeControl'

type StepperHostProps = Omit<SharedViewProps, 'children'> & {
  value: number
  min: number
  max: number
  step: number
  enabled: boolean
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    StorybookStepper: { view: NativeStepper; props: StepperHostProps }
  }
}

const StepperHost = registerView('StorybookStepper', () => new NativeStepper(), {
  ...viewPropsSetters,
  value: (view, value) => { view.value = value },
  min: (view, min) => { view.minimumValue = min },
  max: (view, max) => { view.maximumValue = max },
  step: (view, step) => { view.step = step },
  enabled: (view, enabled) => { view.enabled = enabled },
})

export interface StepperProps extends Omit<SharedViewProps, 'children'> {
  value: number
  min?: number
  max?: number
  /** Amount added or removed by the buttons. Defaults to 1. Typed values are not snapped. */
  step?: number
  onValueChange?: (value: number) => void
  disabled?: boolean
}

/**
 * An editable number with decrement and increment buttons. Sizes itself.
 * iOS: text field (decimal pad, Done and +/- keys) and UIStepper with hold-to-repeat.
 * Android: outlined text field between tonal - and + buttons with hold-to-repeat.
 */
export function Stepper(props: StepperProps) {
  const { value, min = -Infinity, max = Infinity, step = 1, onValueChange, disabled = false, ...viewProps } = props
  const [ref, shown] = useNativeControl<NativeStepper, number, number>({
    value,
    read: (view) => view.value,
    write: (view, next) => { view.value = next },
    subscribe: (view, report) => {
      view.setOnValueChange(report)
      return () => view.setOnValueChange(undefined)
    },
    onChange: onValueChange,
  })
  return <StepperHost {...viewProps} ref={ref} value={shown} min={min} max={max} step={step} enabled={!disabled} />
}
