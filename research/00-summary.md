# storybook-nitroui: phase 1 findings and proposed design

Target: [NitroUI](https://nitro-ui.com) (`margelo/nitro-ui` 0.3.0): React rendering real UIKit/Android views
from a single Hermes (`static_h`) VM on the main thread, bundled by Rolldown from a Bun dev server.
This is not React Native. The design below starts from first principles; `@storybook/react-native` is only
a source of lessons about what to avoid.

Sources:
- [01-core-storybook.md](01-core-storybook.md): args/argTypes/controls semantics, channel events, the DOM-free preview store
- [02-nitro-ui.md](02-nitro-ui.md): NitroUI runtime, bundler, dev server, UI inventory, composition, distribution
- [03-storybook-integration.md](03-storybook-integration.md): framework/renderer/builder/indexer/docgen/testing integration
- [04-ux-perf-prior-art.md](04-ux-perf-prior-art.md): prior art, performance, native layouts, mapping controls to widgets

## Verdict

Feasible, and we can be a **real Storybook framework** (`framework: 'storybook-nitroui'`), not a side system.
Storybook's Node side (CSF indexing, docgen, component manifests, MCP) works unchanged. The device runs
core's DOM-free preview store. What we build:

1. A small renderer (about 250 lines adapted from `@storybook/react`).
2. A builder that bridges to NitroUI's Bun/Rolldown server.
3. A native manager UI.
4. A set of native control views.

NitroUI itself is the biggest risk: it is 2.5 months old, changes weekly, and lacks most of the widgets we need.

## Architecture

```
Node (storybook dev / build / index)            Device (NitroUI app, Hermes)
──────────────────────────────────────           ─────────────────────────────────────────────
main.ts  framework: 'storybook-nitroui'
 ├─ StoryIndexGenerator ──► index.json ───────►  bundled index (no CSF evaluated at startup)
 ├─ docgenServer ─────────► argTypes JSON ────►  merged with mergeServiceArgTypes, no runtime docgen
 ├─ builder ──► Rolldown plugin (in Bun server)
 │    virtual: importFn map {path: () => require(path)}  ─►  importFn: a story file is evaluated
 │                                                            only when the story is selected
 └─ relay ws (optional) ◄──────── channel ──────────────►  Channel (in-process; ws only when a remote is attached)
     ├─ web manager via proxy iframe.html                     │
     └─ MCP tools (screenshot, run tests, set args)           ▼
                                                     PreviewWithSelection subclass (no DOM)
                                                       StoryStore / ArgsStore / GlobalsStore (core, unchanged)
                                                       renderer: NitroUI renderRoot instead of react-dom
                                                     ┌──────────── separate React roots ────────────┐
                                                     │ manager root: native chrome                  │
                                                     │   split view: tree │ canvas │ inspector      │
                                                     │ story root: the story, in a native "preview  │
                                                     │   container" (theme/RTL/text size/safe area) │
                                                     └──────────────────────────────────────────────┘
```

### Key decisions

| Area | Decision | Why |
|---|---|---|
| Packaging | One framework package exporting `/preset`, plus a renderer and a builder | Storybook accepts any framework preset with no upstream changes (03 §1) |
| Index | Built in Node and bundled into the app; the device never parses CSF | RN Storybook's cold start grows with the number of stories (04 §2) |
| Loading | Generated `importFn` map; one `require()` per story file when selected; keep about 20 prepared stories in an LRU; prefetch neighbours | Hermes has no `import()`; NitroUI has a single bundle (02 §2) |
| Docgen | Core `features.docgenServer`, with argTypes JSON shipped to the device | `__docgenInfo` is removed in Storybook 12; no TypeScript work on device (03 §8) |
| Renderer | Our own `NitroUIRenderer` type, `renderToCanvas` through `renderRoot`, copied from `@storybook/react` | `ReactRenderer` assumes `HTMLElement` (03 §2) |
| Roots | Chrome and story in separate React roots; args store subscribed only by the story; story updates run as transitions | Editing a control must not re-render the chrome (04 §4) |
| Channel | In-process by default; serialise only when a remote is attached | No serialisation cost when editing controls (04 §4) |
| Controls | Same semantics as web (01 §2), each type rendered by a native widget | — |
| Story container | A native view that overrides theme, layout direction, text size, locale and safe area for the story only | NitroUI's light/dark is process-wide; native overrides work like Xcode Previews and Compose `@Preview` (02 §7, 04 §7) |
| Remote | Optional, in phase 2: relay websocket + proxy `iframe.html` so the web manager can drive the device; MCP tools first | The dev-server ws doesn't pass manager↔preview messages (03 §5) |
| Tests | Stories as render-smoke tests through `nitro-ui-harness` on simulator/emulator; results go to the status and test-provider stores; play functions later | NitroUI has no way to query views or simulate input yet (02 §8, 03 §7) |
| Release | Storybook kept out of the app entry; native modules as devDependencies, which aren't autolinked | 02 §9 |
| Versions | Pin one exact `storybook` version; contract tests on each upgrade | Most surfaces we use are internal or experimental (03 §10) |

### Layout

- **iPad / Android tablet:** NitroUI split view.
  - Story tree in the sidebar, with search.
  - Canvas in the detail column.
  - Controls, actions and globals in the inspector.
- **Phone:** a navigation stack (tree, then story) plus a **non-modal** sheet for controls.
  - The sheet has medium and large heights. At medium it doesn't dim the story, which moves up so it stays visible.
  - Globals (theme, locale, text size, viewport) go in a header menu.
- Last story, args and globals are restored **synchronously** at startup (MMKV), with deep links to a story ID.

### Mapping controls to native widgets (details in 04 §4)

| Control | iOS | Android |
|---|---|---|
| boolean | UISwitch | M3 Switch |
| number / range | stepper + field / UISlider | text field / Slider |
| text | UITextField / UITextView | TextField |
| select / radio | pull-down menu (UIMenu) | exposed dropdown |
| inline-radio / inline-check | segmented control / toggles | segmented button / chips |
| multi-select / check | menu with checkmarks | filter chips |
| date | UIDatePicker (compact) | M3 DatePicker; value is epoch ms, as on web |
| color (+ presets) | UIColorWell + swatches | swatches + our own picker (Android has no system colour picker) |
| object | tree editor + raw JSON mode (smart quotes off) | same |
| file | system document/photo picker, stored as URLs | same |

## What we must build vs what we depend on

**Reuse as-is:**
- From `storybook` (core): preview-api store and `PreviewWithSelection`, CSF, StoryIndexGenerator, docgen server, component manifests, status/test-provider stores, `composeStory`.
- From NitroUI: `renderRoot`, List, Stack/Tabs, split view, sheets, TextInput, ScrollView.

**Copy (not exported by core):** the sidebar tree builder, search and tag filtering.

**Write ourselves:**
- The renderer and the builder/Rolldown plugin (modelled on `nitro-ui-harness`).
- The native manager UI.
- Native views (template: `nitro-ui-glass`): switch, slider, stepper, menu/picker, segmented control, date picker, colour well, non-modal sheet, preview container. Upstream any that NitroUI wants; several have open issues.

## Risks (biggest first)

1. **NitroUI churn:** versions 0.1–0.3 all shipped in two days, with about 40 new issues, and the builder relies on `nitro-ui-bundler/internal`.
2. **Lazy evaluation in a single Rolldown bundle:** unconfirmed whether `require()` inside a loader delays evaluation. This is the first spike.
3. **Widget gap:** about 9 native views to write on two platforms. Native views can't size themselves yet (#894).
4. **No way to query views or simulate input:** blocks play functions and interaction tests.
5. **Storybook internals:** the framework, builder, indexer and docgen surfaces are experimental; pin and run contract tests.
6. **Node ↔ Bun bridge:** Storybook's CLI runs on Node, while NitroUI's server runs on Bun.

## Asks for Margelo / upstream

- An undimmed medium sheet height and a non-modal Android sheet
- A search bar in the navigation header
- Bundler plugins for users, or a lazy-module option, as a public API
- Dev-server route and websocket extension points
- Dev-menu items, e.g. "Open Storybook"
- Accessibility props / test IDs and a way to query views (for play functions)
- Self-sizing native views (#894)

## Spikes, in order

1. **Lazy loading:** in a NitroUI app, a Rolldown plugin generating `importFn` with 500 generated story files. Measure cold start and confirm that story files are evaluated only when selected.
2. **Framework skeleton:** `main.ts` with `framework: 'storybook-nitroui'`; `storybook index` produces index.json; a builder starts NitroUI's server with the virtual modules; docgenServer argTypes reach the device.
3. **Renderer + preview:** a `PreviewWithSelection` subclass with renderer `renderToCanvas` through `renderRoot`; args update without re-rendering the chrome.
4. **Native chrome:** split view + List tree with search; a phone stack + sheet; a first native control (switch) built from the `nitro-ui-glass` template.
5. **Preview container:** a native view that overrides theme and layout direction for the story only.
