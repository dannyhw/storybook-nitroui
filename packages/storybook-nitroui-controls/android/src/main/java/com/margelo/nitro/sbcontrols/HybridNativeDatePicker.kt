package com.margelo.nitro.sbcontrols

import android.text.format.DateFormat
import android.widget.LinearLayout
import com.google.android.material.datepicker.MaterialDatePicker
import com.google.android.material.timepicker.MaterialTimePicker
import com.google.android.material.timepicker.TimeFormat
import com.margelo.nitro.core.Callback
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import java.util.Calendar
import java.util.TimeZone

/** Tonal buttons showing the date and time, opening the M3 date picker and time picker dialogs. */
class HybridNativeDatePicker
private constructor(
  private val control: LinearLayout,
  private val frame: ControlFrame,
  override val nativeState: ViewState,
) : HybridNativeDatePickerSpec(), NativeView, ViewOperations by nativeState {
  private var listener: Callback<(value: Double) -> Unit>? = null
  private val dateButton = tonalButton(control.context, "")
  private val timeButton = tonalButton(control.context, "")

  init {
    nativeState.bind(this)
    frame.show(control, fill = false)
    control.orientation = LinearLayout.HORIZONTAL
    val params = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT)
    control.addView(dateButton, params)
    val timeParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT)
    timeParams.marginStart = control.context.dp(8f)
    control.addView(timeButton, timeParams)
    dateButton.setOnClickListener { openDatePicker() }
    timeButton.setOnClickListener { openTimePicker() }
    refresh()
  }

  override var value: Double = 0.0
    set(value) {
      field = value
      refresh()
    }

  override var mode: DatePickerMode = DatePickerMode.DATE
    set(value) {
      field = value
      refresh()
    }

  override var enabled: Boolean = true
    set(value) {
      field = value
      dateButton.isEnabled = value
      timeButton.isEnabled = value
    }

  private fun calendar(): Calendar = Calendar.getInstance().apply { timeInMillis = value.toLong() }

  private fun refresh() {
    val context = control.context
    val date = calendar().time
    dateButton.text = DateFormat.getMediumDateFormat(context).format(date)
    timeButton.text = DateFormat.getTimeFormat(context).format(date)
    dateButton.visibility = if (mode == DatePickerMode.TIME) android.view.View.GONE else android.view.View.VISIBLE
    timeButton.visibility = if (mode == DatePickerMode.DATE) android.view.View.GONE else android.view.View.VISIBLE
    nativeState.layoutNode.markDirty()
  }

  private fun openDatePicker() {
    val local = calendar()
    // MaterialDatePicker selections are UTC midnights.
    val utc = Calendar.getInstance(TimeZone.getTimeZone("UTC"))
    utc.clear()
    utc.set(local.get(Calendar.YEAR), local.get(Calendar.MONTH), local.get(Calendar.DAY_OF_MONTH))
    val picker = MaterialDatePicker.Builder.datePicker().setSelection(utc.timeInMillis).build()
    picker.addOnPositiveButtonClickListener { selection ->
      utc.timeInMillis = selection
      val next = calendar()
      next.set(utc.get(Calendar.YEAR), utc.get(Calendar.MONTH), utc.get(Calendar.DAY_OF_MONTH))
      commit(next.timeInMillis.toDouble())
    }
    picker.show(AndroidHost.activity.supportFragmentManager, "storybook-date-picker")
  }

  private fun openTimePicker() {
    val local = calendar()
    val format = if (DateFormat.is24HourFormat(control.context)) TimeFormat.CLOCK_24H else TimeFormat.CLOCK_12H
    val picker = MaterialTimePicker.Builder()
      .setTimeFormat(format)
      .setHour(local.get(Calendar.HOUR_OF_DAY))
      .setMinute(local.get(Calendar.MINUTE))
      .build()
    picker.addOnPositiveButtonClickListener {
      val next = calendar()
      next.set(Calendar.HOUR_OF_DAY, picker.hour)
      next.set(Calendar.MINUTE, picker.minute)
      commit(next.timeInMillis.toDouble())
    }
    picker.show(AndroidHost.activity.supportFragmentManager, "storybook-time-picker")
  }

  private fun commit(next: Double) {
    if (next == value) return
    value = next
    listener.emit(next)
  }

  override fun setOnValueChange(listener: Callback<(value: Double) -> Unit>?) {
    this.listener = listener
  }

  companion object : HybridNativeDatePickerSpec.Companion {
    override fun constructor(): HybridNativeDatePicker {
      val context = AndroidHost.context
      val control = LinearLayout(context)
      val frame = ControlFrame(context)
      return HybridNativeDatePicker(control, frame, ViewState(frame, contentMeasure(control)))
    }
  }
}
