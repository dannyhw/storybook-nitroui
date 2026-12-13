# storybook-nitroui architecture

A concise version of [docs/architecture/index.html](architecture/index.html), which has the diagrams
(overall architecture, startup sequence, arg edit sequence, the two React roots, relay topology) and more
detail. Pinned to `storybook@11.0.3` and NitroUI `0.4.0`. `core/` below means `packages/storybook-nitroui/src/`.

## 1. The big picture

| Where | What runs | Key files |
| --- | --- | --- |
| Bun, `nitro-storybook` (optional) | The launcher: picks a device, starts or reuses `storybook dev`, builds and installs the app when native code changed, launches it and waits for it to connect | `core/cli.ts`, `core/launch/*` |
| Node, `storybook dev` on 6006 | Storybook CLI and presets, `StoryIndexGenerator`, `core/docgen`, the builder, the relay, the proxy `iframe.html`, `/storybook-nitroui/api/*`, MCP, the device test runner, Storybook's status and test-provider stores, and (on the first live video) the `expo-device-hub` child process behind `/storybook-nitroui/hub` | `core/preset.ts`, `core/builder/*`, `core/server/*`, `core/server/stream/*`, `core/mcp/*`, `core/test-runner/*` |
| Bun on 8082 (or the next free port) | A Rolldown dev engine per platform that bundles `.storybook/index.tsx` and speaks NitroUI's launcher protocol (`/client.js`, `/app.js`, `/hmr`, `/symbolicate`, `/open-in-editor`, `/assets`) | `core/server/dev-server.ts`, `core/server/plugins.ts`, `core/server/openInEditor.ts` |
| Device, one Hermes VM | Core's DOM-free `PreviewWithSelection`, an in-process `Channel`, a native manager root that also renders the story | `core/device/*`, `core/renderer/*`, `core/remote/device.ts` |
| Native views | Nitro view modules: controls, a non-modal sheet, a vector icon, the preview container | `packages/storybook-nitroui-controls`, `packages/storybook-nitroui-containers` |
| Browser (optional) | Stock web manager; its preview iframe is a proxy page (a small React app) that forwards the channel to the lead device and shows every device as a screenshot or `@expo/hub-client` live video | `core/server/proxy-iframe.ts`, `core/preview-web/*`, `core/manager/manager.tsx` |

Rule of thumb: reuse Storybook core everywhere, replace only the DOM (renderer, builder, manager, widgets).

## 2. The launcher

`nitro-storybook` is the package's bin (`storybook-nitroui` is the same CLI under its old name).
`nitro-storybook ios|android` (`core/launch/run.ts`):

1. **Device** (`launch/devices.ts`): `--device`, else the one used last, a running simulator or emulator, a
   USB phone, else it boots one. Simulators come from `simctl`, iPhones and iPads from `devicectl`, Android
   from `adb` and `emulator`.
2. **Storybook**: reuses this project's running `storybook dev`, found through
   `.nitro/storybook-nitroui/server-<port>.json` (written by the builder) and `/storybook-nitroui/api/info`.
   Otherwise it starts `storybook dev --ci --no-version-updates --exact-port` on 6006 or the next free port, with
   `STORYBOOK_NITROUI_HOST`/`STORYBOOK_NITROUI_PORT` from `--host`/`--device-port`. A phone on Wi-Fi needs a
   Storybook that listens on the network (`--host 0.0.0.0`).
3. **Build** (`launch/app.ts`, in parallel with step 2): only when a fingerprint of the lockfile,
   `app.json`, `package.json` and the native sources of the app and its local native packages changed.
   Simulators and Android use `nitro-ui ios|android --build-only`; physical iPhones use `xcodebuild`
   (signing with `--team`). Installs use `simctl`, `devicectl` or `adb install`.
4. **Ports**: on Android with a loopback host, `adb reverse` for the device dev server and Storybook ports,
   checked every 5 s and restored if dropped.
5. **Launch** with `-NitroUIDevServerURL http://<host>:<port>/device/<id>` (`simctl launch`,
   `devicectl device process launch` or `am start --es`). The host is `localhost`, or this computer's network
   address for a physical iPhone or `--host lan`.
