package com.margelo.nitro.sbcontainers

import android.content.Context
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callOnUI
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/**
 * The hybrid view behind `Accessible` on Android: a plain container that TalkBack and UI automation see as one
 * node.
 */
// TODO: NitroUI's View has no accessibility props (label, role, state). Remove this once it does.
class HybridNativeAccessible
private constructor(
  private val layout: AccessibleLayout,
  override val nativeState: ViewState,
) : HybridNativeAccessibleSpec(), NativeView, ViewOperations by nativeState {
  override var label: String? = null
  override var value: String? = null
  override var role: AccessibilityRole = AccessibilityRole.NONE
  override var selected: Boolean = false
  override var disabled: Boolean = false
  override var onActivate: Callback<() -> Unit>? = null
    set(value) {
      field = value
      layout.onActivate = value?.let { callback -> { callback.callOnUI() } }
    }

  init {
    nativeState.bind(this)
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    layout.update(label, value, role, selected, disabled)
  }

  companion object : HybridNativeAccessibleSpec.Companion {
    override fun constructor(): HybridNativeAccessible {
      val layout = AccessibleLayout(AndroidHost.context)
      return HybridNativeAccessible(layout, ViewState(layout))
    }
  }
}

class AccessibleLayout(context: Context) : NitroViewGroup(context) {
  var onActivate: (() -> Unit)? = null
  private var label: String? = null
  private var value: String? = null
  private var role = AccessibilityRole.NONE
  private var selected = false
  private var disabled = false

  fun update(label: String?, value: String?, role: AccessibilityRole, selected: Boolean, disabled: Boolean) {
    val changed = label != this.label || value != this.value || role != this.role || selected != this.selected || disabled != this.disabled
    this.label = label
    this.value = value
    this.role = role
    this.selected = selected
    this.disabled = disabled
    contentDescription = label
    importantForAccessibility =
      if (label != null || role == AccessibilityRole.TABLIST) View.IMPORTANT_FOR_ACCESSIBILITY_YES
      else View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
    // TalkBack focuses an element on its own only when it is focusable.
    isFocusable = label != null
    if (changed && isAttachedToWindow) sendAccessibilityEvent(AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED)
  }

  /** An element is read as its label alone, so its children are left out of the accessibility tree. */
  override fun addChildrenForAccessibility(outChildren: ArrayList<View>) {
    if (label == null) super.addChildrenForAccessibility(outChildren)
  }

  override fun getAccessibilityClassName(): CharSequence = when (role) {
    AccessibilityRole.BUTTON -> "android.widget.Button"
    // What Material's TabLayout reports for its tabs and tab strip, so TalkBack reads "Tab" and "Tab bar".
    AccessibilityRole.TAB -> "android.app.ActionBar\$Tab"
    AccessibilityRole.TABLIST -> "android.widget.TabWidget"
    AccessibilityRole.NONE -> super.getAccessibilityClassName()
  }

  override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
    super.onInitializeAccessibilityNodeInfo(info)
    if (label == null) return
    info.isEnabled = !disabled
    info.isSelected = selected
    value?.let {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) info.stateDescription = it
      else info.contentDescription = "$label, $it"
    }
    if ((role == AccessibilityRole.BUTTON || role == AccessibilityRole.TAB) && !disabled && onActivate != null) {
      // Clickable, so TalkBack says "double-tap to activate" and its double-tap performs ACTION_CLICK.
      info.isClickable = true
      info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_CLICK)
    }
  }

  override fun performAccessibilityAction(action: Int, arguments: Bundle?): Boolean {
    val activate = onActivate
    if (action == AccessibilityNodeInfo.ACTION_CLICK && label != null && !disabled && activate != null) {
      activate()
      sendAccessibilityEvent(AccessibilityEvent.TYPE_VIEW_CLICKED)
      return true
    }
    return super.performAccessibilityAction(action, arguments)
  }
}
