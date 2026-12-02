import { Android, iOS, type HybridObject } from 'nitro-core'
import type { PickFileOptions } from './PickFileOptions'
import type { PickedFile } from './PickedFile'

export * from '#nitro/FilePicker'

/**
 * iOS: PHPickerViewController when every type is `image/*` or `video/*`, otherwise
 * UIDocumentPickerViewController. Android: Photo Picker or the system document picker.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridFilePicker' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridFilePicker' } })
export declare class FilePicker extends HybridObject {
  /** Resolves with an empty array when the user cancels. */
  static pickFile(options: PickFileOptions): Promise<PickedFile[]>
}
