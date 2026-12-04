// A consumer of the published declarations, as an app's TypeScript reads them: `bun run check:types`.
import type { Decorator, Meta, Preview, StoryObj, StorybookConfig } from 'storybook-nitroui'
import { Storybook, getStorybook, nativeControls, useArgs, type StorybookRuntime } from 'storybook-nitroui/device'
import { parameters, render } from 'storybook-nitroui/entry-preview'
import { BottomSheet, PreviewContainer, VectorIcon } from 'storybook-nitroui-containers'
import { ContainersDemo } from 'storybook-nitroui-containers/demo'
import { CodeEditor, Slider, Switch, pickFile } from 'storybook-nitroui-controls'
import { ControlsDemo } from 'storybook-nitroui-controls/demo'

export const values = [Storybook, getStorybook, nativeControls, useArgs, parameters, render, BottomSheet, PreviewContainer, VectorIcon, ContainersDemo, CodeEditor, Slider, Switch, pickFile, ControlsDemo]
export type Types = [Decorator, Meta, Preview, StoryObj, StorybookConfig, StorybookRuntime]

// No value export of the runtime entries is typed `any`. (An unresolved import in a declaration, such as a
// builder `virtual:` module, shows up instead as an error in that declaration: this fixture checks them.)
type IsAny<T> = 0 extends 1 & T ? true : false
type AnyExports<M> = { [K in keyof M]: IsAny<M[K]> extends true ? K : never }[keyof M]
type Entries = [
  typeof import('storybook-nitroui/device'),
  typeof import('storybook-nitroui/entry-preview'),
  typeof import('storybook-nitroui-containers'),
  typeof import('storybook-nitroui-containers/demo'),
  typeof import('storybook-nitroui-controls'),
  typeof import('storybook-nitroui-controls/demo'),
]
type NoAny<T extends unknown[]> = { [I in keyof T]: [AnyExports<T[I]>] extends [never] ? true : AnyExports<T[I]> }
// An error here names the `any` exports.
export const noAnyExports: NoAny<Entries> = [true, true, true, true, true, true]
