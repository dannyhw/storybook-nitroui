import { useMemo, useState } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import {
  ColorWell,
  DatePicker,
  MultiSelect,
  pickFile,
  SegmentedControl,
  SelectMenu,
  Slider,
  Stepper,
  Switch,
  type Option,
} from 'storybook-nitroui-controls'
import type { ControlProps, ControlRegistry } from '../controls.tsx'
import { TextButton, useTap } from '../primitives.tsx'
import { isIOS, useTheme } from '../theme.ts'
import { optionEntries, optionKey, optionKeys, optionValue, presetColors, type OptionEntry } from './argRows.ts'
import { toHex } from './color.ts'
import { Field } from './Field.tsx'
import { ObjectControl } from './ObjectControl.tsx'
import { useDebouncedCommit } from './useDebouncedCommit.ts'

// Web Storybook's control types (research/01-core-storybook.md §2.2) on the platform's own widgets
// from storybook-nitroui-controls. Values follow web semantics: dates are epoch ms, files are URLs,
// options controls hold the option (the story receives `mapping[option]`).

function isReadOnly(props: ControlProps) {
  return (props.argType.table as { readonly?: boolean } | undefined)?.readonly === true
}

function controlParams<T>(props: ControlProps): Partial<T> {
  const control = props.argType.control
  return (typeof control === 'object' && control !== null ? control : {}) as Partial<T>
}

export function BooleanControl(props: ControlProps) {
  // A string "true" counts as true, as on web.
  const on = props.value === true || props.value === 'true'
  return <Switch value={on} disabled={isReadOnly(props)} onValueChange={props.onChange} />
}

export function NumberControl(props: ControlProps) {
  const { min, max, step } = controlParams<{ min: number; max: number; step: number }>(props)
  const value = typeof props.value === 'number' ? props.value : Number(props.value)
  return (
    <Stepper
      value={Number.isFinite(value) ? value : 0}
      min={min}
      max={max}
      step={step}
      disabled={isReadOnly(props)}
      onValueChange={(next) => props.onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, next)))}
    />
  )
}

function decimals(step: number) {
  const text = String(step)
  return text.includes('.') ? text.length - text.indexOf('.') - 1 : 0
}

export function RangeControl(props: ControlProps) {
  const theme = useTheme()
  const { min = 0, max = 100, step = 1 } = controlParams<{ min: number; max: number; step: number }>(props)
  const defined = typeof props.value === 'number'
  // The label follows the thumb at once; the arg follows at most once per step (the native widget).
  const [dragging, setDragging] = useState<number | undefined>(undefined)
  const shown = dragging ?? (defined ? (props.value as number) : undefined)
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Slider
        value={defined ? (props.value as number) : min}
        min={min}
        max={max}
        step={step}
        disabled={isReadOnly(props)}
        onValueChange={(next) => {
          setDragging(next)
          props.onChange(next)
        }}
        onSlidingComplete={() => setDragging(undefined)}
        layout={{ flex: 1 }}
      />
      <Text fontSize={13} color={theme.secondaryLabel} textAlign="end" layout={{ minWidth: 64 }}>
        {`${shown === undefined ? '--' : shown.toFixed(decimals(step))} / ${max}`}
      </Text>
    </View>
  )
}

export function TextControl(props: ControlProps) {
  const theme = useTheme()
  const { maxLength } = controlParams<{ maxLength: number }>(props)
  const text = typeof props.value === 'string' ? props.value : props.value === undefined ? '' : String(props.value)
  const [length, setLength] = useState(text.length)
  // Per keystroke locally, committed after a short pause, so typing never waits for the story.
  const commit = useDebouncedCommit(props.onChange, 120)
  return (
    <View>
      <Field
        text={text}
        multiline={text.includes('\n') || (controlParams<{ multiline: boolean }>(props).multiline ?? false)}
        placeholder="Edit string..."
        error={props.value !== undefined && typeof props.value !== 'string'}
        disabled={isReadOnly(props)}
        onText={(next) => {
          setLength(next.length)
          commit(next)
        }}
      />
      {maxLength === undefined ? null : (
        <Text fontSize={12} color={length >= maxLength ? theme.error : theme.secondaryLabel} textAlign="end" layout={{ marginTop: 4 }}>
          {`${length} / ${maxLength}`}
        </Text>
      )}
    </View>
  )
}

/** Session history of picked colors, shown after the presets as on web. */
const recentColors: string[] = []

