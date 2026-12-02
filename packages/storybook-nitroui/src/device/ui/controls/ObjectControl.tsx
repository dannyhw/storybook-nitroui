import { useState } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import { Switch } from 'storybook-nitroui-controls'
import type { ControlProps } from '../controls.tsx'
import { TextButton, useTap } from '../primitives.tsx'
import { useTheme } from '../theme.ts'
import { Field } from './Field.tsx'
import { useDebouncedCommit } from './useDebouncedCommit.ts'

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
  const commitRaw = useDebouncedCommit(props.onChange, 250)
  const readOnly = (props.argType.table as { readonly?: boolean } | undefined)?.readonly === true
  if (props.value !== undefined && !isPlainContainer(props.value)) {
    // Non-plain values (a string in an object control, a class instance): read-only, as on web.
    return <Text fontSize={13} color={theme.secondaryLabel}>{stringify(props.value)}</Text>
  }
  return (
    <View layout={{ gap: 6 }}>
      <View layout={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text fontSize={13} color={theme.secondaryLabel}>{summary(props.value)}</Text>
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
          <Field
            text={stringify(props.value)}
            multiline
            plain
            error={error !== undefined}
            onText={(text) => {
              try {
                const parsed: unknown = text.trim() === '' ? undefined : JSON.parse(text)
                setError(undefined)
                commitRaw(parsed)
              } catch (cause) {
                setError((cause as Error).message)
              }
            }}
          />
          {error === undefined ? null : <Text fontSize={12} color={theme.error} layout={{ marginTop: 4 }}>{error}</Text>}
        </View>
      ) : (
        <TreeNode path={[]} name={undefined} value={props.value} root={props.value} readOnly={readOnly} onChange={props.onChange} depth={0} />
      )}
    </View>
  )
}

function TreeNode({ path, name, value, root, readOnly, onChange, depth, onRemove }: {
  path: Path
  name: string | undefined
  value: unknown
  root: unknown
  readOnly: boolean
  onChange: (value: unknown) => void
  depth: number
  onRemove?: () => void
}) {
  const theme = useTheme()
  const [open, setOpen] = useState(depth < 2)
  const toggle = useTap(() => setOpen((value) => !value))
  const container = isPlainContainer(value)
  const label = name === undefined ? null : (
    <Text fontSize={14} fontWeight="medium" color={theme.label} layout={{ minWidth: 60 }}>{name}</Text>
  )
  const remove = readOnly || onRemove === undefined ? null : <TextButton title="−" destructive onPress={onRemove} />
  if (!container) {
    return (
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: depth * 12, minHeight: 36 }}>
        {label}
        <View layout={{ flex: 1 }}>
          <Leaf value={value} readOnly={readOnly} onChange={(next) => onChange(setAt(root, path, next))} />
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
  return (
    <View layout={{ paddingLeft: depth === 0 ? 0 : depth * 12 }}>
      {name === undefined ? null : (
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 }}>
          <View gestureRecognizers={toggle} layout={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
            <Text fontSize={12} color={theme.secondaryLabel}>{open ? '▾' : '▸'}</Text>
            {label}
            <Text fontSize={13} color={theme.secondaryLabel}>{summary(value)}</Text>
          </View>
          {remove}
        </View>
      )}
      {open || name === undefined ? (
        <View>
          {entries.map(([key, child]) => (
            <TreeNode
              key={String(key)}
              path={[...path, key]}
              name={String(key)}
              value={child}
              root={root}
              readOnly={readOnly}
              onChange={onChange}
              depth={name === undefined ? 0 : 1}
              onRemove={() => onChange(removeAt(root, [...path, key]))}
            />
          ))}
          {readOnly ? null : <TextButton title={Array.isArray(value) ? '+ Add item' : '+ Add key'} onPress={add} layout={{ alignSelf: 'flex-start' }} />}
        </View>
      ) : null}
    </View>
  )
}

function structuredCloneLike(value: unknown): unknown {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

/** A primitive in place: text and numbers in a field, booleans in a switch, the rest read-only. */
function Leaf({ value, readOnly, onChange }: { value: unknown; readOnly: boolean; onChange: (value: unknown) => void }) {
  const theme = useTheme()
  const commit = useDebouncedCommit(onChange, 250)
  const [invalid, setInvalid] = useState(false)
  if (typeof value === 'boolean') return <Switch value={value} disabled={readOnly} onValueChange={onChange} layout={{ alignSelf: 'flex-start' }} />
  if (typeof value === 'string') return <Field text={value} disabled={readOnly} onText={commit} layout={{ paddingVertical: 6 }} />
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
        layout={{ paddingVertical: 6 }}
      />
    )
  }
  // null, undefined, functions, Dates: shown with their type instead of being dropped silently.
  const badge = value === null ? 'null' : value instanceof Date ? `Date ${value.toISOString()}` : typeof value
  return <Text fontSize={13} color={theme.secondaryLabel}>{badge}</Text>
}
