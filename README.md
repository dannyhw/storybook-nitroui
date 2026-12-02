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

## Research
- `research/00-summary.md` — findings and proposed design (start here)
- `research/01-core-storybook.md` … `04-ux-perf-prior-art.md` — detailed reports
- `research/rn-context/` — earlier React Native–focused reports (context only)
