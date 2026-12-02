// Color strings in the formats web Storybook's color control accepts, converted to the hex the native
// color well takes. Unknown keywords return undefined (the well then shows the last valid color).

const keywords: Record<string, string> = {
  black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00',
  orange: '#ffa500', purple: '#800080', pink: '#ffc0cb', gray: '#808080', grey: '#808080', cyan: '#00ffff',
  magenta: '#ff00ff', lime: '#00ff00', navy: '#000080', teal: '#008080', maroon: '#800000', olive: '#808000',
  silver: '#c0c0c0', aqua: '#00ffff', fuchsia: '#ff00ff', transparent: '#00000000', rebeccapurple: '#663399',
}

function hex2(value: number) {
  return Math.round(Math.min(255, Math.max(0, value))).toString(16).padStart(2, '0')
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return [f(0) * 255, f(8) * 255, f(4) * 255]
}

function channel(part: string, max: number) {
  const trimmed = part.trim()
  return trimmed.endsWith('%') ? (Number.parseFloat(trimmed) / 100) * max : Number.parseFloat(trimmed)
}

/** `#rrggbb` or `#rrggbbaa`, or undefined when the string is not a color. */
export function toHex(color: string | undefined): string | undefined {
  if (color === undefined) return undefined
  const value = color.trim().toLowerCase()
  if (keywords[value] !== undefined) return keywords[value]
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value)?.[1]
  if (hex !== undefined) {
    return hex.length <= 4 ? `#${[...hex].map((digit) => digit + digit).join('')}` : `#${hex}`
  }
  const fn = /^(rgba?|hsla?)\((.*)\)$/.exec(value)
  if (fn === null) return undefined
  const parts = (fn[2] ?? '').split(/[\s,/]+/).filter(Boolean)
  if (parts.length < 3) return undefined
  const alpha = parts[3] === undefined ? 1 : channel(parts[3], 1)
  let rgb: [number, number, number]
  if (fn[1]?.startsWith('rgb')) rgb = [channel(parts[0]!, 255), channel(parts[1]!, 255), channel(parts[2]!, 255)]
  else rgb = hslToRgb(Number.parseFloat(parts[0]!), channel(parts[1]!, 1), channel(parts[2]!, 1))
  if (rgb.some(Number.isNaN) || Number.isNaN(alpha)) return undefined
  return `#${rgb.map(hex2).join('')}${alpha < 1 ? hex2(alpha * 255) : ''}`
}
