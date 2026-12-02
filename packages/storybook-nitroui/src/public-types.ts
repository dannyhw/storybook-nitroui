// Adapted from @storybook/react 11.0.1 `public-types.ts`, retargeted at NitroRenderer.
import type { ComponentProps, ComponentType } from 'react'
import type {
  AnnotatedStoryFn,
  Args,
  ArgsFromMeta,
  ArgsStoryFn,
  ComponentAnnotations,
  DecoratorFunction,
  LoaderFunction,
  ProjectAnnotations,
  StoryAnnotations,
  StrictArgs,
} from 'storybook/internal/types'
import type { NitroRenderer } from './renderer/types.ts'

export type { Args, ArgTypes, Parameters, StrictArgs } from 'storybook/internal/types'

type Simplify<T> = { [K in keyof T]: T[K] } & {}
type SetOptional<T, K extends keyof T> = Simplify<Omit<T, K> & Partial<Pick<T, K>>>

export type Meta<TCmpOrArgs = Args> = [TCmpOrArgs] extends [ComponentType<any>]
  ? ComponentAnnotations<NitroRenderer, ComponentProps<TCmpOrArgs>>
  : ComponentAnnotations<NitroRenderer, TCmpOrArgs>

export type StoryFn<TCmpOrArgs = Args> = [TCmpOrArgs] extends [ComponentType<any>]
  ? AnnotatedStoryFn<NitroRenderer, ComponentProps<TCmpOrArgs>>
  : AnnotatedStoryFn<NitroRenderer, TCmpOrArgs>

export type StoryObj<TMetaOrCmpOrArgs = Args> = [TMetaOrCmpOrArgs] extends [
  { render?: ArgsStoryFn<NitroRenderer, any>; component?: infer Component; args?: infer DefaultArgs },
]
  ? Simplify<(Component extends ComponentType<any> ? ComponentProps<Component> : unknown) & ArgsFromMeta<NitroRenderer, TMetaOrCmpOrArgs>> extends infer TArgs
    ? StoryAnnotations<NitroRenderer, TArgs, SetOptional<TArgs, keyof TArgs & keyof DefaultArgs>>
    : never
  : TMetaOrCmpOrArgs extends ComponentType<any>
    ? StoryAnnotations<NitroRenderer, ComponentProps<TMetaOrCmpOrArgs>>
    : StoryAnnotations<NitroRenderer, TMetaOrCmpOrArgs>

export type Decorator<TArgs = StrictArgs> = DecoratorFunction<NitroRenderer, TArgs>
export type Loader<TArgs = StrictArgs> = LoaderFunction<NitroRenderer, TArgs>
export type Preview = ProjectAnnotations<NitroRenderer>
