package com.margelo.nitro.sbcontrols

import android.view.View
import com.margelo.nitro.renderer.LayoutNode

/**
 * Measures a control's content view for the NitroUI layout engine, in points.
 * `ViewState(view, measure)` is public in NitroUI 0.3.0, so Android controls size themselves.
 * With [fillWidth] the control takes the width it is offered. When unconstrained it takes
 * [defaultWidth], or its own natural width when [defaultWidth] is null.
 */
internal fun contentMeasure(content: View, fillWidth: Boolean = false, defaultWidth: Float? = 200f): LayoutNode.Measure =
  LayoutNode.Measure { width, widthMode, height, heightMode ->
    val density = content.resources.displayMetrics.density
    val widthSpec =
      if (fillWidth && (widthMode != MODE_UNDEFINED || defaultWidth != null)) {
        val points = if (widthMode == MODE_UNDEFINED) defaultWidth ?: 0f else width
        View.MeasureSpec.makeMeasureSpec(pixels(points, density), View.MeasureSpec.EXACTLY)
      } else {
        measureSpec(width, widthMode, density)
      }
    content.measure(widthSpec, measureSpec(height, heightMode, density))
    var measuredWidth = content.measuredWidth / density
    var measuredHeight = content.measuredHeight / density
    if (widthMode == MODE_EXACTLY) measuredWidth = width
    if (heightMode == MODE_EXACTLY) measuredHeight = height
    val widthBits = measuredWidth.toRawBits().toLong()
    val heightBits = measuredHeight.toRawBits().toLong() and 0xffffffffL
    (widthBits shl 32) or heightBits
  }

private const val MODE_UNDEFINED = 0
private const val MODE_EXACTLY = 1

private fun pixels(points: Float, density: Float): Int = kotlin.math.ceil(points * density).toInt().coerceAtLeast(0)

private fun measureSpec(points: Float, mode: Int, density: Float): Int =
  when (mode) {
    MODE_UNDEFINED -> View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
    MODE_EXACTLY -> View.MeasureSpec.makeMeasureSpec(pixels(points, density), View.MeasureSpec.EXACTLY)
    else -> View.MeasureSpec.makeMeasureSpec(pixels(points, density), View.MeasureSpec.AT_MOST)
  }
