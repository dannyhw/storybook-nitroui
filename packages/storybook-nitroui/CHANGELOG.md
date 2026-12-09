# storybook-nitroui

## 0.7.0

### Minor Changes

- [#67](https://github.com/dannyhw/storybook-nitroui/pull/67) [`8c0f6b8`](https://github.com/dannyhw/storybook-nitroui/commit/8c0f6b8c2c9dd1c0111a9b6a1fda1f39f9052957) Thanks [@dannyhw](https://github.com/dannyhw)! - The on-device story now renders in the manager's React root instead of a second NitroUI root. This removes React's "multiple renderers concurrently rendering the same context provider" warning while args change quickly. `StoryCanvas` lays the story out in whatever space its `layout` gives it, so a custom manager can place it anywhere, a flex cell included. Stories now see the manager's React contexts.
  
  Breaking: `setCanvasInsets`, `setCanvasBottomInset`, `setCanvasHorizontalInsets`, `canvasInsets` and `CanvasInsets` are removed; give `StoryCanvas` a `layout` instead. On phones the sheets now slide over the story instead of pushing it up.

### Patch Changes

- [#67](https://github.com/dannyhw/storybook-nitroui/pull/67) [`8c0f6b8`](https://github.com/dannyhw/storybook-nitroui/commit/8c0f6b8c2c9dd1c0111a9b6a1fda1f39f9052957) Thanks [@dannyhw](https://github.com/dannyhw)! - On Android, dragging a dismissible `BottomSheet` without a collapsed detent more than halfway below its lowest detent now dismisses it, as on iOS, instead of snapping back. The Android drag handle is 22dp tall, like iOS's header, instead of Material's 48dp, so the content starts closer to the top. In the phone manager, the whole bottom bar up to the right-hand buttons opens the navigation sheet, not just the story name.

- [#67](https://github.com/dannyhw/storybook-nitroui/pull/67) [`8c0f6b8`](https://github.com/dannyhw/storybook-nitroui/commit/8c0f6b8c2c9dd1c0111a9b6a1fda1f39f9052957) Thanks [@dannyhw](https://github.com/dannyhw)! - The phone manager keeps a closed sheet's content hidden with React's `Activity`, so the sidebar and the addon panel render only when idle while closed: they no longer delay the first story at launch (about 660 ms of rendering before the first story on an Android emulator, now about 300 ms) or a story switch. The addon panel keeps a tab mounted after its first visit, so switching tabs no longer recreates the panel's native views. The story tree's dev-only slow-row warning is skipped for the first, cold bind of every row type, not only the first row.

- [#67](https://github.com/dannyhw/storybook-nitroui/pull/67) [`8c0f6b8`](https://github.com/dannyhw/storybook-nitroui/commit/8c0f6b8c2c9dd1c0111a9b6a1fda1f39f9052957) Thanks [@dannyhw](https://github.com/dannyhw)! - Every `Text` in the on-device Storybook UI now picks its iOS renderer: single-line labels (tabs, headers, tree rows, the bar's story name, counts) use `iosRenderer="core-text"` with `numberOfLines={1}`, which measures and draws faster, and text that can wrap keeps `iosRenderer="label"`. This also silences NitroUI's dev-only renderer hints in the console.

- [#70](https://github.com/dannyhw/storybook-nitroui/pull/70) [`6c2c601`](https://github.com/dannyhw/storybook-nitroui/commit/6c2c60122dd41dca48b0514518ec054d02d97402) Thanks [@dannyhw](https://github.com/dannyhw)! - Scroll views inside a `BottomSheet` now scroll at every detent on iOS and Android, instead of raising the sheet to its full height first. At the top of their content, dragging down still lowers the sheet, and the header still drags it up and down.
- Updated dependencies [[`8c0f6b8`](https://github.com/dannyhw/storybook-nitroui/commit/8c0f6b8c2c9dd1c0111a9b6a1fda1f39f9052957), [`d83b857`](https://github.com/dannyhw/storybook-nitroui/commit/d83b85736e9b6491671d0c3baf62fe0cd025585a), [`6c2c601`](https://github.com/dannyhw/storybook-nitroui/commit/6c2c60122dd41dca48b0514518ec054d02d97402)]:
  - storybook-nitroui-containers@0.7.0
  - storybook-nitroui-controls@0.7.0

## 0.6.0

### Minor Changes

- [#55](https://github.com/dannyhw/storybook-nitroui/pull/55) [`3ad4746`](https://github.com/dannyhw/storybook-nitroui/commit/3ad4746df05d3c8b82477d9fb351600d4b2e2564) Thanks [@dannyhw](https://github.com/dannyhw)! - Agents can control more of the device. Two new tools: `wait-for-device` waits for the app to connect after a launch or reload, and `set-device-ui` shows the app's own Storybook UI, shows the story alone (with the default manager), or leaves the choice to the web previews again (`POST /device-ui` in the HTTP API). `select-story`, `set-args` and `screenshot` take `remount` and `timeoutMs`, `screenshot` also takes `resetArgs`, and `set-globals` takes `timeoutMs`. `get-state` and `GET /state` report `deviceUi`. `set-device-ui` true also leaves a saved fullscreen in the default layouts, without changing it, and hides their Fullscreen button while it is set. Toggling **Device UI** in a web preview clears the agent's choice for the devices that preview shows. Render `timeoutMs` is limited to 120000. `storybook tools` and `nitro-storybook test` make their API calls without Node's 300 s fetch limit, so a long `wait-for-device` runs to its own timeout. `useRemoteShowUi` and `remoteShowUi` are exported for custom managers.

- [#62](https://github.com/dannyhw/storybook-nitroui/pull/62) [`42037f0`](https://github.com/dannyhw/storybook-nitroui/commit/42037f020ea6b9ffa02cb4604b4f3dba06264020) Thanks [@dannyhw](https://github.com/dannyhw)! - Targets Storybook 11.0.3 and NitroUI 0.4.0. Update `storybook`, `@storybook/*` and the NitroUI SDK packages together. NitroUI 0.4.0 needs no native project changes.
  
  The device bundles from `storybook dev` and `storybook build` run the Rolldown plugins listed in `app.json` `bundler.plugins` and resolve packages through the `nitro-ui` export condition, as `nitro-ui start` and `nitro-ui bundle` do. Before, they skipped both.
  
  The device's Controls follow changes to a component's props. When core refreshes a component's docgen after an edit to the component or to a file it imports, the device gets the new argTypes, and the story on screen shows them, without a story file edit or a reload.

### Patch Changes

- [#58](https://github.com/dannyhw/storybook-nitroui/pull/58) [`7de87f6`](https://github.com/dannyhw/storybook-nitroui/commit/7de87f67fc1cf46d509b86578ff06ffd1402a1f2) Thanks [@dannyhw](https://github.com/dannyhw)! - Overlapping render requests for one device no longer fail with HTTP 500. The server sends a device one render at a time, in the order the requests arrive, and a request's timeout starts with its own render instead of while it waits behind others. Each request still renders on its own and gets its own result. Screenshots and test stories hold the device from their render to their capture, and the `adb` and `simctl` calls behind them now time out. A device that disconnects during a call answers 503, and one that doesn't answer in time 504, instead of 500. This covers the HTTP API, the MCP tools and `storybook tools nitroui`.
- Updated dependencies []:
  - storybook-nitroui-containers@0.6.0
  - storybook-nitroui-controls@0.6.0

## 0.5.2

### Patch Changes

- [#56](https://github.com/dannyhw/storybook-nitroui/pull/56) [`0294bb7`](https://github.com/dannyhw/storybook-nitroui/commit/0294bb71ad38e632cb81ddd30bcee0777194a308) Thanks [@dannyhw](https://github.com/dannyhw)! - Followers in the web preview now end up with exactly the lead's story, args and globals: an arg or global the lead doesn't have is unset on the follower instead of being kept, and a follower's own edited args for a story no longer come back when the manager selects that story. Args and globals that an agent sets on the lead (`storybook tools`, MCP or the HTTP API) now reach the followers too, as Controls edits do. A call that names a follower still changes only that follower. A follower that can't match the lead is logged once in the Storybook terminal instead of being re-rendered on every edit. An agent's call with no device now goes to the lead of the open web preview, so its change shows in the manager; with no preview open it still goes to the most recently connected device.
- Updated dependencies []:
  - storybook-nitroui-containers@0.5.2
  - storybook-nitroui-controls@0.5.2

## 0.5.1

### Patch Changes

- [#49](https://github.com/dannyhw/storybook-nitroui/pull/49) [`a3c2233`](https://github.com/dannyhw/storybook-nitroui/commit/a3c223325fef94b0e2b5ff04fbbd86ee204c2cc3) Thanks [@dannyhw](https://github.com/dannyhw)! - The `AGENTS.md` section `init` writes, the MCP instructions and the `nitroui` toolset's description say that stories also run on phones, and the `AGENTS.md` section says the app hides its own Storybook UI while the web Storybook shows it and every preview has **Device UI** off. It also says `screenshot` doesn't work on physical iPhones or iPads, and that a `--screenshots` run writes missing baselines instead of comparing them. The screenshot tool's description says it doesn't work on physical iPhones or iPads. `nitro-storybook --help` lists the `booted` and `story` JSON events.

- [#49](https://github.com/dannyhw/storybook-nitroui/pull/49) [`a3c2233`](https://github.com/dannyhw/storybook-nitroui/commit/a3c223325fef94b0e2b5ff04fbbd86ee204c2cc3) Thanks [@dannyhw](https://github.com/dannyhw)! - A follower whose sync to the lead device still differed after three tries is synced again on the lead's next render, instead of staying on its last story until the preview rebinds.
- Updated dependencies []:
  - storybook-nitroui-containers@0.5.1
  - storybook-nitroui-controls@0.5.1

## 0.5.0

### Minor Changes

- [#47](https://github.com/dannyhw/storybook-nitroui/pull/47) [`c49bc27`](https://github.com/dannyhw/storybook-nitroui/commit/c49bc2712d22a83030891aad4e02625d26abc901) Thanks [@dannyhw](https://github.com/dannyhw)! - The web preview shows every connected device side by side. One device leads and answers the web manager; the others follow its story, args and globals. While a browser views a device, the app hides its own Storybook UI (the **Device UI** toggle brings it back).
  
  Each simulator, emulator and Android phone tile has a **Live video** button that turns its screenshot into live, interactive video. The preview remembers the choice per device. The video stays connected across story changes, and a reload shows it again in about a second. Screen shows the whole device and Canvas crops the same video to the story.
  
  Live video uses Expo's device hub (`expo-device-hub`, a new optional dependency) on Apple Silicon Macs, started only when a video is turned on, and is offered only to a browser on this computer; Android also needs `ffmpeg` with libx264. The new `liveVideo: false` framework option turns the button off, `STORYBOOK_NITROUI_HUB_ARGS` passes extra flags to the hub (such as `--max-dimension 0` for full-resolution Android video), and `STORYBOOK_NITROUI_HUB_LOG=1` writes its output to a log.

### Patch Changes

- Updated dependencies []:
  - storybook-nitroui-containers@0.5.0
  - storybook-nitroui-controls@0.5.0

## 0.4.0

### Minor Changes

- [#45](https://github.com/dannyhw/storybook-nitroui/pull/45) [`239ddcf`](https://github.com/dannyhw/storybook-nitroui/commit/239ddcfa1367416b251b55e656515c4c373d23f0) Thanks [@dannyhw](https://github.com/dannyhw)! - Resolve story ids before they reach the device. The MCP tools, `POST /api/render`, `GET /api/screenshot` and
  `nitro-storybook --story` accept a story id, a `Title/Name` path (export or display name), a component (its
  first story) or the end of one id from a component boundary (`eventcard--sold-out`), and answer an unknown
  id with the closest ids (HTTP 404) instead of leaving the device on core's missing-story error. While a story
  file fails to index, ids resolve against the last good index, and exact ids pass through. The device also
  reads its current story from core's selection store, so after a missing story, selecting the previous one
  renders it again instead of reporting "rendered" for nothing, and args and globals no longer wait 15 s for a
  story that has left the index.
  
  **Behaviour change:** `nitro-storybook --story` no longer matches any part of an id. `--story prim` used to
  open the first id containing `prim`; it now fails with the closest ids, before the app is stopped. Pass an
  id, `Title/Name`, a component, or the end of an id from `--` (`button--primary`).
  
  A test of a story that is already open no longer passes when the story throws after mounting: the device
  resets its args before remounting it, so the remount's errors are the ones reported.
  
  `nitroui-list-stories` and `nitro-storybook test --stories` also match the end of an id from a component
  boundary, or of a component id or title, so `eventcard` lists the `components-eventcard--*` stories. Such a
  match doesn't run a story that lacks the `test` tag.

- [#44](https://github.com/dannyhw/storybook-nitroui/pull/44) [`c7e5c9f`](https://github.com/dannyhw/storybook-nitroui/commit/c7e5c9f67b362ee5077e11e3016d4f5d06afeb88) Thanks [@dannyhw](https://github.com/dannyhw)! - Make the device tools work from Storybook's `storybook tools nitroui <tool>` CLI, so an agent can drive the device without an MCP session. The `nitroui` toolset is now registered from the framework's `services` preset, and when it runs outside `storybook dev` it reaches the device through the HTTP API. The HTTP API lists its routes at `GET /storybook-nitroui/api` and adds `GET /api/state`, `POST /api/screenshot` (one render, with args and globals) and `POST /api/actions` (with `clear`). Its errors now say what to fix: 400 for a body that isn't JSON or has an unknown field, 413 for a body over 1 MB, 404 for a device selector that matches nothing, 409 while tests run, and 503 with the command to run when no device is connected, `POST /api/test` included. `run-tests` with no device now reports that instead of failing without a summary, and fails when no story matches. A render's `warnings` (such as a skipped play function) are printed but never fail a tool call. `nitro-storybook status` prints each Storybook's MCP URL, and `list-devices`, `get-state` and the MCP instructions name the project root.

- [#40](https://github.com/dannyhw/storybook-nitroui/pull/40) [`f4881e3`](https://github.com/dannyhw/storybook-nitroui/commit/f4881e371422fd10bdf612a86708f63bc3a1e8f5) Thanks [@dannyhw](https://github.com/dannyhw)! - `nitro-storybook init` adds a storybook-nitroui section for coding agents to `AGENTS.md` (and to a `CLAUDE.md` that doesn't import `AGENTS.md`), between markers as core's `storybook init` does, so running it again refreshes the section. It says how to start Storybook, drive the device through MCP or the HTTP API, and test stories, and that `play` functions, `canvas` queries and core's web-only skills don't apply on a device.

- [#39](https://github.com/dannyhw/storybook-nitroui/pull/39) [`18eeb51`](https://github.com/dannyhw/storybook-nitroui/commit/18eeb51c9b67dae425bcee7b23f3354a2d10cfe9) Thanks [@dannyhw](https://github.com/dannyhw)! - Quieter output for scripts and agents: `nitro-storybook` colours only a terminal (respecting `NO_COLOR` and `FORCE_COLOR`), `init` writes the install output to `.nitro/storybook-nitroui/install.log` (`--verbose` shows it), `--json` emits a `building` event with the build log before a native build, and the detached Storybook log has no escape codes.

- [#42](https://github.com/dannyhw/storybook-nitroui/pull/42) [`b12bfcc`](https://github.com/dannyhw/storybook-nitroui/commit/b12bfcc7f74e82eb3bb24ae19f85a57470d89ecb) Thanks [@dannyhw](https://github.com/dannyhw)! - `nitroui-screenshot` returns its image to the model in points (dp on Android) instead of device pixels, about a ninth of the image tokens on a 3x iPhone. The saved PNG, the HTTP screenshot and test baselines stay at full resolution.

### Patch Changes

- [#46](https://github.com/dannyhw/storybook-nitroui/pull/46) [`aaf6e3a`](https://github.com/dannyhw/storybook-nitroui/commit/aaf6e3a183d6f73473a664298250a4dbd1f6d1d0) Thanks [@dannyhw](https://github.com/dannyhw)! - Check args and globals from agents and the HTTP API on the device, with the rules core applies to args and
  globals from a URL but without coercing types. Unknown names, actions, values outside an arg's options, a
  toolbar's items or the environment globals' values, invalid locales, and values that don't fit an arg's
  declared type are left out and listed in the render result's new `rejected` field, which fails the call (MCP
  `isError`, exit 1 from `storybook tools nitroui`); the rest is applied. Union types and types inferred from an
  initial value are not checked, so valid values are never rejected. `null` unsets an arg and resets a global.
  `warnings` stay informational. `nitroui-get-state` also returns the argTypes and globalTypes in a compact form
  and warns about saved globals the device ignores, and the `nitroui-set-globals` description names the real
  globals. An invalid `colorScheme`, `layoutDirection`, `contentSizeCategory` or `locale` that was already saved
  no longer breaks every story.

- [#41](https://github.com/dannyhw/storybook-nitroui/pull/41) [`488fb6e`](https://github.com/dannyhw/storybook-nitroui/commit/488fb6e42c1cd72934d12474b7ce56ab053bafb3) Thanks [@dannyhw](https://github.com/dannyhw)! - Stories with a `play` function render on the device instead of failing with "Property 'window' doesn't exist". The device skips the play function (core's `autoplay` off, as in web's embed mode), and the render API, MCP tools and `nitro-storybook test` report the skip as a warning (`RenderResult.warnings`).
- Updated dependencies []:
  - storybook-nitroui-containers@0.4.0
  - storybook-nitroui-controls@0.4.0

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
