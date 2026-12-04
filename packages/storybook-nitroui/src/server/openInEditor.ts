/**
 * `POST /open-in-editor` for NitroUI's dev error sheet, which posts `{ "location": "<id>" }` from its
 * source card and stack frames. The id is an opaque token `/symbolicate` handed out, mapped back to
 * `file:line:column` by NitroUI's `SourceMaps`, so the device never sends a path. Mirrors
 * `nitro-ui-bundler/src/dev.ts`.
 */
import { existsSync } from 'node:fs'
import launchEditor from 'launch-editor'
import type { SourceMaps } from 'nitro-ui-bundler/internal'

const positionPattern = /^(.+):([1-9]\d{0,8}):([1-9]\d{0,8})$/

export async function openInEditor(request: Request, sourceMaps: SourceMaps) {
  const contentType = request.headers.get('content-type')?.split(';')[0]?.trim()
  if (contentType !== 'application/json') return new Response('Expected JSON', { status: 415 })
  const body: unknown = await request.json().catch(() => undefined)
  const location = body instanceof Object && 'location' in body ? body.location : undefined
  if (typeof location !== 'string') return new Response('Expected { "location": string }', { status: 400 })
  const match = positionPattern.exec(sourceMaps.editorFile(location) ?? '')
  if (match === null || !existsSync(match[1]!)) return new Response('Unknown source location', { status: 404 })
  const [, file, line, column] = match
  // NitroUI's and web Storybook's open in editor both use launch-editor, which honours LAUNCH_EDITOR.
  // It spawns the editor without a shell (outside Windows), with the file and position as separate
  // arguments, and logs failures itself; a null message means it found no editor to use.
  launchEditor(`${file}:${Number(line)}:${Number(column)}`, undefined, (_, message) => {
    if (message === null) console.error('storybook-nitroui: set LAUNCH_EDITOR to choose the editor for open in editor.')
  })
  return new Response(null, { status: 204 })
}
