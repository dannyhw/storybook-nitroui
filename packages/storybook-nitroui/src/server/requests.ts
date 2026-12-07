/** Errors in a request to the HTTP API or a device tool that the caller can fix, and the story ids it names. */
import { sanitize, toId } from 'storybook/internal/csf'
import type { IndexEntry, StoryIndex } from 'storybook/internal/types'

/**
 * A problem with the request, not the server: `route()` answers with `status`, the message and, for a
 * client to tell errors with one status apart, `reason` (`superseded`).
 */
export class RequestError extends Error {
  constructor(message: string, readonly status = 400, readonly reason?: string) {
    super(message)
    this.name = 'RequestError'
  }
}

const SUGGESTIONS = 5

const STORY_ID_REQUIRED = 'storyId is required: pass a story id, or leave it out for the story shown on the device.'

/** How the caller lists every story, for the end of a 404. */
export const LIST_STORIES_HINT = 'nitroui-list-stories (`storybook tools nitroui list-stories`) lists them all'

/**
 * The story id `wanted` names, resolved as the web manager's `api.selectStory` does, so an unknown id
 * never reaches the device:
 * - a story id;
 * - a `Title/Name` path (`Example/Button/Primary`), by id or by the story's display name;
 * - a component title or id (`Example/Button`, `example-button`), which opens its first story;
 * - the end of exactly one story id from a component boundary (`eventcard--sold-out`, `--sold-out`), or
 *   of one component id (`eventcard`). Words inside a story name don't match: `mount` is not
 *   `…--uncaught-after-mount`.
 *
 * Anything else throws a {@link RequestError}: 404 with the closest ids, or 400 when it is empty or names
 * several stories or a docs page.
 */
export function resolveStoryId(index: StoryIndex, wanted: string, listHint = LIST_STORIES_HINT): string {
  const entries = Object.values(index.entries)
  const stories = entries.filter((entry) => entry.type === 'story')
  const input = wanted.trim()
  if (input === '') throw new RequestError(STORY_ID_REQUIRED)
  // `sanitize` would fold the `--` between component and story; keep ids that have one as they are.
  const id = input.includes('--') ? input.toLowerCase() : sanitize(input)
  const exact = index.entries[input] ?? index.entries[id]
  if (exact?.type === 'story') return exact.id
  if (exact !== undefined) throw docsPage(wanted, exact, stories, listHint)

  // `Title/Name`: everything before the last `/` is the title, as in the sidebar. The name is the
  // export's (`toId`) or, as in the web manager, the story's display name.
  const slash = input.lastIndexOf('/')
  const title = slash > 0 ? input.slice(0, slash) : undefined
  const name = slash > 0 ? input.slice(slash + 1).trim().toLowerCase() : undefined
  const path = title === undefined ? undefined : pathId(title, name!)
  const byPath = stories.find((story) => story.id === path)
    ?? stories.find((story) => title !== undefined && sanitize(story.title) === sanitize(title) && story.name.toLowerCase() === name)
  if (byPath !== undefined) return byPath.id
  // A path whose name sanitizes to nothing (`Components/Button/!!!`) names no story.
  if (title !== undefined && path === undefined) throw notFound(wanted, stories, id, listHint)
  // A component opens its first story, in index (sidebar) order. Its title works too where the meta
  // sets an `id` that differs from it.
  const component = stories.find((story) => componentId(story) === id) ?? stories.find((story) => sanitize(story.title) === id)
  if (component !== undefined) return component.id
  const docs = entries.find((entry) => entry.type === 'docs' && componentId(entry) === id)
  if (docs !== undefined) throw docsPage(wanted, docs, stories, listHint)

  // The end of one story id from a component boundary, or of one component id.
  const suffix = id.includes('--') ? stories.filter((story) => story.id.endsWith(id.startsWith('--') ? id : `-${id}`)) : []
  const components = id.includes('--') ? [] : [...new Set(stories.map(componentId).filter((value) => value.endsWith(`-${id}`)))]
  if (suffix.length === 1) return suffix[0]!.id
  if (components.length === 1) return stories.find((story) => componentId(story) === components[0])!.id
  const matches = [...suffix.map((story) => story.id), ...components]
  if (matches.length > 1) throw new RequestError(`"${wanted}" matches ${matches.length} ${suffix.length > 0 ? 'stories' : 'components'}: ${list(matches)}. Pass one of these ids.`)
  throw notFound(wanted, stories, path ?? id, listHint)
}

