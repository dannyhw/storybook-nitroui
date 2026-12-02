import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/NativeVectorIcon'

/**
 * Draws filled vector paths scaled to fit its frame, centred, keeping the view box's aspect ratio.
 * It takes no touches, so taps reach the view behind it.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridNativeVectorIcon' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridNativeVectorIcon' } })
export declare class NativeVectorIcon extends View {
  public constructor()
  /** `[minX, minY, width, height]`, like SVG's `viewBox`. */
  viewBox: number[]
  /** One path per layer, in the normalized form `normalizeSvgPath` returns: absolute `M`, `L`, `C` and `Z` only. */
  paths: string[]
  /** One 0xRRGGBBAA fill color per layer. */
  colors: number[]
  /** One fill rule per layer: 0 for nonzero, 1 for even-odd. */
  fillRules: number[]
  /** One entry per layer: the index of an earlier layer whose path clips this one, or -1. */
  clips: number[]
}
