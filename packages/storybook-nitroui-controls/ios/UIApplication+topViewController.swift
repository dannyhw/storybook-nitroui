internal import UIKit

extension UIApplication {
  /// The view controller at the top of the foreground key window, for presenting system pickers.
  var topViewController: UIViewController? {
    let scenes = connectedScenes.compactMap { $0 as? UIWindowScene }
    let active = scenes.first { $0.activationState == .foregroundActive } ?? scenes.first
    let window = active?.windows.first { $0.isKeyWindow } ?? active?.windows.first
    var top = window?.rootViewController
    while let presented = top?.presentedViewController, !presented.isBeingDismissed {
      top = presented
    }
    return top
  }
}
