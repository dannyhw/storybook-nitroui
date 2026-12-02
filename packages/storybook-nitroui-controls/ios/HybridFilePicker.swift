internal import NitroModules
internal import PhotosUI
internal import UIKit
internal import UniformTypeIdentifiers

final class HybridFilePicker: HybridFilePickerSpec {
  static func pickFile(options: PickFileOptions) throws -> any Promise<[PickedFile]> {
    let promise = Promise___StorybookNitroControls__SwiftContainer_swift__Array___StorybookNitroControls__PickedFile_.pending()
    guard let presenter = UIApplication.shared.topViewController else {
      promise.reject(error: RuntimeError("pickFile: no view controller to present from."))
      return promise
    }
    let types = options.types.map { $0.trimmingCharacters(in: .whitespaces).lowercased() }
    let finish: ([PickedFile]) -> Void = { files in promise.resolve(result: files) }
    if let filter = photoFilter(for: types) {
      PhotoPickerSession.present(filter: filter, multiple: options.multiple, from: presenter, finish: finish)
    } else {
      let contentTypes = types.compactMap(UTType.init(pickerType:))
      DocumentPickerSession.present(types: contentTypes, multiple: options.multiple, from: presenter, finish: finish)
    }
    return promise
  }

  /// PHPicker handles a request when every type is an image or video type.
  private static func photoFilter(for types: [String]) -> PHPickerFilter? {
    guard !types.isEmpty else { return nil }
    let images = types.allSatisfy { $0.hasPrefix("image/") }
    let videos = types.allSatisfy { $0.hasPrefix("video/") }
    let media = types.allSatisfy { $0.hasPrefix("image/") || $0.hasPrefix("video/") }
    if images { return .images }
    if videos { return .videos }
    if media { return .any(of: [.images, .videos]) }
    return nil
  }
}
