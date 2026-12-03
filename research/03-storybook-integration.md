# 03 — Integrating a new platform with Storybook core

Sources:
- [`storybookjs/storybook`](https://github.com/storybookjs/storybook) `main` at `28348e96f3` (2026-12-02, version
  `11.1.0-alpha.0`). Report 01 used `d1e06df5ce`, an earlier commit
  from the same day. Paths below are relative to `code/`. `core/src/**` ships as the `storybook`
  package.
- [`margelo/nitro-ui`](https://github.com/margelo/nitro-ui) at `0cfda909` (cited as `nitro:`).

Report 01 already covers args, argTypes, controls, channel events, the DOM-free parts of
`preview-api`, and the `PreviewWithSelection` subclass recipe. This report does not repeat them.
"(guess)" marks claims I did not verify in code.

---

## 0. Summary

- **The integration seams are cleaner than the RN precedent suggests.** A *framework* is a preset
  package that names a *builder* and a *renderer* (`frameworks/react-vite/src/preset.ts:10-13`).
  `storybook dev`, `build` and `index` accept any framework package that exports `/preset`
  (`core/src/common/utils/validate-config.ts:17-48`). That lets us keep the Node side of Storybook
  (indexer, docgen server, manifests, MCP, status store, refs) and replace only:
  - the builder, which wraps the NitroUI bundler;
  - the device runtime, which is `preview-api` plus our renderer.
- **`@storybook/react` is mostly portable.** About 90% of its *runtime* is renderer-agnostic React.
  The only react-dom contact is `react-dom-client.tsx`, which is `createRoot`, `render` and
  `unmount`. Its *Node* half (docgen providers, component manifests) works unchanged for NitroUI
  components, because they are React and TypeScript.
- **The index and docgen can both be computed in Node and shipped as data:**
  - `buildIndex()` (`core/src/core-server/build-index.ts:12`) and the `storyIndexGenerator` preset
    produce the index;
  - the docgen server (`features.docgenServer`) already emits per-component `argTypes` JSON.
  The device needs neither a parser nor docgen.
- **The dev server's WebSocket does not relay manager↔preview traffic.** The web manager reaches
  its preview by `postMessage` into an iframe. A remote device preview therefore needs either:
  - a *proxy `iframe.html`* that bridges `postMessage` to a WebSocket connected to the device, or
  - our own relay server, as RN does.
- **Recommendation: hybrid.** Use a native on-device manager plus a Node-side framework, and add
  the web manager as an optional remote, both over one event protocol. See §3c and §7.

---

## 1. Renderer vs framework vs builder

### 1.1 Roles (as wired today)

| Role | What it is | Where it plugs in |
| --- | --- | --- |
| **Framework** | Package with `/preset`. Sets `core.builder` and `core.renderer`, plus builder config hooks (`viteFinal`, `webpack`). | `main.ts` `framework`. Loaded in `loadStorybook` (`core/src/core-server/load.ts:62-67`). |
| **Builder** | Node module implementing `Builder` (`core/src/types/modules/core-common.ts:335-367`). Bundles the *preview*. The manager is always built by core's `builder-manager` (`core-server/utils/get-builders.ts:12-14`). | `presets.apply('core').builder` → `getPreviewBuilder` (`get-builders.ts:16-25`). An optional `<builder>/preset.js` is loaded too (`load.ts:91-104`). |
| **Renderer** | Preset (Node: `previewAnnotations`, docgen providers, manifests) plus browser entry modules (`renderToCanvas`, `render`, `mount`, decorators, `argTypesEnhancers`, parameters). | `core.renderer` is loaded as a core preset (`load.ts:110-115`). Its `previewAnnotations` (`renderers/react/src/preset.ts` `previewAnnotations`) are composed into the preview by the builder. |

`react-native-web-vite` is a good minimal example: `core = {builder: builder-vite, renderer:
@storybook/react/preset}` (`frameworks/react-native-web-vite/src/preset.ts:51-53`). Only a few
renderer names are rejected as framework names (`validate-config.ts:13-15`). Any other package with
`/preset` is accepted (`:39-47`), so `storybook-nitroui` can be a framework without upstream changes.

### 1.2 The renderer contract (types)

- `Renderer` (`core/src/csf/story.ts:198-218`) has `component`, `storyResult`, `canvasElement:
  any`, `mount(): Promise<Canvas>`, `T`, `args` and `csf4`.
  - `ReactRenderer` extends `WebRenderer` (`renderers/react/src/types.ts:8-12`), which fixes
    `canvasElement: HTMLElement` (`core/src/types/modules/story.ts:28-30`).
  - **We must define `NitroRenderer extends Renderer`, not reuse `ReactRenderer`.** `canvasElement`
    becomes our root handle, e.g. a native container view or a React root id.
- `RenderToCanvas` is `(RenderContext, canvasElement) => void | teardown`
  (`types/modules/story.ts:37-41`). `RenderContext` provides `showMain/showError/showException`,
  `forceRemount`, `storyContext` and `unboundStoryFn` (`:138+`).
- `ProjectAnnotations.renderToCanvas` and `testingLibraryRender` (`story.ts:43-48`).
- `Canvas` is `interface Canvas extends BoundFunctions<typeof queries>` from testing-library
  (`csf/story.ts:268`). It is an interface, so we can declaration-merge our own query methods into
  it, but we cannot remove the DOM ones from the type.

What a renderer supplies at runtime (all via project annotations):

| Export | React source | Purpose |
| --- | --- | --- |
| `render` | `render.tsx` (11 lines) | Default story fn `<Component {...args}/>`. |
| `renderToCanvas` | `renderToCanvas.tsx` | Mounts or updates the decorated story into `canvasElement`. Error boundary, remount keys, act queue. |
| `mount` | `mount.ts` | `context.renderToCanvas()` then return `context.canvas`. |
| `applyDecorators` | `applyDecorators.ts` | `defaultDecorateStory` + `React.createElement`. |
| `decorators` | `entry-preview.tsx:20-46` | RSC Suspense wrapper, and a `test-fn` feature-flag guard. |
| `beforeAll` | `entry-preview.tsx:52-95` | Configures `storybook/test` (`asyncWrapper`, `eventWrapper`) with React `act`. |
| `parameters.renderer` | `entry-preview.tsx:48-50` | `'react'`. |
| `argTypesEnhancers` + `parameters.docs.extractArgTypes` | `entry-preview-argtypes.ts` | `enhanceArgTypes` (docs-tools) reads `component.__docgenInfo` (legacy builder docgen). |
| docs decorators | `entry-preview-docs.ts` | `jsxDecorator` source snippets. Not needed on device. |
| CSF factories | `preview.tsx` `__definePreview` | Wraps `definePreview` from `storybook/internal/csf` with the three entry modules. |
| portable stories | `portable-stories.tsx` | `setProjectAnnotations` / `composeStory(ies)` pre-bound to the React annotations. |

### 1.3 How much of `@storybook/react` is react-dom-free (file by file)

| File | react-dom? | Reuse on NitroUI |
| --- | --- | --- |
| `render.tsx`, `mount.ts`, `applyDecorators.ts` | No | Copy as-is (≈40 lines). |
| `renderToCanvas.tsx` | Indirect: `await import('./react-dom-client.tsx')` (`:72`) | Copy. Swap `renderElement/unmountElement`. `ErrorBoundary`, the `remountCounts` keyed remount (`:52,84-91`) and the act queue are renderer-neutral. |
| `react-dom-client.tsx` | **Yes**: `ReactDOM.createRoot` (`:53`) | **Replace.** `WithCallback` (commit detection via `useLayoutEffect`, `:18-33`) works on any reconciler. Only `createRoot/render/unmount` change. NitroUI has `renderRoot(element, rootViewController)` (`nitro:packages/nitro-ui-renderer/src/renderRoot.ts:9`) on `react-reconciler`'s `createContainer`. |
| `act-compat.ts` | Fallback `import('react-dom/test-utils')` when `React.act` is missing (`:107-111`) | Copy. React 19 (NitroUI pins `react@19.3.0`) has `React.act`, but the dynamic import still has to resolve at bundle time, so alias it to a stub. Whether `act` drives a custom reconciler correctly is unverified (guess: yes for React 19 reconcilers that read `IS_REACT_ACT_ENVIRONMENT`). |
| `entry-preview.tsx` | No, but imports `storybook/test` (→ `@testing-library/dom`, `user-event`, `chai`) | Rewrite. Keep the decorators. Configure `storybook/test` only if we keep it on device. |
| `entry-preview-argtypes.ts`, `extractArgTypes.ts`, `extractProps.ts`, `docs/propTypes/*`, `docs/typeScript/*`, `docs/lib/*` | No | Usable as-is but **not needed** if we use server docgen (§5). |
| `docs/jsxDecorator.tsx` | No (`react-element-to-jsx-string`) | Skip on device. Snippets come from the server (`experimental_enrichCsf`, story-docs service). |
| `portable-stories.tsx` | Through `entry-preview` → `renderToCanvas` | Copy the pattern. Point `INTERNAL_DEFAULT_PROJECT_ANNOTATIONS` (`:58-75`) at our entry modules. |
| `preview.tsx` (CSF factories) | No | Copy the pattern. Swap in our annotation modules. |
| `public-types.ts` (`Meta`, `StoryObj`, `StoryFn`, `Decorator`…) | Types only, hardcoded to `ReactRenderer` | Re-declare against `NitroRenderer` (≈200 lines, mechanical). |
| **Node:** `preset.ts`, `docgen/*`, `componentManifest/*`, `enrichCsf.ts`, `builder-docgen.ts` | No | **Reuse as-is by re-exporting from our renderer preset** (§5). Do *not* inherit its `previewAnnotations` (`preset.ts` adds `@storybook/react/entry-preview*`, which pulls react-dom) or its `viteFinal/webpack` react-dom aliasing. |

**The "just swap react-dom" shortcut works in principle.** Alias `react-dom/client` to a shim whose
`createRoot(handle)` returns `{render, unmount}` over NitroUI, and `react-dom/test-utils` to a stub.
`@storybook/react/entry-preview` would then run unchanged. It's brittle:
- it depends on react-dom's API surface, which `renderToCanvas` might start using more of;
- `canvasElement` stays typed as `HTMLElement`;
- it drags `storybook/test` into the bundle.

**Recommendation:** depend on `@storybook/react` only for the Node preset re-exports and types
helpers. Vendor the ≈250 runtime lines into `@storybook-nitroui/renderer`, with a contract test
that diffs against upstream on each Storybook bump.

### 1.4 Canvas model on NitroUI (design choice)

- **Separate React root per canvas.** Analogous to the iframe: `canvasElement` = a native
  container view handed to a second reconciler container. This gives:
  - isolation from the manager UI's React tree (state, context, errors);
  - faithful `forceRemount`;
  - a 1:1 port of `renderToCanvas`.

  Needs: NitroUI support for several roots in one runtime. Unverified: `renderRoot` creates a
  renderer per root view (`renderRoot.ts:16`), which suggests it works (guess).
- **Context push into the manager's tree** (RN's approach, `view._setStory(ctx.storyContext)`,
  covered in 01). Simpler, but the story shares React context and error boundaries with the manager.

