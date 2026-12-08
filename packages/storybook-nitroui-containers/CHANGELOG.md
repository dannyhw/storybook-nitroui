# storybook-nitroui-containers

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
