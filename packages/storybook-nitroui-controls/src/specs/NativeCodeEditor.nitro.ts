import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/NativeCodeEditor'

/**
 * A multiline plain-text editor in a monospace font (Menlo on iOS, `monospace` on Android) with
 * autocorrection and smart punctuation off, for JSON and code. Transparent; the owner draws the frame.
 * Measures to its content, so a layout `maxHeight` caps it and it scrolls inside beyond that.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridNativeCodeEditor' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridNativeCodeEditor' } })
export declare class NativeCodeEditor extends View {
  public constructor()
  /** Replaces the text without calling the change listener. Equal values are ignored. */
  text: string
  /** Whether the editor has focus; owners skip programmatic text while the user types. */
  readonly isFocused: boolean
  /** sRGB as 0xRRGGBBAA. */
  textColor: number
  fontSize: number
  enabled: boolean
  /** Selectable and copyable, with no keyboard, at full opacity: for text to read, such as an error stack. */
  readOnly: boolean
  /** Replaces the callback for user edits. Programmatic `text` updates do not call it. */
  setOnTextChange(listener: ((text: string) => void) | undefined): void
}
