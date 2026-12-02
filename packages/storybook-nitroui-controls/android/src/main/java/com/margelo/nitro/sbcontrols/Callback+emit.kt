package com.margelo.nitro.sbcontrols

import android.util.Log
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync

/** Calls the JavaScript listener synchronously. JavaScript runs on the main Looper, as do view events. */
internal fun <P> Callback<(P) -> Unit>?.emit(value: P) {
  if (this == null) return
  try {
    callSync(value)
  } catch (error: Throwable) {
    Log.e("StorybookControls", "A control listener threw", error)
  }
}
