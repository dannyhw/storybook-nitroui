/// Clamps and snaps a value to `minimum + k * step` inside `minimum...maximum`.
struct SteppedValue {
  var minimum: Double
  var maximum: Double
  var step: Double

  func clamp(_ value: Double) -> Double {
    guard minimum <= maximum else { return minimum }
    return min(maximum, max(minimum, value))
  }

  func snap(_ value: Double) -> Double {
    let clamped = clamp(value)
    guard step > 0, minimum.isFinite else { return clamped }
    let steps = ((clamped - minimum) / step).rounded()
    // Round away floating point noise such as 0.30000000000000004.
    let snapped = ((minimum + steps * step) * 1e9).rounded() / 1e9
    return clamp(snapped)
  }
}
