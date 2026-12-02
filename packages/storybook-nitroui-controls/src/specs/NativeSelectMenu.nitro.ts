import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/NativeSelectMenu'

/** A UIButton with a pull-down UIMenu on iOS, an M3 exposed dropdown menu on Android. */
@iOS({ language: 'swift', implementation: { className: 'HybridNativeSelectMenu' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridNativeSelectMenu' } })
export declare class NativeSelectMenu extends View {
  public constructor()
  labels: string[]
  /** -1 shows the placeholder. */
  selectedIndex: number
  placeholder: string
  enabled: boolean
  setOnSelect(listener: ((index: number) => void) | undefined): void
}
