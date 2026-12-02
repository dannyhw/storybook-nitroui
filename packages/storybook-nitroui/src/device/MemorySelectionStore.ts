import type { SelectionStore } from 'storybook/internal/preview-api'

type Selection = NonNullable<SelectionStore['selection']>

/** Selection kept in memory instead of the URL. */
export class MemorySelectionStore implements SelectionStore {
  selection?: Selection
  selectionSpecifier: SelectionStore['selectionSpecifier']

  constructor(initialStoryId?: string) {
    this.selectionSpecifier = initialStoryId === undefined ? null : { storySpecifier: initialStoryId, viewMode: 'story' }
  }

  setSelection(selection: Selection) {
    this.selection = selection
  }

  setQueryParams() {}
}
