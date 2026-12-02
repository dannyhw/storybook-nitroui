package com.margelo.nitro.sbcontrols

import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContract
import androidx.activity.result.contract.ActivityResultContracts
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost
import java.util.UUID

class HybridFilePicker : HybridFilePickerSpec() {
  companion object : HybridFilePickerSpec.Companion {
    override fun pickFile(options: PickFileOptions): Promise<Array<PickedFile>> {
      val promise = Promise<Array<PickedFile>>()
      val activity = AndroidHost.activity
      val types = options.types.map { it.trim().lowercase() }
      val media = PickerTypes.visualMedia(types)
      val resolver = activity.contentResolver
      val finish: (List<Uri>, Boolean) -> Unit = { uris, persist ->
        val files = uris.map { uri ->
          if (persist) {
            // Keep read access after a restart when the provider allows it.
            runCatching { resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
          }
          resolver.pickedFile(uri)
        }
        promise.resolve(files.toTypedArray())
      }
      val key = "storybook-pick-file-${UUID.randomUUID()}"
      try {
        if (media != null) {
          val request = PickVisualMediaRequest.Builder().setMediaType(media).build()
          if (options.multiple) {
            launch(key, ActivityResultContracts.PickMultipleVisualMedia(), request) { finish(it, false) }
          } else {
            launch(key, ActivityResultContracts.PickVisualMedia(), request) { finish(listOfNotNull(it), false) }
          }
        } else {
          val mimeTypes = PickerTypes.mimeTypes(types)
          if (options.multiple) {
            launch(key, ActivityResultContracts.OpenMultipleDocuments(), mimeTypes) { finish(it, true) }
          } else {
            launch(key, ActivityResultContracts.OpenDocument(), mimeTypes) { finish(listOfNotNull(it), true) }
          }
        }
      } catch (error: Throwable) {
        promise.reject(error)
      }
      return promise
    }

    /** Registers a one-shot launcher on the Activity's result registry and unregisters it after the result. */
    private fun <I, O> launch(key: String, contract: ActivityResultContract<I, O>, input: I, onResult: (O) -> Unit) {
      var launcher: ActivityResultLauncher<I>? = null
      launcher = AndroidHost.activity.activityResultRegistry.register(key, contract) { result ->
        launcher?.unregister()
        onResult(result)
      }
      launcher.launch(input)
    }
  }
}
