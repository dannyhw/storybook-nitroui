package com.margelo.nitro.sbcontrols

import android.graphics.Color

/** Converts between 0xRRGGBBAA numbers from JavaScript and Android ARGB ints. */
internal object Rgba {
  fun toArgb(rgba: Double): Int {
    val value = rgba.toLong() and 0xffffffffL
    return ((value ushr 8) or ((value and 0xff) shl 24)).toInt()
  }

  fun fromArgb(argb: Int): Double {
    val value = argb.toLong() and 0xffffffffL
    return (((value shl 8) and 0xffffff00L) or ((value ushr 24) and 0xff)).toDouble()
  }

  fun hex(argb: Int, withAlpha: Boolean): String {
    val rgb = String.format("%06X", argb and 0xffffff)
    return if (withAlpha) "#$rgb" + String.format("%02X", Color.alpha(argb)) else "#$rgb"
  }

  /** Parses `#rgb`, `#rrggbb` or `#rrggbbaa` (CSS order, alpha last). */
  fun parseHex(text: String): Int? {
    var hex = text.trim().removePrefix("#")
    if (hex.length == 3 || hex.length == 4) hex = hex.map { "$it$it" }.joinToString("")
    if (hex.length == 6) hex += "FF"
    if (hex.length != 8 || hex.any { Character.digit(it, 16) < 0 }) return null
    return toArgb(hex.toLong(16).toDouble())
  }
}
