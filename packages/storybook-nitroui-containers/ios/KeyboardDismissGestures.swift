internal import UIKit

/// Ends editing of a text input inside `container` the way native forms and sheets do: a tap or a drag
/// anywhere else in the window dismisses the keyboard, and Return in a single-line field does too.
///
/// The recognizers sit on the window, so they also see taps on the views behind a non-modal sheet. They
/// never cancel or delay other touches, and receive touches only while a text input inside `container`
/// is the first responder.
///
/// TODO: NitroUI 0.4 has no `keyboardDismissMode`, return-key event or `returnKeyType` for `TextInput`,
/// so the sheet does this natively.
final class KeyboardDismissGestures: NSObject, UIGestureRecognizerDelegate {
  private weak var container: UIView?
  private weak var window: UIWindow?
  private lazy var tap = makeRecognizer(UITapGestureRecognizer(target: self, action: #selector(dismiss)))
  private lazy var pan = makeRecognizer(UIPanGestureRecognizer(target: self, action: #selector(handlePan(_:))))

  init(container: UIView) {
    self.container = container
    super.init()
    NotificationCenter.default.addObserver(
      self, selector: #selector(textFieldDidBeginEditing(_:)), name: UITextField.textDidBeginEditingNotification, object: nil
    )
  }

  /// Moves the recognizers to the container's current window.
  func attach(to window: UIWindow?) {
    guard window !== self.window else { return }
    if let previous = self.window {
      previous.removeGestureRecognizer(tap)
      previous.removeGestureRecognizer(pan)
    }
    self.window = window
    window?.addGestureRecognizer(tap)
    window?.addGestureRecognizer(pan)
  }

  /// Hides the keyboard if a text input inside the container has it.
  @objc func dismiss() {
    guard let container, container.containsFirstResponder else { return }
    container.endEditing(true)
  }

  private func makeRecognizer<T: UIGestureRecognizer>(_ recognizer: T) -> T {
    recognizer.cancelsTouchesInView = false
    recognizer.delaysTouchesBegan = false
    recognizer.delaysTouchesEnded = false
    recognizer.delegate = self
    return recognizer
  }

  @objc private func handlePan(_ gesture: UIPanGestureRecognizer) {
    if gesture.state == .began { dismiss() }
  }

  // MARK: Return key

  /// A single-line field in the container shows a Done key that ends editing, like a native form.
  @objc private func textFieldDidBeginEditing(_ notification: Notification) {
    guard let field = notification.object as? UITextField, let container, field.isDescendant(of: container) else { return }
    // A target for `editingDidEndOnExit` makes UITextField resign when Return is pressed.
    field.addTarget(self, action: #selector(returnPressed), for: .editingDidEndOnExit)
    if field.returnKeyType != .done {
      field.returnKeyType = .done
      field.reloadInputViews()
    }
  }

  @objc private func returnPressed() {}

  // MARK: UIGestureRecognizerDelegate

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    guard let container, container.containsFirstResponder else { return false }
    // Touches on a text input (the focused one, another field, a story's own input) move the caret or
    // the focus instead.
    var view = touch.view
    while let current = view {
      if current is UITextInput { return false }
      view = current.superview
    }
    return true
  }

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
    return true
  }
}
