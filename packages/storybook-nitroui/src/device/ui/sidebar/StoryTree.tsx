/// <reference path="../../virtual.d.ts" />
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createListDataSource, List, Text, TextInput, View, type ListRenderers, type TextInputRef } from 'nitro-ui-renderer'
import { MultiSelect } from 'storybook-nitroui-controls'
import type { StoryId } from 'storybook/internal/types'
import { generatedModules } from '../../generated'
import { useSelectedStoryId, useStoryIndex } from '../../hooks'
import { useStore } from '../../Store'
import { Icon } from '../icons/Icon'
import { TreeChevronIcon } from '../icons/managerIcons'
import { BookmarkHollowIcon, CloseIcon, ComponentIcon, FilterIcon, FolderIcon, SearchIcon, SweepIcon } from '../icons/storybookIcons'
import { useRenderCount } from '../perf'
import { Dot, IconButton, TextButton, useTap } from '../primitives'
import { modifiedStories, readUiValue, writeUiValue } from '../session'
import { useTheme, type Theme } from '../theme'
import { expectColdListBind } from './coldListBind'
import { buildTree, filterableTags, filterByTags, searchRows, storyEntries, treeRows, type TreeRow } from './tree'

type Rows = { [Row in TreeRow as Row['type']]: Row['data'] }

/** Toggles and selection go through this module-level ref, so row data stays plain and comparable. */
const handlers = { select: (_id: StoryId) => {}, toggle: (_id: string) => {} }

// Web's tree geometry (`treeGeometry.ts`): 20 px per level, a 14 px gap before a new top-level
// section. Rows are 28 px on the web; they are taller here for touch, and the gap is a full row (see
// `withHeights`).
const INDENT = 20

/**
 * Web Storybook's sidebar explorer: search, a tag filter, then roots, groups, components and stories
 * with web's type icons and colors, in a virtualised NitroUI `List` (UICollectionView / RecyclerView).
 * The selected story is highlighted unless `highlightSelection` is false.
 */
export function StoryTree({ onSelect, highlightSelection = true, bottomPadding = 32 }: { onSelect: (storyId: StoryId) => void; highlightSelection?: boolean; bottomPadding?: number }) {
  useRenderCount('StoryTree')
  const index = useStoryIndex()
  const selected = useSelectedStoryId()
  const theme = useTheme()
  const [query, setQuery] = useState('')
  const [tags, setTags] = useState<string[]>(() => readUiValue('tags', []))
  const [showTags, setShowTags] = useState(false)
  const [expanded, setExpanded] = useState<ReadonlyMap<string, boolean>>(() => new Map(readUiValue<[string, boolean][]>('expanded', [])))
  // Picking a story drops the keyboard, so the sheet can lower and the story shows.
  const search = useRef<TextInputRef>(null)
  handlers.select = (id) => {
    search.current?.blur()
    onSelect(id)
  }
  const animateNext = useRef(false)
  handlers.toggle = useCallback((id: string) => {
    animateNext.current = true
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
  // With nothing to list, `EmptyTree` says why, also while searching.
  const rows = useMemo(
    () => (entries.length === 0 ? [] : query.trim() === '' ? treeRows(tree, expanded, selectedForTree, openByDefault) : searchRows(entries, query)),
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
      gap: () => true,
    },
  }))
  // Only expanding or collapsing animates. Rows that arrive as story files load, or from a search,
  // apply at once: animated inserts can leave self-sizing cells at another row's height.
  useEffect(() => {
    source.replaceData(withHeights(rows, theme.rowHeight) as never, animateNext.current)
    animateNext.current = false
  }, [rows, source, theme.rowHeight])

  // The first bind of each row type is cold and trips NitroUI's slow-row warning; see coldListBind.ts.
  const boundTypes = useRef(new Set<string>())
  // A closed sheet hides the tree with `Activity`, which disconnects the list: its cells are rebuilt on
  // the next open, so their first binds are cold again.
  useEffect(() => () => boundTypes.current.clear(), [])
  const renderers = useMemo<ListRenderers<Rows>>(() => {
    const cold = <Props,>(type: keyof Rows, render: (props: Props) => ReactNode) => (props: Props) => {
      if (!boundTypes.current.has(type)) {
        boundTypes.current.add(type)
        expectColdListBind()
      }
      return render(props)
    }
    return {
      root: cold('root', ({ item }) => <RootRow {...item.data} />),
      branch: cold('branch', ({ item }) => <BranchRow {...item.data} />),
      story: cold('story', ({ item }) => <StoryRow id={item.data.id} name={item.data.name} depth={item.data.depth} highlight={highlightSelection} />),
      result: cold('result', ({ item }) => <StoryRow id={item.data.id} name={item.data.name} depth={0} path={item.data.path} highlight={highlightSelection} />),
      gap: cold('gap', () => null),
      empty: cold('empty', ({ item }) => <Text iosRenderer="label" fontSize={14} color={theme.textMutedColor} layout={{ padding: 20 }}>{item.data}</Text>),
    }
  }, [highlightSelection, theme])

  return (
    <View layout={{ flex: 1 }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingBottom: 8 }}>
        <SearchField input={search} theme={theme} onQuery={setQuery} />
        {allTags.length > 0 ? (
          <IconButton
            icon={FilterIcon}
            label={tags.length > 0 ? `${tags.length} active tag ${tags.length === 1 ? 'filter' : 'filters'}` : 'Tag filters'}
            active={showTags || tags.length > 0}
            onPress={() => setShowTags((open) => !open)}
          />
        ) : null}
      </View>
      {showTags && allTags.length > 0 ? (
        <View layout={{ paddingHorizontal: 12, paddingBottom: 8 }}>
          <MultiSelect
            options={allTags.map((tag) => ({ label: tag, value: tag }))}
            value={tags}
            presentation="chips"
            onValueChange={(next) => {
              setTags(next)
              writeUiValue('tags', next)
            }}
          />
        </View>
      ) : null}
      {/* Like web's sidebar, say why there is nothing to show instead of an empty list. */}
      {entries.length === 0 ? (
        <EmptyTree
          filtered={tags.length > 0 && storyEntries(index).length > 0}
          onClearFilters={() => {
            setTags([])
            writeUiValue('tags', [])
          }}
        />
      ) : null}
      <List
        dataSource={source}
        renderers={renderers}
        estimatedItemSize={theme.rowHeight}
        layout={{ flex: 1 }}
        contentPadding={{ bottom: bottomPadding }}
      />
    </View>
  )
}

