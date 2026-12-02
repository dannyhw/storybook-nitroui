import { CLEAR_ID, EVENT_ID, type ActionDisplay } from 'storybook/actions'
import { CURRENT_STORY_WAS_SET } from 'storybook/internal/core-events'
import { getStorybook } from '../../runtime.ts'
import { Store } from '../../Store.ts'

/** One row of the Actions panel; repeated identical calls fold into one row with a count, as on web. */
export type LoggedAction = { id: string; name: string; args: unknown; count: number; time: number }

export const actionsStore = new Store<readonly LoggedAction[]>([])

let installed = false

function same(a: unknown, b: unknown, depth = 0): boolean {
  if (Object.is(a, b)) return true
  if (depth > 4 || typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  const keysA = Object.keys(a)
  if (keysA.length !== Object.keys(b).length) return false
  return keysA.every((key) => same((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], depth + 1))
}

/**
 * Listens to the actions channel events (`storybook/actions/action-event`), which `action()`,
 * argTypes `action` and `fn()` spies emit. Keeps `limit` rows (default 50) and clears on story
 * change unless `clearOnStoryChange` is false, like the web panel.
 */
export function installActions() {
  if (installed) return
  installed = true
  const { channel } = getStorybook()
  let clearOnStoryChange = true
  channel.on(EVENT_ID, (action: ActionDisplay) => {
    clearOnStoryChange = action.options.clearOnStoryChange ?? true
    const limit = action.options.limit ?? 50
    actionsStore.set((previous) => {
      const newest = previous[0]
      if (newest !== undefined && newest.name === action.data.name && same(newest.args, action.data.args)) {
        return [{ ...newest, count: newest.count + 1, time: Date.now() }, ...previous.slice(1)]
      }
      return [{ id: action.id, name: action.data.name, args: action.data.args, count: 1, time: Date.now() }, ...previous].slice(0, limit)
    })
  })
  channel.on(CLEAR_ID, () => actionsStore.set([]))
  channel.on(CURRENT_STORY_WAS_SET, () => {
    if (clearOnStoryChange) actionsStore.set((previous) => (previous.length === 0 ? previous : []))
  })
}

export function clearActions() {
  getStorybook().channel.emit(CLEAR_ID)
}

/** A compact, depth-limited preview of action arguments (native events and views are not walked). */
export function formatArgs(value: unknown, depth = 0): string {
  if (value === undefined) return 'undefined'
  if (value === null) return 'null'
  if (typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'function') return `ƒ ${value.name || 'anonymous'}()`
  if (typeof value !== 'object') return String(value)
  if (depth >= 3) return Array.isArray(value) ? '[…]' : '{…}'
  if (Array.isArray(value)) return `[${value.slice(0, 10).map((item) => formatArgs(item, depth + 1)).join(', ')}${value.length > 10 ? ', …' : ''}]`
  const proto = Object.getPrototypeOf(value) as { constructor?: { name?: string } } | null
  const prefix = proto !== null && proto !== Object.prototype ? `${proto.constructor?.name ?? 'Object'} ` : ''
  const entries = Object.entries(value).slice(0, 12)
  return `${prefix}{${entries.map(([key, item]) => `${key}: ${formatArgs(item, depth + 1)}`).join(', ')}${Object.keys(value).length > 12 ? ', …' : ''}}`
}
