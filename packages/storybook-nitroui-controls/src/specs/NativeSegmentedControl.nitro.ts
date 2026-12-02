import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/NativeSegmentedControl'

/** UISegmentedControl on iOS, MaterialButtonToggleGroup (M3 segmented buttons) on Android. */
@iOS({ language: 'swift', implementation: { className: 'HybridNativeSegmentedControl' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridNativeSegmentedControl' } })
export declare class NativeSegmentedControl extends View {
  public constructor()
  labels: string[]
  /** -1 selects nothing. */
  selectedIndex: number
  enabled: boolean
  setOnSelect(listener: ((index: number) => void) | undefined): void
}
