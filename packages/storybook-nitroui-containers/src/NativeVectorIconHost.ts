import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import { NativeVectorIcon } from './specs/NativeVectorIcon.nitro'

export interface NativeVectorIconHostProps extends Omit<SharedViewProps, 'children'> {
  viewBox: number[]
  paths: string[]
  colors: number[]
  fillRules: number[]
  clips: number[]
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    StorybookVectorIcon: { view: NativeVectorIcon; props: NativeVectorIconHostProps }
  }
}

export const NativeVectorIconHost = registerView('StorybookVectorIcon', () => new NativeVectorIcon(), {
  ...viewPropsSetters,
  viewBox: (view, viewBox) => { view.viewBox = viewBox ?? [0, 0, 24, 24] },
  paths: (view, paths) => { view.paths = paths ?? [] },
  colors: (view, colors) => { view.colors = colors ?? [] },
  fillRules: (view, fillRules) => { view.fillRules = fillRules ?? [] },
  clips: (view, clips) => { view.clips = clips ?? [] },
})
