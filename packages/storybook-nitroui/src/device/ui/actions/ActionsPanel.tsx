import { memo } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import { useStore } from '../../Store'
import { ClearIcon } from '../icons/storybookIcons'
import { useRenderCount } from '../perf'
import { EmptyMessage, TextButton } from '../primitives'
import { useTheme } from '../theme'
import { actionsStore, clearActions, formatArgs, type LoggedAction } from './actionsStore'

/**
 * The Actions panel, like web's action logger: newest first, one bordered row per call with its
 * name, arguments and a count badge for repeats, and a Clear button.
 */
export function ActionsPanel() {
  useRenderCount('ActionsPanel')
  const actions = useStore(actionsStore, (list) => list)
  if (actions.length === 0) {
    return (
      <EmptyMessage
        title="No actions yet"
        description="Interact with the story. Calls to args with an `action` argType, `parameters.actions.argTypesRegex` matches and `fn()` spies show here."
      />
    )
  }
  return (
    <View>
      {actions.map((action) => <ActionRow key={action.id} action={action} />)}
      <View layout={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 12, paddingTop: 10 }}>
        <TextButton title="Clear" icon={ClearIcon} onPress={clearActions} />
      </View>
    </View>
  )
}

const ActionRow = memo(function ActionRow({ action }: { action: LoggedAction }) {
  const theme = useTheme()
  return (
    <View layout={{ paddingHorizontal: 20, paddingVertical: 8, gap: 4 }}>
      <View layout={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 1 }} style={{ background: theme.appBorderColor }} />
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {action.count > 1 ? (
          <View layout={{ paddingHorizontal: 5, minWidth: 18, height: 16, alignItems: 'center', justifyContent: 'center' }} style={{ background: theme.appBorderColor, cornerRadius: 8 }}>
            <Text numberOfLines={1} iosRenderer="core-text" fontSize={11} fontWeight="bold" color={theme.textMutedColor}>{String(action.count)}</Text>
          </View>
        ) : null}
        <Text numberOfLines={1} iosRenderer="core-text" fontSize={13} fontWeight="bold" color={theme.textColor} layout={{ flex: 1 }}>{`${action.name}:`}</Text>
        <Text numberOfLines={1} iosRenderer="core-text" fontSize={11} color={theme.tertiaryLabel}>{new Date(action.time).toLocaleTimeString()}</Text>
      </View>
      {action.args === undefined ? null : <Text fontSize={12} color={theme.textMutedColor} numberOfLines={4}>{formatArgs(action.args)}</Text>}
    </View>
  )
})