/**
 * Web's sidebar `EmptyBlock`: why the tree is empty. Web links its reasons to the docs; here they name
 * the config file to check.
 */
function EmptyTree({ filtered, onClearFilters }: { filtered: boolean; onClearFilters: () => void }) {
  const theme = useTheme()
  if (filtered) {
    return (
      <View layout={{ paddingHorizontal: 20, paddingVertical: 8, gap: 4, alignItems: 'flex-start' }}>
        <Text numberOfLines={1} iosRenderer="core-text" fontSize={14} fontWeight="bold" color={theme.textColor}>No stories found</Text>
        <Text iosRenderer="label" fontSize={13} color={theme.textMutedColor}>Your selected filters did not match any stories.</Text>
        <TextButton title="Clear filters" icon={SweepIcon} onPress={onClearFilters} layout={{ marginTop: 8 }} />
      </View>
    )
  }
  return (
    <View layout={{ paddingHorizontal: 20, paddingVertical: 8, gap: 6 }}>
      <Text iosRenderer="label" fontSize={14} color={theme.textColor}>Oh no! Your Storybook is empty. This can happen when:</Text>
      <Bullet theme={theme}>{`The stories globs in ${mainConfigPath()} do not match any files.`}</Bullet>
      <Bullet theme={theme}>You have no stories defined in your story files.</Bullet>
    </View>
  )
}

/** The project's main config file, as the builder found it (`--config-dir`, `.js` or `.ts`). */
export function mainConfigPath(): string {
  return generatedModules().config.mainConfig ?? '.storybook/main.ts'
}

function Bullet({ theme, children }: { theme: Theme; children: string }) {
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingLeft: 4 }}>
      <Text numberOfLines={1} iosRenderer="core-text" fontSize={14} color={theme.textColor}>•</Text>
      <Text iosRenderer="label" fontSize={14} color={theme.textColor} layout={{ flex: 1 }}>{children}</Text>
    </View>
  )
}

/** Web's `SearchField`: a bordered field with the search icon, and a clear button while it has text. */
function SearchField({ input, theme, onQuery }: { input: RefObject<TextInputRef | null>; theme: Theme; onQuery: (query: string) => void }) {
  const [hasText, setHasText] = useState(false)
  return (
    <View
      layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', height: 36, paddingHorizontal: 4, borderWidth: 1 }}
      style={{ background: theme.appContentBg, borderColor: theme.buttonBorder, cornerRadius: theme.radius + 2 }}
    >
      <View layout={{ width: 28, alignItems: 'center' }}>
        <Icon icon={SearchIcon} color={theme.textMutedColor} />
      </View>
      <TextInput
        ref={input}
        // TODO: NitroUI's TextInput has no font or color props; it keeps the system text style.
        placeholder="Find components"
        onTextChanged={({ text }) => {
          setHasText(text !== '')
          onQuery(text)
        }}
        layout={{ flex: 1, height: 28 }}
      />
      {hasText ? (
        <IconButton
          icon={CloseIcon}
          label="Clear search"
          size={28}
          onPress={() => {
            input.current?.setText('')
            setHasText(false)
            onQuery('')
          }}
        />
      ) : null}
    </View>
  )
}

