package com.margelo.nitro.sbcontrols

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ComposeShader
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.RectF
import android.graphics.Shader
import android.view.MotionEvent
import android.view.View

/** The saturation (x) and brightness (y) square of the color picker, for one hue. */
internal class SaturationValueView(context: Context, private val onChange: (saturation: Float, value: Float) -> Unit) : View(context) {
  var hue = 0f
    set(value) {
      field = value
      shaderHue = -1f
      invalidate()
    }
  var saturation = 1f
  var brightness = 1f

  private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val thumb = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
  private var shaderHue = -1f
  private val rect = RectF()

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val width = MeasureSpec.getSize(widthMeasureSpec)
    setMeasuredDimension(width, context.dp(180f))
  }

  override fun onDraw(canvas: Canvas) {
    val corner = 12 * resources.displayMetrics.density
    rect.set(0f, 0f, width.toFloat(), height.toFloat())
    if (shaderHue != hue) {
      val pure = Color.HSVToColor(floatArrayOf(hue, 1f, 1f))
      val horizontal = LinearGradient(0f, 0f, width.toFloat(), 0f, Color.WHITE, pure, Shader.TileMode.CLAMP)
      val vertical = LinearGradient(0f, 0f, 0f, height.toFloat(), Color.TRANSPARENT, Color.BLACK, Shader.TileMode.CLAMP)
      paint.shader = ComposeShader(horizontal, vertical, PorterDuff.Mode.SRC_OVER)
      shaderHue = hue
    }
    canvas.drawRoundRect(rect, corner, corner, paint)
    val x = saturation * width
    val y = (1 - brightness) * height
    val density = resources.displayMetrics.density
    thumb.strokeWidth = 3 * density
    thumb.color = Color.WHITE
    canvas.drawCircle(x, y, 9 * density, thumb)
    thumb.strokeWidth = density
    thumb.color = Color.argb(80, 0, 0, 0)
    canvas.drawCircle(x, y, 10.5f * density, thumb)
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    shaderHue = -1f
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    parent?.requestDisallowInterceptTouchEvent(true)
    saturation = (event.x / width).coerceIn(0f, 1f)
    brightness = 1 - (event.y / height).coerceIn(0f, 1f)
    invalidate()
    onChange(saturation, brightness)
    return true
  }
}
