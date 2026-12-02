package com.margelo.nitro.sbcontrols

import android.content.Context
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import com.margelo.nitro.core.Callback
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

class HybridNativeStepper
private constructor(
  private val control: StepperFieldView,
  private val frame: ControlFrame,
  override val nativeState: ViewState,
) : HybridNativeStepperSpec(), NativeView, ViewOperations by nativeState {
  private var listener: Callback<(value: Double) -> Unit>? = null

  init {
    nativeState.bind(this)
    frame.show(control, fill = false)
    control.decrement.repeatOnHold { commit(range.clamp(cleanNumber(value - stepOrOne))) }
    control.increment.repeatOnHold { commit(range.clamp(cleanNumber(value + stepOrOne))) }
    control.field.setOnEditorActionListener { view, actionId, _ ->
      if (actionId == EditorInfo.IME_ACTION_DONE) {
        view.clearFocus()
        val keyboard = view.context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
        keyboard.hideSoftInputFromWindow(view.windowToken, 0)
      }
      false
    }
    control.field.setOnFocusChangeListener { _, focused -> if (!focused) commitText() }
  }

  override var value: Double = 0.0
    set(value) {
      field = value
      apply()
    }
  override var minimumValue: Double = Double.NEGATIVE_INFINITY
  override var maximumValue: Double = Double.POSITIVE_INFINITY
  override var step: Double = 1.0
  override var enabled: Boolean = true
    set(value) {
      field = value
      setEnabledDeep(control, value)
      apply()
    }

  private val stepOrOne get() = if (step > 0) step else 1.0
  private val range get() = SteppedValue(minimumValue, maximumValue, 0.0)

  override fun afterUpdate() {
    nativeState.afterUpdate()
    apply()
  }

  private fun apply() {
    control.decrement.isEnabled = enabled && value > minimumValue
    control.increment.isEnabled = enabled && value < maximumValue
    if (!control.field.hasFocus()) {
      val text = NumberText.format(value)
      if (control.field.text?.toString() != text) control.field.setText(text)
    }
  }

  private fun commitText() {
    val parsed = NumberText.parse(control.field.text?.toString() ?: "")
    if (parsed == null) {
      apply()
      return
    }
    commit(range.clamp(parsed))
  }

  private fun commit(next: Double) {
    val changed = next != value
    value = next
    control.field.setText(NumberText.format(next))
    if (changed) listener.emit(next)
  }

  override fun setOnValueChange(listener: Callback<(value: Double) -> Unit>?) {
    this.listener = listener
  }

  companion object : HybridNativeStepperSpec.Companion {
    override fun constructor(): HybridNativeStepper {
      val context = AndroidHost.context
      val control = StepperFieldView(context)
      val frame = ControlFrame(context)
      return HybridNativeStepper(control, frame, ViewState(frame, contentMeasure(control)))
    }
  }
}
