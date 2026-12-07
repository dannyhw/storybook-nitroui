/**
 * Screenshots of a device's story canvas: the host captures the whole screen with simulator or
 * emulator tooling, then crops it to the canvas frame the device reports after the render settles.
 *
 * TODO: a native snapshot of the canvas view (UIGraphicsImageRenderer / View.drawToBitmap) through a
 * Nitro module would also work on physical devices and ignore overlapping chrome. NitroUI has no
 * snapshot API, and its host views cannot be passed to another Nitro module yet.
 */
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import pixelmatch from 'pixelmatch'
import { PNG } from 'pngjs'
import type { DeviceInfo, Frame } from '../remote/protocol.ts'
import { adbBinary, androidSerialFor, simulatorFor } from './host-devices.ts'

const run = promisify(execFile)
/** A capture holds the device's render queue (`render-queue.ts`), so a wedged `adb` or `simctl` must not hang it. */
const CAPTURE_TIMEOUT_MS = 30_000

/** A PNG of the whole device screen. */
export async function captureScreen(device: DeviceInfo): Promise<Buffer> {
  if (device.platform === 'android') {
    const serial = await androidSerialFor(device)
    const { stdout } = await run(adbBinary(), ['-s', serial, 'exec-out', 'screencap', '-p'], { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024, timeout: CAPTURE_TIMEOUT_MS })
    return stdout as unknown as Buffer
  }
  const udid = await simulatorFor(device)
  const directory = await mkdtemp(join(tmpdir(), 'storybook-nitroui-'))
  try {
    const path = join(directory, 'screen.png')
    await run('xcrun', ['simctl', 'io', udid, 'screenshot', '--type=png', path], { timeout: CAPTURE_TIMEOUT_MS })
    return await readFile(path)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

/** Crops a screen PNG to a frame in window points; the scale comes from the image width. */
export function cropToFrame(png: Buffer, frame: Frame, window: { width: number; height: number }): Buffer {
  const image = PNG.sync.read(png)
  const scale = image.width / window.width
  const x = Math.max(0, Math.round(frame.x * scale))
  const y = Math.max(0, Math.round(frame.y * scale))
  const width = Math.min(image.width - x, Math.round(frame.width * scale))
  const height = Math.min(image.height - y, Math.round(frame.height * scale))
  if (width <= 0 || height <= 0) throw new Error('The story canvas is outside the screen.')
  const out = new PNG({ width, height })
  PNG.bitblt(image, out, x, y, width, height, 0, 0)
  return PNG.sync.write(out)
}

/**
 * A PNG resized from device pixels to points (iOS) or dp (Android), where `scale` is pixels per point.
 * Each output pixel averages the source area it covers, so whole scales (2, 3) are a plain box filter
 * and Android's fractional densities (2.625, 2.75) land on exact dp instead of the nearest whole scale.
 * A model reads an image by its pixel area, so points cost it about `scale²` times less and show it the
 * layout at the size it was designed in.
 */
export function toPoints(png: Buffer, scale: number): Buffer {
  if (!(scale > 1)) return png
  const image = PNG.sync.read(png)
  const width = Math.max(1, Math.round(image.width / scale))
  const height = Math.max(1, Math.round(image.height / scale))
  const columns = areaWeights(image.width, width)
  const rows = areaWeights(image.height, height)
  // Horizontal pass into floats, then a vertical pass into the output. Channels are averaged straight, not
  // premultiplied: simulator and emulator screenshots are opaque, so alpha is always 255.
  const source = image.data
  const between = new Float32Array(width * image.height * 4)
  for (let y = 0; y < image.height; y++) {
    const row = y * image.width
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let k = columns.offsets[x]!; k < columns.offsets[x + 1]!; k++) {
        const i = (row + columns.indices[k]!) * 4
        const weight = columns.weights[k]!
        r += source[i]! * weight
        g += source[i + 1]! * weight
        b += source[i + 2]! * weight
        a += source[i + 3]! * weight
      }
      const o = (y * width + x) * 4
      between[o] = r
      between[o + 1] = g
      between[o + 2] = b
      between[o + 3] = a
    }
  }
  const out = new PNG({ width, height })
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let k = rows.offsets[y]!; k < rows.offsets[y + 1]!; k++) {
        const i = (rows.indices[k]! * width + x) * 4
        const weight = rows.weights[k]!
        r += between[i]! * weight
        g += between[i + 1]! * weight
        b += between[i + 2]! * weight
        a += between[i + 3]! * weight
      }
      const o = (y * width + x) * 4
      out.data[o] = Math.round(r)
      out.data[o + 1] = Math.round(g)
      out.data[o + 2] = Math.round(b)
      out.data[o + 3] = Math.round(a)
    }
  }
  return PNG.sync.write(out)
}

/**
 * For each of `to` output pixels, the source pixels it covers (`indices[offsets[i]..offsets[i + 1]]`)
 * and their share of it (`weights`, summing to 1).
 */
function areaWeights(from: number, to: number) {
  const step = from / to
  const offsets = new Uint32Array(to + 1)
  const indices: number[] = []
  const weights: number[] = []
  for (let i = 0; i < to; i++) {
    const start = i * step
    const end = Math.min(from, start + step)
    for (let s = Math.floor(start); s < end; s++) {
      const covered = Math.min(end, s + 1) - Math.max(start, s)
      if (covered > 1e-9) {
        indices.push(s)
        weights.push(covered / (end - start))
      }
    }
    offsets[i + 1] = indices.length
  }
  return { offsets, indices: Uint32Array.from(indices), weights: Float64Array.from(weights) }
}

/**
 * The screen's pixels per point, or undefined when the window doesn't fill the screen (Split View, Stage
 * Manager, Android multi-window): then the width and height ratios disagree, or the scale is implausible.
 */
export function screenScale(screen: Buffer, window: { width: number; height: number }): number | undefined {
  const { width, height } = pngSize(screen)
  const scale = width / window.width
  const vertical = height / window.height
  return Number.isFinite(scale) && scale >= 1 && scale <= 4 && Math.abs(scale - vertical) / scale <= 0.02 ? scale : undefined
}

/** A PNG's pixel size, read from its header without decoding it. */
export function pngSize(png: Buffer): { width: number; height: number } {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) }
}

export type ImageDiff = { mismatchedPixels: number; ratio: number; diff?: Buffer; sizeChanged: boolean }

/** Compares two PNGs; anti-aliasing is ignored and `threshold` is pixelmatch's colour threshold. */
export function diffImages(expected: Buffer, actual: Buffer, threshold = 0.1): ImageDiff {
  const a = PNG.sync.read(expected)
  const b = PNG.sync.read(actual)
  if (a.width !== b.width || a.height !== b.height) return { mismatchedPixels: Math.max(a.width * a.height, b.width * b.height), ratio: 1, sizeChanged: true }
  const diff = new PNG({ width: a.width, height: a.height })
  const mismatchedPixels = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold })
  return { mismatchedPixels, ratio: mismatchedPixels / (a.width * a.height), diff: mismatchedPixels > 0 ? PNG.sync.write(diff) : undefined, sizeChanged: false }
}
