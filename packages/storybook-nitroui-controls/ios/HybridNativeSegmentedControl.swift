internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridNativeSegmentedControl: HybridNativeSegmentedControlSpec {
  typealias AllowedChildrenType = Never

  let view = UISegmentedControl()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private var measurer: LayoutMeasurer?
  private var listener: (any Callback<(Double), Void>)?

  override init() throws {
    try super.init()
    measurer = LayoutMeasurer(node: layoutNode.ref, view: view)
    view.addAction(UIAction { [weak self] _ in
      guard let self else { return }
      self.listener?.emit(Double(self.view.selectedSegmentIndex))
    }, for: .valueChanged)
  }

  var labels: [String] = [] {
    didSet {
      guard labels != oldValue else { return }
      view.removeAllSegments()
      for (index, label) in labels.enumerated() {
        view.insertSegment(withTitle: label, at: index, animated: false)
      }
      applySelection()
      measurer?.invalidate()
    }
  }

  var selectedIndex: Double = -1 {
    didSet { applySelection() }
  }

  var enabled: Bool {
    get { view.isEnabled }
    set { view.isEnabled = newValue }
  }

  private func applySelection() {
    let index = Int(selectedIndex)
    let next = index >= 0 && index < labels.count ? index : UISegmentedControl.noSegment
    if view.selectedSegmentIndex != next {
      view.selectedSegmentIndex = next
    }
  }

  func setOnSelect(listener: (any Callback<(Double), Void>)?) throws {
    self.listener = listener
  }
}
