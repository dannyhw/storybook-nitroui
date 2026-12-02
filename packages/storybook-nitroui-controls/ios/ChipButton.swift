internal import UIKit

extension UIButton {
  /// A capsule toggle button: gray when off, tinted with a checkmark when on.
  static func makeChip(title: String) -> UIButton {
    let button = UIButton(configuration: .gray())
    button.changesSelectionAsPrimaryAction = true
    button.configurationUpdateHandler = { button in
      var configuration: UIButton.Configuration = button.isSelected ? .tinted() : .gray()
      configuration.title = title
      configuration.cornerStyle = .capsule
      configuration.buttonSize = .small
      configuration.image = button.isSelected ? UIImage(systemName: "checkmark") : nil
      configuration.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(pointSize: 11, weight: .bold)
      configuration.imagePadding = 4
      if !button.isSelected {
        configuration.baseForegroundColor = .label
      }
      button.configuration = configuration
    }
    return button
  }
}
