package com.margelo.nitro.sbcontrols

import com.google.android.material.materialswitch.MaterialSwitch
import com.margelo.nitro.core.Callback
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

class HybridNativeSwitch
private constructor(
  private val control: MaterialSwitch,
  private val frame: ControlFrame,
  override val nativeState: ViewState,
) : HybridNativeSwitchSpec(), NativeView, ViewOperations by nativeState {
  private var listener: Callback<(value: Boolean) -> Unit>? = null
  private var updating = false

  init {
    nativeState.bind(this)
    frame.show(control, fill = false)
    control.setOnCheckedChangeListener { _, checked ->
      if (!updating) listener.emit(checked)
    }
  }

  override var value: Boolean
    get() = control.isChecked
    set(value) {
      if (control.isChecked == value) return
      updating = true
      control.isChecked = value
      updating = false
    }

  override var enabled: Boolean
    get() = control.isEnabled
    set(value) {
      control.isEnabled = value
    }

  override var accessibilityLabel: String?
    get() = control.contentDescription?.toString()
    set(value) {
      control.contentDescription = value
    }

  override fun setOnValueChange(listener: Callback<(value: Boolean) -> Unit>?) {
    this.listener = listener
  }

  companion object : HybridNativeSwitchSpec.Companion {
    override fun constructor(): HybridNativeSwitch {
      val context = AndroidHost.context
      val control = MaterialSwitch(context)
      val frame = ControlFrame(context)
      return HybridNativeSwitch(control, frame, ViewState(frame, contentMeasure(control)))
    }
  }
}
