internal import UIKit

extension UIButton {
  /// A gray button showing a title and an up/down chevron, that opens its menu on tap.
  static func makeMenuButton() -> UIButton {
    var configuration = UIButton.Configuration.gray()
    configuration.image = UIImage(systemName: "chevron.up.chevron.down")
    configuration.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(pointSize: 11, weight: .semibold)
    configuration.imagePlacement = .trailing
    configuration.imagePadding = 6
    configuration.titleLineBreakMode = .byTruncatingTail
    let button = UIButton(configuration: configuration)
    button.showsMenuAsPrimaryAction = true
    button.contentHorizontalAlignment = .leading
    return button
  }

  /// Sets the title, dimmed when it is a placeholder.
  func setMenuTitle(_ title: String, isPlaceholder: Bool) {
    guard var configuration = configuration else { return }
    configuration.title = title
    configuration.baseForegroundColor = isPlaceholder ? .secondaryLabel : .label
    self.configuration = configuration
  }
}