export function ColorControl(props: ControlProps) {
  const theme = useTheme()
  const raw = typeof props.value === 'string' ? props.value : ''
  const hex = toHex(raw)
  const [text, setText] = useState(raw)
  const commit = useDebouncedCommit((next: string | undefined) => {
    props.onChange(next)
    const color = toHex(next)
    if (color !== undefined && !recentColors.includes(color)) {
      recentColors.unshift(color)
      recentColors.length = Math.min(recentColors.length, 8)
    }
  }, 200)
  const presets = useMemo(() => {
    const list = presetColors(props.argType, props.parameters).map((preset) => toHex(preset.color)).filter((color): color is string => color !== undefined)
    return [...new Set([...list, ...recentColors])].slice(0, 27)
  }, [props.argType, props.parameters])
  return (
    <View layout={{ gap: 8 }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Field
          text={raw}
          placeholder="Choose color..."
          plain
          error={text.trim() !== '' && toHex(text) === undefined}
          disabled={isReadOnly(props)}
          onText={(next) => {
            setText(next)
            const trimmed = next.trim()
            if (trimmed === '') commit(undefined)
            else if (toHex(trimmed) !== undefined) commit(trimmed)
          }}
          layout={{ flex: 1 }}
        />
      </View>
      <ColorWell
        value={hex ?? '#000000'}
        supportsAlpha
        presets={presets}
        disabled={isReadOnly(props)}
        onValueChange={(next) => {
          setText(next)
          commit(next)
        }}
      />
      {hex === undefined && raw !== '' ? <Text fontSize={12} color={theme.error}>{`"${raw}" is not a color the picker understands`}</Text> : null}
    </View>
  )
}

function toTimestamp(value: unknown): number | undefined {
  if (typeof value === 'number') return value
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'string') {
    const time = Date.parse(value)
    return Number.isNaN(time) ? undefined : time
  }
  return undefined
}

export function DateControl(props: ControlProps) {
  const time = toTimestamp(props.value)
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <DatePicker value={time ?? Date.now()} mode="datetime" disabled={isReadOnly(props)} onValueChange={props.onChange} />
      {/* Web: clearing the input emits undefined. */}
      {isReadOnly(props) ? null : <TextButton title="Clear" onPress={() => props.onChange(undefined)} />}
    </View>
  )
}

export function FileControl(props: ControlProps) {
  const theme = useTheme()
  const { accept = 'image/*' } = controlParams<{ accept: string }>(props)
  const files = Array.isArray(props.value) ? (props.value as string[]) : []
  const readOnly = (props.argType.control as { readOnly?: boolean } | undefined)?.readOnly === true
  return (
    <View layout={{ gap: 6 }}>
      {files.map((uri) => (
        <Text key={uri} fontSize={13} color={theme.secondaryLabel} numberOfLines={1}>{decodeURIComponent(uri.split('/').pop() ?? uri)}</Text>
      ))}
      <View layout={{ flexDirection: 'row', gap: 12 }}>
        <TextButton
          title={files.length === 0 ? 'Choose files…' : 'Replace…'}
          disabled={readOnly}
          onPress={() => {
            void pickFile({ types: accept.split(',').map((type) => type.trim()).filter(Boolean), multiple: true }).then((picked) => {
              if (picked.length > 0) props.onChange(picked.map((file) => file.uri))
            })
          }}
        />
        {files.length > 0 && !readOnly ? <TextButton title="Clear" destructive onPress={() => props.onChange(undefined)} /> : null}
      </View>
    </View>
  )
}

function useOptions(props: ControlProps): OptionEntry[] {
  return useMemo(() => optionEntries(props.argType) ?? [], [props.argType])
}

function asWidgetOptions(entries: OptionEntry[]): Option[] {
  return entries.map((entry) => ({ label: entry.label, value: entry.key }))
}

function MissingOptions() {
  const theme = useTheme()
  return <Text fontSize={13} color={theme.secondaryLabel}>- (no options)</Text>
}

export function SelectControl(props: ControlProps) {
  const entries = useOptions(props)
  if (entries.length === 0) return <MissingOptions />
  return (
    <SelectMenu
      options={asWidgetOptions(entries)}
      value={optionKey(entries, props.value)}
      placeholder="Choose option..."
      disabled={isReadOnly(props)}
      onValueChange={(key) => props.onChange(optionValue(entries, key))}
      layout={{ alignSelf: 'flex-start' }}
    />
  )
}

