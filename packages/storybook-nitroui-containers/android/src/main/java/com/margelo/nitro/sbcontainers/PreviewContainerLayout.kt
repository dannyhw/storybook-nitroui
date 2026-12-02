package com.margelo.nitro.sbcontainers

import android.content.Context
import android.content.res.Configuration
import android.view.View
import com.margelo.nitro.renderer.NitroViewGroup
import java.util.Locale

/**
 * The view behind `PreviewContainer` on Android. Layout direction propagates through the view tree, so it
 * reaches every child. Night mode, font scale and locale live in each view's Context, which NitroUI fixes when
 * it creates the view, so this layout keeps them as an override [Configuration] that native views can look up
 * with [PreviewEnvironment.configurationContext].
 */
class PreviewContainerLayout(context: Context) : NitroViewGroup(context) {
  var nightMode: Int? = null
    set(value) { field = value; notifyChanged() }
  var fontScale: Float? = null
    set(value) { field = value; notifyChanged() }
  var locale: Locale? = null
    set(value) { field = value; notifyChanged() }
  /** The forced direction, or null to inherit. */
  var forcedLayoutDirection: Int? = null
    set(value) {
      field = value
      layoutDirection = value ?: View.LAYOUT_DIRECTION_INHERIT
      notifyChanged()
    }

  /** The subtree's configuration: the parent's, with this container's overrides on top. */
  fun overrideConfiguration(): Configuration {
    val base = PreviewEnvironment.findContainer(parent as? View)?.overrideConfiguration()
      ?: Configuration(context.resources.configuration)
    val configuration = Configuration(base)
    nightMode?.let { configuration.uiMode = (configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or it }
    fontScale?.let { configuration.fontScale = it }
    locale?.let { configuration.setLocale(it) }
    forcedLayoutDirection?.let { configuration.setLayoutDirection(if (it == View.LAYOUT_DIRECTION_RTL) Locale.forLanguageTag("ar") else Locale.ENGLISH) }
    return configuration
  }

  private fun notifyChanged() {
    PreviewEnvironment.notifyChanged(this)
  }
}
