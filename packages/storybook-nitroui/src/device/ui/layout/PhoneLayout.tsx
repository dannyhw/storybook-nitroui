import { Activity, useCallback, useEffect, useState, type ReactNode } from 'react'
import { Text, useSafeAreaInsets, View } from 'nitro-ui-renderer'
import { Accessible, BottomSheet, type SheetDetent } from 'storybook-nitroui-containers'
import type { StoryId } from 'storybook/internal/types'
import { useStorybookApi } from '../../hooks'
import { Icon } from '../icons/Icon'
import { BottomBarToggleIcon, CloseIcon, ExpandIcon, MenuIcon } from '../icons/storybookIcons'
import { Inspector } from '../Inspector'
import { useRenderCount } from '../perf'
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
 * visible and interactive above them, and the sheets cover it without moving it. Fullscreen hides the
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

  // The story sits below the status bar and above the bar; the sheets slide over it without moving it.
  const barHeight = fullscreen || presented ? 0 : BAR_HEIGHT + 1 + insets.bottom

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
  const navigationOpen = !presented && !fullscreen && sheet === 'navigation'
  const addonsOpen = !presented && !fullscreen && sheet === 'addons'

  return (
    <View layout={{ flex: 1 }} style={{ background: background }}>
      <StoryCanvas layout={{ position: 'absolute', left: insets.left, top: insets.top, right: insets.right, bottom: barHeight }} />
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
        open={navigationOpen}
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
      >
        <SheetContent open={navigationOpen} stayAfterOpen>
          <Sidebar onSelect={select} trailing={<IconButton icon={CloseIcon} label="Close menu" onPress={closeSheet} />} />
        </SheetContent>
      </BottomSheet>
      <BottomSheet
        open={addonsOpen}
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
      >
        <SheetContent open={addonsOpen}>
          <Inspector trailing={<IconButton icon={CloseIcon} label="Close addon panel" onPress={closeSheet} />} />
        </SheetContent>
      </BottomSheet>
    </View>
  )
}

/** How long a closing sheet keeps its content visible: its slide-out animation. */
const SHEET_CLOSE_MS = 500

/**
 * A closed sheet's content, kept mounted but hidden with `Activity`: React renders it and its updates only
 * when idle, so a closed sidebar or addon panel never delays the first story, a story switch or an arg
 * edit, and it keeps its React state (the search, the tab) for the next open. A closing sheet stays visible
 * until it has slid out.
 *
 * With `stayAfterOpen`, the content is hidden only until the sheet first opens, then stays visible: hiding
 * disconnects a NitroUI `List`, which drops its native rows and scroll position, so the story list would
 * reopen scrolled to the top.
 */
function SheetContent({ open, stayAfterOpen = false, children }: { open: boolean; stayAfterOpen?: boolean; children: ReactNode }) {
  const [closing, setClosing] = useState(false)
  const [wasOpen, setWasOpen] = useState(open)
  const [opened, setOpened] = useState(open)
  if (wasOpen !== open) {
    setWasOpen(open)
    setClosing(!open)
  }
  if (open && !opened) setOpened(true)
  useEffect(() => {
    if (!closing) return
    const timer = setTimeout(() => setClosing(false), SHEET_CLOSE_MS)
    return () => clearTimeout(timer)
  }, [closing])
  return <Activity mode={open || closing || (stayAfterOpen && opened) ? 'visible' : 'hidden'}>{children}</Activity>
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
          layout={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 7, height: BAR_HEIGHT, flex: 1 }}
        >
          <Icon icon={MenuIcon} color={theme.color.mediumdark} />
          <Text iosRenderer="core-text" fontSize={13} fontWeight="bold" color={theme.barTextColor} numberOfLines={1} layout={{ flexShrink: 1 }}>{name}</Text>
        </Accessible>
        <View layout={{ flexDirection: 'row', alignItems: 'center' }}>
          {onFullscreen === undefined ? null : <IconButton icon={ExpandIcon} label="Enter full screen" onPress={onFullscreen} />}
          <IconButton icon={BottomBarToggleIcon} label="Open addon panel" onPress={onAddons} />
        </View>
      </View>
    </View>
  )
}