Prefer separate roots. Keep a context-push fallback.

---

## 2. Story indexing, `importFn`, and the builder API

### 2.1 How `index.json` is built

- **Generator:** `StoryIndexGenerator` (`core/src/core-server/utils/StoryIndexGenerator.ts`, 943
  lines).
  - **Glob:** `findMatchingFiles` (`:182`) over the normalized `stories` specifiers.
  - **Per file** (`extractStories`, `:375-460`):
    - pick the first indexer whose `test` regex matches (`:392`);
    - call `createIndex(absPath, {makeTitle})`;
    - map each `IndexInput` to an entry `{type:'story', subtype, id, name, title, importPath,
      componentPath, tags, exportName, extra}`;
    - `id = toId(metaId ?? title, storyNameFromExport(exportName))`;
    - `tags = combineTags(...projectTags, ...input.tags)`;
    - `componentPath` is resolved through tsconfig paths (`:403-412`).
  - **Then:** duplicate resolution (`chooseDuplicate`, `:630`) and sort (`sortStories` →
    `sortStoriesV7` with `storySort`, `:707-719`).
  - **Watching:** `invalidate(importPath, removed)` / `onInvalidated` (`:853-893`).
- **Default indexer:** `csfIndexer` (`core-server/presets/common-preset.ts:265-275`) runs
  `loadCsf(code,{fileName,makeTitle}).parse().indexInputs`.
  - `experimental_indexers` preset = `[csfIndexer, ...existing]` (`:277-278`).
  - Contract: `Indexer = {test: RegExp, createIndex(fileName, {makeTitle}) =>
    Promise<IndexInput[]>}` (`core/src/types/modules/indexer.ts:56-65,115-172`).
