package com.margelo.nitro.sbcontainers

import android.content.res.Configuration
import android.view.View
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import java.util.Locale

/** The hybrid view behind `PreviewContainer` on Android. */
class HybridNativePreviewContainer
private constructor(
  private val layout: PreviewContainerLayout,
  override val nativeState: ViewState,
) : HybridNativePreviewContainerSpec(), NativeView, ViewOperations by nativeState {
  override var colorScheme = PreviewColorScheme.SYSTEM
    set(value) {
      field = value
      layout.nightMode = when (value) {
        PreviewColorScheme.SYSTEM -> null
        PreviewColorScheme.LIGHT -> Configuration.UI_MODE_NIGHT_NO
        PreviewColorScheme.DARK -> Configuration.UI_MODE_NIGHT_YES
      }
    }

  override var layoutDirection = PreviewLayoutDirection.INHERIT
    set(value) {
      field = value
      // Children default to LAYOUT_DIRECTION_INHERIT, so this reaches the whole subtree.
      layout.forcedLayoutDirection = when (value) {
        PreviewLayoutDirection.INHERIT -> null
        PreviewLayoutDirection.LTR -> View.LAYOUT_DIRECTION_LTR
        PreviewLayoutDirection.RTL -> View.LAYOUT_DIRECTION_RTL
      }
    }

  /** iOS only. Android scales text through [fontScale]. */
  override var contentSizeCategory: String? = null

  override var fontScale: Double? = null
    set(value) {
      field = value
      layout.fontScale = value?.toFloat()
    }

  override var locale: String? = null
    set(value) {
      field = value
      layout.locale = value?.let(Locale::forLanguageTag)
    }

  init {
    nativeState.bind(this)
  }

  companion object : HybridNativePreviewContainerSpec.Companion {
    override fun constructor(): HybridNativePreviewContainer {
      val layout = PreviewContainerLayout(AndroidHost.context)
      return HybridNativePreviewContainer(layout, ViewState(layout))
    }
  }
}
