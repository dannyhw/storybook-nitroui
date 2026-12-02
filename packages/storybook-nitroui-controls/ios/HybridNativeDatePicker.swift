internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridNativeDatePicker: HybridNativeDatePickerSpec {
  typealias AllowedChildrenType = Never

  let view = UIDatePicker()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private var measurer: LayoutMeasurer?
  private var listener: (any Callback<(Double), Void>)?

  override init() throws {
    try super.init()
    view.preferredDatePickerStyle = .compact
    view.datePickerMode = .date
    // The compact style reports no intrinsicContentSize before it is laid out; ask Auto Layout instead.
    measurer = LayoutMeasurer(node: layoutNode.ref) { [unowned view] _ in
      view.systemLayoutSizeFitting(UIView.layoutFittingCompressedSize)
    }
    view.addAction(UIAction { [weak self] _ in
      guard let self else { return }
      self.listener?.emit(self.view.date.timeIntervalSince1970 * 1000)
    }, for: .valueChanged)
  }

  var value: Double {
    get { view.date.timeIntervalSince1970 * 1000 }
    set {
      let date = Date(timeIntervalSince1970: newValue / 1000)
      if view.date != date {
        view.setDate(date, animated: false)
      }
    }
  }

  var mode: DatePickerMode = .date {
    didSet {
      switch mode {
      case .date: view.datePickerMode = .date
      case .time: view.datePickerMode = .time
      case .datetime: view.datePickerMode = .dateAndTime
      }
      measurer?.invalidate()
    }
  }

  var enabled: Bool {
    get { view.isEnabled }
    set { view.isEnabled = newValue }
  }

  func setOnValueChange(listener: (any Callback<(Double), Void>)?) throws {
    self.listener = listener
  }
}
