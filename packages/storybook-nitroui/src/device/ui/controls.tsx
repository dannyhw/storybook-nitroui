import { createContext, useContext, useState, type ComponentType } from 'react'
import { Text, TextInput, View } from 'nitro-ui-renderer'
import type { Parameters, StrictInputType } from 'storybook/internal/types'
import { useTheme } from './theme'

/** Storybook control types (web semantics, see research/01-core-storybook.md §2). */
export type ControlType =
  | 'boolean' | 'number' | 'range' | 'text' | 'color' | 'date' | 'object' | 'file'
  | 'select' | 'multi-select' | 'radio' | 'inline-radio' | 'check' | 'inline-check'

/** Props every control receives. `value` is the arg's current value; call `onChange` with the new one. */
export type ControlProps = {
  name: string
  argType: StrictInputType
  type: ControlType | undefined
  value: unknown
  onChange: (value: unknown) => void
  /** The story's parameters (for panel-level settings such as `controls.presetColors`). */
  parameters?: Parameters
}

/**
 * Maps a control type to a component. `<Storybook>` uses the native widgets from
 * storybook-nitroui-controls by default (`nativeControls`); a `controls` prop overrides them per type.
 * Types without an entry use the text control below.
 */
export type ControlRegistry = Partial<Record<ControlType, ComponentType<ControlProps>>>

export const ControlsContext = createContext<ControlRegistry>({})

export function controlType(argType: StrictInputType): ControlType | undefined {
  const control = argType.control as { type?: ControlType } | ControlType | false | undefined
  if (control === false || control === undefined) return undefined
  return typeof control === 'string' ? control : control.type
}

export function Control(props: ControlProps) {
  const registry = useContext(ControlsContext)
  const Component = (props.type === undefined ? undefined : registry[props.type]) ?? TextControl
  return <Component {...props} />
}

/** Formats an arg value as editable text for its control type. */
export function formatValue(type: ControlType | undefined, value: unknown): string {
  if (value === undefined) return ''
  if (type === 'date' && typeof value === 'number') return new Date(value).toISOString()
  if ((type === 'multi-select' || type === 'check' || type === 'inline-check' || type === 'file') && Array.isArray(value)) return value.join(', ')
  if (typeof value === 'string') return value
  if (typeof value === 'function') return '[function]'
  return JSON.stringify(value)
}

/** Parses edited text back into an arg value with web Storybook semantics (dates are epoch ms). */
export function parseValue(type: ControlType | undefined, text: string): { value: unknown } | { error: string } {
  const trimmed = text.trim()
  switch (type) {
    case 'boolean':
      if (/^(true|1|yes|on)$/i.test(trimmed)) return { value: true }
      if (/^(false|0|no|off)$/i.test(trimmed)) return { value: false }
      return { error: 'true or false' }
    case 'number':
    case 'range': {
      if (trimmed === '') return { value: undefined }
      const number = Number(trimmed)
      return Number.isNaN(number) ? { error: 'a number' } : { value: number }
    }
    case 'date': {
      const time = Date.parse(trimmed)
      return Number.isNaN(time) ? { error: 'a date, such as 2026-12-02' } : { value: time }
    }
    case 'color':
      // NitroUI throws on colors it cannot parse, so apply only complete ones.
      return /^(#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|(rgb|rgba|hsl|hsla)\(.*\)|[a-z]+)$/i.test(trimmed)
        ? { value: trimmed }
        : { error: 'a color, such as #ff2d55' }
    case 'object':
      try {
        // TODO: NitroUI's TextInput has no way to turn off iOS smart quotes, so undo them here.
        return { value: trimmed === '' ? undefined : JSON.parse(trimmed.replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, "'")) }
      } catch {
        return { error: 'valid JSON' }
      }
    case 'multi-select':
    case 'check':
    case 'inline-check':
    case 'file':
      return { value: trimmed === '' ? [] : trimmed.split(',').map((part) => part.trim()) }
    default:
      return { value: text }
  }
}

/** The fallback control: a text field that parses its text by control type. */
export function TextControl({ type, value, onChange, argType }: ControlProps) {
  const theme = useTheme()
  const [error, setError] = useState<string | undefined>(undefined)
  const options = (argType as { options?: unknown[] }).options
  return (
    <View>
      <TextInput
        defaultValue={formatValue(type, value)}
        multiline={type === 'object'}
        placeholder={type ?? 'value'}
        onTextChanged={({ text }) => {
          const result = parseValue(type, text)
          if ('error' in result) setError(`Enter ${result.error}`)
          else {
            setError(undefined)
            onChange(result.value)
          }
        }}
        layout={{ paddingVertical: 6, paddingHorizontal: 10, minHeight: type === 'object' ? 72 : 32 }}
        style={{ background: theme.inputBg, cornerRadius: theme.radius }}
      />
      {options !== undefined ? (
        <Text iosRenderer="label" fontSize={12} color={theme.secondaryLabel} layout={{ marginTop: 4 }}>{`One of: ${options.map(String).join(', ')}`}</Text>
      ) : null}
      {error !== undefined ? <Text iosRenderer="label" fontSize={12} color={theme.error} layout={{ marginTop: 4 }}>{error}</Text> : null}
    </View>
  )
}
