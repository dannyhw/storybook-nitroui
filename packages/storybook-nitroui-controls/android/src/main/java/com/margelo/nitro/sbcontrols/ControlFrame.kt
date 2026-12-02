package com.margelo.nitro.sbcontrols

import android.content.Context
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout

/**
 * Hosts a Material widget. NitroUI's ViewState replaces the root view's background with its own
 * drawable, so the widget keeps its background by living one level down.
 */
internal class ControlFrame(context: Context) : FrameLayout(context) {
  init {
    clipChildren = false
    clipToPadding = false
  }

  /** Shows [view] as the only child. [fill] stretches it to the frame; otherwise it keeps its size, centered vertically. */
  fun show(view: View, fill: Boolean) {
    if (view.parent === this && childCount == 1) return
    removeAllViews()
    val size = if (fill) LayoutParams.MATCH_PARENT else LayoutParams.WRAP_CONTENT
    addView(view, LayoutParams(size, if (fill) LayoutParams.MATCH_PARENT else LayoutParams.WRAP_CONTENT, Gravity.START or Gravity.CENTER_VERTICAL))
  }

  override fun setEnabled(enabled: Boolean) {
    super.setEnabled(enabled)
    for (index in 0 until childCount) setEnabledDeep(getChildAt(index), enabled)
  }
}

internal fun setEnabledDeep(view: View, enabled: Boolean) {
  view.isEnabled = enabled
  if (view is android.view.ViewGroup) {
    for (index in 0 until view.childCount) setEnabledDeep(view.getChildAt(index), enabled)
  }
}
