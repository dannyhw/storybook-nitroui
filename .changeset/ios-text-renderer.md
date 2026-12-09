---
"storybook-nitroui": patch
---

Every `Text` in the on-device Storybook UI now picks its iOS renderer: single-line labels (tabs, headers, tree rows, the bar's story name, counts) use `iosRenderer="core-text"` with `numberOfLines={1}`, which measures and draws faster, and text that can wrap keeps `iosRenderer="label"`. This also silences NitroUI's dev-only renderer hints in the console.
