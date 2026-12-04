import { DevBundles } from 'nitro-ui-dev'

declare const __DEV__: boolean | undefined

/** A frame as the dev server's `POST /symbolicate` returns it (NitroUI's `SourceMaps.symbolicate`). */
type SymbolicatedFrame = { name: string; file: string; line: number; column: number; internal: boolean }

const BUNDLE_FRAME = /nitro:\/\/\/[^\s)]+\.js:\d+:\d+/
const TIMEOUT_MS = 3000
const cache = new Map<string, Promise<string | undefined>>()

/**
 * Maps a Hermes stack's `nitro:///<hash>.js` frames back to source files through the dev server's
 * `/symbolicate`, the endpoint NitroUI's own error sheet uses, and keeps only the app's frames.
 * Framework frames (React, Storybook, `node_modules`, this package) are counted, not listed, unless
 * the stack has no app frame. Resolves `undefined` when the stack has no bundle frames, outside
 * development, or when the dev server can't map it, so callers keep the raw stack.
 */
export function symbolicateStack(stack: string): Promise<string | undefined> {
  if (!(typeof __DEV__ === 'undefined' || __DEV__) || !BUNDLE_FRAME.test(stack)) return Promise.resolve(undefined)
  let pending = cache.get(stack)
  if (pending === undefined) {
    pending = request(stack)
    cache.set(stack, pending)
    if (cache.size > 20) cache.delete(cache.keys().next().value!)
  }
  return pending
}

async function request(stack: string): Promise<string | undefined> {
  try {
    // The server URL may carry a `/device/<label>` prefix; the dev server serves the same routes under it.
    const url = `${DevBundles.getServerURL().replace(/\/+$/, '')}/symbolicate`
    const response = await withTimeout(fetch(url, { method: 'POST', body: stack }), TIMEOUT_MS)
    if (!response.ok) return undefined
    const { frames } = (await response.json()) as { frames?: SymbolicatedFrame[] }
    if (frames === undefined || frames.length === 0) return undefined
    return formatFrames(frames)
  } catch {
    return undefined
  }
}

/** `at name (file:line:column)` per app frame, then how many framework frames were left out. */
export function formatFrames(frames: SymbolicatedFrame[]): string {
  const own = frames.filter((frame) => !frame.internal)
  // A framework-only stack (a core error, say) still names where it was thrown.
  const shown = own.length > 0 ? own : frames.slice(0, 3)
  const hidden = frames.length - shown.length
  const lines = shown.map((frame) => `    at ${frame.name} (${frame.file}:${frame.line}:${frame.column})`)
  if (hidden > 0) lines.push(`    … ${hidden} framework frame${hidden === 1 ? '' : 's'} hidden`)
  return lines.join('\n')
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out')), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}
