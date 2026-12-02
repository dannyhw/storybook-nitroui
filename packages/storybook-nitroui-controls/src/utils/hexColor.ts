/** Parses `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa` into 0xRRGGBBAA. Returns undefined otherwise. */
export function parseHexColor(text: string): number | undefined {
  const match = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(text.trim())
  if (match === null) {
    return undefined
  }
  let hex = match[1]!
  if (hex.length <= 4) {
    hex = [...hex].map((digit) => digit + digit).join('')
  }
  if (hex.length === 6) {
    hex += 'ff'
  }
  return Number.parseInt(hex, 16) >>> 0
}

/** Formats 0xRRGGBBAA as `#rrggbb`, or `#rrggbbaa` when `withAlpha` is true or alpha is not opaque. */
export function formatHexColor(rgba: number, withAlpha: boolean): string {
  const value = rgba >>> 0
  const alpha = value & 0xff
  const hex = value.toString(16).padStart(8, '0')
  return withAlpha || alpha !== 0xff ? `#${hex}` : `#${hex.slice(0, 6)}`
}
