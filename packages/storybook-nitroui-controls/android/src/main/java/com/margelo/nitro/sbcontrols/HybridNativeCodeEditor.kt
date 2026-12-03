package com.margelo.nitro.sbcontrols

import android.annotation.SuppressLint
import android.graphics.Typeface
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.widget.EditText
import com.margelo.nitro.core.Callback
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

class HybridNativeCodeEditor
private constructor(
  private val editor: EditText,
  private val frame: ControlFrame,
  override val nativeState: ViewState,
) : HybridNativeCodeEditorSpec(), NativeView, ViewOperations by nativeState {
  private var listener: Callback<(text: String) -> Unit>? = null
  private var updating = false

  init {
    nativeState.bind(this)
    frame.show(editor, fill = true)
    editor.addTextChangedListener(object : TextWatcher {
      override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
      override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) = Unit
      override fun afterTextChanged(s: Editable?) {
        nativeState.layoutNode.markDirty()
        if (!updating) listener.emit(s?.toString() ?: "")
      }
    })
  }

  override var text: String
    get() = editor.text?.toString() ?: ""
    set(value) {
      if (text == value) return
      updating = true
      editor.setText(value)
      updating = false
    }

  override val isFocused: Boolean
    get() = editor.isFocused

  override var textColor: Double = 0.0
    set(value) {
      field = value
      editor.setTextColor(Rgba.toArgb(value))
    }

  override var fontSize: Double = 13.0
    set(value) {
      field = value
      editor.setTextSize(TypedValue.COMPLEX_UNIT_SP, value.toFloat())
      nativeState.layoutNode.markDirty()
    }

  override var enabled: Boolean = true
    set(value) {
      field = value
      editor.isEnabled = value
      editor.alpha = if (value) 1f else 0.5f
    }

  override fun setOnTextChange(listener: Callback<(text: String) -> Unit>?) {
    this.listener = listener
  }

  companion object : HybridNativeCodeEditorSpec.Companion {
    @SuppressLint("ClickableViewAccessibility")
    override fun constructor(): HybridNativeCodeEditor {
      val context = AndroidHost.context
      val editor = EditText(context)
      editor.background = null
      editor.typeface = Typeface.MONOSPACE
      editor.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
      editor.gravity = Gravity.TOP or Gravity.START
      editor.inputType =
        InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
      editor.setHorizontallyScrolling(false)
      editor.isVerticalScrollBarEnabled = true
      editor.minLines = 1
      editor.setPadding(context.dp(10f), context.dp(8f), context.dp(10f), context.dp(8f))
      // Inside the scrolling addons panel: keep the drag while the editor itself can still scroll.
      editor.setOnTouchListener { view, event ->
        if (event.actionMasked == MotionEvent.ACTION_DOWN || event.actionMasked == MotionEvent.ACTION_MOVE) {
          val scrollable = view.canScrollVertically(1) || view.canScrollVertically(-1)
          view.parent?.requestDisallowInterceptTouchEvent(scrollable)
        }
        false
      }
      val frame = ControlFrame(context)
      return HybridNativeCodeEditor(editor, frame, ViewState(frame, contentMeasure(editor, fillWidth = true)))
    }
  }
}
