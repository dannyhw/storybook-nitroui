import { Platform } from 'nitro-ui-core'
import { useColorScheme } from 'nitro-ui-renderer'

export const isIOS = Platform.OS === 'ios'

// TODO: NitroUI has no dynamic system colors yet (#895), so the chrome picks colors per scheme:
// UIKit's system colors on iOS and the Material 3 baseline scheme on Android.
const ios = {
  light: {
    background: 0xffffffff,
    groupedBackground: 0xf2f2f7ff,
    cell: 0xffffffff,
    label: 0x000000ff,
    secondaryLabel: 0x3c3c4399,
    tertiaryLabel: 0x3c3c434c,
    separator: 0x3c3c434a,
    fill: 0x7878801f,
    selection: 0x007aff24,
    selectedLabel: 0x007affff,
    tint: 0x007affff,
    error: 0xff3b30ff,
    modified: 0xff9500ff,
  },
  dark: {
    background: 0x000000ff,
    groupedBackground: 0x000000ff,
    cell: 0x1c1c1eff,
    label: 0xffffffff,
    secondaryLabel: 0xebebf599,
    tertiaryLabel: 0xebebf54c,
    separator: 0x54545899,
    fill: 0x7878805c,
    selection: 0x0a84ff3d,
    selectedLabel: 0x0a84ffff,
    tint: 0x0a84ffff,
    error: 0xff453aff,
    modified: 0xff9f0aff,
  },
}

const material = {
  light: {
    background: 0xfef7ffff, // surface
    groupedBackground: 0xfef7ffff,
    cell: 0xf3edf7ff, // surfaceContainer
    label: 0x1d1b20ff, // onSurface
    secondaryLabel: 0x49454fff, // onSurfaceVariant
    tertiaryLabel: 0x79747eff, // outline
    separator: 0xcac4d0ff, // outlineVariant
    fill: 0xe6e0e9ff, // surfaceContainerHighest
    selection: 0xe8def8ff, // secondaryContainer
    selectedLabel: 0x1d192bff, // onSecondaryContainer
    tint: 0x6750a4ff, // primary
    error: 0xb3261eff,
    modified: 0x7d5260ff, // tertiary
  },
  dark: {
    background: 0x141218ff,
    groupedBackground: 0x141218ff,
    cell: 0x211f26ff,
    label: 0xe6e0e9ff,
    secondaryLabel: 0xcac4d0ff,
    tertiaryLabel: 0x938f99ff,
    separator: 0x49454fff,
    fill: 0x36343bff,
    selection: 0x4a4458ff,
    selectedLabel: 0xe8def8ff,
    tint: 0xd0bcffff,
    error: 0xf2b8b5ff,
    modified: 0xefb8c8ff,
  },
}

export type Theme = (typeof ios)['light'] & {
  dark: boolean
  /** Row metrics and shapes: inset grouped cells on iOS, full-width list items on Android. */
  rowHeight: number
  rowRadius: number
  sectionInset: number
}

const themes = {
  iosLight: { ...ios.light, dark: false, rowHeight: 44, rowRadius: 10, sectionInset: 16 },
  iosDark: { ...ios.dark, dark: true, rowHeight: 44, rowRadius: 10, sectionInset: 16 },
  materialLight: { ...material.light, dark: false, rowHeight: 56, rowRadius: 28, sectionInset: 12 },
  materialDark: { ...material.dark, dark: true, rowHeight: 56, rowRadius: 28, sectionInset: 12 },
} satisfies Record<string, Theme>

/** Chrome colors and metrics for the platform and the app's color scheme. Stable per scheme. */
export function useTheme(): Theme {
  const dark = useColorScheme() === 'dark'
  if (isIOS) return dark ? themes.iosDark : themes.iosLight
  return dark ? themes.materialDark : themes.materialLight
}
