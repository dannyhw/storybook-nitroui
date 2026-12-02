# storybook-nitroui architecture

A concise version of [docs/architecture/index.html](architecture/index.html), which has the diagrams
(overall architecture, startup sequence, arg edit sequence, the two React roots, relay topology) and more
detail. Written from the code at commit `5909e38` (2026-12-02); `storybook@11.0.1`, NitroUI `0.3.0`.
`core/` below means `packages/storybook-nitroui/src/`.

## 1. The big picture

| Where | What runs | Key files |
| --- | --- | --- |
| Node, `storybook dev` on 6006 | Storybook CLI and presets, `StoryIndexGenerator`, `core/docgen`, the builder, the relay, the proxy `iframe.html`, `/storybook-nitroui/api/*`, MCP, the device test runner and Storybook's status and test-provider stores | `core/preset.ts`, `core/builder/*`, `core/server/*`, `core/mcp/*`, `core/test-runner/*` |
| Bun on 8082 | A Rolldown dev engine per platform that bundles `.storybook/index.tsx` and speaks NitroUI's launcher protocol (`/client.js`, `/app.js`, `/hmr`, `/symbolicate`, `/assets`) | `core/server/dev-server.ts`, `core/server/plugins.ts` |
| Device, one Hermes VM | Core's DOM-free `PreviewWithSelection`, an in-process `Channel`, a native manager root and a separate story root | `core/device/*`, `core/renderer/*`, `core/remote/device.ts` |
| Native views | Nitro view modules: controls, a non-modal sheet, the preview container | `packages/storybook-nitroui-controls`, `packages/storybook-nitroui-containers` |
| Browser (optional) | Stock web manager; its preview iframe is a proxy page that forwards the channel to the device | `core/server/proxy-iframe.ts`, `core/manager/manager.tsx` |

Rule of thumb: reuse Storybook core everywhere, replace only the DOM (renderer, builder, manager, widgets).

## 2. `storybook dev`, start to first story

1. **Preset** (`core/preset.ts`): `core.builder` = `builder/index.ts`, `core.renderer` = `renderer-preset.ts`
   (the Node half of `@storybook/react/preset`: docgen provider, manifests, CSF enrichment),
   `features.docgenServer: true`, DOM tools off, `previewAnnotations` = `renderer/entry-preview.ts` only,
   `managerEntries` adds the Testing widget. `FrameworkOptions`: `entry`, `port` (8082), `initialStoryId`,
   `lazyStories` (true), `reactCompiler`.
2. **Index and docgen** (`builder/index.ts`): `presets.apply('storyIndexGenerator')`, `getIndex()`, and
   `getService('core/docgen', { internal: true }).queries.docgen.loaded({ id })` per component id.
   `onInvalidated()` regenerates.
3. **Builder** `start()`: `startRemote()` (relay, proxy page, API, MCP, test provider), `generate()`, then
   `spawn bun dev-server.ts --root --entry --app-entry --generated --react-compiler --port`.
4. **Virtual modules** (`builder/codegen.ts`, `writeGenerated()` writes only on change) under
   `.nitro/storybook/`, resolved by the `storybookVirtualModules` Rolldown plugin:
   `index` (`JSON.parse` string literal), `importers` (`{ path: () => require(abs) }`), `argtypes`,
   `project-annotations` (renderer entry plus `preview.tsx`; `@storybook/addon-*` filtered out) and
   `config` (`initialStoryId`, `features`, `frameworkOptions`, `remote: { port, token }`). Each but `config`
   self-accepts HMR and calls `globalThis.__STORYBOOK_NITROUI_HOT__`.
5. **Launch**: the Debug app with `-NitroUIDevServerURL http://localhost:8082[/device/<UDID or serial>]`
   (Android: `--es NitroUIDevServerURL ...` and `adb reverse` for 8082 and 6006). The launcher evaluates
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
   remount count wraps the story; `CanvasRoot.render(element, { transition: !forceRemount })`. `CanvasRoot`
   is a separate NitroUI root created by `renderRoot(<CanvasHost/>, canvasController(controller, view))`,
   where the controller is a `Proxy` whose `view` is the canvas view from `StoryCanvas`. `Committed`
   resolves after the commit, and core emits `STORY_RENDERED`.

