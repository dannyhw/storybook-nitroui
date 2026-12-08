import { useCallback, useMemo, type ComponentProps, type ReactNode } from 'react'
import { ScrollView, ScrollViewContent, Text, View, type ViewSpec } from 'nitro-ui-renderer'
import { CodeEditor } from 'storybook-nitroui-controls'
import { CanvasHost, type CanvasRoot } from '../../renderer/CanvasRoot'
import { useCanvasStatus, useStoryIndex } from '../hooks'
import { getStorybook } from '../runtime'
import { useStore } from '../Store'
import { canvasInsets } from './preview/canvasInsets'
import { EmptyMessage } from './primitives'
import { mainConfigPath } from './sidebar/StoryTree'
import { useTheme } from './theme'

/**
 * Shows the story canvas: the story, rendered in this React root by `CanvasHost`, and the loading,
 * error and empty overlays. Only its inner frame re-renders when the chrome's insets change, and only
 * the overlay when the canvas status changes; the story re-renders on its own, never through it.
 *
 * It lays the story out in whatever space its `layout` gives it, so a custom manager can place it in
 * a flex cell. The default manager renders it full screen under its chrome instead and reports what
 * the chrome covers with `setCanvasInsets`, so sheets that move every frame don't re-render the layout.
 */
export function StoryCanvas({ layout }: { layout?: ComponentProps<typeof View>['layout'] }) {
  const root = getStorybook().view.root
  return (
    <View layout={{ flex: 1, ...layout }}>
      <CanvasFrame root={root}>
        <CanvasHost root={root} />
        <CanvasOverlay />
      </CanvasFrame>
    </View>
  )
}

/**
 * The part of the canvas the chrome leaves uncovered. Its children are elements `StoryCanvas`
 * created, so a moving sheet re-renders this view only, and the story is laid out again in its new frame.
 */
function CanvasFrame({ root, children }: { root: CanvasRoot; children: ReactNode }) {
  const insets = useStore(canvasInsets, (value) => value)
  // The cleanup clears the view only if a newer canvas has not replaced it.
  const ref = useCallback((view: ViewSpec | null) => (view === null ? undefined : root.setView(view)), [root])
  return (
    <View ref={ref} layout={{ position: 'absolute', left: insets.left, top: insets.top, right: insets.right, bottom: insets.bottom }}>
      {children}
    </View>
  )
}

const fill = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const

function CanvasOverlay() {
  const status = useCanvasStatus()
  const theme = useTheme()
  const empty = useStoryIndexEmpty()
  // An empty index replaces whatever the last story left behind (core shows "after HMR" errors when
  // the selected story's file goes away), like web's empty sidebar.
  if (empty || status.type === 'noPreview') {
    return (
      <View layout={{ ...fill, justifyContent: 'center' }} style={{ background: theme.appContentBg }}>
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
      <View layout={fill} style={{ background: theme.appContentBg }}>
        {/* Long messages and stacks scroll inside the canvas instead of running past the card. */}
        <ScrollView layout={{ flex: 1 }}>
          <ScrollViewContent layout={{ padding: 20 }}>
            <View layout={{ padding: 16, gap: 8, borderWidth: 1 }} style={{ background: theme.dark ? 0x2a1610ff : 0xfff0ebff, borderColor: theme.dark ? 0xff693326 : 0xffc3adff, cornerRadius: theme.radius }}>
              <Text fontSize={14} fontWeight="bold" color={theme.negativeText}>{status.title}</Text>
              {/* Web's monospace `<pre>`. TODO: NitroUI's Text is not selectable, so the
                  detail uses the native CodeEditor, read-only, which selects and copies like the web page. */}
              {status.description ? (
                <CodeEditor
                  text={status.description}
                  readOnly
                  fontSize={12}
                  textColor={theme.textMutedColor}
                  layout={{ marginHorizontal: -10, marginVertical: -8 }}
                />
              ) : null}
            </View>
          </ScrollViewContent>
        </ScrollView>
      </View>
    )
  }
  if (status.type === 'preparing') {
    return (
      <View layout={{ position: 'absolute', left: 0, right: 0, bottom: 12, alignItems: 'center' }}>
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
