package com.margelo.nitro.sbcontainers

import android.content.Context
import android.os.Build
import android.view.View
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/**
 * The hybrid view behind `Accessible` on Android: a plain container that TalkBack and UI automation see as one
 * node. NitroUI's tap recognizer gives the view a click listener, so the node is clickable and TalkBack's
 * double-tap reaches the handler.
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
  private var label: String? = null
  private var value: String? = null
  var role = AccessibilityRole.NONE
    private set
  private var selected = false
  private var disabled = false
  private val accessibilityManager = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as AccessibilityManager

  fun update(label: String?, value: String?, role: AccessibilityRole, selected: Boolean, disabled: Boolean) {
    var changes = 0
    if (label != this.label) changes = changes or AccessibilityEvent.CONTENT_CHANGE_TYPE_CONTENT_DESCRIPTION
    if (value != this.value || selected != this.selected || disabled != this.disabled) {
      changes = changes or
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) AccessibilityEvent.CONTENT_CHANGE_TYPE_STATE_DESCRIPTION
        else AccessibilityEvent.CONTENT_CHANGE_TYPE_UNDEFINED
    }
    if (role != this.role) changes = changes or AccessibilityEvent.CONTENT_CHANGE_TYPE_UNDEFINED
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
    // Tells TalkBack what changed, so it re-reads a focused element ("Tag filters" -> "1 active tag filter").
    // Like View.sendAccessibilityEvent, it sends only while accessibility is on: requestSendAccessibilityEvent
    // does not check, and AccessibilityManager throws "Accessibility off" whenever no service is running.
    if (label != null && changes != 0 && isAttachedToWindow && parent != null && accessibilityManager.isEnabled) {
      val event = AccessibilityEvent.obtain(AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED)
      event.contentChangeTypes = changes
      onInitializeAccessibilityEvent(event)
      parent.requestSendAccessibilityEvent(this, event)
    }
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
    if (role == AccessibilityRole.TABLIST) {
      // A one-row collection of tabs, as Material's TabLayout reports it, so TalkBack reads "Tab, 1 of 3".
      @Suppress("DEPRECATION")
      info.collectionInfo = AccessibilityNodeInfo.CollectionInfo.obtain(1, tabs(this).size, false)
    }
    if (label == null) return
    info.isEnabled = !disabled
    info.isSelected = selected
    value?.let {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) info.stateDescription = it
      else info.contentDescription = "$label, $it"
    }
    val list = parent as? AccessibleLayout
    if (role == AccessibilityRole.TAB && list?.role == AccessibilityRole.TABLIST) {
      val index = tabs(list).indexOf(this)
      @Suppress("DEPRECATION")
      info.collectionItemInfo = AccessibilityNodeInfo.CollectionItemInfo.obtain(0, 1, index, 1, false, selected)
    }
  }

  private fun tabs(list: AccessibleLayout): List<AccessibleLayout> =
    (0 until list.childCount).mapNotNull { list.getChildAt(it) as? AccessibleLayout }.filter { it.role == AccessibilityRole.TAB }
}
