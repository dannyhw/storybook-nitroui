import { useCallback, useEffect, useState } from 'react'
import { Text, useSafeAreaInsets, View } from 'nitro-ui-renderer'
import type { StoryId } from 'storybook/internal/types'
import { useStorybookApi } from '../../hooks'
import { BottomBarIcon, BottomBarToggleIcon, CloseIcon, ExpandIcon, MenuIcon, SidebarAltIcon } from '../icons/storybookIcons'
import { Inspector } from '../Inspector'
import { useRenderCount } from '../perf'
import { setCanvasInsets } from '../preview/canvasInsets'
import { useRemotePresentation, useRemoteShowUi } from '../preview/remotePresentation'
import { IconButton } from '../primitives'
import { readUiValue, writeUiValue } from '../session'
import { Sidebar } from '../sidebar/Sidebar'
import { StoryCanvas } from '../StoryCanvas'
import { useTheme } from '../theme'
import { ExitFullscreenButton, useCanvasBackground, useFullStoryName, useRootSize } from './shared'

type PanelPosition = 'bottom' | 'right'

const SIDEBAR_WIDTH = 260
const TOOLBAR_HEIGHT = 40
/**
 * The right panel's width: its ArgsTable fits a control beside the 120 pt Name column (a date control
 * needs about 200 pt). Narrower, controls squash and truncate.
 */
const PANEL_WIDTH = 400
/**
 * The narrowest canvas a story keeps beside a right panel. When the panel and this do not fit beside the
 * sidebar (an 11-inch iPad in portrait), the panel goes to the bottom until there is room.
 */
const MIN_CANVAS_WIDTH = 360

/** A boolean or string the user toggles, saved with the session. */
function useSavedState<T>(key: string, initial: () => T) {
  const [value, setValue] = useState<T>(() => readUiValue<T | undefined>(key, undefined) ?? initial())
  const set = useCallback((next: T) => {
    setValue(next)
    writeUiValue(key, next)
  }, [key])
  return [value, set] as const
}

/**
 * The tablet and landscape manager, after web Storybook's desktop layout: the sidebar on the left,
 * a toolbar above the story, and the addon panel at the bottom or on the right, which its tab bar
 * moves and hides like web's. The canvas stays full screen under the chrome, which reports what it
 * covers as canvas insets. Sidebar, panel, panel position and fullscreen are saved with the session.
 */
