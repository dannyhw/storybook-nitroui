import { FilePicker } from './specs/FilePicker.nitro'
import type { PickedFile } from './specs/PickedFile'

export interface PickFileOptions {
  /** MIME types (`image/*`, `application/pdf`) or extensions (`.json`). Omit for any file. */
  types?: string[]
  /** Allow picking several files. Defaults to false. */
  multiple?: boolean
}

/**
 * Opens the system file picker. Resolves with an empty array when the user cancels.
 * iOS: the Photos picker when every type is `image/*` or `video/*`, otherwise the document
 * picker; files are copied into the app's temporary directory (`file://` URLs).
 * Android: the Photo Picker for image or video types, otherwise the system document picker
 * (`content://` URIs with a persisted read grant when the provider allows it).
 */
export function pickFile(options: PickFileOptions = {}): Promise<PickedFile[]> {
  return FilePicker.pickFile({ types: options.types ?? [], multiple: options.multiple ?? false })
}
