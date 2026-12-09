import { PreviewWithSelection } from 'storybook/internal/preview-api'
import type { ModuleImportFn, ProjectAnnotations, StoryId, StoryIndex } from 'storybook/internal/types'
import { reportStoryError } from '../renderer/storyErrors'
import type { NitroRenderer } from '../renderer/types'
import { MemorySelectionStore } from './MemorySelectionStore'
import type { NitroView } from './NitroView'

type RenderArg = Parameters<PreviewWithSelection<NitroRenderer>['renderSelection']>[0]
type TeardownRender = PreviewWithSelection<NitroRenderer>['teardownRender']
type StorySpecifier = Parameters<PreviewWithSelection<NitroRenderer>['renderStoryLoadingException']>[0]

/**
 * Core's `PreviewWithSelection`, with no DOM: an in-memory selection, a `NitroView`, and the story
 * index bundled at build time instead of fetched.
 */
export function createPreview(options: {
  index: StoryIndex
  importFn: ModuleImportFn
  getProjectAnnotations: () => ProjectAnnotations<NitroRenderer> | Promise<ProjectAnnotations<NitroRenderer>>
  selectionStore: MemorySelectionStore
  view: NitroView
}): PreviewNitro {
  let index = options.index
  let preview: NitroPreview | undefined
  /** Stories prepared with a play function, recorded per render so a quickly replaced one keeps its warning. */
  const withPlay = new Set<StoryId>()

  // Core runs a story's play function only when the render's `renderOptions.autoplay` is on (web
  // turns it off in embed mode). Its play phase starts with `window?.addEventListener(...)`, which
  // throws "Property 'window' doesn't exist" on Hermes, and `canvas` and `userEvent` need a DOM, so
  // the device turns autoplay off and renders the story, as @storybook/react-native does unless its
  // experimental `playFn` flag is on. The remote reports it (`hasSkippedPlayFunction`).
  // TODO: run play functions once NitroUI can query views and simulate input.
  // `prepareForStory` is the last call before core starts the render it just made current.
  const { view } = options
  const patched = new WeakSet<object>()
  view.onPrepareForStory = (story) => {
    const render = preview?.currentRender as unknown as StoryRenderInternals | undefined
    if (render?.type === 'story' && render.story === story) {
      render.renderOptions.autoplay = false
      // Core's `remount()` (Remount, `select-story --remount`) calls `teardown()` directly, not through
      // `teardownRender`, so the render's own teardown waits for it to finish too.
      if (!patched.has(render)) {
        patched.add(render)
        trackRenders(render, () => preview?.storyRenders.includes(render as never) === true)
        const teardown = render.teardown.bind(render)
        render.teardown = async (teardownOptions) => {
          await finishRender(render)
          return teardown(teardownOptions)
        }
      }
      // A play function that destructures `mount` would otherwise be what mounts the story.
      if (story.playFunction !== undefined) story.usesMount = false
    }
    // Kept per story: an HMR update that removes the play function clears it.
    if (story.playFunction !== undefined) withPlay.add(story.id)
    else withPlay.delete(story.id)
  }

  class NitroPreview extends PreviewWithSelection<NitroRenderer> {
    private renderQueue: Promise<void> = Promise.resolve()

    // `initialize()` runs from the constructor, so this must be a method, not a patched property.
    async getStoryIndexFromServer() {
      return index
    }

    hasSkippedPlayFunction(storyId: StoryId) {
      return withPlay.has(storyId)
    }

    /** Replaces the bundled index after an HMR update of the generated modules. */
    async setStoryIndex(next: StoryIndex) {
      index = next
      await this.onStoryIndexChanged()
    }

    // `renderSelection` is not re-entrant. Serialise it so quick taps don't interleave renders.
    async renderSelection(options?: RenderArg) {
      const run = this.renderQueue.then(() => super.renderSelection(options))
      this.renderQueue = run.catch(() => undefined)
      return run
    }

    // The canvas shows story errors, as on web, so core's logs of them stay out of NitroUI's dev
    // error pill (see `storyErrors.ts`). `renderError` logs only its "Error rendering story" line.
    renderException(storyId: StoryId, error: Error) {
      reportStoryError(error, () => super.renderException(storyId, error))
    }

    renderStoryLoadingException(storySpecifier: StorySpecifier, error: Error) {
      reportStoryError(error, () => super.renderStoryLoadingException(storySpecifier, error))
    }

    teardownRender: TeardownRender = async (render, options) => {
      this.storyRenders = this.storyRenders.filter((r) => r !== render)
      if (render !== undefined) await finishRender(render as Partial<StoryRenderInternals>)
      await render?.teardown?.(options)
    }
  }

  preview = new NitroPreview(options.importFn, options.getProjectAnnotations, options.selectionStore, view)
  return preview
}