- **`csf-tools`** now parses with **OXC** (`oxc-parser` native binding;
  `core/src/csf-tools/README.md:5`, `estree/*`). It is Node-only, so it cannot run on device. It
  doesn't need to.
- **Who builds the index:**
  - Dev: the `storyIndexGenerator` preset is a singleton (`common-preset.ts:553-…`). It is served
    by `registerIndexJsonRoute`, which debounces `STORY_INDEX_INVALIDATED` on file and config
    changes (`core-server/utils/index-json.ts:41-55`).
  - Static build: `writeIndexJson` (`core-server/build-static.ts:178-180`).
  - Headless: `storybook index -o file.json` (`core/src/bin/core.ts:134-157`) →
    `buildIndexStandalone` (`build-index.ts:43-47`).
  - In-process: `buildIndex(options)` and `StoryIndexGenerator`, both exported from
    `storybook/internal/core-server` (`core-server/index.ts:5-11`). `experimental_loadStorybook`
    gives a full preset environment without a dev server (`index.ts:14`, `load.ts:26-136`).

**Yes, we can precompute the index in Node and ship it to the device.** Two ways:

1. **Build/dev time, inside our builder:**
   - `await (await presets.apply('storyIndexGenerator')).getIndex()`;
   - emit a virtual module `export const index = {...}; export const importFn = …`;
   - subscribe to `onInvalidated` to regenerate.

   builder-vite does exactly this (`builders/builder-vite/src/plugins/code-generator-plugin.ts:29-36,87-88`).
2. **Standalone:** `storybook index -o` for CI or prebuilt apps.

The device's `Preview` subclass overrides `getStoryIndexFromServer()` (`Preview.tsx:203`) to return
the bundled index, instead of RN's runtime index built with `require.context`.

Gains over the RN runtime index:
- exact parity with web ids, titles, tags, `subtype:'test'` entries (CSF4 `.test()`), `componentPath`
  and sort;
- no evaluation of every story module at startup;
- custom indexers work, e.g. a future `*.nitro.mdx` or YAML stories.

### 2.2 How the preview imports stories lazily

- `StoryStore` holds `importFn: (path) => Promise<ModuleExports>` (`preview-api/modules/store/StoryStore.ts:98`).
  `loadCSFFileByStoryId` looks up `entry.importPath` and calls `importFn(importPath)` (`:164-166`),
  caching CSF files (`:87,131-152`).
- builder-vite's `importFn` (`builders/builder-vite/src/codegen-importfn-script.ts:16-46`) is just:
  ```js
  const importers = { './src/Button.stories.tsx': () => import('/abs/src/Button.stories.tsx'), … };
  export async function importFn(path) { return await importers[path](); }
  ```
  Keys are index `importPath`s (cwd-relative, `./`-prefixed). `virtual:` paths pass through.
- **HMR hooks on the preview:**
  - `onStoriesChanged({importFn, storyIndex})` (`Preview.tsx:297`);
  - `onStoryIndexChanged()` (`:270`, refetches via `getStoryIndexFromServer`);
  - `onGetProjectAnnotationsChanged({getProjectAnnotations})` (`:250`).

  builder-vite wires them in `codegen-modern-iframe-script.ts:28-41` and
  `codegen-project-annotations.ts:66-76,92-101`.
- **On NitroUI:**
  - Hermes has no code-splitting, so `importers[path]` can be synchronous `require`s wrapped in
    `Promise.resolve` (guess: NitroUI bundles one script). Lazy evaluation still saves startup
    time, because modules run only on first select.
  - The NitroUI bundler is **rolldown 1.3.4 + Vite 8.4**, served by **Bun**, with HMR via
    `react-refresh` (`nitro:packages/bundler/package.json`, `src/dev.ts:1-3,68`). The plugin list
    accepts rolldown plugins, so a `resolveId/load` virtual module is the natural injection point
    (guess: user plugins can be appended to that list; check `config.ts`).

### 2.3 What builder-vite generates (the template for our builder)

| Virtual module | Generator | Content |
| --- | --- | --- |
| `virtual:/@storybook/builder-vite/storybook-stories.js` | `codegen-importfn-script.ts` | `importFn` over the index. |
| project annotations (`plugins/storybook-project-annotations-plugin.ts` `VIRTUAL_ID`) | `codegen-project-annotations.ts:12-106` | Imports every `previewAnnotations` entry (renderer, addons, core) plus `.storybook/preview`, then `getProjectAnnotations = () => composeConfigs([...])`. With a CSF4 preview, `preview.default.composed` (`:59-77`). |
| `virtual:/@storybook/builder-vite/setup-addons.js` | `codegen-set-addon-channel.ts` | `createBrowserChannel({page:'preview'})`, then `addons.setChannel`. **Replace** with our channel (in-memory, WS, or both). |
| `vite-app.js` | `codegen-modern-iframe-script.ts:50-66` | `setup()` from `storybook/internal/preview/runtime`, then `new PreviewWeb(importFn, getProjectAnnotations)`. **Replace** with our `PreviewNitro`. Note `preview/runtime.ts` touches `document.body` and `location` (`:10-15,49-52`); skip it or guard it. |

