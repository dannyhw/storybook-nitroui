import type { Option } from '../Option'

/** The index of `value` in `options`, or -1. */
export function optionIndex(options: readonly Option[], value: string | undefined): number {
  if (value === undefined) {
    return -1
  }
  return options.findIndex((option) => option.value === value)
}
