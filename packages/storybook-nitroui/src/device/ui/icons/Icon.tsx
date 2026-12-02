import { memo } from 'react'
import type { ColorValue, SharedViewProps } from 'nitro-ui-renderer'
import { VectorIcon, type VectorIconPath } from 'storybook-nitroui-containers'

/** An SVG icon as data: its view box and its filled paths. */
export type IconData = {
  viewBox: readonly number[]
  paths: readonly VectorIconPath[]
}

/**
 * Draws an icon from `@storybook/icons` (or any `IconData`) with the native vector icon view.
 * Paths without their own color take `color`, like SVG `currentColor`.
 */
export const Icon = memo(function Icon({ icon, color, size = 14, layout }: {
  icon: IconData
  color: ColorValue
  size?: number
  layout?: SharedViewProps['layout']
}) {
  return (
    <VectorIcon
      paths={icon.paths}
      viewBox={icon.viewBox as [number, number, number, number]}
      color={color}
      size={size}
      layout={layout}
    />
  )
})
