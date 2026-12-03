package com.margelo.nitro.sbcontrols

import android.content.Context
import android.text.TextUtils
import android.text.format.DateFormat
import android.view.View
import com.google.android.material.button.MaterialButton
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

/**
 * One tonal button showing the formatted value. Date mode opens the M3 date picker, time mode the
 * M3 time picker, and date-and-time mode the date picker followed by the time picker, because
 * Material has no combined date-time picker.
 */
class HybridNativeDatePicker
private constructor(
  private val button: FittingButton,
  private val frame: ControlFrame,
  override val nativeState: ViewState,
) : HybridNativeDatePickerSpec(), NativeView, ViewOperations by nativeState {
  private var listener: Callback<(value: Double) -> Unit>? = null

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
      button.isEnabled = value
    }

  // After the properties above, which refresh() reads.
  init {
    nativeState.bind(this)
    frame.show(button, fill = false)
    button.setOnClickListener { open() }
    refresh()
  }

  private fun calendar(): Calendar = Calendar.getInstance().apply { timeInMillis = value.toLong() }

  private fun refresh() {
    val context = button.context
    val date = calendar().time
    val time = DateFormat.getTimeFormat(context).format(date)
    val medium = DateFormat.getMediumDateFormat(context).format(date)
    val short = DateFormat.getDateFormat(context).format(date)
    button.labels =
      when (mode) {
        DatePickerMode.DATE -> listOf(medium, short)
        DatePickerMode.TIME -> listOf(time)
        DatePickerMode.DATETIME -> listOf(joined(medium, time), joined(short, time))
      }
    button.contentDescription = button.labels.first()
    button.setIconResource(
      if (mode == DatePickerMode.TIME) com.google.android.material.R.drawable.ic_clock_black_24dp
      else com.google.android.material.R.drawable.material_ic_calendar_black_24dp,
    )
    button.requestLayout()
    nativeState.layoutNode.markDirty()
  }

  /** "May 12, 2024, 10:00 AM": the comma is how Android's own date-time formats join the two. */
  private fun joined(date: String, time: String) = "$date, $time"

  private fun open() {
    when (mode) {
      DatePickerMode.DATE -> pickDate { commit(it) }
      DatePickerMode.TIME -> pickTime(calendar()) { commit(it) }
      // Cancelling the time step still keeps the picked date, with the time unchanged.
      DatePickerMode.DATETIME -> pickDate { withDate -> pickTime(withDate, onCancel = { commit(it) }) { commit(it) } }
    }
  }

  /** Opens the date picker; [onPick] gets the current value moved to the picked day, time unchanged. */
  private fun pickDate(onPick: (Calendar) -> Unit) {
    val local = calendar()
    // MaterialDatePicker selections are UTC midnights.
    val utc = Calendar.getInstance(TimeZone.getTimeZone("UTC"))
    utc.clear()
    utc.set(local.get(Calendar.YEAR), local.get(Calendar.MONTH), local.get(Calendar.DAY_OF_MONTH))
    val picker = MaterialDatePicker.Builder.datePicker().setSelection(utc.timeInMillis).build()
    picker.addOnPositiveButtonClickListener { selection ->
      utc.timeInMillis = selection
      local.set(utc.get(Calendar.YEAR), utc.get(Calendar.MONTH), utc.get(Calendar.DAY_OF_MONTH))
      onPick(local)
    }
    picker.show(AndroidHost.activity.supportFragmentManager, "storybook-date-picker")
  }

  /** Opens the time picker seeded with [base]; [onPick] gets [base] at the picked time, [onCancel] gets [base]. */
  private fun pickTime(base: Calendar, onCancel: (Calendar) -> Unit = {}, onPick: (Calendar) -> Unit) {
    val format = if (DateFormat.is24HourFormat(button.context)) TimeFormat.CLOCK_24H else TimeFormat.CLOCK_12H
    val picker = MaterialTimePicker.Builder()
      .setTimeFormat(format)
      .setHour(base.get(Calendar.HOUR_OF_DAY))
      .setMinute(base.get(Calendar.MINUTE))
      .build()
    var picked = false
    picker.addOnPositiveButtonClickListener {
      picked = true
      base.set(Calendar.HOUR_OF_DAY, picker.hour)
      base.set(Calendar.MINUTE, picker.minute)
      onPick(base)
    }
    picker.addOnDismissListener { if (!picked) onCancel(base) }
    picker.show(AndroidHost.activity.supportFragmentManager, "storybook-time-picker")
  }

  private fun commit(next: Calendar) {
    val millis = next.timeInMillis.toDouble()
    if (millis == value) return
    value = millis
    listener.emit(millis)
  }

  override fun setOnValueChange(listener: Callback<(value: Double) -> Unit>?) {
    this.listener = listener
  }

  companion object : HybridNativeDatePickerSpec.Companion {
    override fun constructor(): HybridNativeDatePicker {
      val context = AndroidHost.context
      val button = FittingButton(context)
      val frame = ControlFrame(context)
      return HybridNativeDatePicker(button, frame, ViewState(frame, contentMeasure(button)))
    }
  }
}

/**
 * A tonal button with a leading icon that shows the first of [labels] fitting on one line in the
 * width it is offered, dropping the icon before moving on to a shorter label. It never wraps.
 */
internal class FittingButton(context: Context) : MaterialButton(context) {
  var labels: List<String> = listOf("")

  init {
    val template = tonalButton(context, "")
    backgroundTintList = template.backgroundTintList
    setTextColor(template.textColors)
    insetTop = 0
    insetBottom = 0
    iconTint = template.textColors
    iconSize = context.dp(18f)
    iconPadding = context.dp(8f)
    iconGravity = ICON_GRAVITY_TEXT_START
    isSingleLine = true
    ellipsize = TextUtils.TruncateAt.END
  }

  private var iconDrawable = icon

  override fun setIcon(icon: android.graphics.drawable.Drawable?) {
    iconDrawable = icon
    super.setIcon(icon)
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val available =
      if (View.MeasureSpec.getMode(widthMeasureSpec) == View.MeasureSpec.UNSPECIFIED) Int.MAX_VALUE
      else View.MeasureSpec.getSize(widthMeasureSpec)
    // Each label with the icon, then without it, before falling back to the next, shorter label.
    val candidates = labels.flatMap { listOf(it to true, it to false) }
    val (label, showIcon) =
      candidates.firstOrNull { (label, icon) -> paint.measureText(label) + chrome(icon) <= available } ?: candidates.last()
    if (text?.toString() != label) text = label
    if (showIcon != (icon != null)) super.setIcon(if (showIcon) iconDrawable else null)
    // M3 button padding: 24dp on both sides, or 16dp before a leading icon.
    setPaddingRelative(context.dp(if (showIcon) 16f else 24f), paddingTop, context.dp(24f), paddingBottom)
    super.onMeasure(widthMeasureSpec, heightMeasureSpec)
  }

  /** Horizontal space besides the label: padding, and the icon with its gap. */
  private fun chrome(withIcon: Boolean): Int =
    if (withIcon) context.dp(16f + 24f) + iconSize + iconPadding else context.dp(24f + 24f)
}