## 3. An arg edit's journey

Native switch callback (`useNativeControl`) → `ArgRow` `onChange` → `ManagerStore.updateArgs()` emits
`UPDATE_STORY_ARGS` (in-process, synchronous) → core `onUpdateArgs`: `ArgsStore.update()`, await
`StoryRender.rerender()` → `renderToCanvas` in a transition, story root commits → `STORY_ARGS_UPDATED` →
`ManagerStore` replaces `stories[id]` → only the row whose selector value changed re-renders. Until then
`useNativeControl` keeps the user's value on the native view (it reverts a change not accepted within 1 s).
If a remote is attached, `RemoteTransport` sends the event over the relay; `session.ts` saves the arg delta
to MMKV (coalesced, 300 ms).

The chrome does not re-render because the story is a separate React root, `ArgsPanel` subscribes only to the
visible row keys and a `modified` flag, each `ArgRow` is memoised and selects its own value, `StoryCanvas`
selects only the canvas status, and the story route has a constant id. A dev-only render counter
(`useRenderCount`, `__STORYBOOK_NITROUI_RENDERS__()`) checks this.

## 4. The on-device UI layer

The phone UI is being redesigned around native bottom sheets over a full-screen preview, with web
Storybook styling and icons; the architecture below stays.

- `<Storybook manager? controls? persist? />` merges `controls` over `nativeControls` into `ControlsContext`
  and renders `manager` (default `DefaultManager`: web's desktop layout on tablets, a full-screen story with web's mobile
  bottom bar and two non-modal `BottomSheet`s on phones).
- Stores (`Store<T>` + `useSyncExternalStore`): `ManagerStore`, `NitroView.status`, `canvasInsets`,
  `actionsStore`, story globals, `modifiedStories`.
- Hooks shaped like `storybook/manager-api`: `useStorybookState`, `useArgs`, `useArgTypes`, `useGlobals`,
  `useGlobalTypes`, `useParameter`, `useCanvasStatus`, `useStorybookApi`, and more.
- `ControlRegistry`: control type → component receiving `{ name, argType, type, value, onChange, parameters }`;
  web ArgsTable rules in `ui/controls/argRows.ts` (`include`/`exclude`, `if`, `sort`, categories).
- Session in `nitro-mmkv`: `lastStoryId`, `args:<id>` deltas, `globals` delta, `ui:*`.

## 5. Globals and the environment

