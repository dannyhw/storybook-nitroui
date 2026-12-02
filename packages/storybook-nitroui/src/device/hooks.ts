import { useCallback, useMemo } from 'react'
import type { Args, Globals, GlobalTypes, StoryId, StoryIndex, StrictArgTypes } from 'storybook/internal/types'
import type { ManagerState, PreparedStoryState } from './ManagerStore.ts'
import type { CanvasStatus } from './NitroView.ts'
import { getStorybook } from './runtime.ts'
import { useStore } from './Store.ts'

// Manager hooks with the same shapes as `storybook/manager-api`, so manager UI and future addon
// panels port easily. Each hook subscribes to one slice, so a panel re-renders only when it changes.

/** Subscribes to a slice of the manager state. */
export function useStorybookState<S>(selector: (state: ManagerState) => S): S {
  return useStore(getStorybook().manager, selector)
}

export function useStoryIndex(): StoryIndex {
  return useStorybookState((state) => state.index)
}

export function useSelectedStoryId(): StoryId | undefined {
  return useStorybookState((state) => state.storyId)
}

/** The selected story as prepared by the preview, or undefined until `STORY_PREPARED`. */
export function useCurrentStory(): PreparedStoryState | undefined {
  return useStorybookState((state) => (state.storyId === undefined ? undefined : state.stories[state.storyId]))
}

/** Commands for the manager. They emit core channel events (SET_CURRENT_STORY, UPDATE_STORY_ARGS, ...). */
export function useStorybookApi() {
  const { manager, channel } = getStorybook()
  return useMemo(() => ({
    selectStory: (storyId: StoryId) => manager.selectStory(storyId),
    updateArgs: (storyId: StoryId, args: Args) => manager.updateArgs(storyId, args),
    resetArgs: (storyId: StoryId, argNames?: string[]) => manager.resetArgs(storyId, argNames),
    updateGlobals: (globals: Globals) => manager.updateGlobals(globals),
    channel,
  }), [manager, channel])
}

const emptyArgs: Args = {}
const emptyArgTypes: StrictArgTypes = {}

/** `[args, updateArgs, resetArgs, initialArgs]` for the selected story, as manager-api's `useArgs`. */
export function useArgs(): [Args, (args: Args) => void, (argNames?: string[]) => void, Args] {
  const storyId = useSelectedStoryId()
  const args = useStorybookState((state) => (storyId === undefined ? emptyArgs : state.stories[storyId]?.args ?? emptyArgs))
  const initialArgs = useStorybookState((state) => (storyId === undefined ? emptyArgs : state.stories[storyId]?.initialArgs ?? emptyArgs))
  const api = useStorybookApi()
  const update = useCallback((next: Args) => {
    if (storyId !== undefined) api.updateArgs(storyId, next)
  }, [api, storyId])
  const reset = useCallback((argNames?: string[]) => {
    if (storyId !== undefined) api.resetArgs(storyId, argNames)
  }, [api, storyId])
  return [args, update, reset, initialArgs]
}

/** Merged argTypes (server docgen + story annotations + inferred controls) for the selected story. */
export function useArgTypes(): StrictArgTypes {
  return useStorybookState((state) => (state.storyId === undefined ? emptyArgTypes : state.stories[state.storyId]?.argTypes ?? emptyArgTypes))
}

export function useGlobals(): [Globals, (globals: Globals) => void] {
  const globals = useStorybookState((state) => state.globals)
  const api = useStorybookApi()
  return [globals, api.updateGlobals]
}

export function useGlobalTypes(): GlobalTypes {
  return useStorybookState((state) => state.globalTypes)
}

/** A parameter of the selected story, as manager-api's `useParameter`. */
export function useParameter<T>(key: string, defaultValue?: T): T | undefined {
  const value = useStorybookState((state) => (state.storyId === undefined ? undefined : state.stories[state.storyId]?.parameters?.[key]))
  return (value as T | undefined) ?? defaultValue
}

/** What the canvas shows: idle, preparing, the story, or an error. */
export function useCanvasStatus(): CanvasStatus {
  return useStore(getStorybook().view.status, (status) => status)
}
