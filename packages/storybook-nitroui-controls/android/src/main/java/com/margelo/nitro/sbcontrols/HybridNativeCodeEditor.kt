package com.margelo.nitro.sbcontrols

import android.annotation.SuppressLint
import android.graphics.Typeface
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.util.TypedValue
import android.view.ActionMode
import android.view.Menu
import android.view.MenuItem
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

  override var readOnly: Boolean = false
    set(value) {
      if (field == value) return
      field = value
      // TYPE_NULL keeps the keyboard away; text stays selectable (long press, Copy). TYPE_NULL makes
      // the view single-line, so multi-line wrapping is restored after it.
      editor.inputType = if (value) InputType.TYPE_NULL else EDITABLE_INPUT
      editor.isSingleLine = false
      editor.setHorizontallyScrolling(false)
      editor.setTextIsSelectable(value)
      editor.showSoftInputOnFocus = !value
      // The selection menu would still offer Cut and Paste on an EditText; only Copy, Share and Select all stay.
      editor.customSelectionActionModeCallback = if (value) ReadOnlySelection else null
      editor.customInsertionActionModeCallback = if (value) ReadOnlySelection else null
      // setTextIsSelectable(false) also clears these.
      if (!value) {
        editor.isFocusableInTouchMode = true
        editor.isFocusable = true
        editor.isClickable = true
        editor.isLongClickable = true
      }
      nativeState.layoutNode.markDirty()
    }

  override fun setOnTextChange(listener: Callback<(text: String) -> Unit>?) {
    this.listener = listener
  }

  private object ReadOnlySelection : ActionMode.Callback {
    override fun onCreateActionMode(mode: ActionMode, menu: Menu) = true
    override fun onPrepareActionMode(mode: ActionMode, menu: Menu): Boolean {
      menu.removeItem(android.R.id.cut)
      menu.removeItem(android.R.id.paste)
      menu.removeItem(android.R.id.pasteAsPlainText)
      return true
    }
    override fun onActionItemClicked(mode: ActionMode, item: MenuItem) = false
    override fun onDestroyActionMode(mode: ActionMode) = Unit
  }

  companion object : HybridNativeCodeEditorSpec.Companion {
    private const val EDITABLE_INPUT =
      InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS

    @SuppressLint("ClickableViewAccessibility")
    override fun constructor(): HybridNativeCodeEditor {
      val context = AndroidHost.context
      val editor = EditText(context)
      editor.background = null
      editor.typeface = Typeface.MONOSPACE
      editor.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
      editor.gravity = Gravity.TOP or Gravity.START
      editor.inputType = EDITABLE_INPUT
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
