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

  // Core runs a story's play function only when the render's `renderOptions.autoplay` is on (web
  // turns it off in embed mode). Its play phase starts with `window?.addEventListener(...)`, which
  // throws "Property 'window' doesn't exist" on Hermes, and `canvas` and `userEvent` need a DOM, so
  // the device turns autoplay off and renders the story, as @storybook/react-native does unless its
  // experimental `playFn` flag is on. The remote reports the skip (`playFunctionSkipped`).
  // TODO: run play functions once NitroUI can query views and simulate input.
  // `prepareForStory` is the last call before core starts the render it just made current.
  const { view } = options
  view.onPrepareForStory = (story) => {
    const render = preview?.currentRender as unknown as StoryRenderInternals | undefined
    if (render?.type === 'story' && render.story === story) {
      render.renderOptions.autoplay = false
      // A play function that destructures `mount` would otherwise be what mounts the story.
      if (story.playFunction !== undefined) story.usesMount = false
    }
  }

  class NitroPreview extends PreviewWithSelection<NitroRenderer> {
    private renderQueue: Promise<void> = Promise.resolve()

    // `initialize()` runs from the constructor, so this must be a method, not a patched property.
    async getStoryIndexFromServer() {
      return index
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

    // Core reloads the page when a render won't tear down. There is no page; the abort is enough.
    teardownRender: TeardownRender = async (render, options) => {
      this.storyRenders = this.storyRenders.filter((r) => r !== render)
      await render?.teardown?.(options)
    }
  }

  preview = new NitroPreview(options.importFn, options.getProjectAnnotations, options.selectionStore, view)
  return preview
}

/** The parts of core's `StoryRender` (not exported) the device changes. */
type StoryRenderInternals = { type: string; story?: unknown; renderOptions: { autoplay: boolean } }

/** The warning a render result carries when the device skipped the story's play function. */
export const PLAY_FUNCTION_SKIPPED = 'Skipped the play function: play functions need a DOM and do not run on the device. Check the story with args, actions and screenshots instead.'

/** Whether the device rendered this story without running its play function. */
export function playFunctionSkipped(preview: PreviewNitro, storyId: StoryId) {
  const story = (preview as unknown as { currentRender?: { story?: { id: string; playFunction?: unknown } } }).currentRender?.story
  return story?.id === storyId && story.playFunction !== undefined
}

/** The preview `createPreview` returns. Named, so the published declarations don't spell out the class. */
export type PreviewNitro = PreviewWithSelection<NitroRenderer> & {
  /** Replaces the bundled index after an HMR update of the generated modules. */
  setStoryIndex(next: StoryIndex): Promise<void>
}
