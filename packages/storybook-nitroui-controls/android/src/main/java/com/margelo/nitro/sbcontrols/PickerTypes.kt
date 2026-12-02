package com.margelo.nitro.sbcontrols

import android.webkit.MimeTypeMap
import androidx.activity.result.contract.ActivityResultContracts

// Maps picker types (image or video wildcards, MIME types, .json style extensions) to what the system pickers accept.
internal object PickerTypes {
  fun mimeTypes(types: List<String>): Array<String> {
    if (types.isEmpty()) return arrayOf("*/*")
    return types.map { type ->
      if (type.startsWith(".")) MimeTypeMap.getSingleton().getMimeTypeFromExtension(type.drop(1)) ?: "*/*" else type
    }.distinct().toTypedArray()
  }

  /** The Photo Picker media type when every type is an image or video type, else null. */
  fun visualMedia(types: List<String>): ActivityResultContracts.PickVisualMedia.VisualMediaType? {
    if (types.isEmpty()) return null
    val images = types.all { it.startsWith("image/") }
    val videos = types.all { it.startsWith("video/") }
    val media = types.all { it.startsWith("image/") || it.startsWith("video/") }
    return when {
      images -> ActivityResultContracts.PickVisualMedia.ImageOnly
      videos -> ActivityResultContracts.PickVisualMedia.VideoOnly
      media -> ActivityResultContracts.PickVisualMedia.ImageAndVideo
      else -> null
    }
  }
}
