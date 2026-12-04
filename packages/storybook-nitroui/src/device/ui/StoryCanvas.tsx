import { useCallback, useMemo, type ComponentProps } from 'react'
import { Text, useRootContext, View, type ViewSpec } from 'nitro-ui-renderer'
import { useCanvasStatus, useStoryIndex } from '../hooks.ts'
import { getStorybook } from '../runtime.ts'
import { useStore } from '../Store.ts'
import { canvasInsets } from './preview/canvasInsets.ts'
import { EmptyMessage } from './primitives.tsx'
import { mainConfigPath } from './sidebar/StoryTree.tsx'
import { useTheme } from './theme.ts'

/**
 * Hosts the story root. The story renders into the inner view through its own React root; this
 * component never re-renders on arg changes, only when the canvas status changes.
 *
 * The default manager renders it full screen under its chrome and reports what the chrome covers
 * with `setCanvasInsets`; the story and the loading and error overlays stay inside those insets.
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
  const insets = useStore(canvasInsets, (value) => value)
  const empty = useStoryIndexEmpty()
  // An empty index replaces whatever the last story left behind (core shows "after HMR" errors when
  // the selected story's file goes away), like web's empty sidebar.
  if (empty || status.type === 'noPreview') {
    return (
      <View layout={{ position: 'absolute', left: insets.left, top: insets.top, right: insets.right, bottom: insets.bottom, justifyContent: 'center' }} style={{ background: theme.appContentBg }}>
        {empty ? (
          <EmptyMessage
            title="Your Storybook is empty"
            description={`Add a story file that matches the stories globs in ${mainConfigPath()}. It shows up here when you save it.`}
          />
        ) : (
          <EmptyMessage title="No preview" description="No story is selected. Pick one from the sidebar." />
        )}
      </View>
    )
  }
  if (status.type === 'error') {
    return (
      <View layout={{ position: 'absolute', left: insets.left, top: insets.top, right: insets.right, bottom: insets.bottom, padding: 20 }} style={{ background: theme.appContentBg }}>
        <View layout={{ padding: 16, gap: 8, borderWidth: 1 }} style={{ background: theme.dark ? 0x2a1610ff : 0xfff0ebff, borderColor: theme.dark ? 0xff693326 : 0xffc3adff, cornerRadius: theme.radius }}>
          <Text fontSize={14} fontWeight="bold" color={theme.negativeText}>{status.title}</Text>
          {status.description ? <Text fontSize={12} color={theme.textMutedColor}>{status.description}</Text> : null}
        </View>
      </View>
    )
  }
  if (status.type === 'preparing') {
    return (
      <View layout={{ position: 'absolute', left: insets.left, right: insets.right, bottom: insets.bottom + 12, alignItems: 'center' }}>
        <Text fontSize={13} color={theme.textMutedColor}>Loading story…</Text>
      </View>
    )
  }
  return null
}

/**
 * True when the index has no entries at all (no files match, or none of them export a story). Like
 * core's `*` selection, it counts every entry, so a project whose stories are all `!dev` still renders.
 */
function useStoryIndexEmpty() {
  const index = useStoryIndex()
  return useMemo(() => Object.keys(index.entries).length === 0, [index])
}
