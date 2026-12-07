/**
 * MCP endpoint of storybook-nitroui at `/storybook-nitroui/mcp` on the Storybook dev server.
 *
 * It serves the `nitroui` device toolset and core's `docs` toolset (component manifests and docs)
 * through the same toolset contract `@storybook/addon-mcp` uses, so one endpoint gives an agent the
 * docs and the device. `@storybook/addon-mcp` 11.0 registers a fixed list of tools at `/mcp`, so the
 * device tools cannot join that endpoint.
 * TODO: serve them from `/mcp` once addon-mcp exposes registered toolsets generically.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { buffer } from 'node:stream/consumers'
import { ValibotJsonSchemaAdapter } from '@tmcp/adapter-valibot'
import { HttpTransport } from '@tmcp/transport-http'
import { McpServer } from 'tmcp'
import { getService } from 'storybook/internal/core-server'
import { logger } from 'storybook/internal/node-logger'
import { getToolset, invokeToolsetMethod, resolveToolsetDescription, toMcpToolName, type AnyToolsetDefinition, type ToolsetCtx } from 'storybook/open-service'

const DOCS_METHODS = ['list', 'show', 'showStory']

function context(origin: string): ToolsetCtx {
  return {
    transport: 'mcp',
    origin,
    getService: ((serviceId: string, options?: unknown) => getService(serviceId as never, options as never)) as ToolsetCtx['getService'],
  }
}

function registerMethod(server: McpServer<any>, toolset: AnyToolsetDefinition, methodName: string, origin: string) {
  const method = toolset.methods[methodName]
  if (method === undefined) return
  const methodId = `${toolset.id}.${methodName}`
  const entries = (method.input as { entries?: Record<string, unknown> }).entries
  const hasInput = entries === undefined || Object.keys(entries).length > 0
  server.tool(
    {
      name: toMcpToolName(methodId as `${string}.${string}`),
      title: method.title,
      description: resolveToolsetDescription(method.description, context(origin)),
      ...(hasInput ? { schema: method.input } : {}),
    } as never,
    (async (input: unknown) => {
      try {
        const outcome = await invokeToolsetMethod(toolset, methodName, input ?? {}, context(origin))
        const markdown = Array.isArray(outcome.markdown) ? outcome.markdown : [outcome.markdown]
        const content: ({ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string })[] = markdown.map((text) => ({ type: 'text', text }))
        let data = outcome.data as Record<string, unknown> | undefined
        // A method that returns an image (the device screenshot) gets an MCP image block.
        const image = data?.image as { data: string; mimeType: string } | undefined
        if (image !== undefined && data !== undefined) {
          content.push({ type: 'image', data: image.data, mimeType: image.mimeType })
          const { image: _image, ...rest } = data
          data = rest
        }
        return {
          content,
          ...(data !== undefined && typeof data === 'object' ? { structuredContent: JSON.parse(JSON.stringify(data)) } : {}),
          ...(outcome.ok ? {} : { isError: true }),
        }
      } catch (error) {
        logger.debug(`storybook-nitroui: MCP tool ${methodId} failed: ${String(error)}`)
        return { content: [{ type: 'text', text: `Error: ${error instanceof Error ? error.message : String(error)}` }], isError: true }
      }
    }) as never,
  )
}

export function createMcpHandler(options: { origin: string; version: string; root: string; deviceToolset: AnyToolsetDefinition }) {
  let transport: HttpTransport<any> | undefined

  function initialize() {
    const server = new McpServer(
      { name: 'storybook-nitroui', version: options.version, description: 'Storybook for NitroUI: component docs and stories rendered on native devices.' },
      {
        adapter: new ValibotJsonSchemaAdapter(),
        instructions: [
          'Stories render natively on a NitroUI device (an iOS simulator, an Android emulator or a phone), not in a browser.',
          'Use nitroui-list-stories to find story ids, nitroui-select-story to render one and see render errors,',
          'nitroui-screenshot to look at it, nitroui-set-args / nitroui-set-globals to change it,',
          'nitroui-get-actions to read handler calls, and nitroui-run-tests to render many stories as tests.',
          'nitroui-set-device-ui shows or hides the app\'s own Storybook UI around the story, and nitroui-wait-for-device waits for the app to connect after a launch or reload.',
          'Use the docs tools for component APIs before writing stories.',
          'There is no DOM: play functions, canvas queries and userEvent do not run on the device, so check behaviour with args, actions and screenshots.',
          `This Storybook serves the app at ${options.root}; if that is not your project, its Storybook runs on another port (\`nitro-storybook status\` prints its MCP URL).`,
        ].join(' '),
        capabilities: { tools: { listChanged: false } },
      },
    )
    for (const methodName of Object.keys(options.deviceToolset.methods)) registerMethod(server, options.deviceToolset, methodName, options.origin)
    try {
      const docs = getToolset('docs')
      for (const methodName of DOCS_METHODS) registerMethod(server, docs, methodName, options.origin)
    } catch {
      logger.debug('storybook-nitroui: the docs toolset is not registered; serving device tools only')
    }
    return new HttpTransport(server, { path: null, allowedOrigins: true } as never)
  }

  return async (request: IncomingMessage, response: ServerResponse) => {
    // No server-initiated messages: refuse the optional GET event stream rather than hold it open.
    if (request.method === 'GET') {
      response.statusCode = 405
      response.setHeader('Allow', 'POST, DELETE')
      response.end()
      return
    }
    transport ??= initialize()
    const host = request.headers.host ?? 'localhost'
    const body = await buffer(request)
    const headers = new Headers()
    for (const [key, value] of Object.entries(request.headers)) {
      if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : value)
    }
    const init: RequestInit = { method: request.method, headers, body: body.length > 0 ? new Uint8Array(body) : undefined }
    const webRequest = new Request(new URL(request.url ?? '/', `http://${host}`).href, init)
    const webResponse = await transport.respond(webRequest)
    if (webResponse === null || webResponse === undefined) {
      response.statusCode = 404
      response.end()
      return
    }
    // tmcp runs the tool while the body streams, so buffer it before answering.
    const payload = Buffer.from(await webResponse.arrayBuffer())
    response.statusCode = webResponse.status
    webResponse.headers.forEach((value, key) => {
      if (key.toLowerCase() !== 'content-length') response.setHeader(key, value)
    })
    response.setHeader('Content-Length', payload.length)
    response.end(payload)
  }
}
