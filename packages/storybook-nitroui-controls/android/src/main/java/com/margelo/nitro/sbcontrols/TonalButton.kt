package com.margelo.nitro.sbcontrols

import android.content.Context
import android.content.res.ColorStateList
import com.google.android.material.button.MaterialButton
import com.google.android.material.color.MaterialColors

/**
 * An M3 filled tonal button. Built from the default MaterialButton with theme colors, because a
 * module compiled into the NitroUI runtime library cannot ship style resources of its own.
 */
internal fun tonalButton(context: Context, text: String): MaterialButton {
  val button = MaterialButton(context)
  button.text = text
  val container = MaterialColors.getColor(context, com.google.android.material.R.attr.colorSecondaryContainer, 0)
  val onContainer = MaterialColors.getColor(context, com.google.android.material.R.attr.colorOnSecondaryContainer, 0)
  button.backgroundTintList = ColorStateList(
    arrayOf(intArrayOf(-android.R.attr.state_enabled), intArrayOf()),
    intArrayOf(MaterialColors.compositeARGBWithAlpha(onContainer, 31), container),
  )
  button.setTextColor(
    ColorStateList(
      arrayOf(intArrayOf(-android.R.attr.state_enabled), intArrayOf()),
      intArrayOf(MaterialColors.compositeARGBWithAlpha(onContainer, 97), onContainer),
    ),
  )
  button.insetTop = 0
  button.insetBottom = 0
  return button
}
