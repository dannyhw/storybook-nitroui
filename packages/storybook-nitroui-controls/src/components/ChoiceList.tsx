import { useMemo } from 'react'
import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import type { Option } from '../Option'
import { NativeChoiceList } from '../specs/NativeChoiceList.nitro'
import { useLabels } from '../utils/useLabels'
import { arraysEqual, useNativeControl } from '../utils/useNativeControl'

type ChoiceListHostProps = Omit<SharedViewProps, 'children'> & {
  labels: string[]
  selected: boolean[]
  multiple: boolean
  enabled: boolean
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    StorybookChoiceList: { view: NativeChoiceList; props: ChoiceListHostProps }
  }
}

const ChoiceListHost = registerView('StorybookChoiceList', () => new NativeChoiceList(), {
  ...viewPropsSetters,
  labels: (view, labels) => { view.labels = labels },
  selected: (view, selected) => { view.selected = selected },
  multiple: (view, multiple) => { view.multiple = multiple },
  enabled: (view, enabled) => { view.enabled = enabled },
})

type ChoiceListProps = Omit<SharedViewProps, 'children'> & {
  options: Option[]
  values: readonly string[]
  multiple: boolean
  disabled: boolean
  onChange: (values: string[]) => void
}

function ChoiceList({ options, values, multiple, disabled, onChange, ...viewProps }: ChoiceListProps) {
  const labels = useLabels(options)
  const selectedKey = options.map((option) => (values.includes(option.value) ? '1' : '0')).join('')
  // Stable identity while the selection is unchanged, so the native prop is only set on change.
  const selected = useMemo(() => [...selectedKey].map((flag) => flag === '1'), [selectedKey])
  const [ref, shown] = useNativeControl<NativeChoiceList, boolean[], boolean[]>({
    value: selected,
    read: (view) => view.selected,
    write: (view, next) => { view.selected = next },
    equals: arraysEqual,
    subscribe: (view, report) => {
      view.setOnChange(report)
      return () => view.setOnChange(undefined)
    },
    onChange: (flags) => onChange(options.filter((_, index) => flags[index] === true).map((option) => option.value)),
  })
  return <ChoiceListHost {...viewProps} ref={ref} labels={labels} selected={shown} multiple={multiple} enabled={!disabled} />
}

export interface RadioGroupProps extends Omit<SharedViewProps, 'children'> {
  options: Option[]
  /** The selected option's value; `undefined` or a value that matches no option selects nothing. */
  value: string | undefined
  onValueChange?: (value: string) => void
  disabled?: boolean
}

/**
 * Pick one option from a vertical list of radio buttons. Material 3 RadioButtons on Android; on
 * iOS, which has no radio button, rows with a circle mark that fills when selected. Takes the width
 * it is offered and grows with the rows.
 */
export function RadioGroup(props: RadioGroupProps) {
  const { options, value, onValueChange, disabled = false, ...viewProps } = props
  const values = useMemo(() => (value === undefined ? [] : [value]), [value])
  return (
    <ChoiceList
      {...viewProps}
      options={options}
      values={values}
      multiple={false}
      disabled={disabled}
      onChange={(next) => { if (next[0] !== undefined) onValueChange?.(next[0]) }}
    />
  )
}

export interface CheckboxGroupProps extends Omit<SharedViewProps, 'children'> {
  options: Option[]
  /** Checked option values. Values that match no option are ignored and dropped on the next change. */
  value: string[]
  onValueChange?: (value: string[]) => void
  disabled?: boolean
}

/**
 * Pick any number of options from a vertical list of checkboxes. Material 3 CheckBoxes on Android;
 * on iOS, which has no checkbox, rows with a square mark that fills with a checkmark. The callback
 * receives values in option order. Takes the width it is offered and grows with the rows.
 */
export function CheckboxGroup(props: CheckboxGroupProps) {
  const { options, value, onValueChange, disabled = false, ...viewProps } = props
  return <ChoiceList {...viewProps} options={options} values={value} multiple disabled={disabled} onChange={(next) => onValueChange?.(next)} />
}
