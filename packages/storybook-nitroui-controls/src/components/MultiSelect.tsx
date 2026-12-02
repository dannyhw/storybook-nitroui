import { useMemo } from 'react'
import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import type { Option } from '../Option'
import type { MultiSelectPresentation } from '../specs/MultiSelectPresentation'
import { NativeMultiSelect } from '../specs/NativeMultiSelect.nitro'
import { useLabels } from '../utils/useLabels'
import { arraysEqual, useNativeControl } from '../utils/useNativeControl'

type MultiSelectHostProps = Omit<SharedViewProps, 'children'> & {
  labels: string[]
  selected: boolean[]
  presentation: MultiSelectPresentation
  placeholder: string
  enabled: boolean
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    StorybookMultiSelect: { view: NativeMultiSelect; props: MultiSelectHostProps }
  }
}

const MultiSelectHost = registerView('StorybookMultiSelect', () => new NativeMultiSelect(), {
  ...viewPropsSetters,
  labels: (view, labels) => { view.labels = labels },
  selected: (view, selected) => { view.selected = selected },
  presentation: (view, presentation) => { view.presentation = presentation },
  placeholder: (view, placeholder) => { view.placeholder = placeholder },
  enabled: (view, enabled) => { view.enabled = enabled },
})

export interface MultiSelectProps extends Omit<SharedViewProps, 'children'> {
  options: Option[]
  /** Selected option values. Values that match no option are ignored and dropped on the next change. */
  value: string[]
  onValueChange?: (value: string[]) => void
  /** `'menu'` (default): a menu with checkmarks that stays open. `'chips'`: a wrapping row of filter chips. */
  presentation?: MultiSelectPresentation
  /** Shown by the menu presentation when nothing is selected. Defaults to "Select". */
  placeholder?: string
  disabled?: boolean
}

/**
 * Pick any number of options. The change callback receives values in option order. Sizes itself;
 * the chip presentation wraps to the width it is given.
 */
export function MultiSelect(props: MultiSelectProps) {
  const { options, value, onValueChange, presentation = 'menu', placeholder = 'Select', disabled = false, ...viewProps } = props
  const labels = useLabels(options)
  const selectedKey = options.map((option) => (value.includes(option.value) ? '1' : '0')).join('')
  // Stable identity while the selection is unchanged, so the native prop is only set on change.
  const selected = useMemo(() => [...selectedKey].map((flag) => flag === '1'), [selectedKey])
  const [ref, shown] = useNativeControl<NativeMultiSelect, boolean[], boolean[]>({
    value: selected,
    read: (view) => view.selected,
    write: (view, next) => { view.selected = next },
    equals: arraysEqual,
    subscribe: (view, report) => {
      view.setOnChange(report)
      return () => view.setOnChange(undefined)
    },
    onChange: (flags) => {
      onValueChange?.(options.filter((_, index) => flags[index] === true).map((option) => option.value))
    },
  })
  return (
    <MultiSelectHost
      {...viewProps}
      ref={ref}
      labels={labels}
      selected={shown}
      presentation={presentation}
      placeholder={placeholder}
      enabled={!disabled}
    />
  )
}
