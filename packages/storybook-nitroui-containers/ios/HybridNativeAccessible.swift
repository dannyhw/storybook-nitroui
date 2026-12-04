internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// The hybrid view behind `Accessible`: a plain container that VoiceOver and UI automation see as one element.
// TODO: NitroUI's View has no accessibility props (label, role, state). Remove this once it does.
final class HybridNativeAccessible: HybridNativeAccessibleSpec {
  typealias AllowedChildrenType = any View

  let view = AccessibleView(frame: .zero)
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    try super.init()
  }

  var label: String?
  var value: String?
  var role: AccessibilityRole = .none
  var selected = false
  var disabled = false
  var onActivate: (any Callback<(), Void>)? {
    didSet {
      view.onActivate = onActivate.map { callback in
        { do { try callback.callSync() } catch { UIErrorHandler.report(error) } }
      }
    }
  }

  func afterUpdate() throws {
    // An element hides its subviews from VoiceOver; without a label the view stays a container.
    view.isAccessibilityElement = label != nil
    view.accessibilityLabel = label
    view.accessibilityValue = value
    var traits: UIAccessibilityTraits = []
    switch role {
    case .none: break
    case .button, .tab: traits.insert(.button)
    // A container with the tab bar trait makes VoiceOver read its buttons as tabs ("Tab, 1 of 3").
    case .tablist: traits.insert(.tabBar)
    }
    if selected { traits.insert(.selected) }
    if disabled { traits.insert(.notEnabled) }
    view.accessibilityTraits = traits
  }
}

final class AccessibleView: UIView {
  var onActivate: (() -> Void)?

  /// VoiceOver's double-tap. Without a handler UIKit taps the element's centre, which NitroUI's tap recognizer gets.
  override func accessibilityActivate() -> Bool {
    guard let onActivate, !accessibilityTraits.contains(.notEnabled) else { return false }
    onActivate()
    return true
  }
}
