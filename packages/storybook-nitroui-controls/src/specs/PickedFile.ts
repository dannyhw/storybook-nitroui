export interface PickedFile {
  /** `file://` URL of a copy in the app's temporary directory on iOS, `content://` URI on Android. */
  uri: string
  name: string
  mimeType?: string
  /** Bytes. */
  size?: number
}
