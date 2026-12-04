internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridNativeSlider: HybridNativeSliderSpec {
  typealias AllowedChildrenType = Never

  let view = UISlider()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private var measurer: LayoutMeasurer?
  private var valueListener: (any Callback<(Double), Void>)?
  private var completeListener: (any Callback<(Double), Void>)?
  private let feedback = UISelectionFeedbackGenerator()
  private var lastEmitted: Double?

  override init() throws {
    try super.init()
    view.isContinuous = true
    // The slider takes the width it is offered and its intrinsic height.
    measurer = LayoutMeasurer(node: layoutNode.ref) { [unowned view] fitting in
      let height = view.intrinsicContentSize.height
      let width = fitting.width == .greatestFiniteMagnitude ? 200 : fitting.width
      return CGSize(width: width, height: max(height, 31))
    }
    view.addAction(UIAction { [weak self] _ in self?.userChanged() }, for: .valueChanged)
    view.addAction(UIAction { [weak self] _ in self?.userEnded() }, for: [.touchUpInside, .touchUpOutside, .touchCancel])
  }

  var value: Double = 0 {
    didSet { apply() }
  }
  var minimumValue: Double = 0
  var maximumValue: Double = 1
  var step: Double = 0
  var accessibilityLabel: String? {
    get { view.accessibilityLabel }
    set { view.accessibilityLabel = newValue }
  }
  var enabled: Bool {
    get { view.isEnabled }
    set { view.isEnabled = newValue }
  }

  private var range: SteppedValue {
    SteppedValue(minimum: minimumValue, maximum: maximumValue, step: step)
  }

  /// UISlider clamps `value` to its current bounds, so apply bounds first. Props arrive in any order.
  func afterUpdate() {
    apply()
  }

  private func apply() {
    view.minimumValue = Float(minimumValue)
    view.maximumValue = Float(max(minimumValue, maximumValue))
    let snapped = range.snap(value)
    if view.value != Float(snapped) && !view.isTracking {
      view.setValue(Float(snapped), animated: false)
    }
  }

  private func userChanged() {
    let snapped = range.snap(Double(view.value))
    if step > 0 {
      view.value = Float(snapped)
    }
    guard snapped != lastEmitted else { return }
    if step > 0, lastEmitted != nil {
      feedback.selectionChanged()
    }
    lastEmitted = snapped
    value = snapped
    valueListener?.emit(snapped)
  }

  private func userEnded() {
    let snapped = range.snap(Double(view.value))
    lastEmitted = nil
    completeListener?.emit(snapped)
  }

  func setOnValueChange(listener: (any Callback<(Double), Void>)?) throws {
    valueListener = listener
  }

  func setOnSlidingComplete(listener: (any Callback<(Double), Void>)?) throws {
    completeListener = listener
  }
}
