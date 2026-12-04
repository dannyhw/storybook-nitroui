/** Adds the Storybook config folder to the app's `tsconfig.json` `include`, for `nitro-storybook init`. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'

export type TsconfigResult =
  | { status: 'added'; pattern: string }
  | { status: 'present' | 'no-tsconfig' }
  | { status: 'skipped'; pattern: string; reason: string }

/**
 * Appends `<configDir>/**\/*` to `include`, keeping the file's formatting and comments (tsconfig is JSONC).
 * The explicit pattern matters: TypeScript's wildcards skip folders starting with a dot, so a bare
 * `.storybook` matches no files. Without an `include` the defaults apply (`**\/*`); adding one would
 * replace them, so that case is left to the user.
 */
export function includeConfigDir(root: string, configDir: string): TsconfigResult {
  const path = join(root, 'tsconfig.json')
  if (!existsSync(path)) return { status: 'no-tsconfig' }
  const folder = relative(root, configDir).split(sep).join('/')
  const pattern = `${folder}/**/*`
  if (folder === '' || folder.startsWith('..') || isAbsolute(folder)) {
    return { status: 'skipped', pattern, reason: 'the config folder is outside the app' }
  }
  const text = readFileSync(path, 'utf8')
  const code = blankComments(text)
  const range = includeRange(code)
  if (range === undefined) return { status: 'skipped', pattern, reason: 'it has no "include" list (TypeScript then uses its defaults)' }
  let entries: unknown
  try {
    entries = JSON.parse(code.slice(range.open, range.close + 1).replace(/,(\s*)\]$/, '$1]'))
  } catch {
    return { status: 'skipped', pattern, reason: 'its "include" list could not be read' }
  }
  if (!Array.isArray(entries)) return { status: 'skipped', pattern, reason: 'its "include" is not a list' }
  const covers = (entry: unknown) => typeof entry === 'string' && [folder, `./${folder}`].some((prefix) => entry === prefix || entry.startsWith(`${prefix}/`))
  if (entries.some(covers)) return { status: 'present' }

  // Insert after the last entry (or into the empty list), matching a multi-line list's indentation.
  let last = range.close - 1
  while (last > range.open && /\s/.test(code[last]!)) last--
  const inner = code.slice(range.open + 1, range.close)
  const multiline = inner.includes('\n') && entries.length > 0
  const indent = multiline ? (/\n([ \t]*)\S[^\n]*$/.exec(code.slice(0, last + 1))?.[1] ?? '  ') : ''
  const item = JSON.stringify(pattern)
  const separator = code[last] === ',' || code[last] === '[' ? '' : ','
  if (multiline) {
    // The comma goes right after the last entry; the new entry starts on a line of its own, after any comment
    // that follows the last entry.
    const lineEnd = code.indexOf('\n', last)
    const at = lineEnd === -1 || lineEnd > range.close ? range.close : lineEnd
    writeFileSync(path, text.slice(0, last + 1) + separator + text.slice(last + 1, at) + `\n${indent}${item}` + text.slice(at))
  } else {
    writeFileSync(path, text.slice(0, last + 1) + `${separator}${code[last] === '[' ? '' : ' '}${item}` + text.slice(last + 1))
  }
  return { status: 'added', pattern }
}

/** The text with `//` and `/* *\/` comments replaced by spaces, so offsets still match the original. */
function blankComments(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!
    if (char === '"') {
      const end = stringEnd(text, i)
      out += text.slice(i, end + 1)
      i = end
    } else if (char === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') { out += ' '; i++ }
      if (i < text.length) out += '\n'
    } else if (char === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2)
      const stop = end === -1 ? text.length : end + 2
      out += text.slice(i, stop).replace(/[^\n]/g, ' ')
      i = stop - 1
    } else {
      out += char
    }
  }
  return out
}

function stringEnd(text: string, start: number): number {
  for (let i = start + 1; i < text.length; i++) {
    if (text[i] === '\\') i++
    else if (text[i] === '"') return i
  }
  return text.length - 1
}

/** The offsets of `[` and `]` of the top-level `"include"` array, in comment-free text. */
function includeRange(code: string): { open: number; close: number } | undefined {
  let depth = 0
  for (let i = 0; i < code.length; i++) {
    const char = code[i]!
    if (char === '"') {
      const end = stringEnd(code, i)
      if (depth === 1 && code.slice(i, end + 1) === '"include"') {
        const after = /^\s*:\s*/.exec(code.slice(end + 1))
        const open = end + 1 + (after?.[0].length ?? 0)
        if (after !== null && code[open] === '[') {
          for (let j = open + 1; j < code.length; j++) {
            if (code[j] === '"') j = stringEnd(code, j)
            else if (code[j] === ']') return { open, close: j }
          }
        }
        return undefined
      }
      i = end
    } else if (char === '{' || char === '[') {
      depth++
    } else if (char === '}' || char === ']') {
      depth--
    }
  }
  return undefined
}
