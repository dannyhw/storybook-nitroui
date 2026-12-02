import type { SelectionStore } from 'storybook/internal/preview-api'
import type { Args, Globals, StoryId } from 'storybook/internal/types'

type Selection = NonNullable<SelectionStore['selection']>

/** Selection kept in memory instead of the URL. */
export class MemorySelectionStore implements SelectionStore {
  selection?: Selection
  selectionSpecifier: SelectionStore['selectionSpecifier']

  /** `args` and `globals` are applied like web Storybook's URL args and globals. */
  constructor(initial?: { storyId: StoryId; args?: Args; globals?: Globals }) {
    this.selectionSpecifier = initial === undefined
      ? null
      : { storySpecifier: initial.storyId, viewMode: 'story', args: initial.args, globals: initial.globals }
  }

  setSelection(selection: Selection) {
    this.selection = selection
  }

  setQueryParams() {}
}
