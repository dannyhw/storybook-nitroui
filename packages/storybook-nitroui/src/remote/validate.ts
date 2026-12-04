/**
 * Checks the args and globals that agents and the HTTP API send. The web Controls panel and toolbar can
 * only send values they offer, so core validates only args and globals from the URL: `mapArgsToTypes`
 * drops values that don't fit an arg's type, `validateOptions` drops values outside its `options`, and
 * `GlobalsStore` drops unknown globals. The same rules apply here, with two differences, because a
 * false rejection of a valid value is worse than letting a bad one through:
 * - Core types args the story sets from their initial value (`width: 300` makes `width` a number, `[]`
 *   an array of unknown), which rejects valid values of a union prop. Here only a declared type is
 *   checked: docgen's, or the story's own for an arg with no initial value. Union, `other` and function
 *   types are not checked.
 * - A request is JSON, so a value core would coerce (`"no"` to `false`) is rejected rather than changed.
 * Core's functions are not called: `validateOptions` logs each value it drops as a device warning,
 * and the caller already hears it (`RenderResult.rejected`).
 *
 * `null` unsets an arg, and resets a global to its initial value: JSON has no `undefined`.
 */
import type { Args, ArgTypes, GlobalTypes, Parameters, StrictArgTypes } from 'storybook/internal/types'
import type { CompactType } from './protocol'
import { backgroundOptions, contentSizeCategories, validLocale, viewportOptions } from '../device/ui/preview/environment'

/** What to apply, and what was rejected and why. */
export type Checked = { accepted: Record<string, unknown>; rejected: string[] }

/** What a story's args are checked against. */
export type ArgsContext = {
  /** The argTypes the Controls panel shows: docgen, the story's own and types inferred from its args. */
  known: StrictArgTypes
  /** Docgen's argTypes for the story's component alone. */
  docgen: StrictArgTypes
  initialArgs: Args
}

type SBType = { name?: string; value?: unknown }

/** Names listed in a message before "and N more". */
const LISTED = 12
/** Controls where the panel takes any value, so a docgen enum doesn't limit them. */
const FREE_CONTROLS = new Set(['text', 'number', 'range', 'color', 'date', 'object', 'file'])
/** Core's built-in boolean globals (the outline and measure tools). */
const BOOLEAN_GLOBALS = new Set(['outline', 'measureEnabled'])

/** Own properties only: an arg named `toString` is not on every object. */
const has = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key)
const own = <T>(object: Record<string, T>, key: string): T | undefined => (has(object, key) ? object[key] : undefined)
const quote = (value: unknown) => (typeof value === 'string' ? `'${value}'` : JSON.stringify(value))
const article = (type: string) => (/^[aeiou]/.test(type) ? `an ${type}` : `a ${type}`)

function names(list: string[]) {
  return list.length <= LISTED ? list.join(', ') : `${list.slice(0, LISTED).join(', ')} and ${list.length - LISTED} more`
}

function typeOf(argType: ArgTypes[string] | undefined): SBType | undefined {
  const type = argType?.type as string | SBType | undefined
  return typeof type === 'string' ? { name: type } : type
}

function isAction(argType: ArgTypes[string] | undefined) {
  return argType !== undefined && (argType.action !== undefined || typeOf(argType)?.name === 'function')
}

function controlOf(argType: ArgTypes[string] | undefined): string | undefined {
  const control = argType?.control as string | { type?: string } | false | undefined
  return typeof control === 'string' ? control : control === false ? undefined : control?.type
}

/** The values an argType offers: its `options`, or the values of a docgen `enum` type. */
function optionsOf(argType: ArgTypes[string] | undefined): unknown[] | undefined {
  if (argType === undefined) return undefined
  if (Array.isArray(argType.options)) return argType.options as unknown[]
  const type = typeOf(argType)
  return type?.name === 'enum' && Array.isArray(type.value) ? type.value as unknown[] : undefined
}

/** As core's `validateOptions`: a value, or every item of an array, must be one of `options`. */
function outsideOptions(value: unknown, options: readonly unknown[]): unknown {
  if (value === undefined || options.includes(value)) return undefined
  if (Array.isArray(value)) return value.find((item) => !options.includes(item))
  return value
}

/**
 * Where `value` does not fit a declared type, as core's `mapArgsToTypes` would drop or coerce it: the
 * failing field and the type it needed. Open types (union, other, function, enum) are not checked.
 */
