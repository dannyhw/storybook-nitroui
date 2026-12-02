internal import UIKit

/// A non-modal sheet embedded in the view hierarchy. It fills its own frame, draws a panel that rests at
/// collapsed, medium or large heights, and passes touches outside the panel to the views behind it.
/// Only the large detent dims what is behind it.
final class BottomSheetView: UIView, UIGestureRecognizerDelegate {
  /// Where React children are mounted.
  let contentView = UIView()

  var onDetentChange: ((SheetDetent) -> Void)?
  var onDismiss: (() -> Void)?
  var onCoveredHeightChange: ((CGFloat) -> Void)?
  var onContentSizeChange: ((CGSize) -> Void)?

  private let dimmingView = UIView()
  private let panel = UIView()
  private let grabber = UIView()
  private let titleLabel = UILabel()
  private lazy var pan = UIPanGestureRecognizer(target: self, action: #selector(handlePan(_:)))
  private lazy var keyboardDismissal = KeyboardDismissGestures(container: panel)

  private(set) var isOpen = false
  private var allowed: [SheetDetent] = [.collapsed, .medium, .large]
  private(set) var detent: SheetDetent = .medium
  private var dismissible = false
  private var dismissOnDimTap = false
  private var mediumFraction: CGFloat = 0.5
  private var keyboardHeight: CGFloat = 0
  private var panelTop: CGFloat = 0
  private var dragStartTop: CGFloat = 0
  private var isDragging = false
  private var isAnimating = false
  private var laidOutSize = CGSize.zero
  private var needsShowAnimation = false
  private var reportedCoveredHeight: CGFloat = -1
  private var reportedContentSize = CGSize(width: -1, height: -1)

  private static let cornerRadius: CGFloat = 24
  private static let maxDimming: CGFloat = 0.25
  /// The panel reaches this far below the frame so springs and rubber banding never show a gap.
  private static let overscroll: CGFloat = 400

  override init(frame: CGRect) {
    super.init(frame: frame)
    dimmingView.backgroundColor = .black
    dimmingView.alpha = 0
    dimmingView.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(handleDimmingTap)))
    addSubview(dimmingView)

    panel.backgroundColor = .systemBackground
    panel.layer.cornerRadius = Self.cornerRadius
    panel.layer.cornerCurve = .continuous
    panel.layer.maskedCorners = [.layerMinXMinYCorner, .layerMaxXMinYCorner]
    panel.layer.shadowColor = UIColor.black.cgColor
    panel.layer.shadowOpacity = 0.12
    panel.layer.shadowRadius = 12
    panel.layer.shadowOffset = CGSize(width: 0, height: -2)
    addSubview(panel)

    grabber.backgroundColor = .tertiaryLabel
    grabber.layer.cornerRadius = 2.5
    panel.addSubview(grabber)

    titleLabel.font = UIFont.preferredFont(forTextStyle: .headline)
    titleLabel.adjustsFontForContentSizeCategory = true
    titleLabel.textAlignment = .center
    titleLabel.textColor = .label
    titleLabel.isHidden = true
    panel.addSubview(titleLabel)

    contentView.clipsToBounds = true
    panel.addSubview(contentView)

    pan.delegate = self
    panel.addGestureRecognizer(pan)

    isHidden = true
    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(keyboardWillChange(_:)), name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
    center.addObserver(self, selector: #selector(keyboardWillHide(_:)), name: UIResponder.keyboardWillHideNotification, object: nil)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    keyboardDismissal.attach(to: window)
  }

  /// Closing, collapsing or dragging the sheet hides the keyboard of an input inside it.
  private func dismissKeyboard() {
    keyboardDismissal.dismiss()
  }

  // MARK: Configuration

  /// Appearance and behaviour that do not move the sheet by themselves.
  func configure(dismissOnDimTap: Bool, mediumFraction: CGFloat, panelColor: UIColor?) {
    self.dismissOnDimTap = dismissOnDimTap
    let fraction = min(0.9, max(0.2, mediumFraction))
    if fraction != self.mediumFraction {
      self.mediumFraction = fraction
      setNeedsLayout()
    }
    panel.backgroundColor = panelColor ?? .systemBackground
  }

