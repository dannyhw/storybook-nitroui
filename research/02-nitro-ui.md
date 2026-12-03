# 02 · NitroUI deep dive (for storybook-nitroui)

Source: [`margelo/nitro-ui`](https://github.com/margelo/nitro-ui) `main` = `v0.3.0` (`0cfda909`, 2026-12-02). Paths below are relative to that repo unless absolute. The nitro-ui.com docs are built from `docs/content/docs/**` in the same repo (`docs/package.json` name `nitro-ui-docs`), so the repo docs and the website match. **[guess]** marks inference I did not confirm in code or on a device.

---

## TL;DR for the design

- **The runtime is one Hermes VM on the main thread.** React commits synchronously into UIKit and Android views. There are no worker threads, so every JS cost is UI-thread cost.
- **This is a small renderer.** The built-in host components are View, Text, TextInput, Image, ScrollView/ScrollViewContent, List, and MaskedView. Navigation adds Stack, Tabs, Split with an inspector, and modal sheets with detents. Glass adds Liquid Glass. **There is no Switch, Slider, Stepper, Picker, DatePicker, ColorWell, SegmentedControl, Button, Menu, Popover, Toolbar, SearchField, grouped list, or accessibility props.** We would have to write all of these as native views. `registerView` plus a Nitro view spec is a clean, supported path for that.
- **The bundler is Rolldown 1.3.4, not Metro and not a Vite dev server.** A Bun HTTP server drives it through `rolldown/experimental` `dev()`. The plugin list is hard-coded, so apps get no plugin or config hook. There is no `require.context` or `import.meta.glob`, and Hermes can't parse `import()`. Rolldown inlines lazy `() => import(x)` thunks when `codeSplitting: false`, and `nitro-ui-harness` already relies on that (see §2).
- **The best integration point is our own dev server.** `nitro-ui-harness` is the precedent: it runs its own Bun and Rolldown server, speaks the same `/client.js` and `/app.js` protocol, and builds a virtual entry from discovered files with lazy loaders. The app's Debug launcher can open any server URL (`-NitroUIDevServerURL`). A `storybook-nitroui` server could do the same, adding a story-index virtual module, CSF and docgen transforms, and a Storybook channel WebSocket. It would reuse `nitro-ui-bundler/internal`, which is explicitly *not* a public API.
- **Exclusion from production works on the JS side** if the Storybook entry is separate from the app entry. Native modules can't be made Debug-only, because only `dependencies` and `optionalDependencies` are linked, and into every configuration.
- **Maturity is low.** The first commit was 2026-09-16; alpha.15 shipped on 2026-11-26, and 0.1.0, 0.2.0, 0.2.1 and 0.3.0 all followed within the next week. About 40 open issues were filed in the last two days, many for exactly the controls and chrome we need (#896, #897, #900, #893, #895, #838, #894, #499).

---

## 1. Architecture: runtime, threading, renderer, JS environment

### Runtime and threading
- **iOS:** `packages/nitro-ui-runtime/Sources/NitroUIRuntimeCxx/JSRuntime.cpp` creates the Hermes runtime with `withES6BlockScoping`, `withES6Proxy(true)`, `withEnableGenerator`, `withEnableAsyncGenerators`, `withIntl(true)` and `withMicrotaskQueue(true)`. It registers core, networking, renderer and navigation HybridClasses through a hard-coded list. App modules register through the generated `NitroUIApp` package (`nitroUIRegisterAppModules()` in `packages/nitro-ui-cli/ios/NitroUI/AppDelegate.swift`).
- **Android:** `packages/nitro-ui-runtime/android/src/main/cpp/AndroidRuntime.cpp` uses the same config. "JavaScript runs on the main Looper" (`packages/nitro-ui-runtime/README.md`). `NitroActivity` keeps a retained session (Hermes, React state and views) across Activity recreation.
- **Hermes version:** `static_h` at `26fbb82fad` (`packages/nitro-hermes/README.md`), built from source. Intl is ON and the JIT is off.
- **Microtasks** are drained by `NitroUIDispatcher` (`Sources/NitroUIRuntimeCxx/NitroUIDispatcher.cpp:98`). `queueMicrotask = HermesInternal.enqueueJob` (`packages/nitro-ui-runtime/src/installGlobals.ts`).
- **All JS runs on the UI thread** (docs/content/docs/index.mdx; host-config comment "react is running on the UI thread"). List cell binding runs React synchronously during native scrolling (`docs/content/docs/components/list.mdx`, "Keep scrolling work small"). Consequence for Storybook: index processing, args and argTypes work, and controls re-renders all compete with frames. Keep them incremental.

### Renderer
- **Reconciler:** `packages/nitro-ui-renderer/src/NitroRendererHostConfig.ts`. It uses `react-reconciler@0.34.0` with React `19.3.0`.
  - `supportsMutation: true`, `isPrimaryRenderer: true`, no hydration. Microtasks are on, and `shouldAttemptEagerTransition` returns false.
  - Text is set via `shouldSetTextContent('Text')`; there are no raw text instances, and `createTextInstance` throws. **A string child outside `<Text>` throws.**
  - After each commit, `resetAfterCommit` runs a synchronous layout: `nitroLayout.NLSolve`/`NLApplyLayout` (a global layout FFI) on the root and on every portal root.
  - `detachDeletedInstance` clears gesture recognizers, and `dispose()` is disabled (TODO).
  - `injectIntoDevTools()` runs when `__DEV__`.
- **Host component registry:** `src/ViewRegistry.ts` → `registerView(type, factory, propSetters)` returns the type string as a typed component. Prop diffing lives in `updatePropsOnView`, which iterates the present keys and calls each setter with `(view, value, prev)`; removed props get `undefined`.
- **Props reach native views as plain Nitro HybridObject property sets or method calls**, made synchronously on the main thread. Examples:
  - `Text` sets `view.fontSize = …` (`src/components/Text.tsx`).
  - Layout props go to the layout engine node (`LayoutPropSetters.ts`).
  - Style goes to `setBackgroundColor`, `cornerRadius` and so on (`StylePropSetters.ts`).
  - Colors are packed `0xRRGGBBAA` numbers or CSS strings, normalized by `processColor`.
- **Typing extension:** augment `interface ViewDefinitionMap` in `nitro-ui-renderer` (`src/types/ViewPropsUpdater.ts`). Shared props are added through `interface ViewPropsExtension` (`src/ViewPropSetters.ts`).
- **Roots:**
  - `registerApp(App)` (`src/registerApp.ts`) calls `Application.registerRoot(scene => new Window(scene, controller))`.
  - `renderRoot(element, viewController)` (`src/renderRoot.ts`) creates a **new reconciler instance per root** and wraps it in `RendererContext`, `RootContext` (the ViewController) and `RootLayoutContext`. `onUncaughtError` and `onCaughtError` only `console.error`.
  - Portals: `renderer.createPortal(children, {rootView: View})` exists on the renderer object, but `RendererContext` is **not exported**. Only `List` uses portals (`src/components/List/List.tsx:236`).
- **Base view API** (`src/specs/View.nitro.ts`): frame/`getFrameInWindow`, hidden, opacity, border, corners, transforms, `animate`/`animateSpring`, gesture recognizers, `isUserInteractionEnabled`, `safeAreaInsets`, `layoutNodePtr`. **There are no accessibility or testID properties** (issue #838).

### JS environment (what Storybook code can rely on)

Installed by `packages/nitro-ui-runtime/src/installGlobals.ts` and `packages/nitro-networking/src/installNetworkingGlobals.ts`. Types are in `packages/nitro-ui-runtime/src/globals.d.ts`.

| Available | Notes |
|---|---|
| `console.*` (log, debug, info, warn, error, assert) | Native logger. warn and error are also forwarded to dev-client listeners (`addConsoleWarningAndErrorListener`, internal). |
| `setTimeout`/`setInterval`/`clear*`, `requestAnimationFrame`, `queueMicrotask`, `performance.now/timeOrigin` | Native via `nitro-ui-core`. |
| `fetch`, `Headers`, `AbortController`/`AbortSignal`, `ReadableStream` (web-streams-polyfill) | Native fetch. `AbortSignal` uses `event-target-shim` internally. |
| `URL`, `URLSearchParams` | Ada via Nitro (C++). |
| `TextEncoder`/`TextDecoder` | Hermes builtins (declared in `globals.d.ts:45`). |
| `Proxy`, `Reflect`, generators, async generators, `Intl` | Enabled in the runtime config. |
| `eval` | Works in Debug: the HMR client calls `globalThis.eval(update.code)` (`packages/bundler/src/client/hmr.ts:72`). **[guess]** It also works in Release, because the linked Hermes library includes the compiler (`nitro-hermes/README.md`) and nothing disables eval. Not verified on device. |
| `WebSocket` | **Not a global.** It is `import { WebSocket } from 'nitro-networking'`, with a non-DOM API: `addOnMessageReceivedListener`, `addOnClosedListener`, `addOnErrorListener`, `send()` returning a Promise (docs/content/docs/networking.mdx). Close code and reason are missing (#956). |

**Missing:** `window`, `self`, `document`, `location`, `navigator`, `localStorage`/`sessionStorage`, global `EventTarget`/`Event`/`CustomEvent`, `MessageChannel`, `structuredClone`, `setImmediate`, `crypto` (getRandomValues/randomUUID), `Blob`/`FormData` globals **[guess: Blob or FormData may exist inside nitro-networking but are not installed as globals]**, `atob`/`btoa`.

Other environment details:
- **`process` is a stub:** `globalThis.process = { env: "development" }`, so `process.env` is a **string** (`installGlobals.ts`). The bundler defines only `__DEV__` and `process.env.NODE_ENV` (`packages/bundler/src/buildOptions.ts`, `dev.ts`). Code like `process.env.STORYBOOK_X` silently reads `undefined`, and `'X' in process.env` throws.
- **`import()`:** Hermes can't parse dynamic `import()` (`packages/bundler/src/removeRuntimeImports.ts` comment; the bundler rewrites Rolldown's runtime `import()` to a rejected Promise). User-code `import()` only works if Rolldown inlines it (`codeSplitting: false`), as the harness does.
- **`Function.prototype.toString`:** **[guess, known Hermes behaviour]** Hermes compiles source to bytecode even when loading `.js`, and returns `function name() { [bytecode] }` without source unless a function opts into the `'show source'` directive. Release passes `-g0` to hermesc (`packages/bundler/src/release.ts:9`). Framework packages (`react`, `nitro-ui-{core,navigation,renderer,runtime}`) are AOT-compiled by Static Hermes into native code in Release (`packages/bundler/src/staticFramework.ts`, `frameworkPackages` regex). App code, including Storybook, ships as Hermes bytecode. **Do not rely on function source** for docs or actions; generate source snippets at build time (CSF plugin), as Storybook's web builders do.

### Which Storybook core code would choke **[guess where not run; verify with a smoke bundle]**

- **`storybook/preview-api`, DOM-bound parts:** `PreviewWeb`, `WebView`, `UrlStore`, `addons`/`docs` rendering, and anything doing `document.*`, `window.location` or `window.parent`. Use the renderer-agnostic pieces instead: `StoryStore`, `prepareStory`, `composeConfigs`, `normalizeStory`, `composeStory`/`composeStories`, args and argTypes enhancers, `combineArgs`, `inferControls`, `sanitize`/`toId`. Alternatively use `PreviewWithSelection` with a custom selection store and view (what RN Storybook does), but we want to avoid copying that.
- **Free `window` references** throw `ReferenceError`. `@storybook/global` resolves to `globalThis`, which is fine. Plan a tiny shim (`globalThis.window ??= globalThis`) as a fallback, and ideally avoid it.
- **`process.env` as a string:** set `globalThis.process.env = {...}` in our entry or `define` keys in our own build.
- **Channels:** `storybook/internal/channels` `WebsocketTransport` expects a browser `WebSocket` (`onmessage`, `readyState`). Write an adapter over `nitro-networking`'s `WebSocket`, or a custom `ChannelTransport`. `PostMessageTransport` is useless here.
- **`telejson`** (channel serialization) serializes functions via `toString`. Source is unavailable (see above), so keep `allowFunction: false`, which is the default in recent SB.
- **`storybook/test`:** `@testing-library/dom` and `user-event` are DOM-only and won't work. `expect` (vitest/chai, uses Proxy) and `fn`/`spyOn` (tinyspy) should run. The instrumenter references `window.location` and `window.parent`, so it needs shimming or replacing.
- **IDs and randomness:** anything using `crypto.randomUUID` or `crypto.getRandomValues` (nanoid, uuid) needs a polyfill.
- **`structuredClone`** is used in a few SB util paths and needs a polyfill.

---

## 2. Bundler and dev loop

**What it is.** `packages/bundler` (`nitro-ui-bundler`) is a set of Rolldown 1.3.4 plugins plus a Bun server. Vite 8 and `@vitejs/plugin-react` are dependencies only to run the React Compiler (`src/reactCompiler.ts`). There is no Vite dev server and no Metro.

- **Debug dev server:** `src/dev.ts` is spawned by `nitro-ui start` (`packages/nitro-ui-cli/src/start.ts`) with the `app.json` entry. It uses `dev()` from `rolldown/experimental`, one engine per platform (started on the first device connect), and:
  - plugins `[clientRuntime, inlinePlatform(platform), nativeAssets, optimizeNitroReexports, ...reactCompiler?, refreshPlugin]`
  - `format: 'esm'`, `codeSplitting: false`, `devMode.lazy: false`, `sourcemap: 'hidden'`
  - `define: { __DEV__: 'true', 'process.env.NODE_ENV': '"development"' }`
- **Release:** `src/release.ts`/`src/staticFramework.ts`. Rolldown with `format: 'cjs'` splits the framework packages into one chunk. `shermes -emit-c` compiles that chunk to `framework.c`, which is linked natively on iOS and into `libNitroUIRuntime.so` on Android. `hermesc -emit-binary -O -g0` compiles the app code to bytecode. The plain `bundle()` (`src/bundle.ts`) uses an IIFE.
- **Plugin and transform API:** standard Rolldown plugins (`resolveId`/`load`/`transform` with filters). **The list is hard-coded.** `app.json` (`packages/nitro-ui-cli/src/appConfig.ts`) only has `name`, `layoutEngine`, `reactCompiler`, `entry`, `modules`, `ios`, `android` and `harness.servers`. **There is no user plugin hook.**
- **HMR and Fast Refresh:** `src/refreshPlugin.ts` runs Rolldown's transform with `jsx.refresh: true` on non-`node_modules` files. The client `src/client/hmr.ts` applies Rolldown `Patch` updates with `eval` and React Refresh boundaries. `import.meta.hot` supports `accept` and `dispose` (`src/client/globals.d.ts`). The server sends `FullReload` on sequence gaps or a failed first build.
- **Code splitting and lazy modules:** none at runtime. The app loads one script, and the dev server has no lazy-module endpoint. Lazy *evaluation* does work: `nitro-ui-harness` generates
  ```js
  startHarness({ "a.harness.ts": () => import("/abs/a.harness.ts"), … })
  ```
  as a virtual module (`packages/nitro-ui-harness/src/host/server.ts:100-115`) and builds with `codeSplitting: false`, so Rolldown inlines each `import()` into a deferred module initializer. **This is the exact shape of a Storybook `importFn` story index.** **[guess]** The `dev()` engine treats `import()` the same way with `codeSplitting: false`. The harness uses `build()`, not `dev()`, so verify this.
- **`require.context` / `import.meta.glob`:** not supported. **[guess]** Rolldown ships an `importGlobPlugin` (Vite-compatible) in its builtin plugins, but nitro-ui does not enable it and has no hook to do so.

**Story discovery and index options:**
1. **(Recommended) Our own dev server, modelled on the harness.** Use `findTestFiles`-style walking (`packages/nitro-ui-harness/src/host/findTestFiles.ts`) or `storybook/internal/core-server`'s `StoryIndexGenerator` with our CSF indexer, running in Bun/Node. Emit a virtual entry `\0storybook:index` containing the `StoryIndex` JSON and `importFn` thunks, then run `dev()` with our plugins plus the nitro ones from `nitro-ui-bundler/internal`, which exports `inlinePlatform`, `nativeAssets`, `reactCompiler`, `SourceMaps` and `devServerPort` (`packages/bundler/src/internal.ts`, "not a public API").
   - `refreshPlugin` and the dev-client bundle are not exported from `internal`. `bundleDevClient` *is* exported from the package root (`src/bundle.ts`). `refreshPlugin` would need copying or upstreaming.
   - New or removed story files must invalidate the virtual module **[guess: Rolldown dev watch picks up `this.addWatchFile` / virtual invalidation; verify]**.
2. **Codegen into a real file** (for example `.storybook/generated/index.ts`) from a watcher process, imported by a Storybook entry. This works with the stock `nitro-ui start` dev server and HMR, but needs a second process.
3. **Upstream** a `plugins`/config hook in `app.json` or a `nitro-ui.config.ts` (Vite-style, issue #101 "Evaluate Vite for native bundling") so the stock server can host Storybook.

**Running CSF indexers and docgen:** in options 1 and 3 we fully control Node-side Rolldown plugins:
- `@storybook/csf-tools` `loadCsf` for the indexer and source snippets
- `react-docgen` (Babel) or `react-docgen-typescript` (needs a TS program, so slower) as a `transform` that appends `Component.__docgenInfo = …`

Prefer an oxc-based transform for speed, since everything else in the pipeline is oxc/Rolldown. **[guess]** Pure TS-type-to-argTypes extraction is best done once per index build in the server process and cached per file hash.

---

## 3. Dev server protocol (bundler `dev.ts`) and extension points

HTTP routes in `packages/bundler/src/dev.ts`, served by Bun on `NITRO_DEV_SERVER_URL` (default `http://localhost:8081`, `src/config.ts`):

| Route | Purpose |
|---|---|
| `GET /client.js` | Dev client bundle (`src/client/index.ts`): installs the runtime, HMR, error UI and dev menu. Runs before `app.js`. |
| `GET /app.js?platform=ios\|android` | Full app bundle with a hidden source map. |
| `WS /hmr?platform=` | JSON messages: `Connected{clientId}`, Rolldown `Patch`/`FullReload`, `BuildError`, `ToggleDevMenu` (`src/protocol.ts`). The client sends `ready:app`/`ready:empty` and the applied patch filenames. |
| `POST /symbolicate` | Maps stack locations through source maps. |
| `POST /open-in-editor` | Opens the file via `launch-editor`. |
| `GET /assets/<name>` | Dev image assets. |

The server advertises itself over Bonjour as `_nitroui._tcp` with `dns-sd` (macOS). The native launcher browses servers and keeps "saved bundles" (`packages/nitro-ui-dev/Sources/NitroUIDev/DevServerBrowser.swift`, `SavedBundles.swift`). It accepts `-NitroUIDevServerURL <url>` (iOS launch arg, `Launcher.swift:11-13`) or `--es NitroUIDevServerURL` (Android), plus `NitroUITestRun` to skip remembering (`packages/nitro-ui-harness/README.md`, "How it works").

**Extension points:**
- **Dev server:** none. Routes and WS message types are fixed, and there is no middleware hook. A Storybook channel cannot ride on `/hmr` without patching.
- **Dev menu:** fixed items: connection row, Reload, Go home, Copy server URL (`Sources/NitroUIDev/DevMenuViewController.swift:23-52`). The JS API (`packages/nitro-ui-dev/src/specs/DevMenu.nitro.ts`) has only `setOnSwitchServer`, `setConnected`, `toggle` and `hide`. **There is no `addItem`.** A "Toggle Storybook" menu item needs an upstream PR.
- **What works without patching:**
  - our own server, implementing `/client.js` + `/app.js` + `/hmr` (reuse `bundleDevClient()`) plus our own `/storybook` WS route;
  - or a separate WS from the app to a Storybook server on another port, using `nitro-networking` `WebSocket`;
  - in-app hardware-keyboard shortcuts via `ViewController.addOnKeyPressedListener(key, modifiers, cb)` (`packages/nitro-ui-renderer/src/specs/ViewController.nitro.ts`).
- **`Application.reloadRuntime()`** (`src/specs/Application.nitro.ts`) tears down and restarts the JS runtime. The harness uses it between files, and the dev client uses it for reload.

---

## 4. UI inventory for native Storybook chrome

### Built in (iOS + Android unless noted)

| Need | What exists | Where | Notes |
|---|---|---|---|
| Container, flex layout | `View` | `nitro-ui-renderer/src/components/View.ts` | Linear-gradient background, `boxShadow` (Android API 31+), corners and transforms. |
| Text | `Text` (UILabel / Android TextView) | `src/components/Text.tsx` | System font weights only (regular/medium/semibold/bold), bundled fonts, `numberOfLines`. **No Dynamic Type** (#893, #945), default color is hard-coded black, no attributed spans. |
| Text input | `TextInput` (single and multiline) | `src/components/TextInput/*` | `defaultValue`, `onTextChanged`, `onBeforeTextChange` (sync filter), `onSelectionChanged`, ref `setText`/`focus`/`blur`. **No keyboardType, returnKey, secureEntry, autocapitalize or clear button.** |
| Image and icons | `Image`, `ImageFactory.loadFromSymbol` (SF Symbols), imported PNG/JPG/SVG | `src/components/Image/Image.tsx`, `src/specs/Image/ImageFactory.nitro.ts` | `tintColor`. SF Symbol configuration is missing (#899). SVG becomes a VectorDrawable on Android. |
| Scrolling page | `ScrollView` + `ScrollViewContent` | `src/components/ScrollView.tsx` | Android horizontal scroll is broken (#904). |
| Virtualized list | `List` + `createListDataSource` (UICollectionView flow layout / RecyclerView) | `src/components/List/*`, docs `components/list.mdx` | Typed row renderers, keyed diffs, `anchorItem`, pull-to-refresh, cell recycling through per-cell portals. **No sections, headers, grouped/inset style, swipe actions, selection state or separators** (#900). Missing imperative APIs and events (#733). |
| Masking | `MaskedView`, `NativeMaskedView` | `src/components/MaskedView.tsx` | |
| Gestures | `TapGestureRecognizer`, `PanGestureRecognizer`, `LongPressGestureRecognizer` | `src/specs/Gestures/*` | **No Button or Pressable**: buttons are `Text`/`View` + tap recognizer (`apps/example/src/AnimationsScreen.tsx:58`). No highlight state or haptics. |
| Animation | `view.animate`, `animateSpring` → Animator | `src/specs/Animations/*` | No completion or repeat (#815). |
| Keyboard | `useKeyboardInset`, `Keyboard.dismiss` | `src/hooks/useKeyboardInset.ts` | KeyboardAvoidingView requested (#835). |
| Safe area, color scheme | `useSafeAreaInsets`, `useColorScheme`, `Appearance.setColorScheme('light'\|'dark'\|'auto')` | `src/hooks/*`, `src/Appearance.ts` | The override is **process-global**. |
| Window and controller | `Application.registerRoot`, `Window`, `WindowScene`, `ViewController` (`present`/`dismiss`, size, safe-area and key-press listeners), `Screen` (size, scale) | `src/specs/*.nitro.ts` | `present()` is plain modal presentation without detents. |
| Navigation stack | `createStackNavigator` (UINavigationController / AndroidX Fragments) | `nitro-ui-navigation/src/createStackNavigator.tsx` | Title, `headerShown`, `headerTintColor`, Android predictive back, shared element. **No header bar items, large titles or search** (#897). Android header ignores dark mode (#868). |
| Sheets | Stack screen `presentation: 'modal'` + `sheetAllowedDetents` (fractions), `sheetInitialDetentIndex`, `sheetGrabberVisible`, `sheetCornerRadius` | `StackNavigationOptions.ts`; iOS `HybridNavigationScreen.swift:156` (`.custom` detents); Android `ModalSheet.kt` (`BottomSheetDialogFragment`) | **Always modal and dimmed.** There is no `largestUndimmedDetentIdentifier` or non-modal sheet, and no sheets outside routes (#896). |
| Tabs | `createBottomTabNavigator` (UITabBarController) | `createBottomTabNavigator.tsx` | Title, icon (image or SF Symbol), badge, lazy. |
| Split view + inspector | `createSplitNavigator` (UISplitViewController; Android three-host row) | `createSplitNavigator.tsx`, docs `navigation/components/split-navigator.mdx` | Sidebar, detail, and an inspector column (iOS 26+; a sheet on narrow windows or older iOS). `useSplitView()` exposes display mode, show/hide sidebar and inspector. Android goes side by side at ≥600dp wide and ≥480dp tall. **This is the closest thing to a Storybook layout** (sidebar = story tree, detail = canvas, inspector = controls). |
| Glass | `LiquidGlassView`, `LiquidGlassContainerView`, `isLiquidGlassSupported` | `packages/nitro-ui-glass/src/*` | iOS 26+. Plain view on Android or older iOS. Per-view `colorScheme`. |

### Missing (we must build or upstream)

The controls panel needs:
- **Switch** (UISwitch / MaterialSwitch)
- **Slider** (UISlider / Slider)
- **Stepper** (UIStepper; Android has no native one, so build or compose)
- **Segmented control** (UISegmentedControl / MaterialButtonToggleGroup)
- **Picker or select**: UIMenu-backed `UIButton` with `showsMenuAsPrimaryAction`, or UIPickerView; on Android, an ExposedDropdownMenu or PopupMenu
- **Date picker** (UIDatePicker compact / MaterialDatePicker dialog)
- **Color well** (UIColorWell; Android has none natively, so write a custom dialog)
- **Button** (UIButton.Configuration / MaterialButton)
- **Search field**: UISearchController in the nav bar (#897), or UISearchTextField as a standalone view
- **Context menu / UIMenu, popovers, toolbars, header bar buttons** (#897)
- **Grouped/inset list with section headers and accessory views** (#900): UICollectionLayoutListConfiguration on iOS. Today's `List` uses a flow layout.
- **Non-modal or undimmed sheet** for "controls over the live story" (#896)
- **Accessibility props** for stories and for our chrome (#838)
- **Dynamic system colors** for chrome theming (#895)

Alternative without native work: emulate controls in JS with View, Text and gestures. That loses the native feel and the "native pickers" goal.

### Shipping a custom native view (third-party package)

Primary references: `docs/content/docs/native-modules.mdx`, `packages/nitro-ui-cli/skills/nitro-ui-native-code/SKILL.md`, `packages/nitro-ui-cli/skills/build-nitro-modules/SKILL.md`. Worked example: `packages/nitro-ui-glass`.

1. **`nitro.json`** with `"environment": "bare"`, a unique `cxxNamespace`, `apple.moduleName` and `android.cxxLibName`. Names must not start with `NitroUI` or `NitroModules` (`packages/nitro-ui-cli/src/nativeModules.ts:95-104`).
2. **Spec** `src/specs/X.nitro.ts`: `@iOS({language:'swift', implementation:{className}})` and `@Android({language:'kotlin', …})` on `declare class X extends View` imported from `nitro-ui-renderer/hybrids`. Then run Nitrogen (`bun run --bun nitrogen`); the output goes to `nitrogen/generated/` and is exposed as `#nitro/*`.
3. **Swift** (`packages/nitro-ui-glass/ios/HybridNativeLiquidGlassView.swift`): subclass the generated spec. Own the `view` (UIView), a `LayoutNode()`, `parentReference`, `gestureRecognizers` and an `AllowedChildrenType`, and implement `appendChild`/`insertBefore`/`removeChild` if it has children.
4. **Kotlin** (`android/…/HybridNativeLiquidGlassView.kt`): implement the spec with `NativeView`, `ViewOperations by ViewState(view)`, and `companion object : Spec.Companion { constructor() }`.
5. **JS** (`src/LiquidGlassView.ts`): `declare module 'nitro-ui-renderer' { interface ViewDefinitionMap { X: {view, props} } }`, then `registerView('X', () => new NativeX(), { ...viewPropsSetters, prop: (v, val) => … })`.
6. **`Package.swift`** depends on `.package(path: "../nitro-core")` and `.package(path: "../nitro-ui-renderer")`. These resolve inside CLI-generated wrappers at `.nitro/native/app-<name>` with sibling links (`packages/nitro-ui-cli/README.md`, "Native modules"). Android extras go in `android/build.gradle` or `android/nitro-ui.gradle`, and C++ in `cpp/`.
7. **Intrinsic sizing:** a native control (a switch, say) needs explicit layout size today. "Let views in app modules report an intrinsic size and request layout" is an open gap (#894). **[guess]** Built-in `Label` measures through the layout provider's measure callback, which third-party views can't hook yet. The layout C contract is in `packages/nitro-ui-layout/include/NitroLayout/Layout.h` and `getViewLayoutNode(view)`.

---

## 5. Composition and isolation

- **Story inside native chrome:** yes, trivially, if the chrome is written in NitroUI/React. Navigation screens and stacks stay in one React tree ("Stack and screen host components stay in the normal React tree", `packages/nitro-ui-navigation/README.md`). A story can render in a `Split.Screen` detail, a stack screen, or a modal sheet screen. The split inspector (`options.inspector`) is a natural controls column on iPad and a sheet on phones. A **non-modal sheet over a live, interactive story is not available** (#896).
- **Multiple roots:**
  - `renderRoot(element, controller)` can be called for any `ViewController` (`src/renderRoot.ts`). Each call is a separate reconciler (`createNitroRenderer`). React context does not cross roots, which is good for isolating a story's providers.
  - `ViewController.present(other, animated, cb)` can show a second controller holding its own root. This is useful for a "fullscreen story" mode.
  - Multi-window via `Application.registerRoot` per `WindowScene` (iPad).
  - **Gap:** there is no public API to embed a child `ViewController` inside a `View` (containment). `NavigationStack.attachTo(parent: ViewController)` is navigation-internal. So "story with its own controller-level safe area and trait overrides inside our canvas" needs a small native view of our own.
- **Error boundaries:** standard class boundaries work (react-reconciler). Root-level `onUncaughtError` only logs (`renderRoot.ts`); the Debug client shows a native error sheet. Wrap each story in our own boundary, and use `key` to reset.
- **Cheap remount:** change `key` on the story wrapper. The harness does exactly this with `<Fragment key={current.key}>` (`packages/nitro-ui-harness/src/render.tsx`). Unmounts call `detachDeletedInstance`. **[guess]** Views aren't disposed eagerly (`dispose()` disabled), so a remount costs native view creation plus GC later.
- **Measuring and viewport:**
  - `ref.getFrame()` / `getFrameInWindow()` (docs `layout.mdx`) and `ViewController.addOnSizeChangedListener`.
  - Simulate a viewport by wrapping the story in a `View` with fixed `layout.width/height` and `overflow: 'hidden'`.
  - `useSafeAreaInsets` reads the nearest `ViewControllerContext` (`src/contexts/RootContext.ts`, exported as `ViewControllerContext`). **[guess]** Faking per-story safe areas would need a fake `ViewController` object, which is a HybridObject and hard to fake; the cleaner route is a native child-controller view.
  - Size classes and traits can't be overridden per subtree.
- **Theming:**
  - Light/dark: `Appearance.setColorScheme` is process-global, which is acceptable for a Storybook "theme" toolbar but also flips our chrome. Native chrome views follow the system traits, while NitroUI `Text` defaults to black regardless (#895). Per-subtree override exists only on glass (`colorScheme`), so a per-story `overrideUserInterfaceStyle` container is another small native view to write.
  - Dynamic Type: none (#893).
  - RTL: no start/end layout props (#879).

---

## 6. Testing harness and stories as tests

`packages/nitro-ui-harness` (README + `src/`):

- **Run:** `nitro-ui test --platform ios|android` (`packages/nitro-ui-cli/src/test.ts`) finds `*.harness.ts(x)` files (platform suffixes supported), bundles them into one script with a virtual entry of lazy loaders, then builds, installs and launches the Debug app with `-NitroUIDevServerURL <harness server> -NitroUITestRun YES`.
- **Execute:** the in-app runner (`src/runner.ts`) calls `Application.registerRoot` → `renderRoot(<HarnessRoot/>)`, connects back over WebSocket (`/harness`), and runs one file at a time, calling `Application.reloadRuntime()` between files. It restarts the app on hang or crash. Stack traces are symbolicated, and uncaught timer, microtask and promise errors fail the current test. Host test servers come from `app.json` `harness.servers` (with `adb reverse`).
- **API:** describe/it/hooks, Jest-like `expect` with asymmetric matchers, `fn`/`spyOn`, `render(element)` → `{rerender, unmount}`, `waitFor`. **There is no element querying (getByText, getByTestId), no event firing or tap simulation, no snapshots, and no module mocking.** The renderer exposes no testID or accessibility labels to query by (#838).

Stories as tests:
- **Feasible.** Storybook's portable stories (`composeStories` from `storybook/preview-api`) give a component with args and decorators applied. A `*.harness.tsx` could iterate a CSF file's stories and `await render(<Story/>)`, which smoke-tests every story on device in CI (simulator or emulator).
- **`play` functions** need a canvas and an interaction API. `storybook/test`'s `within`/`userEvent` are DOM-only, so we would need our own:
  - a query layer over the native tree, which needs testIDs or a11y props (#838), or a host-side driver;
  - an event layer: programmatic gesture firing, or a host-side driver via XCUITest/UIAutomator, or an agent-device-style tool.
- **Alternatively, our own runner.** Our dev server could reuse the harness's shape (virtual entry plus runner over WS) instead of the harness itself. The harness has no public plugin API either.
- **Visual regression:** there is no screenshot API in JS. **[guess]** Screenshots can come from the host (`xcrun simctl io screenshot` / `adb exec-out screencap`) after the harness signals "rendered", or from a small native `snapshot(view) → PNG` module.

---

## 7. Distribution, Release builds, maturity

- **How libraries depend on NitroUI:**
  - First-party packages list `nitro-ui-renderer` (and `nitro-core: catalog:`) as **dependencies** with `workspace:*`, which become the exact version on publish (`packages/nitro-ui-glass/package.json`). The docs require all NitroUI packages to be at the **same version as the renderer** (docs `networking.mdx`, `storage.mdx`, `layout-engine.mdx`, `builds.mdx`).
  - **[guess/recommendation]** A third-party library should use `peerDependencies` pinned to the exact `nitro-ui-renderer` version, to avoid duplicate renderer copies. The renderer keeps module-level registries (`viewRegistry`), so duplicates would break registration.
  - Packages ship **TypeScript source** (`exports` → `./src/index.ts`) with no prebuilt JS. Our package can do the same, and the app's Rolldown compiles it.
- **Autolinking:**
  - `nitro-ui prepare` links packages with a `nitro.json` (`environment: bare`) that are **direct `dependencies` or installed `optionalDependencies` of the app**, plus local `Modules/*` or `app.json` `modules` globs (`packages/nitro-ui-cli/src/nativeModules.ts:43-78`).
  - **`devDependencies` and transitive dependencies are not linked.** A Storybook package with native views must therefore be a direct app dependency, or its native part must be a separate direct dependency.
  - Android Activity hooks go through `package.json` `nitroUI.android.activityInitializer`.
- **No config plugins and no CNG:**
  - `ios/` and `android/` are app-owned and committed. Native project migrations are versioned markdown guides (`packages/nitro-ui-cli/upgrades/*.md`, `native-project.json`) applied by humans or agents, then recorded with `nitro-ui upgrade --complete`.
  - Anything needing Info.plist, entitlements or manifest edits must be documented as a manual step.
- **Release builds:**
  - Framework packages are AOT-compiled with Static Hermes into `framework.c`. App code becomes Hermes bytecode (`-O -g0`). There is no dev server, HMR, eval-based patches or dev menu.
  - The framework and app must come from the same build; there is a fingerprint check (`staticFramework.ts`).
  - Dev tools are compiled out natively: iOS `#if DEBUG` (`packages/nitro-ui-dev/Sources/NitroUIDev/RegisterDevLoader.swift`), Android debug `sourceSet` plus `-DNITRO_UI_DEV_TOOLS=ON` (`packages/nitro-ui-runtime/android/build.gradle.kts:91-101`), and a release `DevServerStart.kt` stub.
- **Excluding a dev-only Storybook from production:**
  - **JS:** keep Storybook out of the app's `entry` graph. Options:
    - (a) serve a separate Storybook entry from our own dev server, the cleanest route, which the harness proves works;
    - (b) set `app.json` `entry` to a Storybook entry in a separate app config or `--root`;
    - (c) `if (__DEV__) { … }` around a static import. **[guess]** This won't tree-shake the static import's module evaluation unless it is `import()` inside the branch, and `import()` relies on Rolldown inlining.
  - There are no custom env defines (only `__DEV__` and `NODE_ENV`).
  - **Native:** linked into every configuration if listed in `dependencies`. There is no Debug-only linking today. Mitigate with `#if DEBUG` and `src/debug` source sets inside our module, or keep the native footprint tiny.
- **Maturity and churn:**
  - The repo started 2026-09-16 (648 commits). Tags: `v0.0.1-alpha.15` (2026-11-26) … `alpha.19`, then `v0.1.0`/`v0.2.0` (2026-12-01), `v0.2.1`, `v0.3.0` (2026-12-02).
  - It was renamed from "React Nitro" (`upgrades/2-nitro-ui.md`), and the native project revision is now 2. Expect breaking changes weekly. `bundler/internal`, the dev protocol and the dev menu are not public contracts.
  - Toolchain: Xcode 27 / Swift 6.4, iOS 16+, Android API 26+, NDK 29, Bun only (CLI uses `Bun.*` APIs).
- **Known gaps relevant to us (open issues):**
  - Navigation: header items, menus and search (#897); sheet options and undimmed sheets (#896); `usePreventRemove` (#933); stack state bugs (#932, #955); Android dark header (#868)
  - Lists: grouped lists with sections (#900); List imperative APIs (#733)
  - Text and color: Dynamic Type (#893, #945); dynamic colors (#895); Android Text glyph clipping (#867, #972)
  - Platform and views: accessibility (#838); intrinsic size for module views (#894); "Bridge more components" (#499); RTL (#879); AppState and URL events (#902); blur (#859)
  - Bundler: walks up to a parent `tsconfig` (#936); Hermes bytecode generation fails on paths with spaces (#969)

---

## Implications (short)

1. **Chrome:** use `createSplitNavigator`: sidebar = `List` story tree, detail = canvas, `inspector` = controls (column on iPad and iOS 26, sheet on phones). Budget for a `storybook-nitroui-native` module with Switch, Slider, Stepper, Segmented, Menu-Picker, DatePicker, ColorWell, Button and SearchField. Upstream generic ones to NitroUI where possible (#499, #897, #900).
2. **Bundling:** run our own Bun + Rolldown dev server modelled on `packages/nitro-ui-harness/src/host/server.ts` + `packages/bundler/src/dev.ts`:
   - a virtual story-index module with lazy `() => import()` thunks;
   - CSF and docgen as Rolldown transforms;
   - the stock dev client via `bundleDevClient()`;
   - an extra WS route for the Storybook channel.

   Open an upstream issue for a public plugin/config hook and a dev-menu `addItem`.
3. **Core reuse:** use the store-level parts of `storybook/preview-api`, not `PreviewWeb`. Ship small shims (`process.env` object, `structuredClone`, `crypto.getRandomValues`, possibly `window`) and a channel transport over `nitro-networking` `WebSocket`. Generate source snippets at build time, never via `toString`.
4. **Tests:** render-smoke every story through portable stories in the harness now. `play` functions need a native query and interaction layer, which is blocked on a11y/testID (#838).
