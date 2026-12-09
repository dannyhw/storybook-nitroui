# storybook-nitroui-containers

## 0.7.0

### Patch Changes

- [#67](https://github.com/dannyhw/storybook-nitroui/pull/67) [`8c0f6b8`](https://github.com/dannyhw/storybook-nitroui/commit/8c0f6b8c2c9dd1c0111a9b6a1fda1f39f9052957) Thanks [@dannyhw](https://github.com/dannyhw)! - On Android, dragging a dismissible `BottomSheet` without a collapsed detent more than halfway below its lowest detent now dismisses it, as on iOS, instead of snapping back. The Android drag handle is 22dp tall, like iOS's header, instead of Material's 48dp, so the content starts closer to the top. In the phone manager, the whole bottom bar up to the right-hand buttons opens the navigation sheet, not just the story name.

- [#69](https://github.com/dannyhw/storybook-nitroui/pull/69) [`d83b857`](https://github.com/dannyhw/storybook-nitroui/commit/d83b85736e9b6491671d0c3baf62fe0cd025585a) Thanks [@dannyhw](https://github.com/dannyhw)! - `BottomSheet` now opens in its first update instead of mounting closed and opening right after its first layout. The sheet's content was laid out at 0 by 0 when it opened in its first update because the story rendered in a second NitroUI root inside the manager's layout tree; the story now renders in the manager's root, so that no longer happens.

- [#70](https://github.com/dannyhw/storybook-nitroui/pull/70) [`6c2c601`](https://github.com/dannyhw/storybook-nitroui/commit/6c2c60122dd41dca48b0514518ec054d02d97402) Thanks [@dannyhw](https://github.com/dannyhw)! - Scroll views inside a `BottomSheet` now scroll at every detent on iOS and Android, instead of raising the sheet to its full height first. At the top of their content, dragging down still lowers the sheet, and the header still drags it up and down.

## 0.6.0

No changes in this release.

## 0.5.2

No changes in this release.

## 0.5.1

No changes in this release.

## 0.5.0

No changes in this release.

## 0.4.0

No changes in this release.

## 0.3.0

### Minor Changes

- [#32](https://github.com/dannyhw/storybook-nitroui/pull/32) [`c911a81`](https://github.com/dannyhw/storybook-nitroui/commit/c911a81af93e6ef45a4df92c401b032c9ea8b372) Thanks [@dannyhw](https://github.com/dannyhw)! - Publish declaration files for the entries apps import (`storybook-nitroui`, `storybook-nitroui/device`, `storybook-nitroui/entry-preview`, and the controls' and containers' main and `/demo` entries). An app's TypeScript now reads them instead of the packages' `.ts` sources, so stricter compiler options such as `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `noPropertyAccessFromIndexSignature` no longer report errors inside these packages. NitroUI's bundler and Storybook still load the sources at runtime.

- [#23](https://github.com/dannyhw/storybook-nitroui/pull/23) [`001c1c0`](https://github.com/dannyhw/storybook-nitroui/commit/001c1c079af9c9500822c8ad2fd06723b5f963ef) Thanks [@dannyhw](https://github.com/dannyhw)! - Expose the manager's icon buttons, text buttons and addon tabs to VoiceOver, TalkBack and UI automation, with web Storybook's labels ("Open navigation menu", "Enter full screen", "Open addon panel", "Reset controls", "Tag filters", "Clear search", …) and the tabs' selected state. `storybook-nitroui-containers` adds an `Accessible` view that sets an accessibility label, role and state natively.

### Patch Changes

- [#31](https://github.com/dannyhw/storybook-nitroui/pull/31) [`ff91373`](https://github.com/dannyhw/storybook-nitroui/commit/ff913730747ea56fed011b3183a677ff5768878d) Thanks [@dannyhw](https://github.com/dannyhw)! - Fix `Accessible` on Android throwing "Accessibility off" (shown as a NitroUI renderer error) when its label or state changes while no accessibility service is running, e.g. after UI automation disconnects. It now sends the content-changed event only while accessibility is enabled.

## 0.2.2

No changes in this release.

## 0.2.1

No changes in this release.

## 0.2.0

No changes in this release.

## 0.1.0

### Minor Changes

- [`8930ff1`](https://github.com/dannyhw/storybook-nitroui/commit/8930ff1d6f301c1cd1795099e2b385e806b50235) Thanks [@dannyhw](https://github.com/dannyhw)! - First release: a Storybook framework for NitroUI apps, with a native on-device manager, native controls and containers, the web remote, MCP tools, on-device story tests and the `nitro-storybook` command.
