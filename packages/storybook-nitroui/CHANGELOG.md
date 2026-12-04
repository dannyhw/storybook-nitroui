# storybook-nitroui

## 0.2.2

### Patch Changes

- [#9](https://github.com/dannyhw/storybook-nitroui/pull/9) [`f09323a`](https://github.com/dannyhw/storybook-nitroui/commit/f09323a883fde5b0c7fe363f9d118acd7f27d933) Thanks [@dannyhw](https://github.com/dannyhw)! - The object control looks clean on iOS and Android. Text fields keep a thin 1 px border; the tree's value fields used to show thick grey bands that overlapped neighbouring rows. Rows are evenly spaced, nested objects and arrays are indented along a guide line, and remove and add are borderless icon buttons. Raw JSON mode uses a new native `CodeEditor` from `storybook-nitroui-controls`, in Menlo on iOS and `monospace` on Android, which grows with the JSON up to a cap and then scrolls.
- Updated dependencies [[`918276d`](https://github.com/dannyhw/storybook-nitroui/commit/918276df6790a40a0ebe716e6960576e3fd4caad), [`f09323a`](https://github.com/dannyhw/storybook-nitroui/commit/f09323a883fde5b0c7fe363f9d118acd7f27d933), [`4145805`](https://github.com/dannyhw/storybook-nitroui/commit/41458053713bf1e6443d2a3e9a607062074a8ef3)]:
  - storybook-nitroui-controls@0.2.2
  - storybook-nitroui-containers@0.2.2

## 0.2.1

### Patch Changes

- [#5](https://github.com/dannyhw/storybook-nitroui/pull/5) [`7d954ff`](https://github.com/dannyhw/storybook-nitroui/commit/7d954ffe32771dc931eeeae428ab668ba1378015) Thanks [@dannyhw](https://github.com/dannyhw)! - Android: the addons panel (Controls, Actions, Globals) scrolls back up after reaching the end of a long list. The expanded bottom sheet used to take every downward drag, so the list could not scroll up again.
- Updated dependencies []:
  - storybook-nitroui-containers@0.2.1
  - storybook-nitroui-controls@0.2.1

## 0.2.0

### Minor Changes

- [#3](https://github.com/dannyhw/storybook-nitroui/pull/3) [`646fbeb`](https://github.com/dannyhw/storybook-nitroui/commit/646fbeb1caa2ce378bd2c604d78f1b4f04e4df3a) Thanks [@dannyhw](https://github.com/dannyhw)! - Radio and check controls use native widgets. `storybook-nitroui-controls` adds `RadioGroup` and `CheckboxGroup`: Material 3 radio buttons and checkboxes on Android, and rows with SF Symbol radio and checkbox marks on iOS, which has neither widget. The `radio` and `check` controls use them instead of the trailing-checkmark rows on iOS and text glyphs on Android. Apps need a native rebuild.

### Patch Changes

- [#2](https://github.com/dannyhw/storybook-nitroui/pull/2) [`5785517`](https://github.com/dannyhw/storybook-nitroui/commit/57855178b48c33a28bffa4c8b3538070cfd383ec) Thanks [@dannyhw](https://github.com/dannyhw)! - Fixes and additions for the first run:
  
  - When the app has no saved story, the device opens the first story instead of a blank canvas.
  - Supports web Storybook's `layout` parameter (`padded` by default, `centered`, `fullscreen`). `nitro-storybook init` now writes `layout: 'centered'`. Previews from 0.1.0 set `parameters.nitroui.layout`, which still works when `layout` is unset; replace it with `layout` so stories can override it.
  - `nitro-storybook init` adds an example `Button` component with stories when the app has none.
  - `nitro-storybook init`'s install hint pins Storybook and includes the TypeScript 6 alias docgen needs.
  - No longer passes `--no-open` to `storybook dev`; Storybook 11 removed the flag.
- Updated dependencies [[`646fbeb`](https://github.com/dannyhw/storybook-nitroui/commit/646fbeb1caa2ce378bd2c604d78f1b4f04e4df3a)]:
  - storybook-nitroui-controls@0.2.0
  - storybook-nitroui-containers@0.2.0

## 0.1.0

### Minor Changes

- [`8930ff1`](https://github.com/dannyhw/storybook-nitroui/commit/8930ff1d6f301c1cd1795099e2b385e806b50235) Thanks [@dannyhw](https://github.com/dannyhw)! - First release: a Storybook framework for NitroUI apps, with a native on-device manager, native controls and containers, the web remote, MCP tools, on-device story tests and the `nitro-storybook` command.

### Patch Changes

- Updated dependencies [[`8930ff1`](https://github.com/dannyhw/storybook-nitroui/commit/8930ff1d6f301c1cd1795099e2b385e806b50235)]:
  - storybook-nitroui-controls@0.1.0
  - storybook-nitroui-containers@0.1.0