  /// Applies the props of one React commit.
  func update(open: Bool, detents: [SheetDetent], detent requested: SheetDetent?, title: String?, dismissible: Bool) {
    self.dismissible = dismissible
    let nextAllowed = detents.isEmpty ? [.collapsed, .medium, .large] : SheetDetent.ordered(detents)
    let allowedChanged = nextAllowed != allowed
    allowed = nextAllowed
    if titleLabel.text != title {
      titleLabel.text = title
      titleLabel.isHidden = title == nil
      setNeedsLayout()
    }
    var target = requested ?? detent
    if !allowed.contains(target) { target = nearestAllowed(to: target) }

    if open != isOpen {
      isOpen = open
      if open {
        detent = target
        showPanel()
      } else {
        hidePanel()
      }
      return
    }
    if open && (target != detent || allowedChanged) {
      detent = target
      if detent == .collapsed { dismissKeyboard() }
      animate(to: top(for: detent), velocity: 0)
    }
  }

  // MARK: Geometry

  private var headerHeight: CGFloat {
    titleLabel.isHidden ? 22 : 54
  }

  private var bottomInset: CGFloat {
    keyboardHeight > 0 ? 0 : safeAreaInsets.bottom
  }

  /// The panel's top edge, in this view's coordinates, when it rests at a detent.
  private func top(for detent: SheetDetent) -> CGFloat {
    let available = bounds.height - keyboardHeight
    let largeTop = safeAreaInsets.top + 10
    let height: CGFloat
    switch detent {
    case .collapsed:
      height = max(headerHeight + 30, 56) + bottomInset
    case .medium:
      height = (bounds.height * mediumFraction).rounded()
    case .large:
      height = available - largeTop
    }
    return min(max(largeTop, available - height), bounds.height)
  }

  private var hiddenTop: CGFloat { bounds.height }

  private func contentSize(forTop top: CGFloat) -> CGSize {
    let visible = bounds.height - keyboardHeight - top
    let height = max(0, visible - headerHeight - bottomInset)
    return CGSize(width: bounds.width, height: height.rounded(.down))
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    dimmingView.frame = bounds
    guard bounds.height > 0 else { return }
    if bounds.size != laidOutSize {
      // A new frame (first layout, rotation) moves the panel straight to its resting place.
      laidOutSize = bounds.size
      if !isDragging {
        panel.layer.removeAllAnimations()
        isAnimating = false
        if needsShowAnimation {
          needsShowAnimation = false
          panelTop = hiddenTop
          layoutPanel()
          animate(to: top(for: detent), velocity: 0)
          return
        }
      }
    }
    if !isDragging && !isAnimating {
      panelTop = isOpen ? top(for: detent) : hiddenTop
    }
    layoutPanel()
    if !isDragging && !isAnimating {
      updateDimming()
      if isOpen {
        report(top: panelTop, contentTop: panelTop)
      }
    }
  }

  private func layoutPanel() {
    let width = bounds.width
    let panelHeight = bounds.height + Self.overscroll
    let frame = CGRect(x: 0, y: panelTop, width: width, height: panelHeight)
    if panel.frame != frame {
      panel.frame = frame
      panel.layer.shadowPath = UIBezierPath(roundedRect: panel.bounds, cornerRadius: Self.cornerRadius).cgPath
    }
    grabber.frame = CGRect(x: (width - 36) / 2, y: 6, width: 36, height: 5)
    titleLabel.frame = CGRect(x: 16, y: 18, width: width - 32, height: 28)
    let size = reportedContentSize.width >= 0 ? reportedContentSize : contentSize(forTop: panelTop)
    contentView.frame = CGRect(x: 0, y: headerHeight, width: width, height: size.height)
  }

  // MARK: Reporting

  /// Reports the covered height for the panel's resting top, and the content size the children should lay out at.
  private func report(top: CGFloat, contentTop: CGFloat) {
    let covered = isOpen ? max(0, bounds.height - top) : 0
    if covered != reportedCoveredHeight {
      reportedCoveredHeight = covered
      let callback = onCoveredHeightChange
      // Callbacks run after the current native call so React never re-enters a commit.
      DispatchQueue.main.async { callback?(covered) }
    }
    let size = contentSize(forTop: contentTop)
    if size != reportedContentSize {
      reportedContentSize = size
      contentView.frame.size.height = size.height
      let callback = onContentSizeChange
      DispatchQueue.main.async { callback?(size) }
    }
  }

