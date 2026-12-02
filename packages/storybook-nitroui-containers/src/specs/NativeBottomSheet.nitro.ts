import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'
import type { SheetDetent } from './SheetDetent'

export * from '#nitro/NativeBottomSheet'

/**
 * A non-modal bottom sheet that fills its parent and passes touches outside the sheet through to the
 * views behind it. React children are mounted into the sheet's content area.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridNativeBottomSheet' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridNativeBottomSheet' } })
export declare class NativeBottomSheet extends View {
  public constructor()
  /** Whether the sheet is shown. */
  open: boolean
  /** The heights the sheet can rest at. Empty means all three. */
  detents: SheetDetent[]
  /** The height the sheet rests at. Changing it animates the sheet. */
  detent: SheetDetent
  /** A title shown in the sheet's header, next to the grabber. */
  title: string | undefined
  /** Whether dragging below the lowest detent dismisses the sheet and calls {@linkcode onDismiss}. */
  dismissible: boolean
  /** Whether tapping the dimmed area behind the large detent dismisses the sheet instead of lowering it. */
  dismissOnDimTap: boolean
  /** The medium detent's height as a fraction of the sheet's frame, from 0.2 to 0.9. */
  mediumFraction: number
  /** The panel's fill as 0xRRGGBBAA, or `undefined` for the platform's sheet background. */
  panelColor: number | undefined
  /** Called when the user drags the sheet to another detent. */
  onDetentChange: ((detent: SheetDetent) => void) | undefined
  /** Called when the user dismisses the sheet. */
  onDismiss: (() => void) | undefined
  /** Called with the height in points the sheet covers at the bottom of its frame, including the keyboard. */
  onCoveredHeightChange: ((height: number) => void) | undefined
  /** Called with the size in points of the content area once the sheet settles. */
  onContentSizeChange: ((width: number, height: number) => void) | undefined
}
