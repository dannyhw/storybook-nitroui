internal import Foundation
internal import UniformTypeIdentifiers

extension PickedFile {
  /// Describes a local file. `name` defaults to the file's last path component.
  static func from(url: URL, name: String? = nil) -> PickedFile {
    let values = try? url.resourceValues(forKeys: [.fileSizeKey, .contentTypeKey])
    let type = values?.contentType ?? UTType(filenameExtension: url.pathExtension)
    return PickedFile(
      uri: url.absoluteString,
      name: name ?? url.lastPathComponent,
      mimeType: type?.preferredMIMEType,
      size: values?.fileSize.map(Double.init))
  }
}
