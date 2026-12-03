package com.margelo.nitro.sbcontrols

import android.widget.CompoundButton
import android.widget.LinearLayout
import com.google.android.material.checkbox.MaterialCheckBox
import com.google.android.material.radiobutton.MaterialRadioButton
import com.margelo.nitro.core.Callback
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/** Material 3 radio buttons, or checkboxes when [multiple], in a vertical list. */
class HybridNativeChoiceList
private constructor(
  private val list: LinearLayout,
  frame: ControlFrame,
  override val nativeState: ViewState,
) : HybridNativeChoiceListSpec(), NativeView, ViewOperations by nativeState {
  private var listener: Callback<(selected: BooleanArray) -> Unit>? = null
  private var updating = false

  init {
    nativeState.bind(this)
    frame.show(list, fill = true)
  }

  override var labels: Array<String> = emptyArray()
    set(value) {
      if (value.contentEquals(field)) return
      field = value
      rebuild()
    }

  override var selected: BooleanArray = BooleanArray(0)
    set(value) {
      if (value.contentEquals(field)) return
      field = value
      refresh()
    }

  override var multiple: Boolean = false
    set(value) {
      if (value == field) return
      field = value
      rebuild()
    }

  override var enabled: Boolean = true
    set(value) {
      field = value
      setEnabledDeep(list, value)
    }

  private fun checkedArray() = BooleanArray(labels.size) { selected.getOrElse(it) { false } }

  private fun rebuild() {
    updating = true
    list.removeAllViews()
    labels.forEachIndexed { index, label ->
      val button: CompoundButton = if (multiple) MaterialCheckBox(list.context) else MaterialRadioButton(list.context)
      button.text = label
      button.isEnabled = enabled
      button.setOnCheckedChangeListener { view, checked -> if (!updating) toggle(index, checked, view) }
      list.addView(button, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
    }
    updating = false
    refresh()
  }

  private fun refresh() {
    updating = true
    val checked = checkedArray()
    for (index in 0 until list.childCount) (list.getChildAt(index) as? CompoundButton)?.isChecked = checked.getOrElse(index) { false }
    updating = false
    nativeState.layoutNode.markDirty()
  }

  private fun toggle(index: Int, checked: Boolean, view: CompoundButton) {
    if (index !in labels.indices) return
    val next = if (multiple) checkedArray().also { it[index] = checked } else BooleanArray(labels.size) { it == index }
    // A radio button cannot be turned off by tapping it again.
    if (!multiple && !checked) {
      updating = true
      view.isChecked = true
      updating = false
      return
    }
    selected = next
    listener.emit(next)
  }

  override fun setOnChange(listener: Callback<(selected: BooleanArray) -> Unit>?) {
    this.listener = listener
  }

  companion object : HybridNativeChoiceListSpec.Companion {
    override fun constructor(): HybridNativeChoiceList {
      val context = AndroidHost.context
      val list = LinearLayout(context)
      list.orientation = LinearLayout.VERTICAL
      val frame = ControlFrame(context)
      val state = ViewState(frame, contentMeasure(frame, fillWidth = true))
      return HybridNativeChoiceList(list, frame, state)
    }
  }
}
