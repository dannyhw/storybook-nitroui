import { useCallback, type ComponentProps } from 'react'
import { Text, useRootContext, View, type ViewSpec } from 'nitro-ui-renderer'
import { useCanvasStatus } from '../hooks.ts'
import { getStorybook } from '../runtime.ts'
import { useTheme } from './theme.ts'

/**
 * Hosts the story root. The story renders into the inner view through its own React root; this
 * component never re-renders on arg changes, only when the canvas status changes.
 */
export function StoryCanvas({ layout }: { layout?: ComponentProps<typeof View>['layout'] }) {
  const controller = useRootContext()
  const attach = useCallback((view: ViewSpec | null) => {
    if (view !== null) getStorybook().view.root.attach(view, controller)
  }, [controller])
  return (
    <View layout={{ flex: 1, ...layout }}>
      {/* Absolute at the origin, so the story root can lay itself out as a root without moving. */}
      <View ref={attach} layout={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} />
      <CanvasOverlay />
    </View>
  )
}

function CanvasOverlay() {
  const status = useCanvasStatus()
  const theme = useTheme()
  if (status.type === 'error') {
    return (
      <View layout={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, padding: 20 }} style={{ background: theme.background }}>
        <Text fontWeight="semibold" color={theme.error}>{status.title}</Text>
        {status.description ? <Text fontSize={12} color={theme.secondaryLabel} layout={{ marginTop: 8 }}>{status.description}</Text> : null}
      </View>
    )
  }
  if (status.type === 'preparing') {
    return (
      <View layout={{ position: 'absolute', left: 0, right: 0, bottom: 12, alignItems: 'center' }}>
        <Text fontSize={13} color={theme.secondaryLabel}>Loading story…</Text>
      </View>
    )
  }
  return null
}
