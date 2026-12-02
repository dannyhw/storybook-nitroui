# 04 — Prior art, performance first principles and native UX for storybook-nitroui

Research track: prior art plus UX and performance design. Written 2026-12-02. Research only.

Local sources: `../react-native-storybook` at `ca6bf01170` (called **RNSB**; `RN/` = `packages/react-native/`, `UI/` = `packages/react-native-ui/`, `LITE/` = `packages/react-native-ui-lite/`, `CTRL/` = `packages/ondevice-controls/`), `../margelo-nitro-ui` at `0cfda909` (2026-12-02, called **NitroUI**), and the earlier notes in `research/rn-context/react-native-storybook.md` (**RN notes**). **(guess)** marks anything I inferred without running code or reading primary docs.

**A correction to the earlier context.** `research/rn-context/react-native-nitro-ui.md` covers `dannyhw/react-native-nitro-ui`, a widget kit for React Native. The target here is **margelo/nitro-ui**. Its renderer (`packages/nitro-ui-renderer/src/index.ts`) exports only primitives: `View`, `Text`, `TextInput`, `ScrollView`, `List`, `Image`, `MaskedView`, gestures, `Keyboard`, safe areas and `Appearance`. It has **no Switch, Slider, Picker, Menu, Sheet, ColorPicker or DatePicker**. `nitro-ui-navigation` adds Stack, Tabs, Split (sidebar, detail and inspector) and modal sheets with detents. So every native control widget in §4 is a small Nitro view that we write (or that a NitroUI kit provides later). Plan the controls package on that basis.

---

## 0. Recommendations in one screen

1. **Never evaluate a story file until it is shown.** Generate the story index at build time with csf-tools static parsing (RNSB already has this in `RN/src/metro/buildIndex.ts`, but uses it only on the server). Ship it as a plain JS object literal, and make `importFn` call a **lazy `require` thunk** per CSF file. NitroUI's bundler cannot load lazy chunks: Hermes can't parse `import()` (`bundler/src/removeRuntimeImports.ts`), and dev mode sets `lazy:false` and `codeSplitting:false` (`bundler/src/dev.ts` L80-94). So "lazy" here means **deferred evaluation inside one bundle**, not code splitting.
2. **Prepare stories on demand.** Run `loadStory`, argTypes enhancement and docgen only for the selected story, plus a prefetch of its neighbours. RNSB prepares **every** story before the UI appears (`View.tsx` L269-277, called at L396).
3. **Make the sidebar a native recycled list.** Use NitroUI `List` (UICollectionView/RecyclerView, `docs/content/docs/components/list.mdx`) over a flattened tree with stable keys. Search runs over a precomputed lowercase haystack in the index.
4. **Use separate React roots for the chrome and the story.** `renderRoot(element, viewController)` already supports one root per view controller (`nitro-ui-renderer/src/renderRoot.ts`). Args live in a tiny external store, and only the story root subscribes. Wrap arg-driven story re-renders in `startTransition` (the root is created with tag `1`, a concurrent root) so the control under the user's finger never misses a frame.
5. **Keep control changes in-process.** Keep core's channel events (`UPDATE_STORY_ARGS`, …) for compatibility, but serialise to a socket only when a remote client is connected, and then throttle to one message per frame.
6. **Use Split.Navigator as the shell.** Sidebar = story tree, detail = canvas, inspector = controls/actions/notes. On iPad that is three columns (UIKit inspector column on iOS 26+). On phone it is one stack, with the inspector as a sheet. The sheet must be **undimmed at its medium detent** so the story stays visible and live. Today NitroUI's inspector sheet sets only `[.medium(), .large()]` (`nitro-ui-navigation/Sources/NitroUINavigation/HybridNavigationSplit.swift` L432) and does not set `largestUndimmedDetentIdentifier`. That is a small upstream change or a local fork.
7. **Apply environment overrides natively, per subtree.** Theme, Dynamic Type/font scale, RTL, contrast and locale should be applied with UIKit `traitOverrides` / Android `Configuration` on a native "canvas container" view. Because NitroUI renders real platform views, this behaves like Xcode Previews' variants and Compose's `@Preview(fontScale=…)`, which a JS theme toggle cannot do.
8. **Persist state synchronously with `nitro-mmkv`** (in the monorepo). Store the last story, per-story arg deltas, globals, expansion state and recents. This removes RNSB's async-storage race (`View.tsx` L222-226, a 100 ms retry).
9. **The on-device UI is primary. The companion is an MCP-first remote, not a second manager UI.** Add a thin desktop/browser companion later. The highest-value remote is an agent API: list stories, select a story, set args and globals, take a screenshot, read actions. RNSB already proves the shape with `/select-story-sync` and `/mcp`.

---

## 1. Prior art

### 1.1 Summary table

