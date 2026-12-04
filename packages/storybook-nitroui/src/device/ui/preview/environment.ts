import type { ContentSizeCategory } from 'storybook-nitroui-containers'
import type { Globals, Parameters } from 'storybook/internal/types'

/**
 * Built-in globals for the story's environment, applied natively by `PreviewContainer` around the
 * story. Keys match the container's props; `backgrounds` and `viewport` use the shapes of web
 * Storybook's backgrounds and viewport addons, so their parameters port unchanged.
 */
export const environmentGlobals = {
  colorScheme: undefined as 'light' | 'dark' | undefined,
  layoutDirection: undefined as 'ltr' | 'rtl' | undefined,
  contentSizeCategory: undefined as ContentSizeCategory | undefined,
  locale: undefined as string | undefined,
  backgrounds: { value: undefined as string | undefined, grid: false },
  viewport: { value: undefined as string | undefined, isRotated: false },
}

export type EnvironmentGlobalName = keyof typeof environmentGlobals
export const environmentGlobalNames = Object.keys(environmentGlobals) as EnvironmentGlobalName[]

export const contentSizeCategories: { value: ContentSizeCategory; title: string }[] = [
  { value: 'xs', title: 'Extra small' },
  { value: 's', title: 'Small' },
  { value: 'm', title: 'Medium' },
  { value: 'l', title: 'Default' },
  { value: 'xl', title: 'Large' },
  { value: 'xxl', title: 'Extra large' },
  { value: 'xxxl', title: 'Extra extra large' },
  { value: 'ax1', title: 'Accessibility 1' },
  { value: 'ax2', title: 'Accessibility 2' },
  { value: 'ax3', title: 'Accessibility 3' },
  { value: 'ax4', title: 'Accessibility 4' },
  { value: 'ax5', title: 'Accessibility 5' },
]

export const locales: { value: string; title: string }[] = [
  { value: 'en-US', title: 'English (US)' },
  { value: 'en-GB', title: 'English (UK)' },
  { value: 'de-DE', title: 'German' },
  { value: 'fr-FR', title: 'French' },
  { value: 'es-ES', title: 'Spanish' },
  { value: 'ja-JP', title: 'Japanese' },
  { value: 'zh-Hans', title: 'Chinese (Simplified)' },
  { value: 'ar-EG', title: 'Arabic' },
  { value: 'he-IL', title: 'Hebrew' },
  { value: 'hi-IN', title: 'Hindi' },
]

/** One entry of `parameters.backgrounds.options` (web backgrounds addon, Storybook 9+). */
export type BackgroundOption = { name: string; value: string }
/** One entry of `parameters.viewport.options` (web viewport addon, Storybook 9+). */
export type ViewportOption = { name: string; styles: { width: string | number; height: string | number }; type?: string }

/** The web addon's defaults. */
export const defaultBackgrounds: Record<string, BackgroundOption> = {
  light: { name: 'Light', value: '#F8F8F8' },
  dark: { name: 'Dark', value: '#333333' },
}

/** Common logical sizes, in points (dp on Android). */
export const defaultViewports: Record<string, ViewportOption> = {
  small: { name: 'Small phone', styles: { width: 320, height: 568 }, type: 'mobile' },
  iphoneSE: { name: 'iPhone SE', styles: { width: 375, height: 667 }, type: 'mobile' },
  iphone17: { name: 'iPhone 17', styles: { width: 402, height: 874 }, type: 'mobile' },
  iphone17ProMax: { name: 'iPhone 17 Pro Max', styles: { width: 440, height: 956 }, type: 'mobile' },
  pixel9: { name: 'Pixel 9', styles: { width: 412, height: 923 }, type: 'mobile' },
  compactSplit: { name: 'iPad split, narrow', styles: { width: 320, height: 1000 }, type: 'tablet' },
  ipadMini: { name: 'iPad mini', styles: { width: 744, height: 1133 }, type: 'tablet' },
}

export function backgroundOptions(parameters: Parameters | undefined): Record<string, BackgroundOption> {
  return (parameters?.backgrounds as { options?: Record<string, BackgroundOption> } | undefined)?.options ?? defaultBackgrounds
}

export function viewportOptions(parameters: Parameters | undefined): Record<string, ViewportOption> {
  return (parameters?.viewport as { options?: Record<string, ViewportOption> } | undefined)?.options ?? defaultViewports
}

function points(value: string | number): number | undefined {
  if (typeof value === 'number') return value
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) && !value.endsWith('%') ? parsed : undefined
}

/** `value` when it is one of `values`, else undefined. */
function oneOf<T>(value: unknown, values: readonly T[]): T | undefined {
  return values.includes(value as T) ? value as T : undefined
}

/** `value` when it is a locale `Intl` accepts (`Intl.DateTimeFormat` throws on others). */
export function validLocale(value: unknown): string | undefined {
  if (typeof value !== 'string' || value === '') return undefined
  try {
    if (typeof Intl.getCanonicalLocales === 'function') Intl.getCanonicalLocales(value)
    else new Intl.DateTimeFormat(value)
    return value
  } catch {
    return undefined
  }
}

/** The resolved environment for a story, from its globals and parameters. */
export function resolveEnvironment(globals: Globals, parameters: Parameters | undefined) {
  const background = globals.backgrounds as { value?: string } | undefined
  const backgroundsDisabled = (parameters?.backgrounds as { disable?: boolean } | undefined)?.disable === true
  const viewport = globals.viewport as { value?: string; isRotated?: boolean } | undefined
  const viewportsDisabled = (parameters?.viewport as { disable?: boolean } | undefined)?.disable === true
  const viewportOption = viewport?.value === undefined || viewportsDisabled ? undefined : viewportOptions(parameters)[viewport.value]
  let width = viewportOption === undefined ? undefined : points(viewportOption.styles.width)
  let height = viewportOption === undefined ? undefined : points(viewportOption.styles.height)
  if (viewport?.isRotated === true) [width, height] = [height, width]
  // The native container throws on a value outside its enums, and globals are saved across launches, so
  // one bad value (from an older version, the HTTP API or `initialGlobals`) would break every story. A
  // locale `Intl` rejects would break every story that formats with it.
  return {
    colorScheme: oneOf(globals.colorScheme, ['light', 'dark'] as const),
    layoutDirection: oneOf(globals.layoutDirection, ['ltr', 'rtl'] as const),
    contentSizeCategory: oneOf(globals.contentSizeCategory, contentSizeCategories.map((category) => category.value)),
    locale: validLocale(globals.locale),
    background: background?.value === undefined || backgroundsDisabled ? undefined : backgroundOptions(parameters)[background.value]?.value,
    width,
    height,
  }
}
