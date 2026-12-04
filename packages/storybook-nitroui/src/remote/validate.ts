/**
 * Checks the args and globals that agents and the HTTP API send. The web Controls panel and toolbar can
 * only send values they offer, so core validates only args and globals from the URL: `ArgsStore`'s
 * `updateFromPersisted` runs `mapArgsToTypes` (drops unknown names and incompatible types) and
 * `validateOptions` (drops values outside `options`), and `GlobalsStore` drops unknown globals. Those run
 * here through a scratch `ArgsStore`, so the rules stay core's, and what they drop is reported to the
 * caller (`RenderResult.rejected`) instead of only to the device console. Unlike a URL, a request is
 * JSON, so a value core would coerce (`"no"` to `false`) is rejected rather than changed.
 */
import type { Args, ArgTypes, GlobalTypes, Parameters, StrictArgTypes } from 'storybook/internal/types'
import type { CompactType } from './protocol'
import { backgroundOptions, contentSizeCategories, viewportOptions } from '../device/ui/preview/environment'

/** Core's `ArgsStore`, as far as the scratch copy uses it. */
export type ArgsStoreLike = {
  argsByStoryId: Record<string, Args>
  setInitial(story: { id: string; initialArgs: Args; argTypes: ArgTypes }): void
  updateFromPersisted(story: { id: string; initialArgs: Args; argTypes: ArgTypes }, persisted: Args): void
}

/** What to apply, and what was rejected and why. */
export type Checked = { accepted: Record<string, unknown>; rejected: string[] }

const SCRATCH_ID = 'storybook-nitroui--validate'

const quote = (value: unknown) => (typeof value === 'string' ? `'${value}'` : JSON.stringify(value))
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

/** What core's URL-args validation keeps of `values`, run on a scratch copy of the preview's `ArgsStore`. */
function coreValidation(store: ArgsStoreLike, values: Args, argTypes: ArgTypes, initialArgs: Args = {}): Args {
  const scratch = new (store.constructor as new () => ArgsStoreLike)()
  const story = { id: SCRATCH_ID, initialArgs, argTypes }
  scratch.setInitial(story)
  scratch.argsByStoryId[SCRATCH_ID] = {}
  scratch.updateFromPersisted(story, values)
  return scratch.argsByStoryId[SCRATCH_ID] ?? {}
}

function typeName(argType: ArgTypes[string] | undefined): string | undefined {
  const type = argType?.type as string | { name?: string } | undefined
  return typeof type === 'string' ? type : type?.name
}

function isAction(argType: ArgTypes[string] | undefined) {
  return argType !== undefined && (argType.action !== undefined || typeName(argType) === 'function')
}

/** The reason core dropped or changed `value`. `type` names the type when the argType has none. */
function rejection(name: string, value: unknown, argType: ArgTypes[string] | undefined, fallbackType?: string) {
  const options = argType?.options as unknown[] | undefined
  if (Array.isArray(options) && !(Array.isArray(value) ? value.every((item) => options.includes(item)) : options.includes(value))) {
    return `Ignored ${name}: ${quote(value)} is not one of ${options.map(quote).join(', ')}.`
  }
  const type = typeName(argType) ?? fallbackType
  return `Ignored ${name}: ${quote(value)} is not ${type === undefined ? 'a valid value' : /^[aeiou]/.test(type) ? `an ${type}` : `a ${type}`}.`
}

/**
 * Args for a story: names its argTypes don't have, actions, and values core's URL validation would drop
 * or coerce are left out, each with the reason.
 * @param known The argTypes the Controls panel shows (docgen merged with the story's own).
 * @param story The prepared story, whose argTypes and initial args core validates against.
 */
export function checkArgs(args: Args, known: StrictArgTypes, story: { initialArgs: Args; argTypes: ArgTypes } | undefined, store: ArgsStoreLike, storyId: string): Checked {
  const accepted: Args = {}
  const rejected: string[] = []
  const toValidate: Args = {}
  const docgenOnly: Args = {}
  // Core validates the story's argTypes and, with server docgen, types it infers from the initial args.
  const coreKnows = (name: string) => story !== undefined && (name in story.argTypes || name in story.initialArgs)
  for (const [name, value] of Object.entries(args)) {
    const argType = story?.argTypes[name] ?? known[name]
    if (argType === undefined && !coreKnows(name)) {
      const names = Object.keys(known).filter((key) => !isAction(known[key]))
      rejected.push(`Ignored unknown arg "${name}"; ${storyId} takes ${names.length === 0 ? 'no args' : names.join(', ')}.`)
    } else if (isAction(argType)) {
      rejected.push(`Ignored ${name}: it is an action; nitroui-get-actions reads its calls.`)
    } else if (!coreKnows(name)) {
      // Only docgen knows it (a prop the story sets no arg for): core has no type to check it against,
      // but the values the Controls panel offers still apply.
      if (optionsOf(known[name]) === undefined) accepted[name] = value
      else docgenOnly[name] = value
    } else {
      toValidate[name] = value
    }
  }
  if (story !== undefined && Object.keys(toValidate).length > 0) {
    // A union type from docgen is a select in the Controls panel; core checks only `options` the story
    // declares, so the panel's options are added where the story has none.
    const argTypes: ArgTypes = { ...story.argTypes }
    for (const name of Object.keys(toValidate)) {
      const options = optionsOf(known[name])
      if (options !== undefined && optionsOf(argTypes[name]) === undefined) argTypes[name] = { ...argTypes[name], name, options }
    }
    const kept = coreValidation(store, toValidate, argTypes, story.initialArgs)
    for (const [name, value] of Object.entries(toValidate)) {
      if (name in kept && same(kept[name], value)) accepted[name] = value
      else rejected.push(rejection(name, value, argTypes[name], typeName(known[name]) ?? inferredType(story.initialArgs[name])))
    }
  }
  if (Object.keys(docgenOnly).length > 0) {
    const argTypes: ArgTypes = Object.fromEntries(Object.keys(docgenOnly).map((name) => [name, { name, options: optionsOf(known[name]) }]))
    const kept = coreValidation(store, docgenOnly, argTypes)
    for (const [name, value] of Object.entries(docgenOnly)) {
      if (name in kept && same(kept[name], value)) accepted[name] = value
      else rejected.push(rejection(name, value, argTypes[name]))
    }
  }
  return { accepted, rejected }
}

