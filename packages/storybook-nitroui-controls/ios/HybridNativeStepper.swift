internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridNativeStepper: HybridNativeStepperSpec {
  typealias AllowedChildrenType = Never

  let view = StepperFieldView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private var measurer: LayoutMeasurer?
  private var listener: (any Callback<(Double), Void>)?
  private let signButton = UIBarButtonItem(title: "+/-", style: .plain, target: nil, action: nil)

  override init() throws {
    try super.init()
    measurer = LayoutMeasurer(node: layoutNode.ref, view: view)
    view.stepper.autorepeat = true
    view.stepper.addAction(UIAction { [weak self] _ in self?.stepperChanged() }, for: .valueChanged)
    view.field.addAction(UIAction { [weak self] _ in self?.commitText() }, for: .editingDidEnd)
    view.field.inputAccessoryView = makeAccessory()
  }

  var value: Double = 0 { didSet { apply() } }
  var minimumValue: Double = -.infinity
  var maximumValue: Double = .infinity
  var step: Double = 1
  var enabled: Bool = true {
    didSet {
      view.field.isEnabled = enabled
      view.stepper.isEnabled = enabled
    }
  }

  private var range: SteppedValue {
    SteppedValue(minimum: minimumValue, maximum: maximumValue, step: 0)
  }

  func afterUpdate() {
    apply()
  }

  private func apply() {
    // UIStepper needs finite bounds and clamps its value to them, so set bounds first.
    let limit = 1e15
    view.stepper.minimumValue = minimumValue.isFinite ? minimumValue : -limit
    view.stepper.maximumValue = maximumValue.isFinite ? max(minimumValue, maximumValue) : limit
    view.stepper.stepValue = step > 0 ? step : 1
    view.stepper.value = value
    signButton.isEnabled = minimumValue < 0
    if !view.field.isEditing {
      view.field.text = NumberText.format(value)
    }
  }

  private func stepperChanged() {
    // Step from the current value rather than snapping to a grid, like the web number control.
    let next = range.clamp((view.stepper.value * 1e9).rounded() / 1e9)
    commit(next)
  }

  private func commitText() {
    guard let parsed = NumberText.parse(view.field.text ?? "") else {
      view.field.text = NumberText.format(value)
      return
    }
    commit(range.clamp(parsed))
  }

  private func commit(_ next: Double) {
    let changed = next != value
    value = next
    view.field.text = NumberText.format(next)
    if changed {
      listener?.emit(next)
    }
  }

  private func makeAccessory() -> UIToolbar {
    let toolbar = UIToolbar()
    signButton.primaryAction = UIAction(title: "+/-") { [weak self] _ in
      guard let field = self?.view.field else { return }
      let text = field.text ?? ""
      field.text = text.hasPrefix("-") ? String(text.dropFirst()) : "-" + text
    }
    let done = UIBarButtonItem(systemItem: .done, primaryAction: UIAction { [weak self] _ in
      self?.view.field.resignFirstResponder()
    })
    toolbar.items = [signButton, .flexibleSpace(), done]
    toolbar.sizeToFit()
    return toolbar
  }

  func setOnValueChange(listener: (any Callback<(Double), Void>)?) throws {
    self.listener = listener
  }
}
