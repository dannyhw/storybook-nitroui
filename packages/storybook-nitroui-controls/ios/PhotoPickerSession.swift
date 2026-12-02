internal import NitroModules
internal import PhotosUI
internal import UIKit
internal import UniformTypeIdentifiers

/// Presents PHPickerViewController and resolves once with copies of the picked media
/// in the temporary directory. Needs no photo library permission.
final class PhotoPickerSession: NSObject, PHPickerViewControllerDelegate {
  private static var active: Set<PhotoPickerSession> = []
  private let finish: ([PickedFile]) -> Void

  private init(finish: @escaping ([PickedFile]) -> Void) {
    self.finish = finish
  }

  static func present(filter: PHPickerFilter?, multiple: Bool, from presenter: UIViewController, finish: @escaping ([PickedFile]) -> Void) {
    let session = PhotoPickerSession(finish: finish)
    var configuration = PHPickerConfiguration()
    configuration.filter = filter
    configuration.selectionLimit = multiple ? 0 : 1
    let picker = PHPickerViewController(configuration: configuration)
    picker.delegate = session
    active.insert(session)
    presenter.present(picker, animated: true)
  }

  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    picker.dismiss(animated: true)
    guard Self.active.contains(self) else { return }
    let group = DispatchGroup()
    var files = [PickedFile?](repeating: nil, count: results.count)
    for (index, result) in results.enumerated() {
      let provider = result.itemProvider
      guard let identifier = provider.registeredTypeIdentifiers.first(where: { UTType($0)?.conforms(to: .data) == true })
        ?? provider.registeredTypeIdentifiers.first else { continue }
      group.enter()
      provider.loadFileRepresentation(forTypeIdentifier: identifier) { url, _ in
        // The provided file is deleted when this handler returns, so copy it first.
        if let url {
          let type = UTType(identifier)
          let base = provider.suggestedName ?? url.deletingPathExtension().lastPathComponent
          let ext = url.pathExtension.isEmpty ? (type?.preferredFilenameExtension ?? "") : url.pathExtension
          let name = ext.isEmpty ? base : "\(base).\(ext)"
          let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
          let destination = directory.appendingPathComponent(name)
          do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try FileManager.default.copyItem(at: url, to: destination)
            DispatchQueue.main.async { files[index] = PickedFile.from(url: destination, name: name) }
          } catch {}
        }
        DispatchQueue.main.async { group.leave() }
      }
    }
    group.notify(queue: .main) { [self] in
      Self.active.remove(self)
      finish(files.compactMap { $0 })
    }
  }
}
