// SVG path data to the small command set the native icon view draws: absolute M, L, C and Z.
// Relative commands become absolute, H/V become L, Q/T/S become C and elliptical arcs become
// cubic Béziers (SVG 1.1 implementation notes, F.6), so each platform only needs moveTo, lineTo,
// cubicTo and close.

const argumentCounts: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 }

/** Reads SVG path data one command letter, number or arc flag at a time. */
class Scanner {
  index = 0
  constructor(private readonly text: string) {}

  private skipSeparators() {
    while (this.index < this.text.length && /[\s,]/.test(this.text[this.index]!)) this.index++
  }

  /** The next command letter, if one comes next. */
  command(): string | undefined {
    this.skipSeparators()
    const char = this.text[this.index]
    if (char !== undefined && /[MmLlHhVvCcSsQqTtAaZz]/.test(char)) {
      this.index++
      return char
    }
    return undefined
  }

  done() {
    this.skipSeparators()
    return this.index >= this.text.length
  }

  number(): number | undefined {
    this.skipSeparators()
    const match = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(this.text.slice(this.index, this.index + 40))
    if (match === null) return undefined
    this.index += match[0].length
    return Number.parseFloat(match[0])
  }

  /** Arc flags are single digits and may be written without separators ("a.5.5 0 010 1"). */
  flag(): number | undefined {
    this.skipSeparators()
    const char = this.text[this.index]
    if (char !== '0' && char !== '1') return undefined
    this.index++
    return char === '1' ? 1 : 0
  }
}

function round(value: number) {
  return Math.round(value * 10000) / 10000
}

function arcToCubics(x1: number, y1: number, rxIn: number, ryIn: number, angle: number, largeArc: boolean, sweep: boolean, x2: number, y2: number): number[][] {
  if (x1 === x2 && y1 === y2) return []
  let rx = Math.abs(rxIn)
  let ry = Math.abs(ryIn)
  if (rx === 0 || ry === 0) return [[x1, y1, x2, y2, x2, y2]]
  const phi = (angle * Math.PI) / 180
  const cos = Math.cos(phi)
  const sin = Math.sin(phi)
  const dx = (x1 - x2) / 2
  const dy = (y1 - y2) / 2
  const x1p = cos * dx + sin * dy
  const y1p = -sin * dx + cos * dy
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry)
  if (lambda > 1) {
    rx *= Math.sqrt(lambda)
    ry *= Math.sqrt(lambda)
  }
  const numerator = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p
  const denominator = rx * rx * y1p * y1p + ry * ry * x1p * x1p
  let factor = Math.sqrt(Math.max(0, numerator / denominator))
  if (largeArc === sweep) factor = -factor
  const cxp = (factor * rx * y1p) / ry
  const cyp = (-factor * ry * x1p) / rx
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2
  const angleBetween = (ux: number, uy: number, vx: number, vy: number) => {
    const sign = ux * vy - uy * vx < 0 ? -1 : 1
    const dot = (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy))
    return sign * Math.acos(Math.min(1, Math.max(-1, dot)))
  }
  const theta1 = angleBetween(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry)
  let delta = angleBetween((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry)
  if (!sweep && delta > 0) delta -= 2 * Math.PI
  if (sweep && delta < 0) delta += 2 * Math.PI
  const segments = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2)))
  const step = delta / segments
  const k = (4 / 3) * Math.tan(step / 4)
  const point = (t: number) => {
    const x = rx * Math.cos(t)
    const y = ry * Math.sin(t)
    return [cos * x - sin * y + cx, sin * x + cos * y + cy] as const
  }
  const derivative = (t: number) => {
    const x = -rx * Math.sin(t)
    const y = ry * Math.cos(t)
    return [cos * x - sin * y, sin * x + cos * y] as const
  }
  const curves: number[][] = []
  let t = theta1
  for (let i = 0; i < segments; i++) {
    const t2 = t + step
    const [px1, py1] = point(t)
    const [px2, py2] = i === segments - 1 ? [x2, y2] : point(t2)
    const [d1x, d1y] = derivative(t)
    const [d2x, d2y] = derivative(t2)
    curves.push([px1 + k * d1x, py1 + k * d1y, px2 - k * d2x, py2 - k * d2y, px2, py2])
    t = t2
  }
  return curves
}

