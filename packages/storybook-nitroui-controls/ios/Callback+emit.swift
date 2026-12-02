internal import NitroModules
internal import NitroUIRenderer

extension Callback where Return == Void {
  /// Calls the JavaScript listener synchronously. JavaScript runs on the main thread, as do UIKit events.
  func emit(_ arguments: Arguments) {
    do {
      try callSync(arguments)
    } catch {
      UIErrorHandler.report(error)
    }
  }
}
