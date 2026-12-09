import { useReducer, useState } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import { CodeEditor, Switch } from 'storybook-nitroui-controls'
import { Accessible } from 'storybook-nitroui-containers'
import type { ControlProps } from '../controls'
import { Icon, type IconData } from '../icons/Icon'
import { TextButton, useTap } from '../primitives'
import { useTheme, type Theme } from '../theme'
import { Field, framePadding } from './Field'
import { useDebouncedCommit } from './useDebouncedCommit'

// The object/array control: an editable tree (expand and collapse, edit leaves in place, add and
// remove entries) and a raw JSON mode, like web Storybook's react-editable-json-tree plus textarea.
// Raw JSON turns smart quotes off at the source and commits only valid JSON; while the draft does
// not parse, the editor stays in raw mode (web locks it the same way).

type Path = (string | number)[]

function isPlainContainer(value: unknown): value is Record<string, unknown> | unknown[] {
  return Array.isArray(value) || (typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype)
}

function setAt(root: unknown, path: Path, value: unknown): unknown {
  if (path.length === 0) return value
  const [head, ...rest] = path as [string | number, ...Path]
  if (Array.isArray(root)) {
    const copy = [...root]
    copy[head as number] = setAt(copy[head as number], rest, value)
    return copy
  }
  const object = root as Record<string, unknown>
  return { ...object, [head]: setAt(object[head], rest, value) }
}

function removeAt(root: unknown, path: Path): unknown {
  const parentPath = path.slice(0, -1)
  const key = path[path.length - 1]!
  const parent = parentPath.reduce<unknown>((node, part) => (node as Record<string | number, unknown>)[part], root)
  if (Array.isArray(parent)) return setAt(root, parentPath, parent.filter((_, i) => i !== key))
  const { [key]: _removed, ...rest } = parent as Record<string, unknown>
  return setAt(root, parentPath, rest)
}

function summary(value: unknown) {
  if (Array.isArray(value)) return `[${value.length} ${value.length === 1 ? 'item' : 'items'}]`
  if (isPlainContainer(value)) {
    const count = Object.keys(value).length
    return `{${count} ${count === 1 ? 'key' : 'keys'}}`
  }
  return ''
}

function stringify(value: unknown) {
  try {
    return JSON.stringify(value, null, 2) ?? ''
  } catch {
    return String(value)
  }
}

