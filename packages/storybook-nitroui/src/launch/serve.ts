/**
 * `nitro-storybook serve [dir]`: serves a `storybook build` output to the NitroUI launcher, so a
 * device can open the static Storybook with no Storybook, Node or bundler process.
 */
import { join, resolve } from 'node:path'

export function serveCommand(directory: string, port: number) {
  const root = join(resolve(directory), 'nitroui')
  const noStore = { 'Cache-Control': 'no-store', 'Content-Type': 'application/javascript' }
  const server = Bun.serve({
    port,
    async fetch(request) {
      const url = new URL(request.url)
      // The static bundle installs the NitroUI runtime itself, so the dev client is empty.
      if (url.pathname.replace(/^\/device\/[^/]+/, '') === '/client.js') return new Response('// storybook-nitroui static bundle\n', { headers: noStore })
      if (url.pathname.replace(/^\/device\/[^/]+/, '') === '/app.js') {
        const platform = url.searchParams.get('platform')
        const file = Bun.file(join(root, `storybook.${platform}.js`))
        if (!(await file.exists())) return new Response(`No bundle for ${platform}`, { status: 404 })
        return new Response(file, { headers: noStore })
      }
      return new Response('Not found', { status: 404 })
    },
  })
  console.log(`nitro-storybook: serving ${root}; launch the app with -NitroUIDevServerURL http://localhost:${server.port}`)
}
