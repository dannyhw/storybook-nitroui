/**
 * Story render errors, which the canvas shows, as web Storybook's preview does.
 *
 * NitroUI's dev client turns every `console.error` into a report in its dev error pill. A story that
 * throws logs its error three times (React's caught-error log and core's `renderException` logs), so
 * the pill would repeat what the canvas already shows, sit over the chrome, and stay after the story
 * is left. The device console sends these logs to the native log only (see `shims.ts`), the way web
 * Storybook leaves them in the browser console. Other console errors still reach the pill.
 */

const storyErrors = new WeakSet<object>()
let quiet = 0

/** Marks an error a story threw, so logs that include it stay out of the dev error pill. */
export function markStoryError(error: unknown) {
  if (typeof error === 'object' && error !== null) storyErrors.add(error)
}

/** Runs `fn` (synchronous) with its console errors kept out of the dev error pill. */
export function withoutDevErrors<T>(fn: () => T): T {
  quiet++
  try {
    return fn()
  } finally {
    quiet--
  }
}

/** Whether a `console.error` call reports a story render error. */
export function isStoryErrorLog(args: readonly unknown[]) {
  return quiet > 0 || args.some((arg) => typeof arg === 'object' && arg !== null && storyErrors.has(arg))
}
