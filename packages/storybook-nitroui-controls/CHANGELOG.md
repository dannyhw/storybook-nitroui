# storybook-nitroui-controls

## 0.7.0

No changes in this release.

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

- [#28](https://github.com/dannyhw/storybook-nitroui/pull/28) [`13dd979`](https://github.com/dannyhw/storybook-nitroui/commit/13dd97994dfeeecbe2760dbd4d1c67917311c7fc) Thanks [@dannyhw](https://github.com/dannyhw)! - Name the boolean and range controls after their arg for VoiceOver, TalkBack and UI automation, as web Storybook does, so the switch reads "disabled, off" instead of "0". `Switch` and `Slider` take an `accessibilityLabel`.

- [#32](https://github.com/dannyhw/storybook-nitroui/pull/32) [`c911a81`](https://github.com/dannyhw/storybook-nitroui/commit/c911a81af93e6ef45a4df92c401b032c9ea8b372) Thanks [@dannyhw](https://github.com/dannyhw)! - Publish declaration files for the entries apps import (`storybook-nitroui`, `storybook-nitroui/device`, `storybook-nitroui/entry-preview`, and the controls' and containers' main and `/demo` entries). An app's TypeScript now reads them instead of the packages' `.ts` sources, so stricter compiler options such as `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `noPropertyAccessFromIndexSignature` no longer report errors inside these packages. NitroUI's bundler and Storybook still load the sources at runtime.

### Patch Changes

- [#26](https://github.com/dannyhw/storybook-nitroui/pull/26) [`58c3449`](https://github.com/dannyhw/storybook-nitroui/commit/58c34498ca46a758a43d5dc913ed021a25b9648e) Thanks [@dannyhw](https://github.com/dannyhw)! - Story errors on the device read like web Storybook's error page. The first line of the message is the heading; below it comes the rest of the message or the stack, so the message no longer appears twice. Stack frames are mapped from the hashed `nitro:///<hash>.js` bundle to source files through the dev server's `/symbolicate`, the endpoint NitroUI's own error sheet uses, and only the project's frames are listed, including source outside the Storybook root in a monorepo, with a count of the framework frames left out. The card scrolls, and its detail is monospace text you can select and copy. The HTTP API (`errors[].stack`), MCP and `nitro-storybook test` get the same mapped frames; the test runner prints up to three under each failure. `CodeEditor` from `storybook-nitroui-controls` has a new `readOnly` prop for selectable text without a keyboard.

## 0.2.2

### Patch Changes

- [#8](https://github.com/dannyhw/storybook-nitroui/pull/8) [`918276d`](https://github.com/dannyhw/storybook-nitroui/commit/918276df6790a40a0ebe716e6960576e3fd4caad) Thanks [@dannyhw](https://github.com/dannyhw)! - Android: the date control is one tonal button ("May 12, 2024, 10:00 AM") instead of separate date and time buttons, whose time label wrapped over three lines in the Controls panel. In date-and-time mode a tap opens the Material date picker and then the time picker, seeded with the current time; cancelling the time step keeps the picked date with the old time. The label never wraps: in a narrow column the button drops its icon, then falls back to the short date format.

- [#9](https://github.com/dannyhw/storybook-nitroui/pull/9) [`f09323a`](https://github.com/dannyhw/storybook-nitroui/commit/f09323a883fde5b0c7fe363f9d118acd7f27d933) Thanks [@dannyhw](https://github.com/dannyhw)! - The object control looks clean on iOS and Android. Text fields keep a thin 1 px border; the tree's value fields used to show thick grey bands that overlapped neighbouring rows. Rows are evenly spaced, nested objects and arrays are indented along a guide line, and remove and add are borderless icon buttons. Raw JSON mode uses a new native `CodeEditor` from `storybook-nitroui-controls`, in Menlo on iOS and `monospace` on Android, which grows with the JSON up to a cap and then scrolls.

- [#7](https://github.com/dannyhw/storybook-nitroui/pull/7) [`4145805`](https://github.com/dannyhw/storybook-nitroui/commit/41458053713bf1e6443d2a3e9a607062074a8ef3) Thanks [@dannyhw](https://github.com/dannyhw)! - Fix the Android segmented control truncating its labels. Its equal-width segments now share the full width they are offered, and the Material buttons' 24dp side padding shrinks to fit the widest label. If a label still can't fit, it wraps onto a second line instead of being ellipsized.

## 0.2.1

No changes in this release.

## 0.2.0

### Minor Changes

- [#3](https://github.com/dannyhw/storybook-nitroui/pull/3) [`646fbeb`](https://github.com/dannyhw/storybook-nitroui/commit/646fbeb1caa2ce378bd2c604d78f1b4f04e4df3a) Thanks [@dannyhw](https://github.com/dannyhw)! - Radio and check controls use native widgets. `storybook-nitroui-controls` adds `RadioGroup` and `CheckboxGroup`: Material 3 radio buttons and checkboxes on Android, and rows with SF Symbol radio and checkbox marks on iOS, which has neither widget. The `radio` and `check` controls use them instead of the trailing-checkmark rows on iOS and text glyphs on Android. Apps need a native rebuild.

## 0.1.0

### Minor Changes

- [`8930ff1`](https://github.com/dannyhw/storybook-nitroui/commit/8930ff1d6f301c1cd1795099e2b385e806b50235) Thanks [@dannyhw](https://github.com/dannyhw)! - First release: a Storybook framework for NitroUI apps, with a native on-device manager, native controls and containers, the web remote, MCP tools, on-device story tests and the `nitro-storybook` command.
