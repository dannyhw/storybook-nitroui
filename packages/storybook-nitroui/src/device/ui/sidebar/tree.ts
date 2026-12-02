import type { IndexEntry, StoryId, StoryIndex } from 'storybook/internal/types'

// The sidebar tree, built like the web manager's (`manager-api/lib/stories.ts`): titles split on
// "/", the first segment is a root (an uppercase section) when the title has more than one segment,
// middle segments are groups, the last is the component, and its stories are the leaves.

export type TreeNode =
  | { type: 'root' | 'group' | 'component'; id: string; name: string; depth: number; children: TreeNode[] }
  | { type: 'story'; id: StoryId; name: string; depth: number; title: string; tags: string[] }

/** Tags every story gets from core; they make no sense as a filter. */
const builtInTags = new Set(['dev', 'test', 'autodocs', 'story', 'play-fn', 'manifest', 'attached-mdx', 'unattached-mdx', 'docs'])

export function storyEntries(index: StoryIndex): IndexEntry[] {
  return Object.values(index.entries).filter((entry) => entry.type === 'story' && entry.tags?.includes('dev') !== false)
}

/** Tags the user can filter by, sorted. */
export function filterableTags(index: StoryIndex): string[] {
  const tags = new Set<string>()
  for (const entry of storyEntries(index)) for (const tag of entry.tags ?? []) if (!builtInTags.has(tag)) tags.add(tag)
  return [...tags].sort()
}

function slug(parts: string[]) {
  return parts.join('/').toLowerCase()
}

export function buildTree(entries: IndexEntry[]): TreeNode[] {
  const roots: TreeNode[] = []
  const byId = new Map<string, Extract<TreeNode, { children: TreeNode[] }>>()
  const node = (parts: string[], type: 'root' | 'group' | 'component', siblings: TreeNode[]) => {
    const id = `${type === 'component' ? 'c' : 'g'}:${slug(parts)}`
    let existing = byId.get(id)
    if (existing === undefined) {
      existing = { type, id, name: parts[parts.length - 1] ?? '', depth: parts.length - 1, children: [] }
      byId.set(id, existing)
      siblings.push(existing)
    }
    return existing
  }
  for (const entry of entries) {
    const parts = entry.title.split('/').map((part) => part.trim()).filter(Boolean)
    let siblings = roots
    for (let i = 0; i < parts.length; i++) {
      const isLast = i === parts.length - 1
      const type = isLast ? 'component' : i === 0 ? 'root' : 'group'
      siblings = node(parts.slice(0, i + 1), type, siblings).children
    }
    siblings.push({ type: 'story', id: entry.id, name: entry.name, depth: parts.length, title: entry.title, tags: entry.tags ?? [] })
  }
  return roots
}

export type TreeRow =
  | { type: 'root'; key: string; data: { id: string; name: string; expanded: boolean } }
  | { type: 'branch'; key: string; data: { id: string; name: string; depth: number; expanded: boolean; component: boolean } }
  | { type: 'story'; key: string; data: { id: StoryId; name: string; depth: number } }
  | { type: 'result'; key: string; data: { id: StoryId; name: string; path: string } }
  | { type: 'empty'; key: string; data: string }
  /** The gap before a section, a row of its own (web's 14 px `sectionGap`). */
  | { type: 'gap'; key: string; data: null }

/**
 * Rows for the visible part of the tree. `expanded` overrides the default per node; by default roots
 * are open, and components are open in small projects or when they hold the selected story.
 */
export function treeRows(tree: TreeNode[], expanded: ReadonlyMap<string, boolean>, selected: StoryId | undefined, openByDefault: boolean): TreeRow[] {
  const rows: TreeRow[] = []
  const containsSelected = (node: TreeNode): boolean =>
    node.type === 'story' ? node.id === selected : node.children.some(containsSelected)
  // Like web's `flattenRows`: a top-level row that follows a nested one starts a new section.
  let previousTopLevel = true
  const visit = (node: TreeNode, topLevel: boolean) => {
    const startsSection = topLevel && rows.length > 0 && !previousTopLevel
    previousTopLevel = topLevel
    if (startsSection) rows.push({ type: 'gap', key: `gap:${node.id}`, data: null })
    if (node.type === 'story') {
      rows.push({ type: 'story', key: node.id, data: { id: node.id, name: node.name, depth: node.depth } })
      return
    }
    const isOpen = expanded.get(node.id) ?? (node.type === 'root' || openByDefault || (selected !== undefined && containsSelected(node)))
    if (node.type === 'root') rows.push({ type: 'root', key: node.id, data: { id: node.id, name: node.name, expanded: isOpen } })
    else rows.push({ type: 'branch', key: node.id, data: { id: node.id, name: node.name, depth: node.depth, expanded: isOpen, component: node.type === 'component' } })
    if (isOpen) for (const child of node.children) visit(child, false)
  }
  for (const node of tree) visit(node, true)
  return rows
}

/** Every story whose "title/name" contains all words of the query, in index order (case-insensitive). */
export function searchRows(entries: IndexEntry[], query: string): TreeRow[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const rows: TreeRow[] = []
  for (const entry of entries) {
    const haystack = `${entry.title}/${entry.name}`.toLowerCase()
    if (!words.every((word) => haystack.includes(word))) continue
    rows.push({ type: 'result', key: entry.id, data: { id: entry.id, name: entry.name, path: entry.title.split('/').join(' / ') } })
  }
  if (rows.length === 0) rows.push({ type: 'empty', key: 'empty', data: `No stories match "${query.trim()}"` })
  return rows
}

/** Stories with at least one of the selected tags (all stories when none is selected). */
export function filterByTags(entries: IndexEntry[], tags: readonly string[]): IndexEntry[] {
  if (tags.length === 0) return entries
  return entries.filter((entry) => entry.tags?.some((tag) => tags.includes(tag)))
}

/** The story before or after `storyId` in sidebar order, for previous/next navigation. */
export function adjacentStory(entries: IndexEntry[], storyId: StoryId | undefined, offset: 1 | -1): StoryId | undefined {
  const index = entries.findIndex((entry) => entry.id === storyId)
  if (index === -1) return entries[0]?.id
  return entries[index + offset]?.id
}
