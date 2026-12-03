---
'storybook-nitroui': patch
---

Fixes and additions for the first run:

- When the app has no saved story, the device opens the first story instead of a blank canvas.
- Supports web Storybook's `layout` parameter (`padded` by default, `centered`, `fullscreen`). `nitro-storybook init` now writes `layout: 'centered'`. Previews from 0.1.0 set `parameters.nitroui.layout`, which still works when `layout` is unset; replace it with `layout` so stories can override it.
- `nitro-storybook init` adds an example `Button` component with stories when the app has none.
- `nitro-storybook init`'s install hint pins Storybook and includes the TypeScript 6 alias docgen needs.
- No longer passes `--no-open` to `storybook dev`; Storybook 11 removed the flag.
