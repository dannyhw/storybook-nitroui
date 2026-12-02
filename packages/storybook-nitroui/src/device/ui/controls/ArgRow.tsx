import { memo, useCallback } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import type { Parameters, StoryId, StrictInputType } from 'storybook/internal/types'
import { useStorybookApi, useStorybookState } from '../../hooks.ts'
import { Control, controlType, type ControlType } from '../controls.tsx'
import { useRenderCount } from '../perf.ts'
import { Dot, TextButton } from '../primitives.tsx'
import { deepEqual } from '../session.ts'
import { isIOS, useTheme } from '../theme.ts'

/**
 * Widgets narrow enough to sit at the trailing edge of the row, as in iOS Settings and M3 lists.
 * Material 3 segmented buttons need the full width for their labels, so inline radios stack there.
 */
const trailingTypes = new Set<ControlType | undefined>(isIOS ? ['boolean', 'number', 'select', 'inline-radio'] : ['boolean', 'number', 'select'])

/** Web's "Set boolean" / "Set string" / ... buttons, with the value each one seeds. */
function setDefault(type: ControlType | undefined, argType: StrictInputType): { label: string; value: unknown } | undefined {
  switch (type) {
    case 'boolean': return { label: 'Set boolean', value: false }
    case 'text': return { label: 'Set string', value: '' }
    case 'number': return { label: 'Set number', value: 0 }
    case 'object': {
      const array = (argType.type as { name?: string } | undefined)?.name === 'array'
      return array ? { label: 'Set array', value: [] } : { label: 'Set object', value: {} }
    }
    // A native date picker cannot show "no date"; web shows empty inputs instead.
    case 'date': return { label: 'Set date', value: Date.now() }
    default: return undefined
  }
}

function summaryText(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value === 'object') return (value as { summary?: string }).summary
  return String(value)
}

/**
 * One arg. It subscribes to its own value only, so editing an arg re-renders this row and the
 * story, and nothing else in the chrome.
 */
export const ArgRow = memo(function ArgRow({ storyId, name, argType, parameters, last }: {
  storyId: StoryId
  name: string
  argType: StrictInputType
  parameters: Parameters | undefined
  last: boolean
}) {
  useRenderCount(`ArgRow:${name}`)
  const theme = useTheme()
  const api = useStorybookApi()
  const value = useStorybookState((state) => state.stories[storyId]?.args[name])
  const initial = useStorybookState((state) => state.stories[storyId]?.initialArgs[name])
  const onChange = useCallback((next: unknown) => api.updateArgs(storyId, { [name]: next }), [api, storyId, name])
  const reset = useCallback(() => api.resetArgs(storyId, [name]), [api, storyId, name])
  const type = controlType(argType)
  const disabled = (argType.control as { disable?: boolean } | undefined)?.disable === true
  const modified = !deepEqual(value, initial)
  const required = (argType.type as { required?: boolean } | undefined)?.required === true
  const table = (argType.table ?? {}) as { type?: unknown; defaultValue?: unknown }
  const defaultSummary = summaryText(table.defaultValue)
  const typeSummary = summaryText(table.type)
  const setter = value === undefined ? setDefault(type, argType) : undefined
  const isFunction = (argType.type as { name?: string } | undefined)?.name === 'function' || typeof value === 'function'

  let control
  if (type === undefined || disabled) {
    control = <Text color={theme.secondaryLabel}>{isFunction ? 'Logged in Actions' : '-'}</Text>
  } else if (setter !== undefined) {
    control = <TextButton title={setter.label} onPress={() => onChange(setter.value)} layout={{ alignSelf: 'flex-start' }} />
  } else {
    control = <Control name={name} argType={argType} type={type} value={value} onChange={onChange} parameters={parameters} />
  }
  const trailing = trailingTypes.has(type) || setter !== undefined || type === undefined || disabled

  return (
    <View layout={{ paddingHorizontal: 16, paddingVertical: isIOS ? 10 : 12, gap: 6 }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 30 }}>
        <View layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text fontSize={isIOS ? 17 : 16} color={theme.label} numberOfLines={1}>{name}</Text>
          {required ? <Text color={theme.error}>*</Text> : null}
          {modified ? <Dot color={theme.modified} size={7} /> : null}
        </View>
        {trailing ? control : null}
        {modified ? <TextButton title="↺" onPress={reset} /> : null}
      </View>
      {argType.description ? <Text fontSize={13} color={theme.secondaryLabel}>{argType.description}</Text> : null}
      {typeSummary !== undefined || defaultSummary !== undefined ? (
        <Text fontSize={12} color={theme.tertiaryLabel}>
          {[typeSummary, defaultSummary === undefined ? undefined : `default: ${defaultSummary}`].filter(Boolean).join('  ·  ')}
        </Text>
      ) : null}
      {trailing ? null : <View layout={{ marginTop: 2 }}>{control}</View>}
      {last || !isIOS ? null : <View layout={{ position: 'absolute', left: 16, right: 0, bottom: 0, height: 0.5 }} style={{ background: theme.separator }} />}
    </View>
  )
})
