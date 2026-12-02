internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// The hybrid view behind `PreviewContainer`. It overrides UIKit traits for its subtree only, the way
/// Xcode Previews variants do, so UIKit views inside it (and any native control that reads traits)
/// render with the requested appearance, layout direction and text size.
final class HybridNativePreviewContainer: HybridNativePreviewContainerSpec {
  typealias AllowedChildrenType = any View

  let view = UIView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    try super.init()
  }

  var colorScheme: PreviewColorScheme = .system {
    didSet {
      switch colorScheme {
      case .system: view.overrideUserInterfaceStyle = .unspecified
      case .light: view.overrideUserInterfaceStyle = .light
      case .dark: view.overrideUserInterfaceStyle = .dark
      }
    }
  }

  var layoutDirection: PreviewLayoutDirection = .inherit {
    didSet { applyLayoutDirection() }
  }

  var contentSizeCategory: String? {
    didSet { applyContentSizeCategory() }
  }

  /// Android only. iOS scales text through the content size category.
  var fontScale: Double?

  /// Stored for JavaScript. UIKit has no per-view locale trait; formatters in the subtree read it from React context.
  var locale: String?

  private func applyLayoutDirection() {
    let attribute: UISemanticContentAttribute
    switch layoutDirection {
    case .inherit: attribute = .unspecified
    case .ltr: attribute = .forceLeftToRight
    case .rtl: attribute = .forceRightToLeft
    }
    // semanticContentAttribute is not inherited, so it only flips this view. The trait override reaches the
    // whole subtree on iOS 17 and later.
    view.semanticContentAttribute = attribute
    if #available(iOS 17, *) {
      switch layoutDirection {
      case .inherit: view.traitOverrides.remove(UITraitLayoutDirection.self)
      case .ltr: view.traitOverrides.layoutDirection = .leftToRight
      case .rtl: view.traitOverrides.layoutDirection = .rightToLeft
      }
    }
  }

  private func applyContentSizeCategory() {
    guard #available(iOS 17, *) else { return }
    if let name = contentSizeCategory, let category = UIContentSizeCategory(previewName: name) {
      view.traitOverrides.preferredContentSizeCategory = category
    } else {
      view.traitOverrides.remove(UITraitPreferredContentSizeCategory.self)
    }
  }
}
