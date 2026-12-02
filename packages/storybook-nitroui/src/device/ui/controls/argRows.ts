import { includeConditionalArg } from 'storybook/internal/csf'
import type { Args, Globals, Parameters, StrictArgTypes, StrictInputType } from 'storybook/internal/types'

// Which rows the Controls panel shows and in what order, following the web ArgsTable
// (addons/docs ArgsTable.tsx and controls/ControlsPanel.tsx; research/01-core-storybook.md §2.1).

export type ControlsParameters = {
  disable?: boolean
  include?: string[] | RegExp
  exclude?: string[] | RegExp
  sort?: 'none' | 'alpha' | 'requiredFirst'
  expanded?: boolean
  presetColors?: (string | { color: string; title?: string })[]
  hideNoControlsWarning?: boolean
}

export function controlsParameters(parameters: Parameters | undefined): ControlsParameters {
  return (parameters?.controls as ControlsParameters | undefined) ?? {}
}

function matches(name: string, filter: string[] | RegExp | undefined) {
  if (filter === undefined) return undefined
  return Array.isArray(filter) ? filter.includes(name) : filter.test(name)
}

/** `include`/`exclude` (core `filterArgTypes`), then `table.disable`. */
export function filterArgTypes(argTypes: StrictArgTypes, params: ControlsParameters): [string, StrictInputType][] {
  return Object.entries(argTypes).filter(([name, argType]) => {
    if (matches(name, params.include) === false) return false
    if (matches(name, params.exclude) === true) return false
    return (argType.table as { disable?: boolean } | undefined)?.disable !== true
  })
}

/** Whether an arg's `if` passes for the current args and globals. A malformed `if` hides nothing, as on web. */
export function isConditionMet(argType: StrictInputType, args: Args, globals: Globals) {
  try {
    return includeConditionalArg(argType, args, globals)
  } catch {
    return true
  }
}

function isRequired(argType: StrictInputType) {
  return (argType.type as { required?: boolean } | undefined)?.required === true
}

export function sortRows(rows: [string, StrictInputType][], sort: ControlsParameters['sort']) {
  if (sort === 'alpha') return [...rows].sort(([a], [b]) => a.localeCompare(b))
  if (sort === 'requiredFirst') {
    return [...rows].sort(([a, typeA], [b, typeB]) => Number(isRequired(typeB)) - Number(isRequired(typeA)) || a.localeCompare(b))
  }
  return rows
}

export type RowSection = { key: string; category?: string; subsections: { subcategory?: string; names: string[] }[] }

/**
 * Groups visible rows like the web table: ungrouped rows first, then one section per
 * `table.category`, each split by `table.subcategory` (a subcategory without a category makes a
 * top-level section of its own).
 */
export function groupRows(rows: [string, StrictInputType][]): RowSection[] {
  const ungrouped: string[] = []
  const sections = new Map<string, Map<string, string[]>>()
  for (const [name, argType] of rows) {
    const table = argType.table as { category?: string; subcategory?: string } | undefined
    if (table?.category === undefined && table?.subcategory === undefined) {
      ungrouped.push(name)
      continue
    }
    const category = table.category ?? ''
    const subsections = sections.get(category) ?? new Map<string, string[]>()
    sections.set(category, subsections)
    const subcategory = table.subcategory ?? ''
    subsections.set(subcategory, [...(subsections.get(subcategory) ?? []), name])
  }
  const result: RowSection[] = []
  if (ungrouped.length > 0) result.push({ key: '', subsections: [{ names: ungrouped }] })
  for (const [category, subsections] of sections) {
    result.push({
      key: category,
      category: category === '' ? undefined : category,
      subsections: [...subsections].map(([subcategory, names]) => ({ subcategory: subcategory === '' ? undefined : subcategory, names })),
    })
  }
  return result
}

/** The visible rows' names, in order, joined into one string so a selector can return a stable value. */
export function visibleRowKey(argTypes: StrictArgTypes, args: Args, globals: Globals, parameters: Parameters | undefined): string {
  const params = controlsParameters(parameters)
  const rows = sortRows(filterArgTypes(argTypes, params), params.sort).filter(([, argType]) => isConditionMet(argType, args, globals))
  return rows.map(([name]) => name).join('\u0000')
}

export type OptionEntry = { key: string; label: string; value: unknown }

/**
 * An argType's options as entries, the way web options controls normalise them: `options` (array, or
 * the legacy `{label: value}` object) with `control.labels`. With `mapping`, the arg holds the option
 * itself and the story receives the mapped value, so the entries hold the options either way.
 * `key` is a string for the native widgets, which take string values.
 */
export function optionEntries(argType: StrictInputType): OptionEntry[] | undefined {
  const options = (argType as { options?: readonly unknown[] | Record<string, unknown> }).options
  if (options === undefined) return undefined
  const labels = ((argType.control ?? {}) as { labels?: Record<string, string> }).labels ?? {}
  const pairs: [string, unknown][] = Array.isArray(options)
    ? options.map((option) => [labels[String(option)] ?? String(option), option])
    : Object.entries(options)
  return pairs.map(([label, value], index) => ({ key: String(index), label, value }))
}

export function optionKey(entries: OptionEntry[], value: unknown): string | undefined {
  return entries.find((entry) => entry.value === value)?.key
}

export function optionKeys(entries: OptionEntry[], values: unknown): string[] {
  if (!Array.isArray(values)) return []
  return values.map((value) => optionKey(entries, value)).filter((key): key is string => key !== undefined)
}

export function optionValue(entries: OptionEntry[], key: string): unknown {
  return entries.find((entry) => entry.key === key)?.value
}

/** Preset colors for a color control: its own, or the panel's (`parameters.controls.presetColors`), as on web. */
export function presetColors(argType: StrictInputType, parameters: Parameters | undefined): { color: string; title?: string }[] {
  const control = (argType.control ?? {}) as { presetColors?: ControlsParameters['presetColors']; maxPresetColors?: number }
  const presets = control.presetColors ?? controlsParameters(parameters).presetColors ?? []
  return presets.slice(0, control.maxPresetColors ?? 27).map((preset) => (typeof preset === 'string' ? { color: preset } : preset))
}