/** The parts of core's `StoryRender` (not exported) the device changes. */
type StoryRenderInternals = {
  type: string
  story?: { id: string }
  store: {
    hooks: Record<string, { clean: () => void } | undefined>
    cleanupCallbacks: Record<string, (() => unknown)[] | undefined>
  }
  renderOptions: { autoplay: boolean }
  cancelRender: () => void
  render: (options?: { initial?: boolean; forceRemount?: boolean }) => Promise<void>
  teardown: (options?: { viewModeChanged?: boolean }) => Promise<void>
}

/** The latest `render()` of each story render, settled or not. Core never awaits an enqueued re-render. */
const inFlight = new WeakMap<object, Promise<unknown>>()

/**
 * Records every `render()` call of a story render, so its teardown can wait for the latest one. A render
 * the preview has torn down (dropped from `storyRenders`) does not run: core's `remount()` renders again
 * after its own teardown, which here can outlast the selection of another story, and core's `render()`
 * does not check for that (a remount starts a fresh abort controller), so the old story would draw over
 * the new one.
 */
function trackRenders(render: StoryRenderInternals, isLive: () => boolean) {
  const run = render.render.bind(render)
  render.render = (options) => {
    if (!isLive()) return Promise.resolve()
    const result = run(options)
    inFlight.set(render, result.catch(() => {}))
    return result
  }
}

/**
 * Core's teardown gives a render that is still in progress three timer ticks, then reloads the page and
 * waits forever. A render here waits for the canvas to commit it, which can take longer: an arg update
 * renders as a transition in the manager's React root, and a custom manager may not show the canvas
 * for a while. So, in core's order, cancel the render, run the story's cleanup (which may be what
 * releases it), and wait for its `render()` calls to settle before core's teardown runs. Core's teardown
 * then runs the cleanup callbacks registered since, such as those of a `beforeEach` that was pending.
 */
async function finishRender(render: Partial<StoryRenderInternals>) {
  render.cancelRender?.()
  if (render.story !== undefined && render.store !== undefined) await cleanupNow(render.store, render.story.id)
  // A render that settles can start an enqueued re-render, so wait until the latest call has settled.
  for (let pending = inFlight.get(render); pending !== undefined; ) {
    await pending
    const latest = inFlight.get(render)
    pending = latest === pending ? undefined : latest
  }
}

/**
 * Runs a story's cleanup like core's `cleanupStory`, but takes the callbacks out of the store before it
 * awaits them. `cleanupStory` deletes the story's whole entry after awaiting, so a callback that a pending
 * `beforeEach` registers meanwhile would be dropped without running. Taken out first, it lands in a new
 * entry, and core's teardown runs it.
 */
async function cleanupNow(store: StoryRenderInternals['store'], storyId: string) {
  store.hooks[storyId]?.clean()
  const callbacks = store.cleanupCallbacks[storyId]
  delete store.cleanupCallbacks[storyId]
  for (const callback of [...(callbacks ?? [])].reverse()) await callback()
}

/**
 * The warning a render result carries for a story with a play function. It holds for every render of
 * the story (core runs `play` only on a fresh render or a remount, even on web), not only the first.
 */
export const PLAY_FUNCTION_SKIPPED = 'This story has a play function, which does not run on the device: play functions need a DOM. Check the story with args, actions and screenshots instead.'

/** The preview `createPreview` returns. Named, so the published declarations don't spell out the class. */
export type PreviewNitro = PreviewWithSelection<NitroRenderer> & {
  /** Replaces the bundled index after an HMR update of the generated modules. */
  setStoryIndex(next: StoryIndex): Promise<void>
  /** Whether the story was last prepared with a play function, which the device does not run. */
  hasSkippedPlayFunction(storyId: StoryId): boolean
}
