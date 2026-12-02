package com.margelo.nitro.sbcontrols

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.SweepGradient
import com.google.android.material.color.MaterialColors

/**
 * A round color swatch with a checkerboard behind translucent colors. With [ring] it draws a hue
 * ring around the color, which marks the swatch that opens the picker.
 */
internal class SwatchView(context: Context, private val ring: Boolean = false) : android.view.View(context) {
  var color: Int = Color.BLACK
    set(value) {
      field = value
      invalidate()
    }
  var diameterDp = 32f

  private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
  private val outline = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
  private val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }

  init {
    isClickable = true
    isFocusable = true
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val size = context.dp(diameterDp)
    setMeasuredDimension(resolveSize(size, widthMeasureSpec), resolveSize(size, heightMeasureSpec))
  }

  override fun onDraw(canvas: Canvas) {
    val cx = width / 2f
    val cy = height / 2f
    var radius = minOf(width, height) / 2f
    val density = resources.displayMetrics.density
    if (ring) {
      val ringWidth = 3 * density
      ringPaint.strokeWidth = ringWidth
      ringPaint.shader = SweepGradient(cx, cy, intArrayOf(Color.RED, Color.YELLOW, Color.GREEN, Color.CYAN, Color.BLUE, Color.MAGENTA, Color.RED), null)
      canvas.drawCircle(cx, cy, radius - ringWidth / 2, ringPaint)
      radius -= ringWidth + 2 * density
    }
    canvas.save()
    val clip = android.graphics.Path().apply { addCircle(cx, cy, radius, android.graphics.Path.Direction.CW) }
    canvas.clipPath(clip)
    if (Color.alpha(color) < 255) Checkerboard.draw(canvas, cx - radius, cy - radius, cx + radius, cy + radius, 4 * density)
    fill.color = color
    canvas.drawCircle(cx, cy, radius, fill)
    canvas.restore()
    outline.strokeWidth = density
    outline.color = MaterialColors.getColor(this, com.google.android.material.R.attr.colorOutlineVariant, Color.GRAY)
    canvas.drawCircle(cx, cy, radius, outline)
  }

  override fun setEnabled(enabled: Boolean) {
    super.setEnabled(enabled)
    alpha = if (enabled) 1f else 0.38f
  }

  override fun setPressed(pressed: Boolean) {
    super.setPressed(pressed)
    scaleX = if (pressed) 0.9f else 1f
    scaleY = scaleX
  }
}
