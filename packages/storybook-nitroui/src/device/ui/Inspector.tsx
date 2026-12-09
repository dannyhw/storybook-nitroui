import { Activity, useState, type ReactNode } from 'react'
import { ScrollView, ScrollViewContent, Text, useKeyboardInset, View } from 'nitro-ui-renderer'
import { Accessible } from 'storybook-nitroui-containers'
import { useStore } from '../Store'
import { actionsStore } from './actions/actionsStore'
import { ActionsPanel } from './actions/ActionsPanel'
import { ArgsPanel } from './ArgsPanel'
import { GlobalsPanel } from './globals/GlobalsPanel'
import { useRenderCount } from './perf'
import { KeyboardDoneButton, useTap } from './primitives'
import { readUiValue, writeUiValue } from './session'
import { useTheme } from './theme'

export type InspectorTab = 'controls' | 'actions' | 'globals'

/**
 * One tab of web's tab bar (`StatelessTab`): 13 px bold, the selected one blue with a 3 px underline. Like web's
 * `role="tab"`, it is a selectable tab to VoiceOver and TalkBack, with the badge count as its value.
 */
function Tab({ title, selected, badge, onPress }: { title: string; selected: boolean; badge?: number; onPress: () => void }) {
  const theme = useTheme()
  const tap = useTap(onPress)
  const color = selected ? theme.barSelectedColor : theme.barTextColor
  return (
    <Accessible
      accessibilityLabel={title}
      accessibilityValue={badge === undefined || badge === 0 ? undefined : String(badge)}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      gestureRecognizers={tap}
      layout={{ height: 40, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 6 }}
    >
      <Text numberOfLines={1} iosRenderer="core-text" fontSize={13} fontWeight="bold" color={color}>{title}</Text>
      {badge === undefined || badge === 0 ? null : (
        // Web's compact `Badge`, as the Actions addon shows its count.
        <View layout={{ paddingHorizontal: 5, minWidth: 18, height: 16, alignItems: 'center', justifyContent: 'center' }} style={{ background: selected ? theme.appHoverBg : theme.appBorderColor, cornerRadius: 8 }}>
          <Text numberOfLines={1} iosRenderer="core-text" fontSize={11} fontWeight="bold" color={selected ? theme.barSelectedColor : theme.textMutedColor}>{String(badge)}</Text>
        </View>
      )}
      {selected ? <View layout={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3 }} style={{ background: theme.barSelectedColor }} /> : null}
    </Accessible>
  )
}

/** The Actions tab subscribes to the action count only, so a new action re-renders the tab, not the panels. */
function ActionsTab({ selected, onPress }: { selected: boolean; onPress: () => void }) {
  const count = useStore(actionsStore, (actions) => actions.reduce((sum, action) => sum + action.count, 0))
  return <Tab title="Actions" selected={selected} badge={count} onPress={onPress} />
}

/**
 * Web Storybook's addon panel: the tab bar (Controls, Actions, Globals) on the bar background with
 * `trailing` buttons at its end, and the selected panel below. Hosted by the addons sheet on phones
 * and by the bottom or right panel on tablets. `keyboardAware` pads the content above the keyboard
 * (the sheet does that itself).
 */
export function Inspector({ keyboardAware = false, bottomPadding = 0, trailing }: { keyboardAware?: boolean; bottomPadding?: number; inSheet?: boolean; trailing?: ReactNode }) {
  useRenderCount('Inspector')
  const theme = useTheme()
  const [tab, setTab] = useState<InspectorTab>(() => readUiValue('inspectorTab', 'controls'))
  // A tab mounts the first time it shows and then stays mounted, hidden, so switching back to it does not
  // create its native views again (a story's controls take about 90 ms on an Android emulator).
  const [visited, setVisited] = useState<ReadonlySet<InspectorTab>>(() => new Set([tab]))
  const select = (next: InspectorTab) => {
    setTab(next)
    setVisited((previous) => (previous.has(next) ? previous : new Set([...previous, next])))
    writeUiValue('inspectorTab', next)
  }
  return (
    <View layout={{ flex: 1 }} style={{ background: theme.appContentBg }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', height: 40, paddingRight: 6 }} style={{ background: theme.barBg }}>
        {/* The bar's bottom border, under the selected tab's underline. */}
        <View layout={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 1 }} style={{ background: theme.appBorderColor }} />
        <Accessible accessibilityRole="tabList" layout={{ flex: 1, flexDirection: 'row' }}>
          <Tab title="Controls" selected={tab === 'controls'} onPress={() => select('controls')} />
          <ActionsTab selected={tab === 'actions'} onPress={() => select('actions')} />
          <Tab title="Globals" selected={tab === 'globals'} onPress={() => select('globals')} />
        </Accessible>
        <KeyboardDoneButton />
        {trailing}
      </View>
      <InspectorScroll keyboardAware={keyboardAware} bottomPadding={bottomPadding}>
        <TabPanel tab="controls" selected={tab} visited={visited}><ArgsPanel /></TabPanel>
        <TabPanel tab="actions" selected={tab} visited={visited}><ActionsPanel /></TabPanel>
        <TabPanel tab="globals" selected={tab} visited={visited}><GlobalsPanel /></TabPanel>
      </InspectorScroll>
    </View>
  )
}

/** A tab's panel once it has been shown: visible while selected, otherwise hidden and updated only when idle. */
function TabPanel({ tab, selected, visited, children }: { tab: InspectorTab; selected: InspectorTab; visited: ReadonlySet<InspectorTab>; children: ReactNode }) {
  if (!visited.has(tab)) return null
  return <Activity mode={tab === selected ? 'visible' : 'hidden'}>{children}</Activity>
}

/** Web Storybook's name for the addon panel. */
export const AddonPanel = Inspector

/** The scrolling area. It alone follows the keyboard, so typing in a field never re-renders the panels. */
function InspectorScroll({ keyboardAware, bottomPadding, children }: { keyboardAware: boolean; bottomPadding: number; children: ReactNode }) {
  const keyboard = useKeyboardInset()
  return (
    // Nested scrolling lets Android's bottom sheet see this scroll view: without it, the sheet takes every
    // downward drag once expanded, so a scrolled list could not scroll back up.
    <ScrollView isNestedScrollingEnabled layout={{ flex: 1 }}>
      <ScrollViewContent layout={{ paddingBottom: bottomPadding + (keyboardAware ? keyboard : 0) + 24 }}>{children}</ScrollViewContent>
    </ScrollView>
  )
}
