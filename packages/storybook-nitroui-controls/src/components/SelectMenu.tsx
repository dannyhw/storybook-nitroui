import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import type { Option } from '../Option'
import { NativeSelectMenu } from '../specs/NativeSelectMenu.nitro'
import { optionIndex } from '../utils/optionIndex'
import { useLabels } from '../utils/useLabels'
import { useNativeControl } from '../utils/useNativeControl'

type SelectMenuHostProps = Omit<SharedViewProps, 'children'> & {
  labels: string[]
  selectedIndex: number
  placeholder: string
  enabled: boolean
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    StorybookSelectMenu: { view: NativeSelectMenu; props: SelectMenuHostProps }
  }
}

const SelectMenuHost = registerView('StorybookSelectMenu', () => new NativeSelectMenu(), {
  ...viewPropsSetters,
  labels: (view, labels) => { view.labels = labels },
  selectedIndex: (view, index) => { view.selectedIndex = index },
  placeholder: (view, placeholder) => { view.placeholder = placeholder },
  enabled: (view, enabled) => { view.enabled = enabled },
})

export interface SelectMenuProps extends Omit<SharedViewProps, 'children'> {
  options: Option[]
  value: string | undefined
  /** Shown when `value` matches no option. Defaults to "Select". */
  placeholder?: string
  onValueChange?: (value: string) => void
  disabled?: boolean
}

/**
 * iOS: a gray button with a pull-down UIMenu (single selection, checkmark on the current item).
 * Android: a Material 3 exposed dropdown menu (outlined, read-only field). Sizes itself.
 */
export function SelectMenu(props: SelectMenuProps) {
  const { options, value, placeholder = 'Select', onValueChange, disabled = false, ...viewProps } = props
  const labels = useLabels(options)
  const selectedIndex = optionIndex(options, value)
  const [ref, shown] = useNativeControl<NativeSelectMenu, number, number>({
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
  return (
    <SelectMenuHost
      {...viewProps}
      ref={ref}
      labels={labels}
      selectedIndex={shown}
      placeholder={placeholder}
      enabled={!disabled}
    />
  )
}
