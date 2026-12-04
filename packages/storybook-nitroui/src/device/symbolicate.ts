import { DevBundles } from 'nitro-ui-dev'

declare const __DEV__: boolean | undefined

/** A frame as the dev server's `POST /symbolicate` returns it (NitroUI's `SourceMaps.symbolicate`). */
type SymbolicatedFrame = { name: string; file: string; line: number; column: number; internal: boolean }

/** This framework's own files outside the project root, as in this repo's workspace (`../packages/storybook-nitroui/src/…`). */
const FRAMEWORK_SOURCE = /\/storybook-nitroui(-[a-z]+)?\//

const BUNDLE_FRAME = /nitro:\/\/\/[^\s)]+\.js:\d+:\d+/
const TIMEOUT_MS = 3000
const cache = new Map<string, Promise<string | undefined>>()

/** The stack's bundle frames, so the canvas and the API, which pass different headers, share a request. */
function cacheKey(stack: string) {
  return stack.split('\n').filter((line) => BUNDLE_FRAME.test(line)).join('\n')
}

/**
 * Maps a Hermes stack's `nitro:///<hash>.js` frames back to source files through the dev server's
 * `/symbolicate`, the endpoint NitroUI's own error sheet uses, and keeps only the app's frames.
 * Framework frames (React, Storybook, `node_modules`, this package) are counted, not listed, unless
 * the stack has no app frame. Resolves `undefined` when the stack has no bundle frames, outside
 * development, or when the dev server can't map it, so callers keep the raw stack.
 */
export function symbolicateStack(stack: string): Promise<string | undefined> {
  if (!(typeof __DEV__ === 'undefined' || __DEV__) || !BUNDLE_FRAME.test(stack)) return Promise.resolve(undefined)
  const key = cacheKey(stack)
  const cached = cache.get(key)
  if (cached !== undefined) return cached
  const pending = request(key)
  cache.set(key, pending)
  if (cache.size > 20) cache.delete(cache.keys().next().value!)
  // A failed request (dev server busy or unreachable) is tried again on the next render of the error.
  void pending.then((frames) => {
    if (frames === undefined && cache.get(key) === pending) cache.delete(key)
  })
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

/**
 * Whether a frame is the project's. `SourceMaps` marks every file outside the project root (`../`) as
 * internal, but in a monorepo that is where the components and often the stories are
 * (`stories: ['../../packages/ui/src/**']`). Here only `node_modules` files (React, Storybook, this
 * framework; the dev server strips their `node_modules/` prefix, so they never start with `../`),
 * unmapped frames, and this framework's workspace sources count as framework frames.
 */
export function isOwnFrame(frame: SymbolicatedFrame): boolean {
  if (!frame.internal) return true
  return frame.file.startsWith('../') && !FRAMEWORK_SOURCE.test(frame.file)
}

/** `at name (file:line:column)` per app frame, then how many framework frames were left out. */
export function formatFrames(frames: SymbolicatedFrame[]): string {
  const own = frames.filter(isOwnFrame)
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
