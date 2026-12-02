package com.margelo.nitro.sbcontrols

import com.margelo.nitro.core.Callback
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

class HybridNativeSelectMenu
private constructor(
  private val control: DropdownField,
  private val frame: ControlFrame,
  override val nativeState: ViewState,
) : HybridNativeSelectMenuSpec(), NativeView, ViewOperations by nativeState {
  private var listener: Callback<(index: Double) -> Unit>? = null

  init {
    nativeState.bind(this)
    frame.show(control, fill = true)
    control.field.setOnItemClickListener { _, _, position, _ ->
      selectedIndex = position.toDouble()
      listener.emit(position.toDouble())
    }
  }

  override var labels: Array<String> = emptyArray()
    set(value) {
      if (value.contentEquals(field)) return
      field = value
      control.field.setSimpleItems(value)
      control.fitTo(value.toList() + placeholder)
      applySelection()
    }

  override var selectedIndex: Double = -1.0
    set(value) {
      field = value
      applySelection()
    }

  override var placeholder: String = "Select"
    set(value) {
      field = value
      control.placeholder = value
      control.fitTo(labels.toList() + value)
      nativeState.layoutNode.markDirty()
    }

  override var enabled: Boolean = true
    set(value) {
      field = value
      setEnabledDeep(control, value)
    }

  private fun applySelection() {
    val label = labels.getOrNull(selectedIndex.toInt()) ?: ""
    // `false` keeps the adapter from filtering the list down to the current text.
    if (control.field.text.toString() != label) control.field.setText(label, false)
    nativeState.layoutNode.markDirty()
  }

  override fun setOnSelect(listener: Callback<(index: Double) -> Unit>?) {
    this.listener = listener
  }

  companion object : HybridNativeSelectMenuSpec.Companion {
    override fun constructor(): HybridNativeSelectMenu {
      val context = AndroidHost.context
      val control = DropdownField(context)
      val frame = ControlFrame(context)
      return HybridNativeSelectMenu(control, frame, ViewState(frame, contentMeasure(control)))
    }
  }
}
