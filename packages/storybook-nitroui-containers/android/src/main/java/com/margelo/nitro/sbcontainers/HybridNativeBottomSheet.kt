package com.margelo.nitro.sbcontainers

import android.view.ViewGroup
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callOnUI
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.HybridViewSpec
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/** The hybrid view behind `BottomSheet`. React children are mounted into the sheet's content area. */
class HybridNativeBottomSheet
private constructor(
  private val layout: BottomSheetLayout,
  override val nativeState: ViewState,
) : HybridNativeBottomSheetSpec(), NativeView, ViewOperations by nativeState {
  override var open = false
  override var detents: Array<SheetDetent> = emptyArray()
  override var detent = SheetDetent.MEDIUM
    set(value) {
      if (value != field) detentChanged = true
      field = value
    }
  override var title: String? = null
  override var dismissible = false
  override var dismissOnDimTap = false
  override var mediumFraction = 0.5
  override var panelColor: Double? = null
  private var detentChanged = true

  override var onDetentChange: Callback<(detent: SheetDetent) -> Unit>? = null
    set(value) {
      field = value
      layout.onDetentChange = value?.let { callback -> { detent: SheetDetent -> callback.callOnUI(detent) } }
    }

  override var onDismiss: Callback<() -> Unit>? = null
    set(value) {
      field = value
      layout.onDismiss = value?.let { callback -> { callback.callOnUI() } }
    }

  override var onCoveredHeightChange: Callback<(height: Double) -> Unit>? = null
    set(value) {
      field = value
      layout.onCoveredHeightChange = value?.let { callback -> { height: Double -> callback.callOnUI(height) } }
    }

  override var onContentSizeChange: Callback<(width: Double, height: Double) -> Unit>? = null
    set(value) {
      field = value
      layout.onContentSizeChange = value?.let { callback -> { width: Double, height: Double -> callback.callOnUI(width, height) } }
    }

  init {
    nativeState.bind(this)
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    // A detent prop that did not change keeps where the user dragged the sheet.
    val requested = if (detentChanged) detent else null
    detentChanged = false
    layout.configure(mediumFraction, panelColor?.let { HybridNativeVectorIcon.packedToArgb(it) })
    layout.update(open, detents, requested, title, dismissible)
  }

  // Children live in the sheet's content area.
  override fun appendChild(child: HybridViewSpec) {
    val state = ViewState.of(child)
    (state.view.parent as? ViewGroup)?.removeView(state.view)
    layout.content.addView(state.view)
    state.parentReference = this
  }

  override fun insertBefore(child: HybridViewSpec, beforeChild: HybridViewSpec) {
    if (child === beforeChild) return
    val state = ViewState.of(child)
    val before = ViewState.of(beforeChild)
    (state.view.parent as? ViewGroup)?.removeView(state.view)
    val index = layout.content.indexOfChild(before.view)
    require(index >= 0) { "beforeChild is not a child of this sheet." }
    layout.content.addView(state.view, index)
    state.parentReference = this
  }

  override fun removeChild(child: HybridViewSpec) {
    val state = ViewState.of(child)
    require(state.parentReference === this) { "Cannot remove a view from another parent." }
    layout.content.removeView(state.view)
    state.parentReference = null
  }

  companion object : HybridNativeBottomSheetSpec.Companion {
    override fun constructor(): HybridNativeBottomSheet {
      val layout = BottomSheetLayout(AndroidHost.context)
      return HybridNativeBottomSheet(layout, ViewState(layout))
    }
  }
}