6. **Wait** until the device connects to the relay, then open `--story` through `/api/render`.

Flags: `--device`, `--story`, `--port`, `--device-port`, `--host`, `--url`, `--new`, `--rebuild`, `--no-build`,
`--team`, `--detach`, `--open`, `--verbose`, `--timeout`, `--project`, `--config-dir`, `--json` (NDJSON events:
`device`, `booted`, `storybook`, `building`, `built`, `installed`, `launched`, `connected`, `story`, `ready`, `error`) and `-- <storybook dev
args>`. Ctrl+C stops what it started; `--detach` leaves Storybook running. Other commands: `devices`, `status`,
`stop`, `init` (adds `.storybook/{main.ts,preview.tsx,index.tsx}` and scripts, adds `.storybook/**/*` to the
app's tsconfig `include` (`launch/tsconfig.ts`), writes a section for coding agents to `AGENTS.md`
(`launch/agents.ts`) and installs the packages), `test` (section 10) and
`serve` (section 11). Launcher state (last device, builds, logs) lives in `.nitro/storybook-nitroui/`.

## 3. `storybook dev`, start to first story

1. **Preset** (`core/preset.ts`): `core.builder` = `builder/index.ts`, `core.renderer` = `renderer-preset.ts`
   (the Node half of `@storybook/react/preset`: docgen provider, manifests, CSF enrichment),
   `features.docgenServer: true`, DOM tools off, `previewAnnotations` = `renderer/entry-preview.ts` only,
   `managerEntries` adds the Testing widget. `FrameworkOptions` (`core/frameworkOptions.ts`): `entry`,
   `devServer: { host?, port? }`, `initialStoryId`, `lazyStories` (true), `reactCompiler`, `liveVideo` (true).
   `STORYBOOK_NITROUI_HOST`, `STORYBOOK_NITROUI_PORT` and `STORYBOOK_NITROUI_STORY` override `main.ts`.
2. **Index and docgen** (`builder/index.ts`): `presets.apply('storyIndexGenerator')`, `getIndex()`, and
   `getService('core/docgen', { internal: true }).queries.docgen.loaded({ id })` per component id.
   `onInvalidated()` regenerates. In `storybook dev`, a subscription to `docgenForAllComponents` (at `basic`
   detail, so its load reuses what is stored) rewrites `argtypes` when core refreshes a component's docgen
   (an edit to the component or to a file it imports with a value import; an edit to a file imported only
   with `import type` does not trigger it), and the device merges it again into the stories it has prepared.
3. **Builder** `start()`: picks the device dev server port (a configured one must be free; unset, the first
   free port from 8082), `startRemote()` (relay, proxy page, API, MCP, test provider), `generate()`, then
   `spawn bun dev-server.ts --root --entry --app-entry --generated --react-compiler --plugins --port [--host]`. It writes
   `.nitro/storybook-nitroui/server-<storybook port>.json` (root, pids, ports, hosts) and removes it on
   `bail()`, exit, SIGINT, SIGTERM and SIGHUP, which also kill Bun. `changeDetectionAdapter()`
   (`builder/changeDetection.ts`) feeds Storybook's change detection (the "modified" stories in the web
   sidebar): core builds the import graph itself; the builder gives it the resolve config (`nitro-ui` and `import`
   conditions, tsconfig paths) and `fs.watch` events (one recursive watch on macOS and Windows, a pruned per-directory watch on Linux; `node_modules`, dot directories other than `.storybook`, and the native and output directories are skipped).
4. **Virtual modules** (`builder/codegen.ts`, `writeGenerated()` writes only on change) under
   `.nitro/storybook/` (`.nitro/storybook-<port>/` for another port), resolved by the
   `storybookVirtualModules` Rolldown plugin: `index` (`JSON.parse` string literal), `importers`
   (`{ path: () => require(abs) }`), `argtypes`, `project-annotations` (renderer entry plus `preview.tsx`;
   `@storybook/addon-*` filtered out) and `config` (`initialStoryId`, `features`, `frameworkOptions`,
   `remote: { port, token }`). Each but `config` self-accepts HMR and calls `globalThis.__STORYBOOK_NITROUI_HOT__`.
