import { useState, type ReactNode } from 'react'
import { ScrollView, ScrollViewContent, useKeyboardInset, useSafeAreaInsets, View } from 'nitro-ui-renderer'
import { SegmentedControl } from 'storybook-nitroui-controls'
import { useStore } from '../Store.ts'
import { actionsStore } from './actions/actionsStore.ts'
import { ActionsPanel } from './actions/ActionsPanel.tsx'
import { ArgsPanel } from './ArgsPanel.tsx'
import { GlobalsPanel } from './globals/GlobalsPanel.tsx'
import { useRenderCount } from './perf.ts'
import { readUiValue, writeUiValue } from './session.ts'
import { isIOS, useTheme } from './theme.ts'

export type InspectorTab = 'controls' | 'actions' | 'globals'

/** The action count only, so a new action re-renders the tab label and not the panels. */
function ActionsTabs({ tab, onTab }: { tab: InspectorTab; onTab: (tab: InspectorTab) => void }) {
  const count = useStore(actionsStore, (actions) => actions.reduce((sum, action) => sum + action.count, 0))
  return (
    <SegmentedControl
      options={[
        { label: 'Controls', value: 'controls' },
        { label: count === 0 ? 'Actions' : `Actions (${count})`, value: 'actions' },
        { label: 'Globals', value: 'globals' },
      ]}
      value={tab}
      onValueChange={(value) => onTab(value as InspectorTab)}
    />
  )
}

/**
 * Controls, Actions and Globals behind a segmented control. Hosted by the controls sheet on phones
 * and by the split view's inspector column on tablets. `keyboardAware` pads the content above the
 * keyboard (the sheet does that itself).
 */
export function Inspector({ keyboardAware = false, bottomPadding = 0, inSheet = false }: { keyboardAware?: boolean; bottomPadding?: number; inSheet?: boolean }) {
  useRenderCount('Inspector')
  const theme = useTheme()
  const [tab, setTab] = useState<InspectorTab>(() => readUiValue('inspectorTab', 'controls'))
  // The inspector column draws under its navigation bar; the sheet lays out below its own header.
  const insets = useSafeAreaInsets()
  return (
    <View layout={{ flex: 1, paddingTop: inSheet ? 0 : insets.top }} style={{ background: inSheet ? undefined : isIOS ? theme.groupedBackground : theme.background }}>
      <View layout={{ paddingHorizontal: 16, paddingTop: inSheet ? 0 : 8, paddingBottom: 8 }}>
        <ActionsTabs
          tab={tab}
          onTab={(next) => {
            setTab(next)
            writeUiValue('inspectorTab', next)
          }}
        />
      </View>
      <InspectorScroll keyboardAware={keyboardAware} bottomPadding={bottomPadding} background={inSheet && isIOS ? theme.groupedBackground : undefined}>
        {tab === 'controls' ? <ArgsPanel /> : tab === 'actions' ? <ActionsPanel /> : <GlobalsPanel />}
      </InspectorScroll>
    </View>
  )
}

/** The scrolling area. It alone follows the keyboard, so typing in a field never re-renders the panels. */
function InspectorScroll({ keyboardAware, bottomPadding, background, children }: { keyboardAware: boolean; bottomPadding: number; background: number | undefined; children: ReactNode }) {
  const keyboard = useKeyboardInset()
  return (
    <ScrollView layout={{ flex: 1 }} style={{ background }}>
      <ScrollViewContent layout={{ paddingBottom: bottomPadding + (keyboardAware ? keyboard : 0) + 24 }}>{children}</ScrollViewContent>
    </ScrollView>
  )
}