### 2.4 The Builder interface for a non-Vite/Webpack builder

`Builder<Config, Stats>` (`core-common.ts:335-367`; the file is marked "internal WIP types", `:43`):
- `getConfig(options)`.
- `start({options, startTime, router, server, channel})`:
  - receives core's Polka `router` and HTTP `server`;
  - returns `{bail, totalTime, stats?}`;
  - called from `core-server/dev-server.ts:136-150` after the manager builder.
- `build({options, startTime})`: called from `build-static.ts:190-208`, *in parallel with* the
  core writing `index.json`, open-service snapshots (incl. docgen) and `manifests/`
  (`:157-180`).
- `bail()`.
- `corePresets?` / `overridePresets?`.
- `changeDetectionAdapter?(options?)`: file events and resolve config for the module-graph
  change-detection service ("changed stories", MCP `stories.changed`). Optional, but needed for
  status `new/modified/affected`.

Builder sketch for `@storybook-nitroui/builder` (design, not verified):
- `start()`:
  - get the index from the `storyIndexGenerator` preset;
  - spawn or attach the **NitroUI dev server**, which is Bun-only (`import { serve } from 'bun'`,
    `dev.ts:1`), while Storybook's CLI runs on Node;
  - pass it a rolldown plugin that serves our three virtual modules and regenerates `importFn` on
    `onInvalidated`;
  - mount on `router`: `/iframe.html` (the remote proxy, §3b) and a device-pairing endpoint;
  - optionally a WS relay on `server`'s `upgrade`.
- `build()`: produce the app JS bundle (or a Storybook-only `.hbc`). `storybook build` then yields a
  folder with `index.json`, `services/core/docgen/*.json` and `manifests/components.json`, which an
  MCP server or a web manager can consume (§5-6).
- No preset is needed from the builder itself. The framework preset sets
  `core: {builder, renderer}` and our `previewAnnotations`.

---

## 3. Manager/preview split options

Shared facts:
- The **preview** runtime (`PreviewWithSelection` subclass, store, hooks) runs on device in every
  option (01 §3).
- The **web manager talks to its preview by `postMessage`**. `createBrowserChannel` uses
  `PostMessageTransport`, plus a WebSocket to the dev server in development
  (`core/src/channels/index.ts:28-48`).
- The dev server's WebSocket (`ServerChannelTransport`, `core-server/utils/get-server-channel.ts`):
  - **delivers client messages only to the server-side channel** (`addClient` → `handler`, `:126-136`);
  - broadcasts only *server* emits to all clients (`send`, `:171-177`);
  - **does not relay between manager and preview**;
  - authenticates with `?token=` (`validate-token`) and `page=manager|preview` (`:77-95`);
  - drops events a role may not send, per `CORE_EVENT_SENDERS` (`event-senders.ts`; e.g.
    `SET_CURRENT_STORY` is `manager`-only and `STORY_PREPARED` is `preview`-only).

  So a device can join it as `page=preview` to receive `STORY_INDEX_INVALIDATED`, open-service
  sync and universal-store sync. It **cannot reach the manager through it**.

### 3a. Fully on device (preview-api + native manager)

Portable manager-side logic (no DOM):

| Piece | Path | Status |
| --- | --- | --- |
| Index → sidebar tree (`API_IndexHash`, groups/components/stories, `children`, `depth`, `parent`, tag/status filters applied) | `manager-api/lib/stories.ts:116-330` (`transformStoryIndexToStoriesHash`), `getComponentLookupList` / `getStoriesLookupList` (`:356-400`) | Pure (`es-toolkit`, `memoizerific`, type-only import from `root.tsx`). **Not exported** from `storybook/manager-api`, so deep-import from `dist` (fragile) or vendor it. |
| Built-in and tag filters | `shared/constants/tags.ts:33-51` (`BUILT_IN_FILTERS` `_docs/_play/_test`, `USER_TAG_FILTER`) | Pure. Vendor it. |
| Sorting and titles | `shared/story-index/{sortStories,storySort,autoTitle}.ts` | Pure. Exported via `preview-api` (`sortStoriesV7`, `userOrAutoTitleFromSpecifier`). Unneeded if the index is precomputed. |
| Search | `manager/components/sidebar/Search.tsx` (Fuse.js + Downshift + emotion), `SearchResults.utils.ts` (`resolveHighlightRanges`, pure) | UI is web. Reuse `fuse.js` with the same options (copy them from `Search.tsx`) and `resolveHighlightRanges`. |
| Status store | `shared/status-store/index.ts` (`Status {value, typeId, storyId, title, description, data}`, values `status-value:*`, `countStatusesByValue`) | Built on `UniversalStore` (leader/follower over a channel, `shared/universal-store/index.ts`). On device with no server, create the **leader** in-app. The web manager makes itself leader only in `PRODUCTION` (`manager-api/stores/status.ts:6-12`); otherwise the server is leader (`core-server/stores/status.ts`). |
| Test-provider store | `shared/test-provider-store/index.ts` (`test-provider-state:pending/running/succeeded/crashed`) | Same pattern. |
| `ManagerProvider` / manager-api modules | `manager-api/root.tsx` | Not portable (router, web storage, `document`; see 01). Mirror the hook signatures instead. |
| Addon registry | `manager-api/lib/addons.ts` | Light. Usable for native panels if we want an addon API (types incl. `experimental_TEST_PROVIDER`). |

| | |
| --- | --- |
| **Pros** | Fastest and most native. In-process `Channel` (sync, by reference). Works offline and in release or TestFlight builds. No Node needed at runtime when the index and docgen are bundled. |
| **Cons** | We own all manager UI: sidebar, search, controls, actions, toolbar, status badges. No web addons. Docs/MDX are out. Status and test-provider stores need a local leader. |
| **Core APIs** | `PreviewWithSelection`, `StoryStore`, `Channel`, `addons` (preview), the vendored `transformStoryIndexToStoriesHash`/filters, `createStatusStore`/`UniversalStore` (internal), preview hooks. |