5. **Launch**: the launcher (section 2) starts the Debug app with
   `-NitroUIDevServerURL http://localhost:<port>/device/<UDID or serial>`. The NitroUI dev launcher evaluates
   `client.js`, then `app.js`; `.storybook/index.tsx` calls `registerApp(Storybook)`.
6. **Boot**: `device/shims.ts` (object `process.env`, `structuredClone`, `crypto.getRandomValues`,
   `Event`/`CustomEvent`/`EventTarget`, bounded console), `installSession()` (MMKV, synchronous),
   `createRuntime()`: `new Channel({})` + `addons.setChannel`, `ManagerStore`, `MemorySelectionStore`,
   `composeConfigs([deviceAnnotations, ...projectAnnotations])`, `createPreview()` and `startRemote()`.
   `PreviewNitro` subclasses `PreviewWithSelection`: bundled `getStoryIndexFromServer()`, `setStoryIndex()`,
   serialised `renderSelection()`, a `teardownRender` that never reloads. `NitroView` implements core's
   `View` with a `Store<CanvasStatus>`.
7. **Lazy load**: `importFn(path)` calls the `require()` loader; Rolldown made it a lazy `__esmMin`
   initializer, so only the selected story file evaluates.
8. **Render**: core calls `renderToCanvas(context, canvasRoot)`; an `ErrorBoundary` keyed by story id and
   remount count wraps the story; `CanvasRoot.render(element, { transition: !forceRemount })`. `StoryCanvas` renders `CanvasHost` in the
   manager's React root, and `CanvasHost` keeps the story element in its own state, so the story renders as a
   subtree of the manager. Each render is numbered; the render resolves once `CanvasHost` commits it or a
   later one (a transition a newer render replaces never commits itself), and core emits `STORY_RENDERED`.
   A `Suspense` and an error boundary in `CanvasHost` keep a story that suspends or throws past its own
   boundary from holding up or unmounting the manager.

## 4. An arg edit's journey

Native switch callback (`useNativeControl`) → `ArgRow` `onChange` → `ManagerStore.updateArgs()` emits
`UPDATE_STORY_ARGS` (in-process, synchronous) → core `onUpdateArgs`: `ArgsStore.update()`, await
`StoryRender.rerender()` → `renderToCanvas` in a transition, `CanvasHost` commits → `STORY_ARGS_UPDATED` →
`ManagerStore` replaces `stories[id]` → only the row whose selector value changed re-renders. Until then
`useNativeControl` keeps the user's value on the native view (it reverts a change not accepted within 1 s).
If a remote is attached, `RemoteTransport` sends the event over the relay; `session.ts` saves the arg delta
to MMKV (coalesced, 300 ms).

The chrome does not re-render because only `CanvasHost` holds the story element (the story shares the
manager's React root, but an arg change sets `CanvasHost`'s state only), `ArgsPanel` subscribes only to the
visible row keys and a `modified` flag, each `ArgRow` is memoised and selects its own value, `StoryCanvas`'s
overlay selects only the canvas status, and both layouts render one
`StoryCanvas` that never remounts. A dev-only render counter (`useRenderCount`, `__STORYBOOK_NITROUI_RENDERS__()`)
checks this.

## 5. The on-device UI layer

- `<Storybook manager? controls? persist? />` merges `controls` over `nativeControls` into `ControlsContext`
  and renders `manager` (default `DefaultManager`, styled after web Storybook with its light and dark theme
  tokens and `@storybook/icons` paths drawn by `VectorIcon`). Below 600 pt or dp it renders `PhoneLayout`:
  the story full screen, web's mobile bottom bar (menu and story name, fullscreen, addons), and two
  non-modal `BottomSheet`s, navigation (the web sidebar: logo, search, tag filter, tree) and addons
  (Controls, Actions, Globals). At the medium detent the story stays visible and interactive above the
  sheet. From 600 up it renders `DesktopLayout`: sidebar, toolbar and the addon panel at the bottom or on
  the right (400 pt wide; it moves to the bottom when it and a 360 pt canvas do not fit).
