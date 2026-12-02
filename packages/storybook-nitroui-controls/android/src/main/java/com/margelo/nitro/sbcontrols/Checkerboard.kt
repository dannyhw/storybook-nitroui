package com.margelo.nitro.sbcontrols

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint

/** Draws the light gray checkerboard shown behind translucent colors. */
internal object Checkerboard {
  private val light = Paint().apply { color = Color.WHITE }
  private val dark = Paint().apply { color = Color.rgb(204, 204, 204) }

  fun draw(canvas: Canvas, left: Float, top: Float, right: Float, bottom: Float, cell: Float) {
    canvas.drawRect(left, top, right, bottom, light)
    var row = 0
    var y = top
    while (y < bottom) {
      var x = left + if (row % 2 == 0) 0f else cell
      while (x < right) {
        canvas.drawRect(x, y, minOf(x + cell, right), minOf(y + cell, bottom), dark)
        x += cell * 2
      }
      y += cell
      row++
    }
  }
}
