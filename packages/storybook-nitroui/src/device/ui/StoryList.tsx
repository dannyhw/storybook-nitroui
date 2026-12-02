import { useEffect, useMemo, useState } from 'react'
import { createListDataSource, List, TapGestureRecognizer, Text, View, type ListRenderers } from 'nitro-ui-renderer'
import type { IndexEntry, StoryId, StoryIndex } from 'storybook/internal/types'
import { useStoryIndex } from '../hooks.ts'
import { useTheme } from './theme.ts'

type Rows = {
  group: string
  story: { id: StoryId; name: string; onPress: (id: StoryId) => void }
}

/** Stories and their titles, in index order, without docs entries or stories tagged `!dev`. */
export function storyRows(index: StoryIndex) {
  const groups = new Map<string, IndexEntry[]>()
  for (const entry of Object.values(index.entries)) {
    if (entry.type !== 'story' || entry.tags?.includes('dev') === false) continue
    const list = groups.get(entry.title) ?? []
    list.push(entry)
    groups.set(entry.title, list)
  }
  return groups
}

/** A virtualized list of every story, grouped by title. */
export function StoryList({ onSelect }: { onSelect: (storyId: StoryId) => void }) {
  const index = useStoryIndex()
  const theme = useTheme()
  const [source] = useState(() => createListDataSource<Rows>({
    isContentEqualByType: {
      group: (a, b) => a.data === b.data,
      story: (a, b) => a.data.name === b.data.name && a.data.onPress === b.data.onPress,
    },
  }))
  useEffect(() => {
    const items: Parameters<typeof source.replaceData>[0] = []
    for (const [title, entries] of storyRows(index)) {
      items.push({ type: 'group', key: title, data: title })
      for (const entry of entries) items.push({ type: 'story', key: entry.id, data: { id: entry.id, name: entry.name, onPress: onSelect } })
    }
    source.replaceData(items)
  }, [index, onSelect, source])
  const renderers = useMemo<ListRenderers<Rows>>(() => ({
    group: ({ item }) => (
      <Text fontSize={13} fontWeight="semibold" color={theme.secondaryLabel} layout={{ paddingHorizontal: 20, paddingTop: 18, paddingBottom: 6 }}>
        {item.data.toUpperCase()}
      </Text>
    ),
    story: ({ item }) => <StoryRow id={item.data.id} name={item.data.name} onPress={item.data.onPress} />,
  }), [theme])
  return <List dataSource={source} renderers={renderers} layout={{ flex: 1 }} />
}

function StoryRow({ id, name, onPress }: { id: StoryId; name: string; onPress: (id: StoryId) => void }) {
  const theme = useTheme()
  const tap = useMemo(() => {
    const recognizer = new TapGestureRecognizer()
    recognizer.onTap = () => onPress(id)
    return [recognizer]
  }, [id, onPress])
  return (
    <View gestureRecognizers={tap} layout={{ paddingHorizontal: 20, paddingVertical: 12 }} style={{ background: theme.background }}>
      <Text color={theme.label}>{name}</Text>
    </View>
  )
}