export function ObjectControl(props: ControlProps) {
  const theme = useTheme()
  const [raw, setRaw] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  // The editor measures its own text; a commit after each edit lets NitroUI lay out its new height.
  const [, relayout] = useReducer((count: number) => count + 1, 0)
  const commitRaw = useDebouncedCommit(props.onChange, 250)
  const readOnly = (props.argType.table as { readonly?: boolean } | undefined)?.readonly === true
  if (props.value !== undefined && !isPlainContainer(props.value)) {
    // Non-plain values (a string in an object control, a class instance): read-only, as on web.
    return <Text iosRenderer="label" fontSize={13} color={theme.secondaryLabel}>{stringify(props.value)}</Text>
  }
  return (
    <View layout={{ gap: 8 }}>
      <View layout={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text iosRenderer="label" fontSize={13} color={theme.secondaryLabel}>{summary(props.value)}</Text>
        {readOnly ? null : (
          <TextButton
            title={raw ? 'Edit as tree' : 'Edit JSON'}
            disabled={raw && error !== undefined}
            onPress={() => setRaw((value) => !value)}
          />
        )}
      </View>
      {raw ? (
        <View>
          {/* Web's raw mode is an auto-growing monospace textarea; this grows up to a cap and then scrolls.
              TODO: NitroUI's TextInput has no font props, so raw JSON uses the native CodeEditor. */}
          <View
            layout={framePadding}
            style={{ background: error === undefined ? theme.inputBorder : theme.error, cornerRadius: theme.radius }}
          >
            <View style={{ background: error === undefined ? theme.inputBg : (((theme.error & 0xffffff00) | 0x1a) >>> 0), cornerRadius: theme.radius - 1 }}>
              <CodeEditor
                text={stringify(props.value)}
                textColor={theme.inputTextColor}
                onTextChange={(text) => {
                  relayout()
                  try {
                    // Empty text is a parse error, as on web, not a cleared arg: clearing the editor to
                    // retype it would otherwise unset the arg and close the editor mid-edit.
                    const parsed: unknown = JSON.parse(text)
                    setError(undefined)
                    commitRaw(parsed)
                  } catch (cause) {
                    setError((cause as Error).message)
                  }
                }}
                layout={{ minHeight: 88, maxHeight: 360 }}
              />
            </View>
          </View>
          {error === undefined ? null : <Text iosRenderer="label" fontSize={12} color={theme.error} layout={{ marginTop: 4 }}>{error}</Text>}
        </View>
      ) : (
        <TreeNode path={[]} name={undefined} spokenName={props.name} value={props.value} root={props.value} readOnly={readOnly} onChange={props.onChange} depth={0} />
      )}
    </View>
  )
}

/** Rows of one level: a fixed gap between them, so neighbouring fields never touch. */
const rowGap = 6
/** Width of one nesting step, with a guide line down its left edge. */
const indent = 14

// Circle-minus and circle-plus in the 14 px grid of Storybook's icon set.
const circle = { d: 'M7 14A7 7 0 107 0a7 7 0 000 14zm0-1A6 6 0 107 1a6 6 0 000 12z', fillRule: 'evenodd' as const }
const RemoveIcon: IconData = { viewBox: [0, 0, 14, 14], paths: [{ d: 'M4 6.5h6a.5.5 0 010 1H4a.5.5 0 010-1z' }, circle] }
const AddIcon: IconData = {
  viewBox: [0, 0, 14, 14],
  paths: [{ d: 'M7.5 4v2.5H10a.5.5 0 010 1H7.5V10a.5.5 0 01-1 0V7.5H4a.5.5 0 010-1h2.5V4a.5.5 0 011 0z' }, circle],
}

/** A borderless icon button for removing an entry, sized for touch. */
function RemoveButton({ label, onPress, theme }: { label: string; onPress: () => void; theme: Theme }) {
  const tap = useTap(onPress)
  return (
    <Accessible
      accessibilityLabel={label}
      accessibilityRole="button"
      gestureRecognizers={tap}
      layout={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
    >
      <Icon icon={RemoveIcon} size={16} color={theme.error} />
    </Accessible>
  )
}

/** "+ Add item" / "+ Add key": a borderless link-style row under the entries. */
function AddButton({ title, onPress, theme }: { title: string; onPress: () => void; theme: Theme }) {
  const tap = useTap(onPress)
  return (
    <Accessible
      accessibilityLabel={title}
      accessibilityRole="button"
      gestureRecognizers={tap}
      layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 32, paddingRight: 8 }}
    >
      <Icon icon={AddIcon} size={16} color={theme.secondary} />
      <Text numberOfLines={1} iosRenderer="core-text" fontSize={13} fontWeight="bold" color={theme.secondary}>{title}</Text>
    </Accessible>
  )
}