function mismatch(value: unknown, type: SBType | undefined, path: string): string | undefined {
  if (value === undefined || value === null || type === undefined) return undefined
  const fails = (expected: string) => `${path}: ${quote(value)} is not ${article(expected)}.`
  switch (type.name) {
    case 'string': return typeof value === 'string' ? undefined : fails('string')
    case 'number': return typeof value === 'number' && Number.isFinite(value) ? undefined : fails('number')
    case 'boolean': return typeof value === 'boolean' ? undefined : fails('boolean')
    case 'array': {
      if (!Array.isArray(value)) return fails('array')
      const item = typeof type.value === 'string' ? { name: type.value } : type.value as SBType | undefined
      for (const [index, entry] of value.entries()) {
        const failed = mismatch(entry, item, `${path}[${index}]`)
        if (failed !== undefined) return failed
      }
      return undefined
    }
    case 'object': {
      if (typeof value !== 'object' || Array.isArray(value)) return fails('object')
      const fields = (type.value ?? {}) as Record<string, string | SBType>
      for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
        const field = fields[key]
        const failed = mismatch(entry, typeof field === 'string' ? { name: field } : field, `${path}.${key}`)
        if (failed !== undefined) return failed
      }
      return undefined
    }
    default: return undefined
  }
}

/**
 * Args for a story: names it doesn't take, actions, values outside an arg's options and values that
 * don't fit a declared type are left out, each with the reason. `null` unsets an arg.
 */
export function checkArgs(args: Args, { known, docgen, initialArgs }: ArgsContext, storyId: string): Checked {
  const accepted: Args = {}
  const rejected: string[] = []
  for (const [name, value] of Object.entries(args)) {
    const argType = own(known, name)
    if (argType === undefined && !has(initialArgs, name)) {
      const takes = Object.keys(known).filter((key) => !isAction(known[key]))
      rejected.push(`Ignored unknown arg "${name}"; ${storyId} takes ${takes.length === 0 ? 'no args' : names(takes)}. nitroui-get-state lists their types.`)
      continue
    }
    if (isAction(argType)) {
      rejected.push(`Ignored ${name}: it is an action; nitroui-get-actions reads its calls.`)
      continue
    }
    if (value === null) {
      // As the Controls panel's reset: the arg is removed, so the component gets its default.
      accepted[name] = undefined
      continue
    }
    const control = controlOf(argType)
    // Options limit only a select-like control: with `control: 'text'` the panel takes any text, even
    // where `inferControls` copied a docgen enum into `options`.
    const options = control !== undefined && FREE_CONTROLS.has(control) ? undefined : optionsOf(argType) ?? optionsOf(own(docgen, name))
    // Core accepts any value for options that aren't primitives (it logs an error instead).
    if (options !== undefined && !options.some((option) => option !== null && typeof option === 'object')) {
      const outside = outsideOptions(value, options)
      if (outside !== undefined) {
        rejected.push(`Ignored ${name}: ${quote(outside)} is not one of ${options.map(quote).join(', ')}; null unsets it.`)
        continue
      }
    }
    if (argType?.mapping === undefined) {
      // The story's own type only where it can't have been inferred from an initial value.
      const failed = mismatch(value, typeOf(has(initialArgs, name) ? own(docgen, name) : argType ?? own(docgen, name)), name)
      if (failed !== undefined) {
        rejected.push(`Ignored ${failed}`)
        continue
      }
    }
    accepted[name] = value
  }
  return { accepted, rejected }
}

/** Values of the environment globals the native preview container accepts. */
export const environmentOptions: Record<string, readonly unknown[]> = {
  colorScheme: ['light', 'dark'],
  layoutDirection: ['ltr', 'rtl'],
  contentSizeCategory: contentSizeCategories.map((category) => category.value),
}

function toolbarOptions(globalType: GlobalTypes[string] | undefined): unknown[] | undefined {
  const items = (globalType as { toolbar?: { items?: (string | { value?: unknown })[] } } | undefined)?.toolbar?.items
  return items?.map((item) => (typeof item === 'string' ? item : item.value)).filter((value) => value !== undefined)
}

function globalOptions(name: string, globalTypes: GlobalTypes): readonly unknown[] | undefined {
  return environmentOptions[name] ?? (BOOLEAN_GLOBALS.has(name) ? [true, false] : toolbarOptions(globalTypes[name]))
}

/** `backgrounds` and `viewport` take `{ value: <option key> }`, as in web Storybook's addons. */
function keyedOptions(name: string, parameters: Parameters | undefined): string[] | undefined {
  if (name === 'backgrounds') return Object.keys(backgroundOptions(parameters))
  if (name === 'viewport') return Object.keys(viewportOptions(parameters))
  return undefined
}

