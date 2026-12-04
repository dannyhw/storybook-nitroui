internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridNativeCodeEditor: HybridNativeCodeEditorSpec {
  typealias AllowedChildrenType = Never

  let view = UITextView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private var measurer: LayoutMeasurer?
  private var observer: NSObjectProtocol?
  private var listener: (any Callback<(String), Void>)?

  override init() throws {
    try super.init()
    view.backgroundColor = .clear
    view.textContainerInset = UIEdgeInsets(top: 8, left: 10, bottom: 8, right: 10)
    view.textContainer.lineFragmentPadding = 0
    view.autocorrectionType = .no
    view.autocapitalizationType = .none
    view.spellCheckingType = .no
    view.smartQuotesType = .no
    view.smartDashesType = .no
    view.smartInsertDeleteType = .no
    view.keyboardType = .asciiCapable
    view.alwaysBounceVertical = false
    applyFont()
    measurer = LayoutMeasurer(node: layoutNode.ref) { [unowned view] fitting in
      let width = fitting.width.isFinite && fitting.width < .greatestFiniteMagnitude ? fitting.width : 240
      let height = view.sizeThatFits(CGSize(width: width, height: .greatestFiniteMagnitude)).height
      return CGSize(width: width, height: height)
    }
    observer = NotificationCenter.default.addObserver(
      forName: UITextView.textDidChangeNotification, object: view, queue: .main
    ) { [weak self] _ in
      guard let self else { return }
      self.measurer?.invalidate()
      self.listener?.emit(self.view.text ?? "")
    }
  }

  deinit {
    if let observer { NotificationCenter.default.removeObserver(observer) }
  }

  var text: String {
    get { view.text ?? "" }
    set {
      guard view.text != newValue else { return }
      view.text = newValue
      measurer?.invalidate()
    }
  }

  var isFocused: Bool { view.isFirstResponder }

  var textColor: Double = 0x000000ff {
    didSet { view.textColor = UIColor(packedRGBA: textColor) }
  }

  var fontSize: Double = 13 {
    didSet {
      applyFont()
      measurer?.invalidate()
    }
  }

  var enabled: Bool = true {
    didSet {
      view.isEditable = enabled && !readOnly
      view.alpha = enabled ? 1 : 0.5
    }
  }

  var readOnly: Bool = false {
    didSet {
      // Not editable, still selectable: long press selects and offers Copy.
      view.isEditable = enabled && !readOnly
      view.isSelectable = true
    }
  }

  private func applyFont() {
    let size = CGFloat(fontSize)
    view.font = UIFont(name: "Menlo", size: size) ?? .monospacedSystemFont(ofSize: size, weight: .regular)
  }

  func setOnTextChange(listener: (any Callback<(String), Void>)?) throws {
    self.listener = listener
  }
}
