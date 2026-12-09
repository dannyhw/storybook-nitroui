import { Fragment, useMemo } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import { useSelectedStoryId, useStorybookApi, useStorybookState } from '../hooks'
import { ArgRow, NAME_COLUMN } from './controls/ArgRow'
import { controlsParameters, groupRows, visibleRowKey } from './controls/argRows'
import { UndoIcon } from './icons/storybookIcons'
import { useRenderCount } from './perf'
import { EmptyMessage, IconButton, SectionHeader } from './primitives'
import { deepEqual } from './session'
import { useTheme } from './theme'

/**
 * The Controls panel, with web Storybook's semantics: `include`/`exclude`, `table.disable`,
 * conditional `if` on args and globals, `sort`, categories and subcategories as sections, per-arg
 * and global reset. It looks like web's ArgsTable in the addon panel: a Name and a Control column,
 * the reset icon in the header, full-width rows with a top border, section rows on the app
 * background. Every control is a native widget. It renders inside a scroll view the caller provides.
 *
 * The panel subscribes to the list of visible rows and to "is anything modified", never to arg
 * values, so editing an arg re-renders one row (see `ArgRow`).
 */
export function ArgsPanel() {
  useRenderCount('ArgsPanel')
  const theme = useTheme()
  const storyId = useSelectedStoryId()
  const api = useStorybookApi()
  const argTypes = useStorybookState((state) => (storyId === undefined ? undefined : state.stories[storyId]?.argTypes))
  const parameters = useStorybookState((state) => (storyId === undefined ? undefined : state.stories[storyId]?.parameters))
  const rowKey = useStorybookState((state) => {
    const story = storyId === undefined ? undefined : state.stories[storyId]
    return story === undefined ? undefined : visibleRowKey(story.argTypes, story.args, state.globals, story.parameters)
  })
  const modified = useStorybookState((state) => {
    const story = storyId === undefined ? undefined : state.stories[storyId]
    return story !== undefined && !deepEqual(story.args, story.initialArgs)
  })
  const sections = useMemo(() => {
    if (rowKey === undefined || argTypes === undefined || rowKey === '') return []
    return groupRows(rowKey.split('\u0000').map((name) => [name, argTypes[name]!]))
  }, [rowKey, argTypes])

  if (storyId === undefined || rowKey === undefined) {
    return <EmptyMessage title="Loading story…" />
  }
  if (controlsParameters(parameters).disable === true) {
    return <EmptyMessage title="Controls are disabled for this story." />
  }
  if (sections.length === 0) {
    // Web's `Empty` block in the addon panel.
    return <EmptyMessage title="This story is not configured to handle controls." description="Add args or argTypes to the story to edit them here." />
  }
  return (
    <View>
      <View layout={{ flexDirection: 'row', alignItems: 'center', minHeight: 40, paddingLeft: 20, paddingRight: 8 }}>
        <Text numberOfLines={1} iosRenderer="core-text" fontSize={13} fontWeight="bold" color={theme.textMutedColor} layout={{ width: NAME_COLUMN }}>Name</Text>
        <Text numberOfLines={1} iosRenderer="core-text" fontSize={13} fontWeight="bold" color={theme.textMutedColor} layout={{ flex: 1, paddingLeft: 15 }}>Control</Text>
        <IconButton icon={UndoIcon} label="Reset controls" disabled={!modified} onPress={() => api.resetArgs(storyId)} />
      </View>
      {sections.map((section) => (
        <Fragment key={section.key}>
          {section.category === undefined ? null : <SectionHeader title={section.category} />}
          {section.subsections.map((subsection, index) => (
            <View key={subsection.subcategory ?? index}>
              {subsection.subcategory === undefined ? null : <SectionHeader title={subsection.subcategory} subsection />}
              {subsection.names.map((name) => (
                <ArgRow
                  key={`${storyId}:${name}`}
                  storyId={storyId}
                  name={name}
                  argType={argTypes![name]!}
                  parameters={parameters}
                  last={false}
                />
              ))}
            </View>
          ))}
        </Fragment>
      ))}
      <View layout={{ height: 1 }} style={{ background: theme.appBorderColor }} />
    </View>
  )
}

