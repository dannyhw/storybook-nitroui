declare const __DEV__: boolean | undefined

/** Renders per chrome component since launch (dev builds only). */
export const renderCounts = new Map<string, number>()

declare global {
  var __STORYBOOK_NITROUI_RENDERS__: (() => Record<string, number>) | undefined
}

const enabled = typeof __DEV__ === 'undefined' || __DEV__ === true
const verbose = enabled && (globalThis as { __SBNUI_LOG_RENDERS__?: boolean }).__SBNUI_LOG_RENDERS__ === true

if (enabled) globalThis.__STORYBOOK_NITROUI_RENDERS__ = () => Object.fromEntries(renderCounts)

/**
 * Counts renders of a chrome component, to check that editing args re-renders only the edited row
 * and the story root. Read the counts with `__STORYBOOK_NITROUI_RENDERS__()`, or see each render in
 * the log after setting `globalThis.__SBNUI_LOG_RENDERS__ = true` before Storybook starts.
 */
export function useRenderCount(name: string) {
  if (!enabled) return
  const count = (renderCounts.get(name) ?? 0) + 1
  renderCounts.set(name, count)
  if (verbose) console.log(`[storybook-nitroui] render ${name} #${count}`)
}

/** Logs the render counts that changed since the last call (used by the render-count check). */
let last = new Map<string, number>()
export function logRenderCountDelta(label: string) {
  if (!enabled) return
  const changed: string[] = []
  for (const [name, count] of renderCounts) {
    const delta = count - (last.get(name) ?? 0)
    if (delta > 0) changed.push(`${name} +${delta}`)
  }
  last = new Map(renderCounts)
  console.log(`[storybook-nitroui] renders after ${label}: ${changed.length === 0 ? 'none' : changed.join(', ')}`)
}
