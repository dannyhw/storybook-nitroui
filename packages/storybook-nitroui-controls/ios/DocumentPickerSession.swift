internal import NitroModules
internal import UIKit
internal import UniformTypeIdentifiers

/// Presents UIDocumentPickerViewController and resolves once with copies of the picked files.
final class DocumentPickerSession: NSObject, UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate {
  private static var active: Set<DocumentPickerSession> = []
  private let finish: ([PickedFile]) -> Void

  private init(finish: @escaping ([PickedFile]) -> Void) {
    self.finish = finish
  }

  static func present(types: [UTType], multiple: Bool, from presenter: UIViewController, finish: @escaping ([PickedFile]) -> Void) {
    let session = DocumentPickerSession(finish: finish)
    let picker = UIDocumentPickerViewController(forOpeningContentTypes: types.isEmpty ? [.item] : types, asCopy: true)
    picker.allowsMultipleSelection = multiple
    picker.delegate = session
    picker.presentationController?.delegate = session
    active.insert(session)
    presenter.present(picker, animated: true)
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    complete(urls.map { PickedFile.from(url: $0) })
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    complete([])
  }

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    complete([])
  }

  private func complete(_ files: [PickedFile]) {
    guard Self.active.remove(self) != nil else { return }
    finish(files)
  }
}
