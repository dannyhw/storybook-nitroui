---
'storybook-nitroui': patch
---

Open the first story when the app has no saved story, instead of a blank canvas, and support web Storybook's `layout` parameter (`padded` by default, `centered`, `fullscreen`) as `parameters.layout` or `parameters.nitroui.layout`. Stop passing `--no-open`, which Storybook 11 removed, to `storybook dev`.
