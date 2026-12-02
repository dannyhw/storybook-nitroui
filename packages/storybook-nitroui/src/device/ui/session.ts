import { MMKV } from 'nitro-mmkv'
import { CURRENT_STORY_WAS_SET, GLOBALS_UPDATED, STORY_ARGS_UPDATED, STORY_PREPARED, UPDATE_STORY_ARGS } from 'storybook/internal/core-events'
import type { Args, ArgTypes, Globals, StoryId } from 'storybook/internal/types'
import { getStorybook, setInitialSelection } from '../runtime.ts'
import { Store } from '../Store.ts'

// The manager's session in MMKV (synchronous, so the last story, its args and the globals are
// restored before the first render): `lastStoryId`, `args:<storyId>` (delta from the story's initial
// args), `globals` (delta from the initial globals) and `ui:*` keys for the chrome.

let storage: MMKV | undefined
function store(): MMKV {
  storage ??= new MMKV({ id: 'storybook-nitroui' })
  return storage
}

const UNDEFINED = { $sbnui: 'undefined' }

function encode(delta: Record<string, unknown>): string {
  return JSON.stringify(delta, (_key, value: unknown) => (value === undefined ? UNDEFINED : value))
}

function decode(text: string | undefined): Record<string, unknown> | undefined {
  if (text === undefined) return undefined
  try {
    return JSON.parse(text, (_key, value: unknown) =>
      typeof value === 'object' && value !== null && (value as typeof UNDEFINED).$sbnui === 'undefined' ? undefined : value,
    ) as Record<string, unknown>
  } catch {
    return undefined
  }
}

function isJsonValue(value: unknown): boolean {
  return typeof value !== 'function' && typeof value !== 'symbol' && typeof value !== 'bigint'
}

export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && a.getTime() === b.getTime()
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length) return false
  return keysA.every((key) => deepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
}

/** Top-level keys whose value differs from the initial value; removed keys map to `undefined`. */
export function argsDelta(initial: Args, current: Args): Record<string, unknown> {
  const delta: Record<string, unknown> = {}
  for (const key of new Set([...Object.keys(initial), ...Object.keys(current)])) {
    const value = current[key]
    if (!deepEqual(initial[key], value) && isJsonValue(value)) delta[key] = value
  }
  return delta
}

/** Stories with saved arg edits, for the sidebar's "modified" marker. */
export const modifiedStories = new Store<ReadonlySet<StoryId>>(new Set())

const pending = new Map<string, () => void>()
let flushTimer: ReturnType<typeof setTimeout> | undefined

/** Writes are coalesced: a slider sends many updates, MMKV gets one write per key. */
function write(key: string, run: () => void) {
  pending.set(key, run)
  flushTimer ??= setTimeout(() => {
    flushTimer = undefined
    const runs = [...pending.values()]
    pending.clear()
    for (const run of runs) run()
  }, 300)
}

function saveArgs(storyId: StoryId, delta: Record<string, unknown>) {
  const key = `args:${storyId}`
  const modified = Object.keys(delta).length > 0
  write(key, () => (modified ? store().set(key, encode(delta)) : store().remove(key)))
  modifiedStories.set((previous) => {
    if (previous.has(storyId) === modified) return previous
    const next = new Set(previous)
    if (modified) next.add(storyId)
    else next.delete(storyId)
    return next
  })
}

export function readUiValue<T>(key: string, fallback: T): T {
  const value = decode(store().getString(`ui:${key}`))?.value
  return value === undefined ? fallback : (value as T)
}

export function writeUiValue(key: string, value: unknown) {
  write(`ui:${key}`, () => store().set(`ui:${key}`, encode({ value })))
}

let installed = false

/**
 * Restores the previous session and keeps it saved. Call before the first `getStorybook()`.
 * Order of the startup story: framework option `initialStoryId`, then the last story.
 */
export function installSession() {
  if (installed) return
  installed = true
  try {
    const keys = store().getAllKeys()
    modifiedStories.set(new Set(keys.filter((key) => key.startsWith('args:')).map((key) => key.slice(5))))
  } catch (error) {
    console.warn('[storybook-nitroui] session storage unavailable', error)
    return
  }
  setInitialSelection((index) => {
    const storyId = store().getString('lastStoryId')
    if (storyId === undefined || index.entries[storyId]?.type !== 'story') return undefined
    return {
      storyId,
      args: decode(store().getString(`args:${storyId}`)),
      globals: decode(store().getString('globals')),
    }
  })
  const { channel, manager, initialStoryId } = getStorybook()
  // Args for the startup story come through the selection specifier; other stories get theirs the
  // first time they are prepared, before their first render.
  const restored = new Set<StoryId>(initialStoryId === undefined ? [] : [initialStoryId])
  channel.on(STORY_PREPARED, ({ id, argTypes }: { id: StoryId; argTypes: ArgTypes }) => {
    if (restored.has(id)) return
    restored.add(id)
    const delta = decode(store().getString(`args:${id}`))
    if (delta === undefined) return
    const known = Object.fromEntries(Object.entries(delta).filter(([name]) => name in argTypes))
    if (Object.keys(known).length > 0) channel.emit(UPDATE_STORY_ARGS, { storyId: id, updatedArgs: known })
  })
  channel.on(CURRENT_STORY_WAS_SET, ({ storyId }: { storyId: StoryId }) => {
    write('lastStoryId', () => store().set('lastStoryId', storyId))
  })
  channel.on(STORY_ARGS_UPDATED, ({ storyId, args }: { storyId: StoryId; args: Args }) => {
    const story = manager.get().stories[storyId]
    if (story !== undefined) saveArgs(storyId, argsDelta(story.initialArgs, args))
  })
  channel.on(GLOBALS_UPDATED, ({ userGlobals, initialGlobals }: { userGlobals: Globals; initialGlobals: Globals }) => {
    const delta = argsDelta(initialGlobals ?? {}, userGlobals ?? {})
    write('globals', () => (Object.keys(delta).length > 0 ? store().set('globals', encode(delta)) : store().remove('globals')))
  })
}

/** Forgets saved args for one story or all of them. */
export function clearSavedArgs(storyId?: StoryId) {
  for (const key of store().getAllKeys()) {
    if (storyId === undefined ? key.startsWith('args:') : key === `args:${storyId}`) store().remove(key)
  }
  modifiedStories.set((previous) => {
    if (storyId === undefined) return new Set()
    const next = new Set(previous)
    next.delete(storyId)
    return next
  })
}
