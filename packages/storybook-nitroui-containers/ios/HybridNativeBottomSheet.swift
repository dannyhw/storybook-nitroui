internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// The hybrid view behind `BottomSheet`. Its UIKit view fills the frame the layout engine gives it, and
/// React children are mounted into the sheet's content view rather than into that view directly.
final class HybridNativeBottomSheet: HybridNativeBottomSheetSpec {
  typealias AllowedChildrenType = any View

  let view = BottomSheetView(frame: .zero)
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    try super.init()
  }

  var open = false
  var detents: [SheetDetent] = []
  var detent: SheetDetent = .medium {
    didSet { detentChanged = detent != oldValue }
  }
  var title: String?
  var dismissible = false
  var dismissOnDimTap = false
  var mediumFraction = 0.5
  var panelColor: Double?
  private var detentChanged = true

  var onDetentChange: (any Callback<SheetDetent, Void>)? {
    didSet {
      view.onDetentChange = onDetentChange.map { callback in
        { detent in do { try callback.callSync(detent) } catch { UIErrorHandler.report(error) } }
      }
    }
  }

  var onDismiss: (any Callback<(), Void>)? {
    didSet {
      view.onDismiss = onDismiss.map { callback in
        { do { try callback.callSync() } catch { UIErrorHandler.report(error) } }
      }
    }
  }

  var onCoveredHeightChange: (any Callback<Double, Void>)? {
    didSet {
      view.onCoveredHeightChange = onCoveredHeightChange.map { callback in
        { height in do { try callback.callSync(Double(height)) } catch { UIErrorHandler.report(error) } }
      }
    }
  }

  var onContentSizeChange: (any Callback<(Double, Double), Void>)? {
    didSet {
      view.onContentSizeChange = onContentSizeChange.map { callback in
        { size in do { try callback.callSync(Double(size.width), Double(size.height)) } catch { UIErrorHandler.report(error) } }
      }
    }
  }

  func afterUpdate() throws {
    // A detent prop that did not change keeps where the user dragged the sheet.
    let requested = detentChanged ? detent : nil
    detentChanged = false
    view.configure(
      dismissOnDimTap: dismissOnDimTap, mediumFraction: CGFloat(mediumFraction),
      panelColor: panelColor.map { UIColor(vectorIconRGBA: $0) })
    view.update(open: open, detents: detents, detent: requested, title: title, dismissible: dismissible)
  }

  // Children live in the sheet's content view.
  func appendChild(child: any HybridViewSpec) throws {
    view.contentView.addSubview(child.view)
    child.parentReference = self
  }

  func insertBefore(child: any HybridViewSpec, beforeChild: any HybridViewSpec) throws {
    if child === beforeChild {
      return
    }
    view.contentView.insertSubview(child.view, belowSubview: beforeChild.view)
    child.parentReference = self
  }

  func removeChild(child: any HybridViewSpec) throws {
    child.view.removeFromSuperview()
    child.parentReference = nil
  }
}
