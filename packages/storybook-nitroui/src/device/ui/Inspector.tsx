import { useState } from 'react'
import { ScrollView, ScrollViewContent, useKeyboardInset, View } from 'nitro-ui-renderer'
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
export function Inspector({ keyboardAware = false, bottomPadding = 0 }: { keyboardAware?: boolean; bottomPadding?: number }) {
  useRenderCount('Inspector')
  const theme = useTheme()
  const [tab, setTab] = useState<InspectorTab>(() => readUiValue('inspectorTab', 'controls'))
  const keyboard = useKeyboardInset()
  return (
    <View layout={{ flex: 1 }} style={{ background: isIOS ? theme.groupedBackground : theme.background }}>
      <View layout={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 }}>
        <ActionsTabs
          tab={tab}
          onTab={(next) => {
            setTab(next)
            writeUiValue('inspectorTab', next)
          }}
        />
      </View>
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent layout={{ paddingBottom: bottomPadding + (keyboardAware ? keyboard : 0) + 24 }}>
          {tab === 'controls' ? <ArgsPanel /> : tab === 'actions' ? <ActionsPanel /> : <GlobalsPanel />}
        </ScrollViewContent>
      </ScrollView>
    </View>
  )
}
