import { useCallback, useEffect, useRef, useState } from 'react'
import { Text, useSafeAreaInsets, View } from 'nitro-ui-renderer'
import { Accessible, BottomSheet, type SheetDetent } from 'storybook-nitroui-containers'
import type { StoryId } from 'storybook/internal/types'
import { useStorybookApi } from '../../hooks'
import { Icon } from '../icons/Icon'
import { BottomBarToggleIcon, CloseIcon, ExpandIcon, MenuIcon } from '../icons/storybookIcons'
import { Inspector } from '../Inspector'
import { useRenderCount } from '../perf'
import { setCanvasInsets } from '../preview/canvasInsets'
import { useRemotePresentation, useRemoteShowUi } from '../preview/remotePresentation'
import { IconButton, useTap } from '../primitives'
import { readUiValue, writeUiValue } from '../session'
import { Sidebar } from '../sidebar/Sidebar'
import { StoryCanvas } from '../StoryCanvas'
import { useTheme } from '../theme'
import { ExitFullscreenButton, useCanvasBackground, useFullStoryName } from './shared'

type OpenSheet = 'none' | 'navigation' | 'addons'

/** Web's mobile bottom bar: 40 px of buttons above the home indicator, with a top border. */
const BAR_HEIGHT = 40
const SHEET_DETENTS: SheetDetent[] = ['medium', 'large']

/**
 * The phone manager, after web Storybook's mobile UI and React Native Storybook: the story fills the
 * screen, a slim bottom bar opens the navigation sheet (the web sidebar) and the addons sheet (the
 * web addon panel). Both are native non-modal sheets: at their medium height the story stays
 * visible and interactive above them, and moves up by the height they cover. Fullscreen hides the
 * bar and leaves a small button to bring it back. Which sheet is open, its height and fullscreen are
 * saved with the session. While a web Storybook drives the device, only the story shows: no bar,
 * sheets or button, and the sheets come back as they were.
 */
