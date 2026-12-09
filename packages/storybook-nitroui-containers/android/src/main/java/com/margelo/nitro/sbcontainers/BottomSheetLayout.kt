package com.margelo.nitro.sbcontainers

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.graphics.Color
import android.graphics.Rect
import android.text.InputType
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.coordinatorlayout.widget.CoordinatorLayout
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.google.android.material.bottomsheet.BottomSheetBehavior
import com.google.android.material.bottomsheet.BottomSheetDragHandleView
import com.google.android.material.color.MaterialColors
import com.google.android.material.shape.MaterialShapeDrawable
import com.google.android.material.shape.ShapeAppearanceModel
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * A Material 3 standard (non-modal) bottom sheet: a [CoordinatorLayout] that fills its frame and holds one sheet
 * driven by [BottomSheetBehavior]. It draws no scrim, and touches outside the sheet fall through to the views
 * behind it.
 */
@SuppressLint("ViewConstructor")
class BottomSheetLayout(context: Context) : CoordinatorLayout(context) {
  val content = SheetContentLayout(context)

  var onDetentChange: ((SheetDetent) -> Unit)? = null
  var onDismiss: (() -> Unit)? = null
  var onCoveredHeightChange: ((Double) -> Unit)? = null
  var onContentSizeChange: ((Double, Double) -> Unit)? = null

  private val density = resources.displayMetrics.density
  private val sheet = FrameLayout(context)
  private val column = LinearLayout(context)
  private val header = LinearLayout(context)
  private val titleView = TextView(context)
  private val behavior = ContentScrollsFirstBehavior()

  private var isOpen = false
  private var allowed = listOf(SheetDetent.COLLAPSED, SheetDetent.MEDIUM, SheetDetent.LARGE)
  private var detent = SheetDetent.MEDIUM
  private var dismissible = false
  // Whether the sheet was let go from a drag since it last settled; only a drag to the collapsed position dismisses.
  private var dragged = false
  private var topInset = 0
  private var bottomInset = 0
  private var imeInset = 0
  /** How far the sheet is raised above its resting place for the keyboard, in pixels. */
  private var keyboardLift = 0
  private var removedMaterialImeCallback = false
  private var reportedCovered = -1.0
  private var reportedWidth = -1.0
  private var reportedHeight = -1.0
  private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
  private var touchDownX = 0f
  private var touchDownY = 0f
  private var dismissOnTouch = false
  private val focusListener = ViewTreeObserver.OnGlobalFocusChangeListener { _, focused ->
    configureReturnKey(focused)
    updateSoftInputMode(focused)
  }

  init {
    val corner = 28 * density
    val shape = ShapeAppearanceModel.builder().setTopLeftCornerSize(corner).setTopRightCornerSize(corner).build()
    val background = MaterialShapeDrawable(shape)
    background.fillColor = android.content.res.ColorStateList.valueOf(
      MaterialColors.getColor(context, com.google.android.material.R.attr.colorSurfaceContainerLow, Color.WHITE),
    )
    background.initializeElevationOverlay(context)
    sheet.background = background
    sheet.elevation = 3 * density

    column.orientation = LinearLayout.VERTICAL
    header.orientation = LinearLayout.VERTICAL
    header.gravity = Gravity.CENTER_HORIZONTAL
    // Material's handle is 48dp tall (a touch target), which leaves a large gap above the content. The header
    // drags the sheet anyway, so the handle gets iOS's 22pt header: 9dp, the 4dp bar, 9dp.
    val handle = BottomSheetDragHandleView(context)
    val handlePadding = (9 * density).roundToInt()
    handle.minimumHeight = 0
    handle.setPadding(handle.paddingLeft, handlePadding, handle.paddingRight, handlePadding)
    header.addView(handle, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    titleView.setTextAppearance(com.google.android.material.R.style.TextAppearance_Material3_TitleMedium)
    titleView.setTextColor(MaterialColors.getColor(context, com.google.android.material.R.attr.colorOnSurface, Color.BLACK))
    titleView.gravity = Gravity.CENTER
    titleView.visibility = View.GONE
    val titleParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
    titleParams.bottomMargin = (8 * density).roundToInt()
    header.addView(titleView, titleParams)
    column.addView(header, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    column.addView(content, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0))
    sheet.addView(column, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))

    behavior.isFitToContents = false
    behavior.halfExpandedRatio = 0.5f
    behavior.isHideable = true
    behavior.state = BottomSheetBehavior.STATE_HIDDEN
    behavior.addBottomSheetCallback(object : BottomSheetBehavior.BottomSheetCallback() {
      override fun onStateChanged(bottomSheet: View, newState: Int) = stateChanged(newState)
      override fun onSlide(bottomSheet: View, slideOffset: Float) {}
    })
    val params = LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
    params.behavior = behavior
    addView(sheet, params)

    ViewCompat.setOnApplyWindowInsetsListener(this) { _, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      val ime = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
      topInset = bars.top
      bottomInset = bars.bottom
      // Only a focused input inside the sheet lifts it above the keyboard.
      imeInset = if (sheet.findFocus() != null) max(0, ime - bars.bottom) else 0
      configureBehavior()
      applyKeyboard()
      insets
    }
  }