export function InlineRadioControl(props: ControlProps) {
  const entries = useOptions(props)
  if (entries.length === 0) return <MissingOptions />
  // A segmented control fits a few short options; otherwise the vertical list reads better.
  if (entries.length > 4 || entries.some((entry) => entry.label.length > 12)) return <RadioControl {...props} />
  return (
    <SegmentedControl
      options={asWidgetOptions(entries)}
      value={optionKey(entries, props.value)}
      disabled={isReadOnly(props)}
      onValueChange={(key) => props.onChange(optionValue(entries, key))}
    />
  )
}

/** Vertical list of choices: checkmark rows on iOS (as in Settings), radio buttons on Android. */
function ChoiceList({ entries, selected, multiple, disabled, onToggle }: {
  entries: OptionEntry[]
  selected: (entry: OptionEntry) => boolean
  multiple: boolean
  disabled: boolean
  onToggle: (entry: OptionEntry) => void
}) {
  return (
    <View>
      {entries.map((entry) => (
        <ChoiceRow key={entry.key} label={entry.label} on={selected(entry)} multiple={multiple} disabled={disabled} onPress={() => onToggle(entry)} />
      ))}
    </View>
  )
}

function ChoiceRow({ label, on, multiple, disabled, onPress }: { label: string; on: boolean; multiple: boolean; disabled: boolean; onPress: () => void }) {
  const theme = useTheme()
  const tap = useTap(disabled ? undefined : onPress)
  const mark = isIOS ? (on ? '✓' : '') : multiple ? (on ? '☑' : '☐') : on ? '◉' : '○'
  return (
    <View gestureRecognizers={tap} layout={{ flexDirection: 'row', alignItems: 'center', minHeight: isIOS ? 36 : 44, gap: 10 }} style={{ opacity: disabled ? 0.5 : 1 }}>
      {isIOS ? null : <Text fontSize={20} color={on ? theme.tint : theme.secondaryLabel} layout={{ width: 24 }}>{mark}</Text>}
      <Text color={theme.label} layout={{ flex: 1 }}>{label}</Text>
      {isIOS ? <Text fontWeight="semibold" color={theme.tint}>{mark}</Text> : null}
    </View>
  )
}

export function RadioControl(props: ControlProps) {
  const entries = useOptions(props)
  if (entries.length === 0) return <MissingOptions />
  return (
    <ChoiceList
      entries={entries}
      multiple={false}
      disabled={isReadOnly(props)}
      selected={(entry) => entry.value === props.value}
      onToggle={(entry) => props.onChange(entry.value)}
    />
  )
}

export function CheckControl(props: ControlProps) {
  const entries = useOptions(props)
  if (entries.length === 0) return <MissingOptions />
  const values = Array.isArray(props.value) ? (props.value as unknown[]) : []
  return (
    <ChoiceList
      entries={entries}
      multiple
      disabled={isReadOnly(props)}
      selected={(entry) => values.includes(entry.value)}
      // As on web, the array keeps the order the options were checked in.
      onToggle={(entry) => props.onChange(values.includes(entry.value) ? values.filter((value) => value !== entry.value) : [...values, entry.value])}
    />
  )
}

function MultiControl({ presentation, ...props }: ControlProps & { presentation: 'menu' | 'chips' }) {
  const entries = useOptions(props)
  if (entries.length === 0) return <MissingOptions />
  return (
    <MultiSelect
      options={asWidgetOptions(entries)}
      value={optionKeys(entries, props.value)}
      presentation={presentation}
      placeholder="Choose options..."
      disabled={isReadOnly(props)}
      onValueChange={(keys) => props.onChange(keys.map((key) => optionValue(entries, key)))}
    />
  )
}

export function MultiSelectControl(props: ControlProps) {
  return <MultiControl {...props} presentation="menu" />
}

export function InlineCheckControl(props: ControlProps) {
  return <MultiControl {...props} presentation="chips" />
}

/** The default widgets per control type. `<Storybook controls={...} />` overrides any of them. */
export const nativeControls: ControlRegistry = {
  boolean: BooleanControl,
  number: NumberControl,
  range: RangeControl,
  text: TextControl,
  color: ColorControl,
  date: DateControl,
  object: ObjectControl,
  file: FileControl,
  select: SelectControl,
  'multi-select': MultiSelectControl,
  radio: RadioControl,
  'inline-radio': InlineRadioControl,
  check: CheckControl,
  'inline-check': InlineCheckControl,
}
