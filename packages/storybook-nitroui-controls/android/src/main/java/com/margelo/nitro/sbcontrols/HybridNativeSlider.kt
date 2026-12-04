package com.margelo.nitro.sbcontrols

import android.view.HapticFeedbackConstants
import com.google.android.material.slider.LabelFormatter
import com.google.android.material.slider.Slider
import com.margelo.nitro.core.Callback
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

class HybridNativeSlider
private constructor(
  private val control: Slider,
  private val frame: ControlFrame,
  override val nativeState: ViewState,
) : HybridNativeSliderSpec(), NativeView, ViewOperations by nativeState {
  private var valueListener: Callback<(value: Double) -> Unit>? = null
  private var completeListener: Callback<(value: Double) -> Unit>? = null
  private var lastEmitted: Double? = null
  private var tracking = false

  init {
    nativeState.bind(this)
    frame.show(control, fill = true)
    control.labelBehavior = LabelFormatter.LABEL_FLOATING
    control.setLabelFormatter { value -> NumberText.format(range.snap(value.toDouble())) }
    control.addOnChangeListener { _, raw, fromUser ->
      if (fromUser) userChanged(raw.toDouble())
    }
    control.addOnSliderTouchListener(
      object : Slider.OnSliderTouchListener {
        override fun onStartTrackingTouch(slider: Slider) {
          tracking = true
        }

        override fun onStopTrackingTouch(slider: Slider) {
          tracking = false
          lastEmitted = null
          completeListener.emit(range.snap(slider.value.toDouble()))
        }
      },
    )
  }

  override var value: Double = 0.0
    set(value) {
      field = value
      if (!tracking) apply()
    }
  override var minimumValue: Double = 0.0
  override var maximumValue: Double = 1.0
  override var step: Double = 0.0
  override var accessibilityLabel: String?
    get() = control.contentDescription?.toString()
    set(value) {
      control.contentDescription = value
    }

  override var enabled: Boolean
    get() = control.isEnabled
    set(value) {
      control.isEnabled = value
    }

  private val range get() = SteppedValue(minimumValue, maximumValue, step)

  override fun afterUpdate() {
    nativeState.afterUpdate()
    apply()
  }

  /** The M3 Slider throws while drawing when bounds, step and value disagree, so apply them together. */
  private fun apply() {
    val from = minimumValue.toFloat()
    val to = maxOf(minimumValue + 1e-6, maximumValue).toFloat()
    val snapped = range.snap(value).toFloat().coerceIn(from, to)
    control.stepSize = 0f
    control.valueFrom = minOf(from, control.valueFrom)
    control.valueTo = maxOf(to, control.valueTo)
    control.value = snapped
    control.valueFrom = from
    control.valueTo = to
    // A stepSize that does not divide the range would crash; snap in userChanged instead.
    control.stepSize = if (range.stepDividesRange) step.toFloat() else 0f
  }

  private fun userChanged(raw: Double) {
    val snapped = range.snap(raw)
    if (snapped == lastEmitted) return
    if (step > 0 && lastEmitted != null) control.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
    lastEmitted = snapped
    value = snapped
    valueListener.emit(snapped)
  }

  override fun setOnValueChange(listener: Callback<(value: Double) -> Unit>?) {
    valueListener = listener
  }

  override fun setOnSlidingComplete(listener: Callback<(value: Double) -> Unit>?) {
    completeListener = listener
  }

  companion object : HybridNativeSliderSpec.Companion {
    override fun constructor(): HybridNativeSlider {
      val context = AndroidHost.context
      val control = Slider(context)
      val frame = ControlFrame(context)
      return HybridNativeSlider(control, frame, ViewState(frame, contentMeasure(control, fillWidth = true)))
    }
  }
}
