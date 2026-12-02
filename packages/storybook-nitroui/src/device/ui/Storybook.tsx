import { type ComponentType } from 'react'
import { getStorybook } from '../runtime.ts'
import { ControlsContext, type ControlRegistry } from './controls.tsx'
import { DefaultManager } from './DefaultManager.tsx'

export type StorybookProps = {
  /** Replaces the manager UI. Build it from the hooks, `StoryCanvas`, `StoryList` and `ArgsPanel`. */
  manager?: ComponentType
  /** Native control widgets by control type; missing types fall back to a text field. */
  controls?: ControlRegistry
}

const noControls: ControlRegistry = {}

/**
 * On-device Storybook. Mount it from a dev-only entry, never from the app entry:
 *
 *     // .storybook/index.tsx
 *     import { registerApp } from 'nitro-ui-renderer'
 *     import { Storybook } from 'storybook-nitroui/device'
 *     registerApp(Storybook)
 */
export function Storybook({ manager: Manager = DefaultManager, controls = noControls }: StorybookProps) {
  getStorybook()
  return (
    <ControlsContext.Provider value={controls}>
      <Manager />
    </ControlsContext.Provider>
  )
}
