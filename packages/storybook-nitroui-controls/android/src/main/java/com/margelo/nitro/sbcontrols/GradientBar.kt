package com.margelo.nitro.sbcontrols

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Shader
import android.view.MotionEvent
import android.view.View

/** A horizontal track for hue (0 to 360) or alpha (0 to 1) with a round thumb. */
internal class GradientBar(context: Context, private val isHue: Boolean, private val onChange: (Float) -> Unit) : View(context) {
  /** 0 to 1 along the track. */
  var position = 0f
    set(value) {
      field = value.coerceIn(0f, 1f)
      invalidate()
    }
  /** The opaque color an alpha track fades to. */
  var color = Color.BLACK
    set(value) {
      field = value
      invalidate()
    }

  private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val thumb = Paint(Paint.ANTI_ALIAS_FLAG)
  private val rect = RectF()
  private val clip = Path()

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), context.dp(28f))
  }

  override fun onDraw(canvas: Canvas) {
    val density = resources.displayMetrics.density
    val radius = height / 2f
    rect.set(0f, 0f, width.toFloat(), height.toFloat())
    paint.shader =
      if (isHue) {
        val colors = IntArray(7) { Color.HSVToColor(floatArrayOf(it * 60f, 1f, 1f)) }
        LinearGradient(radius, 0f, width - radius, 0f, colors, null, Shader.TileMode.CLAMP)
      } else {
        val opaque = color or 0xff000000.toInt()
        LinearGradient(radius, 0f, width - radius, 0f, opaque and 0x00ffffff, opaque, Shader.TileMode.CLAMP)
      }
    if (!isHue) {
      canvas.save()
      clip.reset()
      clip.addRoundRect(rect, radius, radius, Path.Direction.CW)
      canvas.clipPath(clip)
      Checkerboard.draw(canvas, 0f, 0f, width.toFloat(), height.toFloat(), 6 * density)
      canvas.restore()
    }
    canvas.drawRoundRect(rect, radius, radius, paint)
    val x = radius + position * (width - 2 * radius)
    thumb.style = Paint.Style.FILL
    thumb.color = Color.WHITE
    thumb.setShadowLayer(2 * density, 0f, density, Color.argb(90, 0, 0, 0))
    canvas.drawCircle(x, radius, radius - 3 * density, thumb)
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    parent?.requestDisallowInterceptTouchEvent(true)
    val radius = height / 2f
    position = ((event.x - radius) / (width - 2 * radius))
    onChange(position)
    return true
  }
}
