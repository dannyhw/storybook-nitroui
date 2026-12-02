package com.margelo.nitro.sbcontrols

import com.google.android.material.chip.ChipGroup
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.margelo.nitro.core.Callback
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/** A swatch with a hue ring that opens our picker dialog, followed by preset swatches that wrap. */
class HybridNativeColorWell
private constructor(
  private val control: ChipGroup,
  private val frame: ControlFrame,
  override val nativeState: ViewState,
) : HybridNativeColorWellSpec(), NativeView, ViewOperations by nativeState {
  private var listener: Callback<(color: Double) -> Unit>? = null
  private val well = SwatchView(control.context, ring = true)

  init {
    nativeState.bind(this)
    frame.show(control, fill = true)
    control.chipSpacingHorizontal = control.context.dp(10f)
    control.chipSpacingVertical = control.context.dp(10f)
    well.contentDescription = "Color"
    well.setOnClickListener { openPicker() }
    control.addView(well)
  }

  override var color: Double = 0x000000ff.toDouble()
    set(value) {
      field = value
      well.color = Rgba.toArgb(value)
    }

  override var supportsAlpha: Boolean = false

  override var presets: DoubleArray = DoubleArray(0)
    set(value) {
      if (value.contentEquals(field)) return
      field = value
      while (control.childCount > 1) control.removeViewAt(1)
      for (preset in value) {
        val swatch = SwatchView(control.context)
        swatch.color = Rgba.toArgb(preset)
        swatch.contentDescription = "Preset ${Rgba.hex(swatch.color, true)}"
        swatch.isEnabled = enabled
        swatch.setOnClickListener { userSelected(swatch.color) }
        control.addView(swatch)
      }
      nativeState.layoutNode.markDirty()
    }

  override var enabled: Boolean = true
    set(value) {
      field = value
      setEnabledDeep(control, value)
    }

  private fun openPicker() {
    val picker = ColorPickerView(AndroidHost.activity, well.color, supportsAlpha, presets.map(Rgba::toArgb))
    MaterialAlertDialogBuilder(AndroidHost.activity)
      .setTitle("Color")
      .setView(picker)
      .setNegativeButton(android.R.string.cancel, null)
      .setPositiveButton(android.R.string.ok) { _, _ -> userSelected(picker.color) }
      .show()
  }

  private fun userSelected(argb: Int) {
    val opaque = if (supportsAlpha) argb else argb or 0xff000000.toInt()
    val next = Rgba.fromArgb(opaque)
    color = next
    listener.emit(next)
  }

  override fun setOnValueChange(listener: Callback<(color: Double) -> Unit>?) {
    this.listener = listener
  }

  companion object : HybridNativeColorWellSpec.Companion {
    override fun constructor(): HybridNativeColorWell {
      val context = AndroidHost.context
      val control = ChipGroup(context)
      val frame = ControlFrame(context)
      return HybridNativeColorWell(control, frame, ViewState(frame, contentMeasure(frame)))
    }
  }
}
