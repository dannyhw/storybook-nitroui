package com.margelo.nitro.sbcontrols

import android.content.Context
import android.text.InputType
import android.view.Gravity
import android.view.inputmethod.EditorInfo
import android.widget.LinearLayout
import com.google.android.material.button.MaterialButton
import com.google.android.material.textfield.TextInputEditText
import com.google.android.material.textfield.TextInputLayout

/** An outlined number field between tonal - and + buttons. */
internal class StepperFieldView(context: Context) : LinearLayout(context) {
  val decrement: MaterialButton = tonalButton(context, "−")
  val increment: MaterialButton = tonalButton(context, "+")
  val layout = TextInputLayout(context)
  val field = TextInputEditText(layout.context)

  init {
    orientation = HORIZONTAL
    gravity = Gravity.CENTER_VERTICAL
    field.inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL or InputType.TYPE_NUMBER_FLAG_SIGNED
    field.imeOptions = EditorInfo.IME_ACTION_DONE
    field.gravity = Gravity.CENTER
    field.setSingleLine()
    layout.addView(field)
    val buttonSize = context.dp(48f)
    for (button in listOf(decrement, increment)) {
      button.minWidth = buttonSize
      button.minimumWidth = buttonSize
      button.setPadding(0, 0, 0, 0)
      button.cornerRadius = buttonSize / 2
      button.textSize = 20f
    }
    addView(decrement, LayoutParams(buttonSize, buttonSize))
    val fieldParams = LayoutParams(context.dp(96f), LayoutParams.WRAP_CONTENT)
    fieldParams.marginStart = context.dp(8f)
    fieldParams.marginEnd = context.dp(8f)
    addView(layout, fieldParams)
    addView(increment, LayoutParams(buttonSize, buttonSize))
  }
}
