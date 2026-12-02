package com.margelo.nitro.sbcontrols

import kotlin.math.roundToLong

/** Clamps and snaps a value to `minimum + k * step` inside `minimum..maximum`. */
internal data class SteppedValue(val minimum: Double, val maximum: Double, val step: Double) {
  fun clamp(value: Double): Double = if (minimum > maximum) minimum else value.coerceIn(minimum, maximum)

  fun snap(value: Double): Double {
    val clamped = clamp(value)
    if (step <= 0 || !minimum.isFinite()) return clamped
    val steps = Math.round((clamped - minimum) / step).toDouble()
    return clamp(cleanNumber(minimum + steps * step))
  }

  /** Whether the M3 Slider accepts [step] as its stepSize for this range. */
  val stepDividesRange: Boolean
    get() {
      if (step <= 0) return false
      val count = (maximum - minimum) / step
      return kotlin.math.abs(count - Math.round(count)) < 1e-6
    }
}

/** Rounds away floating point noise such as 0.30000000000000004. */
internal fun cleanNumber(value: Double): Double =
  if (!value.isFinite() || kotlin.math.abs(value) > 1e6) value else (value * 1e9).roundToLong() / 1e9
