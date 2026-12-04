/**
 * Storybook's change detection (the "new", "modified" and "affected" story statuses in the web
 * sidebar) builds its own import graph of the story files. A builder only says how imports resolve
 * and which files changed; `@storybook/builder-vite` takes both from its Vite server. The device
 * bundles are built by Rolldown in the Bun process, so this adapter resolves like that bundle and
 * watches the project from the Storybook process.
 */
import { existsSync, readdirSync, watch, type FSWatcher } from 'node:fs'
import { join, normalize, sep } from 'node:path'
import type { Builder } from 'storybook/internal/types'

type Adapter = ReturnType<NonNullable<Builder<unknown>['changeDetectionAdapter']>>
type FileChangeEvent = Parameters<Parameters<Adapter['onFileChange']>[0]>[0]

/** Top-level directories without story imports: dependencies, native projects and generated output. */
const SKIPPED = new Set(['node_modules', '.git', '.nitro', 'ios', 'android', 'storybook-static', 'build', 'dist', 'coverage'])

const ignored = (relativePath: string) => relativePath.split(sep).some((segment) => segment === 'node_modules' || segment === '.git')

/** `watch: false` (Storybook without a dev server) only resolves, as builder-vite's headless adapter does. */
export function createChangeDetectionAdapter(root: string, { watch: watchFiles }: { watch: boolean }): Adapter {
  return {
    async getResolveConfig() {
      // The device bundle uses Rolldown's `neutral` platform with no extra conditions. Storybook's
      // resolver reads tsconfig `paths` itself.
      return { projectRoot: root, conditions: ['import'], requireConditions: ['require'] }
    },
    onFileChange(handler) {
      return watchFiles ? watchProject(root, handler) : () => {}
    },
  }
}

/**
 * Reports file changes under `root`. Each top-level directory is watched recursively instead of
 * `root` itself, so `node_modules` is never walked (Node's recursive watch walks every directory on
 * Linux). A top-level directory created while Storybook runs is not watched.
 */
function watchProject(root: string, handler: (event: FileChangeEvent) => void) {
  const watchers: FSWatcher[] = []
  const forward = (directory: string) => (eventType: string, filename: string | Buffer | null) => {
    if (filename === null) return
    const path = normalize(join(directory, filename.toString()))
    if (ignored(path.slice(root.length))) return
    // `rename` is an add or a delete; the disk says which.
    handler({ kind: eventType === 'change' ? 'change' : existsSync(path) ? 'add' : 'unlink', path })
  }
  const add = (directory: string, recursive: boolean) => {
    try {
      const watcher = watch(directory, { recursive }, forward(directory))
      watcher.on('error', () => watcher.close())
      // Storybook's own shutdown ends the process; the watchers must not keep it alive.
      watcher.unref()
      watchers.push(watcher)
    } catch {
      // Removed or not watchable: change detection misses edits there.
    }
  }
  add(root, false)
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.isDirectory() && !SKIPPED.has(entry.name)) add(join(root, entry.name), true)
  }
  return () => {
    for (const watcher of watchers) watcher.close()
  }
}
