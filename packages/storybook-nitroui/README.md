# storybook-nitroui

A Storybook framework for [NitroUI](https://github.com/margelo/nitro-ui) apps. Stories are written in CSF
like any React Storybook. The Storybook server indexes them, computes argTypes from TypeScript docgen and
bundles a dev-only entry with NitroUI's Rolldown pipeline. The NitroUI app then loads that bundle and
renders the story list, the canvas and the controls natively on the device.

Pinned to `storybook@11.0.1` and NitroUI `0.3.0`.

## Setup

```sh
bun add -d storybook@11.0.1 storybook-nitroui \
  typescript@npm:@typescript/typescript6@^6.0.2 @typescript/native@npm:typescript@7.0.2
```

TypeScript 7 has no compiler API, and docgen needs one. The alias installs TypeScript 6 as `typescript`
for docgen and keeps TypeScript 7 available as `@typescript/native`.

`.storybook/main.ts`:

```ts
import type { StorybookConfig } from 'storybook-nitroui'

const config: StorybookConfig & { stories: string[] } = {
  stories: ['../src/**/*.stories.tsx'],
  framework: { name: 'storybook-nitroui', options: {} },
}
export default config
```

`.storybook/index.tsx` is the dev-only entry. The Storybook server bundles it instead of `src/index.tsx`:

```tsx
import { registerApp } from 'nitro-ui-renderer'
import { Storybook } from 'storybook-nitroui/device'

registerApp(Storybook)
```

`.storybook/preview.tsx` takes the usual project annotations (decorators, parameters, argTypes, globals,
loaders). Decorators return NitroUI elements.

Stories:

```tsx
import type { Meta, StoryObj } from 'storybook-nitroui'
import { Button } from './Button'

const meta = { component: Button, args: { label: 'Press me' } } satisfies Meta<typeof Button>
export default meta
export const Primary: StoryObj<typeof meta> = { args: { variant: 'primary' } }
```

## Running

```sh
bun run storybook          # storybook dev --port 6006 --ci
```

This starts Storybook on 6006 and the NitroUI dev server on 8082 (`nitro-ui start` keeps 8081). Launch the
installed Debug app against it:

- iOS simulator: launch argument `-NitroUIDevServerURL http://localhost:8082`
  (for example `xcrun simctl launch <udid> com.example.example -NitroUIDevServerURL http://localhost:8082`).
- Android: `adb reverse tcp:8082 tcp:8082`, then start the activity with
  `--es NitroUIDevServerURL http://localhost:8082`.
- On macOS the server also advertises itself over Bonjour (`_nitroui._tcp`) as "<project> Storybook".

Adding, renaming or deleting a story file regenerates the index and hot-updates the device. Editing a
story or component goes through React Refresh, and editing `preview.tsx` swaps the project annotations.

Static flow:

```sh
bun run build-storybook                        # storybook build: index.json, docgen, nitroui/storybook.{ios,android}.js
storybook-nitroui serve storybook-static       # serves the prebuilt bundle on 8083, same launch arguments
```

The static bundle is minified, has no HMR runtime and needs no Storybook server.

## Framework options

| Option | Default | |
| --- | --- | --- |
| `entry` | `.storybook/index.tsx` | Dev-only entry the server bundles. |
| `port` | `8082` | Bun dev server port. |
| `initialStoryId` | none | Story opened at launch, over the story list. |
| `lazyStories` | `true` | Evaluate a story file only when it is selected. `false` imports all of them at startup. |
| `reactCompiler` | from `app.json` | Run the React Compiler on app code. |

See [docs/perf.md](../../docs/perf.md) for startup numbers with 500 story files.

## Release builds

Nothing in the app's own entry imports Storybook. The Storybook server bundles `.storybook/index.tsx`
in its place, so `nitro-ui bundle`, Release builds and the app's normal dev bundle never contain it. Keep
`storybook` and `storybook-nitroui` in `devDependencies` and do not import `storybook-nitroui/device`
from `src/`.

## Device API

Everything below comes from `storybook-nitroui/device`.

`<Storybook manager? controls? />` mounts the runtime. `manager` replaces the whole UI (default
`DefaultManager`). `controls` is a `ControlRegistry` that maps a control type to a component.

`getStorybook()` returns the singleton runtime:

- `channel`: the in-process Storybook `Channel`, also set with `addons.setChannel`.
- `preview`: a DOM-free `PreviewWithSelection`.
- `manager`: a `ManagerStore` with state `{ index, storyId, stories[id]: { args, initialArgs, argTypes, parameters }, globals, globalTypes }`.
  Its methods are `selectStory(id)`, `updateArgs(id, args)`, `resetArgs(id, argNames?)` and `updateGlobals(globals)`.
- `view`: a `NitroView` with `root` (the story's own React root) and `status` (a `Store` of the canvas state: idle, preparing, rendering, main or error).
- `loadedStoryFiles`: the set of story files that have been imported.

Hooks:

- `useStorybookState(selector)`, `useStoryIndex()`, `useSelectedStoryId()` and `useCurrentStory()`.
- `useArgs()` returns `[args, updateArgs, resetArgs, initialArgs]`.
- `useArgTypes()`, `useGlobals()`, `useGlobalTypes()`, `useParameter(key, default)` and `useCanvasStatus()`.
- `useStorybookApi()` returns `{ selectStory, updateArgs, resetArgs, updateGlobals, channel }`.

Components:

- `StoryCanvas`: hosts the story root and the loading and error overlay.
- `StoryList` (with `storyRows(index)`) and `ArgsPanel`.
- `Control` and `TextControl`, plus `ControlsContext`, `ControlRegistry`, `ControlProps` and `controlType`.

Channel events:

- The manager emits `SET_CURRENT_STORY`, `UPDATE_STORY_ARGS`, `RESET_STORY_ARGS` and `UPDATE_GLOBALS`.
- It listens to `STORY_PREPARED`, `STORY_ARGS_UPDATED`, `CURRENT_STORY_WAS_SET`, `STORY_SPECIFIED`,
  `SET_GLOBALS` and `GLOBALS_UPDATED`.
- The preview emits the standard events, such as `STORY_RENDERED`, `STORY_ERRORED` and `STORY_THREW_EXCEPTION`.

Custom controls receive `{ name, argType, type, value, onChange }`:

```tsx
<Storybook controls={{ boolean: SwitchControl, color: ColorControl }} />
```

A custom manager can be assembled from the same pieces:

```tsx
function MyManager() {
  const story = useCurrentStory()
  return story ? <StoryCanvas /> : <StoryList onSelect={(id) => getStorybook().manager.selectStory(id)} />
}
registerApp(() => <Storybook manager={MyManager} />)
```

## NitroUI workarounds

Each is marked with a `// TODO:` in the source.

- NitroUI's dev server has no plugin or route hook, so `src/server/dev-server.ts` re-implements its protocol (`/client.js`, `/app.js`, `/hmr`, `/symbolicate`, `/assets`) with Storybook's virtual modules added.
- `refreshPlugin` and `optimizeNitroReexports` are not exported from `nitro-ui-bundler`. The first is copied and the second is loaded by file path.
- There is no API to host a second React root inside a view. `renderRoot` gets a proxy controller whose `view` is the canvas view.
- The console formatter `JSON.stringify`s whole objects, and Storybook objects run Hermes out of memory. Console output is bounded in `src/device/shims.ts`.
- Hermes lacks `EventTarget`, `Event`, `CustomEvent`, `crypto.getRandomValues`, `structuredClone` and an object-valued `process.env`, which Storybook's preview code needs. These are shimmed in `src/device/shims.ts`.
- iOS `TextInput` inserts smart quotes, so the object control normalises them before `JSON.parse`.
- There are no dynamic system colors yet (#895), so the theme picks colors from `useColorScheme`.
- Storybook's `core/docgen` service is internal-only. It is read with `{ internal: true }`.