const cache = new Map<string, string>()

/**
 * Converts SVG path data (`d`) to absolute `M`, `L`, `C` and `Z` commands separated by spaces, the
 * form `VectorIcon` draws natively. Results are cached per input string.
 */
export function normalizeSvgPath(d: string): string {
  const cached = cache.get(d)
  if (cached !== undefined) return cached
  const scanner = new Scanner(d)
  const out: string[] = []
  let x = 0
  let y = 0
  let startX = 0
  let startY = 0
  // The last control point, for S and T reflections.
  let lastCubic: [number, number] | undefined
  let lastQuad: [number, number] | undefined
  let command = ''
  const emit = (letter: string, ...values: number[]) => {
    out.push(letter)
    for (const value of values) out.push(String(round(value)))
  }
  while (!scanner.done()) {
    const next = scanner.command()
    if (next !== undefined) {
      command = next
      if (command === 'z' || command === 'Z') {
        emit('Z')
        x = startX
        y = startY
        lastCubic = undefined
        lastQuad = undefined
        continue
      }
    }
    const lower = command.toLowerCase()
    const count = argumentCounts[lower]
    if (count === undefined || count === 0) break
    const args: number[] = []
    for (let k = 0; k < count; k++) {
      const value = lower === 'a' && (k === 3 || k === 4) ? scanner.flag() : scanner.number()
      if (value === undefined) break
      args.push(value)
    }
    if (args.length < count) break
    const relative = command === lower
    const ox = relative ? x : 0
    const oy = relative ? y : 0
    let nextCubic: [number, number] | undefined
    let nextQuad: [number, number] | undefined
    switch (lower) {
      case 'm': {
        x = ox + args[0]!
        y = oy + args[1]!
        startX = x
        startY = y
        emit('M', x, y)
        // Further pairs after a moveto are linetos.
        command = relative ? 'l' : 'L'
        break
      }
      case 'l':
        x = ox + args[0]!
        y = oy + args[1]!
        emit('L', x, y)
        break
      case 'h':
        x = ox + args[0]!
        emit('L', x, y)
        break
      case 'v':
        y = oy + args[0]!
        emit('L', x, y)
        break
      case 'c': {
        const [c1x, c1y, c2x, c2y, ex, ey] = args.map((value, index) => value + (index % 2 === 0 ? ox : oy)) as [number, number, number, number, number, number]
        emit('C', c1x, c1y, c2x, c2y, ex, ey)
        nextCubic = [c2x, c2y]
        x = ex
        y = ey
        break
      }
      case 's': {
        const [c1x, c1y] = lastCubic === undefined ? [x, y] : [2 * x - lastCubic[0], 2 * y - lastCubic[1]]
        const [c2x, c2y, ex, ey] = args.map((value, index) => value + (index % 2 === 0 ? ox : oy)) as [number, number, number, number]
        emit('C', c1x, c1y, c2x, c2y, ex, ey)
        nextCubic = [c2x, c2y]
        x = ex
        y = ey
        break
      }
      case 'q': {
        const [qx, qy, ex, ey] = args.map((value, index) => value + (index % 2 === 0 ? ox : oy)) as [number, number, number, number]
        emit('C', x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey)
        nextQuad = [qx, qy]
        x = ex
        y = ey
        break
      }
      case 't': {
        const [qx, qy] = lastQuad === undefined ? [x, y] : [2 * x - lastQuad[0], 2 * y - lastQuad[1]]
        const ex = ox + args[0]!
        const ey = oy + args[1]!
        emit('C', x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey)
        nextQuad = [qx, qy]
        x = ex
        y = ey
        break
      }
      case 'a': {
        const [rx, ry, angle, largeArc, sweep, ex, ey] = args as [number, number, number, number, number, number, number]
        const endX = ox + ex
        const endY = oy + ey
        for (const curve of arcToCubics(x, y, rx, ry, angle, largeArc !== 0, sweep !== 0, endX, endY)) emit('C', ...curve)
        x = endX
        y = endY
        break
      }
    }
    lastCubic = nextCubic
    lastQuad = nextQuad
  }
  const result = out.join(' ')
  cache.set(d, result)
  return result
}