export function PhoneLayout() {
  useRenderCount('PhoneLayout')
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const api = useStorybookApi()
  const background = useCanvasBackground()
  const [sheet, setSheetState] = useState<OpenSheet>(() => readUiValue<OpenSheet>('phoneSheet', 'none'))
  const [navigationDetent, setNavigationDetent] = useState<SheetDetent>(() => readUiValue<SheetDetent>('navigationDetent', 'medium'))
  const [addonsDetent, setAddonsDetent] = useState<SheetDetent>(() => readUiValue<SheetDetent>('addonsDetent', 'medium'))
  const [savedFullscreen, setFullscreenState] = useState<boolean>(() => readUiValue('fullscreen', false))
  const presented = useRemotePresentation()
  // An agent asked for the device UI: leave fullscreen without forgetting it.
  const showUi = useRemoteShowUi()
  const fullscreen = savedFullscreen && !showUi

  const setSheet = useCallback((next: OpenSheet) => {
    setSheetState(next)
    writeUiValue('phoneSheet', next)
  }, [])
  const setFullscreen = (next: boolean) => {
    setFullscreenState(next)
    writeUiValue('fullscreen', next)
    if (next) setSheet('none')
  }

  // The story sits below the status bar and above the bar or the open sheet, whichever is taller.
  // Sheet heights go straight to the inset store, so moving a sheet never re-renders the chrome.
  const covered = useRef({ navigation: 0, addons: 0 })
  const barHeight = fullscreen || presented ? 0 : BAR_HEIGHT + 1 + insets.bottom
  const barHeightRef = useRef(barHeight)
  barHeightRef.current = barHeight
  const applyInsets = useCallback(() => {
    const sheets = Math.max(covered.current.navigation, covered.current.addons)
    setCanvasInsets({ top: insets.top, left: insets.left, right: insets.right, bottom: Math.max(barHeightRef.current, sheets) })
  }, [insets.top, insets.left, insets.right])
  useEffect(() => applyInsets(), [applyInsets, barHeight])
  useEffect(() => () => setCanvasInsets({ top: 0, left: 0, right: 0, bottom: 0 }), [])
  const onNavigationCovered = useCallback((height: number) => {
    covered.current.navigation = height
    applyInsets()
  }, [applyInsets])
  const onAddonsCovered = useCallback((height: number) => {
    covered.current.addons = height
    applyInsets()
  }, [applyInsets])

  // A story picked in the sheet renders behind it; a full-height sheet lowers so the story shows.
  const select = useCallback((storyId: StoryId) => {
    api.selectStory(storyId)
    setNavigationDetent((detent) => {
      if (detent !== 'large') return detent
      writeUiValue('navigationDetent', 'medium')
      return 'medium'
    })
  }, [api])
  const closeSheet = useCallback(() => setSheet('none'), [setSheet])

  return (
    <View layout={{ flex: 1 }} style={{ background: background }}>
      <StoryCanvas layout={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} />
      {presented ? null : fullscreen ? (
        <ExitFullscreenButton onPress={() => setFullscreen(false)} />
      ) : (
        <BottomBar
          onMenu={() => setSheet(sheet === 'navigation' ? 'none' : 'navigation')}
          onAddons={() => setSheet(sheet === 'addons' ? 'none' : 'addons')}
          // While an agent asks for the device UI, fullscreen would not show, so the button is hidden.
          onFullscreen={showUi ? undefined : () => setFullscreen(true)}
        />
      )}
      <BottomSheet
        open={!presented && !fullscreen && sheet === 'navigation'}
        detents={SHEET_DETENTS}
        detent={navigationDetent}
        mediumFraction={0.55}
        onDetentChange={(next) => {
          setNavigationDetent(next)
          writeUiValue('navigationDetent', next)
        }}
        onDismiss={closeSheet}
        dismissOnDimTap
        backgroundColor={theme.appBg}
        onCoveredHeightChange={onNavigationCovered}
      >
        <Sidebar onSelect={select} trailing={<IconButton icon={CloseIcon} label="Close menu" onPress={closeSheet} />} />
      </BottomSheet>
      <BottomSheet
        open={!presented && !fullscreen && sheet === 'addons'}
        detents={SHEET_DETENTS}
        detent={addonsDetent}
        mediumFraction={0.45}
        onDetentChange={(next) => {
          setAddonsDetent(next)
          writeUiValue('addonsDetent', next)
        }}
        onDismiss={closeSheet}
        dismissOnDimTap
        backgroundColor={theme.appContentBg}
        onCoveredHeightChange={onAddonsCovered}
      >
        <Inspector trailing={<IconButton icon={CloseIcon} label="Close addon panel" onPress={closeSheet} />} />
      </BottomSheet>
    </View>
  )
}

/**
 * Web's `MobileNavigation` bar: the menu icon and the story's full name (both open the navigation
 * sheet), then fullscreen and the addon panel toggle. It re-renders only when the story changes.
 */
function BottomBar({ onMenu, onAddons, onFullscreen }: { onMenu: () => void; onAddons: () => void; onFullscreen?: () => void }) {
  useRenderCount('BottomBar')
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const name = useFullStoryName()
  const menu = useTap(onMenu)
  return (
    <View
      layout={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }}
      style={{ background: theme.barBg }}
    >
      <View layout={{ height: 1 }} style={{ background: theme.appBorderColor }} />
      <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: BAR_HEIGHT, paddingHorizontal: 6 }}>
        {/* Web labels this button "Open navigation menu" and follows it with "Current page: <story>". */}
        <Accessible
          accessibilityLabel="Open navigation menu"
          accessibilityValue={name}
          accessibilityRole="button"
          gestureRecognizers={menu}
          layout={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 7, height: BAR_HEIGHT, flexShrink: 1 }}
        >
          <Icon icon={MenuIcon} color={theme.color.mediumdark} />
          <Text fontSize={13} fontWeight="bold" color={theme.barTextColor} numberOfLines={1} layout={{ flexShrink: 1 }}>{name}</Text>
        </Accessible>
        <View layout={{ flexDirection: 'row', alignItems: 'center' }}>
          {onFullscreen === undefined ? null : <IconButton icon={ExpandIcon} label="Enter full screen" onPress={onFullscreen} />}
          <IconButton icon={BottomBarToggleIcon} label="Open addon panel" onPress={onAddons} />
        </View>
      </View>
    </View>
  )
}