| Tool | Platform | Discovery / index | Navigation | Controls | Environment switching | Startup / reload | What to steal |
|---|---|---|---|---|---|---|---|
| **@storybook/react-native v10/11** (RNSB) | RN, on device | `require.context` (sync) + eager `req(file)` for every file (`RN/src/prepareStories.ts`); static index exists only server-side (`RN/src/metro/buildIndex.ts`) | Tree in a bottom sheet (full UI, `@gorhom/bottom-sheet`) or drawer (lite); desktop layout ≥ breakpoint (`COMMON/src/LayoutProvider.tsx`) | `ondevice-controls`: mostly JS modals, no presets, no per-row reset (RN notes §3) | Backgrounds only; no toolbar/globalTypes UI (RN notes §4) | O(stories) boot: eval all files + `loadStory` all stories; Fast Refresh re-prepares all | Channel compatibility with web manager, `/select-story-sync`, MCP endpoint, deep link `?STORYBOOK_STORY_ID=` |
| **Xcode `#Preview`** | SwiftUI/UIKit | Macro-registered, compiled with the target; no separate index | Canvas per file; preview pinning | No knobs; `@Previewable @State` for interactive state (Xcode 16) | **Variants mode**: colour scheme, orientation, Dynamic Type, contrast, side by side; **Device Settings**: language, etc. | Fast incremental rebuilds (Xcode 16 shares build products with debug builds); still the reference for "instant" | Variant grids; per-preview traits (`traits: .landscapeLeft`, `.modifier(...)`); environment as a first-class, native trait |
| **Compose `@Preview`** | Android | Annotation, IDE renders | IDE pane, grouped by `group` | `PreviewParameterProvider` = data-driven variants (one preview per element), not live knobs; Interactive Mode runs a preview live | `fontScale`, `locale`, `uiMode` (night), `device="spec:…"`; multipreview templates `@PreviewScreenSizes/FontScales/LightDark/DynamicColors` | IDE-side | Multipreview = "matrix of environments" as data; device spec strings |
| **Showkase (Airbnb)** | Compose, **on device** | KSP annotation processor generates a static registry (also picks up `@Preview`) | Activity with Components / Colors / Typography sections, groups, search | None to speak of: shows each component in permutations (e.g. dark, RTL, font scale) **(from memory of README; verify)** | Auto-generated permutations per component (font scale, RTL, dark mode) **(same)** | Build-time registry, so zero discovery cost at run time | Build-time registry; design tokens (colours, type) as browseable first-class items; permutations without knobs |
| **Playbook (iOS)** | SwiftUI/UIKit, on device | Code-registered scenarios (`Playbook.default.addScenarios`) | `PlaybookCatalog`: sidebar/drawer with search "for many scenarios"; `PlaybookGallery`: thumbnail grid | None (scenarios are fixed states) | Via scenario context | Snapshot extraction feeds the gallery and `PlaybookSnapshot` tests | Gallery-of-thumbnails view for visual scanning; same registry drives tests |
| **SnapshotPreviews / PreviewGallery (Emerge, now Sentry)** | iOS, on device | Discovers `#Preview`/`PreviewProvider` at run time from binary metadata | One SwiftUI view you push from a debug menu | None | Preview traits | — | Reusing an existing preview format so stories cost nothing extra; ship in internal builds |
| **Widgetbook** | Flutter, any platform incl. device | `@UseCase` + `widgetbook_generator` builds the tree at build time | Left tree with search, centre canvas, right knobs+addons panel | Knobs typed per use case; knob values **in the URL query** (custom knob guide) | Addons: Viewport (replaces device frame), Theme, Text Scale, Locale, Alignment, Grid, Builder | Flutter hot reload | Addons = global environment toggles in one panel; knob state in URL; Cloud review of changed use cases per PR |
| **Werkbank** | Flutter | Code | Tree + "Configure" tab | Knobs editable via text fields, **rulers and shortcuts**; knob presets | Theme, locale, text scale | — | Knob presets (named arg sets), keyboard shortcuts for knobs |
| **Ladle** | Web (Vite) | Static analysis; titles must be string literals to allow code splitting | Sidebar tree, `/` search, keyboard nav | Storybook-compatible args/argTypes | Theme, width, RTL, mode toolbar | Each story code-split; 350 stories: 6 s vs 58 s dev cold start vs SB 6.4 (Uber Base Web benchmark) | Proof that static index + per-story split is the speed win; strict "statically analysable" contract |
| **Storybook 7+ on-demand (web)** | Web | `index.json` built in Node from static CSF analysis; CSF loaded only when viewed | — | — | — | Up to 3× smaller built bundles reported at 6.4 introduction | Same architecture we want, minus chunks |
| **Histoire** | Vue/Svelte (Vite) | Story files | Tree + variants grid | `#controls` slot with built-in `Hst*` controls bound by v-model; auto-props | Responsive presets, background, dark | Vite | Variants grid view: one story, many states at once |
| **Lookbook** | Rails ViewComponent | Preview classes | Tree, inspector panels (params, source, notes) | Dynamic `@param` annotations with typed inputs (text, select, toggle, colour…) | Display params (global defaults overridable per preview) | Server-rendered | Params declared next to the preview; "display params" ≈ globals |
| **Expo dev menu / dev tools plugins** | RN | — | Shake / three-finger long press menu; dev launcher | — | — | — | Dev tools plugins open in a desktop browser window and talk to the app over the dev server socket. That is the companion pattern (§5) |
| **Radon IDE** | RN, VS Code | `preview()` calls | IDE-side device preview; jump from element to source | — | Device settings (font size, colour scheme, location) from IDE | — | Desktop-driven environment toggles; element inspector → source |

### 1.2 What makes them feel native and fast, or slow

- **Fast ones never evaluate unopened stories.** Ladle (code split per story), Storybook 7 on-demand (static index, CSF loaded on view), and build-time registries (Showkase KSP, Widgetbook generator, Xcode macro) make the cost of an unopened story roughly zero. RNSB is the outlier: it evaluates every story module and prepares every story at boot (`RN/src/prepareStories.ts` calls `req(filename)`; `View.tsx` L269-277 runs `loadStory` for every entry before selection; L396). On top of that, `prepareStories` does O(exports²) work per file (RN notes §1.3).
- **Native ones use the platform's own containers.** Xcode/Playbook/PreviewGallery use `NavigationSplitView`/`List`; Showkase uses Material lists. RNSB's full UI uses a JS bottom sheet with reanimated, a JS-drawn tree whose nodes are rendered with `.map` in a ScrollView (`UI/src/Tree.tsx` L307) inside `BottomSheetScrollView` (`UI/src/MobileMenuDrawer.tsx` L160), and JS modals for select and colour (`CTRL/src/components/SelectModal.tsx`, `HoloColorPicker.tsx`). The lite UI virtualises with LegendList (`LITE/src/Tree.tsx` L15) but still draws its drawer with `Animated`+`PanResponder`. These feel non-native: no system sheet physics, no system search field, no context menus, no Dynamic Type.
- **Environment switching is native in Xcode/Compose and simulated in JS tools.** Xcode Variants and Compose `fontScale`/`locale`/`uiMode` change the *real* trait environment, so system controls respond (SF fonts scale, RTL flips, `UIColor` dynamic colours resolve). Widgetbook's Text Scale addon works because Flutter owns its own `MediaQuery`. For NitroUI, which renders UIKit/Android views, the only correct equivalent is a native trait/configuration override (§3.5).
- **Good tools show the story at its real size, unobstructed.** Storybook web puts the canvas and the controls side by side. Xcode keeps the canvas next to the code. RNSB on phone covers the story with a 25/50/75 % sheet (`UI/src/MobileAddonsPanel.tsx`), and the story does not move up to stay visible.
- **Deep links and URLs.** Web Storybook uses `?path=/story/<id>&args=k:v;k2:v2&globals=…`, with a restricted character set for XSS safety (Storybook docs "Args"; `research/01-core-storybook.md` §1.8). Widgetbook puts knobs in the URL. RNSB only takes `?STORYBOOK_STORY_ID=` (`View.tsx` L398-410) and never writes args back (`setQueryParams` is a no-op).
- **Hot reload preserves the selection and arg state.** Xcode and Compose re-render in place. RNSB keeps the view in `globalThis.view` across Fast Refresh but re-runs `prepareStories` and `createPreparedStoryMapping` for every story on every update (`Start.tsx` L220-236).