/** The values an argType offers: its `options`, or the values of a docgen `enum` type. */
function optionsOf(argType: ArgTypes[string] | undefined): unknown[] | undefined {
  if (argType === undefined) return undefined
  if (Array.isArray(argType.options)) return argType.options as unknown[]
  const type = argType.type as { name?: string; value?: unknown } | string | undefined
  return typeof type === 'object' && type.name === 'enum' && Array.isArray(type.value) ? type.value as unknown[] : undefined
}

function inferredType(value: unknown) {
  if (value === undefined || value === null) return undefined
  return Array.isArray(value) ? 'array' : typeof value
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

/** `backgrounds` and `viewport` take `{ value: <option key> }`, as in web Storybook's addons. */
function keyedOptions(name: string, parameters: Parameters | undefined): string[] | undefined {
  if (name === 'backgrounds') return Object.keys(backgroundOptions(parameters))
  if (name === 'viewport') return Object.keys(viewportOptions(parameters))
  return undefined
}

/** Every global the preview accepts, in the compact form `nitroui-get-state` returns. */
export function describeGlobals(allowed: Iterable<string>, globalTypes: GlobalTypes, parameters: Parameters | undefined, values: Record<string, unknown>): Record<string, CompactType> {
  const described: Record<string, CompactType> = {}
  for (const name of allowed) {
    const keyed = keyedOptions(name, parameters)
    const options = environmentOptions[name] ?? toolbarOptions(globalTypes[name])
    const description = (globalTypes[name] as { description?: string } | undefined)?.description
    const type = inferredType(values[name])
    described[name] = {
      ...(options === undefined && keyed === undefined && type !== undefined && type !== 'object' ? { type } : {}),
      ...(keyed !== undefined ? { type: 'object', options: keyed, description: `Set as { value: <option> }` } : {}),
      ...(options !== undefined ? { options: [...options] } : {}),
      ...(name === 'locale' ? { type: 'string', description: 'A BCP 47 locale, such as en-US' } : {}),
      ...(description !== undefined ? { description } : {}),
    }
  }
  return described
}

/**
 * Globals core knows (it drops the others), with values the native container, the toolbar's items, or
 * the story's backgrounds and viewports offer. Values with a fixed set go through core's
 * `validateOptions`, as a toolbar global would through its items.
 */
export function checkGlobals(globals: Record<string, unknown>, allowed: Set<string>, globalTypes: GlobalTypes, parameters: Parameters | undefined, store: ArgsStoreLike): Checked {
  const accepted: Record<string, unknown> = {}
  const rejected: string[] = []
  const withOptions: ArgTypes = {}
  const toValidate: Record<string, unknown> = {}
  for (const [name, value] of Object.entries(globals)) {
    if (!allowed.has(name)) {
      rejected.push(`Ignored unknown global "${name}"; globals are ${[...allowed].join(', ')}. nitroui-get-state lists their values.`)
      continue
    }
    const keyed = keyedOptions(name, parameters)
    if (keyed !== undefined) {
      const key = (value as { value?: unknown } | null | undefined)?.value
      if (typeof value !== 'object' || value === null || (key !== undefined && !keyed.includes(key as string))) {
        rejected.push(`Ignored ${name}: expected { value: ${keyed.map(quote).join(' | ')} }, got ${quote(value)}.`)
        continue
      }
      accepted[name] = value
      continue
    }
    const options = environmentOptions[name] ?? toolbarOptions(globalTypes[name])
    if (options === undefined) {
      accepted[name] = value
      continue
    }
    withOptions[name] = { name, options: [...options] }
    toValidate[name] = value
  }
  if (Object.keys(toValidate).length > 0) {
    const kept = coreValidation(store, toValidate, withOptions)
    for (const [name, value] of Object.entries(toValidate)) {
      if (name in kept && same(kept[name], value)) accepted[name] = value
      else rejected.push(rejection(name, value, withOptions[name]))
    }
  }
  return { accepted, rejected }
}

/** A story's argTypes in the compact form `nitroui-get-state` returns. */
export function describeArgTypes(argTypes: StrictArgTypes): Record<string, CompactType> {
  const described: Record<string, CompactType> = {}
  for (const [name, argType] of Object.entries(argTypes)) {
    const type = typeName(argType)
    const options = optionsOf(argType)
    described[name] = isAction(argType)
      ? { action: true }
      : { ...(type === undefined ? {} : { type }), ...(options === undefined ? {} : { options }) }
  }
  return described
}
