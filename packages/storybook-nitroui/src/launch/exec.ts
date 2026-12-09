/** Child processes for the launcher (Bun). */
import { appendFileSync, closeSync, openSync, readFileSync } from 'node:fs'

export class CommandError extends Error {
  constructor(message: string, readonly hint?: string, readonly output?: string) {
    super(message)
  }
}

/** Runs a command and returns its stdout. Throws with stderr on a non-zero exit. */
export async function capture(command: string[], options: { cwd?: string; allowFailure?: boolean; timeoutMs?: number } = {}): Promise<string> {
  const child = Bun.spawn(command, { cwd: options.cwd, stdout: 'pipe', stderr: 'pipe', stdin: 'ignore' })
  const timer = options.timeoutMs === undefined ? undefined : setTimeout(() => child.kill(), options.timeoutMs)
  const [stdout, stderr, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  if (timer !== undefined) clearTimeout(timer)
  if (code !== 0 && options.allowFailure !== true) {
    throw new CommandError(`${command.slice(0, 3).join(' ')} failed (${code}): ${(stderr || stdout).trim().split('\n').slice(-5).join('\n')}`, undefined, stderr)
  }
  return stdout.trim()
}

/**
 * Runs a build step. `log` set: output goes to that file and the last lines are shown on failure.
 * Otherwise it streams: to the terminal, or to stderr in JSON mode (stdout carries the events).
 */
export async function stream(command: string[], options: { cwd?: string; json: boolean; log?: string; env?: Record<string, string | undefined> }): Promise<void> {
  if (options.log !== undefined) {
    appendFileSync(options.log, `$ ${command.join(' ')}\n`)
    const fd = openSync(options.log, 'a')
    const child = Bun.spawn(command, { cwd: options.cwd, env: options.env, stdout: fd, stderr: fd, stdin: 'ignore' })
    const code = await child.exited
    closeSync(fd)
    if (code !== 0) {
      const lines = readFileSync(options.log, 'utf8').split('\n')
      // xcodebuild and Gradle put the cause above their final summary; keep error lines plus the tail.
      const errors = lines.filter((line) => /\berror\b|FAILURE|What went wrong/i.test(line)).slice(-15)
      const tail = lines.slice(-15)
      throw new CommandError(`${command.slice(1, 3).map((part) => part.split('/').at(-1)).join(' ')} failed (${code}):\n${[...new Set([...errors, ...tail])].join('\n')}`, `Full log: ${options.log}`)
    }
    return
  }
  const piped = options.json
  const child = Bun.spawn(command, { cwd: options.cwd, env: options.env, stdout: piped ? 'pipe' : 'inherit', stderr: piped ? 'pipe' : 'inherit', stdin: 'ignore' })
  if (piped) {
    void pipeTo(child.stdout as ReadableStream<Uint8Array>)
    void pipeTo(child.stderr as ReadableStream<Uint8Array>)
  }
  const code = await child.exited
  if (code !== 0) throw new CommandError(`${command.slice(0, 3).join(' ')} exited with ${code}`)
}

async function pipeTo(stream: ReadableStream<Uint8Array>) {
  for await (const chunk of stream as unknown as AsyncIterable<Uint8Array>) process.stderr.write(chunk)
}

export function which(name: string): string | undefined {
  return Bun.which(name) ?? undefined
}

export const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))
