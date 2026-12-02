package com.margelo.nitro.sbcontrols

import android.annotation.SuppressLint
import android.os.Handler
import android.os.Looper
import android.view.MotionEvent
import android.view.View

/** Calls [action] on tap, and repeatedly while the view is held, accelerating like UIStepper. */
@SuppressLint("ClickableViewAccessibility")
internal fun View.repeatOnHold(action: () -> Unit) {
  val handler = Handler(Looper.getMainLooper())
  var delay = 400L
  val tick = object : Runnable {
    override fun run() {
      action()
      delay = maxOf(50L, (delay * 0.8).toLong())
      handler.postDelayed(this, delay)
    }
  }
  setOnTouchListener { view, event ->
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> if (view.isEnabled) {
        view.isPressed = true
        action()
        delay = 400L
        handler.postDelayed(tick, delay)
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        view.isPressed = false
        handler.removeCallbacks(tick)
        if (event.actionMasked == MotionEvent.ACTION_UP) view.performClick()
      }
    }
    true
  }
}
