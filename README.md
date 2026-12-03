# storybook-nitroui

A Storybook for apps built with [NitroUI](https://nitro-ui.com) (`margelo/nitro-ui`): React rendering
real UIKit/Android views, not React Native.

- Goal: the best on-device Storybook — native feel, fast out of the box — reusing Storybook core
  (`storybook` preview-api, CSF, args/controls semantics) as much as possible.
- Designed from first principles. `@storybook/react-native` and `react-native-nitro-ui` are context only.

Reference checkouts (sibling folders):
- `../margelo-nitro-ui` — the target framework
- `../storybook` — core to reuse
- `../react-native-storybook`, `../nitro-ui` (react-native-nitro-ui) — inspiration/context only

## Getting started

In a NitroUI app:

```sh
bunx nitro-storybook init     # .storybook/{main.ts,preview.tsx,index.tsx} + package scripts
bun run storybook:ios         # or storybook:android
```

`nitro-storybook ios|android` does everything in one go:
1. Picks a device: the one used last, a running simulator or emulator, a USB phone, or boots one.
2. Starts `storybook dev`, or reuses this project's running one.
3. Builds and installs the app, only when native code changed.
4. Forwards the ports on Android (`adb reverse`).
5. Opens the app on Storybook and waits until the device has connected.

The web Storybook is at the printed URL. Ctrl+C stops what the command started. Running
`nitro-storybook android` while the iOS one runs reuses the same Storybook.

Nothing needs configuring; everything can be overridden. Run `nitro-storybook --help` for the full list.

| Flag | What it does |
|---|---|
| `--device <name, id or kind>` | Choose the device. `nitro-storybook devices` lists them |
| `--story <id>` | Open a story |
| `--port`, `--device-port` | Storybook (web) and device dev server ports. Default: 6006 and 8082, or the next free ones |
| `--host <host or lan>` | The address devices use to reach this computer. Default: `localhost`, or the network address for an iPhone |
| `--rebuild`, `--no-build` | Always build, or never build |
| `--team <id>` | Signing team for an iPhone or iPad |
| `--url <url>`, `--new` | Use a given Storybook, or start a new one |
| `--detach` | Return once the device is ready and leave Storybook running. `nitro-storybook stop` stops it |
| `--json` | One JSON event per line on stdout, for scripts and agents |
| `-- <args>` | Passed on to `storybook dev` |

`main.ts` can set defaults instead: `framework.options.devServer: { host, port }`. The
`STORYBOOK_NITROUI_HOST`, `STORYBOOK_NITROUI_PORT` and `STORYBOOK_NITROUI_STORY` environment variables do the same.

Other commands:
- `nitro-storybook status` / `stop`: this project's running Storybooks.
- `nitro-storybook test`: stories as on-device tests.
- `nitro-storybook serve`: a static `storybook build`.

## Research
- `research/00-summary.md` — findings and proposed design (start here)
- `research/01-core-storybook.md` … `04-ux-perf-prior-art.md` — detailed reports
- `research/rn-context/` — earlier React Native–focused reports (context only)