  private func updateDimming() {
    let mediumTop = top(for: .medium)
    let largeTop = top(for: .large)
    guard allowed.contains(.large), mediumTop > largeTop else {
      dimmingView.alpha = 0
      return
    }
    let progress = (mediumTop - panelTop) / (mediumTop - largeTop)
    dimmingView.alpha = Self.maxDimming * min(1, max(0, progress))
  }

  // MARK: Showing and hiding

  private func showPanel() {
    isHidden = false
    guard bounds.height > 0 else {
      // Not laid out yet: slide in once the layout engine gives this view its frame.
      needsShowAnimation = true
      setNeedsLayout()
      return
    }
    panelTop = hiddenTop
    layoutPanel()
    animate(to: top(for: detent), velocity: 0)
  }

  private func hidePanel() {
    dismissKeyboard()
    animate(to: hiddenTop, velocity: 0)
  }

  private func animate(to target: CGFloat, velocity: CGFloat) {
    let distance = abs(target - panelTop)
    let springVelocity = distance > 1 ? abs(velocity) / distance : 0
    // Grow the content before the panel rises, and shrink it after the panel lowers, so no gap shows.
    let contentTop = isOpen ? min(target, panelTop) : panelTop
    if isOpen { report(top: target, contentTop: contentTop) } else { report(top: hiddenTop, contentTop: panelTop) }
    isAnimating = true
    panelTop = target
    UIView.animate(
      withDuration: 0.45, delay: 0, usingSpringWithDamping: 0.88, initialSpringVelocity: springVelocity,
      options: [.allowUserInteraction, .beginFromCurrentState]
    ) {
      self.layoutPanel()
      self.updateDimming()
    } completion: { _ in
      guard self.panelTop == target else { return }
      self.isAnimating = false
      if self.isOpen {
        self.report(top: target, contentTop: target)
      } else {
        self.isHidden = true
      }
    }
  }