### 3b. Remote: the web manager controls the device preview

What `storybook dev` needs when the preview is not an iframe:
1. **A preview URL the manager can iframe.** The manager always renders
   `<iframe src="iframe.html?id=…">` (refs: `${ref.url}/iframe.html`,
   `manager/components/preview/FramesRenderer.tsx:84`). Our builder serves a **proxy
   `iframe.html`** that:
   - creates a `PostMessageTransport({page:'preview'})` to the manager;
   - opens a WebSocket to the device (directly, or via a relay in our builder's `upgrade` handler);
   - forwards every event both ways. Both transports use telejson framing.

   The proxy can show a **live mirror** of the simulator (`simctl io`/screen stream, or the device
   pushing screenshots after `STORY_RENDERED`) or a status card ("Rendering on iPhone 17 Pro").
2. **Device-side transport:** `new Channel({async:true, transport: new WebsocketTransport({url})})`.
   The `WebsocketTransport` class is exported from `storybook/internal/channels` (`index.ts:20`).
   It needs a global `WebSocket`; NitroUI has `nitro-networking` (guess: it provides `WebSocket`).
3. **Optionally**, the device also joins core's server channel as `page=preview` (needs `wsToken`;
   guess: inject it into the bundle like `CHANNEL_OPTIONS`). This gives:
   - `STORY_INDEX_INVALIDATED`;
   - open-service sync (live docgen from the Node docgen worker: the preview is a leaf, the server
     a relay hub; `shared/open-service/README.md`);
   - status and test-provider store sync.

Most web manager features then work unchanged over the bridge, because they only use channel
events: sidebar, Controls (incl. server-docgen Controls), Actions, toolbar globals, Interactions
(if the instrumenter is forced on, 01 §3.3), status, MCP. DOM tools (measure, outline, viewport
iframe resizing, highlight, a11y) do not work and should be disabled through `features` in our
preset. **What breaks:** the manager assumes it can resize and focus the iframe and read its DOM.
Those features are cosmetic for us.

**Composition (refs):**
- A ref is `{url}`. The manager fetches `${url}/index.json` (and `stories.json`, `metadata.json`;
  `manager-api/modules/refs.ts:256-285`) and iframes `${url}/iframe.html`.
- If our dev server serves `index.json` plus the proxy `iframe.html` with CORS, **any web Storybook
  can compose the device Storybook as a ref**, e.g. a design system showing web and NitroUI
  variants side by side, without being the primary preview.
- **Limits:** ref stories are read-only for some features (save-story, change detection). The
  proxy is still needed. Refs don't remove the bridge; they only let another Storybook host it.

| | |
| --- | --- |
| **Pros** | Full web manager, addon ecosystem, MCP, `storybook build` output, team-familiar UI. Cheap to build if the proxy is small (≈200 lines, guess). |
| **Cons** | Every arg change crosses JSON over the network (no functions; 01 §3.2). Latency. Laptop required. Iframe-DOM addons are dead. The device has no native browsing UI unless 3a also exists. |
| **Core APIs** | `Builder.start` (router/server), `PostMessageTransport`, `WebsocketTransport`, `ServerChannelTransport` rules (`CORE_EVENT_SENDERS`), refs (`index.json`, `iframe.html`), `features` flags. |

### 3c. Hybrid (recommended)

- The device runs the preview **and** a native manager, on an in-process `Channel`.
- When a dev host is present, a second transport (WS) mirrors the same events to the web manager
  via the proxy.
- `Channel` accepts several transports (`new Channel({transports:[…]})`, as `createBrowserChannel`
  shows). Local listeners still fire, so native and web managers coexist. Conflicting
  `SET_CURRENT_STORY` from both sides resolves as last-writer-wins.
- RN does a cruder version of this with a global WS toggle ([React Native Storybook report](rn-context/react-native-storybook.md) §1.4).

