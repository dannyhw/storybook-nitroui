import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'
import type { PreviewColorScheme } from './PreviewColorScheme'
import type { PreviewLayoutDirection } from './PreviewLayoutDirection'

export * from '#nitro/NativePreviewContainer'

/** A container that overrides the environment (traits or configuration) for its native subtree. */
@iOS({ language: 'swift', implementation: { className: 'HybridNativePreviewContainer' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridNativePreviewContainer' } })
export declare class NativePreviewContainer extends View {
  public constructor()
  colorScheme: PreviewColorScheme
  layoutDirection: PreviewLayoutDirection
  /** iOS content size category name (`'l'`, `'ax3'`, ...), or `undefined` to inherit. */
  contentSizeCategory: string | undefined
  /** Font scale applied on Android, or `undefined` to inherit. */
  fontScale: number | undefined
  /** A BCP 47 language tag, or `undefined` to inherit. */
  locale: string | undefined
}
