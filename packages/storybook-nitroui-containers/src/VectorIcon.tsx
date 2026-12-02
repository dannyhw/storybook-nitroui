import { memo, useMemo } from 'react'
import { processColor, type ColorValue, type SharedViewProps } from 'nitro-ui-renderer'
import { NativeVectorIconHost } from './NativeVectorIconHost'
import { normalizeSvgPath } from './svgPath'

/** One filled path of a {@link VectorIcon}. */
export interface VectorIconPath {
  /** SVG path data, as in `<path d="…">`. */
  d: string
  /** The fill. Defaults to the icon's `color`. */
  color?: ColorValue
  /** SVG `fill-rule`. Defaults to `'nonzero'`. */
  fillRule?: 'nonzero' | 'evenodd'
  /** Index of an earlier path in the same icon that clips this one, like an SVG mask or clip path. */
  clipTo?: number
}

/** Props for a {@link VectorIcon}. */
export interface VectorIconProps extends Omit<SharedViewProps, 'children'> {
  /** The paths, drawn in order. A string is one path. */
  paths: string | readonly (string | VectorIconPath)[]
  /** SVG `viewBox`: `[minX, minY, width, height]`. Defaults to `[0, 0, 14, 14]`, the box of `@storybook/icons`. */
  viewBox?: readonly [number, number, number, number]
  /** Fill for paths without their own color (SVG `currentColor`). */
  color?: ColorValue
  /** Width and height in points, unless `layout` sets them. Defaults to 14. */
  size?: number
}

/**
 * A native vector icon: SVG path data drawn with `CAShapeLayer` on iOS and `Path` on Android, scaled
 * to fit its frame. NitroUI has no SVG support, so this takes the path data of an SVG icon directly.
 */
export const VectorIcon = memo(function VectorIcon({ paths, viewBox = [0, 0, 14, 14], color = 0x000000ff, size = 14, layout, ...rest }: VectorIconProps) {
  const layers = useMemo(() => {
    const list = typeof paths === 'string' ? [{ d: paths }] : paths.map((path) => (typeof path === 'string' ? { d: path } : path))
    return {
      paths: list.map((path) => normalizeSvgPath(path.d)),
      colors: list.map((path) => processColor(path.color ?? color)),
      fillRules: list.map((path) => (path.fillRule === 'evenodd' ? 1 : 0)),
      clips: list.map((path) => path.clipTo ?? -1),
    }
  }, [paths, color])
  const box = useMemo(() => [...viewBox], [viewBox[0], viewBox[1], viewBox[2], viewBox[3]])
  return (
    <NativeVectorIconHost
      {...rest}
      viewBox={box}
      paths={layers.paths}
      colors={layers.colors}
      fillRules={layers.fillRules}
      clips={layers.clips}
      isUserInteractionEnabled={false}
      layout={{ width: size, height: size, flexShrink: 0, ...layout }}
    />
  )
})
