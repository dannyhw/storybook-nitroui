import { useMemo } from 'react'
import type { Option } from '../Option'

/** Option labels with a stable identity while the labels themselves do not change. */
export function useLabels(options: readonly Option[]): string[] {
  const key = options.map((option) => option.label).join('\u0000')
  return useMemo(() => options.map((option) => option.label), [key])
}
