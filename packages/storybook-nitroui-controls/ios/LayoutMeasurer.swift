internal import NitroLayout
internal import UIKit

/// Reports a module view's own size to the NitroUI layout engine.
///
/// NitroUI 0.4.0 keeps `LayoutNode(measure:)` internal to the renderer (nitro-ui#894; made public on
/// NitroUI main in nitro-ui#1267, not yet released), so this
/// installs the measure callback on the view's node through the public NitroLayout C API instead.
/// The owner keeps the measurer alive for as long as its `LayoutNode`.
final class LayoutMeasurer {
  typealias Measure = (_ fitting: CGSize) -> CGSize

  private let node: NLNodeRef
  private let measure: Measure

  init(node: NLNodeRef, measure: @escaping Measure) {
    self.node = node
    self.measure = measure
    let pointer = Unmanaged.passUnretained(self).toOpaque()
    NLSetMeasureCallback(node, pointer) { pointer, width, widthMode, height, heightMode in
      guard let pointer else { return NLSize(width: 0, height: 0) }
      let measurer = Unmanaged<LayoutMeasurer>.fromOpaque(pointer).takeUnretainedValue()
      return measurer.size(width: width, widthMode: widthMode, height: height, heightMode: heightMode)
    }
  }

  /// Convenience for views whose `sizeThatFits` already returns the right size.
  convenience init(node: NLNodeRef, view: UIView) {
    self.init(node: node) { [unowned view] fitting in view.sizeThatFits(fitting) }
  }

  /// Requests a new measurement on the next layout pass. NitroUI runs layout after every React commit.
  func invalidate() {
    NLMarkDirty(node)
  }

  private func size(width: Float, widthMode: NLConstraintMode, height: Float, heightMode: NLConstraintMode) -> NLSize {
    let fittingWidth = widthMode == NLMeasureUndefined ? CGFloat.greatestFiniteMagnitude : CGFloat(width)
    let fittingHeight = heightMode == NLMeasureUndefined ? CGFloat.greatestFiniteMagnitude : CGFloat(height)
    let measured = measure(CGSize(width: fittingWidth, height: fittingHeight))
    var resultWidth = Float(measured.width.rounded(.up))
    var resultHeight = Float(measured.height.rounded(.up))
    if widthMode == NLMeasureExactly {
      resultWidth = width
    } else if widthMode == NLMeasureAtMost {
      resultWidth = min(resultWidth, width)
    }
    if heightMode == NLMeasureExactly {
      resultHeight = height
    } else if heightMode == NLMeasureAtMost {
      resultHeight = min(resultHeight, height)
    }
    return NLSize(width: resultWidth, height: resultHeight)
  }
}
