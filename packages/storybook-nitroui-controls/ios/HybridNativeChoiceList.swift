internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Radio buttons or checkboxes in a vertical list. iOS has neither widget, so each row is a plain
/// `UIButton` with an SF Symbol mark before its label, like the selection marks in Mail or Files.
final class HybridNativeChoiceList: HybridNativeChoiceListSpec {
  typealias AllowedChildrenType = Never

  let view = SingleChildContainerView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private var measurer: LayoutMeasurer?
  private var listener: (any Callback<([Bool]), Void>)?
  private let stack = ChoiceStackView()

  override init() throws {
    try super.init()
    measurer = LayoutMeasurer(node: layoutNode.ref, view: view)
    view.content = stack
  }

  var labels: [String] = [] { didSet { if labels != oldValue { rebuild() } } }
  var selected: [Bool] = [] { didSet { if selected != oldValue { refresh() } } }
  var multiple: Bool = false { didSet { if multiple != oldValue { refresh() } } }
  var enabled: Bool = true {
    didSet {
      for row in stack.rows {
        row.isEnabled = enabled
      }
    }
  }

  private func isSelected(_ index: Int) -> Bool {
    index < selected.count && selected[index]
  }

  private func rebuild() {
    for row in stack.rows {
      row.removeFromSuperview()
    }
    for (index, label) in labels.enumerated() {
      let row = UIButton.makeChoiceRow(title: label)
      row.isEnabled = enabled
      row.addAction(UIAction { [weak self] _ in self?.tap(index) }, for: .primaryActionTriggered)
      stack.addArrangedSubview(row)
    }
    refresh()
  }

  private func refresh() {
    for (index, row) in stack.rows.enumerated() {
      row.isMultiple = multiple
      row.isSelected = isSelected(index)
    }
    view.setNeedsLayout()
    measurer?.invalidate()
  }

  private func tap(_ index: Int) {
    guard index < labels.count else { return }
    var next = labels.indices.map(isSelected)
    if multiple {
      next[index].toggle()
    } else {
      // A radio button cannot be turned off by tapping it again.
      guard !next[index] else { return }
      next = labels.indices.map { $0 == index }
    }
    selected = next
    listener?.emit(next)
  }

  func setOnChange(listener: (any Callback<([Bool]), Void>)?) throws {
    self.listener = listener
  }
}

/// A vertical stack that reports its fitted size, so the layout engine can measure it.
private final class ChoiceStackView: UIStackView {
  var rows: [ChoiceRowButton] { arrangedSubviews.compactMap { $0 as? ChoiceRowButton } }

  init() {
    super.init(frame: .zero)
    axis = .vertical
    alignment = .fill
  }

  @available(*, unavailable)
  required init(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  override func sizeThatFits(_ size: CGSize) -> CGSize {
    let width = size.width == .greatestFiniteMagnitude ? 0 : size.width
    let rowSizes = rows.map { $0.sizeThatFits(CGSize(width: size.width, height: .greatestFiniteMagnitude)) }
    let height = rowSizes.reduce(0) { $0 + $1.height }
    return CGSize(width: max(width, rowSizes.map(\.width).max() ?? 0), height: height)
  }
}

final class ChoiceRowButton: UIButton {
  var isMultiple = false { didSet { if isMultiple != oldValue { setNeedsUpdateConfiguration() } } }
  // UIButton only updates its configuration by itself for state changes it triggers.
  override var isSelected: Bool { didSet { if isSelected != oldValue { setNeedsUpdateConfiguration() } } }
}

extension UIButton {
  /// A full-width row: a radio or checkbox mark, then the label. Tinted when selected.
  static func makeChoiceRow(title: String) -> ChoiceRowButton {
    let button = ChoiceRowButton(configuration: .plain())
    button.contentHorizontalAlignment = .leading
    button.configurationUpdateHandler = { button in
      guard let row = button as? ChoiceRowButton else { return }
      var configuration = UIButton.Configuration.plain()
      var attributes = AttributeContainer()
      attributes.font = UIFont.preferredFont(forTextStyle: .body)
      configuration.attributedTitle = AttributedString(title, attributes: attributes)
      configuration.baseForegroundColor = .label
      let symbol = row.isMultiple
        ? (row.isSelected ? "checkmark.square.fill" : "square")
        : (row.isSelected ? "circle.inset.filled" : "circle")
      configuration.image = UIImage(systemName: symbol)?
        .withTintColor(row.isSelected ? row.tintColor : .tertiaryLabel, renderingMode: .alwaysOriginal)
      configuration.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(textStyle: .title3)
      configuration.imagePadding = 10
      configuration.contentInsets = NSDirectionalEdgeInsets(top: 8, leading: 0, bottom: 8, trailing: 0)
      // Pressed rows dim, as plain buttons do; the default highlight would also tint the label.
      configuration.background.backgroundColor = .clear
      button.configuration = configuration
      button.alpha = !button.isEnabled ? 0.4 : button.isHighlighted ? 0.5 : 1
      button.accessibilityTraits = row.isSelected ? [.button, .selected] : .button
    }
    return button
  }
}
