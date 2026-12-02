package com.margelo.nitro.sbcontrols

import com.google.android.material.chip.Chip
import com.google.android.material.chip.ChipDrawable
import com.google.android.material.chip.ChipGroup
import com.margelo.nitro.core.Callback
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/** M3 filter chips, or an exposed dropdown field that opens a checkable list. */
class HybridNativeMultiSelect
private constructor(
  private val menu: DropdownField,
  private val chips: ChipGroup,
  private val frame: ControlFrame,
  override val nativeState: ViewState,
) : HybridNativeMultiSelectSpec(), NativeView, ViewOperations by nativeState {
  private var listener: Callback<(selected: BooleanArray) -> Unit>? = null
  private var updating = false
  private val popup = CheckableListPopup(menu) { index, checked -> toggle(index, checked) }

  init {
    nativeState.bind(this)
    frame.show(menu, fill = true)
    // Our own popup replaces the AutoCompleteTextView dropdown, which only supports one choice.
    menu.field.setOnClickListener { popup.show(labels, checkedArray()) }
    menu.setEndIconOnClickListener { popup.show(labels, checkedArray()) }
    menu.field.isFocusable = false
  }

  override var labels: Array<String> = emptyArray()
    set(value) {
      if (value.contentEquals(field)) return
      field = value
      rebuildChips()
      refresh()
    }

  override var selected: BooleanArray = BooleanArray(0)
    set(value) {
      if (value.contentEquals(field)) return
      field = value
      refresh()
    }

  override var presentation: MultiSelectPresentation = MultiSelectPresentation.MENU
    set(value) {
      if (value == field) return
      field = value
      frame.show(if (value == MultiSelectPresentation.CHIPS) chips else menu, fill = true)
      nativeState.layoutNode.markDirty()
    }

  override var placeholder: String = "Select"
    set(value) {
      field = value
      menu.placeholder = value
    }

  override var enabled: Boolean = true
    set(value) {
      field = value
      setEnabledDeep(menu, value)
      setEnabledDeep(chips, value)
    }

  private fun checkedArray() = BooleanArray(labels.size) { selected.getOrElse(it) { false } }

  private fun rebuildChips() {
    updating = true
    chips.removeAllViews()
    labels.forEachIndexed { index, label ->
      val chip = Chip(chips.context)
      chip.setChipDrawable(ChipDrawable.createFromAttributes(chips.context, null, 0, com.google.android.material.R.style.Widget_Material3_Chip_Filter))
      chip.text = label
      chip.isCheckable = true
      chip.isCheckedIconVisible = true
      chip.isEnabled = enabled
      chip.setOnCheckedChangeListener { _, checked -> if (!updating) toggle(index, checked) }
      chips.addView(chip)
    }
    updating = false
  }

  private fun refresh() {
    updating = true
    val checked = checkedArray()
    for (index in 0 until chips.childCount) (chips.getChildAt(index) as? Chip)?.isChecked = checked.getOrElse(index) { false }
    val names = labels.filterIndexed { index, _ -> checked[index] }
    menu.field.setText(names.joinToString(", "), false)
    popup.update(checked)
    updating = false
    nativeState.layoutNode.markDirty()
  }

  private fun toggle(index: Int, checked: Boolean) {
    val next = checkedArray()
    if (index !in next.indices) return
    next[index] = checked
    selected = next
    listener.emit(next)
  }

  override fun setOnChange(listener: Callback<(selected: BooleanArray) -> Unit>?) {
    this.listener = listener
  }

  companion object : HybridNativeMultiSelectSpec.Companion {
    override fun constructor(): HybridNativeMultiSelect {
      val context = AndroidHost.context
      val menu = DropdownField(context)
      val chips = ChipGroup(context)
      val frame = ControlFrame(context)
      val state = ViewState(frame, contentMeasure(frame))
      return HybridNativeMultiSelect(menu, chips, frame, state)
    }
  }
}