- Each layout gives `StoryCanvas` the space its chrome leaves: on phones, below the status bar and above
  the bottom bar, with the sheets sliding over the story without moving it; on tablets, beside the sidebar
  and the panel and below the toolbar. The story is laid out in the manager's tree, so a custom manager
  can place `StoryCanvas` anywhere, a flex cell included.
- Stores (`Store<T>` + `useSyncExternalStore`): `ManagerStore`, `NitroView.status`,
  `actionsStore`, story globals, `modifiedStories`.
- Hooks shaped like `storybook/manager-api`: `useStorybookState`, `useArgs`, `useArgTypes`, `useGlobals`,
  `useGlobalTypes`, `useParameter`, `useCanvasStatus`, `useStorybookApi`, and more.
- `ControlRegistry`: control type → component receiving `{ name, argType, type, value, onChange, parameters }`;
  web ArgsTable rules in `ui/controls/argRows.ts` (`include`/`exclude`, `if`, `sort`, categories).
- Keyboard: the sheets dismiss it natively for their own inputs (tap or drag elsewhere, Return, dragging or
  closing the sheet), and a "Done" button in the tab bar and sidebar header calls `Keyboard.dismiss()`.
- Session in `nitro-mmkv`: `lastStoryId`, `args:<id>` deltas, `globals` delta, `ui:*` (tab, open sheet and
  detent, fullscreen, desktop sidebar and panel position, tags, tree expansion).

## 6. Globals and the environment

`deviceAnnotations` (`ui/preview/annotations.tsx`) adds default matchers, built-in `initialGlobals`
(`colorScheme`, `layoutDirection`, `contentSizeCategory`, `locale`, `backgrounds`, `viewport`) and an
outermost decorator, `EnvironmentFrame`, which renders a `PreviewContainer` filling the canvas and places the story inside it by web's `layout` parameter (`padded` by default, `centered`, `fullscreen`).
`PreviewContainer` overrides natively: iOS `overrideUserInterfaceStyle`, `semanticContentAttribute` and
`traitOverrides` (iOS 17+); Android an override `Configuration` (night mode, font scale, locale) and
`View.layoutDirection`. UIKit controls follow these; NitroUI's own `Text`/`View` colours, font sizes and
left-to-right layout do not (#895, #893, #945, #879), so stories read `usePreviewEnvironment()`. Story-level
`globals` show as locked rows.

## 7. Native modules

Each package has `nitro.json`, specs in `src/specs/*.nitro.ts` (`@iOS`/`@Android` classes extending
`View`), Swift `Hybrid*` classes, Kotlin `Hybrid*` classes with `ViewState`, a `Package.swift`, and React
wrappers built with `registerView(name, factory, setters)`. `nitrogen` generates the bindings. Self-sizing
works around nitro-ui#894: `LayoutMeasurer` (`NLSetMeasureCallback`) on iOS, `contentMeasure()` with the
public `ViewState(view, measure)` on Android. The containers are `NativePreviewContainer`,
`NativeBottomSheet` (embedded, non-modal, touch pass-through, `mediumFraction`, `panelColor`,
`dismissOnDimTap`, lifts above the keyboard, reports covered height) and `NativeVectorIcon` (SVG paths with
`CAShapeLayer` / `Path`). Both packages must be direct `dependencies` of the app to be linked.

## 8. The web remote

The web manager's `iframe.html` is a proxy page (`core/server/proxy-iframe.ts`) that forwards
`postMessage` channel frames to `ws /storybook-nitroui/relay?role=proxy&token=`. The relay
(`core/server/relay.ts`) forwards channel frames unparsed between a proxy and the device it is bound to;
control frames start with `{"nitroui":` (`core/remote/protocol.ts`). A device (`DeviceRemote`,
`?role=device`) is idle until a proxy binds: `RemoteTransport.send()` returns before serialising. On bind
the relay sends `attach` and `snapshot`; the device replays globals and the current story to the remote
only, then the proxy re-sends the manager's story, which wins. The manager's first `'*'` specifier is
resolved on the device (current or first story, answered with `STORY_SPECIFIED`). Native selections reach
the web as `SELECT_STORY`. Devices are identified by `/device/<label>` (unnamed: `<platform>-<id>`, the id kept
in MMKV); the relay looks up a display `name` on the host (`server/host-devices.ts`: simctl, devicectl,
`adb emu avd name` or `ro.boot.qemu.avd_name`, `ro.product.model`) when one connects; the proxy remembers the chosen key; both sides reconnect with backoff.

**Several devices and live video.** The proxy page's UI is a small React app (`core/preview-web/`, bundled
to `dist/preview-web.js` at `prepack`, or from source by `core/server/preview-web.ts` in the repo). A proxy
binds one device, its lead, and sends `follow` with the other device keys it shows. The relay forwards the
manager's frames to the lead and its followers, answers only from the lead, and brings each follower to the
lead's story, args and globals (`state` RPC on both, then `render` on the follower) when it starts following,
when the lead changes, when the lead moves to another story (a follower moved by the manager's frames keeps
its own edited args for that story), and after an agent's render on the lead. A sync compares first and gives
up after three renders, logging the difference once. A sync reproduces the lead's state exactly: on the same
story, the args and globals that differ, with `null` for those the follower has and the lead lacks (`null` counts
as unset); on another story, `resetArgs` and the lead's args too. An agent's call with no device goes to the lead.
`rendered` results go to every proxy that shows the device. A device viewed by a proxy is sent
`presentation { presented: true }` (unless a viewing proxy sent `device-ui { visible: true }`), and `PhoneLayout`/`DesktopLayout`
hide their chrome in place, so `StoryCanvas` is never remounted.