/** Every global the preview accepts, in the compact form `nitroui-get-state` returns. */
export function describeGlobals(allowed: Iterable<string>, globalTypes: GlobalTypes, parameters: Parameters | undefined): Record<string, CompactType> {
  const described: Record<string, CompactType> = {}
  for (const name of allowed) {
    const keyed = keyedOptions(name, parameters)
    const options = globalOptions(name, globalTypes)
    const description = (globalTypes[name] as { description?: string } | undefined)?.description
    described[name] = {
      ...(BOOLEAN_GLOBALS.has(name) ? { type: 'boolean' } : options !== undefined ? { options: [...options] } : {}),
      ...(keyed !== undefined ? { type: 'object', options: keyed, description: 'Set as { value: <option> }' } : {}),
      ...(name === 'locale' ? { type: 'string', description: 'A BCP 47 locale, such as en-US' } : {}),
      ...(description !== undefined ? { description } : {}),
    }
  }
  return described
}

/**
 * Globals core knows (it drops the others), with values the native container, the toolbar's items, or
 * the story's backgrounds and viewports offer. `null` resets a global to its initial value.
 */
export function checkGlobals(globals: Record<string, unknown>, allowed: Set<string>, initialGlobals: Record<string, unknown>, globalTypes: GlobalTypes, parameters: Parameters | undefined): Checked {
  const accepted: Record<string, unknown> = {}
  const rejected: string[] = []
  for (const [name, value] of Object.entries(globals)) {
    if (!allowed.has(name)) {
      rejected.push(`Ignored unknown global "${name}"; globals are ${names([...allowed])}. nitroui-get-state lists their values.`)
      continue
    }
    if (value === null) {
      accepted[name] = initialGlobals[name]
      continue
    }
    const keyed = keyedOptions(name, parameters)
    if (keyed !== undefined) {
      const key = (value as { value?: unknown } | undefined)?.value
      if (typeof value !== 'object' || Array.isArray(value) || (key !== undefined && key !== null && !keyed.includes(key as string))) {
        rejected.push(`Ignored ${name}: expected { value: ${keyed.map(quote).join(' | ')} }, got ${quote(value)}; null resets it.`)
        continue
      }
      accepted[name] = key === null ? { ...value, value: undefined } : value
      continue
    }
    if (name === 'locale') {
      if (validLocale(value) === undefined) rejected.push(`Ignored locale: ${quote(value)} is not a BCP 47 locale, such as en-US; null resets it.`)
      else accepted[name] = value
      continue
    }
    const options = globalOptions(name, globalTypes)
    // The environment and boolean globals take one value; only args take arrays of options.
    const scalar = has(environmentOptions, name) || BOOLEAN_GLOBALS.has(name)
    const outside = options === undefined ? undefined : scalar && Array.isArray(value) ? value : outsideOptions(value, options)
    if (options !== undefined && outside !== undefined) {
      rejected.push(`Ignored ${name}: ${quote(outside)} is not one of ${options.map(quote).join(', ')}; null resets it.`)
      continue
    }
    accepted[name] = value
  }
  return { accepted, rejected }
}

/**
 * Saved globals the native preview ignores (it falls back to the system value), for `nitroui-get-state`:
 * a value stored by an older version, the HTTP API or `initialGlobals`, which the Globals panel still shows.
 */
export function ignoredGlobals(globals: Record<string, unknown>, parameters: Parameters | undefined): string[] {
  const ignored: string[] = []
  for (const [name, options] of Object.entries(environmentOptions)) {
    const value = globals[name]
    if (value !== undefined && value !== null && !options.includes(value)) ignored.push(`${name} is ${quote(value)}, which is not one of ${options.map(quote).join(', ')}; the device ignores it. Set it again, or null to reset it.`)
  }
  if (globals.locale !== undefined && globals.locale !== null && validLocale(globals.locale) === undefined) {
    ignored.push(`locale is ${quote(globals.locale)}, which is not a BCP 47 locale; the device ignores it. Set it again, or null to reset it.`)
  }
  for (const name of ['backgrounds', 'viewport']) {
    const key = (globals[name] as { value?: unknown } | undefined)?.value
    const keyed = keyedOptions(name, parameters)!
    if (key !== undefined && key !== null && !keyed.includes(key as string)) ignored.push(`${name} is { value: ${quote(key)} }, which this story doesn't offer (${keyed.map(quote).join(', ')}); the device ignores it.`)
  }
  return ignored
}

/** A story's argTypes in the compact form `nitroui-get-state` returns. */
export function describeArgTypes(argTypes: StrictArgTypes): Record<string, CompactType> {
  const described: Record<string, CompactType> = {}
  for (const [name, argType] of Object.entries(argTypes)) {
    const type = typeOf(argType)?.name
    const options = optionsOf(argType)
    described[name] = isAction(argType)
      ? { action: true }
      : { ...(type === undefined ? {} : { type }), ...(options === undefined ? {} : { options }) }
  }
  return described
}