function TreeNode({ path, name, spokenName, value, root, readOnly, onChange, depth, onRemove }: {
  path: Path
  name: string | undefined
  /** The accessibility name of a leaf: the arg name at the root, "parent 2" for array items, else the key. */
  spokenName: string | undefined
  value: unknown
  root: unknown
  readOnly: boolean
  onChange: (value: unknown) => void
  depth: number
  onRemove?: () => void
}) {
  const theme = useTheme()
  const [open, setOpen] = useState(depth < 3)
  const toggle = useTap(() => setOpen((value) => !value))
  const container = isPlainContainer(value)
  const label = name === undefined ? null : (
    <Text iosRenderer="core-text" fontSize={14} fontWeight="medium" color={theme.label} numberOfLines={1} layout={{ minWidth: 56, maxWidth: 120, flexShrink: 0 }}>{name}</Text>
  )
  const remove = readOnly || onRemove === undefined ? null : <RemoveButton label={`Remove ${name ?? 'item'}`} onPress={onRemove} theme={theme} />
  if (!container) {
    return (
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 }}>
        {label}
        <View layout={{ flex: 1 }}>
          <Leaf name={spokenName} value={value} readOnly={readOnly} onChange={(next) => onChange(setAt(root, path, next))} />
        </View>
        {remove}
      </View>
    )
  }
  const entries: [string | number, unknown][] = Array.isArray(value) ? value.map((item, i) => [i, item]) : Object.entries(value)
  const add = () => {
    if (Array.isArray(value)) {
      const last = value[value.length - 1]
      onChange(setAt(root, path, [...value, typeof last === 'object' ? structuredCloneLike(last) : (last ?? '')]))
    } else {
      let key = 'key'
      for (let i = 1; key in value; i++) key = `key${i}`
      onChange(setAt(root, path, { ...value, [key]: '' }))
    }
  }
  const nested = name !== undefined
  return (
    <View layout={{ gap: rowGap }}>
      {nested ? (
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 }}>
          {/* A disclosure button, like web's tree toggle (`aria-expanded`): NitroUI has no expanded state, so it is in the value. */}
          <Accessible
            accessibilityLabel={name}
            accessibilityValue={`${summary(value)}, ${open ? 'expanded' : 'collapsed'}`}
            accessibilityRole="button"
            gestureRecognizers={toggle}
            layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minHeight: 34 }}
          >
            <Text numberOfLines={1} iosRenderer="core-text" fontSize={12} color={theme.secondaryLabel} layout={{ width: 10 }}>{open ? '▾' : '▸'}</Text>
            {label}
            <Text iosRenderer="label" fontSize={13} color={theme.secondaryLabel}>{summary(value)}</Text>
          </Accessible>
          {remove}
        </View>
      ) : null}
      {open || !nested ? (
        // Nested levels sit one step in, along a thin guide line under the disclosure triangle.
        <View layout={{ gap: rowGap, paddingLeft: nested ? indent : 0, marginLeft: nested ? 4 : 0 }}>
          {nested ? <View layout={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 1 }} style={{ background: theme.appBorderColor }} /> : null}
          {entries.map(([key, child]) => (
            <TreeNode
              key={String(key)}
              path={[...path, key]}
              name={String(key)}
              spokenName={Array.isArray(value) && spokenName !== undefined ? `${spokenName} ${key}` : String(key)}
              value={child}
              root={root}
              readOnly={readOnly}
              onChange={onChange}
              depth={depth + 1}
              onRemove={() => onChange(removeAt(root, [...path, key]))}
            />
          ))}
          {readOnly ? null : <AddButton title={Array.isArray(value) ? 'Add item' : 'Add key'} onPress={add} theme={theme} />}
        </View>
      ) : null}
    </View>
  )
}

function structuredCloneLike(value: unknown): unknown {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

/** A primitive in place: text and numbers in a field, booleans in a switch, the rest read-only. */
function Leaf({ name, value, readOnly, onChange }: { name: string | undefined; value: unknown; readOnly: boolean; onChange: (value: unknown) => void }) {
  const theme = useTheme()
  const commit = useDebouncedCommit(onChange, 250)
  const [invalid, setInvalid] = useState(false)
  if (typeof value === 'boolean') return <Switch value={value} disabled={readOnly} onValueChange={onChange} accessibilityLabel={name} layout={{ alignSelf: 'flex-start' }} />
  if (typeof value === 'string') return <Field text={value} disabled={readOnly} onText={commit} />
  if (typeof value === 'number') {
    return (
      <Field
        text={String(value)}
        plain
        disabled={readOnly}
        error={invalid}
        onText={(text) => {
          const number = Number(text)
          setInvalid(text.trim() === '' || Number.isNaN(number))
          if (text.trim() !== '' && !Number.isNaN(number)) commit(number)
        }}
      />
    )
  }
  // null, undefined, functions, Dates: shown with their type instead of being dropped silently.
  const badge = value === null ? 'null' : value instanceof Date ? `Date ${value.toISOString()}` : typeof value
  return <Text numberOfLines={1} iosRenderer="core-text" fontSize={13} color={theme.secondaryLabel}>{badge}</Text>
}
