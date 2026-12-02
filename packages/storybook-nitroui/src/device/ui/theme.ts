import { Platform } from 'nitro-ui-core'
import { useColorScheme } from 'nitro-ui-renderer'

export const isIOS = Platform.OS === 'ios'

// Web Storybook's manager themes, from `storybook/theming` (`theming/base.ts`, `themes/light.ts`,
// `themes/dark.ts` and the `convert()` that builds `theme.color` and `theme.background`), as
// 0xRRGGBBAA numbers. Alpha colors such as `hsl(212 50% 30% / 0.15)` are converted by hand.
// TODO: NitroUI has no dynamic system colors yet (#895), so the chrome picks a theme from
// `useColorScheme` and re-renders on appearance changes.

/** `theming/base.ts` `color`, the palette both themes share. */
const palette = {
  primary: 0xff4785ff, // coral
  ultraviolet: 0x2a0481ff,
  orange: 0xfc521fff,
  gold: 0xffae00ff,
  green: 0x66bf3cff,
  seafoam: 0x37d5d3ff,
  purple: 0x6f2cacff,
  lightest: 0xffffffff,
  lighter: 0xf6f9fcff,
  light: 0xeef2f6ff,
  mediumlight: 0xecf2f9ff,
  medium: 0xd9e5f2ff,
  mediumdark: 0x737f8cff,
  dark: 0x5c6570ff,
  darker: 0x454c54ff,
  darkest: 0x2e3338ff,
  positive: 0x66bf3cff,
  warning: 0xe69d00ff,
  negative: 0xff4400ff,
  negativeText: 0xc23400ff,
}

const light = {
  base: 'light' as 'light' | 'dark',
  secondary: 0x006debff, // colorSecondary (ocean)
  appBg: 0xf6f9fcff,
  appContentBg: 0xffffffff,
  appHoverBg: 0xdbecffff,
  appBorderColor: 0x334b6626, // color.border, hsl(212 50% 30% / 0.15)
  textColor: palette.darkest,
  textMutedColor: palette.dark,
  textInverseColor: palette.lightest,
  barTextColor: palette.dark,
  barHoverColor: 0x005cc7ff,
  barSelectedColor: 0x0063d6ff,
  barBg: palette.lightest,
  buttonBg: 0xf6f9fcff,
  buttonBorder: palette.medium,
  inputBg: palette.lightest,
  inputBorder: 0x334b6626,
  inputTextColor: palette.darkest,
  // Sidebar (`TypeIcon.tsx`, `TreeNode.tsx`).
  groupIcon: palette.ultraviolet,
  docsIcon: 0xff8300ff,
  treeSelectedBg: 0x006debff, // color.secondary
  // ArgsTable section rows: transparentize(0.4, defaultText).
  sectionLabel: 0x2e333899,
  negativeText: 0xc23400ff,
}

const dark: typeof light = {
  base: 'dark',
  secondary: 0x479dffff,
  appBg: 0x1b1c1dff,
  appContentBg: 0x222325ff,
  appHoverBg: 0x233952ff,
  appBorderColor: 0xffffff1a, // hsl(0 0% 100% / 0.1)
  textColor: 0xc9cccfff,
  textMutedColor: 0x95999dff,
  textInverseColor: 0x1b1c1dff,
  barTextColor: 0x95999dff,
  barHoverColor: 0x70b3ffff,
  barSelectedColor: 0x479dffff,
  barBg: 0x222325ff,
  buttonBg: 0x1b1c1dff,
  buttonBorder: 0xffffff1a,
  inputBg: 0x1b1c1dff,
  inputBorder: 0xffffff1a,
  inputTextColor: 0xc9cccfff,
  groupIcon: palette.primary,
  docsIcon: palette.gold,
  treeSelectedBg: 0x006eeaff, // darken(0.18, color.secondary)
  sectionLabel: 0xc9cccf66, // transparentize(0.6, defaultText)
  negativeText: 0xff6933ff,
}

function build(web: typeof light) {
  const isDark = web.base === 'dark'
  return {
    ...web,
    dark: isDark,
    color: palette,
    // Names the panels used before the web theme; they map onto web tokens.
    background: web.appContentBg,
    groupedBackground: web.appBg,
    cell: web.appContentBg,
    label: web.textColor,
    secondaryLabel: web.textMutedColor,
    tertiaryLabel: isDark ? 0x95999d99 : 0x5c657099,
    separator: web.appBorderColor,
    fill: web.inputBg,
    selection: web.appHoverBg,
    selectedLabel: web.barSelectedColor,
    tint: web.secondary,
    error: isDark ? 0xff6933ff : palette.negative,
    modified: palette.gold,
    /** Tree rows: web's 28 px, raised for touch. */
    rowHeight: 34,
    rowRadius: 4,
    sectionInset: 0,
    /** `appBorderRadius`. */
    radius: 4,
  }
}

export type Theme = ReturnType<typeof build>

const themes = { light: build(light), dark: build(dark) }

/** Web Storybook's light or dark manager theme, following the system appearance. Stable per scheme. */
export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? themes.dark : themes.light
}
