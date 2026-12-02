import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import { NativeSlider } from '../specs/NativeSlider.nitro'
import { useNativeControl } from '../utils/useNativeControl'

type SliderHostProps = Omit<SharedViewProps, 'children'> & {
  value: number
  min: number
  max: number
  step: number
  enabled: boolean
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    StorybookSlider: { view: NativeSlider; props: SliderHostProps }
  }
}

const SliderHost = registerView('StorybookSlider', () => new NativeSlider(), {
  ...viewPropsSetters,
  value: (view, value) => { view.value = value },
  min: (view, min) => { view.minimumValue = min },
  max: (view, max) => { view.maximumValue = max },
  step: (view, step) => { view.step = step },
  enabled: (view, enabled) => { view.enabled = enabled },
})

type SliderEvent = { kind: 'change' | 'complete'; value: number }

export interface SliderProps extends Omit<SharedViewProps, 'children'> {
  value: number
  min: number
  max: number
  /** Snap interval. Omit for a continuous slider. */
  step?: number
  /** Called while dragging, at most once per distinct value. */
  onValueChange?: (value: number) => void
  /** Called when the user lifts their finger. */
  onSlidingComplete?: (value: number) => void
  disabled?: boolean
}

/** UISlider on iOS, Material 3 slider on Android. Takes the width it is given; height is intrinsic. */
export function Slider(props: SliderProps) {
  const { value, min, max, step = 0, onValueChange, onSlidingComplete, disabled = false, ...viewProps } = props
  const [ref, shown] = useNativeControl<NativeSlider, number, SliderEvent>({
    value,
    read: (view) => view.value,
    write: (view, next) => { view.value = next },
    subscribe: (view, report) => {
      view.setOnValueChange((next) => report({ kind: 'change', value: next }))
      view.setOnSlidingComplete((next) => report({ kind: 'complete', value: next }))
      return () => {
        view.setOnValueChange(undefined)
        view.setOnSlidingComplete(undefined)
      }
    },
    onChange: (event) => {
      if (event.kind === 'change') onValueChange?.(event.value)
      else onSlidingComplete?.(event.value)
    },
  })
  return (
    <SliderHost
      {...viewProps}
      ref={ref}
      value={shown}
      min={min}
      max={max}
      step={step}
      enabled={!disabled}
    />
  )
}
