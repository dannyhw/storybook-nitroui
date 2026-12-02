package com.margelo.nitro.sbcontrols

import android.content.ContentResolver
import android.net.Uri
import android.provider.OpenableColumns

/** Describes a picked `content://` URI with its display name, MIME type and size. */
internal fun ContentResolver.pickedFile(uri: Uri): PickedFile {
  var name = uri.lastPathSegment ?: "file"
  var size: Double? = null
  query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { cursor ->
    if (cursor.moveToFirst()) {
      val nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
      val sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
      if (nameIndex >= 0 && !cursor.isNull(nameIndex)) name = cursor.getString(nameIndex)
      if (sizeIndex >= 0 && !cursor.isNull(sizeIndex)) size = cursor.getLong(sizeIndex).toDouble()
    }
  }
  return PickedFile(uri.toString(), name, getType(uri), size)
}
