#!/usr/bin/env bun
/**
 * Checks the declarations each package publishes (`bun run build:types` first), the way an app reads them.
 *
 *   bun run check:types
 *
 * 1. No emitted `.d.ts` mentions a builder `virtual:` module, adds globals or carries a `/// <reference>`:
 *    an app can't resolve those, and with `skipLibCheck` an unresolved import turns exports into `any`
 *    without an error.
 * 2. `packages/storybook-nitroui/test/types` imports every typed entry through the `types` export condition
 *    (no `storybook-nitroui-source`) under NitroUI's base config, strict extras and no `skipLibCheck`, and
 *    asserts that no runtime export is `any`. NitroUI's own packages ship sources that fail the strict flags,
 *    and Storybook's declarations need Node types, so only diagnostics in this repo's declarations and the
 *    fixture count.
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = join(import.meta.dir, '..')
const packagesDir = join(root, 'packages')
const LEAK = /virtual:|declare global|\/\/\/\s*<reference/

const problems: string[] = []

function declarations(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    return entry.isDirectory() ? declarations(path) : entry.name.endsWith('.d.ts') ? [path] : []
  })
}

for (const name of readdirSync(packagesDir)) {
  const types = join(packagesDir, name, 'types')
  if (!existsSync(join(packagesDir, name, 'tsconfig.build.json'))) continue
  if (!existsSync(types)) {
    problems.push(`${name}: no types/ folder; run \`bun run build:types\` first`)
    continue
  }
  for (const file of declarations(types)) {
    readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
      if (LEAK.test(line)) problems.push(`${relative(root, file)}:${index + 1}: ${line.trim()}`)
    })
  }
}

const fixture = join(packagesDir, 'storybook-nitroui', 'test', 'types')
const tsc = Bun.spawnSync([join(packagesDir, 'storybook-nitroui', 'node_modules', '.bin', 'tsc'), '-p', fixture, '--pretty', 'false'], { cwd: root })
const output = `${tsc.stdout.toString()}${tsc.stderr.toString()}`
const ours = /^(?:packages\/storybook-nitroui[a-z-]*\/types\/|packages\/storybook-nitroui\/test\/types\/)/
const lines = output.split('\n')
lines.forEach((line, index) => {
  if (!/\): error TS\d+/.test(line) || !ours.test(line)) return
  // Keep the message's indented continuation lines with it.
  let end = index + 1
  while (end < lines.length && lines[end]!.startsWith(' ')) end++
  problems.push(lines.slice(index, end).join('\n'))
})
if (tsc.exitCode !== 0 && !/error TS/.test(output)) problems.push(`tsc failed:\n${output}`)

if (problems.length > 0) {
  console.error(`The published declarations have ${problems.length} problem(s):\n\n${problems.join('\n')}`)
  process.exit(1)
}
console.log('The published declarations are clean.')
