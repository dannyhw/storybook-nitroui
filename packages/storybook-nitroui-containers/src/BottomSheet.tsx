import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { processColor, View, type ColorValue } from 'nitro-ui-renderer'
import { NativeBottomSheetHost } from './NativeBottomSheetHost'
import type { SheetDetent } from './specs/SheetDetent'

const allDetents: SheetDetent[] = ['collapsed', 'medium', 'large']
const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const

/** Props for a {@link BottomSheet}. */
export interface BottomSheetProps {
  /** Whether the sheet is shown. Opening and closing animate. */
  open: boolean
  /** The heights the sheet can rest at. Defaults to all three. */
  detents?: SheetDetent[]
  /** The height the sheet rests at. Changing it animates the sheet; dragging reports through {@linkcode onDetentChange}. */
  detent: SheetDetent
  /** Called when the user drags the sheet to another detent. Store it and pass it back as {@linkcode detent}. */
  onDetentChange?: (detent: SheetDetent) => void
  /** When set, dragging below the lowest detent dismisses the sheet and calls this. Set `open` to false in it. */
  onDismiss?: () => void
  /** A title shown in the sheet's header. Leave it unset to draw your own header as the first child. */
  title?: string
  /** With `onDismiss`, tapping the dimmed area behind the large detent dismisses the sheet instead of lowering it. */
  dismissOnDimTap?: boolean
  /** The medium detent's height as a fraction of the parent's height. Defaults to 0.5. */
  mediumFraction?: number
  /** The panel's background. Defaults to the platform's sheet background. */
  backgroundColor?: ColorValue
  /**
   * Called with the height in points the sheet covers at the bottom of its parent, including the keyboard
   * when a text input in the sheet has focus. It fires when the sheet starts moving to a new resting height,
   * so the content behind can animate along with it. 0 when closed.
   */
  onCoveredHeightChange?: (height: number) => void
  children?: ReactNode
}

/**
 * A non-modal bottom sheet with collapsed, medium and large detents. It fills its parent, so render it as the
 * last child of a full-size container. Content behind the sheet stays visible and interactive at the
 * collapsed and medium detents; the large detent dims it, and tapping the dimmed area lowers the sheet.
 */
export function BottomSheet({
  open,
  detents = allDetents,
  detent,
  onDetentChange,
  onDismiss,
  title,
  dismissOnDimTap = false,
  mediumFraction = 0.5,
  backgroundColor,
  onCoveredHeightChange,
  children,
}: BottomSheetProps) {
  const [size, setSize] = useState({ width: 0, height: 0 })
  // The native sheet mounts closed and opens right after its first layout. A sheet that is already open in its
  // first update lays its content out before it has a size, and that layout does not recover. TODO(#64): find out
  // whether NitroUI or this native sheet causes it.
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setMounted(true), 0)
    return () => clearTimeout(timer)
  }, [])
  const onContentSizeChange = useCallback((width: number, height: number) => {
    setSize((previous) => (previous.width === width && previous.height === height ? previous : { width, height }))
  }, [])
  return (
    <NativeBottomSheetHost
      open={open && mounted}
      detents={detents}
      detent={detent}
      title={title}
      dismissible={onDismiss !== undefined}
      dismissOnDimTap={dismissOnDimTap}
      mediumFraction={mediumFraction}
      panelColor={backgroundColor === undefined ? undefined : processColor(backgroundColor)}
      onDetentChange={onDetentChange}
      onDismiss={onDismiss}
      onCoveredHeightChange={onCoveredHeightChange}
      onContentSizeChange={onContentSizeChange}
      layout={fill}
    >
      <View layout={{ position: 'absolute', top: 0, left: 0, width: size.width, height: size.height }}>{children}</View>
    </NativeBottomSheetHost>
  )
}
