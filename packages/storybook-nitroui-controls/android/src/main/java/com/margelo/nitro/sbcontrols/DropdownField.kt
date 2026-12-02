package com.margelo.nitro.sbcontrols

import android.content.Context
import android.text.InputType
import com.google.android.material.textfield.MaterialAutoCompleteTextView
import com.google.android.material.textfield.TextInputLayout

/**
 * An M3 exposed dropdown menu: an outlined, read-only field with a dropdown arrow.
 * Built from the default outlined TextInputLayout, as the ExposedDropdownMenu style does.
 */
internal class DropdownField(context: Context) : TextInputLayout(context) {
  val field = MaterialAutoCompleteTextView(this.context)

  init {
    endIconMode = END_ICON_DROPDOWN_MENU
    field.inputType = InputType.TYPE_NULL
    field.isSingleLine = true
    field.minWidth = context.dp(180f)
    addView(field)
  }
}
