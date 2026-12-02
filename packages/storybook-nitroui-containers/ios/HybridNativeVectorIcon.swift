internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// The hybrid view behind `VectorIcon`: one `CAShapeLayer` per path, scaled to fit the frame.
final class HybridNativeVectorIcon: HybridNativeVectorIconSpec {
  typealias AllowedChildrenType = Never

  let view = VectorIconView(frame: .zero)
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    try super.init()
  }

  var viewBox: [Double] = [0, 0, 24, 24]
  var paths: [String] = []
  var colors: [Double] = []
  var fillRules: [Double] = []
  var clips: [Double] = []

  func afterUpdate() throws {
    let box =
      viewBox.count == 4
      ? CGRect(x: viewBox[0], y: viewBox[1], width: viewBox[2], height: viewBox[3])
      : CGRect(x: 0, y: 0, width: 24, height: 24)
    let layers = paths.enumerated().map { index, path in
      VectorIconView.Layer(
        path: NormalizedPath.cgPath(from: path),
        color: UIColor(vectorIconRGBA: index < colors.count ? colors[index] : 0x0000_00ff),
        evenOdd: index < fillRules.count && fillRules[index] == 1,
        clip: index < clips.count ? Int(clips[index]) : -1)
    }
    view.update(viewBox: box, layers: layers)
  }
}

/// Paths in the form `normalizeSvgPath` produces: absolute `M x y`, `L x y`, `C x1 y1 x2 y2 x y` and `Z`.
enum NormalizedPath {
  static func cgPath(from string: String) -> CGPath {
    let path = CGMutablePath()
    var numbers: [CGFloat] = []
    var command: Character = " "
    func flush() {
      switch command {
      case "M" where numbers.count >= 2: path.move(to: CGPoint(x: numbers[0], y: numbers[1]))
      case "L" where numbers.count >= 2: path.addLine(to: CGPoint(x: numbers[0], y: numbers[1]))
      case "C" where numbers.count >= 6:
        path.addCurve(
          to: CGPoint(x: numbers[4], y: numbers[5]),
          control1: CGPoint(x: numbers[0], y: numbers[1]),
          control2: CGPoint(x: numbers[2], y: numbers[3]))
      case "Z": path.closeSubpath()
      default: break
      }
      numbers.removeAll(keepingCapacity: true)
    }
    for token in string.split(separator: " ") {
      if let first = token.first, first.isLetter {
        flush()
        command = first
      } else if let value = Double(token) {
        numbers.append(CGFloat(value))
      }
    }
    flush()
    return path
  }
}

extension UIColor {
  /// sRGB packed as 0xRRGGBBAA in a JavaScript number.
  convenience init(vectorIconRGBA packed: Double) {
    let value = UInt32(truncatingIfNeeded: Int64(packed))
    self.init(
      red: CGFloat((value >> 24) & 0xff) / 255,
      green: CGFloat((value >> 16) & 0xff) / 255,
      blue: CGFloat((value >> 8) & 0xff) / 255,
      alpha: CGFloat(value & 0xff) / 255)
  }
}

/// Fills each layer's path, scaled uniformly to fit the bounds and centred.
final class VectorIconView: UIView {
  struct Layer {
    let path: CGPath
    let color: UIColor
    let evenOdd: Bool
    let clip: Int
  }

  private var viewBox = CGRect(x: 0, y: 0, width: 24, height: 24)
  private var layers: [Layer] = []
  private var shapes: [CAShapeLayer] = []

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    backgroundColor = .clear
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  func update(viewBox: CGRect, layers: [Layer]) {
    self.viewBox = viewBox
    self.layers = layers
    while shapes.count < layers.count {
      let shape = CAShapeLayer()
      layer.addSublayer(shape)
      shapes.append(shape)
    }
    while shapes.count > layers.count {
      shapes.removeLast().removeFromSuperlayer()
    }
    applyLayers()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    applyLayers()
  }

  private func applyLayers() {
    guard viewBox.width > 0, viewBox.height > 0, bounds.width > 0, bounds.height > 0 else { return }
    let scale = min(bounds.width / viewBox.width, bounds.height / viewBox.height)
    let x = (bounds.width - viewBox.width * scale) / 2 - viewBox.minX * scale
    let y = (bounds.height - viewBox.height * scale) / 2 - viewBox.minY * scale
    var transform = CGAffineTransform(a: scale, b: 0, c: 0, d: scale, tx: x, ty: y)
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    for (index, item) in layers.enumerated() {
      let shape = shapes[index]
      shape.frame = bounds
      shape.path = item.path.copy(using: &transform)
      shape.fillColor = item.color.cgColor
      shape.fillRule = item.evenOdd ? .evenOdd : .nonZero
      if item.clip >= 0, item.clip < layers.count {
        let mask = (shape.mask as? CAShapeLayer) ?? CAShapeLayer()
        mask.frame = bounds
        mask.path = layers[item.clip].path.copy(using: &transform)
        mask.fillRule = layers[item.clip].evenOdd ? .evenOdd : .nonZero
        shape.mask = mask
      } else {
        shape.mask = nil
      }
    }
    CATransaction.commit()
  }
}
