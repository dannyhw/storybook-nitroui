import type { Channel } from 'storybook/internal/channels'
import {
  CURRENT_STORY_WAS_SET,
  GLOBALS_UPDATED,
  RESET_STORY_ARGS,
  SET_CURRENT_STORY,
  SET_GLOBALS,
  STORY_ARGS_UPDATED,
  STORY_PREPARED,
  STORY_SPECIFIED,
  UPDATE_GLOBALS,
  UPDATE_STORY_ARGS,
} from 'storybook/internal/core-events'
import { combineParameters, inferControls } from 'storybook/internal/preview-api'
import type { Args, ArgTypes, Globals, GlobalTypes, Parameters, StoryId, StoryIndex, StrictArgTypes } from 'storybook/internal/types'
import { Store } from './Store'

/** What the manager knows about a story once the preview has prepared it. */
export type PreparedStoryState = {
  args: Args
  initialArgs: Args
  /** Docgen argTypes from the server merged with the story's own, with controls inferred. */
  argTypes: StrictArgTypes
  parameters: Parameters
}

export type ManagerState = {
  index: StoryIndex
  storyId: StoryId | undefined
  stories: Record<StoryId, PreparedStoryState>
  globals: Globals
  globalTypes: GlobalTypes
}

/**
 * The manager side of the channel, like the web manager's `stories`/`globals` modules but without
 * a router or DOM. It is a pure consumer of core events, so a remote web manager sees the same flow.
 */
export class ManagerStore extends Store<ManagerState> {
  /** Each prepared story's own argTypes, from `STORY_PREPARED`, to merge again when docgen changes. */
  private readonly storyArgTypes = new Map<StoryId, ArgTypes>()

  constructor(
    private readonly channel: Channel,
    index: StoryIndex,
    private docgenArgTypes: Record<string, StrictArgTypes>,
  ) {
    super({ index, storyId: undefined, stories: {}, globals: {}, globalTypes: {} })
    channel.on(STORY_PREPARED, (event: { id: StoryId; args: Args; initialArgs: Args; argTypes: ArgTypes; parameters: Parameters }) => {
      this.storyArgTypes.set(event.id, event.argTypes)
      const argTypes = this.mergeArgTypes(event.id, event.argTypes, event.parameters)
      this.setStory(event.id, { args: event.args, initialArgs: event.initialArgs, argTypes, parameters: event.parameters })
    })
    channel.on(STORY_ARGS_UPDATED, ({ storyId, args }: { storyId: StoryId; args: Args }) => {
      const story = this.get().stories[storyId]
      if (story !== undefined) this.setStory(storyId, { ...story, args })
    })
    // SET_CURRENT_STORY gets CURRENT_STORY_WAS_SET; an initial selection gets STORY_SPECIFIED.
    const selected = ({ storyId }: { storyId: StoryId }) => {
      this.set((state) => (state.storyId === storyId ? state : { ...state, storyId }))
    }
    channel.on(CURRENT_STORY_WAS_SET, selected)
    channel.on(STORY_SPECIFIED, selected)
    channel.on(SET_GLOBALS, ({ globals, globalTypes }: { globals: Globals; globalTypes: GlobalTypes }) => {
      this.set((state) => ({ ...state, globals, globalTypes }))
    })
    channel.on(GLOBALS_UPDATED, ({ globals }: { globals: Globals }) => {
      this.set((state) => ({ ...state, globals }))
    })
  }

  selectStory(storyId: StoryId) {
    this.set((state) => ({ ...state, storyId }))
    this.channel.emit(SET_CURRENT_STORY, { storyId, viewMode: 'story' })
  }

  updateArgs(storyId: StoryId, updatedArgs: Args) {
    this.channel.emit(UPDATE_STORY_ARGS, { storyId, updatedArgs })
  }

  resetArgs(storyId: StoryId, argNames?: string[]) {
    this.channel.emit(RESET_STORY_ARGS, { storyId, argNames })
  }

  updateGlobals(globals: Globals) {
    this.channel.emit(UPDATE_GLOBALS, { globals })
  }

  /** @internal Called after an HMR update of the generated index or argTypes. */
  replaceGenerated({ index, docgenArgTypes }: { index?: StoryIndex; docgenArgTypes?: Record<string, StrictArgTypes> }) {
    if (docgenArgTypes !== undefined) {
      this.docgenArgTypes = docgenArgTypes
      // Stories prepared before the change show the new docgen without being prepared again.
      this.set((state) => ({
        ...state,
        stories: Object.fromEntries(Object.entries(state.stories).map(([storyId, story]) => {
          const custom = this.storyArgTypes.get(storyId)
          return [storyId, custom === undefined ? story : { ...story, argTypes: this.mergeArgTypes(storyId, custom, story.parameters) }]
        })),
      }))
    }
    if (index !== undefined) this.set((state) => ({ ...state, index }))
  }

  /** Docgen's argTypes for a story's component, before the story's own and inferred ones are merged in. */
  docgenArgTypesOf(storyId: StoryId): StrictArgTypes {
    return this.docgenArgTypes[storyId.split('--')[0] ?? storyId] ?? {}
  }

  private setStory(storyId: StoryId, story: PreparedStoryState) {
    this.set((state) => ({ ...state, stories: { ...state.stories, [storyId]: story } }))
  }

  /**
   * Same layering as core's `mergeServiceArgTypes` (docs-tools): docgen first, then the story's
   * argTypes from `STORY_PREPARED` (user annotations plus types inferred from args), then controls.
   */
  private mergeArgTypes(storyId: StoryId, custom: ArgTypes, parameters: Parameters): StrictArgTypes {
    const componentId = storyId.split('--')[0] ?? storyId
    const merged = combineParameters(this.docgenArgTypes[componentId] ?? {}, custom ?? {}) as StrictArgTypes
    return inferControls({ argTypes: merged, parameters: parameters ?? {} } as never) as StrictArgTypes
  }
}