  private val defaultPanelColor = MaterialColors.getColor(context, com.google.android.material.R.attr.colorSurfaceContainerLow, Color.WHITE)

  /** Appearance that does not move the sheet by itself. Material standard sheets have no scrim to tap. */
  fun configure(mediumFraction: Double, panelColor: Int?) {
    val ratio = mediumFraction.coerceIn(0.2, 0.9).toFloat()
    if (behavior.halfExpandedRatio != ratio) behavior.halfExpandedRatio = ratio
    (sheet.background as? MaterialShapeDrawable)?.fillColor = android.content.res.ColorStateList.valueOf(panelColor ?: defaultPanelColor)
  }

  /** Applies the props of one React commit. */
  fun update(open: Boolean, detents: Array<SheetDetent>, requested: SheetDetent?, title: String?, dismissible: Boolean) {
    this.dismissible = dismissible
    val nextAllowed = if (detents.isEmpty()) SheetDetent.entries.toList() else SheetDetent.entries.filter { it in detents }
    val allowedChanged = nextAllowed != allowed
    allowed = nextAllowed
    titleView.text = title
    titleView.visibility = if (title == null) View.GONE else View.VISIBLE
    var target = requested ?: detent
    if (target !in allowed) target = nearestAllowed(target)
    configureBehavior()
    if (open != isOpen) {
      isOpen = open
      if (open) {
        detent = target
        behavior.isHideable = dismissible
        settleTo(target)
      } else {
        dismissKeyboard()
        behavior.isHideable = true
        behavior.state = BottomSheetBehavior.STATE_HIDDEN
        report(0)
      }
      return
    }
    if (open && (target != detent || allowedChanged)) {
      detent = target
      if (target == SheetDetent.COLLAPSED) dismissKeyboard()
      settleTo(target)
    }
    if (open) behavior.isHideable = dismissible
  }

  private val headerHeight: Int
    get() {
      if (header.measuredHeight == 0) header.measure(MeasureSpec.makeMeasureSpec(max(width, 1), MeasureSpec.EXACTLY), MeasureSpec.UNSPECIFIED)
      return header.measuredHeight
    }

  private fun configureBehavior() {
    behavior.peekHeight = max(headerHeight + (24 * density).roundToInt(), (64 * density).roundToInt()) + bottomInset
    behavior.expandedOffset = topInset + (8 * density).roundToInt()
  }

  /** The sheet's top edge in this layout when it rests at [detent], before any keyboard lift. */
  private fun restingTop(detent: SheetDetent): Int = when (detent) {
    SheetDetent.COLLAPSED -> height - behavior.peekHeight
    SheetDetent.MEDIUM -> (height * (1 - behavior.halfExpandedRatio)).roundToInt()
    SheetDetent.LARGE -> behavior.expandedOffset
  }

  private fun settleTo(target: SheetDetent) {
    // Grow the content before the sheet rises; a lowering sheet shrinks it once it settles.
    report(min(restingTop(target), currentTop()))
    behavior.state = target.toBehaviorState()
  }

  private fun currentTop(): Int = if (sheet.isLaidOut && isOpen) sheet.top else height

  private fun stateChanged(state: Int) {
    when (state) {
      BottomSheetBehavior.STATE_DRAGGING -> {
        dragged = true
        dismissKeyboard()
        report(min(restingTop(SheetDetent.LARGE), sheet.top), coveredTop = sheet.top)
      }
      BottomSheetBehavior.STATE_HIDDEN -> {
        dragged = false
        dismissKeyboard()
        if (isOpen) {
          isOpen = false
          onDismiss?.invoke()
        }
        report(0)
      }
      BottomSheetBehavior.STATE_COLLAPSED, BottomSheetBehavior.STATE_HALF_EXPANDED, BottomSheetBehavior.STATE_EXPANDED -> {
        val settled = SheetDetent.fromBehaviorState(state)
        val fromDrag = dragged
        dragged = false
        if (settled !in allowed) {
          if (settled == SheetDetent.COLLAPSED && fromDrag && dismissible && isOpen) {
            // Dragged closer to the collapsed position than to the lowest allowed detent: dismiss, as iOS does
            // when the sheet is let go past halfway below its lowest detent. A collapse requested any other way,
            // such as the drag handle's accessibility action, snaps back to the nearest allowed detent.
            behavior.isHideable = true
            behavior.state = BottomSheetBehavior.STATE_HIDDEN
            return
          }
          // Material always has three positions; snap from one the props exclude to the nearest allowed one.
          settleTo(nearestAllowed(settled))
          return
        }
        if (settled != detent) {
          detent = settled
          onDetentChange?.invoke(settled)
        }
        if (settled == SheetDetent.COLLAPSED) dismissKeyboard()
        report(sheet.top)
        applyKeyboard()
      }
    }
  }

