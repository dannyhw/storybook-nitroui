export interface PickFileOptions {
  /** MIME types (`image/*`, `application/pdf`) or file extensions (`.json`). Empty means any file. */
  types: string[]
  multiple: boolean
}
