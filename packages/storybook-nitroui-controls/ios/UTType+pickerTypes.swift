internal import UniformTypeIdentifiers

extension UTType {
  /// Maps `image/*`, `application/pdf` or `.json` to a content type. Unknown entries map to nil.
  init?(pickerType: String) {
    let type = pickerType.trimmingCharacters(in: .whitespaces).lowercased()
    switch type {
    case "*/*", "*": self = .item
    case "image/*": self = .image
    case "video/*": self = .movie
    case "audio/*": self = .audio
    case "text/*": self = .text
    case "application/*": self = .data
    default:
      if type.hasPrefix(".") {
        self.init(filenameExtension: String(type.dropFirst()))
      } else {
        self.init(mimeType: type)
      }
    }
  }
}
