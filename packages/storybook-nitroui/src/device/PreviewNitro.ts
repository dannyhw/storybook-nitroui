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

  return new NitroPreview(options.importFn, options.getProjectAnnotations, options.selectionStore, options.view)
}

/** The preview `createPreview` returns. Named, so the published declarations don't spell out the class. */
export type PreviewNitro = PreviewWithSelection<NitroRenderer> & {
  /** Replaces the bundled index after an HMR update of the generated modules. */
  setStoryIndex(next: StoryIndex): Promise<void>
}