export function DesktopLayout() {
  useRenderCount('DesktopLayout')
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const size = useRootSize()
  const api = useStorybookApi()
  const background = useCanvasBackground()
  const [sidebarOpen, setSidebarOpen] = useSavedState('desktopSidebar', () => size.width >= 900)
  const [panelOpen, setPanelOpen] = useSavedState('desktopPanel', () => true)
  const [savedPosition, setPosition] = useSavedState<PanelPosition>('panelPosition', () => (size.height >= 700 ? 'bottom' : 'right'))
  const [savedFullscreen, setFullscreen] = useSavedState('desktopFullscreen', () => false)
  // A web Storybook driving the device shows the story alone, as fullscreen does, without the exit button.
  const presented = useRemotePresentation()
  // An agent asked for the device UI: leave fullscreen without forgetting it.
  const showUi = useRemoteShowUi()
  const fullscreen = (savedFullscreen && !showUi) || presented

  const showSidebar = sidebarOpen && !fullscreen
  const showPanel = panelOpen && !fullscreen
  const sidebarWidth = showSidebar ? SIDEBAR_WIDTH + insets.left : 0
  const panelHeight = Math.round(Math.min(360, Math.max(220, size.height * 0.35)))
  const mainWidth = size.width - sidebarWidth - insets.right
  const panelWidth = PANEL_WIDTH
  // The saved position is kept; a right panel that would squeeze the story and the controls shows at the bottom.
  const fitsRight = mainWidth - panelWidth - 2 >= MIN_CANVAS_WIDTH
  const position = savedPosition === 'right' && fitsRight ? 'right' : 'bottom'
  const toolbarBottom = fullscreen ? insets.top : insets.top + TOOLBAR_HEIGHT

  useEffect(() => {
    setCanvasInsets({
      top: toolbarBottom,
      left: showSidebar ? sidebarWidth + 1 : insets.left,
      right: showPanel && position === 'right' ? panelWidth + insets.right + 1 : insets.right,
      bottom: showPanel && position === 'bottom' ? panelHeight + insets.bottom + 1 : insets.bottom,
    })
  }, [toolbarBottom, showSidebar, sidebarWidth, showPanel, position, panelWidth, panelHeight, insets.left, insets.right, insets.bottom])
  useEffect(() => () => setCanvasInsets({ top: 0, left: 0, right: 0, bottom: 0 }), [])

  const select = useCallback((storyId: StoryId) => api.selectStory(storyId), [api])
  const mainLeft = showSidebar ? sidebarWidth + 1 : 0

  return (
    <View layout={{ flex: 1 }} style={{ background }}>
      <StoryCanvas layout={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} />
      {showSidebar ? (
        <View
          layout={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: sidebarWidth + 1, paddingLeft: insets.left, paddingTop: insets.top }}
          style={{ background: theme.appBg }}
        >
          <View layout={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 1 }} style={{ background: theme.appBorderColor }} />
          <Sidebar onSelect={select} trailing={<IconButton icon={MenuIcon} label="Hide sidebar" onPress={() => setSidebarOpen(false)} />} bottomPadding={insets.bottom + 16} />
        </View>
      ) : null}
      {fullscreen ? null : (
        <Toolbar
          left={mainLeft}
          sidebarOpen={showSidebar}
          panelOpen={showPanel}
          onSidebar={() => setSidebarOpen(!sidebarOpen)}
          onPanel={() => setPanelOpen(!panelOpen)}
          // While an agent asks for the device UI, fullscreen would not show, so the button is hidden.
          onFullscreen={showUi ? undefined : () => setFullscreen(true)}
        />
      )}
      {showPanel ? (
        <View
          layout={position === 'bottom'
            ? { position: 'absolute', left: mainLeft, right: 0, bottom: 0, height: panelHeight + insets.bottom + 1, paddingBottom: insets.bottom, paddingRight: insets.right, paddingTop: 1 }
            : { position: 'absolute', right: 0, top: toolbarBottom, bottom: 0, width: panelWidth + insets.right + 1, paddingRight: insets.right, paddingBottom: insets.bottom, paddingLeft: 1 }}
          style={{ background: theme.appContentBg }}
        >
          <View layout={position === 'bottom' ? { position: 'absolute', left: 0, right: 0, top: 0, height: 1 } : { position: 'absolute', left: 0, top: 0, bottom: 0, width: 1 }} style={{ background: theme.appBorderColor }} />
          <Inspector
            keyboardAware
            trailing={
              <View layout={{ flexDirection: 'row' }}>
                {fitsRight ? (
                  <IconButton
                    icon={position === 'bottom' ? SidebarAltIcon : BottomBarIcon}
                    label={position === 'bottom' ? 'Move addon panel to right' : 'Move addon panel to bottom'}
                    onPress={() => setPosition(position === 'bottom' ? 'right' : 'bottom')}
                  />
                ) : null}
                <IconButton icon={CloseIcon} label="Hide addon panel" onPress={() => setPanelOpen(false)} />
              </View>
            }
          />
        </View>
      ) : null}
      {savedFullscreen && !presented && !showUi ? <ExitFullscreenButton onPress={() => setFullscreen(false)} /> : null}
    </View>
  )
}

/**
 * The toolbar above the canvas, after web's preview toolbar: the sidebar toggle and the story's
 * name on the left; fullscreen and the addon panel toggle on the right.
 */
function Toolbar({ left, sidebarOpen, panelOpen, onSidebar, onPanel, onFullscreen }: {
  left: number
  sidebarOpen: boolean
  panelOpen: boolean
  onSidebar: () => void
  onPanel: () => void
  onFullscreen?: () => void
}) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const name = useFullStoryName()
  return (
    <View layout={{ position: 'absolute', left, right: 0, top: 0, height: insets.top + TOOLBAR_HEIGHT + 1, paddingTop: insets.top, paddingRight: insets.right, paddingLeft: sidebarOpen ? 0 : insets.left }} style={{ background: theme.barBg }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', height: TOOLBAR_HEIGHT, paddingHorizontal: 6, gap: 4 }}>
        {sidebarOpen ? null : <IconButton icon={MenuIcon} label="Show sidebar" onPress={onSidebar} />}
        <Text fontSize={13} fontWeight="bold" color={theme.barTextColor} numberOfLines={1} layout={{ flex: 1, paddingHorizontal: 8 }}>{name}</Text>
        {onFullscreen === undefined ? null : <IconButton icon={ExpandIcon} label="Enter full screen" onPress={onFullscreen} />}
        <IconButton icon={BottomBarToggleIcon} label={panelOpen ? 'Hide addon panel' : 'Show addon panel'} active={panelOpen} onPress={onPanel} />
      </View>
      <View layout={{ height: 1 }} style={{ background: theme.appBorderColor }} />
    </View>
  )
}