Rules:
- Keep the native manager a pure consumer of core events, so it never diverges from the web one.
- Serialise with telejson only on the WS leg.
- Throttle arg updates on the WS leg (RN's missing debounce, [React Native Storybook report](rn-context/react-native-storybook.md)).
- Pick one status-store leader per session: the server when connected, the device otherwise.
  Switching leaders mid-session is unsupported by `UniversalStore`, which errors on two leaders
  (`universal-store/index.ts:610-620`). So decide at startup.

---

## 4. Testing

### 4.1 Portable stories without a DOM

- `composeStory` (`preview-api/modules/store/csf/portable-stories.ts:88-275`):
  - calls `prepareStory`, then `initializeContext` with `canvasElement: null!` (`:145`);
  - binds `context.renderToCanvas` to the renderer's `renderToCanvas` with `forceRemount:true` and
    throwing `showError/showException` (`:158-196`);
  - returns a function with `{id, args, argTypes, parameters, tags, play, run, load, reporting}`.
- **DOM touchpoints:**
  - `runStory` creates a `<div>` in `document.body` **only if `context.canvasElement` is unset**
    (`:319-328`), so call `story.run({canvasElement: nitroRootHandle})`;
  - `play()` defaults `canvasElement` to `document?.body` (`:215`);
  - `pauseAnimations` and `waitForAnimations` no-op without `document.getAnimations`
    (`render/animation-utils.ts:11-19`);
  - `isTestEnvironment()` = `!!globalThis.__vitest_browser__` (`:5-8`).
- `setProjectAnnotations` composes with core annotations into `globalThis.globalProjectAnnotations`
  (`portable-stories.ts:63-83`). A renderer pre-binds its defaults with
  `setDefaultProjectAnnotations` (React: `renderers/react/src/portable-stories.tsx:45-75`).
- **Hermes risk (from 01):** `story.usesMount` comes from `mountDestructured`, which parses
  `playFunction.toString()`. Static Hermes / `.hbc` may not keep the source, so `mount`
  destructuring could go undetected (guess, verify).

### 4.2 `storybook/test` and play functions

- `expect` is chai + `@vitest/expect`, instrumented (`core/src/test/index.ts:36-43`, `expect.ts`).
  `fn`/spies come from `@vitest/spy` (`spy.ts`). Both are DOM-free (RN uses `fn`).
- `testing-library.ts` imports `@testing-library/dom` and `user-event` **at module load**
  (`:1-3`) and instruments them. That is bundle weight and possibly Hermes-unsafe globals (guess).
  `within`, `screen`, `userEvent` and `waitFor` need a DOM, apart from `waitFor`'s timer logic.
- `enhanceContext` sets `context.canvas = within(canvasElement)` only for `HTMLElement`, and
  `context.userEvent` only when `document && HTMLElement` exist (`test/preview.ts:113-140`).
  Spy naming and the mock-reset loaders (`:15-87`) are DOM-free.
- **What a play function needs on NitroUI:**
  1. **`canvas`.** Query functions over the story's host tree: by text, accessibility label/role,
     and a `testID`-like prop.
     - NitroUI has **no query API today**: grep for `testID|getByText|queryBy|fireEvent` in
       `nitro-ui-renderer`, `nitro-ui-core`, `nitro-ui-dev` and `nitro-ui-harness` finds nothing.
     - Options: walk the reconciler's host instances (we own the host config:
       `NitroRendererHostConfig.ts`), or query the native accessibility tree through a Nitro module.
     - Expose them by declaration-merging into `Canvas`.
  2. **`userEvent`.** Press, type, scroll and swipe against host views: dispatch the same prop
     handlers JS-side (fast, not native-faithful) or synthesize native touches (faithful, needs
     native code; guess: XCTest-like injection is not available in-app on iOS).
  3. **`expect` / `fn` / `waitFor`.** Reuse `storybook/test`'s `expect`/`fn`, or NitroUI harness's
     (`nitro:packages/nitro-ui-harness/README.md` API).
  4. **Instrumentation for an Interactions panel.** `instrument()` from
     `storybook/internal/instrumenter` works on any object. The `Instrumenter` singleton only
     activates in an iframe or with `?instrument=true` (`instrumenter.ts:760`), so construct it
     explicitly.
- **Delivery:** a preview addon (`definePreviewAddon`) with a `loaders`/`beforeEach` that sets
  `context.canvas`/`context.userEvent`. Our `mount` returns that canvas.

### 4.3 The Vitest addon (what it does and what transfers)

- `vitestTransform` (`core/src/csf-tools/vitest-plugin/transformer.ts:101`) rewrites each
  `*.stories.*` into a Vitest file. Every story becomes a test calling `testStory(...)`
  (`addons/vitest/src/vitest-plugin/test-utils.ts:35-140`), which does `composeStory` →
  `setViewport` → `composedStory.run()` and puts `storyId` / `reports` on `task.meta`.
- It runs in **Vitest browser mode** (Playwright; `vitest-plugin/index.ts:6,436-519`).
- Results feed the status store under typeIds `storybook/component-test` and `storybook/a11y`
  (`addons/vitest/src/constants.ts:68-69`, `node/vitest.ts:47-48`) and the test-provider store
  `storybook/test/test-provider`.
- The MCP `test.run` tool is the addon's toolset (`addons/vitest/src/node/toolset/`).

### 4.4 Running stories as tests on a non-web platform

