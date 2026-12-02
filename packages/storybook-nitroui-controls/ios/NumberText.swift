internal import Foundation

/// Formats and parses the numbers shown in number fields, in the current locale.
enum NumberText {
  private static let formatter: NumberFormatter = {
    let formatter = NumberFormatter()
    formatter.numberStyle = .decimal
    formatter.usesGroupingSeparator = false
    formatter.maximumFractionDigits = 6
    formatter.minimumFractionDigits = 0
    return formatter
  }()

  static func format(_ value: Double) -> String {
    formatter.string(from: NSNumber(value: value)) ?? String(value)
  }

  /// Accepts the locale's decimal separator and a plain `.`.
  static func parse(_ text: String) -> Double? {
    let trimmed = text.trimmingCharacters(in: .whitespaces)
    if trimmed.isEmpty { return nil }
    if let number = formatter.number(from: trimmed) { return number.doubleValue }
    return Double(trimmed.replacingOccurrences(of: ",", with: "."))
  }
}
