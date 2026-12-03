# 01 — Core Storybook: args, argTypes, controls, and what can run on device

Source: [`storybookjs/storybook`](https://github.com/storybookjs/storybook) main at `d1e06df5ce` (2026-12-02).
Paths below are relative to that repo's `code/`.
`core/src/...` ships as the `storybook` package (`storybook/preview-api`, `storybook/internal/csf`,
`storybook/manager-api`, `storybook/test`, …). The web Controls widgets live in
`addons/docs/src/blocks/controls/` and `addons/docs/src/blocks/components/ArgsTable/`. The core
Controls panel imports them by relative path (`core/src/controls/components/ControlsPanel.tsx:21-25`).

"(guess)" marks claims I did not verify in code.

---

## 1. Args, argTypes, initialArgs and globals, end to end

### 1.1 Pipeline overview

```
CSF module exports ──processCSFFile──▶ CSFFile {meta, stories}            (store/csf/processCSFFile.ts:36)
   └ normalizeStory / normalizeInputTypes                                  (store/csf/normalizeStory.ts, normalizeInputTypes.ts)
project annotations ──composeConfigs──▶ normalizeProjectAnnotations       (store/csf/composeConfigs.ts:40, normalizeProjectAnnotations.ts:17)
   (core addon annotations are prepended by composeProjectAnnotationsWithCore, csf/core-annotations.ts:71)
prepareStory(story, meta, project) ─▶ PreparedStory                        (store/csf/prepareStory.ts:34)
   ├ parameters = combineParameters(project, meta, story)
   ├ argTypes  = combineParameters(project.argTypes, meta.argTypes, story.argTypes)
   │             → argTypesEnhancers (first-pass ones, then inferArgTypes, then inferControls)
   ├ initialArgs = {...project.args, ...meta.args, ...story.args} → argsEnhancers (actions)
   └ storyGlobals = {...meta.globals, ...story.globals}
StoryStore.args (ArgsStore) holds current args per storyId                (store/ArgsStore.ts)
StoryStore.userGlobals (GlobalsStore) holds globals                       (store/GlobalsStore.ts)
getStoryContext → prepareContext: targets, mapping, conditional `if`      (store/StoryStore.ts:270, prepareStory.ts:302)
```

All paths in this block are under `core/src/preview-api/modules/`.

### 1.2 CSF story format (what the store accepts)

- Default export = meta (`title`, `component`, `subcomponents`, `args`, `argTypes`, `parameters`,
  `decorators`, `loaders`, `beforeEach`, `afterEach`, `render`, `play`, `tags`, `globals`,
  `includeStories`/`excludeStories`). Named exports = stories (object, or a function for CSF1/2).
  `__namedExportsOrder` sets the order (`processCSFFile.ts:41`).
- CSF4 "factories" (`definePreview(...).meta(...).story(...)`) are detected with `isStory()`. They
  carry their own composed project annotations (`processCSFFile.ts:43-79`, `csf/csf-factories.ts`).
  Test children of a story (`story.test(...)`) become extra entries with ids from `toTestId`.
- `normalizeStory` (`store/csf/normalizeStory.ts:15-55`): the id is `parameters.__id ||
  toId(meta.id, exportName)`. The name is `story.name || story.storyName || storyNameFromExport(key)`.
  A function export becomes `userStoryFn`. Arrays are normalized and argTypes go through
  `normalizeInputTypes`.
- `normalizeInputType` (`normalizeInputTypes.ts:28-44`):
  - `type: 'string'` becomes `{name:'string'}`.
  - `control: 'color'` becomes `{type:'color', disable:false}`.
  - `control: false` becomes `{disable:true}`.
  - A `control` object with a `type` gets `disable:false` unless it says otherwise. This lets a
    story re-enable a control that a parent disabled (#27091).
  - `name` defaults to the key.

### 1.3 argTypes enhancement and inference

Order of enhancers (`composeConfigs.ts:53-56`, `normalizeProjectAnnotations.ts:33-52`):
1. Renderer and addon enhancers without `secondPass`, e.g. React's `enhanceArgTypes`
   (`renderers/react/src/entry-preview-argtypes.ts:14`).
2. `inferArgTypes` (`store/inferArgTypes.ts:81`, `secondPass = true`).
3. `inferControls` (`store/inferControls.ts:76`, `secondPass = true`).

Each enhancer is reduced over the accumulated argTypes (`prepareStory.ts:266-279`).

**Docgen (`enhanceArgTypes`)** (`core/src/docs-tools/argTypes/enhanceArgTypes.ts:5-21`):
- If `parameters.docs.extractArgTypes` and `component` are set, it calls `extractArgTypes(component)`
  and merges the result under the user argTypes, so user values win.
- React's extractor (`renderers/react/src/extractArgTypes.ts`) reads `component.__docgenInfo` from
  react-docgen or react-docgen-typescript. A row becomes `{name, description, type:{required,
  ...sbType}, table:{type, jsDocTags, defaultValue}}`.
- TS type to SBType (`core/src/docs-tools/argTypes/convert/typescript/convert.ts:34-79`):
  - string, number, boolean and symbol map to scalars.
  - `Array` maps to `array`.
  - A signature maps to `function` or `object{value}`.
  - A union of literals (plus `null`, with `undefined` dropped) maps to `enum{value:[...]}`.
  - Other unions map to `union`. Everything else maps to `other`.
- On RN, `__docgenInfo` needs a babel docgen plugin in Metro. `@storybook/react-native` wires the
  React `argTypesEnhancers` and `extractArgTypes` (`react-native-storybook/packages/react-native/src/preview.test.ts`).
  How its Metro side injects docgen belongs to the RN research track.
- New in 10.x: `FEATURES.docgenServer` (`core/src/types/modules/core-common.ts:679-688`).
  - Docgen is computed on the dev server in a worker and queried by the manager through the
    "open service" `core/docgen`.
  - `prepareStory` then skips the second-pass enhancers (`prepareStory.ts:268-273`). The manager
    re-runs `inferArgTypes` and `inferControls` in `mergeServiceArgTypes`
    (`core/src/docs-tools/argTypes/docgenServiceArgTypes.ts:26-56`, called from
    `ControlsPanel.tsx:251-263`).
  - **Not portable to a device without a server.** Use the classic `__docgenInfo` path.

**`inferArgTypes`** (`inferArgTypes.ts:20-101`):
- For each key in `initialArgs` that has no user `type`, it infers an SBType from the value:
  - `typeof` primitive or function maps to `{name}`.
  - An array maps to `{name:'array', value: inferred from the first element}`.
  - An object maps to `{name:'object', value:{...fields}}`. `null`/`undefined` map to
    `object{}`. Cycles map to `other` "cyclic object" with a warning.
- Every user argType gets a `name` (`inferArgTypes.ts:97-100`).

**`inferControls`** (`inferControls.ts:26-94`):
- Runs only if `parameters.__isArgsStory` is set (`render.length > 0`, `prepareStory.ts:230`).
  It applies `parameters.controls.include`/`exclude`, then adds a control to each argType that has
  a `type` but whose control is unset.
- Inferred controls are merged *under* existing argTypes (`combineParameters(withControls, filtered)`).
  A user-specified `control` therefore wins.
- `include`/`exclude` (`filterArgTypes.ts:7-25`) take a `string[]` (exact names) or a `RegExp`
  (`name.match`). They match `argType.name || key`. Arg types they exclude are **removed from
  `argTypes` entirely**, not only hidden.
- Order of the mapping rules:
  1. `matchers.color` matches the name: a `string` type becomes `color`. Other types warn (except
     `enum`) and fall through.
  2. `matchers.date` matches the name: always `date`, whatever the type.
  3. Otherwise, by type:

| type | control |
| --- | --- |
| `array` | `object` |
| `boolean` | `boolean` |
| `string` | `text` |
| `number` | `number` |
| `enum` | `radio` if ≤ 5 values, else `select`; also sets `options: value` |
| `function`, `symbol` | `null` (no control) |
| anything else (`object`, `union`, `other`, `intersection`) | `select` if `options` is set, else `object` |

- **There are no default matchers in core.** `matchers` is `{}` unless set. The CLI writes
  `color: /(background|color)$/i, date: /Date$/i` into new projects' `preview.ts`
  (`lib/create-storybook/src/generators/configure.ts:163-186`). We should ship these as defaults.
- `/^on.*/` is not a controls matcher. It is the actions addon's `parameters.actions.argTypesRegex`
  (see §4).

### 1.4 argType fields that matter for controls

From `core/src/csf/story.ts:36-150` and `addons/docs/src/blocks/controls/types.ts`:

- `name`, `description`, `type` (SBType or scalar name), `defaultValue` (deprecated; use `table.defaultValue`).
- `control`: either `false`, a type string, or `{type, disable?, …params}`. Params:
  - `number`/`range`: `min`, `max`, `step`.
  - `color`: `presetColors: (string | {color, title?})[]`, `maxPresetColors` (default 27),
    `startOpen`.
  - `file`: `accept` (default `'image/*'`).
  - Options types: `labels: {[option]: label}`.
  - `text`: `maxLength`.
- `options: readonly primitive[]`, combined with `mapping: {[option]: anyValue}` for complex values.
  `validateOptions` errors if `options` contains objects or functions (`store/args.ts:141-148`).
- `if`: one of `{arg}` or `{global}`, plus one of `truthy` (default true), `exists`, `eq` or `neq`
  (`core/src/csf/includeConditionalArg.ts`). Using more than one throws.
- `table`:
  - `{disable, category, subcategory, type:{summary,detail}, defaultValue:{summary,detail}, readonly, jsDocTags}`.
  - `table.disable` hides the row.
  - `table.readonly` disables every control widget. Exception: `file` reads `control.readOnly`
    (`Files.tsx:51`), which is a Storybook inconsistency.
- `target`: args grouped by target (`args.ts:203-221`). Only untargeted args go to the component.
  Used by some renderers.
- `action`: string or boolean. The actions argsEnhancer creates an action for it (§4).

### 1.5 Runtime arg processing (`prepareContext`, `prepareStory.ts:302-347`)

Runs on every render, from `StoryStore.getStoryContext` (`StoryStore.ts:270-287`):
1. `argsByTarget = groupArgsByTarget(...)`. `args` becomes the untargeted group. `allArgs` and
   `unmappedArgs` keep the originals.
2. `mapping`: `args[k] = mapping[v] ?? v`, mapped element-wise for arrays.
3. Conditional args: if `includeConditionalArg(argType, mappedArgs, globals)` is false, the arg is
   **removed from the args passed to the story**. The ArgsTable also hides that row (§2).
4. `undecoratedStoryFn` calls `render(context.args, hideArgTypes(context))`. Reading
   `context.argTypes` inside `render` now **throws** `ArgTypesRemovedFromStoryContextError`
   (`store/csf/hideArgTypes.ts`). Decorators still see argTypes.

### 1.6 ArgsStore: validation, sanitising, reset, HMR (`store/ArgsStore.ts`)

- `setInitial(story)`: on first load, `args = initialArgs`. If a new version of the story arrives
  (HMR), it computes `deepDiff(oldInitial, current)` and re-applies that diff on top of the new
  `initialArgs` via `updateFromDelta`. User edits survive hot reloads.
- `update(storyId, partial)` runs for every `UPDATE_STORY_ARGS`. It does a shallow merge and
  **deletes keys whose value is `undefined`**. It does **no type or options validation**, so
  controls and `useArgs` updates are trusted.
- `updateFromDelta` (HMR) calls `validateOptions` (`args.ts:116-166`):
  - Drops values not in `options` (arrays are checked element-wise) with a `once.warn`.
  - Keeps `undefined`.
  - Uses `combineArgs` (deep merge that understands sparse arrays, `args.ts:86-114`).
- `updateFromPersisted` (URL args) first calls `mapArgsToTypes` (`args.ts:15-84`), which coerces
  by SBType:
  - `string` → `String()`, `number` → `Number()`, `boolean` → `'true'` check.
  - array and object: recursive.
  - `other`: keeps primitives only.
  - Incompatible values are dropped. Args with a `mapping` are passed through unchanged.
- Under `docgenServer`, validation infers argTypes on the fly (`ArgsStore.ts:19-26`).

**Reset** (`Preview.onResetArgs`, `preview-web/Preview.tsx:391-418`):
- `argNames` defaults to the union of the `initialArgs` keys and the current args keys.
- It sets each one to `initialArgs[name]`. `undefined` deletes the key through `update`.
- It then calls `onUpdateArgs`: re-render, then emit `STORY_ARGS_UPDATED`.

### 1.7 Globals (`store/GlobalsStore.ts`, `Preview.tsx:310-348`)

- `initialGlobals` and `globalTypes` come from project annotations (`composeConfigs.ts:57-58`).
- Allowed names = keys of `initialGlobals` ∪ keys of `globalTypes`. Unknown names are dropped
  with a warning (`GlobalsStore.ts:37-48`).
- `update(newGlobals)` does a shallow merge. A key set to `undefined` resets to its initial value.
- Story or meta `globals` (`storyGlobals`) override user globals in `context.globals`
  (`StoryStore.ts:281-284`).
  - (guess) The manager toolbar shows overridden globals as locked/disabled.
- `UPDATE_GLOBALS` → `GLOBALS_UPDATED {initialGlobals, userGlobals, storyGlobals, globals}`.
  Then **every active StoryRender re-renders**.
- Core addons contribute globals:
  - backgrounds: `{backgrounds: {value: undefined, grid: false}}` (`backgrounds/preview.ts`).
  - viewport: `{viewport: {value: undefined, isRotated: false}}` (`viewport/preview.ts`).
  - measure and outline: their own booleans (guess on exact keys).
- `globalTypes[x].toolbar = {title, icon, items: (string|{value,title,icon,right})[], dynamicTitle,
  shortcuts}` drives the toolbar dropdowns (`core/src/toolbar/types.ts`).

### 1.8 URL args serialisation (web only; useful as a deep-link format)

- Manager (`core/src/manager-api/modules/url.ts:357-400`):
  - On `STORY_ARGS_UPDATED` (debounced with `requestIdleCallback`) and on `SET_CURRENT_STORY`,
    it writes `?args=` from `buildArgsParam(initialArgs, args)`.
  - On `GLOBALS_UPDATED` it writes `?globals=`.
- `buildArgsParam` (`core/src/router/utils.ts:189-216`):
  - Takes the `deepDiff` against the initial values.
  - Drops "unsafe" keys and values. Allowed: keys matching `/^[a-zA-Z0-9 _-]*$/`; strings that are
    plain, numeric, hex or `rgb(a)/hsl(a)`; numbers; booleans; `Date`; null/undefined; arrays and
    plain objects of these.
  - Encodes special values as `!null`, `!undefined`, `!hex(…)`, `!rgba(…)` and `!date(ISO)`.
  - Uses picoquery with `;` as delimiter, `key:value`, and dot-nesting (`obj.key:val`).
  - Example: `args=label:Hello;size:large;obj.a:1;arr[0]:x`.
- Preview: `parseArgsParam` (`preview-api/modules/preview-web/parseArgsParam.ts`) is the exact
  inverse, with the same validation. `UrlStore` reads `?id=&viewMode=&args=&globals=`
  (`UrlStore.ts:80-100`) and keeps the URL in sync (`history.replaceState`, `UrlStore.ts:53-55, 122-123`).
- Persisted args are applied after `prepare` through `args.updateFromPersisted`
  (`PreviewWithSelection.tsx`, `renderSelection`).

---

## 2. Web Controls panel: full control list and exact UX

### 2.1 Panel and table

- The Controls panel is `core/src/controls/manager.tsx` plus `components/ControlsPanel.tsx`. It
  only registers if `FEATURES.controls`.
- Panel inputs: `useArgTypes()`, `useArgs()` giving `[args, updateArgs, resetArgs, initialArgs]`,
  and `useGlobals()`. The ArgsTable is keyed by `path`, so its state resets on story change
  (`ControlsPanel.tsx:88-132`).
- Panel parameters (`core/src/controls/types.ts`): `parameters.controls = {disable,
  disableSaveFromUI, include, exclude, expanded, matchers, presetColors, sort: 'none'|'alpha'|'requiredFirst'}`.
  `presetColors` is copied onto every color control that has none of its own
  (`ControlsPanel.tsx:67-80`).
- `ArgsTable` (`addons/docs/src/blocks/components/ArgsTable/ArgsTable.tsx`):
  - **Rows**: argTypes not `table.disable`, and whose `if` currently passes against the current
    args and globals (`:324, :394`). A bad `if` is swallowed in the UI.
  - **Grouping** (`:254-316`): by `table.category`, giving collapsible sections. Inside a section
    rows group again by `table.subcategory`. A `subcategory` without a `category` makes a top-level
    subsection. The rest are "ungrouped" and come first.
  - **Sort** (`:200-209`): `none` keeps declaration/docgen order. `alpha` sorts by name with
    `localeCompare`. `requiredFirst` puts required rows first, then alpha.
  - **Compact vs expanded**: compact (the default when there is at least one control) shows Name
    and Control. `expanded: true` adds Description (Markdown, plus `type.summary` and jsDoc tags)
    and Default (`table.defaultValue.summary`, expandable `detail`) (`ArgRow.tsx:108-155`). A
    required arg shows a red asterisk.
  - **Reset**: an Undo icon button in the header ("Reset controls") calls `resetArgs()` with no
    names, which resets all args (`ArgsTable.tsx:355-369, 438`). There is no per-row reset in the
    UI; `useArgs` supports it.
  - **Empty state**: "No controls" with setup docs link (`Empty.tsx`). A loading skeleton shows
    until `previewInitialized`.
  - **Save from UI** (dev only): when the args differ from `initialArgs`, a bottom bar offers
    "Save to story" and "Create new story". These send `SAVE_STORY_REQUEST` to the dev server, which
    rewrites the CSF file (`manager.tsx:31-118`, `components/SaveStory.tsx`). On device this needs
    a server (Metro/WebSocket), so treat it as optional.
- `ArgControl` (`ArgsTable/ArgControl.tsx`):
  - Maps `control.type` to a widget (`:28-44`).
  - No control, or `control.disable`: shows "-". If the control is not explicitly disabled and the
    type is not `function`, it also shows a "Setup controls" link.
  - Keeps a *local boxed value* while the input is focused, so external arg updates don't overwrite
    in-progress typing (`:58-66`).
  - Every change calls `updateArgs({[key]: value})` right away (color is debounced, see below).

### 2.2 Control types (the target behaviour list)

The `ControlType` union is in `core/src/csf/story.ts:36-50`. Widgets are in
`addons/docs/src/blocks/controls/`. `array` is accepted as an alias of `object` by `ArgControl`.

| `control.type` | Value produced | Web UX (exact) | Params |
| --- | --- | --- | --- |
| `boolean` | `boolean` | Two-segment switch labelled **False / True** (a checkbox with `role=switch`). If the value is `undefined`: an outline button **"Set boolean"** that sets `false`. A string `'true'` counts as true. (`Boolean.tsx:127-176`) | — |
| `text` | `string` | Multi-line **textarea**, placeholder "Edit string...", updates on each keystroke. If `maxLength` is set, a "n / max" counter shows and turns red at max. If `undefined`: **"Set string"** button sets `''` and focuses the field. A non-string value shows the error style. (`Text.tsx`) | `maxLength` |
| `number` | `number` | `<input type=number>`, placeholder "Edit number...". On each change: `parseFloat`; NaN shows the error style and emits nothing; otherwise **clamps to min/max** and emits. If `undefined`: **"Set number"** button sets `0` and selects the text. (`Number.tsx:28-135`) | `min`, `max`, `step` |
| `range` | `number` | Slider with the min label on the left and a fixed-width "current / max" label on the right. Decimals follow `step`. Shows "--" when undefined, with the thumb at min. Defaults: min 0, max 100, step 1. No "Set" button: dragging sets it. Green fill up to the thumb. (`Range.tsx:181-222`) | `min`, `max`, `step` |
| `color` | `string` (hex, rgba() or hsla(), keyword input allowed) | Text input ("Choose color...", selects all on focus) **plus a swatch button that opens a popover** with a react-colorful picker. The picker is Hex, RgbaString or HslaString depending on the current *color space*. Below it, **preset swatches**: `presetColors` plus colors used this session (MRU), capped at `maxPresetColors` (27). A swatch tooltip shows `title` or the value; the selected one is highlighted. A **"cycle color space"** button converts the value HEX → RGB → HSL and emits it. Changes are **debounced 200 ms**. Empty input emits `undefined`. `startOpen` opens the popover on mount. (`Color.tsx:246-471`) | `presetColors`, `maxPresetColors`, `startOpen` |
| `date` | **`number` (epoch ms)**, even if the initial arg was a `Date` | Two inputs: `<input type=date>` and `<input type=time>` (hours:minutes), local time. Each merges into the current value with `setFullYear` or `setHours/Minutes` and emits `getTime()`. Clearing either emits `undefined`. Invalid input keeps the field and marks it invalid. (`Date.tsx`) | — |
| `object` (and `array`) | any JSON value | If no value: **"Set object"** or **"Set array"** button (array when `type.name==='array'`) seeds `{}` or `[]` and opens the raw editor focused. Otherwise an **editable JSON tree** (react-editable-json-tree: expand/collapse, inline edit, + add key, − remove, Save/Cancel). A toggle button switches to a **raw JSON textarea**: the draft commits on blur, a parse error shows inline and **locks** the raw mode until fixed. Non-plain values (e.g. a string in an object control) show as a read-only collapsed tree. (`Object.tsx:177-450`) | — |
| `select` | one option's *value* | Native `<select>`. The first entry "Choose option..." is disabled once something is selected. Entries are labels (`labels[opt] ?? String(opt)`). (`options/Select.tsx`) | `labels` |
| `multi-select` | array of values | Native `<select multiple>` (list box, ctrl/cmd-click). | `labels` |
| `radio` | one value | Vertical list of radio buttons. | `labels` |
| `inline-radio` | one value | Same, laid out horizontally. | `labels` |
| `check` | array of values | Vertical list of checkboxes. Toggling one adds or removes it; the order follows click order. | `labels` |
| `inline-check` | array of values | Same, horizontal. | `labels` |
| `file` | **`string[]` of `blob:` object URLs** | `<input type=file multiple accept>`. Revokes the previous blob URLs on change. Reset when the value becomes null. (`Files.tsx`) | `accept` (default `image/*`) |

Notes for options controls (`options/Options.tsx:21-67`, `options/helpers.ts`):
- `options` is turned into a `{label: value}` object.
- The UI iterates `Object.keys(...)`, so **integer-like labels are sorted first by JS key order**.
  This is a Storybook quirk; decide whether to copy it.
- Matching uses strict `===` against the option values. With `mapping`, the arg holds the option
  key and the story receives the mapped value.
- A legacy object form of `options` (`{label: value}`) is still accepted.
- Missing `options` shows "-" and a warning.

---

## 3. Preview vs manager, the channel, and DOM dependence

### 3.1 Who owns what

**Preview side** (`core/src/preview-api/`, exported as `storybook/preview-api`, plus `storybook/internal/preview-api`):
- `StoryStore`, `ArgsStore`, `GlobalsStore`, `StoryIndexStore`, `prepareStory`/`prepareContext`,
  the enhancers, `processCSFFile`, `composeConfigs`.
- Preview hooks: `useArgs`, `useGlobals`, `useParameter`, `useChannel`, `useStoryContext`, and
  React-like `useState`/`useEffect`… for decorators (`modules/addons/hooks.ts`).
  - `useArgs` emits `UPDATE_STORY_ARGS`/`RESET_STORY_ARGS` (`hooks.ts:613-631`).
  - `useGlobals` emits `UPDATE_GLOBALS` (`hooks.ts:648-657`).
  - The hooks context is `globalThis.STORYBOOK_HOOKS_CONTEXT` (`hooks.ts:158-161`).
- Class hierarchy: `Preview` (channel listeners, store, args/globals handlers) →
  `PreviewWithSelection` (selection, rendering via `StoryRender`/`CsfDocsRender`/`MdxDocsRender`) →
  `PreviewWeb` (adds `UrlStore` and `WebView`, sets `globalThis.__STORYBOOK_PREVIEW__`;
  `PreviewWeb.tsx:9-19`).
- `StoryRender` (`render/StoryRender.ts`):
  - Phase type (`:38-49`): `preparing, loading, beforeEach, rendering, playing, played, completing,
    completed, afterEach, finished, aborted, errored`.
  - Each phase emits `STORY_RENDER_PHASE_CHANGED` (`:106-133`).
  - Order: loading (loaders, then beforeEach, with cleanups kept, `:292`) → rendering
    (`mount`/`renderToCanvas`) → playing/played (only on `forceRemount` and `autoplay`, `:333-380`)
    → completing (waitForAnimations) → completed → afterEach (`:403`) → finished, which emits
    `STORY_FINISHED` (`:416-428`).

**Manager side** (`core/src/manager-api/`, exported as `storybook/manager-api`):
- `ManagerProvider` with modules: stories, url, globals, layout, shortcuts, refs, settings,
  notifications, versions, whatsnew, open-in-editor (`manager-api/root.tsx:53-66`).
- Hooks: `useArgs` (`root.tsx:488`), `useGlobals` (`:507`), `useGlobalTypes` (`:517`),
  `useArgTypes` (`:527`), `useParameter` (`:372`).
- Holds the index (sidebar) and per-story `args`/`argTypes`/`parameters` copied from
  `STORY_PREPARED` and `STORY_ARGS_UPDATED` (`modules/stories.ts:1236-1330`).
- The Controls UI lives in `core/src/controls` plus the docs-blocks widgets.

### 3.2 Channel protocol (`core/src/core-events/index.ts`)

| Event | Direction | Payload / effect |
| --- | --- | --- |
| `SET_INDEX` | → manager | Index for refs/compat. The main manager fetches `./index.json` itself (`stories.ts:814-827`); the preview fetches it too (`Preview.getStoryIndexFromServer`, `Preview.tsx:203-210`). `STORY_INDEX_INVALIDATED` (from the server) makes both refetch. |
| `SET_GLOBALS` | preview → manager | `{globals, globalTypes}` after init (`Preview.tsx:235-245`). |
| `SET_CURRENT_STORY` | manager → preview | `{storyId, viewMode}` makes the preview render it. The preview replies `CURRENT_STORY_WAS_SET`. |
| `STORY_SPECIFIED` | preview → manager | Initial selection came from the URL. |
| `STORY_PREPARED` | preview → manager | `{id, parameters, initialArgs, argTypes, args}` (`PreviewWithSelection.tsx:504-510`). This is the **only** way the manager learns argTypes and parameters. |
| `UPDATE_STORY_ARGS` | manager/preview → preview | `{storyId, updatedArgs}`: `args.update` → re-render (or remount if the play function destructures `mount`) → `STORY_ARGS_UPDATED {storyId, args}` (`Preview.tsx:350-370`). |
| `RESET_STORY_ARGS` | → preview | `{storyId, argNames?}` (`Preview.tsx:391-418`). |
| `UPDATE_GLOBALS` | → preview | `{globals}` → `GLOBALS_UPDATED {initialGlobals,userGlobals,storyGlobals,globals}`, and all renders re-render. |
| `STORY_CHANGED` / `STORY_UNCHANGED` / `STORY_RENDERED` / `STORY_FINISHED` / `STORY_RENDER_PHASE_CHANGED` | preview → manager | Lifecycle. |
| `STORY_ERRORED` / `STORY_THREW_EXCEPTION` / `PLAY_FUNCTION_THREW_EXCEPTION` / `STORY_MISSING` / `CONFIG_ERROR` | preview → manager | Errors. |
| `FORCE_RE_RENDER` / `FORCE_REMOUNT` | → preview | Re-render all stories, or remount one (re-runs play). |
| `PRELOAD_ENTRIES` | manager → preview | Preload sibling stories after `STORY_FINISHED`. |
| `ARGTYPES_INFO_REQUEST/RESPONSE` | → preview | Request/response for a story's argTypes. |

In-process note: `new Channel({})` with no transport delivers events synchronously to local
listeners, unless `async: true` (`core/src/channels/main.ts:35-80`). Objects pass **by reference**,
with no telejson serialisation. Compared with the web:
- Functions survive the trip. The web drops them, hence `parameters.__hasSourceTransform`
  (`prepareStory.ts:231-234`).
- The manager receives live objects (args with `fn()` spies, mapping targets). The panel must
  treat them as immutable.

`@storybook/react-native` uses exactly this setup: one `Channel` set on both `managerAddons` and
`previewAddons` (`react-native-storybook/packages/react-native/src/Start.tsx:138-142`).

### 3.3 DOM / iframe dependence, module by module

| Module | DOM? | Notes |
| --- | --- | --- |
| `core/src/csf/*` (toId, includeConditionalArg, combineTags, csf-factories) | **None** | Pure. |
| `preview-api/modules/store/*` (StoryStore, ArgsStore, GlobalsStore, prepareStory, infer*, args.ts) | **None** | Reads optional `globalThis.FEATURES` and `globalThis.DOCS_OPTIONS`. Uses `memoizerific`, `es-toolkit`. |
| `preview-api/modules/addons/hooks.ts`, `decorators.ts`, `make-decorator.ts` | **None** | `globalThis.STORYBOOK_HOOKS_CONTEXT`. |
| `channels/main.ts` (`Channel`) | **None** | The postMessage transport (`channels/postmessage/`) and websocket transport are web-only or optional. |
| `Preview.tsx` | Light | `globalThis.fetch(STORY_INDEX_PATH)` in `getStoryIndexFromServer` (override it). `navigator?.userAgent` optional. |
| `PreviewWithSelection.tsx` | Light, guarded | `globalWindow.onkeydown = …` (an assignment, harmless on RN). `addEventListener?.` is optional-chained. `setupContentResizeBroadcast` and `setupStoryFreezer` return early when there's no `window`/`document` (`setupContentResizeBroadcast.ts:418-425`, `setupStoryFreezer.ts:283-288`). `shouldAutoplay({search: location?.search ?? ''})`. `isEmbedded()` reads `window.parent`. |
| `render/StoryRender.ts` | Light | `window?.addEventListener?.('error')` during play. **`teardown` falls back to `window?.location?.reload?.()` if a render won't finish** (`:507`). RN overrides `teardownRender` to abort instead (`Start.tsx:94-106`). `waitForAnimations` no-ops without `document.getAnimations` (`animation-utils.ts:14-16`). |
| `render/CsfDocsRender.ts`, `MdxDocsRender.ts`, `DocsContext` | **Heavy** | Docs renderer = `@storybook/addon-docs` blocks on react-dom. "it isn't currently possible to use a docs renderer outside of 'web' mode" (`CsfDocsRender.ts:145`). |
| `UrlStore.ts`, `WebView.ts`, `PreviewWeb.tsx`, `simulate-pageload.ts` | **Heavy** | `location`, `history.replaceState`, `document.title`, DOM roots, classes `sb-show-main`… Replace them. |
| `manager-api` `ManagerProvider` | **Heavy** | Needs router `location`/`navigate` (`root.tsx:145-234`), `store2` local/sessionStorage (`store.ts`), `document.activeElement` (layout, shortcuts), `fetch('./index.json')`, `requestIdleCallback`. Only the `addons` registry (`manager-api/lib/addons.ts`) is light. |
| `router/utils.ts` (`buildArgsParam`, `queryFromLocation`), `parseArgsParam.ts` | **None** (pure, picoquery) | Reusable for deep links. |
| Controls widgets and ArgsTable (`addons/docs/src/blocks/...`) | **Web-only UI** | emotion, react-colorful, HTML inputs, `URL.createObjectURL`. Reimplement. |
| `actions/runtime/action.ts` | Light | `channel.emit(EVENT_ID, …)`. Synthetic-event serialisation assumes web events; RN pools events, and `react-native/src/patchChannelForRN.ts` snapshots them. |
| `instrumenter` | **Iframe-assuming** | Only instruments if `window.parent !== window`, or `?instrument=true` (`instrumenter.ts:760-770`). On RN, `globalThis.window` is `undefined`, so `undefined === undefined` and **nothing is instrumented** unless forced. State is kept on `window.parent`. |
| `test/preview.ts` (`enhanceContext`) | Guarded | `canvas = within(canvasElement)` only if it is an `HTMLElement`. `userEvent.setup()` only if `document && HTMLElement` (`test/preview.ts`, "skip it where there is none, such as React Native"). |

**Conclusion:** a no-DOM `PreviewWithSelection` subclass with a custom `SelectionStore` and `View`
works. `@storybook/react-native` already does this (`Start.tsx:81-200`):
- `View` methods are no-ops and `prepareForStory` returns a dummy root.
- `renderToCanvas: ctx => view._setStory(ctx.storyContext)`, so a React tree renders the story
  from context.
- It overrides `getStoryIndexFromServer` to return an index built at runtime.
- It serialises `renderSelection` because concurrent calls are unsafe.
- It disables `FEATURES.measure/outline/interactions/viewport/highlight/backgrounds`.

---

## 4. Other features: portability

| Feature | Where | Portable on device? |
| --- | --- | --- |
| **Decorators** | `prepareStory.ts:107-122`, `decorators.ts` (`defaultDecorateStory`, `sanitizeStoryContextUpdate`), hooks via `applyHooks` | **Yes, as-is.** Order: story → meta → project (inner to outer). `projectAnnotations.applyDecorators` can override. |
| **Loaders** | `prepareStory.ts:50-66` | **Yes.** project → meta → story; each level runs in parallel; results merge into `context.loaded`; abort-aware. |
| **beforeEach / afterEach / beforeAll** | `prepareStory.ts:68-99`, `composeConfigs.ts:60`, `Preview.runBeforeAllHook` | **Yes.** beforeEach cleanups run on `cleanupStory` (`StoryStore.ts:293-305`). |
| **mount** | `prepareStory.ts:126-143`, `StoryRender.ts:254-264`, `mount-utils.ts` (`mountDestructured` parses the play function's *source text* for `{ mount }`) | **Mostly.** Default mount = `renderToCanvas()`, then `context.canvas`. Risk: Hermes `Function.prototype.toString` may not return source, so `mountDestructured` would return false (guess; verify on Hermes). |
| **Play functions** | `StoryRender.ts:333-380` | **Runs**, but `storybook/test` has no `canvas` or `userEvent` without a DOM (`test/preview.ts`), and the instrumenter is off outside iframes (step-through debugger and Interactions panel won't work). Needs RN-specific queries (e.g. `@testing-library/react-native` against our render tree) plus our own instrumenter wiring. |
| **`fn()` spies, `storybook/test`** | `test/spy.ts` (@vitest/spy), `actions/loaders.ts` (`onMockCall` → `action(name)`), `test/preview.ts` (`traverseArgs` names spies after their arg key; wraps explicit actions in spies) | **`fn()` works on RN.** An RN example imports it (`react-native-storybook/examples/expo-new-wrapper-example/components/Button/Button.stories.tsx:2`). `storybook/test` also imports `@testing-library/dom` and `user-event` (`test/testing-library.ts:1-3`): heavier bundle, DOM-free at import (guess, since RN examples load it). |
| **Actions** | `actions/addArgsHelpers.ts`, `actions/runtime/action.ts` | **Yes.** argsEnhancers: `argType.action` → `action(name)`; `parameters.actions.argTypesRegex` (e.g. `'^on.*'`) → *implicit* actions for matching argTypes missing from `initialArgs`. Implicit actions **throw** if called while rendering or playing (`action.ts:55-70`). Each action emits `EVENT_ID` with `{id, count, data:{name,args}, options}`. Needs a native Actions panel (`@storybook/addon-ondevice-actions` exists). |
| **Backgrounds** | `backgrounds/decorator.ts` injects `<style>` on `.sb-show-main` | **Reimplement** as a decorator that wraps the story in a `View` with `backgroundColor` (RN has `FEATURES.ondeviceBackgrounds`). Keep the API: `parameters.backgrounds = {options: {key:{name,value}}, disable, grid}`, `globals.backgrounds = {value, grid}`. Defaults: light `#F8F8F8`, dark `#333` (`backgrounds/defaults.ts`). |
| **Viewport** | Manager-side iframe resizing; preview only sets globals | **Reimplement** (or drop): wrap the story in a fixed-size `View`. Keep `parameters.viewport.options` and `globals.viewport = {value, isRotated}`. |
| **Measure / outline / highlight** | DOM overlays and CSS injection (`measure/util.ts`, `outline/helpers.ts`, `highlight/useHighlights.ts`) | **No.** Would need native view-hierarchy inspection. Disable with `FEATURES.*=false`. |
| **Globals / toolbar** | `toolbar/` manager UI from `globalTypes[x].toolbar` | **Logic yes, UI reimplement**: a native menu per toolbar global. Store and events work as-is. |
| **Tags** | `combineTags` (`csf`), defaults `dev`, `test` (+`autodocs` if `DOCS_OPTIONS.autodocs===true`), `play-fn`/`test-fn` (`shared/constants/tags.ts`, `prepareStory.ts:187-204`) | **Yes.** The `!tag` negation is handled by `combineTags`. Sidebar filtering by tag is manager logic to reimplement. Entries without `dev` should be hidden (guess at manager rule; RN has `storyTags.ts`). |
| **Docs / autodocs** | `CsfDocsRender`, `@storybook/addon-docs` blocks (react-dom, MDX) | **No.** Possible: a native "Docs" view built from `argTypes` (description, type, default) and `parameters.docs.description`, i.e. the ArgsTable in expanded mode. No MDX. |
| **Story index** | Build time on the server: `core-server/utils/StoryIndexGenerator.ts` (csf-tools/babel static parsing; autoTitle from `stories` globs; `index.json`); runtime consumer: `StoryIndexStore` | **Runtime build** like RN: `require.context` over the globs, evaluate the modules, then build entries `{id, name, title, importPath, tags, type:'story', subtype}`. Helpers: `userOrAutoTitleFromSpecifier`, `sortStoriesV7` (exported from `storybook/preview-api`). Static parsing isn't needed on device: all modules are bundled anyway. Fast Refresh needs the index rebuilt and `onStoryIndexChanged()` (RN `Start.tsx:232-233`). |
| **Save story from controls** | `controls/manager.tsx` + server | Optional; needs a Metro/WebSocket dev-server channel. |
| **URL args / deep links** | `router/utils.ts`, `parseArgsParam.ts` | Logic reusable for `myapp://storybook?path=/story/…&args=…`. |

---

## 5. Recommendation

### Reuse as-is (from the `storybook` package, same version as `@storybook/react`)

1. **The whole preview store**: `StoryStore`, `ArgsStore`, `GlobalsStore`, `prepareStory`,
   `prepareContext`, `processCSFFile`, `composeConfigs`/`normalizeProjectAnnotations`, the
   enhancers (`inferArgTypes`, `inferControls`, React `enhanceArgTypes`), `filterArgTypes`,
   `validateOptions`/`mapArgsToTypes`/`combineArgs`/`deepDiff`, and `includeConditionalArg`.
   This is what makes args/argTypes behave like core, including HMR arg preservation and
   conditional and mapped args.
2. **`PreviewWithSelection`**, subclassed:
   - a custom no-op `View`;
   - an in-memory `SelectionStore`;
   - `renderToCanvas` that pushes `storyContext` into our React tree;
   - `getStoryIndexFromServer` overridden as a class method (not patched after construction; see risks);
   - `teardownRender` overridden to abort instead of reload;
   - `renderSelection` serialised.
   Take this from `@storybook/react-native`'s `Start.tsx`.
3. **`Channel`** (in-memory), and preview hooks (`useArgs`, `useGlobals`, `useParameter`,
   `useChannel`) for decorators.
4. **Actions runtime, `fn()`, loaders/beforeEach/mount/play machinery, tags.**
5. **Pure helpers** for UI logic:
   - `normalizeOptions`/`selectedKey(s)` semantics (`addons/docs/src/blocks/controls/options/*`);
     copy them, they're small and live inside addon-docs;
   - `groupRows` and sort functions (`ArgsTable.tsx:200-316`); copy;
   - `buildArgsParam`/`parseArgsParam` for deep links.

### Reimplement natively (nitro-ui)

- **Manager**: do **not** use `ManagerProvider`, which needs a router, web storage and `document`.
  Write a small manager store:
  - listens to `STORY_PREPARED`, `STORY_ARGS_UPDATED`, `GLOBALS_UPDATED`, `SET_GLOBALS` and
    `CURRENT_STORY_WAS_SET`;
  - emits `SET_CURRENT_STORY`, `UPDATE_STORY_ARGS`, `RESET_STORY_ARGS` and `UPDATE_GLOBALS`;
  - holds the index (sidebar tree, search, tags).
  Mirror the manager hook signatures (`useArgs` → `[args, update, reset, initialArgs]`,
  `useArgTypes`, `useGlobals`, `useGlobalTypes`, `useParameter`) so addon code ports easily.
  `@storybook/react-native` has its own manager; look at what it reuses (RN track).
- **Controls panel and every widget** in §2.2, with the same value semantics (types, `undefined`
  "Set …" buttons, clamping, debounce, date as epoch ms, file as URIs, options via labels/mapping).
  Suggested native mapping (guess; check nitro-ui's catalog):

  | Control | Native widget |
  | --- | --- |
  | boolean | Switch |
  | text | TextInput (multiline) |
  | number | Numeric TextInput + stepper |
  | range | Slider |
  | select / radio | Native picker or menu; segmented control for inline-radio when there are few options |
  | multi-select / check | Checklist in a bottom sheet |
  | color | Native color picker (UIColorPickerViewController / Android) + preset grid |
  | date | Native date + time pickers |
  | object | JSON text editor in a bottom sheet + tree view |
  | file | Native document/image picker producing `file://` URIs |

- **ArgsTable features**: category/subcategory sections, sort modes, `expanded`, the reset-all
  button, conditional row hiding, `table.disable`, `table.readonly`, required marker.
- **Toolbar** for `globalTypes`, **backgrounds** and **viewport** as native decorators, the
  **actions log**, and a native "docs" view with no MDX.

### Main risks

1. **Version coupling**: `PreviewWithSelection`, `StoryRender` and the store are semi-internal
   (`storybook/internal/preview-api`). They change between minors (the `docgenServer` split,
   `hideArgTypes`, and the 10.x `teardown` reload behaviour all landed recently). Pin `storybook`
   exactly and add contract tests.
2. **Concurrency and teardown**:
   - `renderSelection` is not re-entrant.
   - `teardown` reloads the page on an unfinished render.
   - `initialize()` runs in the constructor, so `getStoryIndexFromServer` must be overridden as a
     method, not patched after `new`. RN patches it after `new` and relies on
     `getProjectAnnotations` being async (`Start.tsx:202`).
3. **Docgen on RN**: argType inference quality depends on a Metro babel docgen plugin
   (`__docgenInfo`). Server docgen (`docgenServer`) does not apply. Without docgen, only
   `initialArgs`-based inference works: no enums, no descriptions.
4. **Interactions/testing**: the instrumenter assumes an iframe, and `canvas`/`userEvent` assume a
   DOM. Play functions run, but with no step debugger or Interactions panel unless we force
   instrumentation (`?instrument=true` only works through `window.location`; we'd need to patch or
   call `new Instrumenter()` ourselves). `mountDestructured` relies on `Function.toString()`
   source, which is risky on Hermes.
5. **In-process channel semantics**: the manager gets live references, not serialised copies.
   Mutating `args` or `argTypes` in the UI corrupts the store, so freeze or clone. Events are
   synchronous by default, so emits inside React render can cause re-entrant updates. Consider
   `async: true`.
6. **Behaviour quirks to copy deliberately**:
   - `update` does no validation.
   - `Object.keys` option order.
   - Date control emits a number.
   - Excluded argTypes are deleted, not hidden.
   - Story-level `globals` override toolbar values.
   - Controls are inferred only when `render.length > 0`.
   - Default `matchers` come only from the CLI template.
