/**
 * `openServices`: a storybook-addon-headless launcher, so `storybook tools runtime launch --platform
 * ios|android` (and the add-on's MCP `launch`) can start a NitroUI device. It runs `nitro-storybook
 * <platform> --url <this Storybook>`, which boots, builds and installs as needed and opens the app
 * pointed at this Storybook, then exits. The router then waits for the device to announce itself.
 */
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import type { Launcher } from 'storybook-addon-headless/server'
import type { Options } from 'storybook/internal/types'
import { runtimeIdFor } from '../remote/protocol.ts'

const cli = fileURLToPath(import.meta.resolve('../cli.ts'))

export function nitroLauncher(options: Options): Launcher {
  return {
    id: 'nitro-storybook',
    platforms: ['ios', 'android'],
    description: 'Boots a simulator or emulator if needed, builds and installs the NitroUI app when native code changed, and opens it on this Storybook (nitro-storybook). `device`: a name, UDID, adb serial or AVD.',
    launch: ({ platform, device, storybookUrl, signal, log }) => new Promise((done, fail) => {
      const url = storybookUrl ?? `http://localhost:${options.port ?? 6006}`
      const args = [cli, platform, '--url', url, '--json', '--project', resolve(options.configDir, '..'), '--config-dir', options.configDir, ...(device === undefined ? [] : ['--device', device])]
      const child = spawn(process.env.BUN_BINARY ?? 'bun', args, { stdio: ['ignore', 'pipe', 'pipe'], signal })
      let resolved = false
      let lastError = ''
      // Settles if the launch fails after `launch` resolved (the app never connects to the relay).
      const failure = new Promise<never>((_, reject) => {
        child.once('exit', (code) => {
          if (code !== 0) reject(new Error(`nitro-storybook ${platform} exited with ${code}${lastError ? `: ${lastError}` : ''}`))
        })
      })
      failure.catch(() => {})
      createInterface({ input: child.stderr }).on('line', (line) => {
        log(line)
        if (/error/i.test(line)) lastError = line
      })
      createInterface({ input: child.stdout }).on('line', (line) => {
        let event: { event?: string; device?: string; message?: string }
        try {
          event = JSON.parse(line)
        } catch {
          return log(line)
        }
        if (event.event === 'error') lastError = event.message ?? line
        // The app is open and pointed at this Storybook; the device key is `<platform>:<id>`.
        if (event.event === 'launched' && !resolved) {
          resolved = true
          done({ runtimeId: runtimeIdFor(`${platform}:${event.device}`), detail: `nitro-storybook opened the app on ${event.device}`, failure })
        }
      })
      child.once('error', (error) => {
        if (!resolved) fail(error)
      })
      child.once('exit', (code) => {
        if (!resolved) fail(new Error(`nitro-storybook ${platform} exited with ${code} before the app opened${lastError ? `: ${lastError}` : ''}`))
      })
    }),
  }
}
