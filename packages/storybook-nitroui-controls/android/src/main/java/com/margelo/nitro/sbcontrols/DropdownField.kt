package com.margelo.nitro.sbcontrols

import android.content.Context
import android.text.InputType
import com.google.android.material.textfield.MaterialAutoCompleteTextView
import com.google.android.material.textfield.TextInputLayout
import kotlin.math.ceil

/**
 * An M3 exposed dropdown menu: an outlined, read-only field with a dropdown arrow.
 * Built from the default outlined TextInputLayout, as the ExposedDropdownMenu style does.
 * The placeholder shows inside the empty field rather than as a floating label, like the iOS menu button.
 */
internal class DropdownField(context: Context) : TextInputLayout(context) {
  val field = MaterialAutoCompleteTextView(this.context)

  init {
    endIconMode = END_ICON_DROPDOWN_MENU
    isHintEnabled = false
    field.inputType = InputType.TYPE_NULL
    field.isSingleLine = true
    field.ellipsize = android.text.TextUtils.TruncateAt.END
    addView(field)
    // A programmatic AutoCompleteTextView does not get the outlined box's text padding from a style.
    val horizontal = context.dp(16f)
    val vertical = context.dp(16f)
    field.setPaddingRelative(horizontal, vertical, 0, vertical)
  }

  var placeholder: String = ""
    set(value) {
      field = value
      this.field.hint = value
    }

  private var fitTexts: List<String> = emptyList()

  /** Makes the field wide enough for the longest of [texts], so options and the placeholder are not cut off. */
  fun fitTo(texts: List<String>) {
    fitTexts = texts
    requestLayout()
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    // Measure here, once the text appearance is final.
    val widest = fitTexts.maxOfOrNull { field.paint.measureText(it) } ?: 0f
    // The end icon is added as end padding only after the first layout pass, so reserve its width.
    val end = maxOf(field.compoundPaddingEnd, context.dp(52f))
    field.minWidth = ceil(widest + field.compoundPaddingStart + end + context.dp(4f)).toInt()
    super.onMeasure(widthMeasureSpec, heightMeasureSpec)
  }
}
