internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridNativeSelectMenu: HybridNativeSelectMenuSpec {
  typealias AllowedChildrenType = Never

  let view = UIButton.makeMenuButton()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private var measurer: LayoutMeasurer?
  private var listener: (any Callback<(Double), Void>)?

  override init() throws {
    try super.init()
    measurer = LayoutMeasurer(node: layoutNode.ref, view: view)
    update()
  }

  var labels: [String] = [] { didSet { if labels != oldValue { update() } } }
  var selectedIndex: Double = -1 { didSet { if selectedIndex != oldValue { update() } } }
  var placeholder: String = "Select" { didSet { if placeholder != oldValue { update() } } }
  var enabled: Bool {
    get { view.isEnabled }
    set { view.isEnabled = newValue }
  }

  private func update() {
    let index = Int(selectedIndex)
    let hasSelection = index >= 0 && index < labels.count
    view.setMenuTitle(hasSelection ? labels[index] : placeholder, isPlaceholder: !hasSelection)
    let actions = labels.enumerated().map { offset, label in
      UIAction(title: label, state: offset == index ? .on : .off) { [weak self] _ in
        self?.select(offset)
      }
    }
    view.menu = UIMenu(options: .singleSelection, children: actions)
    measurer?.invalidate()
  }

  private func select(_ index: Int) {
    selectedIndex = Double(index)
    listener?.emit(Double(index))
  }

  func setOnSelect(listener: (any Callback<(Double), Void>)?) throws {
    self.listener = listener
  }
}