const RESULT_HEIGHT = 46

/**
 * Gives every tree row the same fixed height, the section gap included.
 * TODO: NitroUI's iOS list (seen on 0.3, not rechecked on 0.4) places rows of mixed heights a few points
 * off (its flow layout keeps estimated sizes), so the gap is a full row instead of web's 14 px.
 */
function withHeights(rows: TreeRow[], rowHeight: number) {
  return rows.map((row) => {
    switch (row.type) {
      case 'gap': return { ...row, height: rowHeight }
      case 'result': return { ...row, height: RESULT_HEIGHT }
      case 'empty': return row
      default: return { ...row, height: rowHeight }
    }
  })
}

/** Web's row: indentation by level, a 14 px leading icon, a 14 px label; the selected story is filled blue. */
function RowFrame({ depth, selected = false, onPress, children }: { depth: number; selected?: boolean; onPress: () => void; children: ReactNode }) {
  const theme = useTheme()
  const tap = useTap(onPress)
  return (
    <View layout={{ flex: 1, paddingHorizontal: 12 }}>
      <View
        gestureRecognizers={tap}
        layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: theme.rowHeight, paddingLeft: 9 + depth * INDENT, paddingRight: 8 }}
        style={{ background: selected ? theme.treeSelectedBg : undefined, cornerRadius: theme.radius }}
      >
        {children}
      </View>
    </View>
  )
}

const RootRow = memo(function RootRow({ id, name, expanded }: { id: string; name: string; expanded: boolean }) {
  const theme = useTheme()
  return (
    <RowFrame depth={0} onPress={() => handlers.toggle(id)}>
      <View layout={{ width: 14, height: 14, alignItems: 'center', justifyContent: 'center' }} style={{ rotate: expanded ? 90 : 0 }}>
        <Icon icon={TreeChevronIcon} size={8} color={theme.textMutedColor} />
      </View>
      <Text iosRenderer="core-text" fontSize={14} color={theme.textMutedColor} numberOfLines={1} layout={{ flex: 1 }}>{name}</Text>
    </RowFrame>
  )
})

const BranchRow = memo(function BranchRow({ id, name, depth, expanded, component }: { id: string; name: string; depth: number; expanded: boolean; component: boolean }) {
  const theme = useTheme()
  return (
    <RowFrame depth={depth} onPress={() => handlers.toggle(id)}>
      <Icon icon={component ? ComponentIcon : FolderIcon} color={component ? theme.secondary : theme.groupIcon} />
      <Text iosRenderer="core-text" fontSize={14} color={theme.textColor} numberOfLines={1} layout={{ flex: 1 }}>{name}</Text>
      {/* Touch has no hover to reveal web's chevron, so it stays visible at the trailing edge. */}
      <View layout={{ width: 14, height: 14, alignItems: 'center', justifyContent: 'center' }} style={{ rotate: expanded ? 90 : 0, opacity: 0.6 }}>
        <Icon icon={TreeChevronIcon} size={8} color={theme.textMutedColor} />
      </View>
    </RowFrame>
  )
})

const StoryRow = memo(function StoryRow({ id, name, depth, path, highlight }: { id: StoryId; name: string; depth: number; path?: string; highlight: boolean }) {
  const theme = useTheme()
  const selected = useSelectedStoryId() === id && highlight
  const modified = useStore(modifiedStories, (stories) => stories.has(id))
  const text = selected ? theme.color.lightest : theme.textColor
  return (
    <RowFrame depth={depth} selected={selected} onPress={() => handlers.select(id)}>
      <Icon icon={BookmarkHollowIcon} color={selected ? theme.color.lightest : theme.color.seafoam} />
      <View layout={{ flex: 1, paddingVertical: path === undefined ? 0 : 6 }}>
        <Text iosRenderer="core-text" fontSize={14} fontWeight={selected ? 'bold' : 'regular'} color={text} numberOfLines={1}>{name}</Text>
        {path === undefined ? null : <Text iosRenderer="core-text" fontSize={12} color={selected ? theme.color.lightest : theme.textMutedColor} numberOfLines={1}>{path}</Text>}
      </View>
      {modified ? <Dot color={selected ? theme.color.lightest : theme.modified} size={6} /> : null}
    </RowFrame>
  )
})