| Option | How | Verdict |
| --- | --- | --- |
| **T1: NitroUI harness runner** | `nitro-ui-harness` already bundles test files, launches the app with `-NitroUITestRun YES`, and talks to the host over a WS. It runs one file per JS-runtime reload, with source-mapped failures (`nitro-ui-harness/README.md` "How it works"). Generate `*.harness.tsx` per story file (or add a harness entry that reads the index) whose tests call `composeStories(mod)` then `story.run({canvasElement})`. The host maps results to `Status` (`storybook/component-test`) and test-provider state through `experimental_getStatusStore` / `experimental_getTestProviderStore` (`core-server/index.ts:93-97,140-144`). | **Recommended.** Real native views, Hermes, native modules. The harness lacks queries and snapshots (README "API"), which we add in §4.2. |
| **T2: Vitest with a device pool** | Reuse `vitestTransform` and `testStory`; a custom Vitest pool/runner executes on device over WS (guess: Vitest's custom pool API allows this; unverified). | Max reuse of addon-vitest UI and MCP `test.run`, but fights Vitest's module runner (Node or browser) and is high-risk. |
| **T3: Node-only smoke** | Run `composeStory` in Node against a mocked NitroUI host config. | Catches args/decorator/loader logic only. Cheap CI lane (guess). |

Use `subtype:'test'` / `Tag.TEST_FN` index entries for CSF4 `.test()` children, and the
`test` / `!test` tags to choose what runs.

---

## 5. Docgen and argTypes inference

| Engine | How | Status in core |
| --- | --- | --- |
| **react-docgen** | Babel AST on one file; no cross-file type resolution. | Legacy *builder docgen*: a Vite/Webpack plugin injects `Component.__docgenInfo` (`frameworks/react-vite/src/preset.ts:15-76`). It is the fallback when TypeScript isn't "docgen-ready" (`renderers/react/src/preset.ts` `isDocgenProviderEnabled`). |
| **react-docgen-typescript** | TS compiler API; slow; `propFilter` options. | Legacy builder docgen, plus the legacy manifest path. Types are `@deprecated … removed in Storybook 12. Use features.docgenServer` (`renderers/react/src/types.ts:36-60`). |
| **react-component-meta** (new) | Full TS program via `ComponentMetaManager` (`renderers/react/src/componentManifest/componentMeta/`, `@storybook/component-meta-typescript`, core `core/src/component-meta/`) in a **worker** (`renderers/react/src/docgen/docgen-worker.ts`). | **Current default.** `features.docgenServer` defaults to true when a renderer preset ships `experimental_docgenProvider` and `isDocgenProviderEnabled` (`core/src/types/modules/core-common.ts:678-688`, `common-preset.ts:255`). |

The **docgen server** (`features.docgenServer`):
- **Service:** the open-service `core/docgen` (`shared/open-service/services/docgen/definition.ts`).
- **Payload:** `DocgenPayload {id, name, path, description, jsDocTags, argTypes, subcomponents,
  detail:'basic'|'full', reactComponentMeta?}`. The React provider **converts to `argTypes` on the
  server** (`renderers/react/src/docgen/buildDocgen.ts:71-117`).
- **Keyed by component id** = the story id prefix before `--` (`core/src/controls/components/ControlsPanel.tsx:224`).
- **Dev:** queried live over the channel.
- **Static build:** snapshots are written to `services/core/docgen/<id>.json`
  (`docgen/paths.ts:5-29`, `build-static.ts:157-175`), plus `manifests/components.json` with
  `$ref`s (`core-server/utils/manifests/manifests.ts`).
- **Preview side:** under `docgenServer`, `prepareStory` *skips second-pass enhancers*
  (`prepareStory.ts:266-279`) and `ArgsStore` re-infers types for validation (`ArgsStore.ts:12-27`).
  The UI merges with `mergeServiceArgTypes({payload, storyId, parameters, initialArgs,
  customArgTypes})` (`core/src/docs-tools/argTypes/docgenServiceArgTypes.ts:27-62`): docgen
  argTypes, then user argTypes, then `inferArgTypes`, then `inferControls`. It is pure.

**For NitroUI.** All three engines run in Node, and NitroUI components are plain React+TS
components, so the React provider works unchanged (guess on edge cases: NitroUI's
`ViewProps`/`StyleProps` types may be large unions; set `propFilter`-like exclusions).

Plan:
1. Our renderer preset re-exports, from `@storybook/react/preset`:
   - `experimental_docgenProvider`, `isDocgenProviderEnabled`;
   - `experimental_manifests`, `experimental_enrichCsf`;
   - `internal_getArgTypesData`, `features`;
   - but **not** `previewAnnotations`, `viteFinal`, `webpack` or `resolvedReact`.

   Note `features: componentsManifest: true` there.
2. Device:
   - set `FEATURES.docgenServer = true` so `prepareStory` matches the web behaviour;
   - get payloads from one of:
     - (a) the bundle: our builder dumps `getService('core/docgen')` results or reads
       `services/core/docgen/*.json` after a build;
     - (b) live over the server channel in dev (§3b.3).
   - The native Controls panel calls `mergeServiceArgTypes`. Deep-import it or vendor it
     (≈40 lines, plus `inferArgTypes`/`inferControls`, which are already in `preview-api`).
3. Do **not** use the `__docgenInfo` rolldown-plugin path. It is deprecated, removed in SB12, and
   bloats the device bundle with docgen objects.

---

## 6. AI-facing and other new core features to plug into

| Feature | Where | What a new platform should do |
| --- | --- | --- |
| **Component manifests** | `experimental_manifests` preset (React: `componentManifest/generator.ts`), `writeManifests` (`manifests.ts`), `manifests/components.json` (+ `docs.json`) | Free once docgen is wired (§5). Enables the docs toolset. |
| **Open-service toolsets** (MCP and CLI surface) | `shared/open-service/toolset-definition.ts`, `registerToolset` (exported from `storybook/internal/core-server`, `index.ts:62`). Core toolsets: `docs` (list/get documentation, `toolsets/docs/definition.ts:521-610`), `stories` (`preview` URLs, `changed`, `findByComponent`; `toolsets/stories/definition.ts:305-510`), `review` | `stories.preview` is `requiresDevServer` and returns **iframe URLs** (`:321-325`), which is useless for an agent on device. **Register a NitroUI toolset**, e.g. `nitroui.screenshot` (select the story, wait for `STORY_FINISHED`, return a PNG) and `nitroui.test.run` (harness run → results). |
| **`@storybook/addon-mcp`** | Serves `/mcp` via the `experimental_devServer` preset (`addons/mcp/src/preset.ts:14`). Tool names come from toolsets (`addons/mcp/src/tools/tool-names.ts`: `stories.preview`, `stories.changed`, `stories.findByComponent`, `test.run`, `review.create`) | Works as-is in `storybook dev` with our framework. Our toolsets appear automatically (guess: via the toolset registry `tool-registry.ts`). |
| **`@storybook/mcp`** (library) | `lib/mcp/README.md`: `createStorybookMcpHandler()` over a manifests directory or URL. No dev server | Ship docs MCP from `storybook build` output, even for release apps. |
| **`storybook tools` / `storybook skills`** | `core/src/bin/core.ts:172-184`: runs registered toolsets headless | Our toolsets get a CLI for free if registered in presets. |
| **Status store** | `shared/status-store` (`experimental_getStatusStore(typeId)` on server and manager) | Publish test, a11y-equivalent and visual results with `storybook/component-test` (or our own typeId). The sidebar, filters and MCP read it. |
| **Test-provider API** | `shared/test-provider-store`, manager addon type `experimental_TEST_PROVIDER` (`types/modules/addons.ts:429-498`) | Register a "NitroUI device tests" provider. Its state drives the web Testing widget. The native manager reads the same store. |
| **Change detection** | `Builder.changeDetectionAdapter` (`core-common.ts:364-366`), `ChangeDetectionService`, module-graph service | Implement the adapter on our builder (file events + resolve config from the NitroUI bundler) to get `new/modified/affected` statuses and `stories.changed`. |
| **Tags** | `shared/constants/tags.ts`; `combineTags`; built-in `dev`, `test`, `autodocs`, `play-fn`, `test-fn`; `!tag` | Honour `dev` (sidebar visibility) and `test` (runner selection). Map tag filters through `BUILT_IN_FILTERS` / `USER_TAG_FILTER`. |
| **Story-docs service and snippets** | `shared/open-service/services/story-docs/`, `experimental_storyDocsProvider`, `experimental_enrichCsf` | Server-generated code snippets per story. A native "Code" tab can show them with no device-side JSX stringifier. |

---

## 7. Concrete reuse plan

### Import as-is (pin `storybook` and `@storybook/react` to the same exact version)

| Package / module | Side | Notes |
| --- | --- | --- |
| `storybook/preview-api`: `PreviewWithSelection`, `StoryStore`, `composeConfigs`, `composeStory(ies)`, `setProjectAnnotations`, `setDefaultProjectAnnotations`, `defaultDecorateStory`, hooks, `addons`, `inferArgTypes`/`inferControls`, `sortStoriesV7`, `registerService` (preview) | Device | Per 01 §5. `PreviewWithSelection` is reached via `storybook/internal/preview-api`. |
| `storybook/internal/csf` (`toId`, `combineTags`, `definePreview`, `definePreviewAddon`), `storybook/internal/core-events`, `storybook/internal/channels` (`Channel`, `WebsocketTransport`) | Device + Node | |
| `storybook/test`: `fn`, `expect`, spies | Device | Accept the bundle weight of testing-library at first (measure it). Later we may import only `@vitest/spy` + `expect.ts` through our own re-export. |
| `storybook` CLI: `dev`, `build`, `index`, `tools`; `StoryIndexGenerator`, `csfIndexer`, `experimental_indexers`, `storyIndexGenerator` preset, `experimental_loadStorybook` | Node | Indexing, watch, HMR invalidation. |
| `@storybook/react/preset` docgen exports, `@storybook/component-meta-typescript` | Node | §5. |
| `@storybook/addon-mcp`, `@storybook/mcp`, status and test-provider stores (`experimental_getStatusStore`, `experimental_getTestProviderStore`) | Node | §6. |
| Web manager (`storybook dev` UI) | Browser | Remote mode only, through the proxy. |

### Wrap or subclass

| Target | Wrapper |
| --- | --- |
| `PreviewWithSelection` | `PreviewNitro`: no-op `View`, in-memory `SelectionStore`, bundled-index `getStoryIndexFromServer`, abort-instead-of-reload `teardownRender`, serialised `renderSelection` (01 §5). |
| `Builder` | `@storybook-nitroui/builder`: drives the Bun/rolldown NitroUI dev server, emits the virtual modules from §2.3, serves the proxy `iframe.html` plus a WS relay, and implements `changeDetectionAdapter`. |
| Framework preset | `@storybook-nitroui/framework/preset`: `core:{builder, renderer}`, `features` (`docgenServer:true`, and `measure/outline/viewport/highlight/backgrounds:false`, or native equivalents), `previewAnnotations` = our renderer entry plus our test-context addon. |
| Renderer preset | `@storybook-nitroui/renderer/preset`: re-exports the React docgen and manifest presets, minus the web bits. |
| `nitro-ui-harness` | A story-to-test generator and a result reporter into the status and test-provider stores. |

### Vendor (copy, small and pure; add upstream-diff tests)

- From `renderers/react/src`: `render.tsx`, `mount.ts`, `applyDecorators.ts`, `renderToCanvas.tsx`
  (with the root swapped), `act-compat.ts`, the `entry-preview.tsx` decorators, and the
  `portable-stories.tsx` / `preview.tsx` patterns.
- `public-types.ts` re-targeted to `NitroRenderer`.
- From `manager-api/lib/stories.ts`: `transformStoryIndexToStoriesHash` and the lookup lists.
- `shared/constants/tags.ts` filters.
- `docs-tools/argTypes/docgenServiceArgTypes.ts` (`mergeServiceArgTypes`).
- `SearchResults.utils.ts` highlight ranges, and the Fuse options from `Search.tsx`.

### Reimplement natively

- Native manager UI: sidebar tree, search, tag/status filters, Controls (01 §2), Actions log,
  toolbar/globals, the test-status UI, and a native "Docs" view from `DocgenPayload`.
- The query and user-event layer for `canvas`/`userEvent` over NitroUI's host tree, plus a
  `testID`-equivalent prop (§4.2). This needs NitroUI renderer work.
- Proxy `iframe.html`, WS relay, device pairing and screen mirror.
- NitroUI toolsets for MCP (screenshot, device test run).

### Version-pinning risks

1. **The surfaces we need are mostly internal or experimental:**
   - `storybook/internal/*`;
   - the `Builder` type ("internal WIP", `core-common.ts:43`);
   - `PreviewWithSelection` internals;
   - `experimental_indexers`, `experimental_docgenProvider`, `experimental_manifests`,
     `experimental_*Store`;
   - open-service.

   Pin `storybook`, `@storybook/react` and `@storybook/addon-*` to **one exact version**. Run a
   contract test suite on each bump: index snapshot, `prepareStory` output, docgen payload shape,
   and the channel event list against `CORE_EVENT_SENDERS`.
2. **Docgen is mid-migration.** Builder docgen is removed in SB12. `docgenServer` changes what
   `prepareStory` returns (no second-pass enhancers). Code written against SB10 semantics breaks
   silently.
3. **The `csf-tools` parser switched to OXC**, with a native binding. Custom indexers that rely on
   the old Babel AST break. Node-only, but it adds platform-specific prebuilt binaries to CI.
4. **The vendored manager logic drifts.** `transformStoryIndexToStoriesHash` changes with index
   versions (v3→v5 transforms in the same file). The index `v` must match what we vendor.
5. **Runtime mismatch.** Storybook's Node side runs on Node 22+ (`lib/mcp/README.md`); NitroUI's
   dev server needs Bun. The builder must bridge two processes (or run rolldown in Node; guess).
6. **React version.** NitroUI pins `react@19.3.0`, and `@storybook/react` peers `^18 || ^19`, so
   this is fine today. React 20 / reconciler changes affect `act` and `WithCallback` commit
   detection.
7. **Hermes / Static Hermes.**
   - `storybook` ships browser-targeted ESM. Unverified: whether everything we import compiles
     under Static Hermes (e.g. `Function.prototype.toString` for `mountDestructured`).
   - Dynamic `import()` of `react-dom/*` inside `@storybook/react` files must be aliased away if
     any of them are bundled.
