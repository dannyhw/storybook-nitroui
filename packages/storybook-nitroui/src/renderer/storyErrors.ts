/**
 * Story render errors, which the canvas shows, as web Storybook's preview does.
 *
 * NitroUI's dev client turns every `console.error` into a report in its dev error pill. A story that
 * throws logs its error three times (React's caught-error log and core's `renderException` logs), so
 * the pill would repeat what the canvas already shows, sit over the chrome, and stay after the story
 * is left. The device console sends these logs to the native log only (see `shims.ts`), the way web
 * Storybook leaves them in the browser console. Other console errors still reach the pill.
 *
 * Only the logs themselves are matched: a log that includes an error a story just threw (marked from
 * the error boundary or core's error paths until core has reported it), and core's own
 * "Error rendering story" line.
 */

// Thrown values, objects or not (`throw 'oops'`), between the throw and core's report of it.
const pending = new Set<unknown>()
const corePrefix = 'Error rendering story '

/** Marks a value a story threw, so logs that include it stay out of the dev error pill. */
export function markStoryError(error: unknown) {
  pending.add(error)
}

/**
 * Runs core's synchronous report of a story error (`renderException` and friends) with `error`
 * marked, then drops the mark, so the same value logged later reaches the pill again.
 */
export function reportStoryError(error: unknown, report: () => void) {
  pending.add(error)
  try {
    report()
  } finally {
    pending.delete(error)
  }
}

/** Drops marks left by a render that threw but never committed (replaced by a newer one). */
export function clearStoryErrors() {
  pending.clear()
}

/** Whether a `console.error` call logs a story render error. */
export function isStoryErrorLog(args: readonly unknown[]) {
  if (typeof args[0] === 'string' && args[0].startsWith(corePrefix)) return true
  return pending.size > 0 && args.some((arg) => pending.has(arg))
}
