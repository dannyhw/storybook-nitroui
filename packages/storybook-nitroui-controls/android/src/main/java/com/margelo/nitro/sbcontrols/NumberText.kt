package com.margelo.nitro.sbcontrols

import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.text.ParsePosition
import java.util.Locale

/** Formats and parses the numbers shown in number fields, in the current locale. */
internal object NumberText {
  private fun formatter(): DecimalFormat =
    DecimalFormat("0.######", DecimalFormatSymbols.getInstance(Locale.getDefault()))

  fun format(value: Double): String = if (value.isFinite()) formatter().format(cleanNumber(value)) else value.toString()

  /** Accepts the locale's decimal separator and a plain `.`. */
  fun parse(text: String): Double? {
    val trimmed = text.trim()
    if (trimmed.isEmpty() || trimmed == "-") return null
    val position = ParsePosition(0)
    val number = formatter().parse(trimmed, position)
    if (number != null && position.index == trimmed.length) return number.toDouble()
    return trimmed.replace(',', '.').toDoubleOrNull()
  }
}
