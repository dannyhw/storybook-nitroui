import { createContext, useContext } from 'react'
import { useColorScheme } from 'nitro-ui-renderer'

/** Text size names, matching iOS content size categories from extra small to the largest accessibility size. */
export type ContentSizeCategory = 'xs' | 's' | 'm' | 'l' | 'xl' | 'xxl' | 'xxxl' | 'ax1' | 'ax2' | 'ax3' | 'ax4' | 'ax5'

/** The environment a {@link PreviewContainer} applies to its subtree, with every value resolved. */
export interface PreviewEnvironment {
  colorScheme: 'light' | 'dark'
  layoutDirection: 'ltr' | 'rtl'
  contentSizeCategory: ContentSizeCategory
  /** The multiplier for font sizes at {@linkcode contentSizeCategory}, relative to `'l'` (iOS body text: 17pt). */
  fontScale: number
  /** A BCP 47 language tag. */
  locale: string
}

// iOS body text point sizes per category, divided by the 17pt default.
const fontScales: Record<ContentSizeCategory, number> = {
  xs: 14 / 17,
  s: 15 / 17,
  m: 16 / 17,
  l: 1,
  xl: 19 / 17,
  xxl: 21 / 17,
  xxxl: 23 / 17,
  ax1: 28 / 17,
  ax2: 33 / 17,
  ax3: 40 / 17,
  ax4: 47 / 17,
  ax5: 53 / 17,
}

/** The font scale for a content size category, relative to the default `'l'`. */
export function fontScaleFor(category: ContentSizeCategory): number {
  return fontScales[category]
}

export const PreviewEnvironmentContext = createContext<PreviewEnvironment | undefined>(undefined)

let defaultLocale: string | undefined
function systemLocale(): string {
  defaultLocale ??= new Intl.DateTimeFormat().resolvedOptions().locale
  return defaultLocale
}

/**
 * The environment of the nearest {@link PreviewContainer}, or the app's own outside one. NitroUI's `Text` and
 * `View` colors are fixed values that ignore native trait overrides, so read the color scheme, layout direction
 * and font scale from here to style NitroUI content for the previewed environment.
 */
export function usePreviewEnvironment(): PreviewEnvironment {
  const environment = useContext(PreviewEnvironmentContext)
  const appColorScheme = useColorScheme()
  if (environment !== undefined) return environment
  return { colorScheme: appColorScheme, layoutDirection: 'ltr', contentSizeCategory: 'l', fontScale: 1, locale: systemLocale() }
}

export { systemLocale as getSystemLocale }
