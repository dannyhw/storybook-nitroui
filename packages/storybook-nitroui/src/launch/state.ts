/**
 * `.nitro/storybook-nitroui/`: what the running `storybook dev` writes about itself, so
 * `nitro-storybook` can reuse it, and what the launcher remembers between runs.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type ServerState = {
  root: string
  /** The `storybook dev` (Node) process. */
  pid: number
  /** The Bun device dev server it spawned. */
  devServerPid?: number
  storybookPort: number
  devServerPort: number
  /** `devServer.host` / `--host`, if set. */
  host?: string
  /** The address `storybook dev` listens on (`--host`); 127.0.0.1 when unset. */
  listenHost?: string
  startedAt: string
}

export function stateDirectory(root: string) {
  return join(root, '.nitro', 'storybook-nitroui')
}

const serverFile = (root: string, storybookPort: number) => join(stateDirectory(root), `server-${storybookPort}.json`)

export function writeServerState(state: ServerState) {
  mkdirSync(stateDirectory(state.root), { recursive: true })
  writeFileSync(serverFile(state.root, state.storybookPort), `${JSON.stringify(state, null, 2)}\n`)
}

export function removeServerState(root: string, storybookPort: number, pid: number) {
  const file = serverFile(root, storybookPort)
  try {
    const state = JSON.parse(readFileSync(file, 'utf8')) as ServerState
    if (state.pid === pid) rmSync(file, { force: true })
  } catch {
    // Already gone.
  }
}

export function isAlive(pid: number) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** Storybooks of this project whose process still runs; stale files are removed. */
export function runningServers(root: string): ServerState[] {
  const directory = stateDirectory(root)
  if (!existsSync(directory)) return []
  const states: ServerState[] = []
  for (const name of readdirSafe(directory)) {
    if (!/^server-\d+\.json$/.test(name)) continue
    const file = join(directory, name)
    try {
      const state = JSON.parse(readFileSync(file, 'utf8')) as ServerState
      if (isAlive(state.pid)) states.push(state)
      else rmSync(file, { force: true })
    } catch {
      rmSync(file, { force: true })
    }
  }
  return states.sort((a, b) => a.storybookPort - b.storybookPort)
}

function readdirSafe(directory: string) {
  try {
    return readdirSync(directory)
  } catch {
    return []
  }
}

/** Small JSON memory: the last device per platform, build fingerprints, installs. */
export function readMemory<T>(root: string, name: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(join(stateDirectory(root), `${name}.json`), 'utf8')) as T
  } catch {
    return fallback
  }
}

export function writeMemory(root: string, name: string, value: unknown) {
  mkdirSync(stateDirectory(root), { recursive: true })
  writeFileSync(join(stateDirectory(root), `${name}.json`), `${JSON.stringify(value, null, 2)}\n`)
}
