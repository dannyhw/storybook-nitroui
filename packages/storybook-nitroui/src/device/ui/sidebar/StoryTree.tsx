import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createListDataSource, List, Text, TextInput, View, type ListRenderers } from 'nitro-ui-renderer'
import { MultiSelect } from 'storybook-nitroui-controls'
import type { StoryId } from 'storybook/internal/types'
import { useSelectedStoryId, useStoryIndex } from '../../hooks.ts'
import { useStore } from '../../Store.ts'
import { useRenderCount } from '../perf.ts'
import { Dot, useTap } from '../primitives.tsx'
import { modifiedStories, readUiValue, writeUiValue } from '../session.ts'
import { isIOS, useTheme } from '../theme.ts'
import { buildTree, filterableTags, filterByTags, searchRows, storyEntries, treeRows, type TreeRow } from './tree.ts'

type Rows = { [Row in TreeRow as Row['type']]: Row['data'] }

/** Toggles and selection go through this module-level ref, so row data stays plain and comparable. */
const handlers = { select: (_id: StoryId) => {}, toggle: (_id: string) => {} }

/**
 * The story tree: search, a tag filter, then roots, groups, components and stories in a
 * virtualised NitroUI `List` (UICollectionView / RecyclerView). `highlightSelection` marks the open
 * story, for the sidebar beside the canvas.
 */
export function StoryTree({ onSelect, highlightSelection }: { onSelect: (storyId: StoryId) => void; highlightSelection: boolean }) {
  useRenderCount('StoryTree')
  const index = useStoryIndex()
  const selected = useSelectedStoryId()
  const theme = useTheme()
  const [query, setQuery] = useState('')
  const [tags, setTags] = useState<string[]>(() => readUiValue('tags', []))
  const [expanded, setExpanded] = useState<ReadonlyMap<string, boolean>>(() => new Map(readUiValue<[string, boolean][]>('expanded', [])))
  handlers.select = onSelect
  handlers.toggle = useCallback((id: string) => {
    setExpanded((previous) => {
      const next = new Map(previous)
      next.set(id, !(rowsRef.current.find((row) => row.key === id)?.data as { expanded?: boolean } | undefined)?.expanded)
      writeUiValue('expanded', [...next])
      return next
    })
  }, [])

  const entries = useMemo(() => filterByTags(storyEntries(index), tags), [index, tags])
  const tree = useMemo(() => buildTree(entries), [entries])
  const allTags = useMemo(() => filterableTags(index), [index])
  // Small projects open every component; large ones open the path to the selected story.
  const openByDefault = entries.length <= 60
  // Selection only changes which component is open by default; highlighting is done per row.
  const selectedForTree = expanded.size === 0 && !openByDefault ? selected : undefined
  const rows = useMemo(
    () => (query.trim() === '' ? treeRows(tree, expanded, selectedForTree, openByDefault) : searchRows(entries, query)),
    [tree, expanded, selectedForTree, openByDefault, entries, query],
  )
  const rowsRef = useRef(rows)
  rowsRef.current = rows

  const [source] = useState(() => createListDataSource<Rows>({
    isContentEqualByType: {
      root: (a, b) => a.data.name === b.data.name && a.data.expanded === b.data.expanded,
      branch: (a, b) => a.data.name === b.data.name && a.data.expanded === b.data.expanded && a.data.depth === b.data.depth,
      story: (a, b) => a.data.name === b.data.name && a.data.depth === b.data.depth,
      result: (a, b) => a.data.name === b.data.name && a.data.path === b.data.path,
      empty: (a, b) => a.data === b.data,
    },
  }))
  const animate = useRef(false)
  useEffect(() => {
    source.replaceData(rows as never, animate.current)
    animate.current = true
  }, [rows, source])

  const renderers = useMemo<ListRenderers<Rows>>(() => ({
    root: ({ item }) => <RootRow id={item.data.id} name={item.data.name} expanded={item.data.expanded} />,
    branch: ({ item }) => <BranchRow {...item.data} />,
    story: ({ item }) => <StoryRow id={item.data.id} name={item.data.name} depth={item.data.depth} highlight={highlightSelection} />,
    result: ({ item }) => <StoryRow id={item.data.id} name={item.data.name} depth={0} path={item.data.path} highlight={highlightSelection} />,
    empty: ({ item }) => <Text color={theme.secondaryLabel} layout={{ padding: 20 }}>{item.data}</Text>,
  }), [highlightSelection, theme])

  return (
    <View layout={{ flex: 1 }} style={{ background: isIOS && highlightSelection ? theme.groupedBackground : theme.background }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 }}>
        <View layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, height: isIOS ? 36 : 48 }} style={{ background: theme.fill, cornerRadius: isIOS ? 10 : 24 }}>
          <Text color={theme.secondaryLabel} layout={{ marginRight: 6 }}>⌕</Text>
          <TextInput
            placeholder="Search stories"
            onTextChanged={({ text }) => setQuery(text)}
            layout={{ flex: 1, paddingVertical: 6 }}
          />
        </View>
        {allTags.length > 0 ? (
          <MultiSelect
            options={allTags.map((tag) => ({ label: tag, value: tag }))}
            value={tags}
            placeholder="Tags"
            presentation="menu"
            onValueChange={(next) => {
              setTags(next)
              writeUiValue('tags', next)
            }}
            // Material's exposed dropdown needs room for its label beside the arrow.
            layout={isIOS ? { maxWidth: 140 } : { width: 140 }}
          />
        ) : null}
      </View>
      <List
        dataSource={source}
        renderers={renderers}
        estimatedItemSize={theme.rowHeight}
        layout={{ flex: 1 }}
        contentPadding={{ bottom: 32 }}
      />
    </View>
  )
}

