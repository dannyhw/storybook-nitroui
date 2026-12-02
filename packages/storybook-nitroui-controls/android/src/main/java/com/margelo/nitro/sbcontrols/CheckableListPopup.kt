package com.margelo.nitro.sbcontrols

import android.view.View
import android.widget.AbsListView
import android.widget.ArrayAdapter
import android.widget.ListPopupWindow

/** A dropdown list of checkable rows that stays open while people check several items. */
internal class CheckableListPopup(private val anchor: View, private val onToggle: (index: Int, checked: Boolean) -> Unit) {
  private var popup: ListPopupWindow? = null

  fun show(labels: Array<String>, checked: BooleanArray) {
    val context = anchor.context
    val window = ListPopupWindow(context, null, android.R.attr.listPopupWindowStyle)
    window.anchorView = anchor
    window.width = anchor.width
    window.isModal = true
    window.setAdapter(ArrayAdapter(context, android.R.layout.simple_list_item_multiple_choice, labels))
    window.setOnItemClickListener { parent, _, position, _ ->
      val list = parent as AbsListView
      onToggle(position, list.isItemChecked(position))
    }
    window.show()
    val list = window.listView ?: return
    list.choiceMode = AbsListView.CHOICE_MODE_MULTIPLE
    for (index in labels.indices) list.setItemChecked(index, checked.getOrElse(index) { false })
    popup = window
  }

  fun update(checked: BooleanArray) {
    val list = popup?.listView ?: return
    for (index in 0 until list.count) list.setItemChecked(index, checked.getOrElse(index) { false })
  }

  fun dismiss() {
    popup?.dismiss()
    popup = null
  }
}
