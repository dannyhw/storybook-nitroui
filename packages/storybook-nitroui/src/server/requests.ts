/** Errors in a request to the HTTP API or a device tool that the caller can fix, and the story ids it names. */
import { sanitize, toId } from 'storybook/internal/csf'
import type { IndexEntry, StoryIndex } from 'storybook/internal/types'

/** A problem with the request, not the server: `route()` answers with `status` and the message. */
export class RequestError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message)
    this.name = 'RequestError'
  }
}

const SUGGESTIONS = 5

/**
 * The story id `wanted` names, resolved as the web manager's `api.selectStory` does, so an unknown id
 * never reaches the device:
 * - a story id;
 * - a `Title/Name` path (`Example/Button/Primary`);
 * - a component title or id (`Example/Button`, `example-button`), which opens its first story;
 * - the end of exactly one story id, from a `-` (`button--primary`), as `nitro-storybook --story` did.
 *
 * Anything else throws a {@link RequestError}: 404 with the closest ids, or 400 when it names several
 * stories or a docs page.
 */
export function resolveStoryId(index: StoryIndex, wanted: string): string {
  const entries = Object.values(index.entries)
  const stories = entries.filter((entry) => entry.type === 'story')
  const input = wanted.trim()
  // `sanitize` would fold the `--` between component and story; keep ids that have one as they are.
  const id = input.includes('--') ? input.toLowerCase() : sanitize(input)
  const exact = index.entries[input] ?? index.entries[id]
  if (exact?.type === 'story') return exact.id
  if (exact !== undefined) throw new RequestError(`"${wanted}" is a docs page; the device renders only stories. Its stories: ${list(stories.filter((story) => story.importPath === exact.importPath).map((story) => story.id))}`)

  // `Title/Name`: everything before the last `/` is the title, as in the sidebar.
  const slash = input.lastIndexOf('/')
  const path = slash > 0 ? toId(input.slice(0, slash), input.slice(slash + 1)) : undefined
  const byPath = stories.find((story) => story.id === path)
  if (byPath !== undefined) return byPath.id
  // A component opens its first story, in index (sidebar) order.
  const component = stories.find((story) => componentId(story) === id)
  if (component !== undefined) return component.id

  // The end of one story id (`button--primary`), or of one component's id (`button`).
  const ends = (value: string) => id.length > 0 && value.endsWith(`-${id}`)
  const suffix = stories.filter((story) => ends(story.id))
  const components = [...new Set(stories.filter((story) => ends(componentId(story))).map(componentId))]
  if (suffix.length === 1 && components.length === 0) return suffix[0]!.id
  if (suffix.length === 0 && components.length === 1) return stories.find((story) => componentId(story) === components[0])!.id
  const matches = [...suffix.map((story) => story.id), ...components]
  if (matches.length > 1) throw new RequestError(`"${wanted}" matches ${matches.length} ${suffix.length > 0 ? 'stories' : 'components'}: ${list(matches)}. Pass one of these ids.`)
  throw new RequestError(`No story "${wanted}". Closest story ids: ${list(closest(stories, path ?? id))}. nitroui-list-stories lists them all.`, 404)
}

function componentId(story: IndexEntry) {
  return story.id.slice(0, story.id.indexOf('--'))
}

function list(ids: string[]) {
  return ids.length <= 8 ? ids.join(', ') : `${ids.slice(0, 8).join(', ')} and ${ids.length - 8} more`
}

/**
 * The story ids nearest to `wanted`: ids that contain it first, then by edit distance to the whole id
 * or to its story part (`secundary` is close to `…--secondary`), so a typo in either part ranks the
 * right story first.
 */
function closest(stories: IndexEntry[], wanted: string) {
  const split = (id: string) => (id.includes('--') ? [id.slice(0, id.indexOf('--')), id.slice(id.indexOf('--') + 2)] : [undefined, id])
  const [wantedComponent, wantedName] = split(wanted)
  const score = (id: string) => {
    if (wanted.length > 0 && id.includes(wanted)) return -1
    const [component, name] = split(id)
    // The right component with a mistyped story ranks above a near-identical story of another one.
    const sameComponent = component === wantedComponent || (wantedComponent !== undefined && component!.endsWith(`-${wantedComponent}`))
    return Math.min(distance(id, wanted), distance(name!, wantedName!) + (sameComponent ? 0 : 2))
  }
  return stories.map((story) => ({ id: story.id, score: score(story.id) }))
    .sort((a, b) => a.score - b.score)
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
