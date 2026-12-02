import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import { NativeBottomSheet } from './specs/NativeBottomSheet.nitro'
import type { SheetDetent } from './specs/SheetDetent'

export interface NativeBottomSheetHostProps extends SharedViewProps {
  open: boolean
  detents: SheetDetent[]
  detent: SheetDetent
  title: string | undefined
  dismissible: boolean
  dismissOnDimTap: boolean
  mediumFraction: number
  panelColor: number | undefined
  onDetentChange: ((detent: SheetDetent) => void) | undefined
  onDismiss: (() => void) | undefined
  onCoveredHeightChange: ((height: number) => void) | undefined
  onContentSizeChange: (width: number, height: number) => void
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    StorybookBottomSheet: { view: NativeBottomSheet; props: NativeBottomSheetHostProps }
  }
}

export const NativeBottomSheetHost = registerView('StorybookBottomSheet', () => new NativeBottomSheet(), {
  ...viewPropsSetters,
  open: (view, open) => { view.open = open ?? false },
  detents: (view, detents) => { view.detents = detents ?? [] },
  detent: (view, detent) => { view.detent = detent ?? 'medium' },
  title: (view, title) => { view.title = title },
  dismissible: (view, dismissible) => { view.dismissible = dismissible ?? false },
  dismissOnDimTap: (view, value) => { view.dismissOnDimTap = value ?? false },
  mediumFraction: (view, value) => { view.mediumFraction = value ?? 0.5 },
  panelColor: (view, value) => { view.panelColor = value },
  onDetentChange: (view, callback) => { view.onDetentChange = callback },
  onDismiss: (view, callback) => { view.onDismiss = callback },
  onCoveredHeightChange: (view, callback) => { view.onCoveredHeightChange = callback },
  onContentSizeChange: (view, callback) => { view.onContentSizeChange = callback },
})
