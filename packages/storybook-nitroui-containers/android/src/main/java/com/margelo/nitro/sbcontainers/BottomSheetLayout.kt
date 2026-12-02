package com.margelo.nitro.sbcontainers

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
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
  private val behavior = BottomSheetBehavior<FrameLayout>()

  private var isOpen = false
  private var allowed = listOf(SheetDetent.COLLAPSED, SheetDetent.MEDIUM, SheetDetent.LARGE)
  private var detent = SheetDetent.MEDIUM
  private var dismissible = false
  private var topInset = 0
  private var bottomInset = 0
  private var imeInset = 0
  private var reportedCovered = -1.0
  private var reportedWidth = -1.0
  private var reportedHeight = -1.0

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
    header.addView(BottomSheetDragHandleView(context), LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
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
        behavior.isHideable = true
        behavior.state = BottomSheetBehavior.STATE_HIDDEN
        report(0)
      }
      return
    }
    if (open && (target != detent || allowedChanged)) {
      detent = target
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
      BottomSheetBehavior.STATE_DRAGGING -> report(min(restingTop(SheetDetent.LARGE), sheet.top), coveredTop = sheet.top)
      BottomSheetBehavior.STATE_HIDDEN -> {
        if (isOpen) {
          isOpen = false
          onDismiss?.invoke()
        }
        report(0)
      }
      BottomSheetBehavior.STATE_COLLAPSED, BottomSheetBehavior.STATE_HALF_EXPANDED, BottomSheetBehavior.STATE_EXPANDED -> {
        val settled = SheetDetent.fromBehaviorState(state)
        if (settled !in allowed) {
          // Material always has three positions; snap from one the props exclude to the nearest allowed one.
          settleTo(nearestAllowed(settled))
          return
        }
        if (settled != detent) {
          detent = settled
          onDetentChange?.invoke(settled)
        }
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
    if (!isOpen) {
      sheet.translationY = 0f
      return
    }
    val room = max(0, sheet.top - behavior.expandedOffset)
    sheet.translationY = -min(imeInset, room).toFloat()
    report(sheet.top)
  }

  /**
   * Reports the content size for a sheet whose top edge is at [contentTop], and the covered height for [coveredTop].
   * A top of 0 when closed reports nothing covered.
   */
  private fun report(contentTop: Int, coveredTop: Int = contentTop) {
    val lift = -sheet.translationY.roundToInt()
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

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    if (isOpen) post { report(if (behavior.state == BottomSheetBehavior.STATE_DRAGGING) sheet.top else restingTop(detent)) }
  }
}
