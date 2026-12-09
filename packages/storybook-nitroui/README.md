# storybook-nitroui

A Storybook framework for [NitroUI](https://github.com/margelo/nitro-ui) apps. Stories are written in CSF
like any React Storybook. The Storybook server indexes them, computes argTypes from TypeScript docgen and
bundles a dev-only entry with NitroUI's Rolldown pipeline. The NitroUI app then loads that bundle and
renders the story list, the canvas and the controls natively on the device.

Pinned to `storybook@11.0.3` and NitroUI `0.4.0`.

## Setup

```sh
bunx storybook-nitroui@latest init
```

`init` writes the three `.storybook` files below, adds the package scripts and adds `storybook-static` and
`*storybook.log` to the app's `.gitignore` if it has one. It adds a section for coding agents to `AGENTS.md`
(and to a `CLAUDE.md` that doesn't import it), between markers that a later `init` refreshes. In an app without stories, it also adds an example `Button` with stories in
`src/stories/`. Then it installs the packages with the package manager of the app's lockfile (Bun, npm, pnpm
or Yarn). With `--skip-install` it prints the command instead. With Bun, that is:

```sh
bun add --exact storybook-nitroui-controls@<version> storybook-nitroui-containers@<version> nitro-mmkv@0.4.0
bun add -D --exact storybook@11.0.3 storybook-nitroui@<version>
```

The first three contain native views, so they must be direct dependencies of the app for `nitro-ui prepare`
to link them. Rebuild the app after adding them.

Docgen uses the app's `typescript` when it has a TypeScript API: the compiler API (TypeScript 6) or the
native API (TypeScript 7.1 and newer). TypeScript 7.0, which new NitroUI apps get, has neither, so docgen
uses the TypeScript 6 that `storybook-nitroui` depends on. The app's `typescript` and `tsc` stay as they
are. To pick the TypeScript docgen uses, set Storybook's
[`typescript.docgenSpecifier`](https://storybook.js.org/docs/api/main-config/main-config-typescript) in
`main.ts`.

`.storybook/main.ts`:

```ts
import type { StorybookConfig } from 'storybook-nitroui'

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.tsx'],
  framework: { name: 'storybook-nitroui', options: {} },
}
export default config
```

`.storybook/index.tsx` is the dev-only entry. The Storybook server bundles it instead of `src/index.tsx`,
with the same Rolldown plugins as `nitro-ui start`, including those in `app.json` `bundler.plugins`:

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

`init` also adds `.storybook/**/*` to the `include` in `tsconfig.json`, so the app's `typecheck` covers
Storybook's files. NitroUI's template includes only `src`, and TypeScript skips folders that start with a
dot unless a pattern names them, so a bare `.storybook` matches nothing. If the tsconfig has no `include`
(TypeScript then uses its defaults), init leaves it alone and prints the pattern to add:

```json
{ "extends": "nitro-ui-cli/tsconfig.json", "include": ["src", ".storybook/**/*"] }
```

The three packages run from their TypeScript sources, as NitroUI's packages do: NitroUI's bundler compiles
them into the app's bundle. For type-checking they publish declaration files (`types/`, generated from the
sources under NitroUI's base config), and `package.json` points TypeScript at those. The app's compiler
options therefore don't reach the packages' internals, and stricter flags such as `noUncheckedIndexedAccess`,
`exactOptionalPropertyTypes` and `noPropertyAccessFromIndexSignature` report no errors in them while
`skipLibCheck` is on (NitroUI's base config sets it). NitroUI's own packages (`nitro-ui-renderer`,
`nitro-ui-navigation`, …) still ship only sources, so those flags report errors inside them, with or without
Storybook. The declarations use extensionless relative imports, so they need `"moduleResolution": "bundler"`,
which NitroUI's base config uses.

`main.ts` runs in Node, but this config types `process.env` for the NitroUI bundle (as a string). Read
environment variables through `process.env as unknown as Record<string, string | undefined>`.

## Running

```sh
bunx nitro-storybook ios       # or android
```

This picks a device, starts `storybook dev` (or reuses this project's running one), builds and installs the
app when native code changed, forwards ports on Android, and opens the app on Storybook. The
[root README](https://github.com/dannyhw/storybook-nitroui#the-nitro-storybook-command) lists the flags; `nitro-storybook --help` has
them all, and `--json` prints machine-readable events.

Without the launcher, `storybook dev` starts Storybook on 6006 and the device dev server on 8082 (or the
next free port; `nitro-ui start` keeps 8081). Launch the installed Debug app against it:

- iOS simulator: launch argument `-NitroUIDevServerURL http://localhost:8082`.
- Android: `adb reverse tcp:8082 tcp:8082` and `adb reverse tcp:6006 tcp:6006`, then start the activity
  with `--es NitroUIDevServerURL http://localhost:8082`.
- On macOS the server also advertises itself over Bonjour (`_nitroui._tcp`) as "<project> Storybook", so it
  shows in the NitroUI dev launcher's server list.

### Open in editor

NitroUI's dev error sheet (the error pill, then the source card or a stack frame) can open the source
in your editor, as it does under `nitro-ui start`. The device dev server opens it with
[`launch-editor`](https://github.com/vitejs/launch-editor), the same package NitroUI and web Storybook
use: it uses the editor in `LAUNCH_EDITOR` (for example `LAUNCH_EDITOR=cursor`), or else guesses from the
running editors, then `VISUAL` and `EDITOR`. Set it in the environment that starts Storybook:

```sh
LAUNCH_EDITOR=code bunx nitro-storybook ios
```

The device never sends a path, only an id that `/symbolicate` handed out for a source-mapped location,
so the server only opens files that are in the bundle.

Adding, renaming or deleting a story file regenerates the index and hot-updates the device. Editing a
story or component goes through React Refresh, and editing `preview.tsx` swaps the project annotations.

Static flow:

```sh
bun run build-storybook                      # storybook build: index.json, docgen, nitroui/storybook.{ios,android}.js
nitro-storybook serve storybook-static       # serves the prebuilt bundle on 8083; launch the app against it
```

The static bundle is minified, has no HMR runtime and needs no Storybook server.

## Framework options

| Option | Default | |
| --- | --- | --- |
| `entry` | `.storybook/index.tsx` | Dev-only entry the server bundles. |
| `devServer.host` | `localhost`, or the network address for an iPhone | Address devices use to reach the device dev server. `'lan'` always uses the network address. Env: `STORYBOOK_NITROUI_HOST`. |
| `devServer.port` | `8082`, or the next free port | Bun dev server port. Env: `STORYBOOK_NITROUI_PORT`. |
| `initialStoryId` | the last story | Story opened at launch. Env: `STORYBOOK_NITROUI_STORY`. |
| `lazyStories` | `true` | Evaluate a story file only when it is selected. `false` imports all of them at startup. |
| `liveVideo` | `true` | Offer live video of simulators, emulators and Android phones in the web preview ([Live device video](#live-device-video)). `false` never offers it; tiles show a screenshot after each render. |
| `reactCompiler` | from `app.json` | Run the React Compiler on app code. |

See [docs/perf.md](https://github.com/dannyhw/storybook-nitroui/blob/main/docs/perf.md) for startup numbers with 500 story files.

## Release builds

Nothing in the app's own entry imports Storybook. The Storybook server bundles `.storybook/index.tsx`
in its place, so `nitro-ui bundle`, Release builds and the app's normal dev bundle never contain it. Keep
`storybook` and `storybook-nitroui` in `devDependencies` and do not import `storybook-nitroui/device`
from `src/`.

The bundler plugin in the next section changes this only when `STORYBOOK_NITROUI_STANDALONE` is set.

## Standalone Storybook app

A standalone Storybook app is a Release build that opens Storybook instead of the app. It contains every
story, the preview and the docgen, compiled to Hermes bytecode like the app's own Release JavaScript. It
needs no Storybook server, so you can send it through TestFlight, Play internal testing or as an APK, and
people can browse the stories on their own phones.

### Setup

List the bundler plugin in `app.json`:

```json
{
  "bundler": { "plugins": ["storybook-nitroui/bundler-plugin"] }
}
```

NitroUI's Release bundle step (the Xcode "Bundle JavaScript" phase and the Gradle bundle task) runs the
plugins in `bundler.plugins`. When `STORYBOOK_NITROUI_STANDALONE` is set to `1`, this plugin runs
`storybook build`, which writes the story index, docgen and a standalone entry to `.nitro/storybook-build/`.
It then bundles that entry instead of the app's `entry`. Without the variable, and in dev bundles, the
plugin does nothing.

Then build:

```sh
bunx nitro-storybook build-app ios --device <simulator UDID>
bunx nitro-storybook build-app android --device <adb serial>
```

`build-app` sets the variable and runs `nitro-ui <platform> --release`. Without `--device` it only builds.
`main.ts` options such as `initialStoryId` and `lazyStories` apply as in `storybook build`.

This build has the app's bundle identifier and application ID, so it replaces the app on the device. To
install it next to the app, or to upload it to TestFlight or Play, give it its own identity
([App identity](#app-identity)).

### App identity

The native projects belong to the app, so `storybook-nitroui` does not edit them. The setup below takes a
few lines per platform. [`apps/example`](https://github.com/dannyhw/storybook-nitroui/tree/main/apps/example)
has all of it: `ios/Storybook.xcconfig`, the `storybook` build type and the `storybook:app:ios` and
`storybook:app:android` scripts.

**iOS.** Add an xcconfig with the Storybook app's build settings, for example `ios/Storybook.xcconfig`:

```
PRODUCT_BUNDLE_IDENTIFIER = com.example.myapp.storybook
APP_DISPLAY_NAME = MyApp Storybook
STORYBOOK_NITROUI_STANDALONE = 1
```

Pass it to `build-app`:

```sh
bunx nitro-storybook build-app ios --xcconfig ios/Storybook.xcconfig
```

xcodebuild reads extra build settings from the file in `XCODE_XCCONFIG_FILE`, on top of the Release
configuration. `build-app` sets it to a file that includes yours. Xcode passes build settings to the
"Bundle JavaScript" phase as environment variables, so `STORYBOOK_NITROUI_STANDALONE` reaches the plugin
this way. The caller's environment would not reach it.

For the display name, set `CFBundleDisplayName` in `Info.plist` to `$(APP_DISPLAY_NAME)`, and add
`APP_DISPLAY_NAME = MyApp` to the app target's build settings. A fixed `CFBundleDisplayName` in
`Info.plist` takes precedence over build settings.

Since the file contains `STORYBOOK_NITROUI_STANDALONE = 1`, it also works without `build-app`, for example
from fastlane or CI: `XCODE_XCCONFIG_FILE=ios/Storybook.xcconfig xcodebuild ...`. You can also duplicate
the Release configuration in Xcode as "Storybook" with these settings, and add a scheme that uses it.
NitroUI bundles every configuration other than Debug as Release.

**Android.** Add a build type to `android/app/build.gradle.kts`:

```kotlin
buildTypes {
  create("storybook") {
    initWith(getByName("release"))
    applicationIdSuffix = ".storybook"
    // NitroUI's :runtime library has only debug and release.
    matchingFallbacks += "release"
  }
}
```

Give it a name in `android/app/src/storybook/res/values/strings.xml`:

```xml
<resources>
  <string name="app_name">MyApp Storybook</string>
</resources>
```

NitroUI's bundle task belongs to its `:runtime` library, so the app's `release` and `storybook` variants
use the same bundle. The task doesn't track environment variables. After a build of one app, Gradle would
consider the bundle up to date and package it into the other. Make the variable a task input in
`android/build.gradle.kts`:

```kotlin
project(":runtime") {
  tasks.matching { it.name.startsWith("bundle") && it.name.endsWith("JavaScript") }.configureEach {
    inputs.property("storybookNitrouiStandalone", providers.environmentVariable("STORYBOOK_NITROUI_STANDALONE").orElse(""))
  }
}
```

Build it:

```sh
bunx nitro-storybook build-app android --variant storybook --device <adb serial>
```

`build-app` also removes the bundle task's outputs before it builds, because the task doesn't track
`.nitro/` or workspace packages either.

### Distributing

After `--`, `build-app` runs your command instead of `nitro-ui <platform> --release`, with the same
variable and xcconfig. It runs in the app's directory.

**TestFlight.** A device build needs signing, so add `DEVELOPMENT_TEAM = <team ID>` to
`ios/Storybook.xcconfig`. App Store Connect needs an app record for the Storybook bundle identifier. Then
archive and upload:

```sh
bunx nitro-storybook build-app ios --xcconfig ios/Storybook.xcconfig -- \
  xcodebuild archive -project ios/NitroUI.xcodeproj -scheme NitroUI -configuration Release \
    -destination generic/platform=iOS -archivePath build/Storybook.xcarchive -allowProvisioningUpdates
xcodebuild -exportArchive -archivePath build/Storybook.xcarchive -exportPath build \
  -exportOptionsPlist ExportOptions.plist -allowProvisioningUpdates
```

Here `ExportOptions.plist` sets `method` to `app-store-connect` and `destination` to `upload`. With
fastlane, run `build_app` and `upload_to_testflight` with `XCODE_XCCONFIG_FILE=ios/Storybook.xcconfig`
in the environment. Each new TestFlight build needs a higher `CURRENT_PROJECT_VERSION`, which you can
also set in the xcconfig.

**Android.** The `storybook` build type signs with the release signing config it copies. For Play, it
uploads as a separate app, since its application ID is different. Build an App Bundle with:

```sh
bunx nitro-storybook build-app android --variant storybook -- android/gradlew -p android :app:bundleStorybook
```

For an APK to share directly, `build-app android --variant storybook` writes
`android/app/build/outputs/apk/storybook/app-storybook.apk`.

### Limits

- The stories are fixed when the app is built. Changing them means a new build.
- There is no web UI, MCP or agent connection. The build has no server address, so it never connects.
- Run one standalone build per project at a time. Builds share `.nitro/storybook-build/`.
- In Release builds, NitroUI logs `console` output to the system log, where iOS shows only errors by
  default.

## Web UI and remote control

The web Storybook at `http://localhost:6006` drives the device. Its preview `iframe.html` is a small proxy page.
The proxy forwards the manager's channel to the app through a websocket relay in the `storybook dev` process
(`/storybook-nitroui/relay`). Selecting stories, Controls, toolbar globals and the Actions panel work as in a
browser Storybook. The device stays the source of truth:

- A story picked on the device moves the web manager to it.
- A story picked on the web opens it on the device.
- Arg edits on either side show on both.

- **Several devices.** Each one is identified by a `/device/<id>` suffix on its server URL. For example, launch
  with `-NitroUIDevServerURL http://localhost:8082/device/<simulator UDID>`, or `<adb serial>` on Android. The
  preview shows every connected device side by side (see [Live device video](#live-device-video)). Devices show
  by name ("iPhone 18 Pro · iOS"; the AVD name or phone model on Android), looked up on this computer when
  they connect; two with the same name also show the start of their ID.
- **Idle cost.** The app opens the relay socket at startup. Until a web preview, an agent or a test run attaches,
  it serialises nothing.
- **Reconnects.** Both the app and the proxy reconnect with backoff. On reconnect, the proxy re-sends the
  manager's story and the app re-sends its state.
- **Android.** The Storybook port needs forwarding too; `nitro-storybook android` forwards both.

### Live device video

The web preview shows every connected device side by side, to compare them. A tile shows a screenshot of the
canvas after each render. On a simulator, an emulator or an Android phone on USB, **Live video** on the tile turns
it into a live video you can click, scroll and type into. The preview remembers that per device, so a reload keeps it.

![A Pixel 7, an Android emulator and an iPhone simulator streaming live video in the web preview](https://raw.githubusercontent.com/dannyhw/storybook-nitroui/main/docs/screenshots/live-multi-device.png)

- **Lead and followers.** One device leads: it answers the web manager, so Controls, Actions and the toolbar
  come from it. The others follow its story, args and globals. **Lead** on a tile moves the lead to that device.
  The checkboxes in the header hide or show a device; the preview remembers both choices. Followers track the
  manager: an agent's call (`storybook tools`, MCP or the HTTP API) renders on one device, the one it names with
  `--device` or else the lead, and a story, args or globals it sets on the lead then reach the followers too. A
  call that names a follower changes only that follower, until the next sync replaces it: a new lead, a page
  reload, a story selected in the manager, or the next agent call on the lead. A follower that can't match the
  lead (it rejects a value, say) is logged once in the Storybook terminal and left as it is.
- **Screen or Canvas.** Screen shows the whole device. Canvas crops the same video to the story, from the frame
  the device reports after each render; nothing is re-encoded and taps still land where you click.
- **Device UI.** While a web preview shows a device, the app hides its own Storybook UI (bottom bar, sheets,
  desktop sidebar) and shows the story alone. Check **Device UI** to bring it back. The app restores it when the
  last browser closes. An agent can choose either with `set-device-ui`, which wins over the web previews until
  it is set back to `null` or someone toggles **Device UI** in a preview showing the device.

  ![Device UI on: each tile shows the app's own Storybook UI around the story](https://raw.githubusercontent.com/dannyhw/storybook-nitroui/main/docs/screenshots/device-ui.png)
- **Always connected.** Nothing streams until you turn on a device's video. The first time, it takes about
  a second on Android and about 4 s on iOS. The video then stays connected across story changes, and a reload
  of the page or of the app shows it again in about a second. Turning it off goes back to screenshots.

It uses Expo's device hub (`expo-device-hub`, an optional dependency, about 80 MB) in a child process of
`storybook dev`, proxied under `/storybook-nitroui/hub`. The hub can install apps, clear their data and run
commands on this computer, so the proxy passes only what a tile needs (the device state and stream reads it makes,
starting a simulator's capture, and the video and input sockets; not the hub's pages, logs or captured traffic), only for a page loaded from this computer (`localhost` or its own address) that has
the relay's token, and keeps the hub's own token on the server. A tunnel or reverse proxy that rewrites the `Host`
header to `localhost` would count as this computer; set `liveVideo: false` before sharing Storybook that way. The hub starts with the first live video and stops with `storybook dev`, even when that is killed. A device's capture
keeps running after its video is turned off, until `storybook dev` stops. If the hub stops on its own,
Storybook's terminal shows its last output. Set `STORYBOOK_NITROUI_HUB_LOG=1` to also write all of it to
`.nitro/storybook-nitroui/device-hub/hub.log` (readable only by you), for example when live video does not
start. The hub's token is hidden in both.

Requirements:

- An Apple Silicon Mac.
- `expo-device-hub` installed (npm and Bun install optional dependencies by default).
- Android: `ffmpeg` with libx264 on `PATH` (`brew install ffmpeg`).

Without them, in a browser on another computer, or with `liveVideo: false`, tiles have no **Live video** button
and show screenshots, and hovering the screenshot says why. Physical iPhones and iPads get neither: their tile
says why instead. Browsers decode the
video with WebCodecs only on `localhost` or HTTPS; at this computer's network address (`http://192.168.…`) the
preview falls back to MJPEG, which is slower.

**Screenshots.** A tile without video gets a new screenshot after each render (a story, args or globals change,
or a hot reload), taken only while a browser tab shows that device. Nothing is captured on a timer or with no
tab open. Screenshots are kept in memory, one per device; the iOS capture goes through a temporary file that is
deleted at once. Only the `screenshot` tool (over MCP or `storybook tools nitroui screenshot`, saved to
`.nitro/storybook/screenshots/`) and `test --screenshots` (`.storybook/screenshots/`) write PNGs to the project.

**Hub flags.** `STORYBOOK_NITROUI_HUB_ARGS` passes extra flags to the hub, for example
`STORYBOOK_NITROUI_HUB_ARGS="--max-dimension 0" nitro-storybook android`. The defaults suit the tile sizes:

- Android video is at most 1280 px tall (576×1280 on a 1080×2400 emulator), which is still more than a tile
  shows in a laptop-sized window. `--max-dimension 0` streams at native size for a large or zoomed tile, at about
  2.5× the CPU while something on screen moves.
- `--stream-source scrcpy` (encoding inside the emulator) and `--encoder hardware --grpc-image-mode mmap` were
  no faster than the default in our measurements.

Frame rate (about 40–50 fps) and the delay from picking a story to seeing it (about 100–200 ms) are close on
both platforms. An emulator started without a window (`-no-window`) renders on the CPU (SwiftShader), which makes
animations slower and costs several cores; one with a window, or `-gpu host`, uses the GPU.

## Rendered signal and screenshots

After a story commits natively and two frames have passed, the device channel emits
`storybook-nitroui/story-rendered-natively` with this payload:

`{ storyId, status: 'rendered' | 'errored' | 'missing', errors, warnings?, durationMs, frame, window, canvasVisible }`

`errors` includes render errors, `STORY_THREW_EXCEPTION`, and uncaught timer, `requestAnimationFrame` and
promise errors. `warnings` lists problems that don't fail the render, such as a skipped `play` function. `frame`
is the canvas rectangle in window points.

Screenshots use simulator tooling (`xcrun simctl io <udid> screenshot`, or `adb exec-out screencap`) cropped
to `frame`. The simulator is found from the `/device/<UDID>` suffix, then from the app's launch arguments, then
as the only booted simulator.

The HTTP API, `nitro-storybook test --screenshots` and the PNG the MCP tool saves are in device pixels. The
image `nitroui-screenshot` returns to the model is resized to points (dp on Android), the size the layout is
designed in, like a browser screenshot at CSS-pixel size: a model reads an image by its pixel area, so this
costs about a ninth of the image tokens on a 3x iPhone. Each point averages the pixels it covers, so
Android's fractional densities (2.625x, 2.75x) map to exact dp.

HTTP API at `/storybook-nitroui/api` (no browser Origin needed). `GET /storybook-nitroui/api` lists the
routes and what each takes:

- `GET /info`, `GET /devices`, `GET /state?device=`
- `POST /render` with `{ storyId, args, globals, resetArgs, remount, timeoutMs, device }`
- `GET /screenshot?storyId=…[&scope=screen]` (PNG), or `POST /screenshot` with the render fields and `scope`
  (JSON with the render result and the PNG in base64)
- `GET /actions?since=…`, or `POST /actions` with `{ since, clear, device }` to also empty the log
- `POST /device-ui` with `{ visible, device }`: `true` shows the app's own Storybook UI, `false` the story
  alone (with the default manager; a custom manager stays on screen), and `null` leaves it to the web previews again
- `GET /wait-for-device`, `POST /test` (NDJSON)

Without `device`, a call goes to the lead device of the open web preview (the one used last, when several
are open), as web Storybook's tools act on the story the manager shows; with no preview open, to the most
recently connected device.

Errors are JSON `{ error }` that say what to fix: 400 for a body that is not JSON or has a field the route does
not take, 413 for a body over 1 MB, 404 for a device selector that matches nothing, 409 while a test run is in
progress, 503 when no device is connected (or it disconnects mid-call), and 504 when the device doesn't
answer a render in time. `POST /test` answers these before its NDJSON stream starts.

Requests can overlap: an agent may send renders without waiting for replies, and the HTTP API, MCP,
`storybook tools` and the test runner share one device. The server sends a device one render at a time, in
the order they arrive, so a request waiting its turn doesn't time out: its `timeoutMs` starts with its own
render. Each request renders on its own and gets its own result, so a burst of N requests takes about N
renders. A screenshot or a test story holds the device's turn from its render to its capture. Edits in the
web UI's Controls and the sync of following devices reach the device directly, outside this order.

A `storyId` (here, in the device tools and in `nitro-storybook --story`) is resolved against the story index
before anything reaches the device, as the web manager's `selectStory` does. It can be:
- a story id;
- a `Title/Name` path, with the export's name or the story's display name;
- a component title or id (its first story);
- the end of exactly one story id from a component boundary (`eventcard--sold-out`), or of one component id
  (`eventcard`). Words inside a story name don't match: `mount` doesn't open `…--uncaught-after-mount`.

Anything else is answered with a 404 that lists the closest ids, or a 400 when it is empty, names several
stories or names a docs page. While a story file fails to index (a syntax error mid-edit), ids resolve
against the last index that built, and an exact id (`component--story`) goes to the device as is; a 503 says
so when neither works.

`args` and `globals` are checked on the device with the rules core applies to args and globals from a URL
(`mapArgsToTypes`, `validateOptions` and the allowed global names), without coercing types. These are left
out and explained in the render result's `rejected`:
- an unknown name or an action;
- a value outside an arg's options, a toolbar's items, or the values of an environment global;
- a `locale` that `Intl` rejects;
- a value that doesn't fit an arg's declared type (from docgen, or the story's own for an arg with no
  initial value). Union and `other` types, and types core would infer from an initial value, are not
  checked, so valid values of a union prop such as `number | \`${number}%\`` always pass. A docgen enum
  doesn't limit an arg whose story sets `control: 'text'`.

The rest of the request is applied. `rejected` fails the call (MCP's `isError`, exit 1 from
`storybook tools`); `POST /render` still answers 200 with the result, so check `result.rejected`. As JSON has
no `undefined`, `null` unsets an arg and resets a global to its default (`colorScheme: null` follows the
system). `get-state` warns about saved globals the device ignores.

## Agents: `storybook tools nitroui`

The device tools are the `nitroui` toolset in Storybook's toolset registry, so Storybook's own
[`storybook tools`](https://storybook.js.org/docs/ai) CLI calls them with no MCP session. It finds this
project's running Storybook by its directory (or `-p <port>`), validates the arguments, prints one short
Markdown answer (`--json` for the data) and exits 1 when the call failed:

```sh
bunx nitro-storybook ios --detach --json                             # once: Storybook and the app, returns when ready
bunx storybook tools nitroui list-stories button                     # story ids (no device needed)
bunx storybook tools nitroui select-story --storyId example-button--primary --args '{"label":"Go"}'
bunx storybook tools nitroui set-globals --globals '{"colorScheme":"dark"}'
bunx storybook tools nitroui get-state
bunx storybook tools nitroui screenshot                              # prints the PNG's path
bunx storybook tools nitroui get-actions --since 0
bunx storybook tools nitroui set-device-ui --visible false         # the story alone, for a `screen` screenshot
bunx storybook tools nitroui wait-for-device --device ios          # after launching or reloading the app
bunx storybook tools nitroui                                         # every tool and its arguments
```

`list-devices`, `get-state` and the MCP instructions name the project root, so an answer from another
project's Storybook stands out. A call exits 1 when the story errored, is missing or timed out, or when the
request was wrong (an unknown device or story, bad arguments, args or globals the device `rejected`), and
`run-tests` also when no story matches. `warnings`,
such as a play function the device skips, are printed but don't fail the call.

## MCP

`storybook dev` serves an MCP endpoint at `http://127.0.0.1:6006/storybook-nitroui/mcp` (`nitro-storybook
status` prints it). Add it to your MCP client as a streamable HTTP server. The port is 6006 or the next free
one, so with several apps check that the URL is this project's: the MCP instructions name the project root.

Tools:

| Tool | What it does |
| --- | --- |
| `nitroui-list-devices` | Lists connected devices. |
| `nitroui-wait-for-device` | Waits until a device (or the one `device` names) connects, as after launching or reloading the app. |
| `nitroui-list-stories` | Lists stories. Takes `query` and `tags`. |
| `nitroui-select-story` | Renders a story with optional args and globals, and waits for the native commit. `remount` mounts it again when it is already shown; `timeoutMs` sets how long to wait. |
| `nitroui-set-args` | Changes args on the device. Takes `reset`, `remount` and `timeoutMs`. |
| `nitroui-set-globals` | Changes globals on the device (`colorScheme`, `layoutDirection`, `contentSizeCategory`, `locale`, `backgrounds`, `viewport` and toolbar globals; `null` resets one). |
| `nitroui-set-device-ui` | Shows the app's own Storybook UI (`visible: true`) or the story alone (`false`, with the default manager), or leaves it to the web previews (`null`). |
| `nitroui-get-state` | Returns the current story, its args and argTypes, the globals and globalTypes, whether the relay asks the app for its own Storybook UI (`deviceUi`; a fullscreen saved on the device can still hide it), and warnings for saved globals the device ignores. |
| `nitroui-screenshot` | Returns an image block in points (dp on Android) and saves the full-resolution PNG under `.nitro/storybook/screenshots`. Takes the render fields of `nitroui-select-story`. |
| `nitroui-get-actions` | Returns logged `onPress`/`fn()` calls. |
| `nitroui-run-tests` | Runs stories as tests. |
| `docs-list`, `docs-show`, `docs-show-story` | Storybook's component manifests and docs. |

The same tools are the `nitroui` toolset that `storybook tools nitroui` calls (see above).

`@storybook/addon-mcp` keeps working at `/mcp` for docs and story previews. Its 11.0 release serves a fixed
tool list, so the device tools live on their own endpoint.

## Stories as tests

`nitro-storybook test` renders each story on a device through a running `storybook dev`. A story
fails on a render error, an exception or an uncaught error, or when its screenshot differs from the baseline.
Results stream to the terminal and show in the web sidebar and the Testing widget. The widget's **Run** button
starts the same run.

```sh
nitro-storybook test                                               # stories tagged `test` (the default tag)
nitro-storybook test --stories 'components-button*' --tags beta   # filter by id/title glob and tags
nitro-storybook test --screenshots                                 # compare with .storybook/screenshots/<platform>/<id>.png
nitro-storybook test --update                                      # write the baselines
# CI: start Storybook and the app, run the tests with a JUnit report, then stop
nitro-storybook ios --detach
nitro-storybook test --junit reports/stories.xml
nitro-storybook stop
```

- **Baselines.** A mismatch writes `__failures__/<id>.png` and `<id>.diff.png` next to the baseline. The
  thresholds are a pixelmatch threshold of 0.1 and at most 0.1% of pixels changed.
- **Tag filters.** An explicit `--tags` filter also selects stories tagged `!test`. `Examples/Test runner` in the
  example app holds deliberately failing stories: `--tags failing-demo`.
- **Remounting.** Each story is remounted with its initial args.
- **No play functions.** NitroUI has no API to query views or simulate input yet. A story with a `play` function
  renders without running it, and passes with a warning that its play function does not run on the device, which the render API
  (`warnings`) and the MCP tools report too.

## Manager UI

The default manager looks like web Storybook's manager, drawn with NitroUI views and native widgets.
It uses web's light and dark theme tokens and follows the system appearance.

| Phone | Phone, dark | Tablet |
| --- | --- | --- |
| ![Phone with the addons sheet](https://raw.githubusercontent.com/dannyhw/storybook-nitroui/main/docs/screenshots/ios-phone-addons.png) | ![Phone with the navigation sheet in dark mode](https://raw.githubusercontent.com/dannyhw/storybook-nitroui/main/docs/screenshots/ios-phone-navigation-dark.png) | ![iPad in landscape](https://raw.githubusercontent.com/dannyhw/storybook-nitroui/main/docs/screenshots/ios-ipad-landscape.png) |

- **Phones** (narrower than 600 points or dp), after web's mobile UI and React Native Storybook:
  - The story fills the screen and stays mounted.
  - A slim bottom bar, like web's mobile navigation, holds:
    - the menu icon and the story's name, which open the navigation sheet;
    - fullscreen;
    - the addons button.
  - **Navigation sheet**: a native non-modal sheet with web's sidebar: the Storybook logo, search,
    the tag filter and the tree.
    - Picking a story updates the preview behind the sheet.
    - The sheet stays open at its medium height.
  - **Addons sheet**: web's addon panel, with the Controls, Actions and Globals tabs.
  - At the medium height the story above the sheet stays visible and interactive. The sheet slides
    over the story; the story doesn't move.
  - A sheet closes when you drag it down, tap outside it or tap its close button.
  - While a field in a sheet has the keyboard, the sheet sits above the keyboard and a "Done" button shows
    in its header. Tapping or dragging anywhere else, scrolling, dragging, collapsing or closing the sheet,
    and Return in a single-line field all hide the keyboard.
  - Fullscreen hides the bar and leaves a small button to bring it back.
- **Tablets and landscape phones** use web's desktop layout:
  - the sidebar on the left (the menu icon hides and shows it);
  - a toolbar above the story with its name, fullscreen and the panel toggle;
  - the addon panel at the bottom or on the right, moved by the button in its tab bar. The right panel is
    400 points wide; when it and a 360-point canvas do not fit beside the sidebar (an 11-inch iPad in
    portrait), the panel shows at the bottom until there is room.
- **Sidebar**: web's tree, in a virtualised `List`:
  - web's icons and colors for groups, components and stories, and its expand and collapse
    chevrons;
  - the blue selected row;
  - search, showing flat results with their path;
  - a tag filter;
  - a dot on stories whose args you changed.
- **Icons**: the SVG paths from `@storybook/icons` and web's logo, copied as they are by
  `scripts/generate-icons.ts`. `VectorIcon` from `storybook-nitroui-containers` draws them natively.
- **Session**: `nitro-mmkv` saves, and restores synchronously at launch, so the first render is
  already the restored story:
  - the last story, its args and every other story's changed args;
  - the globals;
  - the open tab, the open sheet and its height, fullscreen, the desktop panel's position;
  - the tree's expanded state.

  Pass `persist={false}` to turn this off.

Controls follow web Storybook's Controls panel:

- Every control type, with categories and subcategories, `include`/`exclude`, conditional `if` (on
  args and globals), `mapping`, `labels`, `presetColors`, `min`/`max`/`step` and `maxLength`.
- Web's ArgsTable layout: a Name column (name, required mark, description, type and default) and a
  Control column with a native widget. Each changed arg has a reset icon, and the header resets all.
- A "Set" button for undefined args.
- Docgen descriptions, types and defaults.
- Text and color commit with a short debounce.
- Dates are epoch milliseconds.
- `matchers` default to `color: /(background|color)$/i` and `date: /Date$/i`.
- Object args have a tree editor and a raw JSON mode. The raw mode commits only valid JSON and
  straightens smart quotes.
- File controls use the system picker and return file URLs.

The **Globals** tab shows a menu for each `globalTypes` entry with a `toolbar`, plus the device
environment. The environment globals are applied natively around the story with `PreviewContainer`:

| Global | Values |
| --- | --- |
| `colorScheme` | `'light'` or `'dark'` (unset follows the app) |
| `layoutDirection` | `'ltr'` or `'rtl'` |
| `contentSizeCategory` | `'xs'` to `'xxxl'`, then `'ax1'` to `'ax5'` (`'l'` is the system default) |
| `locale` | a BCP 47 tag |
| `viewport` | `{ value, isRotated }`, keys of `parameters.viewport.options` |
| `backgrounds` | `{ value, grid }`, keys of `parameters.backgrounds.options` |

`viewport` and `backgrounds` take the same parameters as the web addons. A story can pin any of
them with `globals`, and the panel then shows that row as locked.

The `layout` parameter places the story as on web: `'padded'` (default, 16 points around it),
`'centered'` or `'fullscreen'`. Previews written by `nitro-storybook init` 0.1.0 set
`parameters.nitroui.layout` instead; it still works when `layout` is unset, but replace it with
`layout` so stories can override it.

The **Actions** tab logs `fn()` spies, `argTypes` actions and `parameters.actions.argTypesRegex`
actions. These come from Storybook core's own annotations. Identical consecutive calls are folded
into one row with a count.

In dev builds, a render counter checks that editing an arg re-renders only that arg's row and the
story. It logs `[storybook-nitroui] renders after N arg updates: ...` after each burst of edits.
The first line after launch also counts the startup renders. `__STORYBOOK_NITROUI_RENDERS__()`
returns the totals.

## Device API

Everything below comes from `storybook-nitroui/device`.

`<Storybook manager? controls? persist? />` mounts the runtime. `manager` replaces the whole UI
(default `DefaultManager`). `controls` is a `ControlRegistry` that maps a control type to a
component, merged over `nativeControls`. `persist` (default `true`) saves and restores the session.

`getStorybook()` returns the singleton runtime:

- `channel`: the in-process Storybook `Channel`, also set with `addons.setChannel`.
- `preview`: a DOM-free `PreviewWithSelection`.
- `manager`: a `ManagerStore` with state `{ index, storyId, stories[id]: { args, initialArgs, argTypes, parameters }, globals, globalTypes }`.
  Its methods are `selectStory(id)`, `updateArgs(id, args)`, `resetArgs(id, argNames?)` and `updateGlobals(globals)`.
- `view`: a `NitroView` with `root` (the story canvas, which `StoryCanvas` shows) and `status` (a `Store` of the canvas state: idle, preparing, rendering, main or error).
- `loadedStoryFiles`: the set of story files that have been imported.

Hooks:

- `useStorybookState(selector)`, `useStoryIndex()`, `useSelectedStoryId()` and `useCurrentStory()`.
- `useArgs()` returns `[args, updateArgs, resetArgs, initialArgs]`.
- `useArgTypes()`, `useGlobals()`, `useGlobalTypes()`, `useParameter(key, default)` and `useCanvasStatus()`.
- `useStorybookApi()` returns `{ selectStory, updateArgs, resetArgs, updateGlobals, channel }`.

Components:

- `StoryCanvas`: shows the story and the loading and error overlay. It lays the story out in whatever
  space its `layout` prop gives it, so a custom manager can place it in a flex cell.
- `PhoneLayout` and `DesktopLayout`: the two layouts `DefaultManager` picks between by width.
- `Sidebar` (`onSelect`, `trailing`, `bottomPadding`): the logo header and `StoryTree`
  (`onSelect`, `highlightSelection`). `StorybookLogo` is web's logo.
- `ArgsPanel`, `ActionsPanel` and `GlobalsPanel`, and `AddonPanel` (also exported as `Inspector`),
  which shows the three behind web's tab bar.
- `Icon` draws an icon from `storybookIcons`, the generated `@storybook/icons` set.
- `useTheme()` returns the web theme tokens for the current appearance.
- `nativeControls`: the default control widgets, from `storybook-nitroui-controls`.
- `Control` and `TextControl`, plus `ControlsContext`, `ControlRegistry`, `ControlProps` and `controlType`.

Channel events:

- The manager emits `SET_CURRENT_STORY`, `UPDATE_STORY_ARGS`, `RESET_STORY_ARGS` and `UPDATE_GLOBALS`.
- It listens to `STORY_PREPARED`, `STORY_ARGS_UPDATED`, `CURRENT_STORY_WAS_SET`, `STORY_SPECIFIED`,
  `SET_GLOBALS` and `GLOBALS_UPDATED`.
- The preview emits the standard events, such as `STORY_RENDERED`, `STORY_ERRORED` and `STORY_THREW_EXCEPTION`.

Custom controls receive `{ name, argType, type, value, onChange, parameters }`:

```tsx
<Storybook controls={{ boolean: SwitchControl, color: ColorControl }} />
```

A custom manager can be assembled from the same pieces:

```tsx
function MyManager() {
  const story = useCurrentStory()
  return story ? <StoryCanvas /> : <StoryTree onSelect={(id) => getStorybook().manager.selectStory(id)} highlightSelection={false} />
}
registerApp(() => <Storybook manager={MyManager} />)
```

## NitroUI workarounds

Each is marked with a `// TODO:` in the source.

- NitroUI's dev server has no route or middleware hook, so `src/server/dev-server.ts` re-implements its protocol (`/client.js`, `/app.js`, `/hmr`, `/symbolicate`, `/open-in-editor`, `/assets`) with Storybook's entry and virtual modules added. It runs the app's `bundler.plugins` (NitroUI 0.4) like the stock server, but plugins cannot add the routes the device connects to.
- NitroUI's native builds take the entry from `app.json` and have no option for another, so the standalone Storybook app swaps the bundle's input in `src/bundler/standalone.ts`, a `bundler.plugins` plugin. NitroUI's Gradle bundle task doesn't track environment variables, `.nitro/` or workspace packages, so `build-app android` removes its outputs (`src/launch/buildApp.ts`) and the docs add the variable as an input.
- `refreshPlugin` and `optimizeNitroReexports` are not exported from `nitro-ui-bundler`. The first is copied and the second is loaded by file path.
- The console formatter `JSON.stringify`s whole objects, and Storybook objects run Hermes out of memory. Console output is bounded in `src/device/shims.ts`.
- Hermes lacks `EventTarget`, `Event`, `CustomEvent`, `crypto.getRandomValues` and `structuredClone`, and NitroUI sets `process.env` to a string, while Storybook's preview code needs an object. These are shimmed in `src/device/shims.ts`.
- `setTimeout` and `setInterval` take only `(callback, ms)` and drop extra arguments. The timer guards in `src/remote/device.ts` bind them, so they reach the callback while a story render is captured, but not otherwise.
- `TextInput` has no `smartQuotesType`, so raw JSON fields straighten quotes and dashes in `onBeforeTextChange`.
- NitroUI has no incoming URL API, so there are no deep links.
- `TextInput` has no return-key event, return key type or `keyboardDismissMode`, so the sheets in `storybook-nitroui-containers` dismiss the keyboard natively (taps and drags outside the input, Return, collapsing and closing), and a "Done" button calls `Keyboard.dismiss()`.
- `Text` is not selectable, so the canvas error card shows its message detail and stack in a read-only native `CodeEditor`, which can be selected and copied. (`Text` can use a bundled monospace `.ttf` through its `font` prop; selection is what it lacks.)
- `TextInput` has no font, text color or placeholder color props, so the search field and text controls keep the system text style. The object control's raw JSON mode uses the native `CodeEditor` from `storybook-nitroui-controls` for a monospace font.
- A `borderWidth` around a `TextInput` that measures its own height breaks the layout, so text fields draw their 1 px border as padding on a border-colored wrapper.
- Text has no letter spacing, so section headers space their uppercase letters with thin spaces.
- On iOS, `List` places rows of mixed heights a few points off. Every tree row has the same fixed height, so the gap before a section is a full row instead of web's 14 px.
- There are no dynamic system colors yet (#895), so the theme picks colors from `useColorScheme`.
- There is no native view snapshot API, so screenshots use `simctl`/`adb` and crop to the canvas frame. They do not work on physical iPhones or iPads, and include anything drawn over the canvas, such as the manager sheet or the error toast.
- NitroUI's dev client reports every `console.error` in its dev error pill, with no way to skip or remove one report. A story's render error shows in the canvas, as on web, so its logs go to the native log only, through `Logger.error` from `nitro-ui-core` (`src/device/shims.ts`, `src/renderer/storyErrors.ts`). This gives up the pill's source card and open-in-editor for story render errors; the canvas error card shows the symbolicated stack. Other console errors and build errors still show.
- `View` has no accessibility props (label, role, state). Icon buttons, tabs and text buttons in the manager use the `Accessible` view from `storybook-nitroui-containers`, which sets them natively.
- NitroUI has no JS API for the device's own name, so `src/server/host-devices.ts` looks it up with `simctl`, `devicectl` or `adb` from the UDID or serial in the server URL. A physical phone launched without one, for example from Xcode, shows its ID instead.
- NitroUI has no API to query views or simulate input, and Hermes has no `window`, which core's play phase uses. The device turns core's `autoplay` render option off (`src/device/PreviewNitro.ts`), so stories with a `play` function render without it, and the render result carries a warning.
## Other workarounds

These are not NitroUI gaps. Each is also marked with a `// TODO:` in the source.

- Storybook's `core/docgen` service is internal-only. It is read with `{ internal: true }`.
- The web preview's browser-only addons (`@storybook/addon-*` preview annotations, such as addon-mcp's) are left out of the device bundle because they touch `window`.
- `@storybook/addon-mcp` serves a fixed tool list, so the device tools have their own MCP endpoint (`src/mcp/server.ts`).
- TypeScript 7.0 has no compiler API, so docgen uses the TypeScript 6 that `storybook-nitroui` depends on (`src/preset.ts`).
