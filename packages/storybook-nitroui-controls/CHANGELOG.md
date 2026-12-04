# storybook-nitroui-controls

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
