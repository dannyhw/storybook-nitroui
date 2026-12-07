# storybook-nitroui

A [Storybook](https://storybook.js.org) framework for apps built with [NitroUI](https://nitro-ui.com)
([`margelo/nitro-ui`](https://github.com/margelo/nitro-ui)), the React renderer that draws real UIKit and
Android views from Hermes. It is not React Native, and this is not React Native Storybook.

Stories are ordinary CSF files. Storybook's own server indexes them and works out their argTypes from
TypeScript. Your NitroUI app then shows the story list, the story and the controls on the device, with
native widgets and web Storybook's look.

| Phone | Phone, dark | Tablet |
| --- | --- | --- |
| ![Phone with the addons sheet open](docs/screenshots/ios-phone-addons.png) | ![Phone with the navigation sheet in dark mode](docs/screenshots/ios-phone-navigation-dark.png) | ![iPad in landscape](docs/screenshots/ios-ipad-landscape.png) |

The web Storybook shows every connected device side by side, here a Pixel 7 on USB, an Android emulator and
an iPhone simulator streaming live video:

![The web Storybook with three devices streaming live video, following the lead device's story and args](docs/media/live-devices.gif)

Videos, about 4 minutes each: the [demo](docs/media/storybook-nitroui-demo.mp4) and a
[walkthrough with less editing](docs/media/storybook-nitroui-walkthrough.mp4). Both show several devices in the
browser, the CLI, HTTP API and MCP driving them, the Storybook UI on a device, and setup with `init`.

> **Status: experimental.** Pinned to `storybook@11.0.1` and NitroUI `0.3.0`, both of which move fast.
> Developed and tested on macOS with iOS simulators, Android emulators and an Android phone.

## Features

- **Storybook core, not a copy.** CSF, args, argTypes, globals, decorators, loaders, tags and Controls
  semantics come from the `storybook` package running on the device, DOM-free. Indexing, docgen and
  component manifests run in `storybook dev` as for any framework.
- **Native UI, web look.**
  - On phones, the story fills the screen, with non-modal bottom sheets for navigation and addons. The
    story stays visible behind them.
  - On tablets, the layout is web's desktop one.
  - It uses web Storybook's icons, colors and light and dark themes.
- **Native controls.** Each control type is a platform widget: switch, slider, stepper, segmented control,
  menus, radio buttons, checkboxes, date picker, color well and file picker.
- **Fast.** Story files load only when selected. Editing an arg re-renders the story and its row, nothing
  else. With 500 story files, the first story appears about 2 s after the process starts
  ([docs/perf.md](docs/perf.md)).
- **Device environment.** Light or dark mode, layout direction, text size, locale, viewport and background
  are applied natively around the story.
- **Every device in the browser.** The web Storybook controls the apps through a relay and shows each
  connected device side by side. One device leads and answers the manager; the others follow its story, args
  and globals. Simulators, emulators and Android phones can show live video you can click and type into
  ([live video](#web-preview-and-live-video)).
- **Agents can drive the devices.** `storybook tools nitroui`, an MCP endpoint and an HTTP API can select
  stories, set args and globals, read actions and take screenshots ([agents](#agents)).
- **Stories as tests.** `nitro-storybook test` renders stories on a device, with screenshot comparison and
  JUnit output.
- **One command.** `nitro-storybook ios` starts Storybook, builds the app when needed, opens it on a device
  and connects them.

## Try it

You need macOS with [Bun](https://bun.sh), Node.js 22 or newer, and Xcode with an iOS Simulator runtime or
the Android SDK with an emulator, as for any [NitroUI app](https://nitro-ui.com/docs/installation).

```sh
git clone https://github.com/dannyhw/storybook-nitroui.git
cd storybook-nitroui
bun install
cd apps/example
bun run storybook:ios        # or: bun run storybook:android
```

The first run builds the example app, which takes a minute or two. Later runs skip the build unless native
code changed. The web Storybook is at the address the command prints (`--open` opens it). Ctrl+C stops it.

## Add it to a NitroUI app

In a NitroUI app:

```sh
bunx storybook-nitroui@latest init   # adds .storybook/, package scripts and an example story, and installs the packages
bun run storybook:ios                # or storybook:android
```

`init` adds `.storybook/{main.ts,preview.tsx,index.tsx}` and the `storybook*` scripts, and adds
`storybook-static` and `*storybook.log` to the app's `.gitignore` if it has one. It adds `.storybook/**/*` to the
`include` of the app's `tsconfig.json`, so the app's type-check covers Storybook's files (if the tsconfig has no
`include`, it leaves the file alone and prints the pattern to add). If the app has no stories yet, it also adds an
example `Button` component with stories in `src/stories/`. Stories are `*.stories.tsx` files anywhere under
`src/`. It then installs the packages at the versions this release is built for, with the package manager
of the app's lockfile. `--skip-install` prints the install command instead. The install output (the app's
`postinstall`, which runs NitroUI's code generation) goes to `.nitro/storybook-nitroui/install.log`; `--verbose`
shows it, and a failed install prints its errors and the command to run by hand.

For coding agents, `init` also adds a storybook-nitroui section to `AGENTS.md` (creating it if needed), and to
the app's `CLAUDE.md` when that file doesn't import `AGENTS.md`, as core's `storybook init` does with its own
section. It says how to start Storybook, drive the device (MCP or the HTTP API) and test stories, and that
`play` functions and core's web-only skills don't apply. It sits between `<!-- BEGIN:storybook-nitroui -->`
markers, so running `init` again refreshes it. Remove the markers to keep your own edits: `init` then leaves
the section alone. If it can't write the file, `init` warns and carries on.

- **Native code.** `storybook-nitroui-controls`, `storybook-nitroui-containers` and `nitro-mmkv` have native
  code, so they must be direct dependencies of the app for NitroUI to link them. The first run rebuilds the
  app, which can take several minutes on a cold Xcode cache.
- **TypeScript.** The app keeps its `typescript`. Docgen needs a TypeScript API, which TypeScript 7.0 does not
  have, so it uses the TypeScript 6 that `storybook-nitroui` depends on ([setup](packages/storybook-nitroui/README.md#setup)).
  The packages publish declaration files, so the app's own compiler options don't apply to their internals.
- **Release builds.** Storybook stays out of them: only the dev-only `.storybook/index.tsx` entry imports it.

See [packages/storybook-nitroui](packages/storybook-nitroui/README.md) for writing stories, framework
options, the device API, MCP and the test runner.

## The `nitro-storybook` command

`nitro-storybook ios|android` does everything in one go:

1. **Picks a device.** That is the one used last, a running simulator or emulator, or a USB phone. If none
   is running, it boots one.
2. **Starts Storybook.** It runs `storybook dev`, or reuses this project's running one.
3. **Builds the app if needed.** It builds and installs only when native code changed.
4. **Forwards ports on Android** with `adb reverse`, and restores them if the emulator reconnects.
5. **Opens Storybook on the device.** It launches the app pointed at Storybook and waits until the device
   connects.

Running `nitro-storybook android` while `nitro-storybook ios` runs reuses the same Storybook. Ctrl+C stops
what the command started.

Nothing needs configuring; everything can be overridden (`nitro-storybook --help` lists it all):

| Flag | What it does |
|---|---|
| `--device <name, id or kind>` | Choose the device. `nitro-storybook devices` lists them |
| `--story <id>` | Open a story: an id, `Title/Name`, a component, or the end of one id (`eventcard--sold-out`) |
| `--port`, `--device-port` | Storybook (web) and device dev server ports. Default: 6006 and 8082, or the next free ones |
| `--host <host or lan>` | The address devices use to reach this computer. Default: `localhost`, or the network address for an iPhone |
| `--rebuild`, `--no-build` | Always build, or never build |
| `--team <id>` | Apple signing team for a physical iPhone or iPad |
| `--url <url>`, `--new` | Use a given Storybook, or start a new one |
| `--detach` | Return once the device is ready and leave Storybook running. `nitro-storybook stop` stops it |
| `--json` | One JSON event per line on stdout, for scripts and agents |
| `--verbose` | Show the native build output. By default it goes to `.nitro/storybook-nitroui/build-*.log` |
| `-- <args>` | Passed on to `storybook dev` |

`main.ts` can set defaults instead with `framework.options.devServer: { host, port }`. So can the
`STORYBOOK_NITROUI_HOST`, `STORYBOOK_NITROUI_PORT` and `STORYBOOK_NITROUI_STORY` environment variables.
`STORYBOOK_NITROUI_HUB_ARGS` and `STORYBOOK_NITROUI_HUB_LOG` tune live video
([package README](packages/storybook-nitroui/README.md#live-device-video)).

Other commands:
- `nitro-storybook status` and `stop`: this project's running Storybooks, with their MCP URLs.
- `storybook tools nitroui <tool>`: drive the device from a shell, for agents without an MCP session (see
  the [package README](packages/storybook-nitroui/README.md#agents-storybook-tools-nitroui)).
- `nitro-storybook test`: stories as on-device tests.
- `nitro-storybook serve`: a static `storybook build`, served to devices.

### From a script or agent

```sh
bunx nitro-storybook ios --detach --json
```

This prints one JSON event per line on stdout and returns after `ready`, which has the `storybookUrl` and
`mcpUrl`; progress lines go to stderr. A native build first prints
`{"event":"building","target":"ios-simulator","reason":"first run","log":"…/build-ios-simulator.log"}`; until
`built`, the only other event is `storybook`, as Storybook starts alongside the build. The first build takes several minutes (3–5 on a cold Xcode or Gradle
cache), so give the command a timeout of 10 minutes, or run it in the background and wait for `ready`.
`--timeout` covers starting Storybook and waiting for the device, not the build. If the command is stopped
mid-build, run it again: it reuses the detached Storybook and continues the build from Xcode's or Gradle's cache.
Output is plain text when it isn't a terminal (`NO_COLOR` and `FORCE_COLOR` are respected), and the detached
Storybook's log, `.nitro/storybook-nitroui/storybook-<port>.log`, has no escape codes.

## Web preview and live video

Run `nitro-storybook ios` and `nitro-storybook android` side by side (or launch more apps against the same
Storybook) and the web preview shows every connected device in a tile:

![Three devices in the web preview with Device UI on, each showing its own Storybook UI around the story](docs/screenshots/device-ui.png)

- **Lead and followers.** One device leads: the manager's Controls, Actions and toolbar come from it. The
  others follow its story, args and globals, whether you change them in the browser or an agent changes them on
  the lead. An agent's call that targets a follower changes only that follower. **Lead** on a tile hands the
  lead to that device.
- **Live video.** A tile shows a screenshot after each render. **Live video** turns it into live video that
  you can click, scroll and type into, on a simulator, an emulator or an Android phone on USB. It needs an
  Apple Silicon Mac and the optional `expo-device-hub` (Android also needs `ffmpeg` with libx264), and is
  offered only to a browser on this computer. `liveVideo: false` turns it off.
- **Screen or Canvas.** Screen shows the whole device; Canvas crops the same video to the story.
- **Device UI.** While the browser shows a device, the app hides its own Storybook UI. **Device UI** brings it
  back.

The [package README](packages/storybook-nitroui/README.md#live-device-video) covers the details, including
what the hub proxy lets through.

## Agents

Coding agents drive the same devices. `init` writes an `AGENTS.md` section that tells them how. Three ways in:

```sh
bunx storybook tools nitroui select-story --storyId eventcard--sold-out --device 'Pixel 7'   # Storybook's tools CLI
curl -s localhost:6006/storybook-nitroui/api/render -d '{"storyId":"eventcard--sold-out"}'     # HTTP API
claude mcp add --transport http storybook http://127.0.0.1:6006/storybook-nitroui/mcp            # MCP
```

![Claude Code using the Storybook MCP server to select a story on a Pixel 7 and describe a screenshot](docs/screenshots/agent-mcp.png)

Each call goes to one device: `--device`, or else the lead of the open web preview (the most recently connected
device when no preview is open). Calls that select a story or set args or globals wait for the native render,
then answer with errors, warnings and timing. A story, args or globals set on the lead also reach its followers
in the web preview. The [package README](packages/storybook-nitroui/README.md#agents-storybook-tools-nitroui)
lists the tools, the HTTP routes and how story ids, args and globals are checked.

## Repository

| Path | What |
| --- | --- |
| [`packages/storybook-nitroui`](packages/storybook-nitroui) | The framework, which includes: <ul><li>the preset, builder and renderer;</li><li>the device runtime and manager UI;</li><li>the relay, the web preview page and live video, MCP, the test runner;</li><li>the `nitro-storybook` CLI.</li></ul> |
| [`packages/storybook-nitroui-controls`](packages/storybook-nitroui-controls) | Native control views for iOS and Android: switch, slider, stepper, segmented control, menus, radio buttons, checkboxes, date, color and file |
| [`packages/storybook-nitroui-containers`](packages/storybook-nitroui-containers) | A native non-modal bottom sheet, the preview container that sets the device environment for the story, and a vector icon view |
| [`apps/example`](apps/example) | A NitroUI app with stories for every control type |
| [`docs`](docs) | [Architecture](docs/ARCHITECTURE.md) ([with diagrams](docs/architecture/index.html)), [performance](docs/perf.md), screenshots, the [demo](docs/media/storybook-nitroui-demo.mp4) and the [walkthrough](docs/media/storybook-nitroui-walkthrough.mp4) |
| [`research`](research) | Design-phase notes on Storybook core, NitroUI and prior art |

## Limitations

- **No play functions or interaction tests.** NitroUI has no API yet to query views or simulate input.
- **Device environment only reaches native widgets.** NitroUI's own `Text` and `View` don't follow the
  per-story light or dark mode, layout direction or text size. Stories read `usePreviewEnvironment()`
  instead.
- **No screenshots or video of physical iPhones and iPads.** Screenshots (tiles, MCP, tests) use `simctl`
  and `adb`, so they work on simulators, emulators and Android devices on adb. Live video works on simulators,
  emulators and Android phones on USB, needs an Apple Silicon Mac, and is offered only to a browser on this computer.
- **No deep links into a story.**
- **Native code in release apps.** The native packages are linked into release builds, although no Storybook
  JavaScript is.

Several of these wait on NitroUI features. Each workaround is marked with a `// TODO:` in the source and
listed in the [framework README](packages/storybook-nitroui/README.md#nitroui-workarounds).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