Video is opt-in per tile. The page remembers which device keys it streams and sends them as `stream`; the
server takes screenshots (`mirror`) only for devices some viewing proxy does not stream, and takes one at once
from the last render when a tile turns its video off. Video comes from `expo-device-hub`
(`core/server/stream/hub.ts`), spawned on the first request under `/storybook-nitroui/hub` as a child process
with its own state directory, a free port from 47400 and a preloaded watchdog (`hub-watchdog.mjs`) that stops
it when `storybook dev` is gone. `STORYBOOK_NITROUI_HUB_ARGS` appends flags to its command line; the hub's
defaults are kept (see `research/05-live-device-video.md` for the measurements). Its output, token hidden, is
kept in memory (the last 200 lines, shown if it stops on its own) and written to `hub.log` only with
`STORYBOOK_NITROUI_HUB_LOG`. Its token and its write routes
can run commands on this computer, so the proxy forwards only `HUB_PATH/<relay token>/vendor/serve-sim|serve-emu/*`:
GET and HEAD of the reads `@expo/hub-client` makes (config, events, app state, device state and streams; not
serve-sim's page, which embeds the hub's token, nor logs, captured traffic, crashes or devtools),
`POST …/serve-sim/grid/api/start` (the iOS client starts the simulator's helper), and websockets
`serve-sim/helper/…/ws` and `serve-emu/ws` (not `exec-ws`). It removes `execToken` (the hub's token) from
serve-sim's `/api` config and its `/api/events` stream, and adds the hub's token server-side. A request counts as this computer when it comes
from one of its addresses and its `Host` (and `Origin`) name `localhost` or one of them, so tunnels and
DNS-rebinding pages don't, except a tunnel that rewrites `Host` to `localhost` and sends no `Origin` or rewrites it too; set
`liveVideo: false` before sharing the server through any tunnel. A page from elsewhere is told live video is off, and the relay mirrors any device it
cannot stream to a page, whatever the page asked for (except physical iPhones, which have no screenshots). The relay resolves a `hostId` (`ios:<udid>`, `android:<serial>`) per device. In the page,
`@expo/hub-client` draws one stream per `hostId`, keyed so story changes and app reloads keep the connection,
and starts the device's capture session (the hub keeps it until it stops). Canvas mode is a CSS crop from the
render's `frame` and `window`.

## 9. MCP, the rendered signal and screenshots

After `STORY_RENDERED` and two frames, the device emits `storybook-nitroui/story-rendered-natively`
with `{ storyId, status, errors, warnings?, durationMs, frame, window, canvasVisible }`. RPCs over the relay:
`render`, `state`, `actions`. The framework preset's `services` registers the `nitroui` toolset
(`list-devices`, `wait-for-device`, `list-stories`, `select-story`, `set-args`, `set-globals`,
`set-device-ui`, `get-state`, `screenshot`, `get-actions`, `run-tests`) where core registers `stories` and `docs`. `/storybook-nitroui/mcp` (tmcp,
streamable HTTP) serves it plus core's `docs` toolset. Core's `storybook tools nitroui ...` loads the project
in its own process and attaches to the running Storybook, but runs toolset methods in that process, so
`server/device-api.ts` sends their device calls to `/storybook-nitroui/api` when the relay is not in-process.
`GET /storybook-nitroui/api` lists the routes; request errors are `RequestError`s (`server/requests.ts`) with
their HTTP status (an RPC to a device that is gone is a 503, one it doesn't answer a 504), bodies are capped at
1 MB (413), and state changes (`/render`, `/device-ui`, `/test`, clearing actions) take a POST.
`set-device-ui` (`POST /device-ui`) sets a per-device-key override in the relay that wins over the previews'
**Device UI** when it computes `presentation` (`true` also sends `showUi`, so the default layouts leave a saved
fullscreen and hide their Fullscreen button), then, when the device shows a story, renders once so the result has
the new layout; with no story it returns no render result. A person's **Device UI** toggle in a preview showing the
device (its `device-ui` carries `changed`) clears the override and updates `presentation`, without a render. Renders from the API, MCP,
the tools and the test runner go through a per-device queue (`server/render-queue.ts`): one at a time, in
order, so an RPC's timeout starts with its own render; a screenshot or a test story holds the queue from its
render to its capture (the `adb`/`simctl` calls have timeouts). The manager's frames and follower syncs reach
the device outside the queue. Screenshots use `simctl`/`adb`
cropped to the reported frame; the MCP screenshot's image is area-averaged down to points (dp), and the
file it saves keeps the device pixels. `/storybook-nitroui/api/info` returns `version`, `root`, `pid`,
`storybookPort`, `devServerPort`, `devServerHost`, `listenHost` and the connected devices.

### Open services (opt-in)

With `framework.options.openServices: true` the device is also a generic headless runtime of `storybook dev`
(storybook-addon-headless). The preset's `services` and `experimental_devServer` run the add-on's preset (its
`headless/runtimes` router, `runtime` toolset and `/headless/mcp` endpoint) and register a `nitro-storybook`
launcher (`server/headless-launcher.ts`) for `runtime launch --platform ios|android`: it runs `nitro-storybook
<platform> --url <this Storybook>` and returns the runtime id it expects. The builder makes
`virtual:storybook-nitroui/open-services` export `startOpenServices` (otherwise `undefined`, so the add-on stays
out of the bundle). On device, `remote/openServices.ts` joins `/storybook-server-channel?page=preview` on the
relay's port through the add-on's reconnecting transport over a `nitro-networking` socket. Before every attempt
it reads the channel token from `GET /storybook-nitroui/api/server-channel`, because each `storybook dev` has a
new one; after a reconnect it announces again, and after a hot reload that changes the index it re-announces
the story ids. It registers `headless/runtime:<device key>` through `connectRuntime`. Open services bind a
service to whichever channel is installed when it registers, so the server channel is installed only around
that call; the preview, hooks and addons keep the in-process channel, and only service traffic crosses the
socket. Its handlers drive the `ManagerStore`, as the relay's `render` does. A restart of `storybook dev` also
restarts the Bun dev server, and NitroUI's dev client then reloads the JS, so the device rejoins as on a cold
start. The relay, the `nitroui` toolset and the HTTP API are unchanged.

## 10. Test runner

`runDeviceTests()` renders each selected story (tag `test` by default) with reset args and a remount,
fails on errors or a screenshot mismatch (pixelmatch 0.1, 0.1% of pixels), and writes results into the
`storybook-nitroui/device-test` status store and the `storybook-nitroui/device-tests` test provider. Entry
points: `nitro-storybook test` (this project's running Storybook by default; NDJSON from `/api/test`, JUnit,
`--start`, `--launch`), the
`nitroui-run-tests` MCP tool and the Testing widget's Run button.

## 11. Production

`storybook build` writes `storybook-static/nitroui/storybook.{ios,android}.js` (Rolldown IIFE, minified,
`__DEV__` false, no HMR, no remote). Both bundles, like the dev server's, run the plugins in `app.json`
`bundler.plugins` before NitroUI's and resolve the `nitro-ui` export condition, as `nitro-ui start` and
`nitro-ui bundle` do. `nitro-storybook serve` serves them on 8083 to the same Debug
launcher. Release builds never contain Storybook's JS because only `.storybook/index.tsx` imports it; the
native view packages are still linked.

The packages publish their TypeScript sources, which NitroUI's bundler and Storybook's Node side load (the
`default` export condition), and declaration files under `types/` for the entries apps type-check against
(the `types` condition: `storybook-nitroui`'s `.`, `./device` and `./entry-preview`, and the controls' and
containers' `.` and `./demo`). The workspace reads the sources through the `storybook-nitroui-source`
condition instead.

## 12. Performance

Lazy, 500 story files: 2095 to 2342 ms process start to first story, 1 of 503 files evaluated; eager:
2449 to 2564 ms; static build: 1822 to 2044 ms. Bundles: 4.36 MB dev lazy, 1.83 MB static. See
[perf.md](perf.md).

## 13. Workarounds

Re-implemented dev server, copied `refreshPlugin`, path-loaded `optimizeNitroReexports`, Hermes shims and
bounded console, measure callbacks for self-sizing, an own non-modal sheet, native keyboard dismissal in the
sheets, per-scheme chrome colours, quote straightening, fixed-height tree rows, `simctl`/`adb` screenshots,
internal Storybook services, a separate MCP endpoint, the story tree's cold first `List` bind warning logged
as info (`ui/sidebar/coldListBind.ts`).

## 14. Known issues and limitations

- No play functions or interaction tests: NitroUI cannot query views or simulate input. `PreviewNitro` turns
  core's `autoplay` off, so a story with a `play` function renders without it and reports a warning.
- No docs pages on device; docs stay available in the web UI and the MCP `docs` tools.
- NitroUI's own `Text` and `View` ignore per-subtree colour scheme, text size and RTL; stories adapt with
  `usePreviewEnvironment()`. Locale has no per-view mechanism.
- Screenshots (MCP, tests, mirror) need a simulator, an emulator or an Android device on `adb`; physical
  iPhones and iPads are not supported. Anything drawn over the canvas is included.
- Live video needs an Apple Silicon Mac, `expo-device-hub`, and `ffmpeg` with libx264 for Android. Physical
  iPhones get neither video nor screenshots; Android phones on USB stream through the hub's scrcpy mode (checked on a
  Pixel 7). Only a browser on this computer gets video; off `localhost` and HTTPS it is MJPEG.
- No deep links to a story: NitroUI has no incoming URL API.
- The native packages (and `nitro-mmkv`) are linked into Release binaries, because NitroUI links only direct
  `dependencies`. The JS stays out.
- The web Testing widget's Run button never compares screenshots; baselines are compared from the CLI or MCP.
- `storybook build` writes only device bundles, so a static web Storybook has no working preview.
- DOM tools (measure, outline, highlight) have no equivalent.

## How to run it

```sh
bun install                                       # at the repository root
cd apps/example && bun run storybook:ios          # or storybook:android, or bunx nitro-storybook ios
bunx nitro-storybook test
bun run build-storybook && bun run storybook:serve
```

Without the launcher: `bun run storybook`, then start the Debug app with
`-NitroUIDevServerURL http://localhost:8082/device/<UDID or serial>` (Android: `--es NitroUIDevServerURL ...`
and `adb reverse` for 8082 and 6006).

MCP: add `http://localhost:6006/storybook-nitroui/mcp` to your MCP client as a streamable HTTP server.
