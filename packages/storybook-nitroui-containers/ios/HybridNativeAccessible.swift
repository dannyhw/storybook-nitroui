internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// The hybrid view behind `Accessible`: a plain container that VoiceOver and UI automation see as one element.
/// VoiceOver activates it by tapping its centre, which the view's own tap recognizer receives.
// TODO: NitroUI's View has no accessibility props (label, role, state). Remove this once it does.
final class HybridNativeAccessible: HybridNativeAccessibleSpec {
  typealias AllowedChildrenType = any View

  let view = UIView()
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
