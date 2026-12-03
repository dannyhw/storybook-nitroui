package com.margelo.nitro.sbcontrols

import android.content.Context
import android.view.View
import android.widget.LinearLayout
import com.google.android.material.button.MaterialButton
import com.google.android.material.button.MaterialButtonToggleGroup
import com.margelo.nitro.core.Callback
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/** M3 segmented buttons: a single-selection MaterialButtonToggleGroup of outlined buttons. */
class HybridNativeSegmentedControl
private constructor(
  private val control: MaterialButtonToggleGroup,
  private val frame: ControlFrame,
  override val nativeState: ViewState,
) : HybridNativeSegmentedControlSpec(), NativeView, ViewOperations by nativeState {
  private var listener: Callback<(index: Double) -> Unit>? = null
  private var updating = false
  private val buttons = mutableListOf<MaterialButton>()

  init {
    nativeState.bind(this)
    frame.show(control, fill = true)
    control.isSingleSelection = true
    control.addOnButtonCheckedListener { _, id, checked ->
      if (updating || !checked) return@addOnButtonCheckedListener
      val index = buttons.indexOfFirst { it.id == id }
      if (index < 0) return@addOnButtonCheckedListener
      selectedIndex = index.toDouble()
      listener.emit(index.toDouble())
    }
  }

  override var labels: Array<String> = emptyArray()
    set(value) {
      if (value.contentEquals(field)) return
      field = value
      rebuild()
    }

  override var selectedIndex: Double = -1.0
    set(value) {
      field = value
      applySelection()
    }

  override var enabled: Boolean = true
    set(value) {
      field = value
      setEnabledDeep(control, value)
    }

  private fun rebuild() {
    updating = true
    control.removeAllViews()
    buttons.clear()
    for (label in labels) {
      val button = MaterialButton(control.context, null, com.google.android.material.R.attr.materialButtonOutlinedStyle)
      button.id = View.generateViewId()
      button.text = label
      button.isEnabled = enabled
      button.maxLines = 1
      // Material's 88dp/48dp minimum width would override the equal-width segments.
      button.minWidth = 0
      button.minimumWidth = 0
      control.addView(button, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
      buttons.add(button)
    }
    updating = false
    applySelection()
    nativeState.layoutNode.markDirty()
  }

  private fun applySelection() {
    updating = true
    val index = selectedIndex.toInt()
    val button = buttons.getOrNull(index)
    // Once something is selected, tapping it again must not clear it.
    control.isSelectionRequired = false
    if (button == null) control.clearChecked() else control.check(button.id)
    control.isSelectionRequired = button != null
    updating = false
  }

  override fun setOnSelect(listener: Callback<(index: Double) -> Unit>?) {
    this.listener = listener
  }

  companion object : HybridNativeSegmentedControlSpec.Companion {
    override fun constructor(): HybridNativeSegmentedControl {
      val context = AndroidHost.context
      val control = SegmentedGroup(context)
      val frame = ControlFrame(context)
      // Fill the width offered so the segments share it; take the natural width when unconstrained.
      return HybridNativeSegmentedControl(control, frame, ViewState(frame, contentMeasure(control, fillWidth = true, defaultWidth = null)))
    }
  }
}

/**
 * A toggle group whose equal-width segments fit their labels. Material's outlined buttons pad
 * their text by 24dp a side, which leaves almost no room for text in a narrow segment, so the
 * labels were ellipsized. Before measuring, the padding shrinks (down to [MIN_PADDING_DP]) to fit
 * the widest label; if it still doesn't fit, labels wrap onto a second line instead of truncating.
 */
private class SegmentedGroup(context: Context) : MaterialButtonToggleGroup(context) {
  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    if (View.MeasureSpec.getMode(widthMeasureSpec) != View.MeasureSpec.UNSPECIFIED) {
      fitLabels(View.MeasureSpec.getSize(widthMeasureSpec))
    } else {
      setButtonPadding(MAX_PADDING_DP, lines = 1)
    }
    super.onMeasure(widthMeasureSpec, heightMeasureSpec)
  }

  private fun fitLabels(width: Int) {
    val buttons = (0 until childCount).map { getChildAt(it) }.filterIsInstance<MaterialButton>()
    if (buttons.isEmpty()) return
    val density = resources.displayMetrics.density
    val segment = (width - paddingLeft - paddingRight) / buttons.size.toFloat()
    val text = buttons.maxOf { it.paint.measureText(it.text.toString()) }
    val stroke = buttons.maxOf { it.strokeWidth }.toFloat()
    // Room either side of the widest label, less the borders and a pixel of rounding slack.
    val room = (segment - text - 2 * stroke - 2) / 2 / density
    if (room >= MIN_PADDING_DP) setButtonPadding(room.coerceAtMost(MAX_PADDING_DP), lines = 1)
    else setButtonPadding(MIN_PADDING_DP, lines = 2)
  }

  private fun setButtonPadding(dp: Float, lines: Int) {
    val pixels = (dp * resources.displayMetrics.density).toInt()
    for (index in 0 until childCount) {
      val button = getChildAt(index) as? MaterialButton ?: continue
      if (button.paddingLeft != pixels || button.paddingRight != pixels) {
        button.setPadding(pixels, button.paddingTop, pixels, button.paddingBottom)
      }
      if (button.maxLines != lines) button.maxLines = lines
    }
  }

  private companion object {
    const val MIN_PADDING_DP = 4f
    const val MAX_PADDING_DP = 16f
  }
}
