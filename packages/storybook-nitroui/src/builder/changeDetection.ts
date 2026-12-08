/**
 * Storybook's change detection (the "new", "modified" and "affected" story statuses in the web
 * sidebar) builds its own import graph of the story files. A builder only says how imports resolve
 * and which files changed; `@storybook/builder-vite` takes both from its Vite server. The device
 * bundles are built by Rolldown in the Bun process, so this adapter resolves like that bundle and
 * watches the project from the Storybook process.
 */
import { existsSync, readdirSync, statSync, watch, type FSWatcher } from 'node:fs'
import { join, normalize, relative, sep } from 'node:path'
import { logger } from 'storybook/internal/node-logger'
import type { Builder } from 'storybook/internal/types'

type Adapter = ReturnType<NonNullable<Builder<unknown>['changeDetectionAdapter']>>
type FileChangeEvent = Parameters<Parameters<Adapter['onFileChange']>[0]>[0]

/** Top-level directories without story imports: native projects and generated output. */
const SKIPPED_TOP_LEVEL = new Set(['ios', 'android', 'storybook-static', 'build', 'dist', 'coverage'])

/**
 * Whether a path relative to the project root is outside the watch: `node_modules` at any depth,
 * dot directories (`.git`, `.nitro`, `.yarn`, `.expo`, …) except `.storybook`, and the top-level
 * native and output directories.
 */
function skipped(relativePath: string) {
  const segments = relativePath.split(sep)
  if (SKIPPED_TOP_LEVEL.has(segments[0]!)) return true
  // The last segment is the file itself; only its directories decide.
  return segments.slice(0, -1).some((segment) => segment === 'node_modules' || (segment.startsWith('.') && segment !== '.storybook'))
}

const skippedDirectory = (root: string, directory: string) => skipped(join(relative(root, directory), 'file'))

/** `watch: false` (Storybook without a dev server) only resolves, as builder-vite's headless adapter does. */
export function createChangeDetectionAdapter(root: string, { watch: watchFiles }: { watch: boolean }): Adapter {
  return {
    async getResolveConfig() {
      // The device bundle uses Rolldown's `neutral` platform with NitroUI's `nitro-ui` condition.
      // Storybook's resolver reads tsconfig `paths` itself.
      return { projectRoot: root, conditions: ['nitro-ui', 'import'], requireConditions: ['nitro-ui', 'require'] }
    },
    onFileChange(handler) {
      if (!watchFiles) return () => {}
      const watcher = projectWatcher(root)
      watcher.handlers.add(handler)
      return () => watcher.handlers.delete(handler)
    },
  }
}

type ProjectWatcher = { root: string; handlers: Set<(event: FileChangeEvent) => void>; close: () => void }
let shared: ProjectWatcher | undefined

/**
 * One set of watchers for the process, shared by every subscriber. Core subscribes twice (during
 * its first graph build, then for good), and recreating the watchers in between could drop events.
 */
function projectWatcher(root: string): ProjectWatcher {
  if (shared?.root === root) return shared
  shared?.close()
  const handlers = new Set<(event: FileChangeEvent) => void>()
  const watchers: FSWatcher[] = []
  const emit = (path: string) => {
    if (skipped(relative(root, path))) return
    // Report every write to an existing file as `change`: macOS reports atomic saves (and writes
    // to new files) as `rename`, and core only re-reads a file's imports on `change`. New story
    // files reach core through the story index instead.
    const event: FileChangeEvent = { kind: existsSync(path) ? 'change' : 'unlink', path }
    for (const handler of handlers) handler(event)
  }
  let warned = false
  const add = (directory: string, recursive: boolean, onEvent: (path: string) => void) => {
    try {
      const watcher = watch(directory, { recursive }, (_eventType, filename) => {
        if (filename !== null) onEvent(normalize(join(directory, filename.toString())))
      })
      watcher.on('error', () => watcher.close())
      // Storybook's own shutdown ends the process; the watchers must not keep it alive.
      watcher.unref()
      watchers.push(watcher)
    } catch (error) {
      if (warned) return
      warned = true
      logger.warn(`storybook-nitroui: change detection can't watch ${directory} (${error instanceof Error ? error.message : String(error)}); edits there won't update story statuses`)
    }
  }

  if (process.platform === 'darwin' || process.platform === 'win32') {
    // One native recursive watch (FSEvents, ReadDirectoryChangesW); skipped paths are filtered.
    add(root, true, emit)
  } else {
    // Node's recursive watch on Linux adds an inotify watch per directory, `node_modules` included,
    // so watch each kept directory on its own and pick up directories created later.
    const watched = new Set<string>()
    const walk = (directory: string) => {
      if (watched.has(directory)) return
      watched.add(directory)
      add(directory, false, (path) => {
        if (isDirectory(path)) {
          if (!skippedDirectory(root, path)) walk(path)
        } else {
          emit(path)
        }
      })
      for (const entry of safeReaddir(directory)) {
        const path = join(directory, entry.name)
        if (entry.isDirectory() && !skippedDirectory(root, path)) walk(path)
      }
    }
    walk(root)
  }
  shared = {
    root,
    handlers,
    close: () => {
      for (const watcher of watchers) watcher.close()
    },
  }
  return shared
}

/** Stops watching (the builder's `bail()`). */
export function closeChangeDetection() {
  shared?.close()
  shared = undefined
}

const isDirectory = (path: string) => {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

const safeReaddir = (directory: string) => {
  try {
    return readdirSync(directory, { withFileTypes: true })
  } catch {
    return []
  }
}