---

## 2. Performance first principles

### 2.1 Constraints that come from NitroUI

| Fact | Source | Consequence |
|---|---|---|
| Dev: Rolldown `dev()` engine, one ESM bundle (`app.js`), `codeSplitting:false`, `devMode.lazy:false`, HMR patches over a socket | `packages/bundler/src/dev.ts` L60-140 | No lazy chunks. Deferral must happen at *evaluation* time inside the bundle |
| `import()` is rewritten to a rejected Promise; "Hermes can't parse `import()`" | `bundler/src/removeRuntimeImports.ts` | The `importFn` cannot use dynamic import. Use sync lazy thunks |
| The plugin list is fixed (`clientRuntime, inlinePlatform, nativeAssets, optimizeNitroReexports, reactCompiler?, refreshPlugin`) and there is no user plugin hook | `dev.ts` L68, `buildOptions.ts` | Story discovery must be a **codegen step that writes a real file** (like RNSB's `storybook.requires.ts`), or an upstream "user plugins" hook |
| Release: React, the reconciler and the renderer are compiled to native code with Static Hermes; app code ships as Hermes bytecode | `docs/content/docs/builds.mdx` | Unevaluated module factories cost only bytecode size (Hermes loads bytecode lazily **(guess: standard Hermes behaviour, not verified for NitroUI's loader)**). Evaluating thousands of modules at boot is the real cost |
| React Compiler runs before refresh | `dev.ts` L66 | Memoisation is mostly automatic; still isolate subscriptions (§2.5) |
| One React root per `ViewController`; concurrent root (tag 1) | `nitro-ui-renderer/src/renderRoot.ts` | Chrome and story can be separate roots; `startTransition` is available |
| `List` = UICollectionView/RecyclerView with typed renderers, stable keys, `replaceData` diffing; "binding runs synchronously on the main thread" | `docs/content/docs/components/list.mdx` | Sidebar rows must be cheap; give rows fixed heights |
| `nitro-mmkv` package in the monorepo | `packages/nitro-mmkv/src/MMKV.nitro.ts` | Synchronous persistence at boot |

### 2.2 Lazy story loading without `import()`

Generated `storybook.generated.ts`, written by `storybook-nitroui` codegen at dev start, on file add/remove and at release build:

```ts
// 1. Index: computed in Node by csf-tools `loadCsf` + `userOrAutoTitleFromSpecifier` + `toId`
//    (same as Storybook's StoryIndexGenerator and RNSB's buildIndex.ts). Plain data, no imports.
export const index = { v: 5, entries: { 'button--primary': { id, title, name, importPath, tags, type: 'story' }, /* … */ } }
// Optional: precomputed search haystack and the flattened tree rows for the sidebar.
export const sidebarRows = [/* {type:'group'|'component'|'story', key, depth, label, storyId} */]

// 2. Lazy import map: thunks, never called at module evaluation.
export const importers: Record<string, () => Promise<unknown>> = {
  './src/Button.stories.tsx': () => Promise.resolve(require('./src/Button.stories.tsx')),
  // …
}
```

- **Does `require()` of an ESM module defer evaluation in Rolldown?** esbuild wraps any ESM module reached by `require()` in a lazy `__esm` initialiser that runs on first call, together with its static imports. Rolldown follows esbuild's interop model (`__toCommonJS`/`init_*` wrappers). **(guess; verify on NitroUI's Rolldown 1.3.4 by bundling 2 stories and checking that `init_` is only called from the thunk.)** If a component module is also imported eagerly by the app, it is evaluated at boot anyway. That is fine, since the app needs it.
- **Fallback if Rolldown hoists:** emit each story file's default and named exports behind a generated wrapper module (`export const load = () => …`) or enable `output.strictExecutionOrder` **(guess at availability)**. Worst case, ask Margelo for a bundler option to wrap matched modules lazily. It is a small change because their dev engine already has a module registry for HMR (`bundler/src/client/hmr.ts`).
- **Then `importFn = (path) => importers[path]()`** is a real lazy loader, and core's `PreviewWithSelection`/`StoryStore` load only the CSF file of the selected story (`loadCSFFileByStoryId`). This matches web Storybook 7+ exactly. The index never comes from evaluating modules.
- **Index staleness in dev:** the codegen watches story globs. When a file is added, removed or edited, it re-parses **only that file** and rewrites the generated module. Rolldown HMR then patches it, and the runtime calls core's `onStoriesChanged({importFn, storyIndex})`. Titles and exports in a parsed file can change on every edit, so re-parse on change (csf-tools parse ≈ 1-5 ms per file **(guess)**).
- **The static-analysability contract** (same as Storybook 7 and Ladle): `title` must be a string literal or derived automatically, and exports must be statically named. `storiesOf` is out. This is the price of lazy loading, and it is worth it.

### 2.3 What RNSB does that costs time, and our replacement

| RNSB cost | Where | Scales with | Replacement |
|---|---|---|---|
| `generate()` rewrites `storybook.requires.ts` every time the Metro config loads | `RN/scripts/generate.js` | config loads | Write only on change (content hash) |
| `req(filename)` for every story file at boot: evaluates every story module and its entire component tree | `RN/src/prepareStories.ts` | files × module graph | Static index + lazy thunks (§2.2) |
| Per-export loop calls `req(filename)` again and rebuilds the map: O(exports²) per file | `prepareStories.ts` (RN notes §1.3) | exports² | Gone (no runtime indexing) |
| `createPreparedStoryMapping`: `loadStory` for **every** story (argTypes enhancers, `inferControls`, React docgen extraction) before the UI shows, so that `api.store().fromId()` can be sync | `View.tsx` L269-277, L396 | stories | Prepare the selected story only. Keep an LRU of ≈ 20 prepared stories. Prefetch next/previous on idle. The panel API is async or subscribes to `STORY_PREPARED` |
| Same mapping repeated on every Fast Refresh | `Start.tsx` L220-236 | stories × edits | Invalidate only stories whose `importPath` is in the HMR update; keep the arg deltas of the current story |
| Index → manager `API_IndexHash` (`transformStoryIndexToStoriesHash`) at runtime | `View.tsx`, `COMMON/src/util/StoryHash.ts` | stories | Precompute the flattened tree rows in codegen |
| Full UI tree rendered with `.map` (not virtualised) inside a JS bottom sheet | `UI/src/Tree.tsx` L307, `UI/src/MobileMenuDrawer.tsx` | visible nodes | Native `List` with typed rows |
| Startup storage read is async and retried after 100 ms | `View.tsx` L222-226 | — | MMKV synchronous read |
| Every control keystroke emits; with websockets each emit is JSON-serialised; `useDebounceCallback` exists but is unused | `CTRL/src/types/Text.tsx`, `RN/src/patchChannelForRN.ts`, RN notes §3.2 | keystrokes | §2.5 |
| The whole `storybook` core (preview-api, manager-api, channels, csf, react argtypes) ships in the bundle | RN notes §5 | — | Import only `storybook/internal/preview-api` + `csf`. Do not import `manager-api` on device. Check bundle size of `PreviewWithSelection` **(guess: preview-api alone is a few hundred KB minified)** |
| `FEATURES` crash with `inlineRequires` (#941); telemetry on by default | RN notes §4-5 | — | Define `FEATURES` in the generated module before anything else imports core |

### 2.4 Cold-start budget (proposal; numbers are targets, not measurements)

| Phase | Target (mid-range Android, release) | Notes |
|---|---|---|
| Native launch → JS bundle evaluated (app baseline) | unchanged | Storybook must add ≈ 0 to app modules evaluated eagerly |
| Storybook runtime init (core preview-api, channel, generated index object for 1 000 stories) | ≤ 30 ms | Index ≈ 150-250 bytes per entry, so 1 000 entries ≈ 200 KB of literals **(guess)**; Hermes bytecode literal objects are cheap |
| Restore state (MMKV sync: last story, args, globals) | ≤ 2 ms | |
| Load + prepare the **one** selected story (eval its CSF file + component graph, enhancers, docgen) | ≤ 50 ms typical | Dominated by the component's own module graph |
| First story frame | ≤ app's own first-frame + 80 ms | Render the canvas **before** mounting the sidebar list. Mount the sidebar on the next frame or when it becomes visible (it is off-screen on phone anyway) |
| Sidebar ready (1 000 rows) | ≤ 16 ms after mount | Recycled list, fixed row heights |
| Search keystroke over 5 000 entries | ≤ 4 ms | Substring/fuzzy over a precomputed lowercase haystack; microfuzz (used by RNSB) is fine at this size **(guess)** |

Add a built-in "Storybook timings" readout (index size, time to first story, prepare time per story), like Expo dev tools, so regressions are visible. RNSB has no timing instrumentation.

### 2.5 Isolating re-renders and the control-change path

```
 Controls root (React root A)                 Story root (React root B)
 ┌──────────────────────┐   argsStore.set()   ┌──────────────────────────────┐
 │ Native Slider (Nitro)│ ──────────────────▶ │ useSyncExternalStore(args)   │
 │ local optimistic val │   (in-process, sync)│ startTransition(render story)│
 └──────────────────────┘                     └──────────────────────────────┘
           │ channel.emit(UPDATE_STORY_ARGS)  (same tick; core keeps ArgsStore authoritative)
           └─▶ remote transport only if a client is connected, coalesced to ≤ 1 msg/frame
```

- **The source of truth stays core's `ArgsStore`** (so `mapping`, `if`, validation and reset behave as in web). The UI reads `unmappedArgs` like RNSB's `CTRL/src/hooks.ts`. The UI keeps an **optimistic local value** in each control, so the thumb or text never waits for a round trip through core.
- **Story re-render** is triggered by core's `renderToCanvas` → we set the story context in a store that only root B subscribes to, and apply it inside `startTransition`. Root A (sidebar, toolbar, controls) does not re-render when args change, except the one row whose value changed.
- **Rates:** slider emits ≤ 1 per frame (native `UISlider` `.valueChanged` with `isContinuous`; Compose `Slider.onValueChange`). Text emits per keystroke locally, commits to core at 100-150 ms debounce or on blur/return. Colour: live while dragging in the picker, committed on close. Object/JSON: commit on valid parse only.
- **Remote:** no `JSON.stringify` of args or actions on the hot path unless a socket client is attached. Action payloads that contain native views or synthetic events get snapshotted lazily (RNSB's `patchChannelForRN.ts` sets `maxDepth = 5`) only when sent.
- **Story view identity:** key the story root's content by story id (RNSB does this in `StoryView.tsx`), but **not** by args, so changing args never remounts native views. This matters more in NitroUI than in DOM because remounting a UIKit view tree is expensive and loses scroll and focus.
- **Story errors** stay in the story root's error boundary. The chrome never crashes. Show the error natively in the canvas (title, message, component stack) with a "Copy" action.

### 2.6 Persistence

Key layout in MMKV (namespace `sbnui:`):

| Key | Value | Notes |
|---|---|---|
| `lastStoryId` | string | deep link > `initialSelection` > last > first `dev` story (same order as RNSB `View.tsx` L396-430) |
| `args:<storyId>` | JSON **delta** from `initialArgs` | Restore by emitting `UPDATE_STORY_ARGS` after `STORY_PREPARED`; discard keys no longer in argTypes; visual "modified" dot on rows |
| `globals` | JSON | theme, locale, text size, RTL, background, viewport |
| `tree:expanded`, `recent`, `pinned` | arrays | |
| `ui:layout` | sheet detent, inspector visible, sidebar width | |

Also accept **URL-style state** in deep links, using web Storybook's format: `nitroui-sb://story/button--primary?args=label:Hi;size:large&globals=theme:dark`. This lets copy-link round-trip with the web manager and with agents.

---

## 3. Native UX design

### 3.1 Shell: Split.Navigator (sidebar / detail / inspector)

NitroUI already provides the platform-correct container: `createSplitNavigator` → `UISplitViewController` on iOS and a list-detail layout on Android. It has an `inspector` option that is "a column at the trailing edge when there is room, a sheet when there is not", with `useSplitView()` `showInspector/hideInspector` (`docs/content/docs/navigation/components/split-navigator.mdx`). On Android it shows two panes at ≥ 600 dp width and ≥ 480 dp height. This is Material 3's list-detail canonical layout (`ListDetailPaneScaffold`) plus a supporting pane (`SupportingPaneScaffold`); see developer.android.com list-detail and supporting-pane guides.

Routes: `Sidebar` (tree + search) → `Story` (canvas; `getId = storyId`) with `options.inspector = <Inspector/>` (Controls · Actions · Notes · Environment).

### 3.2 iPad / Android tablet / unfolded foldable (regular width)

```
┌───────────────┬──────────────────────────────────────┬────────────────────┐
│ 🔍 Search      │ Button / Primary        [◐][Aa][🌐][⋯] │ Controls   Actions │
│ ▸ Forms        │                                      │ label   [Hello   ] │
│ ▾ Button       │                                      │ size    [Medium ▾] │
│   • Primary  ◀ │           ┌──────────────┐           │ disabled      (○ ) │
│   • Secondary  │           │   Hello      │           │ color   ■ #0A84FF ▸│
│   • Disabled ● │           └──────────────┘           │ radius  ──●──── 8  │
│ ▸ Card         │                                      │ ─────────────────  │
│ ▸ List         │                                      │ Reset all          │
│ ★ Pinned       │  [◀ prev]                 [next ▶]   │                    │
└───────────────┴──────────────────────────────────────┴────────────────────┘
 sidebar (system)          detail: canvas                 inspector column (iOS 26+ / Android ≥ minDetailWidth)
```

- The toolbar in the detail's nav bar holds **globals**: colour scheme, text size, locale, RTL, background, viewport. On iOS these are `UIBarButtonItem`s with a `UIMenu` (pull-down, inline checkmarks); on Android they are top app bar actions plus an overflow `DropdownMenu`. RNSB has no globals toolbar at all (RN notes §4).
- **Hardware keyboard on iPad** (`UIKeyCommand`, shown in the ⌘ overlay): ⌘F search, ⌘↑/⌘↓ previous/next story, ⌘⌥I toggle inspector, ⌘R reset args, ⌘\ toggle sidebar. Ladle and web Storybook have equivalent shortcuts; no on-device tool does.
- **Pre-iOS 26** the inspector is always a sheet (doc note). Fallback: use `sidebarBesideDetail` plus our own trailing column inside the detail **(design choice)**.
- ● dot = story has modified args (persisted).

### 3.3 Phone (compact width)

```
Sidebar (stack root)                Story (pushed)                      Story + Controls (undimmed medium sheet)
┌──────────────────────┐            ┌──────────────────────┐            ┌──────────────────────┐
│ Stories        [⋯]   │            │ ‹ Button   Primary ⋯ │            │ ‹ Button   Primary ⋯ │
│ 🔍 Search stories    │  tap row   │                      │  tap ⚙︎    │   ┌──────────────┐   │ ← canvas re-centres in
│ RECENT  Primary ›    │ ─────────▶ │   ┌──────────────┐   │ ─────────▶ │   │   Hello      │   │   the visible area above
│ ▾ Button             │            │   │   Hello      │   │            │   └──────────────┘   │   the sheet (inset = sheet
│   Primary          › │            │   └──────────────┘   │            ├──────── ━━━ ─────────┤   height), still interactive
│   Secondary        › │            │                      │            │ Controls │ Actions   │
│ ▸ Card               │            │ [◐] [Aa] [🌐] [⚙︎ Controls] │      │ label   [Hello     ] │
└──────────────────────┘            └──────────────────────┘            │ size    [Medium   ▾] │
                                       bottom toolbar (iOS) /            │ disabled        (○ ) │
                                       bottom app bar (Android)          └──────────────────────┘
```

- **The controls sheet must be non-modal at its lower detents.** iOS: `UISheetPresentationController` `detents = [.custom(≈ 0.4), .medium(), .large()]`, `largestUndimmedDetentIdentifier = .medium`, `prefersScrollingExpandsWhenScrolledToEdge = false`, `prefersEdgeAttachedInCompactHeight = true` (Apple docs; WWDC21 "Customize and resize sheets in UIKit"). The story underneath stays tappable, so you can edit args and press the button at the same time. Android: a **standard (non-modal) bottom sheet** (`BottomSheetScaffold` / `BottomSheetBehavior` with `STATE_HALF_EXPANDED`), not `ModalBottomSheet`, because the modal one adds a scrim and blocks the content.
  - NitroUI status: the inspector sheet is `[.medium(), .large()]` and probably dimmed at all detents (UIKit's default when `largestUndimmedDetentIdentifier` is nil), and screen sheets are `presentation:'modal'` (`StackNavigationOptions.ts` L19-27). **Ask upstream for an `inspectorSheetUndimmedDetent` (or a sheet option `largestUndimmedDetent`), and on Android a standard-sheet mode for the inspector**, or render our own Nitro sheet module for this one view.
- **Keep the story visible while editing:** listen to the sheet's detent and height changes, and set the canvas's bottom content inset so a `centered` story re-centres in the remaining area. For `fullscreen` stories the canvas scrolls instead. Neither RNSB UI does this.
- **Landscape phone:** compact height. Show controls in a trailing column inside the detail (≈ 40 % width), not a sheet. NitroUI's Android split keeps one stack in phone landscape (< 480 dp tall).
- **Story-to-story navigation without the sidebar:** previous/next buttons in the toolbar, and on iOS a horizontal swipe on the nav bar title area. The interactive-pop edge swipe stays "back to sidebar". Long-press the title for a `UIMenu` of sibling stories (same component), the way Safari's back button lists history.
- **Full-screen mode:** a toolbar button or `parameters.layout:'fullscreen'` hides the bars (`hideFullScreenButton`/`storybookUIVisibility` in RNSB are the precedents). A two-finger triple-tap or shake restores them.

### 3.4 Sidebar details

- **Search:** iOS `UISearchController` in the nav bar (`hidesSearchBarWhenScrolling = false`, scope buttons `All · Pinned · Modified`, and **search tokens** for `tag:` filters). Android: M3 `SearchBar` docked at the top expanding to `SearchView` **(both need a NitroUI header-search option or our own Nitro view; nitro-ui-navigation has no header search today: grep found none)**. Results are a flat list with breadcrumb subtitles `Forms / Button`. Match highlighting is done with attributed text.
- **Rows:** iOS `UIListContentConfiguration.sidebarCell()` style, Android M3 `ListItem`. Use a disclosure chevron for components, a leading SF Symbol / Material icon per node type, and the "modified args" dot. Keep fixed heights for `List` performance.
- **Context menu on a story row** (`UIContextMenuInteraction` / long-press M3 menu): Open, Open in new window (iPad multi-window scene), Pin, Copy story ID, Copy deep link (`nitroui-sb://…` and the web Storybook URL), Reset saved args, Show in companion.
- **Swipe actions:** leading = Pin, trailing = Reset args (only when modified). Android has no system swipe-actions idiom in M3 lists, so skip it there and rely on the long-press menu.
- **Sections:** Recent (last 5), Pinned, then the tree. Tags filter (`dev`, `!autodocs`) via a filter menu, mirroring web Storybook's tag filter.
- **Collapsing:** state lives in a store keyed by node id (recycled cells, per NitroUI `List` guidance). Use `replaceData(rows, true)` for animated expand/collapse.

### 3.5 Environment (globals) applied natively

| Global | iOS mechanism (per-subtree) | Android mechanism (per-subtree) | Notes |
|---|---|---|---|
| Colour scheme | `overrideUserInterfaceStyle` on the canvas VC/view, or `traitOverrides.userInterfaceStyle` (iOS 17+) | `Configuration.uiMode` night bits via `createConfigurationContext`; Compose `LocalConfiguration` | NitroUI `Appearance` is app-wide (`nitro-ui-renderer/src/Appearance.ts`); we need the canvas-scoped version |
| Dynamic Type / font scale | `traitOverrides.preferredContentSizeCategory` | `Configuration.fontScale` | Like Xcode Variants and Compose `fontScale`. The system controls scale too, which a JS theme cannot do |
| Layout direction (RTL) | `semanticContentAttribute = .forceRightToLeft` on the subtree; `traitOverrides.layoutDirection` | `View.layoutDirection = RTL` / `Configuration.setLayoutDirection` | Yoga/Starlight direction also has to flip: check NitroUI layout `direction` support **(guess)** |
| Locale | Mostly app-level (`Bundle` language). Per-subtree only for formatters we pass via context (`Intl`, date/number) | `Configuration.setLocales` in a config context | Offer "app restart with language" as a fallback, like Xcode's Device Settings → Language |
| Increased contrast, bold text, reduce motion | `traitOverrides.accessibilityContrast`, `legibilityWeight`; reduce motion has no trait (app-level) | `Configuration` / font weight adjustment (API 31+) | Xcode Variants include Contrast |
| Viewport | Constrain the canvas frame (width × height presets: iPhone SE, 16, iPad mini split widths 320/375/…) and set `horizontalSizeClass` via `traitOverrides` | Fixed-size container + `Configuration.screenWidthDp/smallestScreenWidthDp` | Device *frames* (bezels) add little on a real device. Widgetbook deprecated its device-frame addon in favour of a Viewport addon |
| Background | Canvas background colour | same | RNSB `features.ondeviceBackgrounds` is globals-based; keep its parameter shape |

**This needs one native Nitro view, `EnvironmentContainer`**, that applies these overrides to its subtree and reports trait changes so JS contexts (theme hooks) update. On Android, the views of the subtree must be inflated with the overridden `Context`, so changing it may require remounting the story root **(guess at NitroUI Android view creation)**. Expose it to decorators too, so `parameters.environment` can pin values per story, like Xcode `#Preview(traits:)`.

**Variant grid ("Matrix") mode, borrowed from Xcode Variants, Compose multipreview and Histoire variants:** render the same story N times in a scrollable grid, one per environment value (light/dark, 3 text sizes, LTR/RTL), each in its own `EnvironmentContainer`. Use it only on tablets, behind a toolbar toggle. Cost is N story renders, so limit to about 6.

---

## 4. Control types → native widgets

NitroUI has none of these widgets (see the correction above), so each row names the platform widget we would wrap as a Nitro view. Where a widget is used inside a list row, use the platform's own form idioms: iOS inset-grouped `UICollectionView` list cells with `UIListContentConfiguration.valueCell()`, Android M3 `ListItem` with trailing content.

| SB control | iOS | Android | Notes / web-parity details |
|---|---|---|---|
| `boolean` | `UISwitch` trailing in the row | M3 `Switch` | `undefined` → show a "Set" text button, like web's "Set boolean"; per-row reset |
| `number` | `UITextField` `.decimalPad` + an input accessory toolbar with `−` (sign), Done, and a `UIStepper` when `step` is set | `OutlinedTextField` `KeyboardType.Decimal` + tonal −/+ icon buttons with hold-to-repeat | Honour `min/max/step` (RNSB ignores them). Empty → `undefined` (web), not `0` |
| `range` | `UISlider` (`isContinuous`) + value label; tap the value to type exactly | M3 `Slider` (steps when `step` is set) + value text | ≤ 1 emit per frame; haptic tick at each step (`UISelectionFeedbackGenerator`) |
| `text` | `UITextField`; switch to `UITextView` when `control.multiline` or the value contains `\n` **(our extension)** | `OutlinedTextField` / `TextField(TextFieldState)` | `maxLength`; local echo, debounced commit |
| `select` | `UIButton` with `showsMenuAsPrimaryAction` + `UIMenu` of `UIAction`s (`.singleSelection`), i.e. a pop-up button | `ExposedDropdownMenuBox` (read-only field + menu) | Labels as a record keyed by option (web semantics; RNSB is inconsistent). Add a "—" item for `undefined`. Over about 15 options: push a searchable list screen instead of a menu |
| `multi-select` | Push a list screen with checkmark accessories (iOS has no multi-select menu that stays open, **(guess: `UIMenu` `.keepsMenuPresented` exists since iOS 16 for attributes; verify)**). Summary in the row's secondary text | Exposed dropdown with checkbox rows that stays open, or a full-screen dialog list | Keeps option order |
| `radio` | Inline section of checkmark rows (as in Settings.app) | Radio button rows (`RadioButton` + `selectable` row semantics) | Over 6 options → behave like `select` |
| `inline-radio` | `UISegmentedControl` (≤ 4-5 short options), else as `radio` | M3 `SingleChoiceSegmentedButtonRow` (≤ 5), else chips | |
| `check` | Checkmark rows (multiple) | `Checkbox` rows | Honour `table.readonly` |
| `inline-check` | Toggle-style capsule buttons in a wrapping flow (iOS has no chip; use `UIButton.Configuration.gray()` with selected state) | M3 `FilterChip` in a `FlowRow` | |
| `color` | `UIColorWell` in the row (opens the system `UIColorPickerViewController`: grid, spectrum, sliders, hex, eyedropper, opacity) + a horizontal row of `presetColors` swatches. `UIColorPickerViewController` has its own "saved colours", so feed presets as swatches in our row | No system colour picker. Draw one in Compose (HSV square + hue + alpha sliders + hex field) **(conflicts with "never draw an imitation", but there is nothing to imitate on Android)**, plus a preset swatch row | Keep the web string format of the original value (hex vs `rgba()` vs `hsl()`). `startOpen` opens the picker on panel mount |
| `date` | `UIDatePicker` `.compact` in the row (inline calendar popover), mode `dateAndTime` | M3 `DatePickerDialog` then `TimePickerDialog` (two steps, platform norm) | **Store a number timestamp** like web (RNSB stores a `Date`). "Clear" action for `undefined` |
| `object` | Row shows a one-line summary (`{3 keys}` / `[5 items]`). Tap pushes a **tree editor**: nested inset-grouped list, primitive leaves edited in place with the controls above (string, number, boolean), add/remove/reorder via edit mode and swipe-to-delete; toolbar toggle to **Raw JSON** (`UITextView`, monospaced, `smartQuotesType = .no`, `smartDashesType = .no`, validation banner) | Same structure: nested `LazyColumn`; Raw JSON in `BasicTextField` with monospace and `KeyboardOptions(autoCorrect=false)` | Smart quotes are the classic iOS JSON bug: RNSB replaces them after the fact, so turn them off at the source. Commit only on valid parse. Functions, Dates and `undefined` in the value: show them read-only with a type badge instead of losing them silently |
| `file` | `UIDocumentPickerViewController` (or `PHPickerViewController` when `accept` is `image/*`). The value is a **file URL string array** (web gives blob URLs) | `ActivityResultContracts.OpenDocument` / `PickVisualMedia` → content URI | The native URL/URI is usable by NitroUI `Image`. Also offer "Sample files" bundled with the story (`parameters.files`) since device file pickers are clumsy |
| *(no control / function)* | Read-only row "function → logged to Actions" | same | Matches `argTypesRegex`/`fn()` behaviour |

Panel-level parity items (web Storybook behaviour; RNSB lacks most of them, RN notes §3): per-row reset and "modified" marker, `sort` (`alpha`, `requiredFirst`), `expanded` descriptions/defaults/types (show the description as the row's secondary text and the type/default in a long-press "Info" popover), `include`/`exclude`, `if` conditions evaluated against **real globals**, grouping by `table.category`/`subcategory` as list sections, `presetColors`, `disableSaveFromUI` (N/A), **named arg presets** (Werkbank's knob presets: save the current args as "Long label, disabled" under the story's ⋯ menu).

---

## 5. Desktop / remote companion, agents and MCP

**Is it worth it?** Yes, as a second surface, but build it after the on-device UI, and lead with an agent API rather than a full web manager.

| Use case | Need a companion? | Best shape |
|---|---|---|
| Developer editing args while looking at a phone on the desk | Useful: a big keyboard and screen for text/JSON, and the phone shows the story full-screen with no sheet | Browser page served by the dev server (like Expo dev tools plugins, which open in a browser window and talk over the dev socket) |
| Designer/QA review on several devices at once | Very useful: one controller broadcasting `SET_CURRENT_STORY`/`UPDATE_GLOBALS` to N devices (RNSB's channel server is a dumb relay to all other clients) | Same page, device list with "follow" toggles |
| Coding agent iterating on a component | **Most valuable**: the agent cannot tap a phone reliably but can call tools | MCP server in the dev server process |
| Visual regression / screenshots | Yes | `select-story-sync` style endpoint (RNSB `RN/src/metro/selectStorySyncEndpoint.ts`: emit, wait ≤ 1 s for `storyRendered`) + native screenshot of the canvas view |
| Web Storybook manager driving the device | Cheap interop if we keep core channel events | Optional; web manager UI does not know about device environments, so it can only partly control them |

**MCP tool surface (proposal),** modelled on Storybook's own `@storybook/addon-mcp` (served at `/mcp` on the dev server, with docs/dev/test toolsets and a components manifest built from static CSF analysis plus prop extraction; storybook.js.org/docs/ai/mcp) and RNSB's experimental `/mcp` (`RN/src/metro/mcpServer.ts`):

- `list_stories(query?, tags?)` → from the **static index** (no device needed).
- `get_story(id)` → argTypes, args, parameters (from the device after prepare, or from the manifest if offline).
- `select_story(id, args?, globals?, device?)` → waits for the render commit, returns `{rendered, errors}`.
- `set_args`, `reset_args`, `set_globals(theme, textSize, locale, rtl, viewport)`.
- `screenshot(device?, scope:'canvas'|'screen')` → PNG of just the canvas view, rendered natively (`UIGraphicsImageRenderer` / `View.drawToBitmap`), so no simulator tooling is needed and real devices work.
- `matrix_screenshots(id, environments[])` → the §3.5 variant grid as N images.
- `get_actions(since?)` → logged actions for the current story.
- `get_render_timing(id)` → prepare/render ms, useful for agents chasing performance.

Requirements this puts on the core: (1) a **commit-accurate `STORY_RENDERED`**: RNSB fires it before React commits **(RN notes §1.1, guess there)**. Ours should resolve after the story root's commit plus one native layout pass. (2) A device registry in the dev server (id, platform, model, app version), so tools can target a device. (3) Auth: the dev socket binds to the LAN, so add a per-session token printed in the terminal before exposing any `set_*` tools beyond localhost.

**Transport:** NitroUI has `fetch` and WebSocket (`docs/content/docs/runtime.mdx`, `nitro-networking`), and its own dev server is Bun on `NITRO_DEV_SERVER_URL` (default 8081, `bundler/src/config.ts`). Running the Storybook relay as a route on that same server, if upstream allows extensions, avoids a second port (RNSB uses 7007). Otherwise run a sidecar Bun server.

---

## 6. Open questions to settle by prototype

1. Does Rolldown 1.3.4 defer evaluation of an ESM module reached only through `require()` inside a thunk, in both the dev engine and the release build? This decides §2.2.
2. Can NitroUI host two React roots in one screen: a story root inside a child VC of the detail screen, and a chrome root? `renderRoot` takes a `ViewController`, so probably yes **(guess)**.
3. Upstream asks to Margelo: undimmed inspector sheet detent and an Android standard (non-modal) sheet; header search bar option; user bundler plugins or a "lazy module" marker; a dev-server route extension point.
4. Android: can a subtree get a different `Configuration` (font scale, night, locale, RTL) without recreating the Activity, given how NitroUI creates views? This decides whether environment switching is live or needs a remount of the story root.
5. Measure: index literal size and parse cost for 1 000 / 5 000 stories under Hermes bytecode; first-story time against an RNSB build of the same stories.

---

## Sources

Local:
- RNSB: `packages/react-native/src/{View.tsx,Start.tsx,prepareStories.ts,patchChannelForRN.ts,metro/buildIndex.ts,metro/channelServer.ts,metro/selectStorySyncEndpoint.ts,metro/mcpServer.ts}`, `packages/react-native-ui/src/{Tree.tsx,MobileMenuDrawer.tsx,MobileAddonsPanel.tsx}`, `packages/react-native-ui-lite/src/Tree.tsx`, `packages/ondevice-controls/src/**`; `research/rn-context/react-native-storybook.md`.
- NitroUI: `packages/bundler/src/{dev.ts,buildOptions.ts,removeRuntimeImports.ts,config.ts}`, `packages/nitro-ui-renderer/src/{index.ts,renderRoot.ts}`, `packages/nitro-ui-navigation/src/{StackNavigationOptions.ts,NativeScreenHost.ts}`, `packages/nitro-ui-navigation/Sources/NitroUINavigation/{HybridNavigationSplit.swift,HybridNavigationScreen.swift}`, `packages/nitro-mmkv`, `docs/content/docs/{components/list.mdx,navigation/index.mdx,navigation/components/split-navigator.mdx,runtime.mdx,builds.mdx,native-modules.mdx}`.

Web:
- Storybook on-demand architecture: https://storybook.js.org/blog/storybook-on-demand-architecture/ ; lazy compilation: https://storybook.js.org/blog/storybook-lazy-compilation-for-webpack/ ; args URL format: https://storybook.js.org/docs/writing-stories/args ; MCP/manifests: https://storybook.js.org/docs/ai/mcp/overview , https://storybook.js.org/docs/ai/manifests , https://storybook.js.org/addons/@storybook/addon-mcp
- Ladle: https://ladle.dev/blog/introducing-ladle , https://ladle.dev/blog/ladle-v3 , https://ladle.dev/docs/
- Widgetbook: https://docs.widgetbook.io/knobs/overview , https://docs.widgetbook.io/knobs/custom-knob , https://pub.dev/packages/widgetbook/changelog , https://docs.widgetbook.io/cloud/reviews ; Werkbank: https://pub.dev/documentation/werkbank/latest/topics/Knobs-topic.html
- Xcode previews: https://developer.apple.com/documentation/xcode/previewing-your-apps-interface-in-xcode , https://developer.apple.com/documentation/xcode/interacting-with-previews-in-the-canvas , https://developer.apple.com/videos/play/wwdc2024/10135/ , https://developer.apple.com/forums/thread/761439
- Compose previews: https://developer.android.com/develop/ui/compose/tooling/previews ; adaptive layouts: https://developer.android.com/develop/ui/compose/layouts/list-detail , https://developer.android.com/develop/adaptive-apps/guides/build-a-supporting-pane-layout , https://android-developers.googleblog.com/2024/09/jetpack-compose-apis-for-building-adaptive-layouts-material-guidance-now-stable.html
- Showkase: https://github.com/airbnb/Showkase , https://medium.com/airbnb-engineering/introducing-showkase-a-library-to-organize-discover-and-visualize-your-jetpack-compose-elements-d5c34ef01095
- Playbook: https://github.com/playbook-ui/playbook-ios ; SnapshotPreviews/PreviewGallery: https://github.com/EmergeTools/SnapshotPreviews-iOS
- Sheets: https://developer.apple.com/documentation/uikit/uisheetpresentationcontroller , https://developer.apple.com/wwdc21/10063 , https://www.danielsaidi.com/blog/2022/06/21/undimmed-presentation-detents-in-swiftui
- Histoire: https://blog.logrocket.com/histoire-component-stories/ ; Lookbook params: https://deploy-preview-160--lookbook-docs.netlify.app/guide/previews/params (a docs preview build; the canonical repo is lookbook-hq/lookbook, which I did not open)
- Expo dev tools plugins: https://docs.expo.dev/debugging/devtools-plugins/ ; Radon IDE: https://radon.swmansion.com/features
