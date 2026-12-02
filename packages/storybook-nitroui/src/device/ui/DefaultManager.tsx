import { useCallback, useEffect, useRef, useState } from 'react'
import { createSplitNavigator, NavigationContainer, useNavigation, useSplitView, type SplitNavigationProp } from 'nitro-ui-navigation'
import { Text, useSafeAreaInsets, View } from 'nitro-ui-renderer'
import { BottomSheet, type SheetDetent } from 'storybook-nitroui-containers'
import type { StoryId } from 'storybook/internal/types'
import { useSelectedStoryId, useStorybookApi, useStorybookState } from '../hooks.ts'
import { getStorybook } from '../runtime.ts'
import { Inspector } from './Inspector.tsx'
import { useRenderCount } from './perf.ts'
import { setCanvasBottomInset, setCanvasHorizontalInsets } from './preview/canvasInsets.ts'
import { readUiValue, writeUiValue } from './session.ts'
import { StoryTree } from './sidebar/StoryTree.tsx'
import { StoryCanvas } from './StoryCanvas.tsx'
import { useTheme } from './theme.ts'

type Routes = { Stories: undefined; Story: undefined }
const Split = createSplitNavigator<Routes>()

/**
 * The default on-device manager, on NitroUI's split navigator:
 *
 * - Tablets (iPad, Android at 600 dp and wider): the story tree in the sidebar, the canvas in the
 *   detail column and Controls / Actions / Globals in the trailing inspector column.
 * - Phones: one native stack (tree, then story) with the inspector in a non-modal bottom sheet. At
 *   its collapsed and medium heights the story stays visible and interactive above it.
 *
 * The story screen is a single route (`getId` is constant), so switching stories never remounts the
 * canvas: the selection changes in the store and only the story root re-renders.
 */
export function DefaultManager() {
  useRenderCount('DefaultManager')
  const initialStoryId = getStorybook().initialStoryId
  return (
    <NavigationContainer>
      <Split.Navigator
        initialRouteName={initialStoryId === undefined ? undefined : 'Story'}
        placeholder={<Placeholder />}
        inspectorWidth={380}
      >
        <Split.Screen name="Stories" component={SidebarScreen} options={{ title: 'Storybook' }} />
        <Split.Screen
          name="Story"
          component={StoryScreen}
          getId={() => 'story'}
          options={{ title: '', inspector: <TabletInspector />, inspectorTitle: 'Inspector' }}
        />
      </Split.Navigator>
    </NavigationContainer>
  )
}

function Placeholder() {
  const theme = useTheme()
  // The sidebar and inspector float over the detail column and report themselves as safe-area insets.
  const insets = useSafeAreaInsets()
  return (
    <View layout={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, paddingLeft: 24 + insets.left, paddingRight: 24 + insets.right }} style={{ background: theme.background }}>
      <Text fontSize={20} fontWeight="semibold" color={theme.label}>No story selected</Text>
      <Text color={theme.secondaryLabel} layout={{ marginTop: 6 }}>Pick a story in the sidebar.</Text>
    </View>
  )
}

function SidebarScreen() {
  useRenderCount('SidebarScreen')
  const navigation = useNavigation<SplitNavigationProp<Routes>>()
  const { isCollapsed } = useSplitView()
  const api = useStorybookApi()
  const insets = useSafeAreaInsets()
  const select = useCallback((storyId: StoryId) => {
    api.selectStory(storyId)
    navigation.showDetail('Story')
  }, [api, navigation])
  // A story selected from outside the native UI (web manager, MCP, test runner) opens the canvas
  // too, so the story root attaches and renders. The Story route has a constant id, so showing it
  // again while it is open keeps it as it is.
  const selected = useSelectedStoryId()
  const previous = useRef(selected)
  useEffect(() => {
    if (selected === undefined || selected === previous.current) return
    previous.current = selected
    navigation.showDetail('Story')
  }, [navigation, selected])
  return (
    <View layout={{ flex: 1, paddingTop: insets.top }}>
      <StoryTree onSelect={select} highlightSelection={!isCollapsed} />
    </View>
  )
}

/** "Button / Primary" for the navigation bar. */
function useStoryTitle() {
  return useStorybookState((state) => {
    const entry = state.storyId === undefined ? undefined : state.index.entries[state.storyId]
    return entry === undefined ? '' : `${entry.title.split('/').pop()} / ${entry.name}`
  })
}

function StoryScreen() {
  useRenderCount('StoryScreen')
  const navigation = useNavigation<SplitNavigationProp<Routes>>()
  const { isCollapsed, showInspector } = useSplitView()
  const title = useStoryTitle()
  const insets = useSafeAreaInsets()
  const theme = useTheme()
  useEffect(() => {
    navigation.setOptions({ title })
  }, [navigation, title])
  useEffect(() => {
    if (!isCollapsed) showInspector()
  }, [isCollapsed, showInspector])
  // The sidebar and inspector columns float over the canvas; keep the story between them.
  useEffect(() => {
    setCanvasHorizontalInsets(isCollapsed ? 0 : insets.left, isCollapsed ? 0 : insets.right)
  }, [isCollapsed, insets.left, insets.right])
  useEffect(() => () => setCanvasHorizontalInsets(0, 0), [])
  return (
    <View layout={{ flex: 1, paddingTop: insets.top }} style={{ background: theme.background }}>
      <StoryCanvas />
      {isCollapsed ? <ControlsSheet title={title} /> : null}
    </View>
  )
}

/** The phone's inspector: a non-modal sheet that keeps the story visible above it. */
function ControlsSheet({ title }: { title: string }) {
  useRenderCount('ControlsSheet')
  const [detent, setDetent] = useState<SheetDetent>(() => readUiValue<SheetDetent>('sheetDetent', 'collapsed'))
  useEffect(() => () => setCanvasBottomInset(0), [])
  return (
    <BottomSheet
      open
      detents={['collapsed', 'medium', 'large']}
      detent={detent}
      onDetentChange={(next) => {
        setDetent(next)
        writeUiValue('sheetDetent', next)
      }}
      onCoveredHeightChange={setCanvasBottomInset}
      title={title}
    >
      <Inspector inSheet />
    </BottomSheet>
  )
}

/** The inspector column on tablets. On phones the sheet hosts the panels, so this renders nothing. */
function TabletInspector() {
  const { isCollapsed } = useSplitView()
  if (isCollapsed) return null
  return <Inspector keyboardAware />
}
