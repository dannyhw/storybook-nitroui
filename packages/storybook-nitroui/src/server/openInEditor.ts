/**
 * `POST /open-in-editor` for NitroUI's dev error sheet, which posts `{ "location": "<id>" }` from its
 * source card and stack frames. The id is an opaque token `/symbolicate` handed out, mapped back to
 * `file:line:column` by NitroUI's `SourceMaps`, so the device never sends a path. Mirrors
 * `nitro-ui-bundler/src/dev.ts`, with the file also checked against the project root.
 */
import { createRequire } from 'node:module'
import { realpathSync } from 'node:fs'
import { isAbsolute, relative, sep } from 'node:path'
import type { SourceMaps } from 'nitro-ui-bundler/internal'

type LaunchEditor = (file: string, editor?: string, onError?: (fileName: string, message: string | null) => void) => void

// NitroUI's dev server and Storybook's open-in-editor both use `launch-editor`, which honours
// `LAUNCH_EDITOR`. Resolve NitroUI's copy instead of adding another dependency.
const launchEditor = createRequire(import.meta.resolve('nitro-ui-bundler/package.json'))('launch-editor') as LaunchEditor

const positionPattern = /^(.+):([1-9]\d{0,8}):([1-9]\d{0,8})$/

function realpath(path: string) {
  try {
    return realpathSync(path)
  } catch {
    return undefined
  }
}

/** Resolves an editor location to a file inside the root, following symlinks, or `undefined`. */
export function projectFile(root: string, file: string) {
  if (!isAbsolute(file)) return
  const realRoot = realpath(root)
  const realFile = realpath(file)
  if (realRoot === undefined || realFile === undefined) return
  const path = relative(realRoot, realFile)
  if (path === '' || path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path)) return
  return realFile
}

export async function openInEditor(request: Request, root: string, sourceMaps: SourceMaps) {
  const contentType = request.headers.get('content-type')?.split(';')[0]?.trim()
  if (contentType !== 'application/json') return new Response('Expected JSON', { status: 415 })
  const body: unknown = await request.json().catch(() => undefined)
  const location = body instanceof Object && 'location' in body ? body.location : undefined
  if (typeof location !== 'string') return new Response('Expected { "location": string }', { status: 400 })
  const match = positionPattern.exec(sourceMaps.editorFile(location) ?? '')
  if (match === null) return new Response('Unknown source location', { status: 404 })
  const [, file, line, column] = match
  const target = projectFile(root, file!)
  if (target === undefined) {
    console.warn(`storybook-nitroui: not opening ${file} in the editor: it is missing or outside the project root ${root}`)
    return new Response('The file is missing or outside the project root', { status: 403 })
  }
  // Spawned without a shell (outside Windows), with the file and position as separate arguments.
  // launch-editor logs failures itself; a null message means it found no editor to use.
  launchEditor(`${target}:${Number(line)}:${Number(column)}`, undefined, (_, message) => {
    if (message === null) console.error('storybook-nitroui: set LAUNCH_EDITOR to choose the editor for open in editor.')
  })
  return new Response(null, { status: 204 })
}
