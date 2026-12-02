internal import UIKit

/// A round, fixed-size color swatch, outlined so light colors stay visible.
final class SwatchButton: UIControl {
  let color: UIColor
  private let diameter: CGFloat

  init(color: UIColor, diameter: CGFloat = 28) {
    self.color = color
    self.diameter = diameter
    super.init(frame: CGRect(x: 0, y: 0, width: diameter, height: diameter))
    backgroundColor = color
    layer.cornerRadius = diameter / 2
    layer.borderWidth = 1
    layer.borderColor = UIColor.separator.cgColor
    accessibilityTraits = .button
    let hex = String(format: "%08x", UInt32(color.packedRGBA))
    accessibilityLabel = "Preset #\(hex)"
    isAccessibilityElement = true
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  override func sizeThatFits(_ size: CGSize) -> CGSize {
    CGSize(width: diameter, height: diameter)
  }

  override var isHighlighted: Bool {
    didSet { alpha = isHighlighted ? 0.5 : 1 }
  }

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    layer.borderColor = UIColor.separator.resolvedColor(with: traitCollection).cgColor
  }
}
