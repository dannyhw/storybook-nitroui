internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridNativeColorWell: HybridNativeColorWellSpec {
  typealias AllowedChildrenType = Never

  let view = ColorWellRowView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private var measurer: LayoutMeasurer?
  private var listener: (any Callback<(Double), Void>)?

  override init() throws {
    try super.init()
    measurer = LayoutMeasurer(node: layoutNode.ref, view: view)
    view.well.supportsAlpha = false
    view.well.addAction(UIAction { [weak self] _ in
      guard let self, let selected = self.view.well.selectedColor else { return }
      self.userSelected(selected)
    }, for: .valueChanged)
  }

  var color: Double = 0x000000ff {
    didSet {
      guard color != oldValue || view.well.selectedColor == nil else { return }
      view.well.selectedColor = UIColor(packedRGBA: color)
    }
  }

  var supportsAlpha: Bool {
    get { view.well.supportsAlpha }
    set { view.well.supportsAlpha = newValue }
  }

  var presets: [Double] = [] {
    didSet {
      guard presets != oldValue else { return }
      view.setPresets(presets.map(UIColor.init(packedRGBA:))) { [weak self] color in
        self?.userSelected(color)
      }
      measurer?.invalidate()
    }
  }

  var enabled: Bool = true {
    didSet {
      view.isUserInteractionEnabled = enabled
      view.alpha = enabled ? 1 : 0.4
    }
  }

  private func userSelected(_ selected: UIColor) {
    var packed = selected.packedRGBA
    if !supportsAlpha {
      packed = Double((UInt32(packed) & 0xffffff00) | 0xff)
    }
    view.well.selectedColor = UIColor(packedRGBA: packed)
    guard packed != color else { return }
    color = packed
    listener?.emit(packed)
  }

  func setOnValueChange(listener: (any Callback<(Double), Void>)?) throws {
    self.listener = listener
  }
}
