internal import UIKit

extension UIColor {
  /// Creates a color from sRGB packed as 0xRRGGBBAA in a JavaScript number.
  convenience init(packedRGBA: Double) {
    let value = UInt32(truncatingIfNeeded: Int64(packedRGBA))
    self.init(
      red: CGFloat((value >> 24) & 0xff) / 255,
      green: CGFloat((value >> 16) & 0xff) / 255,
      blue: CGFloat((value >> 8) & 0xff) / 255,
      alpha: CGFloat(value & 0xff) / 255)
  }

  /// sRGB packed as 0xRRGGBBAA. Extended-range components are clamped.
  var packedRGBA: Double {
    var red: CGFloat = 0
    var green: CGFloat = 0
    var blue: CGFloat = 0
    var alpha: CGFloat = 0
    let srgb = cgColor.converted(to: CGColorSpace(name: CGColorSpace.sRGB)!, intent: .defaultIntent, options: nil)
    if let components = srgb?.components, components.count >= 4 {
      red = components[0]
      green = components[1]
      blue = components[2]
      alpha = components[3]
    } else {
      getRed(&red, green: &green, blue: &blue, alpha: &alpha)
    }
    func byte(_ component: CGFloat) -> UInt32 {
      UInt32((min(1, max(0, component)) * 255).rounded())
    }
    let packed = (byte(red) << 24) | (byte(green) << 16) | (byte(blue) << 8) | byte(alpha)
    return Double(packed)
  }
}
