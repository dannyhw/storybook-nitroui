package com.margelo.nitro.sbcontrols

import android.content.res.ColorStateList
import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.drawable.Drawable

/**
 * The calendar or clock mark on the date picker button, drawn in code: Material ships these icons
 * only as private resources, which could be renamed in any release. Drawn on a 24-unit grid like
 * Material icons, and tinted by the button's `iconTint`.
 */
internal class PickerIcon(private val clock: Boolean) : Drawable() {
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeCap = Paint.Cap.ROUND
    strokeJoin = Paint.Join.ROUND
  }
  private var tint: ColorStateList? = null
  private val rect = RectF()

  override fun draw(canvas: Canvas) {
    val unit = bounds.width() / 24f
    canvas.save()
    canvas.translate(bounds.left.toFloat(), bounds.top.toFloat())
    canvas.scale(unit, unit)
    paint.strokeWidth = 2f
    if (clock) {
      canvas.drawCircle(12f, 12f, 9f, paint)
      canvas.drawLine(12f, 7f, 12f, 12f, paint)
      canvas.drawLine(12f, 12f, 15.5f, 14f, paint)
    } else {
      rect.set(3f, 5f, 21f, 21f)
      canvas.drawRoundRect(rect, 2f, 2f, paint)
      canvas.drawLine(3f, 10f, 21f, 10f, paint)
      canvas.drawLine(8f, 3f, 8f, 6f, paint)
      canvas.drawLine(16f, 3f, 16f, 6f, paint)
    }
    canvas.restore()
  }

  override fun setTintList(tint: ColorStateList?) {
    this.tint = tint
    updateColor()
  }

  override fun isStateful() = tint?.isStateful == true

  override fun onStateChange(state: IntArray): Boolean = updateColor()

  private fun updateColor(): Boolean {
    val color = tint?.getColorForState(state, tint!!.defaultColor) ?: return false
    if (color == paint.color) return false
    paint.color = color
    invalidateSelf()
    return true
  }

  override fun getIntrinsicWidth() = -1

  override fun getIntrinsicHeight() = -1

  override fun setAlpha(alpha: Int) {
    paint.alpha = alpha
    invalidateSelf()
  }

  override fun setColorFilter(colorFilter: ColorFilter?) {
    paint.colorFilter = colorFilter
    invalidateSelf()
  }

  @Deprecated("Deprecated in Java")
  override fun getOpacity() = PixelFormat.TRANSLUCENT
}