`deviceAnnotations` (`ui/preview/annotations.tsx`) adds default matchers, built-in `initialGlobals`
(`colorScheme`, `layoutDirection`, `contentSizeCategory`, `locale`, `backgrounds`, `viewport`) and an
outermost decorator, `EnvironmentFrame`, which renders a `PreviewContainer` at the current `canvasInsets`.
`PreviewContainer` overrides natively: iOS `overrideUserInterfaceStyle`, `semanticContentAttribute` and
`traitOverrides` (iOS 17+); Android an override `Configuration` (night mode, font scale, locale) and
`View.layoutDirection`. UIKit controls follow these; NitroUI's own `Text`/`View` colours, font sizes and
left-to-right layout do not (#895, #893, #945, #879), so stories read `usePreviewEnvironment()`. Story-level
`globals` show as locked rows.

## 6. Native modules

Each package has `nitro.json`, specs in `src/specs/*.nitro.ts` (`@iOS`/`@Android` classes extending
`View`), Swift `Hybrid*` classes, Kotlin `Hybrid*` classes with `ViewState`, a `Package.swift`, and React
wrappers built with `registerView(name, factory, setters)`. `nitrogen` generates the bindings. Self-sizing
works around nitro-ui#894: `LayoutMeasurer` (`NLSetMeasureCallback`) on iOS, `contentMeasure()` with the
public `ViewState(view, measure)` on Android. The containers are `NativePreviewContainer` and
`NativeBottomSheet` (embedded, non-modal, touch pass-through, reports covered height). Both packages must be
direct `dependencies` of the app to be linked.

## 7. The web remote

The web manager's `iframe.html` is a proxy page (`core/server/proxy-iframe.ts`) that forwards
`postMessage` channel frames to `ws /storybook-nitroui/relay?role=proxy&token=`. The relay
(`core/server/relay.ts`) forwards channel frames unparsed between a proxy and the device it is bound to;
control frames start with `{"nitroui":` (`core/remote/protocol.ts`). A device (`DeviceRemote`,
`?role=device`) is idle until a proxy binds: `RemoteTransport.send()` returns before serialising. On bind
the relay sends `attach` and `snapshot`; the device replays globals and the current story to the remote
only, then the proxy re-sends the manager's story, which wins. Native selections reach the web as
`SELECT_STORY`. Devices are named by `/device/<label>` (unnamed: `<platform>-<id>`, the id kept in MMKV);
the proxy remembers the chosen key; both sides reconnect with backoff.

## 8. MCP, the rendered signal and screenshots

After `STORY_RENDERED` and two frames, the device emits `storybook-nitroui/story-rendered-natively`
with `{ storyId, status, errors, durationMs, frame, window, canvasVisible }`. RPCs over the relay:
`render`, `state`, `actions`. `/storybook-nitroui/mcp` (tmcp, streamable HTTP) serves the `nitroui`
toolset (`list-devices`, `list-stories`, `select-story`, `set-args`, `set-globals`, `get-state`,
`screenshot`, `get-actions`, `run-tests`) plus core's `docs` toolset. Screenshots use `simctl`/`adb`
cropped to the reported frame: simulators and emulators only.

## 9. Test runner

`runDeviceTests()` renders each selected story (tag `test` by default) with reset args and a remount,
fails on errors or a screenshot mismatch (pixelmatch 0.1, 0.1% of pixels), and writes results into the
`storybook-nitroui/device-test` status store and the `storybook-nitroui/device-tests` test provider. Entry
points: `storybook-nitroui test` (NDJSON from `/api/test`, JUnit, `--start`, `--launch`), the
`nitroui-run-tests` MCP tool and the Testing widget's Run button. No play functions.

## 10. Production

`storybook build` writes `storybook-static/nitroui/storybook.{ios,android}.js` (Rolldown IIFE, minified,
`__DEV__` false, no HMR, no remote). `storybook-nitroui serve` serves them on 8083 to the same Debug
launcher. Release builds never contain Storybook's JS because only `.storybook/index.tsx` imports it; the
native view packages are still linked.

## 11. Performance

Lazy, 500 story files: 2095 to 2342 ms process start to first story, 1 of 503 files evaluated; eager:
2449 to 2564 ms; static build: 1822 to 2044 ms. Bundles: 4.36 MB dev lazy, 1.83 MB static. See
[perf.md](perf.md).

## 12. Workarounds and gaps

Workarounds: re-implemented dev server, copied `refreshPlugin`, path-loaded `optimizeNitroReexports`, a
`Proxy` view controller for the story root, `canvasInsets` for layout, Hermes shims and bounded console,
measure callbacks for self-sizing, an own non-modal sheet, per-scheme chrome colours, quote straightening,
search above the tree, `simctl`/`adb` screenshots, internal Storybook services, a separate MCP endpoint,
the story tree's cold first `List` bind warning logged as info (`ui/sidebar/coldListBind.ts`).
Not possible yet: play functions, docs on device, per-subtree scheme/Dynamic Type/RTL for NitroUI views,
physical-device screenshots, deep links.

Review notes (details in the HTML page): `parameters.nitroui.layout` is never read; native packages ship in
Release binaries; the web Run button never compares screenshots; argTypes HMR does not update the open
story. Fixed after device checks: native controls snapping back before `STORY_ARGS_UPDATED` (they now keep
the user's value until the owner answers, or revert after 1 s), timer wrappers staying installed after the
first render RPC (now scoped to the RPC, and they rethrow), unnamed devices sharing the key `ios:ios` (now
`<platform>-<id>` with an id kept in MMKV). Worked around: the dev "1 Warning" toast was NitroUI's `List`
slow-bind warning for the story tree's cold first bind; that one warning is logged as info.

## How to run it

```sh
bun install && cd apps/example && bun run ios
bun run storybook
xcrun simctl launch booted com.example.example -NitroUIDevServerURL http://localhost:8082/device/<UDID>
bunx storybook-nitroui test --url http://localhost:6006
bun run build-storybook && bun run storybook:serve
```
