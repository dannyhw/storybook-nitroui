import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/NativeColorWell'

/**
 * iOS: UIColorWell plus preset swatches. Android: a swatch button that opens our own
 * picker dialog (saturation/value square, hue, alpha, hex, presets) plus preset swatches.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridNativeColorWell' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridNativeColorWell' } })
export declare class NativeColorWell extends View {
  public constructor()
  /** sRGB as 0xRRGGBBAA. */
  color: number
  supportsAlpha: boolean
  /** sRGB as 0xRRGGBBAA. */
  presets: number[]
  enabled: boolean
  setOnValueChange(listener: ((color: number) => void) | undefined): void
}
