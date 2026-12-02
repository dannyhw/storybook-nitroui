import { useMemo } from 'react'
import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import { NativeColorWell } from '../specs/NativeColorWell.nitro'
import { formatHexColor, parseHexColor } from '../utils/hexColor'
import { useNativeControl } from '../utils/useNativeControl'

type ColorWellHostProps = Omit<SharedViewProps, 'children'> & {
  color: number
  supportsAlpha: boolean
  presets: number[]
  enabled: boolean
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    StorybookColorWell: { view: NativeColorWell; props: ColorWellHostProps }
  }
}

const ColorWellHost = registerView('StorybookColorWell', () => new NativeColorWell(), {
  ...viewPropsSetters,
  color: (view, color) => { view.color = color },
  supportsAlpha: (view, supportsAlpha) => { view.supportsAlpha = supportsAlpha },
  presets: (view, presets) => { view.presets = presets },
  enabled: (view, enabled) => { view.enabled = enabled },
})

export interface ColorWellProps extends Omit<SharedViewProps, 'children'> {
  /** `#rrggbb` or `#rrggbbaa` (`#rgb` and `#rgba` are accepted too). Invalid values show black. */
  value: string
  /** Lets the picker edit opacity. Defaults to false, which makes picked colors opaque. */
  supportsAlpha?: boolean
  /** Swatches shown next to the well and, on Android, in the picker dialog. */
  presets?: string[]
  /**
   * Receives `#rrggbb` when the picked color is opaque and the current value has no alpha digits,
   * otherwise `#rrggbbaa`.
   */
  onValueChange?: (value: string) => void
  disabled?: boolean
}

/**
 * iOS: UIColorWell (opens the system color picker with grid, spectrum, sliders, hex and eyedropper)
 * followed by preset swatches. Android: a swatch that opens our own Material picker dialog
 * (saturation and brightness square, hue and alpha sliders, hex field, presets), followed by preset
 * swatches. Sizes itself; swatches wrap to the width it is given.
 */
export function ColorWell(props: ColorWellProps) {
  const { value, supportsAlpha = false, presets, onValueChange, disabled = false, ...viewProps } = props
  const color = parseHexColor(value) ?? 0x000000ff
  const presetsKey = presets?.join(',') ?? ''
  const presetColors = useMemo(
    () => (presetsKey === '' ? [] : presetsKey.split(',').map((preset) => parseHexColor(preset)).filter((preset) => preset !== undefined)),
    [presetsKey],
  )
  const [ref, shown] = useNativeControl<NativeColorWell, number, number>({
    value: color,
    read: (view) => view.color,
    write: (view, next) => { view.color = next },
    subscribe: (view, report) => {
      view.setOnValueChange(report)
      return () => view.setOnValueChange(undefined)
    },
    onChange: (next) => {
      const keepsAlphaDigits = value.replace('#', '').length === 8 || value.replace('#', '').length === 4
      onValueChange?.(formatHexColor(next, keepsAlphaDigits))
    },
  })
  return (
    <ColorWellHost
      {...viewProps}
      ref={ref}
      color={shown}
      supportsAlpha={supportsAlpha}
      presets={presetColors}
      enabled={!disabled}
    />
  )
}

