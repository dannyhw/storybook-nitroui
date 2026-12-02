import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import type { Option } from '../Option'
import { NativeSegmentedControl } from '../specs/NativeSegmentedControl.nitro'
import { optionIndex } from '../utils/optionIndex'
import { useLabels } from '../utils/useLabels'
import { useNativeControl } from '../utils/useNativeControl'

type SegmentedControlHostProps = Omit<SharedViewProps, 'children'> & {
  labels: string[]
  selectedIndex: number
  enabled: boolean
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    StorybookSegmentedControl: { view: NativeSegmentedControl; props: SegmentedControlHostProps }
  }
}

const SegmentedControlHost = registerView('StorybookSegmentedControl', () => new NativeSegmentedControl(), {
  ...viewPropsSetters,
  labels: (view, labels) => { view.labels = labels },
  selectedIndex: (view, index) => { view.selectedIndex = index },
  enabled: (view, enabled) => { view.enabled = enabled },
})

export interface SegmentedControlProps extends Omit<SharedViewProps, 'children'> {
  options: Option[]
  value: string | undefined
  onValueChange?: (value: string) => void
  disabled?: boolean
}

/**
 * UISegmentedControl on iOS, Material 3 segmented buttons on Android. Best for up to about five
 * short options. Sizes itself; stretches when its parent stretches it.
 */
export function SegmentedControl(props: SegmentedControlProps) {
  const { options, value, onValueChange, disabled = false, ...viewProps } = props
  const labels = useLabels(options)
  const selectedIndex = optionIndex(options, value)
  const [ref, shown] = useNativeControl<NativeSegmentedControl, number, number>({
    value: selectedIndex,
    read: (view) => view.selectedIndex,
    write: (view, next) => { view.selectedIndex = next },
    subscribe: (view, report) => {
      view.setOnSelect(report)
      return () => view.setOnSelect(undefined)
    },
    onChange: (index) => {
      const option = options[index]
      if (option !== undefined) onValueChange?.(option.value)
    },
  })
  return <SegmentedControlHost {...viewProps} ref={ref} labels={labels} selectedIndex={shown} enabled={!disabled} />
}
