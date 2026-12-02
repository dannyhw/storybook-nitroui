import { useMemo, type ComponentType } from 'react'
import { STORY_ARGS_UPDATED } from 'storybook/internal/core-events'
import { getStorybook } from '../runtime.ts'
import { installActions } from './actions/actionsStore.ts'
import { ControlsContext, type ControlRegistry } from './controls.tsx'
import { nativeControls } from './controls/nativeControls.tsx'
import { DefaultManager } from './DefaultManager.tsx'
import { installStoryGlobals } from './globals/GlobalsPanel.tsx'
import { logRenderCountDelta } from './perf.ts'
import { installSession } from './session.ts'

export type StorybookProps = {
  /** Replaces the manager UI. Build it from the hooks, `StoryCanvas`, `StoryTree` and `ArgsPanel`. */
  manager?: ComponentType
  /** Control widgets by control type, merged over the native defaults (`nativeControls`). */
  controls?: ControlRegistry
  /** Restore the last story, its args and the globals at launch, and save them. Defaults to true. */
  persist?: boolean
}

declare const __DEV__: boolean | undefined

let started = false
function start(persist: boolean) {
  if (started) return
  started = true
  // The session must be installed before the runtime exists: it supplies the startup selection.
  if (persist) installSession()
  const { channel } = getStorybook()
  installActions()
  installStoryGlobals()
  if (typeof __DEV__ === 'undefined' || __DEV__) {
    // Dev check that arg edits re-render only the edited row and the story root.
    let timer: ReturnType<typeof setTimeout> | undefined
    let updates = 0
    channel.on(STORY_ARGS_UPDATED, () => {
      updates++
      if (timer !== undefined) clearTimeout(timer)
      timer = setTimeout(() => {
        logRenderCountDelta(`${updates} arg update${updates === 1 ? '' : 's'}`)
        updates = 0
        timer = undefined
      }, 600)
    })
  }
}

/**
 * On-device Storybook. Mount it from a dev-only entry, never from the app entry:
 *
 *     // .storybook/index.tsx
 *     import { registerApp } from 'nitro-ui-renderer'
 *     import { Storybook } from 'storybook-nitroui/device'
 *     registerApp(Storybook)
 */
export function Storybook({ manager: Manager = DefaultManager, controls, persist = true }: StorybookProps) {
  start(persist)
  const registry = useMemo(() => (controls === undefined ? nativeControls : { ...nativeControls, ...controls }), [controls])
  return (
    <ControlsContext.Provider value={registry}>
      <Manager />
    </ControlsContext.Provider>
  )
}
