package com.margelo.nitro.sbcontainers

import android.content.Context
import android.view.View
import android.view.ViewGroup
import com.margelo.nitro.renderer.ViewState
import kotlin.math.roundToInt

/** Hosts React children inside the sheet. Like NitroUI's own containers, it places them at their layout frames. */
class SheetContentLayout(context: Context) : ViewGroup(context) {
  init {
    clipChildren = true
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))
    for (index in 0 until childCount) {
      val child = getChildAt(index)
      val state = child.tag as? ViewState ?: continue
      val width = (state.layoutFrame.width * state.density).roundToInt().coerceAtLeast(0)
      val height = (state.layoutFrame.height * state.density).roundToInt().coerceAtLeast(0)
      child.measure(
        MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
        MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY),
      )
    }
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    for (index in 0 until childCount) {
      val child: View = getChildAt(index)
      val state = child.tag as? ViewState ?: continue
      val x = (state.layoutFrame.x * state.density).roundToInt()
      val y = (state.layoutFrame.y * state.density).roundToInt()
      child.layout(x, y, x + child.measuredWidth, y + child.measuredHeight)
    }
  }
}
