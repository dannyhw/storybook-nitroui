import { useColorScheme } from 'nitro-ui-renderer'

// TODO: NitroUI has no dynamic system colors yet (#895), so the chrome picks colors per scheme.
export function useTheme() {
  const dark = useColorScheme() === 'dark'
  return {
    background: dark ? 0x000000ff : 0xffffffff,
    groupedBackground: dark ? 0x1c1c1eff : 0xf2f2f7ff,
    label: dark ? 0xffffffff : 0x000000ff,
    secondaryLabel: dark ? 0xebebf599 : 0x3c3c4399,
    separator: dark ? 0x54545899 : 0x3c3c434a,
    tint: 0x007affff,
    error: 0xff3b30ff,
  }
}
