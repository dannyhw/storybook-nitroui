internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridNativeSwitch: HybridNativeSwitchSpec {
  typealias AllowedChildrenType = Never

  let view = UISwitch()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private var measurer: LayoutMeasurer?
  private var listener: (any Callback<(Bool), Void>)?

  override init() throws {
    try super.init()
    measurer = LayoutMeasurer(node: layoutNode.ref, view: view)
    view.addAction(UIAction { [weak self] _ in
      guard let self else { return }
      self.listener?.emit(self.view.isOn)
    }, for: .valueChanged)
  }

  var value: Bool {
    get { view.isOn }
    set {
      guard view.isOn != newValue else { return }
      view.setOn(newValue, animated: view.window != nil)
    }
  }

  var enabled: Bool {
    get { view.isEnabled }
    set { view.isEnabled = newValue }
  }

  var accessibilityLabel: String? {
    get { view.accessibilityLabel }
    set { view.accessibilityLabel = newValue }
  }

  func setOnValueChange(listener: (any Callback<(Bool), Void>)?) throws {
    self.listener = listener
  }
}
