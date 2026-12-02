internal import UIKit

extension UIContentSizeCategory {
  /// The category for a short name from the `PreviewContainer` contract, such as `'l'` or `'ax3'`.
  init?(previewName: String) {
    switch previewName {
    case "xs": self = .extraSmall
    case "s": self = .small
    case "m": self = .medium
    case "l": self = .large
    case "xl": self = .extraLarge
    case "xxl": self = .extraExtraLarge
    case "xxxl": self = .extraExtraExtraLarge
    case "ax1": self = .accessibilityMedium
    case "ax2": self = .accessibilityLarge
    case "ax3": self = .accessibilityExtraLarge
    case "ax4": self = .accessibilityExtraExtraLarge
    case "ax5": self = .accessibilityExtraExtraExtraLarge
    default: return nil
    }
  }
}
