#!/usr/bin/env bun
/**
 * Publishes every public workspace package whose current version is not on npm yet, then tags it.
 *
 * `changeset publish` runs `npm publish`, which would publish `workspace:*` ranges as they are. Instead each
 * package is packed with `bun pm pack` (which rewrites workspace ranges to real versions) and the tarball is
 * published with npm, which supports provenance and npm's trusted publishing from GitHub Actions.
 *
 *   bun run release             # publish
 *   bun run release --dry-run   # pack and show what would be published
 *   bun run release --otp=123456  # pass a 2FA code instead of approving each publish in the browser
 *
 * Prints `New tag: <name>@<version>` for each published package, which changesets/action reads to create
 * GitHub releases.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dryRun = process.argv.includes('--dry-run')
const otp = process.argv.find((arg) => arg.startsWith('--otp='))
const root = join(import.meta.dir, '..')
const inCI = process.env.GITHUB_ACTIONS === 'true'

type Manifest = { name: string; version: string; private?: boolean }

function run(command: string[], cwd = root, options: { allowFailure?: boolean; quiet?: boolean } = {}) {
  // stdin stays attached so npm can wait for a browser 2FA approval or ask for a code.
  const result = Bun.spawnSync(command, { cwd, stdin: options.quiet ? 'ignore' : 'inherit', stdout: options.quiet ? 'pipe' : 'inherit', stderr: options.quiet ? 'pipe' : 'inherit' })
  if (result.exitCode !== 0 && options.allowFailure !== true) {
    throw new Error(`${command.join(' ')} exited with ${result.exitCode}${options.quiet ? `\n${result.stderr.toString()}` : ''}`)
  }
  return { ok: result.exitCode === 0, stdout: result.stdout?.toString().trim() ?? '' }
}

function isPublished(name: string, version: string) {
  const { ok, stdout } = run(['npm', 'view', `${name}@${version}`, 'version'], root, { allowFailure: true, quiet: true })
  return ok && stdout === version
}

async function publishedSoon(name: string, version: string) {
  for (let attempt = 0; attempt < 12; attempt++) {
    if (isPublished(name, version)) return true
    await Bun.sleep(10_000)
  }
  return false
}

/** Every `types` target in a package.json's `exports`. */
function typesTargets(manifest: { exports?: unknown }): string[] {
  const targets: string[] = []
  const visit = (value: unknown) => {
    if (value === null || typeof value !== 'object') return
    for (const [key, child] of Object.entries(value)) {
      if (key === 'types' && typeof child === 'string') targets.push(child)
      else visit(child)
    }
  }
  visit(manifest.exports)
  return targets
}

const packages = readdirSync(join(root, 'packages'))
  .map((name) => join(root, 'packages', name))
  .filter((directory) => existsSync(join(directory, 'package.json')))
  .map((directory) => ({ directory, manifest: JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8')) as Manifest }))
  .filter(({ manifest }) => manifest.private !== true)

const pending = packages.filter(({ manifest }) => !isPublished(manifest.name, manifest.version))
if (pending.length === 0) {
  console.log('Every package version is already on npm; nothing to publish.')
  process.exit(0)
}

// `prepack` builds each package's declarations again; check them once, as an app reads them, before packing.
run(['bun', 'run', 'build:types'])
run(['bun', 'run', 'check:types'])

const outDir = mkdtempSync(join(tmpdir(), 'storybook-nitroui-release-'))
try {
  for (const { directory, manifest } of pending) {
    const spec = `${manifest.name}@${manifest.version}`
    console.log(`\n${dryRun ? 'Packing' : 'Publishing'} ${spec}`)
    // Nitro modules ship their generated bindings, like NitroUI's own packages; they are not committed.
    if (existsSync(join(directory, 'nitro.json'))) run(['bun', 'run', 'specs'], directory)
    const before = new Set(readdirSync(outDir))
    run(['bun', 'pm', 'pack', '--destination', outDir, '--quiet'], directory)
    const tarball = readdirSync(outDir).find((file) => !before.has(file) && file.endsWith('.tgz'))
    if (tarball === undefined) throw new Error(`bun pm pack wrote no tarball for ${spec}`)
    const packed = run(['tar', '-xOzf', join(outDir, tarball), 'package/package.json'], root, { quiet: true }).stdout
    if (packed.includes('workspace:')) throw new Error(`${spec}: the packed package.json still has a workspace: range`)
    // `prepack` builds the declarations. TypeScript falls back to the `.ts` source when a `types` target is
    // missing, so a tarball without them would still type-check, against the app's own options.
    const contents = new Set(run(['tar', '-tzf', join(outDir, tarball)], root, { quiet: true }).stdout.split('\n'))
    const missing = typesTargets(JSON.parse(packed)).filter((target) => !contents.has(`package/${target.replace(/^\.\//, '')}`))
    if (missing.length > 0) throw new Error(`${spec}: the tarball has no ${missing.join(', ')}`)

    const tag = manifest.version.includes('-') ? 'next' : 'latest'
    const publish = ['npm', 'publish', join(outDir, tarball), '--access', 'public', '--tag', tag]
    if (inCI) publish.push('--provenance')
    if (dryRun) publish.push('--dry-run')
    if (otp !== undefined) publish.push(otp)
    if (!run(publish, root, { allowFailure: true }).ok) {
      // The registry can take a minute to list a version that was just published (by this run or an
      // earlier one). If it shows up, the version is out and there is nothing to retry.
      if (dryRun || !(await publishedSoon(manifest.name, manifest.version))) throw new Error(`npm publish failed for ${spec}`)
      console.log(`${spec} is already on npm`)
    }
    if (dryRun) continue

    const gitTag = `${manifest.name}@${manifest.version}`
    if (!run(['git', 'rev-parse', '-q', '--verify', `refs/tags/${gitTag}`], root, { allowFailure: true, quiet: true }).ok) {
      run(['git', 'tag', gitTag])
    }
    console.log(`New tag: ${gitTag}`)
  }
} finally {
  rmSync(outDir, { recursive: true, force: true })
}
