package com.margelo.nitro.sbcontrols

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
      val control = MaterialButtonToggleGroup(context)
      val frame = ControlFrame(context)
      return HybridNativeSegmentedControl(control, frame, ViewState(frame, contentMeasure(control)))
    }
  }
}
