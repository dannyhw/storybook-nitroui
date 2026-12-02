import { Fragment, useMemo } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import { useSelectedStoryId, useStorybookApi, useStorybookState } from '../hooks.ts'
import { ArgRow } from './controls/ArgRow.tsx'
import { controlsParameters, groupRows, visibleRowKey } from './controls/argRows.ts'
import { useRenderCount } from './perf.ts'
import { Section, SectionHeader, TextButton } from './primitives.tsx'
import { deepEqual } from './session.ts'
import { isIOS, useTheme } from './theme.ts'

/**
 * The Controls panel, with web Storybook's semantics: `include`/`exclude`, `table.disable`,
 * conditional `if` on args and globals, `sort`, categories and subcategories as sections, per-arg
 * and global reset. It renders inside a scroll view the caller provides (sheet or inspector).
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
    return <Message text="Loading story…" />
  }
  if (controlsParameters(parameters).disable === true) {
    return <Message text="Controls are disabled for this story." />
  }
  if (sections.length === 0) {
    return (
      <View layout={{ padding: 20, gap: 6 }}>
        <Text fontWeight="semibold" color={theme.label}>No controls</Text>
        <Text fontSize={14} color={theme.secondaryLabel}>This story has no args. Add args or argTypes to the story to edit them here.</Text>
      </View>
    )
  }
  return (
    <View layout={{ paddingBottom: 16 }}>
      <View layout={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 16, paddingTop: 4 }}>
        <TextButton title="Reset controls" disabled={!modified} onPress={() => api.resetArgs(storyId)} />
      </View>
      {sections.map((section) => (
        <Fragment key={section.key}>
          {section.category === undefined ? <View layout={{ height: isIOS ? 8 : 0 }} /> : <SectionHeader title={section.category} />}
          {section.subsections.map((subsection, index) => (
            <View key={subsection.subcategory ?? index} layout={{ marginBottom: isIOS ? 12 : 4 }}>
              {subsection.subcategory === undefined ? null : (
                <Text fontSize={13} fontWeight="medium" color={theme.secondaryLabel} layout={{ paddingHorizontal: isIOS ? 32 : 16, paddingBottom: 4 }}>
                  {subsection.subcategory}
                </Text>
              )}
              <Section>
                {subsection.names.map((name, i) => (
                  <ArgRow
                    key={`${storyId}:${name}`}
                    storyId={storyId}
                    name={name}
                    argType={argTypes![name]!}
                    parameters={parameters}
                    last={i === subsection.names.length - 1}
                  />
                ))}
              </Section>
            </View>
          ))}
        </Fragment>
      ))}
    </View>
  )
}

function Message({ text }: { text: string }) {
  const theme = useTheme()
  return <Text color={theme.secondaryLabel} layout={{ padding: 20 }}>{text}</Text>
}
