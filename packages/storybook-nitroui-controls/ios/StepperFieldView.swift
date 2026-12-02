internal import UIKit

/// A decimal text field followed by a UIStepper. Sizes itself.
final class StepperFieldView: UIView {
  let field = UITextField()
  let stepper = UIStepper()
  private let spacing: CGFloat = 8
  private let fieldWidth: CGFloat = 88

  override init(frame: CGRect) {
    super.init(frame: frame)
    field.borderStyle = .roundedRect
    field.textAlignment = .right
    field.keyboardType = .decimalPad
    field.font = .monospacedDigitSystemFont(ofSize: UIFont.labelFontSize, weight: .regular)
    field.adjustsFontSizeToFitWidth = true
    addSubview(field)
    addSubview(stepper)
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  override func sizeThatFits(_ size: CGSize) -> CGSize {
    let stepperSize = stepper.intrinsicContentSize
    let height = max(stepperSize.height, 34)
    return CGSize(width: fieldWidth + spacing + stepperSize.width, height: height)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let stepperSize = stepper.intrinsicContentSize
    let stepperX = bounds.width - stepperSize.width
    stepper.frame = CGRect(
      x: stepperX, y: (bounds.height - stepperSize.height) / 2,
      width: stepperSize.width, height: stepperSize.height)
    let fieldHeight = min(bounds.height, 34)
    field.frame = CGRect(
      x: 0, y: (bounds.height - fieldHeight) / 2,
      width: max(0, stepperX - spacing), height: fieldHeight)
  }
}
