import type { SelectionStore } from 'storybook/internal/preview-api'
import type { Args, Globals, StoryId } from 'storybook/internal/types'

type Selection = NonNullable<SelectionStore['selection']>

/** Selection kept in memory instead of the URL. */
export class MemorySelectionStore implements SelectionStore {
  selection?: Selection
  selectionSpecifier: SelectionStore['selectionSpecifier']

  /**
   * `args` and `globals` are applied like web Storybook's URL args and globals. Without a story, the
   * first story in the index opens, as web Storybook does when the URL names none.
   */
  constructor(initial?: { storyId: StoryId; args?: Args; globals?: Globals }) {
    this.selectionSpecifier = initial === undefined
      ? { storySpecifier: '*', viewMode: 'story' }
      : { storySpecifier: initial.storyId, viewMode: 'story', args: initial.args, globals: initial.globals }
  }

  setSelection(selection: Selection) {
    this.selection = selection
  }

  setQueryParams() {}
}
