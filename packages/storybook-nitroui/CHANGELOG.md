# storybook-nitroui

## 0.3.0

### Minor Changes

- [#32](https://github.com/dannyhw/storybook-nitroui/pull/32) [`c911a81`](https://github.com/dannyhw/storybook-nitroui/commit/c911a81af93e6ef45a4df92c401b032c9ea8b372) Thanks [@dannyhw](https://github.com/dannyhw)! - Publish declaration files for the entries apps import (`storybook-nitroui`, `storybook-nitroui/device`, `storybook-nitroui/entry-preview`, and the controls' and containers' main and `/demo` entries). An app's TypeScript now reads them instead of the packages' `.ts` sources, so stricter compiler options such as `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `noPropertyAccessFromIndexSignature` no longer report errors inside these packages. NitroUI's bundler and Storybook still load the sources at runtime.

- [#21](https://github.com/dannyhw/storybook-nitroui/pull/21) [`5aa2481`](https://github.com/dannyhw/storybook-nitroui/commit/5aa2481f229c189c5f8d723e2c78e41cad1aa5d1) Thanks [@dannyhw](https://github.com/dannyhw)! - `init` now installs the packages itself, at the versions this release is built for, with the package manager of the app's lockfile (Bun, npm, pnpm or Yarn). `--skip-install` prints the command instead. It also adds `storybook-static` and `*storybook.log` to `.gitignore`. The documented setup is now `bunx storybook-nitroui@latest init`, so it works before anything is installed.
  
  Docgen no longer needs the app to alias `typescript` to TypeScript 6. When the app's `typescript` has no API (TypeScript 7.0), docgen uses the TypeScript 6 that `storybook-nitroui` now depends on, so the app keeps `typescript@7` and `tsc`. Apps set up with the alias can switch back to `"typescript": "7.0.2"` and drop `@typescript/native`.

- [#30](https://github.com/dannyhw/storybook-nitroui/pull/30) [`7b35947`](https://github.com/dannyhw/storybook-nitroui/commit/7b35947df69716c2cd96152725703c6b3c295732) Thanks [@dannyhw](https://github.com/dannyhw)! - Open in editor from NitroUI's dev error sheet now works with Storybook: the device dev server serves `/open-in-editor` like `nitro-ui start` does, opens files with `launch-editor` (set `LAUNCH_EDITOR` to pick the editor).

### Patch Changes

- [#22](https://github.com/dannyhw/storybook-nitroui/pull/22) [`6c00b16`](https://github.com/dannyhw/storybook-nitroui/commit/6c00b161e585068f324feb775c53d516e7f0c690) Thanks [@dannyhw](https://github.com/dannyhw)! - Support Storybook's change detection. The builder now implements `changeDetectionAdapter`, so `storybook dev` no longer warns "Change detection unavailable: builder does not support change detection", and the web sidebar marks stories whose files or imports changed since the last commit ("Show modified stories").

- [#28](https://github.com/dannyhw/storybook-nitroui/pull/28) [`13dd979`](https://github.com/dannyhw/storybook-nitroui/commit/13dd97994dfeeecbe2760dbd4d1c67917311c7fc) Thanks [@dannyhw](https://github.com/dannyhw)! - Name the boolean and range controls after their arg for VoiceOver, TalkBack and UI automation, as web Storybook does, so the switch reads "disabled, off" instead of "0". `Switch` and `Slider` take an `accessibilityLabel`.

- [#19](https://github.com/dannyhw/storybook-nitroui/pull/19) [`9a81dc1`](https://github.com/dannyhw/storybook-nitroui/commit/9a81dc1ae626a349701a148222f71792e343cb5d) Thanks [@dannyhw](https://github.com/dannyhw)! - Show devices by name instead of by simulator UDID or adb serial. When a device connects, Storybook looks up its name ("iPhone 18 Pro", the AVD name or the phone model on Android) and shows it as "iPhone 18 Pro · iOS" in the web preview header and device picker, the `nitroui-list-devices` MCP tool and the `nitro-storybook test` header, with the ID in a tooltip. A device shows its ID while the lookup runs, or when the lookup fails or cannot tell which device it is, such as a phone launched from Xcode without a UDID in its server URL. `GET /storybook-nitroui/api/devices` adds a `name` field, and `label` keeps the ID. `nitro-storybook test --device` also accepts a device name, as long as only one connected device has it.

- [#25](https://github.com/dannyhw/storybook-nitroui/pull/25) [`5211a0b`](https://github.com/dannyhw/storybook-nitroui/commit/5211a0b3594f03991db7999e74fd872410838717) Thanks [@dannyhw](https://github.com/dannyhw)! - The device says when there is nothing to show, instead of a blank sidebar and canvas. With no stories (the `stories` globs match nothing, or the files export none), the sidebar shows web's "Oh no! Your Storybook is empty" reasons and the canvas says how to add a story, naming the project's own main config file. This also happens when the last story file is deleted while Storybook runs, and the first story added afterwards opens by itself. When the tag filter hides every story, the sidebar says "No stories found" with a "Clear filters" button, as on web, also while searching.

- [#26](https://github.com/dannyhw/storybook-nitroui/pull/26) [`58c3449`](https://github.com/dannyhw/storybook-nitroui/commit/58c34498ca46a758a43d5dc913ed021a25b9648e) Thanks [@dannyhw](https://github.com/dannyhw)! - Story errors on the device read like web Storybook's error page. The first line of the message is the heading; below it comes the rest of the message or the stack, so the message no longer appears twice. Stack frames are mapped from the hashed `nitro:///<hash>.js` bundle to source files through the dev server's `/symbolicate`, the endpoint NitroUI's own error sheet uses, and only the project's frames are listed, including source outside the Storybook root in a monorepo, with a count of the framework frames left out. The card scrolls, and its detail is monospace text you can select and copy. The HTTP API (`errors[].stack`), MCP and `nitro-storybook test` get the same mapped frames; the test runner prints up to three under each failure. `CodeEditor` from `storybook-nitroui-controls` has a new `readOnly` prop for selectable text without a keyboard.

- [#23](https://github.com/dannyhw/storybook-nitroui/pull/23) [`001c1c0`](https://github.com/dannyhw/storybook-nitroui/commit/001c1c079af9c9500822c8ad2fd06723b5f963ef) Thanks [@dannyhw](https://github.com/dannyhw)! - Expose the manager's icon buttons, text buttons and addon tabs to VoiceOver, TalkBack and UI automation, with web Storybook's labels ("Open navigation menu", "Enter full screen", "Open addon panel", "Reset controls", "Tag filters", "Clear search", …) and the tabs' selected state. `storybook-nitroui-containers` adds an `Accessible` view that sets an accessibility label, role and state natively.

- [#24](https://github.com/dannyhw/storybook-nitroui/pull/24) [`16d6e88`](https://github.com/dannyhw/storybook-nitroui/commit/16d6e88c54efc6d62d6104045500832c48d650b8) Thanks [@dannyhw](https://github.com/dannyhw)! - Quieter `nitro-storybook ios|android` output. The `storybook dev` it starts, and the `storybook` script `nitro-storybook init` writes, pass `--no-version-updates`, so Storybook no longer suggests upgrading past the pinned version (in an existing app, add `--no-version-updates` to the `storybook` script). The "launch the app with -NitroUIDevServerURL" hint is printed only when `storybook dev` runs without the launcher, folded into the "NitroUI dev server on" line, which shows the network address for `devServer.host: 'lan'`. The launcher spells Storybook's address as `http://127.0.0.1:<port>`, as Storybook does, and stops the app on a simulator or emulator before it builds or installs, so an app left open from an earlier run does not briefly connect to the new Storybook (a failed build leaves it stopped). `nitro-storybook test --start` also passes `--no-version-updates`.

- [#27](https://github.com/dannyhw/storybook-nitroui/pull/27) [`da94ccd`](https://github.com/dannyhw/storybook-nitroui/commit/da94ccd09011afe09d447f38daf88f55d53c64f7) Thanks [@dannyhw](https://github.com/dannyhw)! - Keep a story's render errors out of NitroUI's dev error pill. The canvas already shows them, as web Storybook's preview does, so they no longer leave a pill over the bottom bar and the addons sheet, or carry it to later stories. The canvas error card, with its symbolicated stack, is now where they show on device; NitroUI's source card and open-in-editor are no longer offered for them. They still go to the native log, and other console errors and build errors still show in the pill.

- [#20](https://github.com/dannyhw/storybook-nitroui/pull/20) [`aa6049d`](https://github.com/dannyhw/storybook-nitroui/commit/aa6049d996665a4f3fb96d0d27479398c5fa45b7) Thanks [@dannyhw](https://github.com/dannyhw)! - Type-check `.storybook/` and files that import `storybook-nitroui/device` under the app's NitroUI tsconfig: the device sources no longer use `.ts` import extensions or Node globals, and `StorybookConfig` now includes core's `main.ts` fields (`stories`, `addons`, ...). `nitro-storybook init` adds `.storybook/**/*` to the app's tsconfig `include`.
- Updated dependencies [[`ff91373`](https://github.com/dannyhw/storybook-nitroui/commit/ff913730747ea56fed011b3183a677ff5768878d), [`13dd979`](https://github.com/dannyhw/storybook-nitroui/commit/13dd97994dfeeecbe2760dbd4d1c67917311c7fc), [`c911a81`](https://github.com/dannyhw/storybook-nitroui/commit/c911a81af93e6ef45a4df92c401b032c9ea8b372), [`58c3449`](https://github.com/dannyhw/storybook-nitroui/commit/58c34498ca46a758a43d5dc913ed021a25b9648e), [`001c1c0`](https://github.com/dannyhw/storybook-nitroui/commit/001c1c079af9c9500822c8ad2fd06723b5f963ef)]:
  - storybook-nitroui-containers@0.3.0
  - storybook-nitroui-controls@0.3.0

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
