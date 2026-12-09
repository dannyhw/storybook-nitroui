import { memo, useCallback } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import type { Parameters, StoryId, StrictInputType } from 'storybook/internal/types'
import { useStorybookApi, useStorybookState } from '../../hooks'
import { Control, controlType, type ControlType } from '../controls'
import { useRenderCount } from '../perf'
import { UndoIcon } from '../icons/storybookIcons'
import { IconButton, TextButton } from '../primitives'
import { deepEqual } from '../session'
import { useTheme } from '../theme'

/** Width of web's Name column on a phone-sized panel; the Control column takes the rest. */
export const NAME_COLUMN = 120

/** Controls that need the whole row: they go under the name instead of in the Control column. */
const fullWidthTypes = new Set<ControlType | undefined>(['object'])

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
 * One arg, as a row of web's ArgsTable: the name (bold, with a red asterisk when required), its
 * description and default below it, and the native control in the Control column. A modified arg
 * gets a reset icon. The row subscribes to its own value only, so editing an arg re-renders this row
 * and the story, and nothing else in the chrome.
 */
export const ArgRow = memo(function ArgRow({ storyId, name, argType, parameters }: {
  storyId: StoryId
  name: string
  argType: StrictInputType
  parameters: Parameters | undefined
  last?: boolean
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
    control = <Text numberOfLines={1} iosRenderer="core-text" fontSize={13} color={theme.textMutedColor}>{isFunction ? 'Logged in Actions' : '-'}</Text>
  } else if (setter !== undefined) {
    control = <TextButton title={setter.label} onPress={() => onChange(setter.value)} layout={{ alignSelf: 'flex-start' }} />
  } else {
    control = <Control name={name} argType={argType} type={type} value={value} onChange={onChange} parameters={parameters} />
  }
  const fullWidth = fullWidthTypes.has(type) && setter === undefined && !disabled
  const details = [typeSummary, defaultSummary === undefined ? undefined : `Default: ${defaultSummary}`].filter(Boolean).join('  ·  ')

  return (
    <View layout={{ paddingLeft: 20, paddingRight: 8, paddingVertical: 10, gap: 8 }} style={{ background: theme.appContentBg }}>
      <View layout={{ position: 'absolute', left: 0, right: 0, top: 0, height: 1 }} style={{ background: theme.appBorderColor }} />
      <View layout={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <View layout={{ width: fullWidth ? undefined : NAME_COLUMN, flex: fullWidth ? 1 : undefined, gap: 4, paddingTop: 2 }}>
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
            <Text fontSize={13} fontWeight="bold" color={theme.textColor} numberOfLines={2}>{name}</Text>
            {required ? <Text numberOfLines={1} iosRenderer="core-text" fontSize={13} color={theme.color.negative}>*</Text> : null}
          </View>
          {argType.description ? <Text iosRenderer="label" fontSize={12} color={theme.textMutedColor}>{argType.description}</Text> : null}
          {details === '' ? null : <Text iosRenderer="label" fontSize={11} color={theme.tertiaryLabel}>{details}</Text>}
        </View>
        {fullWidth ? null : <View layout={{ flex: 1, paddingLeft: 15, alignItems: 'stretch', minHeight: 30, justifyContent: 'center' }}>{control}</View>}
        <View layout={{ width: 36, alignItems: 'center' }}>
          {modified ? <IconButton icon={UndoIcon} label={`Reset ${name}`} size={30} onPress={reset} /> : null}
        </View>
      </View>
      {fullWidth ? <View layout={{ paddingRight: 12 }}>{control}</View> : null}
    </View>
  )
})
