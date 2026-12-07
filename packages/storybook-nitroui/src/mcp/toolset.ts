/**
 * The `nitroui` toolset: device tools in Storybook's toolset registry, registered from the framework
 * preset's `services` like core's own toolsets. Storybook surfaces registered toolsets on its own
 * transports (`storybook tools nitroui ...`, the tools SDK); `server.ts` serves them, with core's
 * `docs` toolset, over MCP. `server/device-api.ts` reaches the device from either.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import * as v from 'valibot'
import { defineToolset, getRegisteredToolsets, registerToolset, type AnyToolsetDefinition, type ToolsetCtx } from 'storybook/open-service'
import type { StoryIndexGenerator } from 'storybook/internal/core-server'
import type { Options, StoryIndex } from 'storybook/internal/types'
import { selectStories } from '../server/device-tools.ts'
import { toPoints } from '../server/screenshot.ts'
import { deviceApi } from '../server/device-api.ts'
import { deviceTitle, MAX_RENDER_TIMEOUT_MS, MAX_WAIT_FOR_DEVICE_MS, type DeviceUiState, type RenderResult } from '../remote/protocol.ts'

export type ToolsetEnvironment = {
  getIndex: () => Promise<StoryIndex>
  /** The app's root, named in answers so one from another project's Storybook stands out. */
  root: string
  /** Where screenshots are written so an agent (or a person) can open them. */
  screenshotDirectory: string
  testScreenshotDirectory: string
}

const device = v.optional(v.pipe(v.string(), v.description('Device id, key (ios:<udid>), label, name or platform. Defaults to the lead device of the open web preview, else the most recently connected device.')))
const record = v.record(v.string(), v.unknown())
const remount = v.optional(v.pipe(v.boolean(), v.description('Mount the story again even when it is already shown, as the web toolbar\'s Remount does (state and effects start over).')))
const timeoutMs = v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_RENDER_TIMEOUT_MS), v.description(`How long to wait for the native render, in ms. Default 15000, at most ${MAX_RENDER_TIMEOUT_MS}.`)))
const story = v.pipe(v.string(), v.description('A story id from nitroui-list-stories, such as `components-button--primary`. Also accepts `Title/Name`, a component title or id (its first story), or the end of one id from a component boundary (`eventcard--sold-out`). An unknown id is an error that lists the closest ids.'))

function describeRender(result: RenderResult, label: string) {
  const lines = [`Story \`${result.storyId}\` on ${label}: **${result.status}** in ${result.durationMs} ms.`]
  for (const error of result.errors) lines.push(`- ${error.message}`)
  for (const rejected of result.rejected ?? []) lines.push(`- ${rejected}`)
  for (const warning of result.warnings ?? []) lines.push(`- Warning: ${warning}`)
  if (!result.canvasVisible) lines.push('The canvas is not on screen on the device (a sheet may cover it, or a custom manager hides it).')
  return lines.join('\n')
}

function describeDeviceUi({ visible, override, previews }: DeviceUiState) {
  const why = override !== undefined ? 'as set with nitroui-set-device-ui' : previews === 0 ? 'no web preview shows the device' : `as ${previews === 1 ? 'the web preview showing it asks' : `the ${previews} web previews showing it ask`}`
  return `Device UI: ${visible ? 'shown (sidebar, bar and sheets)' : 'hidden (the story alone)'}, ${why}.`
}

async function savePng(directory: string, name: string, png: Buffer) {
  await mkdir(directory, { recursive: true })
  const path = join(directory, `${name.replace(/[^a-zA-Z0-9_.-]+/g, '_')}.png`)
  await writeFile(path, png)
  return path
}

/**
 * Whether a render call succeeded: `ok`, so the CLI's exit code and MCP's `isError`. `warnings` are
 * informational (a play function the device skips) and never fail a call; an errored, missing or timed-out
 * render does. A request that was itself wrong fails too: a bad device selector or body throws before this,
 * and args or globals the device rejected (an unknown name, a value outside its options) come back in
 * `rejected` while the rest of the request is applied.
 */
const rendered = (result: RenderResult) => result.status === 'rendered' && (result.rejected ?? []).length === 0

