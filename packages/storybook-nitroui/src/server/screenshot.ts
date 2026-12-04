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

/** A PNG of the whole device screen. */
export async function captureScreen(device: DeviceInfo): Promise<Buffer> {
  if (device.platform === 'android') {
    const serial = await androidSerialFor(device)
    const { stdout } = await run(adbBinary(), ['-s', serial, 'exec-out', 'screencap', '-p'], { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 })
    return stdout as unknown as Buffer
  }
  const udid = await simulatorFor(device)
  const directory = await mkdtemp(join(tmpdir(), 'storybook-nitroui-'))
  try {
    const path = join(directory, 'screen.png')
    await run('xcrun', ['simctl', 'io', udid, 'screenshot', '--type=png', path])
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