function notFound(wanted: string, stories: IndexEntry[], near: string, listHint: string) {
  return new RequestError(`No story "${wanted}". Closest story ids: ${list(closest(stories, near))}. ${listHint}.`, 404)
}

/** Throws the 400 for an empty story id, which needs no index. */
export function requireStoryId(wanted: string) {
  if (wanted.trim() === '') throw new RequestError(STORY_ID_REQUIRED)
}

function docsPage(wanted: string, docs: IndexEntry, stories: IndexEntry[], listHint: string) {
  const imports = new Set([docs.importPath, ...('storiesImports' in docs ? docs.storiesImports : [])])
  const own = stories.filter((story) => imports.has(story.importPath) || story.title === docs.title).map((story) => story.id)
  return new RequestError(`"${wanted}" is a docs page; the device renders only stories. ${own.length > 0 ? `Its stories: ${list(own)}.` : `It has no stories of its own; ${listHint}.`}`)
}

/** `toId(title, name)`, or undefined where core throws (a part that sanitizes to nothing, as `!!!`). */
function pathId(title: string, name: string) {
  try {
    return toId(title, name)
  } catch {
    return undefined
  }
}

function componentId(entry: IndexEntry) {
  return entry.id.slice(0, entry.id.indexOf('--'))
}

function list(ids: string[]) {
  return ids.length <= 8 ? ids.join(', ') : `${ids.slice(0, 8).join(', ')} and ${ids.length - 8} more`
}

/**
 * The story ids nearest to `wanted`: ids that contain it first, then stories of the component it names
 * (or the closest component id, ignoring `-`: `profile-card` is `profilecard`), then by edit distance to
 * the story part (`secundary` is close to `…--secondary`) or the whole id.
 */
function closest(stories: IndexEntry[], wanted: string) {
  const split = (id: string) => (id.includes('--') ? [id.slice(0, id.indexOf('--')), id.slice(id.indexOf('--') + 2)] : [undefined, id])
  const [namedComponent, wantedName] = split(wanted)
  const compact = (value: string) => value.replaceAll('-', '')
  const wantedComponent = compact(namedComponent ?? wanted)
  // How far a component id is from the named one, comparing each of its tails from a `-` (`profilecard`
  // of `profiles-profilecard`).
  const componentDistance = (component: string) => Math.min(...component.split('-').map((_, index, parts) => distance(compact(parts.slice(index).join('-')), wantedComponent)))
  const components = new Map(stories.map((story) => [componentId(story), componentDistance(componentId(story))]))
  const best = Math.min(...components.values())
  // Only a near miss counts as naming a component: `secundary` names none.
  const near = best <= Math.max(1, Math.floor(wantedComponent.length / 4))
  const key = (story: IndexEntry) => {
    const [, name] = split(story.id)
    return [
      wanted.length > 0 && story.id.includes(wanted) ? 0 : 1,
      near && components.get(componentId(story)) === best ? 0 : 1,
      namedComponent === undefined ? Math.min(distance(story.id, wanted), distance(name!, wantedName!)) : distance(name!, wantedName!),
    ]
  }
  return stories.map((story) => ({ id: story.id, key: key(story) }))
    .sort((a, b) => a.key[0]! - b.key[0]! || a.key[1]! - b.key[1]! || a.key[2]! - b.key[2]!)
    .slice(0, SUGGESTIONS)
    .map(({ id }) => id)
}

/** Levenshtein distance. */
function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]!
}