  // MARK: Touches

  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    guard isOpen, !isHidden, isUserInteractionEnabled, alpha > 0.01 else { return nil }
    let inPanel = convert(point, to: panel)
    if panel.point(inside: inPanel, with: event) {
      return panel.hitTest(inPanel, with: event) ?? panel
    }
    // Only the dimmed large detent blocks the content behind the sheet.
    if dimmingView.alpha > 0.01 { return dimmingView }
    return nil
  }

  @objc private func handleDimmingTap() {
    if dismissible && dismissOnDimTap {
      isOpen = false
      dismissKeyboard()
      animate(to: hiddenTop, velocity: 0)
      let callback = onDismiss
      DispatchQueue.main.async { callback?() }
      return
    }
    let lower = allowed.filter { $0 != .large }
    guard let next = lower.last else { return }
    settle(on: next, velocity: 0)
  }

  @objc private func handlePan(_ gesture: UIPanGestureRecognizer) {
    switch gesture.state {
    case .began:
      // Lay the content out at the large size so dragging up never reveals an empty panel.
      report(top: panelTop, contentTop: top(for: allowed.last ?? .large))
      isDragging = true
      isAnimating = false
      panel.layer.removeAllAnimations()
      dragStartTop = panel.layer.presentation()?.frame.minY ?? panelTop
      panelTop = dragStartTop
      // While dragging, the keyboard's hiding only updates the geometry the drag settles on.
      dismissKeyboard()
    case .changed:
      let proposed = dragStartTop + gesture.translation(in: self).y
      panelTop = rubberBanded(proposed)
      layoutPanel()
      updateDimming()
    case .ended, .cancelled, .failed:
      isDragging = false
      let velocity = gesture.velocity(in: self).y
      let projected = panelTop + velocity * 0.18
      let lowestTop = top(for: allowed.first ?? .collapsed)
      let halfwayOut = lowestTop + (bounds.height - lowestTop) * 0.5
      // A fling dismisses only from the lowest detent; from higher up the sheet stops at the lowest one first.
      let startedAtLowest = dragStartTop >= lowestTop - 1
      if dismissible && (panelTop > halfwayOut || startedAtLowest && projected > halfwayOut) {
        isOpen = false
        dismissKeyboard()
        animate(to: hiddenTop, velocity: velocity)
        let callback = onDismiss
        DispatchQueue.main.async { callback?() }
        return
      }
      let next = allowed.min { abs(top(for: $0) - projected) < abs(top(for: $1) - projected) } ?? detent
      settle(on: next, velocity: velocity)
    default:
      break
    }
  }

  private func settle(on next: SheetDetent, velocity: CGFloat) {
    let changed = next != detent
    detent = next
    if next == .collapsed { dismissKeyboard() }
    animate(to: top(for: next), velocity: velocity)
    if changed {
      let callback = onDetentChange
      DispatchQueue.main.async { callback?(next) }
    }
  }

  private func rubberBanded(_ proposed: CGFloat) -> CGFloat {
    let highest = top(for: allowed.last ?? .large)
    let lowest = top(for: allowed.first ?? .collapsed)
    if proposed < highest {
      return highest - rubberBand(highest - proposed)
    }
    if proposed > lowest && !dismissible {
      return lowest + rubberBand(proposed - lowest)
    }
    return proposed
  }

  private func rubberBand(_ offset: CGFloat) -> CGFloat {
    let dimension: CGFloat = 300
    return (1 - 1 / (offset * 0.55 / dimension + 1)) * dimension
  }

  private func nearestAllowed(to detent: SheetDetent) -> SheetDetent {
    let target = top(for: detent)
    return allowed.min { abs(top(for: $0) - target) < abs(top(for: $1) - target) } ?? detent
  }

  // MARK: Gesture arbitration

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    guard gestureRecognizer === pan else { return true }
    // Sliders, switches and text fields track their own touches.
    var view = touch.view
    while let current = view, current !== panel {
      if current is UIControl && !(current is UIButton) { return false }
      view = current.superview
    }
    return true
  }

  override func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
    guard gestureRecognizer === pan else { return super.gestureRecognizerShouldBegin(gestureRecognizer) }
    let velocity = pan.velocity(in: self)
    guard abs(velocity.y) > abs(velocity.x) else { return false }
    let location = pan.location(in: panel)
    // The header always drags the sheet.
    if location.y < headerHeight { return true }
    guard let scrollView = scrollView(at: pan.location(in: contentView)) else { return true }
    let atTop = scrollView.contentOffset.y <= -scrollView.adjustedContentInset.top + 0.5
    let atHighest = detent == allowed.last
    // At the highest detent the content scrolls, until it is at its top and the user drags down.
    if atHighest { return atTop && velocity.y > 0 }
    // Below it, dragging up raises the sheet first, like Maps.
    return velocity.y < 0 || atTop
  }

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer) -> Bool {
    // Scroll views in the content wait until the sheet decides whether the drag is its own.
    guard gestureRecognizer === pan, let scrollView = other.view as? UIScrollView else { return false }
    return other === scrollView.panGestureRecognizer && scrollView.isDescendant(of: contentView)
  }

  private func scrollView(at point: CGPoint) -> UIScrollView? {
    var view = contentView.hitTest(point, with: nil)
    while let current = view, current !== contentView {
      if let scrollView = current as? UIScrollView,
        scrollView.contentSize.height > scrollView.bounds.height - scrollView.adjustedContentInset.top - scrollView.adjustedContentInset.bottom
      {
        return scrollView
      }
      view = current.superview
    }
    return nil
  }

  // MARK: Keyboard

  @objc private func keyboardWillChange(_ notification: Notification) {
    guard let window, let info = notification.userInfo,
      let endFrame = (info[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue
    else { return }
    // Only a text input inside the sheet lifts it. Inputs behind the sheet keep their own handling.
    let focusedInside = panel.containsFirstResponder
    let keyboardInSelf = convert(endFrame, from: window.screen.coordinateSpace)
    let overlap = focusedInside ? max(0, bounds.maxY - keyboardInSelf.minY) : 0
    applyKeyboard(height: overlap, info: info)
  }

  @objc private func keyboardWillHide(_ notification: Notification) {
    applyKeyboard(height: 0, info: notification.userInfo ?? [:])
  }

  private func applyKeyboard(height: CGFloat, info: [AnyHashable: Any]) {
    guard height != keyboardHeight else { return }
    keyboardHeight = height
    guard isOpen, !isDragging else { return }
    let duration = (info[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double) ?? 0.25
    let curveValue = (info[UIResponder.keyboardAnimationCurveUserInfoKey] as? Int) ?? UIView.AnimationCurve.easeInOut.rawValue
    let target = top(for: detent)
    panelTop = target
    report(top: target, contentTop: target)
    let options = UIView.AnimationOptions(rawValue: UInt(curveValue) << 16)
    UIView.animate(withDuration: duration, delay: 0, options: [options, .beginFromCurrentState]) {
      self.layoutPanel()
      self.updateDimming()
    }
  }
}