  private fun nearestAllowed(detent: SheetDetent): SheetDetent {
    val target = restingTop(detent)
    return allowed.minByOrNull { kotlin.math.abs(restingTop(it) - target) } ?: detent
  }

  private fun applyKeyboard() {
    val room = max(0, sheet.top - behavior.expandedOffset)
    val lift = if (isOpen) min(imeInset, room) else 0
    if (lift != keyboardLift) {
      keyboardLift = lift
      sheet.animate().cancel()
      if (isOpen) {
        sheet.animate().translationY(-lift.toFloat()).setDuration(250).setInterpolator(android.view.animation.DecelerateInterpolator()).start()
      } else {
        sheet.translationY = 0f
      }
    }
    if (isOpen) report(sheet.top)
  }

  /**
   * Reports the content size for a sheet whose top edge is at [contentTop], and the covered height for [coveredTop].
   * A top of 0 when closed reports nothing covered.
   */
  private fun report(contentTop: Int, coveredTop: Int = contentTop) {
    val lift = keyboardLift
    val covered = if (isOpen) max(0, height - coveredTop + lift) / density.toDouble() else 0.0
    if (covered != reportedCovered) {
      reportedCovered = covered
      post { onCoveredHeightChange?.invoke(covered) }
    }
    if (!isOpen) return
    // The content runs from below the header to the keyboard, or to the navigation bar without one.
    val contentPixels = max(0, height - bottomInset - imeInset - (contentTop - lift) - headerHeight)
    val params = content.layoutParams
    if (params.height != contentPixels) {
      params.height = contentPixels
      content.layoutParams = params
    }
    val contentWidth = width / density.toDouble()
    val contentHeight = contentPixels / density.toDouble()
    if (contentWidth != reportedWidth || contentHeight != reportedHeight) {
      reportedWidth = contentWidth
      reportedHeight = contentHeight
      post { onContentSizeChange?.invoke(contentWidth, contentHeight) }
    }
  }

