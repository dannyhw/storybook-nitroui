#!/usr/bin/env bun
/**
 * `storybook-nitroui serve [dir]`: serves a `storybook build` output to the NitroUI launcher, so a
 * device can open the static Storybook with no Storybook, Node or bundler process.
 */
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

if (process.argv[2] === 'test') {
  const { main } = await import('./test-runner/cli.ts')
  process.exit(await main(process.argv.slice(3)))
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { port: { type: 'string', default: '8083' } },
})
const [command, directory = 'storybook-static'] = positionals
if (command !== 'serve') {
  console.log('Usage: storybook-nitroui serve [storybook-static] [--port 8083]\n       storybook-nitroui test --help')
  process.exit(command === undefined ? 0 : 1)
}
const root = join(resolve(directory), 'nitroui')
const noStore = { 'Cache-Control': 'no-store', 'Content-Type': 'application/javascript' }
const server = Bun.serve({
  port: Number(values.port),
  async fetch(request) {
    const url = new URL(request.url)
    // The static bundle installs the NitroUI runtime itself, so the dev client is empty.
    if (url.pathname === '/client.js') return new Response('// storybook-nitroui static bundle\n', { headers: noStore })
    if (url.pathname === '/app.js') {
      const platform = url.searchParams.get('platform')
      const file = Bun.file(join(root, `storybook.${platform}.js`))
      if (!(await file.exists())) return new Response(`No bundle for ${platform}`, { status: 404 })
      return new Response(file, { headers: noStore })
    }
    return new Response('Not found', { status: 404 })
  },
})
console.log(`storybook-nitroui: serving ${root}; launch the app with -NitroUIDevServerURL http://localhost:${server.port}`)
