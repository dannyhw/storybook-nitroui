extension SheetDetent {
  /// The distinct detents in `detents`, from lowest to highest.
  static func ordered(_ detents: [SheetDetent]) -> [SheetDetent] {
    return [.collapsed, .medium, .large].filter { detents.contains($0) }
  }
}