  // Keyboard dismissal.
  // TODO: NitroUI 0.4 has no keyboardDismissMode, return-key event or imeOptions for TextInput, so the sheet does
  // what a native form does for the inputs inside it.

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    viewTreeObserver.addOnGlobalFocusChangeListener(focusListener)
  }

  override fun onDetachedFromWindow() {
    viewTreeObserver.removeOnGlobalFocusChangeListener(focusListener)
    updateSoftInputMode(null)
    super.onDetachedFromWindow()
  }

  /**
   * The sheet lifts itself above the keyboard for its own inputs. With the window's default adjustPan, Android
   * would also pan the whole window to the focused input, and the sheet would end up too high. While an input
   * inside a sheet has focus, the window uses adjustResize, which with edge-to-edge only reports the keyboard
   * as insets; the previous mode comes back once the focus leaves the sheets.
   */
  private fun updateSoftInputMode(focused: View?) {
    val window = activity()?.window ?: return
    val inside = focused != null && focused.onCheckIsTextEditor() && isInsideSheet(focused)
    if (inside) {
      if (softInputOwners.isEmpty()) savedSoftInputMode = window.attributes.softInputMode
      softInputOwners.add(this)
      val mode = (window.attributes.softInputMode and WindowManager.LayoutParams.SOFT_INPUT_MASK_ADJUST.inv()) or
        WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
      if (window.attributes.softInputMode != mode) window.setSoftInputMode(mode)
    } else if (softInputOwners.remove(this) && softInputOwners.isEmpty()) {
      savedSoftInputMode?.let { window.setSoftInputMode(it) }
      savedSoftInputMode = null
    }
  }

  private fun activity(): Activity? {
    var current: Context? = context
    while (current is ContextWrapper) {
      if (current is Activity) return current
      current = current.baseContext
    }
    return null
  }

  /** The text input inside the sheet that has focus, if any. */
  private fun focusedEditor(): View? = sheet.findFocus()?.takeIf { it.onCheckIsTextEditor() }

  /** Hides the keyboard of a focused input inside the sheet and clears its focus. */
  fun dismissKeyboard() {
    val editor = focusedEditor() ?: return
    context.getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(editor.windowToken, 0)
    // In touch mode, clearing focus leaves no view focused, so no other input takes the keyboard.
    editor.clearFocus()
  }

  /**
   * This layout fills the screen above the content behind the sheet, so it sees every touch first. While an
   * input inside the sheet has focus, a tap or a drag anywhere else hides the keyboard: elsewhere in the sheet,
   * on the story or on the bottom bar. Touches on a text input move the caret or the focus instead.
   */
  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        touchDownX = event.rawX
        touchDownY = event.rawY
        dismissOnTouch = focusedEditor() != null && !isOverTextEditor(rootView, event.rawX.toInt(), event.rawY.toInt())
      }
      MotionEvent.ACTION_MOVE -> if (dismissOnTouch && hypot(event.rawX - touchDownX, event.rawY - touchDownY) > touchSlop) {
        dismissOnTouch = false
        dismissKeyboard()
      }
      MotionEvent.ACTION_UP -> if (dismissOnTouch) {
        dismissOnTouch = false
        post { dismissKeyboard() }
      }
      MotionEvent.ACTION_CANCEL -> dismissOnTouch = false
    }
    val handled = super.dispatchTouchEvent(event)
    // A touch outside the sheet goes to the views behind it, so this layout sees no more of it.
    if (event.actionMasked == MotionEvent.ACTION_DOWN && !handled && dismissOnTouch) {
      dismissOnTouch = false
      dismissKeyboard()
    }
    return handled
  }

  private val hitRect = Rect()

  private fun isOverTextEditor(view: View, x: Int, y: Int): Boolean {
    if (view.visibility != View.VISIBLE || !view.getGlobalVisibleRect(hitRect) || !hitRect.contains(x, y)) return false
    if (view.onCheckIsTextEditor()) return true
    if (view is ViewGroup) {
      for (index in view.childCount - 1 downTo 0) {
        if (isOverTextEditor(view.getChildAt(index), x, y)) return true
      }
    }
    return false
  }

  /** A single-line input inside the sheet gets a Done key that hides the keyboard, like a native form. */
  private fun configureReturnKey(focused: View?) {
    val editor = focused as? EditText ?: return
    if (!isInsideSheet(editor) || editor.inputType and InputType.TYPE_TEXT_FLAG_MULTI_LINE != 0) return
    editor.setOnEditorActionListener { _, actionId, event ->
      val enter = event?.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_DOWN
      if (actionId == EditorInfo.IME_ACTION_DONE || enter) {
        dismissKeyboard()
        true
      } else {
        false
      }
    }
    val options = (editor.imeOptions and EditorInfo.IME_MASK_ACTION.inv()) or EditorInfo.IME_ACTION_DONE
    if (editor.imeOptions != options) {
      editor.imeOptions = options
      context.getSystemService(InputMethodManager::class.java)?.restartInput(editor)
    }
  }

  private fun isInsideSheet(view: View): Boolean {
    var current: View? = view
    while (current != null) {
      if (current === sheet) return true
      current = current.parent as? View
    }
    return false
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    super.onLayout(changed, l, t, r, b)
    // BottomSheetBehavior installs an IME animation callback on the sheet in its first layout. It animates the
    // sheet's translationY with the keyboard and resets it to 0 at the end, which undoes the keyboard lift
    // below. The lift here only applies to inputs inside the sheet, so remove Material's callback.
    if (!removedMaterialImeCallback && sheet.isLaidOut) {
      removedMaterialImeCallback = true
      ViewCompat.setWindowInsetsAnimationCallback(sheet, null)
    }
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    if (isOpen) post { report(if (behavior.state == BottomSheetBehavior.STATE_DRAGGING) sheet.top else restingTop(detent)) }
  }
}

/**
 * Content that can scroll scrolls at every detent, as on iOS: Material would raise the sheet to its full height
 * before the content moved. At the top of its content, dragging down still lowers the sheet.
 */
private class ContentScrollsFirstBehavior : BottomSheetBehavior<FrameLayout>() {
  override fun onNestedPreScroll(
    coordinatorLayout: CoordinatorLayout,
    child: FrameLayout,
    target: View,
    dx: Int,
    dy: Int,
    consumed: IntArray,
    type: Int,
  ) {
    if (dy > 0 && target.isScrollable()) return
    super.onNestedPreScroll(coordinatorLayout, child, target, dx, dy, consumed, type)
  }

  override fun onNestedPreFling(
    coordinatorLayout: CoordinatorLayout,
    child: FrameLayout,
    target: View,
    velocityX: Float,
    velocityY: Float,
  ): Boolean {
    // Below the full height, Material takes every fling for the sheet. Only a fling that ends a drag of the sheet is its own.
    if (state != STATE_DRAGGING && target.isScrollable()) return false
    return super.onNestedPreFling(coordinatorLayout, child, target, velocityX, velocityY)
  }

  private fun View.isScrollable() = canScrollVertically(1) || canScrollVertically(-1)
}

/** Sheets that have an input with focus, and the window's soft input mode before the first of them. */
private val softInputOwners = mutableSetOf<BottomSheetLayout>()
private var savedSoftInputMode: Int? = null
