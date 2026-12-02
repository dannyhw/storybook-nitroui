internal import UIKit

/// Shows one content view at a time, sized to fill the container.
final class SingleChildContainerView: UIView {
  var content: UIView? {
    didSet {
      guard content !== oldValue else { return }
      oldValue?.removeFromSuperview()
      if let content { addSubview(content) }
      setNeedsLayout()
    }
  }

  override func sizeThatFits(_ size: CGSize) -> CGSize {
    content?.sizeThatFits(size) ?? .zero
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    content?.frame = bounds
  }
}
