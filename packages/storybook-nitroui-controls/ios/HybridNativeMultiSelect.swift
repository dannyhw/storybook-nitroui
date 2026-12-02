internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridNativeMultiSelect: HybridNativeMultiSelectSpec {
  typealias AllowedChildrenType = Never

  let view = SingleChildContainerView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private var measurer: LayoutMeasurer?
  private var listener: (any Callback<([Bool]), Void>)?
  private let menuButton = UIButton.makeMenuButton()
  private let chips = FlowLayoutView()

  override init() throws {
    try super.init()
    measurer = LayoutMeasurer(node: layoutNode.ref, view: view)
    view.content = menuButton
  }

  var labels: [String] = [] { didSet { if labels != oldValue { rebuild() } } }
  var selected: [Bool] = [] { didSet { if selected != oldValue { refresh() } } }
  var placeholder: String = "Select" { didSet { if placeholder != oldValue { refresh() } } }
  var presentation: MultiSelectPresentation = .menu {
    didSet {
      guard presentation != oldValue else { return }
      view.content = presentation == .chips ? chips : menuButton
      rebuild()
    }
  }
  var enabled: Bool = true {
    didSet {
      menuButton.isEnabled = enabled
      for chip in chips.subviews {
        (chip as? UIButton)?.isEnabled = enabled
      }
    }
  }

  private func isSelected(_ index: Int) -> Bool {
    index < selected.count && selected[index]
  }

  private func rebuild() {
    for chip in chips.subviews {
      chip.removeFromSuperview()
    }
    if presentation == .chips {
      for (index, label) in labels.enumerated() {
        let chip = UIButton.makeChip(title: label)
        chip.isEnabled = enabled
        chip.addAction(UIAction { [weak self, weak chip] _ in
          guard let self, let chip else { return }
          self.toggle(index, to: chip.isSelected)
        }, for: .primaryActionTriggered)
        chips.addSubview(chip)
      }
    }
    refresh()
  }

  private func refresh() {
    if presentation == .chips {
      for (index, chip) in chips.subviews.enumerated() {
        (chip as? UIButton)?.isSelected = isSelected(index)
      }
    } else {
      let names = labels.indices.filter(isSelected).map { labels[$0] }
      let title = names.isEmpty ? placeholder : names.joined(separator: ", ")
      menuButton.setMenuTitle(title, isPlaceholder: names.isEmpty)
      menuButton.menu = makeMenu()
    }
    // Selected chips gain a checkmark and grow, so the flow has to be laid out again.
    chips.setNeedsLayout()
    view.setNeedsLayout()
    measurer?.invalidate()
  }

  private func makeMenu() -> UIMenu {
    let actions = labels.enumerated().map { index, label in
      // keepsMenuPresented (iOS 16+) lets people check several items in one go.
      UIAction(title: label, attributes: .keepsMenuPresented, state: isSelected(index) ? .on : .off) { [weak self] action in
        guard let self else { return }
        self.toggle(index, to: !self.isSelected(index))
      }
    }
    return UIMenu(children: actions)
  }

  private func toggle(_ index: Int, to isOn: Bool) {
    var next = labels.indices.map(isSelected)
    guard index < next.count else { return }
    next[index] = isOn
    selected = next
    listener?.emit(next)
  }

  func setOnChange(listener: (any Callback<([Bool]), Void>)?) throws {
    self.listener = listener
  }
}
