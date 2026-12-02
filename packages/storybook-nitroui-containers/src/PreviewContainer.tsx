import { useContext, useMemo, type ReactNode } from 'react'
import { useColorScheme, View, type SharedViewProps } from 'nitro-ui-renderer'
import { NativePreviewContainerHost } from './NativePreviewContainerHost'
import {
  fontScaleFor,
  getSystemLocale,
  PreviewEnvironmentContext,
  type ContentSizeCategory,
  type PreviewEnvironment,
} from './PreviewEnvironment'

/** Props for a {@link PreviewContainer}. */
export interface PreviewContainerProps {
  /** Forces light or dark appearance on the subtree. Unset inherits it. */
  colorScheme?: 'light' | 'dark'
  /** Forces a layout direction on the subtree. Unset inherits it. */
  layoutDirection?: 'ltr' | 'rtl'
  /** Forces a text size on the subtree. Unset inherits it. */
  contentSizeCategory?: ContentSizeCategory
  /** A BCP 47 language tag for the subtree. Unset inherits it. */
  locale?: string
  /** A fixed viewport width in points. The viewport is centred in the container and clipped. Unset fills it. */
  width?: number
  /** A fixed viewport height in points. Unset fills the container. */
  height?: number
  /** Layout of the container itself. Defaults to filling the remaining space of its parent. */
  layout?: SharedViewProps['layout']
  /** Style of the container itself, such as the canvas background. */
  style?: SharedViewProps['style']
  /** Style of the fixed viewport, such as its background or border. */
  viewportStyle?: SharedViewProps['style']
  children?: ReactNode
}

/**
 * Overrides the environment for its subtree only, like Xcode Previews variants and Compose `@Preview`.
 * Native views inside it get the overrides through UIKit traits (iOS) or the view tree (Android); NitroUI
 * content reads them through {@link usePreviewEnvironment}. See the README for which overrides each platform honours.
 */
export function PreviewContainer({
  colorScheme,
  layoutDirection,
  contentSizeCategory,
  locale,
  width,
  height,
  layout,
  style,
  viewportStyle,
  children,
}: PreviewContainerProps) {
  const parent = useContext(PreviewEnvironmentContext)
  const appColorScheme = useColorScheme()
  const environment = useMemo<PreviewEnvironment>(() => {
    const category = contentSizeCategory ?? parent?.contentSizeCategory ?? 'l'
    return {
      colorScheme: colorScheme ?? parent?.colorScheme ?? appColorScheme,
      layoutDirection: layoutDirection ?? parent?.layoutDirection ?? 'ltr',
      contentSizeCategory: category,
      fontScale: fontScaleFor(category),
      locale: locale ?? parent?.locale ?? getSystemLocale(),
    }
  }, [colorScheme, layoutDirection, contentSizeCategory, locale, parent, appColorScheme])

  const hasViewport = width !== undefined || height !== undefined
  return (
    <PreviewEnvironmentContext.Provider value={environment}>
      <NativePreviewContainerHost
        colorScheme={colorScheme ?? 'system'}
        layoutDirection={layoutDirection ?? 'inherit'}
        contentSizeCategory={contentSizeCategory}
        fontScale={contentSizeCategory === undefined ? undefined : fontScaleFor(contentSizeCategory)}
        locale={locale}
        layout={{
          flexGrow: 1,
          alignSelf: 'stretch',
          overflow: 'hidden',
          ...(hasViewport ? { alignItems: 'center', justifyContent: 'center' } : null),
          ...layout,
        }}
        style={style}
      >
        {hasViewport ? (
          <View
            layout={{ width: width ?? '100%', height: height ?? '100%', flexShrink: 0, overflow: 'hidden' }}
            style={viewportStyle}
          >
            {children}
          </View>
        ) : (
          children
        )}
      </NativePreviewContainerHost>
    </PreviewEnvironmentContext.Provider>
  )
}
