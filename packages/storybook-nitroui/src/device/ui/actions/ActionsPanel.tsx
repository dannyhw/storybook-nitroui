import { memo } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import { useStore } from '../../Store.ts'
import { useRenderCount } from '../perf.ts'
import { Section, TextButton } from '../primitives.tsx'
import { isIOS, useTheme } from '../theme.ts'
import { actionsStore, clearActions, formatArgs, type LoggedAction } from './actionsStore.ts'

/** The Actions panel: newest first, with a count for repeated calls and a Clear button. */
export function ActionsPanel() {
  useRenderCount('ActionsPanel')
  const theme = useTheme()
  const actions = useStore(actionsStore, (list) => list)
  if (actions.length === 0) {
    return (
      <View layout={{ padding: 20, gap: 6 }}>
        <Text fontWeight="semibold" color={theme.label}>No actions yet</Text>
        <Text fontSize={14} color={theme.secondaryLabel}>
          Interact with the story. Calls to args with an `action` argType, `parameters.actions.argTypesRegex` matches and `fn()` spies show here.
        </Text>
      </View>
    )
  }
  return (
    <View layout={{ paddingBottom: 16 }}>
      <View layout={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 16, paddingVertical: 4 }}>
        <TextButton title="Clear" onPress={clearActions} />
      </View>
      <Section>
        {actions.map((action, index) => <ActionRow key={action.id} action={action} last={index === actions.length - 1} />)}
      </Section>
    </View>
  )
}

const ActionRow = memo(function ActionRow({ action, last }: { action: LoggedAction; last: boolean }) {
  const theme = useTheme()
  return (
    <View layout={{ paddingHorizontal: 16, paddingVertical: 10, gap: 4 }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text fontWeight="semibold" color={theme.label} layout={{ flex: 1 }}>{action.name}</Text>
        {action.count > 1 ? (
          <View layout={{ paddingHorizontal: 7, paddingVertical: 1 }} style={{ background: theme.fill, cornerRadius: 9 }}>
            <Text fontSize={12} color={theme.secondaryLabel}>{String(action.count)}</Text>
          </View>
        ) : null}
        <Text fontSize={12} color={theme.tertiaryLabel}>{new Date(action.time).toLocaleTimeString()}</Text>
      </View>
      <Text fontSize={13} color={theme.secondaryLabel} numberOfLines={4}>{formatArgs(action.args)}</Text>
      {last || !isIOS ? null : <View layout={{ position: 'absolute', left: 16, right: 0, bottom: 0, height: 0.5 }} style={{ background: theme.separator }} />}
    </View>
  )
})
