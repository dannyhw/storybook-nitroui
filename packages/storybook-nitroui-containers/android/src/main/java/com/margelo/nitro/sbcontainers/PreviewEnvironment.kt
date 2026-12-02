package com.margelo.nitro.sbcontainers

import android.content.Context
import android.view.View
import android.view.ViewGroup

/**
 * Lets native views inside a `PreviewContainer` resolve resources with its overrides. A view can call
 * [configurationContext] when it attaches to the window, and register with [addListener] to restyle itself
 * when the overrides change.
 */
object PreviewEnvironment {
  private val listeners = mutableSetOf<(PreviewContainerLayout) -> Unit>()

  /** The nearest `PreviewContainer` at or above [view]. */
  fun findContainer(view: View?): PreviewContainerLayout? {
    var current = view
    while (current != null) {
      if (current is PreviewContainerLayout) return current
      current = current.parent as? ViewGroup
    }
    return null
  }

  /** A Context with the overrides of the nearest container above [view], or the view's own Context outside one. */
  fun configurationContext(view: View): Context {
    val container = findContainer(view.parent as? View) ?: return view.context
    return view.context.createConfigurationContext(container.overrideConfiguration())
  }

  fun addListener(listener: (PreviewContainerLayout) -> Unit): () -> Unit {
    listeners.add(listener)
    return { listeners.remove(listener) }
  }

  internal fun notifyChanged(container: PreviewContainerLayout) {
    for (listener in listeners.toList()) listener(container)
  }
}