export function createNitroToolset(env: ToolsetEnvironment) {
  const api = (ctx: ToolsetCtx) => deviceApi(ctx.origin, env)
  return defineToolset({
    id: 'nitroui',
    description: 'Drive stories rendered natively on NitroUI devices (iOS simulators, Android emulators and phones).',
    methods: {
      listDevices: {
        title: 'List NitroUI devices',
        description: 'Lists the NitroUI apps connected to this Storybook, most recent first, with the story each shows.',
        input: v.strictObject({}),
        requiresDevServer: true,
        handler: async (_input, ctx) => {
          const devices = await api(ctx).devices()
          return {
            ok: true,
            data: { root: env.root, devices },
            markdown: devices.length === 0
              ? `No device is connected to the Storybook of ${env.root}. Open the app with \`nitro-storybook ios --detach --json\` (or android).`
              : `Storybook of ${env.root}:\n` + devices.map((d) => `- ${deviceTitle(d)}: \`${d.key}\` (id \`${d.id}\`)${d.storyId === undefined ? '' : `, showing \`${d.storyId}\``}`).join('\n'),
          }
        },
      },
      waitForDevice: {
        title: 'Wait for a NitroUI device',
        description: 'Waits until a device matching `device` (or, without it, any device) connects to this Storybook, as after launching or reloading the app, and returns it. Fails after `timeoutMs` (default 120000, at most ' + MAX_WAIT_FOR_DEVICE_MS + ').',
        input: v.strictObject({
          device,
          timeoutMs: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_WAIT_FOR_DEVICE_MS))),
        }),
        requiresDevServer: true,
        handler: async ({ device: selector, timeoutMs: timeout }, ctx) => {
          const { device: d } = await api(ctx).waitForDevice(selector, timeout)
          return { ok: true, data: { root: env.root, device: d }, markdown: `${deviceTitle(d)} is connected: \`${d.key}\` (id \`${d.id}\`)${d.storyId === undefined ? '' : `, showing \`${d.storyId}\``}.` }
        },
      },
      listStories: {
        title: 'List stories',
        description: 'Lists stories from the story index (no device needed). Filter by id or title, an id or title prefix, the end of an id from a component boundary (`eventcard--sold-out`) or of a component id or title (`eventcard`), or a `*` glob; and by tags.',
        input: v.strictObject({
          query: v.optional(v.array(v.string())),
          tags: v.optional(v.array(v.string())),
        }),
        positional: 'query',
        handler: async ({ query, tags }) => {
          const stories = selectStories(await env.getIndex(), { include: query, tags })
          return {
            ok: true,
            data: { stories: stories.map(({ id, title, name, tags: storyTags, importPath }) => ({ id, title, name, tags: storyTags, importPath })) },
            markdown: stories.length === 0 ? 'No stories match.' : stories.map((s) => `- \`${s.id}\`: ${s.title} / ${s.name}`).join('\n'),
          }
        },
      },
      selectStory: {
        title: 'Render a story on the device',
        description: 'Selects a story on the device, optionally with args and globals, and waits until it has rendered natively. Returns render errors and timing.',
        input: v.strictObject({
          storyId: story,
          args: v.optional(record),
          resetArgs: v.optional(v.boolean()),
          globals: v.optional(record),
          remount,
          timeoutMs,
          device,
        }),
        requiresDevServer: true,
        handler: async ({ storyId, args, resetArgs, globals, remount, timeoutMs, device: selector }, ctx) => {
          const { device: d, result } = await api(ctx).render(selector, { storyId, args, resetArgs, globals, remount, timeoutMs })
          return { ok: rendered(result), data: { device: d.key, result }, markdown: describeRender(result, deviceTitle(d)) }
        },
      },
      setArgs: {
        title: 'Set story args on the device',
        description: 'Updates args of the story shown on the device (or `storyId`) and waits for the re-render. `reset` restores the initial args first. `null` unsets an arg. Unknown names, actions, values outside an arg\'s options and values that do not fit its declared type are rejected (listed in `rejected`, and the call fails); the rest is applied. nitroui-get-state lists the argTypes.',
        input: v.strictObject({ args: v.optional(record), storyId: v.optional(story), reset: v.optional(v.boolean()), remount, timeoutMs, device }),
        requiresDevServer: true,
        handler: async ({ args, storyId, reset, remount, timeoutMs, device: selector }, ctx) => {
          const { device: d, result } = await api(ctx).render(selector, { storyId, args, resetArgs: reset, remount, timeoutMs })
          return { ok: rendered(result), data: { device: d.key, result }, markdown: describeRender(result, deviceTitle(d)) }
        },
      },
      setGlobals: {
        title: 'Set globals on the device',
        description: 'Updates globals on the device and waits for the re-render: colorScheme (light|dark), layoutDirection (ltr|rtl), contentSizeCategory (xs…xxxl, ax1…ax5), locale (en-US), backgrounds and viewport ({ value: <option> }), outline and measureEnabled (booleans), and the project\'s toolbar globals. `null` resets a global to its default (colorScheme: null follows the system). Unknown names and values are rejected (listed in `rejected`, and the call fails); the rest is applied. nitroui-get-state lists every global and its values.',
        input: v.strictObject({ globals: record, timeoutMs, device }),
        requiresDevServer: true,
        handler: async ({ globals, timeoutMs, device: selector }, ctx) => {
          const { device: d, result } = await api(ctx).render(selector, { globals, timeoutMs })
          return { ok: rendered(result), data: { device: d.key, result }, markdown: describeRender(result, deviceTitle(d)) }
        },
      },
      setDeviceUi: {
        title: 'Show or hide the app\'s Storybook UI',
        description: 'Whether the app shows its own Storybook UI (sidebar, bar and sheets) or the story alone, so a `screen` screenshot shows what you need. `visible: false` shows the story alone, `true` the device UI (leaving a saved fullscreen while it is set), and `null` leaves it to the web previews again (the story alone while at least one web preview shows the device and every one showing it has Device UI off, else the device UI). With a custom manager, only what its own layout hides goes away. The choice outlasts reloads of the app and wins over the web previews until set to null, or until a person toggles Device UI in a preview showing the device. When the device shows a story, waits for it to lay out again and returns the render result.',
        input: v.strictObject({ visible: v.nullable(v.boolean()), device }),
        requiresDevServer: true,
        handler: async ({ visible, device: selector }, ctx) => {
          const { device: d, deviceUi, result } = await api(ctx).deviceUi(selector, visible)
          return {
            // The choice is applied either way; a story that errors or is missing errors in any layout.
            ok: result?.status !== 'timeout',
            data: { device: d.key, deviceUi, result },
            markdown: [describeDeviceUi(deviceUi), ...(result === undefined ? [] : [describeRender(result, deviceTitle(d))])].join('\n'),
          }
        },
      },
      getState: {
        title: 'Get device state',
        description: 'The story shown on the device, its args and argTypes (type, options, actions), the globals and globalTypes (the values each takes), the last render result, whether the relay asks the app for its own Storybook UI (`deviceUi`; a fullscreen saved on the device can still hide it), and warnings for saved globals the device ignores.',
        input: v.strictObject({ device }),
        requiresDevServer: true,
        handler: async ({ device: selector }, ctx) => {
          const { device: d, state } = await api(ctx).state(selector)
          return { ok: true, data: { root: env.root, device: d.key, state }, markdown: [
            `\`${d.key}\` shows \`${state.storyId ?? 'no story'}\` (Storybook of ${env.root}).`,
            `args: ${JSON.stringify(state.args ?? {})}`,
            `argTypes: ${JSON.stringify(state.argTypes ?? {})}`,
            `globals: ${JSON.stringify(state.globals)}`,
            `globalTypes: ${JSON.stringify(state.globalTypes ?? {})}`,
            ...(state.deviceUi === undefined ? [] : [describeDeviceUi(state.deviceUi)]),
            ...(state.warnings ?? []).map((warning) => `- Warning: ${warning}`),
          ].join('\n') }
        },
      },
      screenshot: {
        title: 'Screenshot the story canvas',
        description: 'Captures the story canvas (or the whole screen) after it has rendered natively. Renders `storyId` with `args` and `globals` first when given (`resetArgs`, `remount` and `timeoutMs` as in nitroui-select-story). Whether a `screen` capture shows the app\'s own Storybook UI follows nitroui-set-device-ui. Returns the image in points (dp on Android), the size the layout is designed in, and saves the full-resolution PNG in device pixels. Not available on physical iPhones or iPads.',
        input: v.strictObject({
          storyId: v.optional(story),
          args: v.optional(record),
          globals: v.optional(record),
          resetArgs: v.optional(v.boolean()),
          remount,
          timeoutMs,
          scope: v.optional(v.picklist(['canvas', 'screen'])),
          device,
        }),
        requiresDevServer: true,
        handler: async ({ storyId, args, globals, resetArgs, remount, timeoutMs, scope, device: selector }, ctx) => {
          const { device: d, result, png, scale } = await api(ctx).screenshot(selector, { scope, render: { storyId, args, globals, resetArgs, remount, timeoutMs } })
          const path = await savePng(env.screenshotDirectory, `${result.storyId}-${d.platform}-${scope ?? 'canvas'}`, png)
          // The model gets points: about 1/scale² of the image tokens, at the layout's own units. The saved
          // file keeps the device pixels for anyone who needs the detail.
          const image = scale === undefined ? png : toPoints(png, scale)
          const units = ctx.transport !== 'mcp' ? ' (device pixels)' : scale !== undefined
            ? ` (device pixels, ${Number(scale.toFixed(3))}x the image shown)`
            : result.window === undefined
              ? ' (device pixels, as is the image shown)'
              : ' (device pixels, as is the image shown: the app window does not fill the screen, so its scale is unknown)'
          return {
            ok: rendered(result),
            // MCP returns the image itself (in points); the CLI and SDK get the path.
            data: { device: d.key, result, path, scale, ...(ctx.transport === 'mcp' ? { image: { mimeType: 'image/png', data: image.toString('base64') } } : {}) },
            markdown: `${describeRender(result, deviceTitle(d))}\n\nScreenshot saved to ${path}${units}`,
          }
        },
      },
      getActions: {
        title: 'Read logged actions',
        description: 'Actions (Storybook `action`/`fn` handlers such as onPress) logged on the device, oldest first. Pass `since` (the last `seq` seen) to read only new ones.',
        input: v.strictObject({ since: v.optional(v.number()), clear: v.optional(v.boolean()), device }),
        requiresDevServer: true,
        handler: async ({ since, clear, device: selector }, ctx) => {
          const { device: d, actions, last } = await api(ctx).actions(selector, since, clear)
          return {
            ok: true,
            data: { device: d.key, actions, last },
            markdown: actions.length === 0 ? 'No actions logged.' : actions.map((a) => `- #${a.seq} \`${a.name}\` on \`${a.storyId ?? '?'}\`: ${JSON.stringify(a.args)}`).join('\n'),
          }
        },
      },
      runTests: {
        title: 'Run story tests on the device',
        description: 'Renders each selected story (by default stories tagged `test`) on the device and reports render errors and uncaught exceptions. `screenshots` also compares each canvas with its baseline. Results also appear in the Storybook sidebar.',
        input: v.strictObject({
          stories: v.optional(v.array(v.string())),
          tags: v.optional(v.array(v.string())),
          screenshots: v.optional(v.boolean()),
          updateScreenshots: v.optional(v.boolean()),
          device,
        }),
        positional: 'stories',
        requiresDevServer: true,
        handler: async ({ stories, tags, screenshots, updateScreenshots, device: selector }, ctx) => {
          const summary = await api(ctx).test({ include: stories, tags, device: selector, screenshots, updateScreenshots })
          const failed = summary.results.filter((result) => result.status === 'failed')
          if (summary.results.length === 0) {
            return { ok: false, data: summary, markdown: `No stories to test${stories === undefined && tags === undefined ? ' (none is tagged `test`)' : ' match the filter'}. \`nitroui list-stories\` lists the story ids.` }
          }
          return {
            ok: summary.failed === 0,
            data: summary,
            markdown: [
              `${summary.passed} passed, ${summary.failed} failed on \`${summary.device}\` in ${(summary.durationMs / 1000).toFixed(1)} s.`,
              ...failed.map((result) => `- ✗ \`${result.storyId}\`: ${result.errors.map((error) => error.message).join('; ')}`),
            ].join('\n'),
          }
        },
      },
    },
  })
}

/**
 * Registers the `nitroui` toolset once per process, from the `services` preset (so `storybook tools`
 * and the SDK see it, like core's toolsets) and from `storybook dev` (MCP).
 */
export function registerNitroToolset(options: Pick<Options, 'configDir' | 'presets'>): AnyToolsetDefinition {
  const registered = getRegisteredToolsets().find((toolset) => toolset.id === 'nitroui')
  if (registered !== undefined) return registered
  const root = resolve(options.configDir, '..')
  const toolset = createNitroToolset({
    getIndex: async () => (await options.presets.apply<StoryIndexGenerator>('storyIndexGenerator')).getIndex(),
    root,
    screenshotDirectory: join(root, '.nitro', 'storybook', 'screenshots'),
    testScreenshotDirectory: join(root, '.storybook', 'screenshots'),
  })
  registerToolset(toolset)
  return toolset
}
