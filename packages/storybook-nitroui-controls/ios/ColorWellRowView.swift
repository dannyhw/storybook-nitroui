internal import UIKit

/// A UIColorWell followed by preset swatches, wrapping onto new rows.
final class ColorWellRowView: FlowLayoutView {
  let well = UIColorWell()

  override init(frame: CGRect) {
    super.init(frame: frame)
    addSubview(well)
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  func setPresets(_ colors: [UIColor], onSelect: @escaping (UIColor) -> Void) {
    for view in subviews where view !== well {
      view.removeFromSuperview()
    }
    for color in colors {
      let swatch = SwatchButton(color: color)
      swatch.addAction(UIAction { _ in onSelect(color) }, for: .primaryActionTriggered)
      addSubview(swatch)
    }
    setNeedsLayout()
  }
}
