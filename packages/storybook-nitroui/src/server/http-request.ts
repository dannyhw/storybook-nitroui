import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'

/**
 * A `fetch` for calls to the Storybook HTTP API that may wait a long time (`wait-for-device`, a render
 * behind a queue). Node's `fetch` gives up when a response's headers take more than 300 s; `node:http`
 * has no such limit, so the server's own timeout decides. The body is read in full.
 */
export function apiRequest(url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Response> {
  const send = url.startsWith('https:') ? httpsRequest : httpRequest
  return new Promise((resolve, reject) => {
    const req = send(url, { method: init.method ?? 'GET', headers: init.headers }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => resolve(new Response(chunks.length === 0 ? null : Buffer.concat(chunks), { status: res.statusCode ?? 500 })))
      res.on('error', reject)
    })
    req.on('error', reject)
    req.end(init.body)
  })
}
