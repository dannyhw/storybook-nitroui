import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import { NativePreviewContainer } from './specs/NativePreviewContainer.nitro'
import type { PreviewColorScheme } from './specs/PreviewColorScheme'
import type { PreviewLayoutDirection } from './specs/PreviewLayoutDirection'

export interface NativePreviewContainerHostProps extends SharedViewProps {
  colorScheme: PreviewColorScheme
  layoutDirection: PreviewLayoutDirection
  contentSizeCategory: string | undefined
  fontScale: number | undefined
  locale: string | undefined
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    StorybookPreviewContainer: { view: NativePreviewContainer; props: NativePreviewContainerHostProps }
  }
}

export const NativePreviewContainerHost = registerView('StorybookPreviewContainer', () => new NativePreviewContainer(), {
  ...viewPropsSetters,
  colorScheme: (view, scheme) => { view.colorScheme = scheme ?? 'system' },
  layoutDirection: (view, direction) => { view.layoutDirection = direction ?? 'inherit' },
  contentSizeCategory: (view, category) => { view.contentSizeCategory = category },
  fontScale: (view, scale) => { view.fontScale = scale },
  locale: (view, locale) => { view.locale = locale },
})
