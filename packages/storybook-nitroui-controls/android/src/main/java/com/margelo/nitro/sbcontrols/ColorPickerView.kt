package com.margelo.nitro.sbcontrols

import android.content.Context
import android.graphics.Color
import android.text.Editable
import android.text.InputFilter
import android.text.TextWatcher
import android.view.Gravity
import android.widget.LinearLayout
import com.google.android.material.chip.ChipGroup
import com.google.android.material.textfield.TextInputEditText
import com.google.android.material.textfield.TextInputLayout

/**
 * Android has no system color picker, so this draws one in Material style: a saturation and
 * brightness square, hue and alpha tracks, a preview, a hex field (#RRGGBB or #RRGGBBAA) and presets.
 */
internal class ColorPickerView(context: Context, initial: Int, private val supportsAlpha: Boolean, presets: List<Int>) : LinearLayout(context) {
  var color: Int = initial
    private set

  private val hsv = FloatArray(3)
  private var alphaValue = if (supportsAlpha) Color.alpha(initial) / 255f else 1f
  private val square = SaturationValueView(context) { s, v ->
    hsv[1] = s
    hsv[2] = v
    update(fromText = false)
  }
  private val hue = GradientBar(context, isHue = true) { position ->
    hsv[0] = position * 360f
    square.hue = hsv[0]
    update(fromText = false)
  }
  private val alpha = GradientBar(context, isHue = false) { position ->
    alphaValue = position
    update(fromText = false)
  }
  private val preview = SwatchView(context)
  private val hexLayout = TextInputLayout(context)
  private val hexField = TextInputEditText(hexLayout.context)
  private var editingText = false

  init {
    orientation = VERTICAL
    val padding = context.dp(20f)
    setPadding(padding, context.dp(8f), padding, 0)
    Color.colorToHSV(initial, hsv)
    square.hue = hsv[0]
    addView(square, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))
    addView(hue, spaced(LayoutParams.MATCH_PARENT))
    if (supportsAlpha) addView(alpha, spaced(LayoutParams.MATCH_PARENT))

    val row = LinearLayout(context)
    row.orientation = HORIZONTAL
    row.gravity = Gravity.CENTER_VERTICAL
    preview.diameterDp = 40f
    row.addView(preview)
    hexLayout.hint = "Hex"
    hexField.filters = arrayOf(InputFilter.LengthFilter(9))
    hexField.isSingleLine = true
    hexLayout.addView(hexField)
    val hexParams = LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f)
    hexParams.marginStart = context.dp(16f)
    row.addView(hexLayout, hexParams)
    addView(row, spaced(LayoutParams.MATCH_PARENT))

    if (presets.isNotEmpty()) {
      val group = ChipGroup(context)
      group.chipSpacingHorizontal = context.dp(8f)
      group.chipSpacingVertical = context.dp(8f)
      for (preset in presets) {
        val swatch = SwatchView(context)
        swatch.color = preset
        swatch.setOnClickListener { select(preset) }
        group.addView(swatch)
      }
      addView(group, spaced(LayoutParams.MATCH_PARENT))
    }

    hexField.addTextChangedListener(
      object : TextWatcher {
        override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}

        override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}

        override fun afterTextChanged(s: Editable?) {
          if (editingText) return
          val parsed = Rgba.parseHex(s?.toString() ?: "") ?: return
          select(parsed, fromText = true)
        }
      },
    )
    update(fromText = false)
  }

  private fun spaced(width: Int): LayoutParams {
    val params = LayoutParams(width, LayoutParams.WRAP_CONTENT)
    params.topMargin = context.dp(16f)
    return params
  }

  private fun select(argb: Int, fromText: Boolean = false) {
    Color.colorToHSV(argb, hsv)
    if (supportsAlpha) alphaValue = Color.alpha(argb) / 255f
    square.hue = hsv[0]
    update(fromText)
  }

  private fun update(fromText: Boolean) {
    val rgb = Color.HSVToColor(hsv)
    color = (rgb and 0x00ffffff) or ((alphaValue * 255).toInt().coerceIn(0, 255) shl 24)
    square.saturation = hsv[1]
    square.brightness = hsv[2]
    square.invalidate()
    hue.position = hsv[0] / 360f
    alpha.color = rgb
    alpha.position = alphaValue
    preview.color = color
    if (!fromText) {
      editingText = true
      hexField.setText(Rgba.hex(color, supportsAlpha))
      editingText = false
    }
  }
}