const RootRow = memo(function RootRow({ id, name, expanded }: { id: string; name: string; expanded: boolean }) {
  const theme = useTheme()
  const tap = useTap(() => handlers.toggle(id))
  return (
    <View gestureRecognizers={tap} layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 20, paddingBottom: 6 }}>
      <Text fontSize={isIOS ? 13 : 14} fontWeight="semibold" color={isIOS ? theme.secondaryLabel : theme.tint}>{isIOS ? name.toUpperCase() : name}</Text>
      <Text fontSize={13} color={theme.secondaryLabel}>{expanded ? '▾' : '▸'}</Text>
    </View>
  )
})

const BranchRow = memo(function BranchRow({ id, name, depth, expanded, component }: { id: string; name: string; depth: number; expanded: boolean; component: boolean }) {
  const theme = useTheme()
  const tap = useTap(() => handlers.toggle(id))
  return (
    <View
      gestureRecognizers={tap}
      layout={{ flexDirection: 'row', alignItems: 'center', height: theme.rowHeight, paddingLeft: 12 + Math.max(0, depth - 1) * 16, paddingRight: 16 }}
    >
      <Text fontSize={12} color={theme.secondaryLabel} layout={{ width: 18 }}>{expanded ? '▾' : '▸'}</Text>
      <Text fontSize={15} color={component ? theme.tint : theme.secondaryLabel} layout={{ width: 22 }}>{component ? '◆' : '▤'}</Text>
      <Text fontSize={isIOS ? 17 : 16} fontWeight={component ? 'medium' : 'regular'} color={theme.label} numberOfLines={1}>{name}</Text>
    </View>
  )
})

const StoryRow = memo(function StoryRow({ id, name, depth, path, highlight }: { id: StoryId; name: string; depth: number; path?: string; highlight: boolean }) {
  const theme = useTheme()
  const selected = useSelectedStoryId() === id && highlight
  const modified = useStore(modifiedStories, (stories) => stories.has(id))
  const tap = useTap(() => handlers.select(id))
  const indent = path === undefined ? 12 + depth * 16 + 4 : 20
  return (
    <View layout={{ paddingHorizontal: isIOS ? 8 : 12 }}>
      <View
        gestureRecognizers={tap}
        layout={{ flexDirection: 'row', alignItems: 'center', minHeight: theme.rowHeight, paddingLeft: indent - (isIOS ? 8 : 12), paddingRight: 12, paddingVertical: path === undefined ? 0 : 6 }}
        style={{ background: selected ? theme.selection : undefined, cornerRadius: isIOS ? 10 : theme.rowHeight / 2 }}
      >
        <View layout={{ width: 22, alignItems: 'flex-start' }}>
          <Dot color={selected ? theme.selectedLabel : theme.tertiaryLabel} size={6} />
        </View>
        <View layout={{ flex: 1 }}>
          <Text fontSize={isIOS ? 17 : 16} fontWeight={selected ? 'semibold' : 'regular'} color={selected ? theme.selectedLabel : theme.label} numberOfLines={1}>{name}</Text>
          {path === undefined ? null : <Text fontSize={13} color={theme.secondaryLabel} numberOfLines={1}>{path}</Text>}
        </View>
        {modified ? <Dot color={theme.modified} /> : null}
      </View>
    </View>
  )
})
