internal import UIKit

extension UIView {
  /// Whether this view or one of its descendants is the first responder.
  var containsFirstResponder: Bool {
    if isFirstResponder { return true }
    return subviews.contains { $0.containsFirstResponder }
  }
}
