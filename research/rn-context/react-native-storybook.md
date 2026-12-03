# 02 — The existing React Native Storybook (storybookjs/react-native)

Source studied: [`storybookjs/react-native`](https://github.com/storybookjs/react-native) at `ca6bf01170` (2026-11-24). All packages are `11.0.0-next.2` and build on `storybook@^11.0.0-beta.3`. In this report, `RN/` means `packages/react-native/`, `UI/` means `packages/react-native-ui/`, `LITE/` means `packages/react-native-ui-lite/`, `COMMON/` means `packages/react-native-ui-common/` and `CTRL/` means `packages/ondevice-controls/`. Core Storybook paths point to `node_modules/storybook/dist/...`. Anything I inferred without running the code is marked **(guess)**.

The real code is small: about 3.5k lines without the mock data. The core is `RN/src/Start.tsx` (236 lines) and `RN/src/View.tsx` (604 lines).

---

## 1. Architecture

### 1.1 Boot sequence (one JS runtime, no iframe)

1. **Build time (Node, inside Metro).** `withStorybook(metroConfig, opts)` (`RN/src/withStorybook.ts`, plus the older `RN/src/metro/withStorybook.ts`):
   - runs `generate()` (`RN/scripts/generate.js`), which writes `<configPath>/storybook.requires.ts` (configPath defaults to `.rnstorybook`) **every time the Metro config is loaded**.
   - can start the channel server (`createChannelServer`, `RN/src/metro/channelServer.ts`).
   - returns an enhanced config (`RN/src/enhanceMetroConfig.ts`) that:
     - sets `transformer.unstable_allowRequireContext = true`;
     - resolves `storybook*`/`@storybook*`/`uuid` with `unstable_enablePackageExports` and `conditionNames:['import']`;
     - empties `tty`/`os` on native;
     - empties `@storybook/react/template/cli`;
     - in `liteMode`, empties `@storybook/react-native-ui`;
     - can swap the entry point: it resolves the app entry from `package.json#main` or `expo-router/entry` and redirects it to `.rnstorybook/index.tsx` (`RN/src/metro/utils.ts`).
   - When `enabled:false` (the default in the new wrapper unless `STORYBOOK_ENABLED` is set), it returns the config untouched. The older Metro wrapper instead resolves every `@storybook/*` import to empty and the config `index` to `RN/src/stub.tsx`.
   - Re.Pack has an equivalent in `RN/src/enhanceRepackConfig.ts` and `RN/src/repack/withStorybook.ts`.
2. **Generated `storybook.requires.ts`** (template in `generate.js` L263-300; example output in `RN/template/cli/storybook.requires.ts`). It:
   - imports `start` and `updateView` from `@storybook/react-native`;
   - has one `import "<addon>/register"` for each `main.deviceAddons` entry. Note that `main.addons` is **not** used on device;
   - builds `normalizedStories[]`, one entry per `main.stories` specifier, each with a `req: require.context(dir, recursive, regex)` (Metro's built-in `require.context`, typed in `RN/metro-env.d.ts`; there is no polyfill);
   - builds `annotations = [require('./preview'), require('@storybook/react-native/preview') /*docTools*/, require('<addon>/preview')...]`;
   - sets `globalThis.STORYBOOK_WEBSOCKET = {host, port, secured}` when websockets are configured;
   - sets `globalThis.FEATURES = {...}` from `main.features`;
   - serialises `storySorts` with `fn.toString()`;
   - creates the view once and reuses it on Fast Refresh: `if (!globalThis.view) globalThis.view = start({...}) else updateView(globalThis.view, ...)`. `module.hot.accept()` makes this file the HMR boundary.
3. **`start()`** (`RN/src/Start.tsx` L127-218):
   - `prepareStories()` builds the `StoryIndex` (v5) and an `importMap` **eagerly**; see §1.3.
   - `new Channel({})` creates an in-memory channel with no transport. `Channel.emit` delivers to the transports *and* to local listeners (`storybook/dist/_browser-chunks/chunk-OEVTBAPY.js` L20-28). The same channel is set on **both** `storybook/manager-api` `addons` and `storybook/internal/preview-api` `addons`, so manager-side and preview-side code share one bus.
   - Builds a stub `PreviewView` (all `show*` methods are no-ops; `prepareForStory` returns a fake `canvasElement`) and a stub `SelectionStore` (`setQueryParams` does nothing).
   - Creates `new ReactNativePreview(importFn, getProjectAnnotations, selectionStore, previewView)`. This is a subclass of core `PreviewWithSelection<ReactRenderer>` that:
     - queues `renderSelection` calls so they never run concurrently (they used to race during Fast Refresh, selection and remote control);
     - overrides `teardownRender` so that a pending render (one still running loaders) is cancelled instead of triggering core's "reload the page" path, which would restart an Expo app.
   - `importFn = async (path) => importMap[path]`, which hands back modules already loaded.
   - Project annotations are `composeConfigs([rnAnnotations, ...annotations])`. Core then wraps them with `composeProjectAnnotationsWithCore` inside `getProjectAnnotationsOrRenderError` (`chunk-RA4PBY5E.js` L1793-1800). That adds core's built-in annotations: actions, backgrounds, highlight, measure, outline, test, viewport, and so on (`storybook/dist/csf/index.js` `getCoreAnnotations` L1818). `normalizeProjectAnnotations` also appends `inferArgTypes` and `inferControls` (`chunk-RA4PBY5E.js` ~L910-930).
   - `rnAnnotations` (`Start.tsx` L42-59) has two parts:
     - **`renderToCanvas: (ctx) => view._setStory(ctx.storyContext)`.** It does not mount anything; it only pushes the story context into React state (a jotai atom, `RN/src/hooks.tsx`). It returns no teardown function and does not wait for the commit, so core's `STORY_RENDERED` probably fires before React has actually committed **(guess)**.
     - **`render: (args, {component}) => <Component {...args}/>`**, the default render when a story has no `render`.
   - Sets `globalThis.FEATURES.{measure,outline,interactions,viewport,highlight,backgrounds} = false` (`Start.tsx` L65-72) so that core's web-only preview annotations are switched off.
   - Sets `__STORYBOOK_ADDONS_CHANNEL__` and `__STORYBOOK_PREVIEW__` on the global object, and stubs `preview.getStoryIndexFromServer = async () => view._storyIndex`, so the index never comes from a server.
4. **`view.getStorybookUI(params)`** (`RN/src/View.tsx` L299-596) returns a React component, which the user exports from `.rnstorybook/index.tsx`. That component:
   - when websockets are enabled, swaps in a `WebsocketTransport` channel (§1.4);
   - calls `managerAddons.loadAddons({ store: () => ({ fromId, getSelection, _channel }) })`. This **fake manager API** is the only "api" an addon's `register` callback receives (§2.3);
   - on mount, runs `createPreparedStoryMapping()`, which calls `preview.loadStory()` for **every story in the index** and stores the results in `_idToPrepared` so that `fromId` can work synchronously. It then reads the deep link `?STORYBOOK_STORY_ID=` (`Linking`), or else `initialSelection`, or else the story id persisted in `storage` (key `lastOpenedStory`), or else the first story tagged `dev`. Finally it calls `preview.selectSpecifiedStory()`;
   - `_setStory` writes the context to the atom and persists the id;
   - converts the index to the manager-style `API_IndexHash` with `transformStoryIndexToStoriesHash` (`COMMON/src/util/StoryHash.ts`, a copy of the manager's code), filtered by the `dev` tag (`RN/src/storyTags.ts`);
   - renders `<FullUI|CustomUIComponent story storyHash setStory storage theme storyBackgroundColor><StoryView/></…>`. With `onDeviceUI:false` it renders only `StoryView` inside a safe area.
5. **`StoryView`** (`RN/src/components/StoryView/StoryView.tsx`):
   - renders `context.unboundStoryFn(context)`, which is the decorated story function, so decorators apply;
   - wraps it in a `View` keyed by story id (switching stories remounts it);
   - applies `parameters.layout` (`padded` = 8px, `centered`, `fullscreen`) and the background colour;
   - dismisses the keyboard through `onStartShouldSetResponder`;
   - shows a generic `ErrorBoundary` message on error. `previewView.showErrorDisplay` only `console.log`s.

Arg changes follow core's normal path: `UPDATE_STORY_ARGS` → `PreviewWithSelection.onUpdateArgs` → `StoryRender.rerender` → `renderToCanvas` → `_setStory`, and the atom update re-renders `StoryView`.

**HMR.** `updateView()` (`Start.tsx` L220-236) re-runs `prepareStories` and then calls `onStoryHotUpdated`, `onStoriesChanged({importFn})`, `onGetProjectAnnotationsChanged`, `onStoryIndexChanged` and `createPreparedStoryMapping`, the last of which prepares every story again.

### 1.2 Story files and CSF

- Supports CSF 3 objects and CSF factories. `definePreview` in `RN/src/definePreview.tsx` wraps core `definePreview`. It adds the RN `render`, exposes `meta.title`/`includeStories`/`excludeStories`, makes `story.Component` lazy and makes `story.play` return `undefined` when no play function is set.
- `#.storybook/preview` imports are rewritten to the config folder (`RN/src/metro/previewAlias.ts`).
- `storiesOf` is gone (see `MIGRATION.md`).

### 1.3 Story discovery and the index

- **On device:** `prepareStories` (`RN/src/prepareStories.ts`) works like this:
  - For each specifier it iterates `req.keys()` and **calls `req(filename)`**, which evaluates every story module and everything it imports.
  - For each export it uses `isExportStory`, `storyNameFromExport` and `toId`, and gets titles from `userOrAutoTitleFromSpecifier`.
  - Tags are `dev, test, manifest` plus project, meta and story tags, plus `play-fn` when a play function exists. `combineTags` handles `!tag`.
  - Entries are sorted with core `sortStoriesV7`, chaining the `storySorts` array (`RN/src/sortStories.ts`).
  - Unless `main.reactNative.playFn` is set, **it removes `play`** from each exported story (L127-131).
  - Quirk: inside the per-export loop it calls `req(filename)` again and rebuilds the module's story map, so the work is O(exports²) per file. The FIXME on L113 notes that `importPath` is built without normalisation.
- **Server side (Node):** `buildIndex` (`RN/src/metro/buildIndex.ts`) globs the story files and parses them statically with `loadCsf` (csf-tools), like web's indexer. It is served at `GET /index.json` and used by the MCP server. It is not used on device.

### 1.4 Channel server, websockets and remote control

- **Server** (`RN/src/metro/channelServer.ts`):
  - An HTTP(S) server and a `ws` `WebSocketServer` run in the **Metro process** on port 7007 by default.
  - The socket is a dumb relay: each message goes to every *other* client.
  - It sends a ping every 10 seconds.
  - REST routes:
    - `POST /send-event` broadcasts arbitrary JSON;
    - `POST /select-story-sync/:id` emits the selection and waits up to 1 s for `storyRendered` (`selectStorySyncEndpoint.ts`; used for screenshot testing);
    - `GET /index.json`;
    - `/mcp` (experimental MCP, `mcpServer.ts`).
  - The server calls `unref()` so it does not keep Metro alive.
- **Enabling it:** pass `websockets: {port, host, secured, key, cert}` or `'auto'` to `withStorybook`, or set `STORYBOOK_WS_HOST`. With `'auto'`, `generate` writes the machine's LAN IPv4 address into the requires file.
- **Client** (`View._getServerChannel`, L270-289):
  - creates `new Channel({async:true, transport: new WebsocketTransport({url})})`. Android defaults to host `10.0.2.2`;
  - `patchChannelForRN` (`RN/src/patchChannelForRN.ts`) snapshots pooled RN SyntheticEvents in action payloads and sets `CHANNEL_OPTIONS.maxDepth = 5` to avoid serialising circular fibers;
  - then it calls `addons.setChannel` on both sides, sets `preview.channel`, and calls `preview.setupListeners()` and `emit(CHANNEL_CREATED)`.
  - It also answers `RN_GET_INDEX` with `RN_GET_INDEX_RESPONSE {index}` (`RN/src/constants.ts`).
- **What remote control means:** any client on the socket, such as a web Storybook manager, a VS Code extension, a test script or the MCP server, can emit standard core events (`SET_CURRENT_STORY`, `UPDATE_STORY_ARGS`, `UPDATE_GLOBALS`, ...) and the on-device preview reacts. There is no manager in the device, so the device's own UI talks to the preview through the same channel.

---

## 2. How the UI is separated from the core: the exact contract

### 2.1 Where the UI plugs in

`View.getStorybookUI` picks the UI in this order:

1. `params.CustomUIComponent`;
2. otherwise `require('@storybook/react-native-ui').FullUI`, inside a try/catch. If that fails, a placeholder renders only the children;
3. `onDeviceUI:false` skips the UI entirely.

`@storybook/react-native` **depends on `@storybook/react-native-ui` as a hard dependency** (`RN/package.json`). The lite UI is opted into with `CustomUIComponent: LiteUI`, plus `liteMode:true` in Metro, which turns the full UI into empty modules. See `examples/expo-example/.rnstorybook/index.tsx`.

### 2.2 The `SBUI` props contract

From `COMMON/src/types.ts` (the last lines):

```ts
type SBUI = (props: {
  story?: StoryContext<ReactRenderer, Args>; // current story context (args, argTypes, parameters, globals…)
  storyHash: API_IndexHash;                  // manager-style tree (root/group/component/story nodes), only 'dev'-tagged stories
  setStory: (storyId: string) => void;       // emits SET_CURRENT_STORY on the channel
  storage: Storage;                          // { getItem, setItem } (sync or async), for UI persistence
  theme: Theme;                              // @storybook/react-native-theming theme, deep-merged with params.theme, light/dark from useColorScheme
  storyBackgroundColor?: string;             // only when FEATURES.ondeviceBackgrounds
  children: ReactElement;                    // <StoryView/>; must be rendered
}) => ReactElement;
```

What `View` does **not** pass, so a UI must get it elsewhere:

- **Panels:** read them from the global registry with `addons.getElements(Addon_TypesEnum.PANEL)` from `storybook/manager-api`. Filter out any whose `parameters[panel.paramKey]?.disable` is set, then call `panel.render({ active })`. See `UI/src/MobileAddonsPanel.tsx`, `AddonsTabs`, L165-245.
- **Channel:** `addons.getChannel()`. For example, `Layout` emits `SET_CURRENT_STORY` directly (`UI/src/Layout.tsx` L232-236). The `setStory` prop is actually unused by `FullUI`.
- **Story-level UI parameters** honoured by the built-in UIs: `noSafeArea`, `hideFullScreenButton`, `storybookUIVisibility: 'hidden'|'visible'`, `layout`. The UIs also show a desktop layout (sidebar plus bottom panel) when `width >= BREAKPOINT` or the platform is macOS/Windows (`COMMON/src/LayoutProvider.tsx`).

### 2.3 The addon panel contract (what any addon must do to show up)

```ts
// <addon>/register.js → imported by storybook.requires (from main.deviceAddons)
import { addons, types } from 'storybook/manager-api';
addons.register(ADDON_ID, (api) => {
  addons.add(PANEL_ID, {
    type: types.PANEL,
    title: 'Controls',                       // string, or fn(): resolved with title({})
    render: ({ active }) => <Panel api={api} />,
    paramKey: 'controls',                    // parameters.controls.disable hides the panel
  });
});
```

`api` is **not** the real manager `API`. It is `{ store: () => ({ fromId(id) → StoryContext, getSelection() → {storyId, viewMode}, _channel }) }` (`View.tsx` L338-352). Panels:

- read the story with `api.store().fromId(api.store().getSelection().storyId)`;
- listen and emit on `_channel`.

Because of this:

- web addons that use `useArgs`, `useGlobals`, `useParameter`, `useStorybookApi` or `ManagerContext` from `storybook/manager-api` **do not work**;
- `types.TOOL`, `types.TAB` and toolbar entries are never rendered.

`addons.register` must run before `getStorybookUI`, because `loadAddons` is called there. The register files are imported at the top of the requires file. An addon can also have a `preview` entry, which is added to the annotations (for decorators, argsEnhancers and so on).

### 2.4 `react-native-ui` vs `react-native-ui-lite` vs `react-native-ui-common`

| | `react-native-ui` (`FullUI`) | `react-native-ui-lite` (`LiteUI`) | `react-native-ui-common` |
|---|---|---|---|
| Native deps | `@gorhom/bottom-sheet`, `react-native-reanimated`, `react-native-gesture-handler`, `react-native-svg`, `react-native-safe-area-context`, `@gorhom/portal` | `react-native-safe-area-context`, `@gorhom/portal` (pure JS), `@legendapp/list` | none |
| Addon panel | `BottomSheetModal` with snap points 25/50/75% and `useAnimatedKeyboard` (`UI/src/MobileAddonsPanel.tsx`) | Hand-rolled `Animated` + `PanResponder` drawer in a Portal (`LITE/src/MobileAddonsPanel.tsx`, `MobileMenuDrawer.tsx`), resizable desktop panes (`ResizeHandle.tsx`) | — |
| Icons | SVG components | PNG data URIs (`LITE/src/icon/iconDataUris.tsx`) | — |
| Shared | — | — | `SBUI` type, `StorageProvider`/`useStorage`, `LayoutProvider`/`useLayout`, `useStoreBooleanState`/`useStoreNumberState`/`useExpanded`/`useLastViewed`, `transformStoryIndexToStoriesHash`, `Button`, `IconButton`, `useStyle` |

Both UIs export the same pieces: `FullUI`/`LiteUI`, `Layout`, `Sidebar`, `Explorer`, `Tree`, `TreeNode`. The sidebar search uses `@nozbe/microfuzz`. Theming is `@emotion/native` plus a token object that mirrors web Storybook's theme (`packages/react-native-theming/src/theme.ts`). Every UI and control package uses emotion's `styled` and `useTheme`.

**Implications for nitro-ui-storybook:** a nitro-ui UI can be a plain `SBUI` component passed as `CustomUIComponent`. It can render panels through the global `addons` registry and use nitro-ui native sheets, lists and so on, without any change to the core. Use `liteMode:true` so the reanimated/bottom-sheet UI never ships. The `@storybook/react-native-ui` dependency is still installed (hard dep) but removed from the bundle.

---

## 3. ondevice-controls in detail

### 3.1 Pipeline

- `register()` (`CTRL/src/index.tsx`) adds the panel `RNCONTROLS` with `paramKey: 'controls'`.
- `ControlsPanel` (`CTRL/src/ControlsPanel.tsx`):
  - gets the story with `api.store().fromId(storyId)` and reads `argTypes` and `parameters`. These are already enhanced by core: `inferArgTypes`, `inferControls` (using `parameters.controls.matchers`, `include`, `exclude`), React `extractArgTypes` and the `argTypesEnhancers` from `@storybook/react/entry-preview-argtypes`, which `RN/src/entry-preview.ts` and `RN/src/preview.ts` re-export.
- `useArgs` (`CTRL/src/hooks.ts`):
  - reads **`unmappedArgs`** (the same as web, so a `mapping` round-trips correctly);
  - subscribes to `STORY_ARGS_UPDATED`;
  - emits `UPDATE_STORY_ARGS` and `RESET_STORY_ARGS`.
- `getControlArgTypes` (`CTRL/src/controlArgTypes.ts`):
  - drops an argType when `control` is falsy, `control.disable` is set or `table.disable` is set (the web `control:false` case keeps the row);
  - applies **`if` conditions** through core `includeConditionalArg(argType, args, {})`. Globals are passed as `{}`, so **`if: { global: … }` conditions are never evaluated against real globals** and are effectively broken;
  - adds `{name, type: control.type, value}` to each argType.
- The warning is shown unless `hasControls && parameters.__isArgsStory`.
- `PropForm` (`CTRL/src/PropForm.tsx`) is a two-column table (25% name, 75% control) with one global reset button. It shows no description, type or default columns.
- `PropField` (`CTRL/src/PropField.tsx`) looks the control up in `TypeMap[arg.type]` and renders `Invalid type: <type>` when it is not found.

### 3.2 Control types (`CTRL/src/types/index.ts`)

| control | Component | Rendering | Notes and gaps vs web |
|---|---|---|---|
| `text` | `types/Text.tsx` | Uncontrolled `TextInput`, emits on every keystroke (no debounce) | Ignores `maxLength`. No "Set string" button when the value is undefined |
| `number` | `types/Number.tsx` | `TextInput keyboardType=numeric`; `,` becomes `.` | **Ignores `control.min`/`max`/`step`** for a plain number. Typing `-` sends `-1`. Empty input sends `Number('') = 0`, where web sends `undefined`. `NaN` shows an error |
| `range` | `Number.tsx` + `components/SliderWrapper.tsx` | `@react-native-community/slider` when installed, otherwise a JS slider (`components/Slider.tsx`); emits on `onSlidingComplete` only | Reads `control.min/max/step` for `type:'range'`. The legacy form `argTypes.x = {range:true, min, max, step}` reads **top-level** keys. The docs (`docs/docs/intro/addons/controls.md`) put `range:true` inside `control`, which the code does not read (docs bug) |
| `boolean` | `types/Boolean.tsx` | RN `Switch` | When the value is undefined it shows "off" instead of web's "Set boolean" button |
| `color` | `types/Color.tsx` | Swatch button that opens a `ModalPortal` with a JS HSV wheel (`components/color-picker/HoloColorPicker.tsx`), Cancel/Select; `tinycolor2`; `<input type=color>` on web | **Ignores `presetColors`** (the type exists in `ControlsPanel.tsx` L29 but is never used) and **`startOpen`**. No text or hex entry and no alpha |
| `date` | `types/Date.tsx` | Separate date and time buttons that open `react-native-modal-datetime-picker` (peer `@react-native-community/datetimepicker`); `datetime-local` on web | **Emits a `Date` object**, where web's date control stores a **number timestamp**. Display format is fixed at dd-mm-yyyy and HH:mm |
| `select` | `types/Select.tsx` + `components/SelectModal.tsx` | Read-only `TextInput` that opens a custom modal list; `<select>` on web | Supports `control.labels` as a record. With an options object, the keys are labels |
| `multi-select` | same | Same modal with `multiple` | |
| `radio`, `inline-radio` | `types/Radio.tsx` + `components/RadioSelect.tsx` | JS radio list, inline as a row | Reads `options` or `control.options`. **`labels` is read as an array (by index)**, but web uses a record keyed by option, which is inconsistent with select and check |
| `check`, `inline-check` | `types/Check.tsx` + `components/CheckboxSelect.tsx` | JS checkbox list | Close to web: label→value map, keeps the order of checking, honours `table.readonly` (only this control does) |
| `object` | `types/Object.tsx` | Multiline `TextInput` with `JSON.stringify(v,null,2)`; parses on every keystroke after replacing smart quotes; red background when invalid | **No tree editor** (web has a JSON tree with add/remove, "Raw" toggle, collapse). Functions, `Date` and `undefined` are lost. Uncontrolled, so the value only resyncs on reset (`useResyncValue`) |
| `array` | `types/Array.tsx` | Comma-separated `TextInput`, values stay strings | **Not a web control type** (the example in `examples/expo-example/components/ControlExamples/Array/Array.stories.tsx` needs `@ts-expect-error`). Reads the top-level `separator` |
| `file` | — | **Not supported**: shows "Invalid type: file" (see `examples/expo-example/components/ControlExamples/WebCompatibility/WebCompatibility.factories.stories.tsx`) |

Other gaps compared with web controls:

- **No per-row reset.** Reset emits `RESET_STORY_ARGS` for all args. The "pristine" flag is local panel state; uncontrolled inputs are re-keyed to resync. Nothing marks which args were changed.
- **Not supported:** `parameters.controls.sort` (`alpha`/`requiredFirst`), `expanded` (descriptions, defaults, types), `hideNoControlsWarning` (declared, unused), `presetColors`, `disableSaveFromUI`, and grouping by `table.category`/`subcategory`.
- **No description, type or default column.** Docgen data (`argTypes.x.description`, `table.type.summary`, `table.defaultValue`) is computed but never shown.
- **Args are not saved to the URL.** `setQueryParams` is a no-op, so changed args are lost when the app reloads.
- **Docgen** only works with `babel-plugin-react-docgen-typescript` in the app's babel config (`examples/expo-example/babel.config.js`). It writes `__docgenInfo` onto components, and React's `extractArgTypes` reads that (with `docTools:true`, the default). Core's newer `FEATURES.docgenServer` path is not used. Issue #655 (`table` property not working) is still open.
- Inferred controls follow core's `inferControls`. Union literals become `select` (or `radio` when there are ≤5 options **(guess, core behaviour)**). `matchers.color` and `matchers.date` are honoured. Functions get no control. `argTypesRegex` / `on*` props become actions through core's actions annotations.
- No debounce: every keystroke goes over the channel, which is costly when websockets are on. `CTRL/src/useDebounceCallback.ts` exists (279 lines) but nothing imports it (checked with grep).
- Selects, the colour picker and the date picker are JS modals (`@gorhom/portal` / RN `Modal`). The date picker is the only native one.

---

## 4. Other addons, globals, decorators and play functions

- **Actions** (`packages/ondevice-actions`):
  - registers the panel `storybook/actions` with the `actions` paramKey;
  - `actionStore` is a module-level store fed by `EVENT_ID` from `storybook/actions`, deduplicates repeated identical actions with a count, clears on `SET_CURRENT_STORY` when `clearOnStoryChange` is set, and honours `limit`;
  - `Inspect.tsx` renders a collapsible object view;
  - action args come from core's actions preview annotations (`argTypesRegex`, `action()`/`fn()`);
  - RN SyntheticEvents are snapshotted only when websockets are on (`patchChannelForRN`).
- **Backgrounds**, in two implementations:
  1. The legacy package `packages/ondevice-backgrounds`: the `withBackgrounds` decorator plus a panel that uses its own events (`values[]`, `default`); only the story area is coloured.
  2. The built-in version behind `features.ondeviceBackgrounds` (`RN/src/backgrounds/*`). Its panel emits `UPDATE_GLOBALS {backgrounds:{value}}`. `View.resolveStoryBackgroundColor` maps `parameters.backgrounds.options[name].value` (or a raw `#hex`) to a full-screen colour. Story-level `globals` lock the value.

  Core's web backgrounds are switched off (`FEATURES.backgrounds=false`). See `docs/docs/intro/configuration/backgrounds.md`. There is also open bug #941: with Metro `inlineRequires`, `FEATURES` is undefined and the app crashes.
- **Notes** (`packages/ondevice-notes`): a panel that renders `parameters.notes` (a string or `{markdown}`) with `react-native-enriched-markdown` when installed, otherwise a simple renderer (`MarkdownDisplayNotes.tsx`). It is not docs: there is no autodocs, MDX, ArgsTable or Source (issues #617, #341, #63, #50).
- **Globals and toolbar:** core's globals pipeline works (`initialGlobals`, story `globals`, `UPDATE_GLOBALS`, `context.globals` reaching decorators). But **no toolbar or `globalTypes` UI exists**: `types.TOOL` is never rendered and nothing reads `globalTypes`. The only built-in UI that changes globals is the backgrounds panel. Issue #511 asks for a global control.
- **Decorators, loaders, beforeEach, argsEnhancers and argTypesEnhancers** all work, because rendering goes through core's `StoryRender` and `prepareStory`. The loaders/abort handling in `ReactNativePreview.teardownRender` shows that loaders are expected to run.
- **Play functions:**
  - removed in `prepareStories` unless `main.reactNative.playFn: true`;
  - `FEATURES.interactions=false`;
  - no interactions panel;
  - `canvasElement` is a fake object (`createPreviewRoot`), so `within(canvasElement)` and `storybook/test` DOM queries cannot work;
  - `afterEach` from core's test annotations still runs.
  - Issue #734 is open. Portable stories / `composeStories` for Jest are the supported testing route (`PORTABLE_STORIES.md`, `docs/docs/intro/testing.md`).
- **Not available compared with web:** docs/autodocs/MDX, the toolbar, viewport, measure, outline, highlight, a11y, interactions, the story source panel, composition/refs (`refs` is passed as `{}`), sidebar status/test badges (`allStatuses:{}`), story search by tags in the UI, URL state for args and globals, `args` editing saved to file, and keyboard shortcuts. Also `layout` maps to an 8px pad or centering only.

---

## 5. Known limitations, workarounds and open issues

**Platform workarounds in the code:**
- URLSearchParams polyfill (`RN/src/polyfill.ts`).
- `setimmediate` on web.
- Fake Reanimated globals on web (`RN/src/entry-preview.ts`).
- `tty`/`os` resolved as empty modules (`enhanceMetroConfig.ts`).
- `@storybook/react/template/cli` resolved as empty.
- Package exports with the `import` condition forced for `storybook` (required because storybook ships ESM-only browser chunks).
- Android emulator host `10.0.2.2`.
- A 100 ms retry when the storage read returns null at startup (`View.tsx` L222-226).
- The selection is cleared before `selectSpecifiedStory`, because `globalThis.view` survives Fast Refresh (L166-169).
- The render-selection queue and the pending-render abort described in §1.1.
- SyntheticEvent snapshots and `maxDepth: 5` (`patchChannelForRN.ts`).
- A worklet capture fix for `Platform` (`UI/src/MobileAddonsPanel.tsx` L35-38, issue #935).
- `useAnimatedKeyboard()` is called only to stop Android resizing (TODO at `UI/src/MobileAddonsPanel.tsx` L53).

**TODO/FIXME in the code:**
- `View.tsx` L324: `preview.channel` is assigned with a `@ts-ignore`.
- `View.tsx` L332: the `RN_GET_INDEX` payload is undefined.
- `prepareStories.ts` L113: the import path is not normalised.
- `types/config.ts` L25: `reactNative` options should move to parameters.
- `ROADMAP.md` lists "addons into core", "make lite UI the default and remove dependencies from controls" and "simple docs implementation" as not done.

**Open GitHub issues** (`gh issue list`, 2026-12-02): #941 FEATURES crash with inlineRequires, #924 close the sheet when a story is selected, #923 Node types leak into the RN TypeScript environment, #866 story tags, #780 AsyncStorage on web, #734 play functions, #686 design inconsistencies with web, #655 `table` in argTypes, #650 UI breaks with `jsxRuntime:'classic'`, #643 re-export composeStories, #617 autodocs, #583 passing a component as a prop, #541 check control, #511 global controls, #505 "All stories" story, #341 MDX, #153 Appium/accessibility, #63 docs, #50 storysource, #2 webview UI.

**Performance and bundling:**
- **Every story file and its whole component tree are evaluated at boot.** `require.context` runs in `sync` mode and `prepareStories` calls `req(file)`. There is no lazy loading or code splitting; Metro's `lazy` mode is not used. The `importFn` is async in name only.
- **Every story is prepared at boot and on every HMR.** `createPreparedStoryMapping` → `loadStory` runs for each story, including the argTypes enhancers and docgen extraction, before the UI shows anything. This exists only so that `fromId` can be synchronous. Startup is therefore O(number of stories), and large libraries feel slow **(guess at the size of the effect, not measured)**.
- `prepareStories` repeats work per export (O(exports²) per file).
- `storybook.requires.ts` is rewritten every time the Metro config loads. Adding a new story *directory* needs a Metro restart, although new files matching the regex are picked up by `require.context`.
- The whole `storybook` core (preview-api, manager-api, channels, csf, `@storybook/react` argtypes) ships in the app bundle. The bundle is only clean when `enabled:false`, which uses resolver stubs (old wrapper) or no wrapper plus entry-point swapping (new wrapper). Telemetry is on by default (`STORYBOOK_DISABLE_TELEMETRY`).
- With websockets on, every arg keystroke and every action crosses JSON serialisation.
- The jotai store sits at module level (`RN/src/hooks.tsx`), so only one Storybook view can exist per runtime.

---

## 6. Recommendation for nitro-ui-storybook

### Option A: depend on `@storybook/react-native` and replace only the UI (`CustomUIComponent` + our own device addons)

**What we reuse unchanged:**
- `withStorybook` (Metro and Re.Pack), the generator, the `require.context` discovery, entry-point swapping and `enabled:false` stripping;
- the channel server, websockets, `/select-story-sync` and MCP;
- `start`/`updateView`/`ReactNativePreview`: the core preview-api integration, args/argTypes/globals, decorators, loaders, HMR handling and all the race-condition fixes;
- deep links and persistence;
- `definePreview` for CSF factories;
- `COMMON` utilities (the `SBUI` type, `transformStoryIndexToStoriesHash`, storage hooks).

**What we write:**
- a `NitroUI: SBUI` (sidebar, nitro-ui native bottom sheet for panels, native search);
- `@nitro-ui-storybook/addon-controls`: a new controls panel using nitro-ui pickers, switches, sliders and the colour and date pickers, registered with `addons.add(…, {type: types.PANEL, paramKey:'controls'})`;
- optionally our own actions, notes and backgrounds panels, or we keep the upstream ones. They are plain RN and theme with emotion.

**Pros:**
- The least code by far.
- We stay aligned with core Storybook 11 semantics because upstream already runs real `PreviewWithSelection`.
- Upstream keeps fixing Metro, Expo and Re.Pack issues.
- Remote control and web-manager interop come for free.

**Cons:**
- We inherit eager loading and the prepare-everything boot cost.
- We inherit the fake `api.store()` addon API.
- The hard dependency on `@storybook/react-native-ui` remains: it is installed even if stripped with `liteMode`.
- There is no hook for toolbar/`types.TOOL` or `globalTypes`. We can build these inside our UI because we control the whole tree: read `story.globals` and `parameters`, emit `UPDATE_GLOBALS`, read `globalTypes` from `view._preview.storyStoreValue.userGlobals`/project annotations **(guess at the exact field)**.
- `storyBackgroundColor`, `layout` and `StoryView` behaviour are fixed upstream.
- There are pre-1.0 churn risks on the `next`/beta tags.
- `if: {global}` in conditional args needs globals, which we can supply in our own controls panel (call `includeConditionalArg(argType, args, story.globals)`).

### Option B: fork or vendor the core (`Start.tsx`, `View.tsx`, `prepareStories.ts`, `generate.js`, the Metro enhancer)

**Pros:**
- We can fix the structural issues:
  - lazy story loading, using `require.context(..., 'lazy')` or `import()` in the importMap so that `importFn` is really async;
  - drop `createPreparedStoryMapping` and make `fromId` async, or cache on demand;
  - a real manager-like API for panels (`useArgs`, `useGlobals`, `useParameter` hooks over the channel), which lets web-style addons be ported;
  - a toolbar and `globalTypes` UI;
  - real `canvasElement` and play-function support (an RN testing-library adapter);
  - a cleaner dependency tree, with no `react-native-ui`, `@gorhom/bottom-sheet` peer or emotion.
- Ownership of the `SBUI`-equivalent contract.

**Cons:**
- About 1.5k lines of subtle code to maintain against fast-moving `storybook@11` internals (`storybook/internal/preview-api` is not a stable API).
- We would have to re-apply upstream fixes (the queues, teardown, Fast Refresh and storage quirks).
- We lose compatibility with `@storybook/react-native`'s device addons and tooling unless we keep the same channel, events and register conventions.

### Suggested path

1. **Start with A:** ship the UI as `CustomUIComponent` and a new controls addon. Use `liteMode:true`. Do not use `@storybook/addon-ondevice-controls`; reimplement controls with web parity:
   - all web types including `file` (via the native document or image picker);
   - `presetColors` and `startOpen`;
   - `min`/`max`/`step` on number;
   - date as a timestamp;
   - labels as a record everywhere;
   - per-row reset and "Set value" for undefined args;
   - descriptions, defaults and types (from argTypes `table`);
   - `sort`, `expanded`, `include`/`exclude`, `if` with globals;
   - an object tree editor;
   - debounced emits.

   Keep the same events (`UPDATE_STORY_ARGS`, `RESET_STORY_ARGS`, `STORY_ARGS_UPDATED`) and read `unmappedArgs`, so it interoperates with the web manager over websockets.
2. Keep the core boundary thin: talk to the preview only through the channel and `addons`, plus `view._preview` for reads. That way, swapping to a fork later (B) touches only one adapter module.
3. Fork the core (B) only if profiling on a realistic story count shows that eager loading or preparing every story is a real problem, or if play functions become a goal. Candidate fixes to upstream instead: lazy `require.context`, removing `createPreparedStoryMapping`, and a `globalTypes`/toolbar hook.

### What to reuse, vendor or rewrite

| Piece | Decision |
|---|---|
| `@storybook/react-native` (metro, generate, start, View, definePreview, channel server) | **Depend on it** |
| `@storybook/react-native-ui-common` (`SBUI`, `transformStoryIndexToStoriesHash`, storage hooks) | **Depend on it** (small, no native deps) |
| `@storybook/react-native-theming` | Optional. Depend on it only if we want token parity with web; nitro-ui probably brings its own theming |
| `react-native-ui` / `-lite` | **Do not use.** Read them as a reference for layout, sidebar tree and search behaviour (`LITE/src/Tree.tsx`, `Search.tsx`, `SearchResults.tsx`) |
| `addon-ondevice-controls` | **Rewrite.** Copy the logic only: `controlArgTypes.ts`, `hooks.ts` (`unmappedArgs`), `Check.tsx`'s `normalizeOptions` |
| `addon-ondevice-actions` | Reuse its `actionStore.ts` pattern; re-skin `Inspect` with nitro-ui |
| backgrounds (feature flag) | Reuse (`features.ondeviceBackgrounds`); it is globals-based and matches web |
| `addon-ondevice-notes` | Reuse as is, or re-skin |
