internal import UIKit

/// Lays out its subviews left to right at their fitting sizes, wrapping onto new rows.
class FlowLayoutView: UIView {
  var spacing: CGFloat = 8
  var rowSpacing: CGFloat = 8

  override func sizeThatFits(_ size: CGSize) -> CGSize {
    let frames = layoutFrames(width: size.width)
    let width = frames.map(\.maxX).max() ?? 0
    let height = frames.map(\.maxY).max() ?? 0
    return CGSize(width: width, height: height)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let frames = layoutFrames(width: bounds.width)
    for (view, frame) in zip(visibleSubviews, frames) {
      view.frame = frame
    }
  }

  private var visibleSubviews: [UIView] {
    subviews.filter { !$0.isHidden }
  }

  private func layoutFrames(width: CGFloat) -> [CGRect] {
    var frames: [CGRect] = []
    var x: CGFloat = 0
    var y: CGFloat = 0
    var rowHeight: CGFloat = 0
    for view in visibleSubviews {
      let size = view.sizeThatFits(CGSize(width: width, height: .greatestFiniteMagnitude))
      if x > 0 && x + size.width > width {
        x = 0
        y += rowHeight + rowSpacing
        rowHeight = 0
      }
      frames.append(CGRect(x: x, y: y, width: min(size.width, width), height: size.height))
      x += size.width + spacing
      rowHeight = max(rowHeight, size.height)
    }
    return frames
  }
}
